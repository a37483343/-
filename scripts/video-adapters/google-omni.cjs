const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

function parseDataUrl(value) {
  const match = String(value || '').match(/^data:([^;,]+);base64,(.+)$/s);
  if (!match) return undefined;
  return { mimeType: match[1], data: match[2] };
}

function abortError() {
  return Object.assign(new Error('Operation aborted.'), { name: 'AbortError' });
}

function delay(ms, signal) {
  if (signal?.aborted) return Promise.reject(abortError());
  return new Promise((resolve, reject) => {
    const timeoutId = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(timeoutId);
      reject(abortError());
    }, { once: true });
  });
}

function googleMediaContent(media) {
  const inline = parseDataUrl(media?.url);
  const type = media?.kind === 'video' ? 'video' : 'image';
  if (inline) {
    return { type, data: inline.data, mime_type: media?.mimeType || inline.mimeType };
  }
  if (media?.kind === 'video') {
    return { type: 'document', uri: String(media?.url || '') };
  }
  return { type, uri: String(media?.url || ''), mime_type: media?.mimeType || undefined };
}

function omniTask(operation) {
  if (operation === 'image-to-video') return 'image_to_video';
  if (operation === 'reference-to-video') return 'reference_to_video';
  if (operation === 'video-edit') return 'edit';
  return 'text_to_video';
}

function buildGoogleOmniInteractionParams(provider, request) {
  const prompt = String(request?.prompt || '').trim();
  if (!prompt) throw new Error('Gemini Omni requires a non-empty prompt.');
  const operation = String(request?.operation || 'text-to-video');
  const media = Array.isArray(request?.media) ? request.media.filter((item) => item?.url) : [];
  if (media.some((item) => item.kind === 'audio')) {
    throw new Error('Gemini Omni Flash does not support audio reference uploads.');
  }
  const sourceVideo = media.find((item) => item.kind === 'video');
  const previousInteractionId = sourceVideo?.sourceProviderId === provider?.id
    ? String(sourceVideo?.sourceInteractionId || '').trim()
    : '';
  let input = prompt;
  if (!previousInteractionId) {
    const selected = operation === 'image-to-video'
      ? media.filter((item) => item.kind === 'image').slice(0, 1)
      : operation === 'reference-to-video'
        ? media.filter((item) => item.kind === 'image').slice(0, 9)
        : operation === 'video-edit'
          ? media.filter((item) => item.kind === 'video').slice(0, 1)
          : [];
    input = [
      ...selected.map(googleMediaContent),
      { type: 'text', text: prompt },
    ];
  }
  return {
    model: String(request?.model || provider?.model || 'gemini-omni-flash-preview').trim(),
    input,
    previous_interaction_id: previousInteractionId || undefined,
    response_format: {
      type: 'video',
      delivery: 'uri',
      aspect_ratio: request?.aspectRatio === '9:16' ? '9:16' : '16:9',
    },
    generation_config: { video_config: { task: omniTask(operation) } },
    background: true,
    store: true,
    stream: false,
  };
}

function interactionFailure(interaction) {
  const errorStep = (interaction?.steps || []).find((step) => step?.type === 'error');
  return String(errorStep?.message || errorStep?.error || interaction?.error || 'Gemini Omni interaction failed.');
}

function outputVideoFromInteraction(interaction) {
  if (interaction?.output_video) return interaction.output_video;
  for (const step of interaction?.steps || []) {
    for (const content of step?.content || []) {
      if (content?.type === 'video') return content;
    }
  }
  return undefined;
}

async function waitForInteraction(ai, interaction, options) {
  const deadline = Date.now() + Number(options.timeoutMs || 900000);
  let current = interaction;
  while (Date.now() < deadline) {
    const status = String(current?.status || '').toLowerCase();
    if (status === 'completed') return current;
    if (['failed', 'cancelled', 'canceled', 'incomplete'].includes(status)) {
      throw new Error(interactionFailure(current));
    }
    await delay(Number(options.pollIntervalMs || 5000), options.signal);
    current = await ai.interactions.get(current.id);
  }
  throw new Error(`Gemini Omni interaction timed out: ${interaction?.id || 'unknown'}.`);
}

function omniFileNameFromUri(uri) {
  const match = String(uri || '').match(/(?:^|\/)files\/([^/:?]+)(?::|\?|\/|$)/);
  return match ? `files/${match[1]}` : '';
}

async function waitForOmniFile(ai, outputVideo, options = {}) {
  const name = omniFileNameFromUri(outputVideo?.uri);
  if (!name) return;
  const deadline = Date.now() + Number(options.timeoutMs || 900000);
  while (Date.now() < deadline) {
    if (options.signal?.aborted) throw abortError();
    const file = await ai.files.get({ name });
    const state = String(file?.state?.name || file?.state || '').toUpperCase();
    if (state === 'ACTIVE') return;
    if (state === 'FAILED') throw new Error('Gemini Omni output file processing failed.');
    await delay(Number(options.pollIntervalMs || 5000), options.signal);
  }
  throw new Error(`Gemini Omni output file timed out: ${name}.`);
}

async function downloadOmniVideo(ai, outputVideo, options = {}) {
  const mimeType = outputVideo?.mime_type || 'video/mp4';
  if (outputVideo?.data) {
    return {
      dataUrl: `data:${mimeType};base64,${outputVideo.data}`,
      mimeType,
      name: 'gemini-omni-video.mp4',
    };
  }
  if (!outputVideo?.uri) throw new Error('Gemini Omni completed without video data or URI.');
  await waitForOmniFile(ai, outputVideo, options);
  const downloadPath = path.join(os.tmpdir(), `canvas-omni-${crypto.randomUUID()}.mp4`);
  try {
    await ai.files.download({ file: outputVideo, downloadPath });
    const data = fs.readFileSync(downloadPath);
    return {
      url: outputVideo.uri,
      dataUrl: `data:${mimeType};base64,${data.toString('base64')}`,
      mimeType,
      name: path.basename(downloadPath),
    };
  } finally {
    try {
      fs.rmSync(downloadPath, { force: true });
    } catch {
      // Best-effort temporary file cleanup.
    }
  }
}

async function generateGoogleOmniVideo(provider, request, options = {}) {
  try {
    if (options.signal?.aborted) throw abortError();
    const apiKey = String(provider?.apiKey || '').trim();
    if (!apiKey) throw new Error('Google Gemini API Key is required for Omni.');
    const { GoogleGenAI } = await import('@google/genai');
    const ai = new GoogleGenAI({ apiKey });
    const params = buildGoogleOmniInteractionParams(provider, request);
    const created = await ai.interactions.create(params);
    const completed = await waitForInteraction(ai, created, options);
    const outputVideo = outputVideoFromInteraction(completed);
    const video = await downloadOmniVideo(ai, outputVideo, options);
    return {
      ok: true,
      status: 'succeeded',
      taskId: completed.id,
      interactionId: completed.id,
      parentInteractionId: params.previous_interaction_id,
      videos: [{ ...video, providerInteractionId: completed.id }],
      raw: completed,
    };
  } catch (error) {
    return {
      ok: false,
      status: error?.name === 'AbortError' ? 'cancelled' : 'failed',
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

async function testGoogleOmniProvider(provider) {
  try {
    const apiKey = String(provider?.apiKey || '').trim();
    if (!apiKey) throw new Error('Google Gemini API Key is required for Omni.');
    const { GoogleGenAI } = await import('@google/genai');
    const ai = new GoogleGenAI({ apiKey });
    const model = String(provider?.model || 'gemini-omni-flash-preview').trim();
    await ai.models.get({ model });
    return { ok: true, status: 'success', message: `Google Gemini credentials can access ${model}.` };
  } catch (error) {
    return { ok: false, status: 'error', message: error instanceof Error ? error.message : String(error) };
  }
}

module.exports = {
  buildGoogleOmniInteractionParams,
  generateGoogleOmniVideo,
  omniFileNameFromUri,
  outputVideoFromInteraction,
  testGoogleOmniProvider,
};
