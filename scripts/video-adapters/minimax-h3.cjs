const MAX_VIDEO_DOWNLOAD_BYTES = 220 * 1024 * 1024;

function cleanBaseUrl(value) {
  return String(value || '').trim().replace(/\/+$/, '');
}

function joinMiniMaxUrl(baseUrl, path) {
  const base = cleanBaseUrl(baseUrl) || 'https://api.minimax.io';
  const suffix = String(path || '').replace(/^\/+/, '');
  if (/\/v2$/i.test(base) && /^v2\//i.test(suffix)) {
    return `${base}/${suffix.slice(3)}`;
  }
  return `${base}/${suffix}`;
}

function authorizationHeaders(provider) {
  const apiKey = String(provider?.apiKey || '').trim();
  if (!apiKey) throw new Error('MiniMax API Key is required.');
  return {
    Accept: 'application/json',
    Authorization: apiKey.toLowerCase().startsWith('bearer ') ? apiKey : `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
  };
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

async function readJson(response, url) {
  const text = await response.text();
  let payload = {};
  if (text.trim()) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = { raw: text };
    }
  }
  if (!response.ok) {
    const detail = payload?.error?.message || payload?.message || text || `HTTP ${response.status}`;
    const error = new Error(`MiniMax request failed (${response.status}) at ${url}: ${String(detail).slice(0, 600)}`);
    error.status = response.status;
    error.payload = payload;
    throw error;
  }
  return payload;
}

async function minimaxJson(provider, path, init = {}) {
  const url = joinMiniMaxUrl(provider?.baseUrl, path);
  const response = await fetch(url, {
    ...init,
    headers: {
      ...authorizationHeaders(provider),
      ...(init.headers || {}),
    },
  });
  return readJson(response, url);
}

function clampedDuration(value) {
  const duration = Number(value);
  return Number.isFinite(duration) ? Math.max(4, Math.min(15, Math.round(duration))) : 5;
}

function h3Resolution(value) {
  return String(value || '').toLowerCase() === '2k' ? '2K' : '768P';
}

function h3Ratio(value, operation) {
  const ratio = String(value || '').trim();
  const supported = ['adaptive', '21:9', '16:9', '4:3', '1:1', '3:4', '9:16'];
  if (operation === 'image-to-video' || operation === 'first-last-frame') return 'adaptive';
  if (operation === 'text-to-video' && ratio === 'adaptive') return '16:9';
  return supported.includes(ratio) ? ratio : operation === 'text-to-video' ? '16:9' : 'adaptive';
}

function mediaRole(media, operation, index) {
  const explicit = String(media?.role || '').trim();
  if (operation === 'image-to-video') return 'first_frame';
  if (operation === 'first-last-frame') {
    if (explicit === 'first_frame' || explicit === 'last_frame') return explicit;
    return index === 0 ? 'first_frame' : 'last_frame';
  }
  if (media?.kind === 'image') return 'reference_image';
  if (media?.kind === 'video') return 'reference_video';
  if (media?.kind === 'audio') return 'reference_audio';
  return explicit;
}

function h3MediaContent(media, role) {
  const url = String(media?.url || '').trim();
  if (!url) return undefined;
  if (media.kind === 'image') return { type: 'image_url', image_url: { url }, role };
  if (media.kind === 'video') return { type: 'video_url', video_url: { url }, role };
  if (media.kind === 'audio') return { type: 'audio_url', audio_url: { url }, role };
  return undefined;
}

function buildMiniMaxH3Content(request) {
  const prompt = String(request?.prompt || '').trim();
  if (!prompt) throw new Error('MiniMax H3 requires a non-empty video prompt.');
  if (prompt.length > 7000) throw new Error('MiniMax H3 prompt must not exceed 7000 characters.');
  const operation = String(request?.operation || 'text-to-video');
  const media = Array.isArray(request?.media) ? request.media.filter((item) => item?.url) : [];
  const selected = operation === 'image-to-video'
    ? media.filter((item) => item.kind === 'image').slice(0, 1)
    : operation === 'first-last-frame'
      ? media.filter((item) => item.kind === 'image').slice(0, 2)
      : operation === 'video-edit'
        ? media.filter((item) => item.kind === 'video').slice(0, 1)
        : media.slice(0, 12);
  const content = [{ type: 'text', text: prompt }];
  selected.forEach((item, index) => {
    const mapped = h3MediaContent(item, mediaRole(item, operation, index));
    if (mapped) content.push(mapped);
  });
  return content;
}

function buildMiniMaxH3GenerationBody(provider, request) {
  const operation = String(request?.operation || 'text-to-video');
  if (operation === 'video-upscale') {
    throw new Error('Use the MiniMax H3 regeneration request for video-upscale.');
  }
  return {
    model: String(request?.model || provider?.model || 'MiniMax-H3').trim() || 'MiniMax-H3',
    content: buildMiniMaxH3Content(request),
    resolution: h3Resolution(request?.resolution),
    duration: clampedDuration(request?.durationSeconds),
    ratio: h3Ratio(request?.aspectRatio, operation),
  };
}

function buildMiniMaxH3ContextIRBody(provider, request) {
  const generation = buildMiniMaxH3GenerationBody(provider, request);
  return {
    model: generation.model,
    content: generation.content,
    duration: generation.duration,
    ratio: generation.ratio,
  };
}

function buildMiniMaxH3RegenerationBody(provider, request) {
  const sourceVideo = (Array.isArray(request?.media) ? request.media : [])
    .find((item) => item?.kind === 'video' && item?.sourceTaskId);
  const sourceTaskId = String(
    request?.options?.modelOptions?.source_task_id || sourceVideo?.sourceTaskId || '',
  ).trim();
  if (!sourceTaskId) {
    throw new Error('MiniMax H3 2K regeneration requires the source H3 task ID.');
  }
  return {
    model: String(request?.model || provider?.model || 'MiniMax-H3').trim() || 'MiniMax-H3',
    source_task_id: sourceTaskId,
    resolution: '2K',
    aigc_watermark: Boolean(request?.options?.watermark),
  };
}

function taskFailureMessage(task) {
  const error = task?.error;
  if (typeof error === 'string') return error;
  if (error?.message) return String(error.message);
  return `MiniMax H3 task failed with status ${task?.status || 'unknown'}.`;
}

async function pollMiniMaxH3Task(provider, taskId, options = {}) {
  const deadline = Date.now() + Number(options.timeoutMs || 900000);
  while (Date.now() < deadline) {
    if (options.signal?.aborted) throw abortError();
    await delay(Number(options.pollIntervalMs || 10000), options.signal);
    const payload = await minimaxJson(
      provider,
      `/v2/query/video_generation/${encodeURIComponent(taskId)}`,
      { method: 'GET', signal: options.signal },
    );
    const task = payload?.task || payload;
    const status = String(task?.status || '').toLowerCase();
    if (status === 'succeeded') return task;
    if (status === 'failed' || status === 'cancelled') throw new Error(taskFailureMessage(task));
  }
  throw new Error(`MiniMax H3 task timed out: ${taskId}.`);
}

async function downloadVideo(url, signal) {
  const response = await fetch(url, { headers: { Accept: 'video/*,*/*' }, signal });
  if (!response.ok) throw new Error(`Unable to download MiniMax H3 video (${response.status}).`);
  const size = Number(response.headers.get('content-length') || 0);
  if (size > MAX_VIDEO_DOWNLOAD_BYTES) throw new Error(`MiniMax H3 video is too large (${size} bytes).`);
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length > MAX_VIDEO_DOWNLOAD_BYTES) throw new Error(`MiniMax H3 video is too large (${buffer.length} bytes).`);
  const mimeType = (response.headers.get('content-type') || 'video/mp4').split(';')[0] || 'video/mp4';
  return {
    url,
    dataUrl: `data:${mimeType};base64,${buffer.toString('base64')}`,
    mimeType,
    name: 'minimax-h3-video.mp4',
  };
}

async function submitMiniMaxTask(provider, path, body, options) {
  const payload = await minimaxJson(provider, path, {
    method: 'POST',
    body: JSON.stringify(body),
    signal: options.signal,
  });
  const taskId = String(payload?.task_id || payload?.taskId || '').trim();
  if (!taskId) throw new Error(`MiniMax H3 did not return a task ID: ${JSON.stringify(payload).slice(0, 600)}`);
  return { taskId, payload };
}

async function generateMiniMaxH3Video(provider, request, options = {}) {
  try {
    let effectiveRequest = request;
    let contextTask;
    if (request?.options?.modelOptions?.context_ir && request?.operation !== 'video-upscale') {
      const contextSubmit = await submitMiniMaxTask(
        provider,
        '/v2/h3_context_ir',
        buildMiniMaxH3ContextIRBody(provider, request),
        options,
      );
      contextTask = await pollMiniMaxH3Task(provider, contextSubmit.taskId, options);
      const enhancedPrompt = String(contextTask?.content?.prompt || '').trim();
      if (!enhancedPrompt) throw new Error('MiniMax H3 Context-IR completed without an enhanced prompt.');
      effectiveRequest = { ...request, prompt: enhancedPrompt };
    }

    const upscale = effectiveRequest?.operation === 'video-upscale';
    const body = upscale
      ? buildMiniMaxH3RegenerationBody(provider, effectiveRequest)
      : buildMiniMaxH3GenerationBody(provider, effectiveRequest);
    const submitted = await submitMiniMaxTask(
      provider,
      upscale ? '/v2/video_regeneration' : '/v2/video_generation',
      body,
      options,
    );
    const task = await pollMiniMaxH3Task(provider, submitted.taskId, options);
    const url = String(task?.content?.url || '').trim();
    if (!url) throw new Error('MiniMax H3 completed without a video URL.');
    const video = await downloadVideo(url, options.signal);
    return {
      ok: true,
      status: 'succeeded',
      taskId: submitted.taskId,
      videos: [video],
      raw: { task, contextTask },
    };
  } catch (error) {
    return {
      ok: false,
      status: error?.name === 'AbortError' ? 'cancelled' : 'failed',
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

async function testMiniMaxH3Provider(provider) {
  try {
    await minimaxJson(provider, '/v2/query/video_generation?page_num=1&page_size=1', { method: 'GET' });
    return { ok: true, status: 'success', message: 'MiniMax H3 credentials were accepted; no generation task was submitted.' };
  } catch (error) {
    return { ok: false, status: 'error', message: error instanceof Error ? error.message : String(error) };
  }
}

module.exports = {
  buildMiniMaxH3Content,
  buildMiniMaxH3ContextIRBody,
  buildMiniMaxH3GenerationBody,
  buildMiniMaxH3RegenerationBody,
  generateMiniMaxH3Video,
  pollMiniMaxH3Task,
  testMiniMaxH3Provider,
};
