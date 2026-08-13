const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

let xaiVideoClientConstructor;

function parseDataUrl(value) {
  const match = String(value || '').match(/^data:([^;,]+);base64,(.+)$/s);
  if (!match) return undefined;
  return { mimeType: match[1], bytes: match[2] };
}

function cleanBaseUrl(value) {
  return String(value || '').trim().replace(/\/+$/, '');
}

function joinUrl(baseUrl, suffix) {
  const base = cleanBaseUrl(baseUrl);
  const tail = String(suffix || '').trim().replace(/^\/+/, '');
  if (!base) return tail;
  if (!tail) return base;
  if (/\/v1$/i.test(base) && /^v1\//i.test(tail)) {
    return `${base}/${tail.slice(3)}`;
  }
  return `${base}/${tail}`;
}

function googleImage(media) {
  if (!media) return undefined;
  const inline = parseDataUrl(media.url);
  if (inline) return { imageBytes: inline.bytes, mimeType: media.mimeType || inline.mimeType };
  if (/^gs:\/\//i.test(media.url)) return { gcsUri: media.url, mimeType: media.mimeType || undefined };
  throw new Error('VEO image input must be a local Base64 image or a Google Cloud Storage URI.');
}

function googleVideo(media) {
  if (!media) return undefined;
  const inline = parseDataUrl(media.url);
  if (inline) return { videoBytes: inline.bytes, mimeType: media.mimeType || inline.mimeType };
  return { uri: media.url, mimeType: media.mimeType || undefined };
}

function buildGoogleVeoParameters(provider, request) {
  const media = Array.isArray(request?.media) ? request.media : [];
  const images = media.filter((item) => item?.kind === 'image');
  const videos = media.filter((item) => item?.kind === 'video');
  const operation = String(request?.operation || 'text-to-video');
  const options = request?.options || {};
  const modelOptions = options.modelOptions || {};
  const model = String(request?.model || provider?.model || '').trim();
  const requestedResolution = operation === 'video-extend' ? '720p' : String(request?.resolution || '720p');
  const config = {
    numberOfVideos: 1,
    durationSeconds: operation === 'video-extend'
      ? 7
      : requestedResolution === '1080p'
        ? 8
        : Number(request?.durationSeconds || 4),
    aspectRatio: String(request?.aspectRatio || '16:9'),
    resolution: requestedResolution,
  };
  if (options.negativePrompt && operation !== 'video-extend') config.negativePrompt = String(options.negativePrompt);
  if (
    operation !== 'video-extend' &&
    ['allow_adult', 'dont_allow'].includes(String(modelOptions.person_generation || ''))
  ) {
    config.personGeneration = String(modelOptions.person_generation);
  }

  const params = {
    model,
    prompt: String(request?.prompt || '').trim(),
    config,
  };
  if (operation === 'video-extend') {
    const sourceVideo = videos.find((item) => item.role === 'source_video') || videos[0];
    if (!sourceVideo) throw new Error('VEO video extension requires a Veo-generated source video.');
    params.video = googleVideo(sourceVideo);
  } else if (operation === 'reference-to-video') {
    if (model !== 'veo-3.1-generate-preview') {
      throw new Error('VEO reference-to-video is supported only by veo-3.1-generate-preview.');
    }
    if (!images.length) throw new Error('VEO reference-to-video requires at least one reference image.');
    config.aspectRatio = '16:9';
    config.resolution = '720p';
    config.referenceImages = images.slice(0, 3).map((item) => ({
      image: googleImage(item),
      referenceType: 'ASSET',
    }));
  } else if (operation === 'first-last-frame') {
    const firstFrame = images.find((item) => item.role === 'first_frame') || images[0];
    const lastFrame = images.find((item) => item.role === 'last_frame') || images[1];
    if (!firstFrame || !lastFrame) throw new Error('VEO first/last-frame generation requires two images.');
    params.image = googleImage(firstFrame);
    config.lastFrame = googleImage(lastFrame);
  } else if (operation === 'image-to-video') {
    const firstFrame = images.find((item) => item.role === 'first_frame') || images[0];
    if (!firstFrame) throw new Error('VEO image-to-video requires an image input.');
    params.image = googleImage(firstFrame);
  } else if (operation !== 'text-to-video') {
    throw new Error(`VEO operation is not implemented: ${operation}`);
  }
  return params;
}

function buildGoogleClientOptions(provider) {
  const authMode = String(provider?.authMode || '').trim();
  const project = String(provider?.projectId || '').trim();
  const location = String(provider?.location || '').trim() || 'us-central1';
  if (authMode === 'vertex-ai' || project) {
    if (!project) throw new Error('Google Vertex AI project ID is required.');
    return { vertexai: true, project, location };
  }
  const apiKey = String(provider?.apiKey || '').trim();
  if (!apiKey) throw new Error('Google GenAI API Key is required.');
  return { apiKey };
}

function abortError() {
  return Object.assign(new Error('Operation aborted.'), { name: 'AbortError' });
}

function delay(ms, signal) {
  if (signal?.aborted) return Promise.reject(abortError());
  return new Promise((resolve, reject) => {
    const timeoutId = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    function onAbort() {
      clearTimeout(timeoutId);
      reject(abortError());
    }
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function downloadGoogleGeneratedVideo(ai, generatedVideo) {
  const video = generatedVideo?.video;
  if (video?.videoBytes) {
    return {
      dataUrl: `data:${video.mimeType || 'video/mp4'};base64,${video.videoBytes}`,
      mimeType: video.mimeType || 'video/mp4',
    };
  }
  const downloadPath = path.join(os.tmpdir(), `canvas-veo-${crypto.randomUUID()}.mp4`);
  try {
    await ai.files.download({ file: generatedVideo, downloadPath });
    const data = fs.readFileSync(downloadPath);
    return {
      url: video?.uri,
      dataUrl: `data:${video?.mimeType || 'video/mp4'};base64,${data.toString('base64')}`,
      mimeType: video?.mimeType || 'video/mp4',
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

async function generateGoogleVeoVideo(provider, request, options = {}) {
  try {
    if (options.signal?.aborted) throw abortError();
    const { GoogleGenAI } = await import('@google/genai');
    const ai = new GoogleGenAI(buildGoogleClientOptions(provider));
    const params = buildGoogleVeoParameters(provider, request);
    if (!params.model) return { ok: false, status: 'failed', error: 'VEO model is required.' };
    let operation = await ai.models.generateVideos(params);
    const deadline = Date.now() + Number(options.timeoutMs || 900000);
    while (!operation.done && Date.now() < deadline) {
      await delay(Number(options.pollIntervalMs || 10000), options.signal);
      if (options.signal?.aborted) throw abortError();
      operation = await ai.operations.getVideosOperation({ operation });
    }
    if (!operation.done) {
      return { ok: false, status: 'failed', taskId: operation.name, error: `VEO task timed out: ${operation.name || 'unknown operation'}` };
    }
    if (operation.error) {
      return { ok: false, status: 'failed', taskId: operation.name, raw: operation.error, error: JSON.stringify(operation.error).slice(0, 800) };
    }
    const generatedVideos = operation.response?.generatedVideos || [];
    if (!generatedVideos.length) {
      const reasons = operation.response?.raiMediaFilteredReasons || [];
      return {
        ok: false,
        status: 'failed',
        taskId: operation.name,
        raw: operation.response,
        error: reasons.length ? `VEO content policy blocked the result: ${reasons.join('; ')}` : 'VEO completed without a generated video.',
      };
    }
    const videos = await Promise.all(generatedVideos.map((item) => downloadGoogleGeneratedVideo(ai, item)));
    return { ok: true, status: 'succeeded', taskId: operation.name, videos, raw: operation.response };
  } catch (error) {
    return {
      ok: false,
      status: error?.name === 'AbortError' ? 'cancelled' : 'failed',
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

async function testGoogleVeoProvider(provider) {
  try {
    const { GoogleGenAI } = await import('@google/genai');
    const ai = new GoogleGenAI(buildGoogleClientOptions(provider));
    const model = String(provider?.model || 'veo-3.1-generate-preview').trim();
    await ai.models.get({ model });
    return { ok: true, status: 'success', message: `Google GenAI credentials can access ${model}.` };
  } catch (error) {
    return { ok: false, status: 'error', message: error instanceof Error ? error.message : String(error) };
  }
}

function splitSeedanceMedia(request) {
  const media = Array.isArray(request?.media) ? request.media : [];
  return {
    images: media.filter((item) => item?.kind === 'image' && item.url),
    videos: media.filter((item) => item?.kind === 'video' && item.url),
    audios: media.filter((item) => item?.kind === 'audio' && item.url),
  };
}

function requireSeedancePublicUrls(items, label) {
  if (items.some((item) => String(item?.url || '').startsWith('data:'))) {
    throw new Error(`${label} requires a public URL or configured provider media upload.`);
  }
}

function seedanceDuration(request, modelOptions) {
  if (modelOptions.auto_duration) return -1;
  const value = Number(request?.durationSeconds);
  return Number.isFinite(value) ? Math.max(4, Math.min(15, Math.round(value))) : 5;
}

function seedanceAspectRatio(value) {
  const ratio = String(value || '').trim();
  return ['adaptive', '16:9', '9:16', '1:1', '4:3', '3:4', '21:9'].includes(ratio) ? ratio : 'adaptive';
}

function seedanceResolution(value) {
  const resolution = String(value || '').trim().toLowerCase();
  return ['480p', '720p', '1080p'].includes(resolution) ? resolution : '720p';
}

function applySeedanceTaskOptions(body, request) {
  const options = request?.options || {};
  const modelOptions = options.modelOptions || {};
  if (options.watermark) body.watermark = true;
  if (options.generateAudio !== undefined) body.generate_audio = Boolean(options.generateAudio);
  if (options.webSearch) body.tools = [{ type: 'web_search' }];
  if (modelOptions.return_last_frame) body.return_last_frame = true;
  if (Number.isFinite(Number(modelOptions.priority))) {
    body.priority = Math.max(0, Math.min(9, Math.round(Number(modelOptions.priority))));
  }
  if (Number.isFinite(Number(modelOptions.execution_expires_after))) {
    body.execution_expires_after = Math.max(
      3600,
      Math.min(259200, Math.round(Number(modelOptions.execution_expires_after))),
    );
  }
  return body;
}

function buildArkSeedanceVideoBody(provider, request) {
  const media = splitSeedanceMedia(request);
  requireSeedancePublicUrls(media.videos, 'Ark Seedance 2.0 reference video');
  requireSeedancePublicUrls(media.audios, 'Ark Seedance 2.0 reference audio');
  const content = [{ type: 'text', text: String(request?.prompt || '').trim() }];
  media.images.slice(0, 9).forEach((item) => content.push({
    type: 'image_url',
    image_url: { url: item.url },
    role: item.role || 'reference_image',
  }));
  media.videos.slice(0, 3).forEach((item) => content.push({
    type: 'video_url',
    video_url: { url: item.url },
    role: item.role === 'source_video' ? 'reference_video' : item.role || 'reference_video',
  }));
  media.audios.slice(0, 3).forEach((item) => content.push({
    type: 'audio_url',
    audio_url: { url: item.url },
    role: item.role === 'source_audio' ? 'reference_audio' : item.role || 'reference_audio',
  }));
  const modelOptions = request?.options?.modelOptions || {};
  return applySeedanceTaskOptions({
    model: String(request?.model || provider?.model || '').trim(),
    content,
    duration: seedanceDuration(request, modelOptions),
    ratio: seedanceAspectRatio(request?.aspectRatio),
    resolution: seedanceResolution(request?.resolution),
  }, request);
}

function buildSeedanceRelayVideoBody(provider, request) {
  const media = splitSeedanceMedia(request);
  const images = media.images.slice(0, 9);
  const referenceVideos = media.videos.slice(0, 3);
  const referenceAudios = media.audios.slice(0, 3);
  requireSeedancePublicUrls(referenceVideos, 'Seedance 2.0 reference video');
  requireSeedancePublicUrls(referenceAudios, 'Seedance 2.0 reference audio');
  const imageWithRoles = images
    .filter((item) => item.role === 'first_frame' || item.role === 'last_frame')
    .map((item) => ({ image_url: item.url, role: item.role, name: item.name || undefined }));
  const referenceImages = images
    .filter((item) => item.role !== 'first_frame' && item.role !== 'last_frame')
    .map((item) => item.url);
  const modelOptions = request?.options?.modelOptions || {};
  const body = {
    model: String(request?.model || provider?.model || '').trim(),
    prompt: String(request?.prompt || '').trim(),
    duration: seedanceDuration(request, modelOptions),
    size: seedanceAspectRatio(request?.aspectRatio),
    resolution: seedanceResolution(request?.resolution),
  };
  if (imageWithRoles.length) {
    body.image_with_roles = imageWithRoles;
  } else if (referenceImages.length) {
    body.image_urls = referenceImages;
    body.reference_images = referenceImages;
  } else if (images.length) {
    body.image_urls = images.map((item) => item.url);
  }
  if (referenceVideos.length) body.reference_videos = referenceVideos.map((item) => item.url);
  if (referenceAudios.length) body.reference_audios = referenceAudios.map((item) => item.url);
  return applySeedanceTaskOptions(body, request);
}

function encodeJwtPart(value) {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

function createKlingAccessToken(provider, nowSeconds = Math.floor(Date.now() / 1000)) {
  const accessKey = String(provider?.apiKey || '').trim();
  const secretKey = String(provider?.secretKey || '').trim();
  if (!accessKey) throw new Error('Kling Access Key is required.');
  if (!secretKey) throw new Error('Kling Secret Key is required.');
  const header = encodeJwtPart({ alg: 'HS256', typ: 'JWT' });
  const payload = encodeJwtPart({ iss: accessKey, exp: nowSeconds + 1800, nbf: nowSeconds - 5 });
  const unsigned = `${header}.${payload}`;
  const signature = crypto.createHmac('sha256', secretKey).update(unsigned).digest('base64url');
  return `${unsigned}.${signature}`;
}

function isKlingLegacyProvider(provider) {
  return String(provider?.authMode || '').trim() === 'kling-jwt';
}

function klingAuthorizationToken(provider) {
  if (isKlingLegacyProvider(provider)) return createKlingAccessToken(provider);
  const apiKey = String(provider?.apiKey || '').trim();
  if (!apiKey) throw new Error('Kling API Key is required.');
  return apiKey;
}

function klingImageValue(media) {
  if (!media?.url) return undefined;
  const inline = parseDataUrl(media.url);
  if (inline && inline.mimeType.startsWith('image/')) return inline.bytes;
  if (/^https?:\/\//i.test(media.url)) return media.url;
  throw new Error('Kling image input must be a Base64 image or a public HTTP(S) URL.');
}

function klingPublicMediaUrl(media, label) {
  const url = String(media?.url || '').trim();
  if (/^https?:\/\//i.test(url)) return url;
  throw new Error(`${label} must be uploaded to a public HTTP(S) URL before calling Kling.`);
}

function validateKlingMediaMetadata(media, { label, mimeTypes, maxBytes }) {
  const mimeType = String(media?.mimeType || '').trim().toLowerCase();
  if (mimeType && !mimeTypes.includes(mimeType)) {
    throw new Error(`${label} has unsupported media type: ${mimeType}.`);
  }
  const sizeBytes = Number(media?.sizeBytes);
  if (Number.isFinite(sizeBytes) && sizeBytes > maxBytes) {
    throw new Error(`${label} exceeds the official ${Math.round(maxBytes / (1024 * 1024))} MB limit.`);
  }
}

function clampedKlingNumber(value, fallback, min, max) {
  const number = Number(value);
  return Math.max(min, Math.min(max, Number.isFinite(number) ? number : fallback));
}

function appendKlingCallbackOptions(body, modelOptions) {
  const callbackUrl = String(modelOptions?.callback_url || '').trim();
  const externalTaskId = String(modelOptions?.external_task_id || '').trim();
  if (callbackUrl) body.callback_url = callbackUrl;
  if (externalTaskId) body.external_task_id = externalTaskId;
  return body;
}

function buildKlingAdvancedLipSyncBody(identifyResponse, contract) {
  const data = identifyResponse?.data || {};
  const sessionId = String(data.session_id || '').trim();
  const faces = Array.isArray(data.face_data) ? data.face_data : [];
  if (!sessionId) throw new Error('Kling face recognition did not return a session_id.');
  if (!faces.length) throw new Error('Kling did not detect a usable face in the source video.');
  const requestedFaceIndex = Math.round(clampedKlingNumber(contract?.faceIndex, 0, 0, 99));
  const face = faces[requestedFaceIndex];
  if (!face) {
    throw new Error(`Kling detected ${faces.length} face(s), but face index ${requestedFaceIndex} was requested.`);
  }
  const faceId = String(face.face_id ?? '').trim();
  if (!faceId) throw new Error('Kling face recognition returned a face without face_id.');

  const soundStartTime = Math.round(clampedKlingNumber(contract?.soundStartTime, 0, 0, 58_000));
  const soundEndTime = Math.round(clampedKlingNumber(contract?.soundEndTime, 3_000, 0, 60_000));
  const soundInsertTime = Math.round(clampedKlingNumber(contract?.soundInsertTime, 0, 0, 60_000));
  const soundFile = String(contract?.soundFile || '').trim();
  if (!soundFile) throw new Error('Kling Advanced Lip Sync requires sound_file.');
  if (soundEndTime - soundStartTime < 2_000) {
    throw new Error('Kling lip-sync audio crop must be at least 2 seconds.');
  }
  if (soundInsertTime + (soundEndTime - soundStartTime) > 60_000) {
    throw new Error('Kling lip-sync inserted audio must stay inside the official 60-second source-video limit.');
  }
  const faceStartTime = Number(face.start_time);
  const faceEndTime = Number(face.end_time);
  if (Number.isFinite(faceStartTime) && Number.isFinite(faceEndTime)) {
    const insertedEndTime = soundInsertTime + (soundEndTime - soundStartTime);
    const overlap = Math.max(0, Math.min(insertedEndTime, faceEndTime) - Math.max(soundInsertTime, faceStartTime));
    if (overlap < 2_000) {
      throw new Error('Kling lip-sync audio must overlap the selected face visibility interval by at least 2 seconds.');
    }
  }

  return appendKlingCallbackOptions({
    session_id: sessionId,
    face_choose: [{
      face_id: faceId,
      sound_file: soundFile,
      sound_insert_time: soundInsertTime,
      sound_start_time: soundStartTime,
      sound_end_time: soundEndTime,
      sound_volume: clampedKlingNumber(contract?.soundVolume, 1, 0, 2),
      original_audio_volume: clampedKlingNumber(contract?.originalAudioVolume, 1, 0, 2),
    }],
    watermark_info: { enabled: Boolean(contract?.watermark) },
  }, contract);
}

function buildKlingApi2Request(provider, request) {
  const media = Array.isArray(request?.media) ? request.media : [];
  const images = media.filter((item) => item?.kind === 'image');
  const videos = media.filter((item) => item?.kind === 'video');
  const audios = media.filter((item) => item?.kind === 'audio');
  const operation = String(request?.operation || 'text-to-video');
  const options = request?.options || {};
  const modelOptions = options.modelOptions || {};
  const model = String(request?.model || provider?.model || 'kling-o3').trim();
  if (!/^(?:kling-o3|kling-3\.0(?:-turbo)?)$/i.test(model)) {
    throw new Error(`Kling API 2.0 does not support the configured model: ${model}`);
  }
  if (operation === 'motion-control') {
    if (model.toLowerCase() !== 'kling-3.0') {
      throw new Error('Kling Motion Control is currently available only on kling-3.0.');
    }
    const appearanceImage = images.find((item) => item.role === 'reference_image') || images[0];
    const motionVideo = videos.find((item) => item.role === 'source_video') || videos[0];
    if (!appearanceImage) throw new Error('Kling Motion Control requires one appearance reference image.');
    if (!motionVideo) throw new Error('Kling Motion Control requires one motion reference video.');
    validateKlingMediaMetadata(appearanceImage, {
      label: 'Kling appearance reference image',
      mimeTypes: ['image/jpeg', 'image/png'],
      maxBytes: 50 * 1024 * 1024,
    });
    validateKlingMediaMetadata(motionVideo, {
      label: 'Kling motion reference video',
      mimeTypes: ['video/mp4', 'video/quicktime'],
      maxBytes: 100 * 1024 * 1024,
    });
    const prompt = String(request?.prompt || '').trim();
    if (prompt.length > 2500) throw new Error('Kling Motion Control prompt must not exceed 2500 characters.');
    const contents = [];
    if (prompt) contents.push({ type: 'prompt', text: prompt });
    contents.push(
      { type: 'image', url: klingPublicMediaUrl(appearanceImage, 'Kling appearance reference image') },
      { type: 'video', url: klingPublicMediaUrl(motionVideo, 'Kling motion reference video') },
    );
    const resolution = String(request?.resolution || '1080p').toLowerCase() === '720p' ? '720p' : '1080p';
    const body = {
      contents,
      settings: {
        character_orientation: modelOptions.character_orientation === 'image' ? 'image' : 'video',
        resolution,
        audio: options.generateAudio === false ? 'off' : 'original',
      },
      options: appendKlingCallbackOptions({
        watermark_info: { enabled: Boolean(options.watermark) },
      }, modelOptions),
    };
    return {
      operation,
      apiVersion: '2.0',
      submitPath: '/motion-control/kling-3.0',
      queryPath: '/tasks',
      queryMode: 'task_ids',
      body,
    };
  }
  if (operation === 'lip-sync') {
    if (model.toLowerCase() !== 'kling-3.0') {
      throw new Error('Kling Advanced Lip Sync is currently available only on kling-3.0.');
    }
    const sourceVideo = videos.find((item) => item.role === 'source_video') || videos[0];
    const sourceAudio = audios.find((item) => item.role === 'source_audio') || audios[0];
    if (!sourceVideo) throw new Error('Kling Advanced Lip Sync requires one source video.');
    if (!sourceAudio) throw new Error('Kling Advanced Lip Sync requires one source audio file.');
    validateKlingMediaMetadata(sourceVideo, {
      label: 'Kling lip-sync source video',
      mimeTypes: ['video/mp4', 'video/quicktime'],
      maxBytes: 100 * 1024 * 1024,
    });
    validateKlingMediaMetadata(sourceAudio, {
      label: 'Kling lip-sync source audio',
      mimeTypes: ['audio/mpeg', 'audio/wav', 'audio/x-wav', 'audio/mp4', 'audio/x-m4a', 'audio/aac'],
      maxBytes: 5 * 1024 * 1024,
    });
    return {
      operation,
      apiVersion: '2.0',
      workflow: 'advanced-lip-sync',
      identifyPath: '/v1/videos/identify-face',
      identifyBody: {
        video_url: klingPublicMediaUrl(sourceVideo, 'Kling lip-sync source video'),
      },
      submitPath: '/v1/videos/advanced-lip-sync',
      queryPath: '/v1/videos/advanced-lip-sync',
      queryMode: 'path',
      faceIndex: modelOptions.face_index,
      soundFile: klingPublicMediaUrl(sourceAudio, 'Kling lip-sync source audio'),
      soundStartTime: modelOptions.sound_start_time,
      soundEndTime: modelOptions.sound_end_time,
      soundInsertTime: modelOptions.sound_insert_time,
      soundVolume: modelOptions.sound_volume,
      originalAudioVolume: modelOptions.original_audio_volume,
      watermark: options.watermark,
      callback_url: modelOptions.callback_url,
      external_task_id: modelOptions.external_task_id,
    };
  }
  const settings = {
    multi_shot: Boolean(modelOptions.multi_shot),
    audio: options.generateAudio === false ? 'off' : 'native',
    resolution: String(request?.resolution || '720p').toLowerCase(),
    aspect_ratio: String(request?.aspectRatio || '16:9'),
    duration: Math.max(3, Math.min(15, Math.round(Number(request?.durationSeconds || 5)))),
  };
  const body = {
    settings,
    options: {
      watermark_info: { enabled: Boolean(options.watermark) },
    },
  };
  if (operation === 'text-to-video') {
    body.prompt = String(request?.prompt || '').trim();
    return {
      operation,
      apiVersion: '2.0',
      submitPath: `/text-to-video/${model}`,
      queryPath: '/tasks',
      queryMode: 'task_ids',
      body,
    };
  }
  if (operation === 'image-to-video' || operation === 'first-last-frame') {
    const first = images.find((item) => item.role === 'first_frame') || images[0];
    if (!first) throw new Error('Kling image-to-video requires a first-frame image.');
    const contents = [
      { type: 'prompt', text: String(request?.prompt || '').trim() },
      { type: 'first_frame', url: klingPublicMediaUrl(first, 'Kling first-frame image') },
    ];
    const last = images.find((item) => item.role === 'last_frame') || (operation === 'first-last-frame' ? images[1] : undefined);
    if (operation === 'first-last-frame' && !last) {
      throw new Error('Kling first/last-frame generation requires a last-frame image.');
    }
    if (last) contents.push({ type: 'last_frame', url: klingPublicMediaUrl(last, 'Kling last-frame image') });
    body.contents = contents;
    return {
      operation,
      apiVersion: '2.0',
      submitPath: `/image-to-video/${model}`,
      queryPath: '/tasks',
      queryMode: 'task_ids',
      body,
    };
  }
  if (operation === 'reference-to-video') {
    const referenceImages = images.slice(0, 4);
    const referenceVideo = videos.find((item) => item.role === 'reference_video') || videos[0];
    if (!referenceImages.length && !referenceVideo) {
      throw new Error('Kling O3 reference-to-video requires at least one reference image or video.');
    }
    body.contents = [
      { type: 'prompt', text: String(request?.prompt || '').trim() },
      ...referenceImages.map((item) => ({
        type: 'reference_image',
        url: klingPublicMediaUrl(item, 'Kling O3 reference image'),
      })),
    ];
    if (referenceVideo) {
      body.contents.push({ type: 'reference_video', url: klingPublicMediaUrl(referenceVideo, 'Kling O3 reference video') });
    }
    return {
      operation,
      apiVersion: '2.0',
      submitPath: `/reference-to-video/${model}`,
      queryPath: '/tasks',
      queryMode: 'task_ids',
      body,
    };
  }
  if (operation === 'video-edit') {
    const sourceVideo = videos.find((item) => item.role === 'source_video') || videos[0];
    if (!sourceVideo) throw new Error('Kling O3 video editing requires one source video.');
    body.contents = [
      { type: 'prompt', text: String(request?.prompt || '').trim() },
      { type: 'source_video', url: klingPublicMediaUrl(sourceVideo, 'Kling O3 source video') },
      ...images.slice(0, 4).map((item) => ({
        type: 'reference_image',
        url: klingPublicMediaUrl(item, 'Kling O3 edit reference image'),
      })),
    ];
    body.settings.keep_original_sound = modelOptions.keep_original_sound !== false;
    delete body.settings.duration;
    return {
      operation,
      apiVersion: '2.0',
      submitPath: `/video-edit/${model}`,
      queryPath: '/tasks',
      queryMode: 'task_ids',
      body,
    };
  }
  throw new Error(`Kling API 2.0 operation is not implemented: ${operation}`);
}

function buildKlingRequest(provider, request) {
  if (!isKlingLegacyProvider(provider)) return buildKlingApi2Request(provider, request);
  const media = Array.isArray(request?.media) ? request.media : [];
  const images = media.filter((item) => item?.kind === 'image');
  const videos = media.filter((item) => item?.kind === 'video');
  const audios = media.filter((item) => item?.kind === 'audio');
  const operation = String(request?.operation || 'text-to-video');
  const options = request?.options || {};
  const modelOptions = options.modelOptions || {};
  const body = {
    model_name: String(request?.model || provider?.model || '').trim(),
    prompt: String(request?.prompt || '').trim(),
    mode: String(request?.qualityMode || modelOptions.quality_mode || modelOptions.mode || 'standard') === 'pro' ? 'pro' : 'std',
    duration: String(Number(request?.durationSeconds || 5) >= 10 ? 10 : 5),
    aspect_ratio: String(request?.aspectRatio || '16:9'),
  };
  if (
    options.negativePrompt &&
    ['text-to-video', 'image-to-video', 'first-last-frame', 'reference-to-video'].includes(operation)
  ) {
    body.negative_prompt = String(options.negativePrompt);
  }
  if (Number.isFinite(Number(modelOptions.cfg_scale))) body.cfg_scale = Number(modelOptions.cfg_scale);
  const cameraControlType = String(modelOptions.camera_control_type || '').trim();
  const cameraControlValue = Number(modelOptions.camera_control_value || 0);
  if (['horizontal', 'vertical', 'pan', 'tilt', 'roll', 'zoom'].includes(cameraControlType)) {
    body.camera_control = {
      type: 'simple',
      config: {
        horizontal: 0,
        vertical: 0,
        pan: 0,
        tilt: 0,
        roll: 0,
        zoom: 0,
        [cameraControlType]: Math.max(-10, Math.min(10, Number.isFinite(cameraControlValue) ? cameraControlValue : 0)),
      },
    };
  } else if (typeof modelOptions.camera_control === 'string' && modelOptions.camera_control.trim()) {
    try {
      body.camera_control = JSON.parse(modelOptions.camera_control);
    } catch {
      throw new Error('Kling camera control must be valid JSON.');
    }
  }

  if (operation === 'text-to-video') {
    return { operation, submitPath: '/v1/videos/text2video', queryPath: '/v1/videos/text2video', body };
  }
  if (operation === 'image-to-video' || operation === 'first-last-frame' || operation === 'reference-to-video') {
    const first = images.find((item) => item.role === 'first_frame') || images[0];
    if (!first) throw new Error('Kling image-to-video requires an input image.');
    body.image = klingImageValue(first);
    const last = images.find((item) => item.role === 'last_frame') || (operation === 'first-last-frame' ? images[1] : undefined);
    if (last) body.image_tail = klingImageValue(last);
    return { operation, submitPath: '/v1/videos/image2video', queryPath: '/v1/videos/image2video', body };
  }
  if (operation === 'video-extend') {
    if (!String(modelOptions.video_id || '').trim()) {
      throw new Error('Legacy Kling video extension requires the original Kling video_id. Arbitrary video URLs are not supported.');
    }
    body.video_id = String(modelOptions.video_id).trim();
    return { operation, submitPath: '/v1/videos/video-extend', queryPath: '/v1/videos/video-extend', body };
  }
  if (operation === 'lip-sync') {
    throw new Error('Kling advanced lip-sync requires identify-face and advanced-lip-sync as a two-step workflow and is not exposed as a single video operation.');
  }
  throw new Error(`Kling operation is not implemented yet: ${operation}`);
}

function buildGrokRelayVideoBody(provider, request) {
  const media = Array.isArray(request?.media) ? request.media : [];
  const images = media.filter((item) => item?.kind === 'image').slice(0, 7);
  const videos = media.filter((item) => item?.kind === 'video');
  const model = String(request?.model || provider?.model || '').trim();
  const operation = String(request?.operation || 'text-to-video');
  const body = { prompt: String(request?.prompt || '').trim(), model };

  if (operation === 'image-to-video') {
    if (!images.length) throw new Error('Grok image-to-video requires one image input.');
    body.image = { url: images[0].url };
  } else if (operation === 'reference-to-video') {
    const presetVoiceIds = Array.isArray(request?.options?.modelOptions?.preset_voice_ids)
      ? request.options.modelOptions.preset_voice_ids
      : [];
    if (!images.length && !presetVoiceIds.length) {
      throw new Error('Grok reference-to-video requires at least one reference image or preset voice.');
    }
    if (images.length) body.reference_images = images.map((item) => ({ url: item.url }));
    if (presetVoiceIds.length) {
      body.reference_audios = presetVoiceIds.slice(0, 3).map((voiceId) => ({ voice_id: String(voiceId).trim() })).filter((item) => item.voice_id);
    }
  }
  const sourceVideo = videos.find((item) => item.role === 'source_video') || videos[0];
  if (sourceVideo && (operation === 'video-edit' || operation === 'video-extend')) {
    body.video = { url: klingPublicMediaUrl(sourceVideo, 'Grok relay source video') };
  } else if (operation === 'video-edit' || operation === 'video-extend') {
    throw new Error(`Grok ${operation === 'video-edit' ? 'video editing' : 'video extension'} requires one source video.`);
  }
  if (operation !== 'video-edit' && request?.durationSeconds !== undefined && body.duration === undefined) {
    body.duration = Number(request.durationSeconds);
  }
  if (operation !== 'video-edit' && operation !== 'video-extend') {
    if (request?.aspectRatio) body.aspect_ratio = String(request.aspectRatio);
    if (request?.resolution) body.resolution = String(request.resolution).toLowerCase();
  }
  return body;
}

function collectKlingVideoUrls(value, urls = []) {
  if (!value) return urls;
  if (typeof value === 'string') {
    if (/^https?:\/\//i.test(value) && !urls.includes(value)) urls.push(value);
    return urls;
  }
  if (Array.isArray(value)) {
    value.forEach((item) => collectKlingVideoUrls(item, urls));
    return urls;
  }
  if (typeof value === 'object') {
    Object.entries(value).forEach(([key, item]) => {
      if (/video|url|output|result|data/i.test(key)) collectKlingVideoUrls(item, urls);
    });
  }
  return urls;
}

function klingTaskId(value) {
  const data = Array.isArray(value?.data) ? value.data[0] : value?.data;
  return String(data?.task_id || data?.id || value?.task_id || value?.id || '').trim();
}

function klingTaskStatus(value) {
  const data = Array.isArray(value?.data) ? value.data[0] : value?.data;
  return String(data?.task_status || data?.status || value?.task_status || value?.status || '').trim().toLowerCase();
}

async function klingJson(url, provider, init = {}) {
  const response = await fetch(url, {
    ...init,
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${klingAuthorizationToken(provider)}`,
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init.headers || {}),
    },
  });
  const text = await response.text();
  let payload = {};
  try {
    payload = text ? JSON.parse(text) : {};
  } catch {
    payload = { raw: text };
  }
  if (!response.ok || (payload.code !== undefined && Number(payload.code) !== 0)) {
    throw new Error(`Kling API request failed (${response.status}): ${JSON.stringify(payload).slice(0, 800)}`);
  }
  return payload;
}

async function downloadRemoteVideo(url, signal) {
  const response = await fetch(url, { headers: { Accept: 'video/*,*/*' }, signal });
  if (!response.ok) throw new Error(`Unable to download Kling video (${response.status}).`);
  const buffer = Buffer.from(await response.arrayBuffer());
  const mimeType = (response.headers.get('content-type') || 'video/mp4').split(';')[0];
  return { url, dataUrl: `data:${mimeType};base64,${buffer.toString('base64')}`, mimeType };
}

async function generateKlingVideo(provider, request, options = {}) {
  try {
    if (options.signal?.aborted) throw abortError();
    const baseUrl = cleanBaseUrl(provider?.baseUrl || (
      isKlingLegacyProvider(provider) ? 'https://api.klingai.com' : 'https://api-singapore.klingai.com'
    ));
    const contract = buildKlingRequest(provider, request);
    let raw;
    if (contract.workflow === 'advanced-lip-sync') {
      const identifyRaw = await klingJson(joinUrl(baseUrl, contract.identifyPath), provider, {
        method: 'POST',
        body: JSON.stringify(contract.identifyBody),
        signal: options.signal,
      });
      const lipSyncBody = buildKlingAdvancedLipSyncBody(identifyRaw, contract);
      raw = await klingJson(joinUrl(baseUrl, contract.submitPath), provider, {
        method: 'POST',
        body: JSON.stringify(lipSyncBody),
        signal: options.signal,
      });
    } else {
      raw = await klingJson(joinUrl(baseUrl, contract.submitPath), provider, {
        method: 'POST',
        body: JSON.stringify(contract.body),
        signal: options.signal,
      });
    }
    const taskId = klingTaskId(raw);
    const deadline = Date.now() + Number(options.timeoutMs || 900000);
    while (taskId && !collectKlingVideoUrls(raw).length && Date.now() < deadline) {
      const status = klingTaskStatus(raw);
      if (['failed', 'error', 'cancelled', 'canceled'].includes(status)) {
        throw new Error(String(raw?.data?.task_status_msg || raw?.message || `Kling task failed: ${status}`));
      }
      await delay(Number(options.pollIntervalMs || 5000), options.signal);
      const queryTarget = contract.queryMode === 'task_ids'
        ? `${contract.queryPath}?task_ids=${encodeURIComponent(taskId)}`
        : `${contract.queryPath}/${encodeURIComponent(taskId)}`;
      raw = await klingJson(joinUrl(baseUrl, queryTarget), provider, { method: 'GET', signal: options.signal });
    }
    const urls = collectKlingVideoUrls(raw);
    if (!urls.length) {
      return { ok: false, status: 'failed', taskId, raw, error: taskId ? `Kling task timed out: ${taskId}` : 'Kling did not return a task ID or video URL.' };
    }
    const videos = await Promise.all(urls.map((url) => downloadRemoteVideo(url, options.signal)));
    return { ok: true, status: 'succeeded', taskId, videos, raw };
  } catch (error) {
    return {
      ok: false,
      status: error?.name === 'AbortError' ? 'cancelled' : 'failed',
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

async function testKlingProvider(provider) {
  try {
    const legacy = isKlingLegacyProvider(provider);
    const baseUrl = cleanBaseUrl(provider?.baseUrl || (
      legacy ? 'https://api.klingai.com' : 'https://api-singapore.klingai.com'
    ));
    const probeUrl = legacy
      ? joinUrl(baseUrl, '/v1/videos/text2video/canvas-credential-probe')
      : joinUrl(baseUrl, '/tasks?task_ids=canvas-credential-probe-do-not-use');
    const response = await fetch(probeUrl, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${klingAuthorizationToken(provider)}`,
      },
    });
    const text = await response.text();
    if (response.status === 401 || response.status === 403) {
      return {
        ok: false,
        status: 'error',
        message: legacy ? 'Kling Access Key or Secret Key is invalid.' : 'Kling API Key is invalid.',
        raw: text.slice(0, 600),
      };
    }
    if (response.status >= 500) {
      return { ok: false, status: 'error', message: `Kling API returned HTTP ${response.status}.`, raw: text.slice(0, 600) };
    }
    return {
      ok: true,
      status: 'success',
      message: legacy
        ? 'Kling legacy endpoint is reachable and the JWT was accepted.'
        : 'Kling API 2.0 endpoint is reachable and the API Key was accepted.',
      raw: text.slice(0, 600),
    };
  } catch (error) {
    return { ok: false, status: 'error', message: error instanceof Error ? error.message : String(error) };
  }
}

function loadXaiVideoClientConstructor() {
  if (xaiVideoClientConstructor) return xaiVideoClientConstructor;
  const grpc = require('@grpc/grpc-js');
  const protoLoader = require('@grpc/proto-loader');
  const protoPath = path.join(__dirname, 'vendor', 'xai-video', 'video.proto');
  const definition = protoLoader.loadSync(protoPath, {
    keepCase: false,
    longs: String,
    enums: String,
    defaults: false,
    oneofs: true,
  });
  const loaded = grpc.loadPackageDefinition(definition);
  xaiVideoClientConstructor = loaded.xai_api?.Video;
  if (!xaiVideoClientConstructor) throw new Error('Unable to load the xAI Video gRPC service definition.');
  return xaiVideoClientConstructor;
}

function xaiGrpcEndpoint(provider) {
  const raw = String(provider?.baseUrl || 'api.x.ai:443').trim();
  if (!raw) return 'api.x.ai:443';
  if (/^https?:\/\//i.test(raw)) {
    const parsed = new URL(raw);
    return `${parsed.hostname}:${parsed.port || (parsed.protocol === 'http:' ? '80' : '443')}`;
  }
  return raw.replace(/\/+$/, '').replace(/^grpc:\/\//i, '');
}

const XAI_ASPECT_RATIOS = {
  '1:1': 'VIDEO_ASPECT_RATIO_1_1',
  '16:9': 'VIDEO_ASPECT_RATIO_16_9',
  '9:16': 'VIDEO_ASPECT_RATIO_9_16',
  '4:3': 'VIDEO_ASPECT_RATIO_4_3',
  '3:4': 'VIDEO_ASPECT_RATIO_3_4',
  '3:2': 'VIDEO_ASPECT_RATIO_3_2',
  '2:3': 'VIDEO_ASPECT_RATIO_2_3',
};

function buildXaiGrpcVideoRequest(provider, request) {
  const media = Array.isArray(request?.media) ? request.media : [];
  const images = media.filter((item) => item?.kind === 'image');
  const videos = media.filter((item) => item?.kind === 'video');
  const operation = String(request?.operation || 'text-to-video');
  const model = String(request?.model || provider?.model || 'grok-imagine-video').trim();
  const prompt = String(request?.prompt || '').trim();
  if (operation === 'video-extend') {
    const video = videos.find((item) => item.role === 'source_video') || videos[0];
    if (!video) throw new Error('Grok video extension requires a source video.');
    return {
      method: 'ExtendVideo',
      request: {
        prompt,
        model,
        video: { url: String(video.url || '').trim() },
        duration: Math.max(1, Math.min(10, Number(request?.durationSeconds || 6))),
      },
    };
  }
  const body = {
    prompt,
    model,
    duration: Math.max(1, Math.min(15, Number(request?.durationSeconds || 8))),
    aspectRatio: XAI_ASPECT_RATIOS[String(request?.aspectRatio || '16:9')] || 'VIDEO_ASPECT_RATIO_16_9',
    resolution: String(request?.resolution || '480p').toLowerCase() === '720p'
      ? 'VIDEO_RESOLUTION_720P'
      : 'VIDEO_RESOLUTION_480P',
  };
  if (operation === 'image-to-video') {
    const first = images.find((item) => item.role === 'first_frame') || images[0];
    if (!first) throw new Error('Grok image-to-video requires an image input.');
    body.image = { imageUrl: String(first.url || '').trim() };
  } else if (operation === 'reference-to-video') {
    if (!images.length) throw new Error('Grok reference-to-video requires at least one image input.');
    body.referenceImages = images.map((item) => ({ imageUrl: String(item.url || '').trim() }));
  } else if (operation === 'video-edit') {
    const video = videos.find((item) => item.role === 'source_video') || videos[0];
    if (!video) throw new Error('Grok video editing requires a source video.');
    body.video = { url: String(video.url || '').trim() };
  } else if (operation !== 'text-to-video') {
    throw new Error(`The xAI video API does not support operation: ${operation}`);
  }
  return { method: 'GenerateVideo', request: body };
}

function xaiGrpcMetadata(apiKey) {
  const grpc = require('@grpc/grpc-js');
  const metadata = new grpc.Metadata();
  metadata.set('authorization', `Bearer ${apiKey}`);
  metadata.set('xai-sdk-language', `node/${process.versions.node}`);
  metadata.set('xai-sdk-version', 'canvas-video/1');
  return metadata;
}

function xaiGrpcCall(client, method, request, metadata, deadlineMs, signal) {
  return new Promise((resolve, reject) => {
    const rpc = client[method] || client[method.charAt(0).toLowerCase() + method.slice(1)];
    if (typeof rpc !== 'function') {
      reject(new Error(`xAI gRPC method is unavailable: ${method}`));
      return;
    }
    if (signal?.aborted) {
      reject(abortError());
      return;
    }
    let settled = false;
    let call;
    const finish = (callback) => (value) => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener('abort', onAbort);
      callback(value);
    };
    const resolveOnce = finish(resolve);
    const rejectOnce = finish(reject);
    function onAbort() {
      try { call?.cancel(); } catch {}
      rejectOnce(abortError());
    }
    signal?.addEventListener('abort', onAbort, { once: true });
    call = rpc.call(client, request, metadata, { deadline: new Date(Date.now() + deadlineMs) }, (error, response) => {
      if (error) rejectOnce(error);
      else resolveOnce(response);
    });
  });
}

function createXaiGrpcClient(provider) {
  const grpc = require('@grpc/grpc-js');
  const Client = loadXaiVideoClientConstructor();
  return new Client(xaiGrpcEndpoint(provider), grpc.credentials.createSsl(), {
    'grpc.max_send_message_length': 64 * 1024 * 1024,
    'grpc.max_receive_message_length': 64 * 1024 * 1024,
    'grpc.enable_retries': 1,
    'grpc.keepalive_time_ms': 30000,
  });
}

async function generateXaiGrpcVideo(provider, request, options = {}) {
  const apiKey = String(provider?.apiKey || '').trim();
  if (!apiKey) return { ok: false, status: 'failed', error: 'xAI API Key is required.' };
  const client = createXaiGrpcClient(provider);
  const metadata = xaiGrpcMetadata(apiKey);
  try {
    const contract = buildXaiGrpcVideoRequest(provider, request);
    const start = await xaiGrpcCall(client, contract.method, contract.request, metadata, 60000, options.signal);
    const taskId = String(start?.requestId || start?.request_id || '').trim();
    if (!taskId) throw new Error('xAI did not return a deferred request ID.');
    const deadline = Date.now() + Number(options.timeoutMs || 900000);
    let raw;
    while (Date.now() < deadline) {
      raw = await xaiGrpcCall(client, 'GetDeferredVideo', { requestId: taskId }, metadata, 60000, options.signal);
      const status = String(raw?.status || '').toUpperCase();
      if (status === 'DONE') {
        const result = raw.response || {};
        if (result.error?.message) throw new Error(`${result.error.code || 'xai_video_error'}: ${result.error.message}`);
        if (!result.video?.respectModeration) {
          throw new Error('xAI moderation blocked the generated video.');
        }
        const url = String(result.video?.url || '').trim();
        if (!url) throw new Error('xAI completed without a video URL.');
        const video = await downloadRemoteVideo(url, options.signal);
        return { ok: true, status: 'succeeded', taskId, videos: [video], raw };
      }
      if (status === 'FAILED' || status === 'EXPIRED') {
        const result = raw.response || {};
        throw new Error(result.error?.message || `xAI video task ${status.toLowerCase()}: ${taskId}`);
      }
      await delay(Number(options.pollIntervalMs || 3000), options.signal);
    }
    return { ok: false, status: 'failed', taskId, raw, error: `xAI video task timed out: ${taskId}` };
  } catch (error) {
    return {
      ok: false,
      status: error?.name === 'AbortError' ? 'cancelled' : 'failed',
      error: error instanceof Error ? error.message : String(error),
    };
  } finally {
    client.close();
  }
}

async function testXaiGrpcProvider(provider) {
  const apiKey = String(provider?.apiKey || '').trim();
  if (!apiKey) return { ok: false, status: 'error', message: 'xAI API Key is required.' };
  const grpc = require('@grpc/grpc-js');
  const client = createXaiGrpcClient(provider);
  try {
    await xaiGrpcCall(
      client,
      'GetDeferredVideo',
      { requestId: 'canvas-credential-probe-do-not-use' },
      xaiGrpcMetadata(apiKey),
      12000,
    );
    return { ok: true, status: 'success', message: 'xAI gRPC endpoint is reachable and credentials were accepted.' };
  } catch (error) {
    if (error?.code === grpc.status.NOT_FOUND || error?.code === grpc.status.INVALID_ARGUMENT) {
      return { ok: true, status: 'success', message: 'xAI gRPC endpoint is reachable and credentials were accepted.' };
    }
    return { ok: false, status: 'error', message: error instanceof Error ? error.message : String(error) };
  } finally {
    client.close();
  }
}

module.exports = {
  buildArkSeedanceVideoBody,
  buildGrokRelayVideoBody,
  buildGoogleClientOptions,
  buildGoogleVeoParameters,
  buildKlingAdvancedLipSyncBody,
  buildKlingRequest,
  buildSeedanceRelayVideoBody,
  buildXaiGrpcVideoRequest,
  collectKlingVideoUrls,
  createKlingAccessToken,
  generateGoogleVeoVideo,
  generateKlingVideo,
  generateXaiGrpcVideo,
  loadXaiVideoClientConstructor,
  parseDataUrl,
  testGoogleVeoProvider,
  testKlingProvider,
  testXaiGrpcProvider,
};
