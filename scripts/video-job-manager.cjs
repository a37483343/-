const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const ACTIVE_VIDEO_JOB_STATUSES = new Set(['queued', 'processing']);
const TERMINAL_VIDEO_JOB_STATUSES = new Set(['succeeded', 'failed', 'cancelled', 'interrupted']);
const DEFAULT_JOB_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
const MEDIA_CACHE_SCHEME = 'canvas-media:';

function isPathInside(parentPath, childPath) {
  const parent = path.resolve(parentPath);
  const child = path.resolve(childPath);
  const relative = path.relative(parent, child);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

function safeJsonClone(value) {
  return JSON.parse(JSON.stringify(value ?? {}));
}

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function parseDataUrl(value) {
  const match = String(value || '').match(/^data:([^;,]+);base64,(.+)$/s);
  if (!match) return undefined;
  return {
    mimeType: match[1].trim().toLowerCase(),
    buffer: Buffer.from(match[2], 'base64'),
  };
}

function extensionForMimeType(mimeType) {
  const normalized = String(mimeType || '').toLowerCase();
  const known = {
    'image/png': '.png',
    'image/jpeg': '.jpg',
    'image/webp': '.webp',
    'video/mp4': '.mp4',
    'video/webm': '.webm',
    'video/quicktime': '.mov',
    'audio/mpeg': '.mp3',
    'audio/mp4': '.m4a',
    'audio/wav': '.wav',
    'audio/x-wav': '.wav',
    'audio/ogg': '.ogg',
  };
  return known[normalized] || '.bin';
}

function mimeTypeFromExtension(filePath, fallback = 'application/octet-stream') {
  const extension = path.extname(filePath).toLowerCase();
  const known = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.mp4': 'video/mp4',
    '.webm': 'video/webm',
    '.mov': 'video/quicktime',
    '.mp3': 'audio/mpeg',
    '.m4a': 'audio/mp4',
    '.wav': 'audio/wav',
    '.ogg': 'audio/ogg',
  };
  return known[extension] || fallback;
}

function atomicWriteJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const temporaryPath = `${filePath}.${process.pid}.${crypto.randomUUID()}.tmp`;
  fs.writeFileSync(temporaryPath, JSON.stringify(value, null, 2), 'utf8');
  fs.renameSync(temporaryPath, filePath);
}

function normalizeLoadedJobs(value) {
  const jobs = Array.isArray(value?.jobs) ? value.jobs : [];
  return jobs.filter((job) => job && typeof job.id === 'string' && typeof job.status === 'string');
}

function createVideoJobManager({
  appDir,
  generateVideo,
  preparePayload,
  maxInputBytes = 64 * 1024 * 1024,
  maxResultBytes = 220 * 1024 * 1024,
  retentionMs = DEFAULT_JOB_RETENTION_MS,
  now = () => Date.now(),
} = {}) {
  if (!appDir) throw new Error('Video job manager appDir is required.');
  if (typeof generateVideo !== 'function') throw new Error('Video job manager generateVideo callback is required.');

  const rootDir = path.join(path.resolve(appDir), 'video-jobs');
  const mediaDir = path.join(rootDir, 'media-cache');
  const resultDir = path.join(rootDir, 'results');
  const statePath = path.join(rootDir, 'jobs.json');
  fs.mkdirSync(mediaDir, { recursive: true });
  fs.mkdirSync(resultDir, { recursive: true });

  const jobs = new Map();
  const runtimeProviders = new Map();
  const controllers = new Map();

  try {
    if (fs.existsSync(statePath)) {
      const loaded = normalizeLoadedJobs(JSON.parse(fs.readFileSync(statePath, 'utf8')));
      for (const rawJob of loaded) {
        const job = safeJsonClone(rawJob);
        if (ACTIVE_VIDEO_JOB_STATUSES.has(job.status)) {
          job.status = 'interrupted';
          job.error = 'The local video sidecar restarted before this task completed. Retry to continue with the saved inputs.';
          job.recoverable = true;
          job.updatedAt = new Date(now()).toISOString();
          job.endedAt = job.updatedAt;
        }
        jobs.set(job.id, job);
      }
    }
  } catch {
    // Corrupt job history must not stop the sidecar. A new state file is written on the next mutation.
  }

  function persist() {
    atomicWriteJson(statePath, {
      version: 1,
      jobs: Array.from(jobs.values()),
    });
  }

  persist();

  function cacheFileForKey(cacheKey) {
    const match = String(cacheKey || '').match(/^canvas-media:([a-f0-9]{64})(\.[a-z0-9]+)$/i);
    if (!match) throw new Error(`Invalid cached video media key: ${cacheKey}`);
    const filePath = path.join(mediaDir, `${match[1]}${match[2].toLowerCase()}`);
    if (!isPathInside(mediaDir, filePath)) throw new Error('Cached video media path escaped its storage directory.');
    return filePath;
  }

  function stageRequest(request) {
    const next = safeJsonClone(request);
    let totalBytes = 0;
    next.media = Array.isArray(next.media) ? next.media.map((item) => {
      const parsed = parseDataUrl(item?.url);
      if (!parsed) return item;
      totalBytes += parsed.buffer.length;
      if (totalBytes > maxInputBytes) {
        throw new Error(`Video input media exceeds the ${maxInputBytes} byte local staging limit.`);
      }
      const mimeType = String(item?.mimeType || parsed.mimeType || 'application/octet-stream').toLowerCase();
      const extension = extensionForMimeType(mimeType);
      const digest = sha256(parsed.buffer);
      const cacheKey = `${MEDIA_CACHE_SCHEME}${digest}${extension}`;
      const filePath = cacheFileForKey(cacheKey);
      if (!fs.existsSync(filePath)) fs.writeFileSync(filePath, parsed.buffer);
      return {
        ...item,
        url: cacheKey,
        mimeType,
        sizeBytes: parsed.buffer.length,
        sha256: digest,
      };
    }) : [];
    return next;
  }

  function materializeRequest(stagedRequest) {
    const next = safeJsonClone(stagedRequest);
    next.media = Array.isArray(next.media) ? next.media.map((item) => {
      if (!String(item?.url || '').startsWith(MEDIA_CACHE_SCHEME)) return item;
      const filePath = cacheFileForKey(item.url);
      if (!fs.existsSync(filePath)) {
        throw new Error(`Cached video input is missing: ${item.name || item.url}`);
      }
      const mimeType = item.mimeType || mimeTypeFromExtension(filePath);
      return {
        ...item,
        url: `data:${mimeType};base64,${fs.readFileSync(filePath).toString('base64')}`,
      };
    }) : [];
    return next;
  }

  function sanitizedProvider(provider) {
    const next = safeJsonClone(provider);
    next.apiKey = '';
    next.secretKey = '';
    if (next.mediaUpload && typeof next.mediaUpload === 'object') {
      next.mediaUpload.accessKey = '';
      next.mediaUpload.secretKey = '';
      next.mediaUpload.sessionToken = '';
    }
    return next;
  }

  function requestFingerprint(provider, request) {
    return sha256(JSON.stringify({
      providerId: provider?.id || '',
      protocol: provider?.protocol || '',
      model: request?.model || provider?.model || '',
      request,
    }));
  }

  function activeJobFor(projectId, nodeId, fingerprint) {
    if (!projectId || !nodeId) return undefined;
    return Array.from(jobs.values()).find((job) => (
      job.projectId === projectId &&
      job.nodeId === nodeId &&
      job.requestFingerprint === fingerprint &&
      ACTIVE_VIDEO_JOB_STATUSES.has(job.status)
    ));
  }

  function storedResultFromGeneration(job, result) {
    const videos = [];
    const lastFrames = [];
    let totalBytes = 0;
    for (const [index, video] of (result?.videos || []).entries()) {
      const parsed = parseDataUrl(video?.dataUrl);
      if (!parsed) {
        videos.push({
          url: video?.url,
          mimeType: video?.mimeType || 'video/mp4',
          name: video?.name || `generated-video-${index + 1}.mp4`,
        });
        continue;
      }
      totalBytes += parsed.buffer.length;
      if (totalBytes > maxResultBytes) {
        throw new Error(`Generated video results exceed the ${maxResultBytes} byte local storage limit.`);
      }
      const mimeType = video?.mimeType || parsed.mimeType || 'video/mp4';
      const extension = extensionForMimeType(mimeType);
      const filePath = path.join(resultDir, `${job.id}-${index + 1}${extension}`);
      fs.writeFileSync(filePath, parsed.buffer);
      videos.push({
        filePath,
        url: video?.url,
        mimeType,
        name: video?.name || `generated-video-${index + 1}${extension}`,
        sizeBytes: parsed.buffer.length,
      });
    }
    for (const [index, frame] of (result?.lastFrames || []).entries()) {
      const parsed = parseDataUrl(frame?.dataUrl);
      if (!parsed) {
        lastFrames.push({
          url: frame?.url,
          mimeType: frame?.mimeType || 'image/png',
          name: frame?.name || `generated-last-frame-${index + 1}.png`,
        });
        continue;
      }
      totalBytes += parsed.buffer.length;
      if (totalBytes > maxResultBytes) {
        throw new Error(`Generated video results exceed the ${maxResultBytes} byte local storage limit.`);
      }
      const mimeType = frame?.mimeType || parsed.mimeType || 'image/png';
      const extension = extensionForMimeType(mimeType);
      const filePath = path.join(resultDir, `${job.id}-last-frame-${index + 1}${extension}`);
      fs.writeFileSync(filePath, parsed.buffer);
      lastFrames.push({
        filePath,
        url: frame?.url,
        mimeType,
        name: frame?.name || `generated-last-frame-${index + 1}${extension}`,
        sizeBytes: parsed.buffer.length,
      });
    }
    return {
      ok: Boolean(result?.ok),
      status: result?.status || (result?.ok ? 'succeeded' : 'failed'),
      taskId: result?.taskId,
      interactionId: result?.interactionId,
      parentInteractionId: result?.parentInteractionId,
      error: result?.error,
      videos,
      lastFrames,
    };
  }

  function publicResult(storedResult, includeResult) {
    if (!storedResult) return undefined;
    const result = {
      ok: Boolean(storedResult.ok),
      status: storedResult.status,
      taskId: storedResult.taskId,
      interactionId: storedResult.interactionId,
      parentInteractionId: storedResult.parentInteractionId,
      error: storedResult.error,
    };
    if (!includeResult || !Array.isArray(storedResult.videos)) return result;
    result.videos = storedResult.videos.map((video) => {
      if (!video.filePath) return video;
      const filePath = path.resolve(video.filePath);
      if (!isPathInside(resultDir, filePath) || !fs.existsSync(filePath)) {
        return { ...video, filePath: undefined, dataUrl: '' };
      }
      const mimeType = video.mimeType || mimeTypeFromExtension(filePath, 'video/mp4');
      return {
        url: video.url,
        mimeType,
        name: video.name,
        dataUrl: `data:${mimeType};base64,${fs.readFileSync(filePath).toString('base64')}`,
      };
    });
    result.lastFrames = Array.isArray(storedResult.lastFrames) ? storedResult.lastFrames.map((frame) => {
      if (!frame.filePath) return frame;
      const filePath = path.resolve(frame.filePath);
      if (!isPathInside(resultDir, filePath) || !fs.existsSync(filePath)) {
        return { ...frame, filePath: undefined, dataUrl: '' };
      }
      const mimeType = frame.mimeType || mimeTypeFromExtension(filePath, 'image/png');
      return {
        url: frame.url,
        mimeType,
        name: frame.name,
        dataUrl: `data:${mimeType};base64,${fs.readFileSync(filePath).toString('base64')}`,
      };
    }) : [];
    return result;
  }

  function publicJob(job, { includeResult = false } = {}) {
    return {
      id: job.id,
      projectId: job.projectId,
      nodeId: job.nodeId,
      status: job.status,
      attempt: job.attempt,
      providerId: job.provider?.id,
      providerLabel: job.provider?.label,
      protocol: job.provider?.protocol,
      model: job.request?.model || job.provider?.model,
      operation: job.request?.operation,
      requestFingerprint: job.requestFingerprint,
      taskId: job.taskId || job.result?.taskId,
      error: job.error,
      recoverable: Boolean(job.recoverable),
      createdAt: job.createdAt,
      startedAt: job.startedAt,
      updatedAt: job.updatedAt,
      endedAt: job.endedAt,
      result: publicResult(job.result, includeResult),
    };
  }

  async function run(jobId) {
    const job = jobs.get(jobId);
    if (!job || job.status !== 'queued') return;
    const provider = runtimeProviders.get(jobId);
    if (!provider) {
      job.status = 'interrupted';
      job.error = 'Provider credentials are required to resume this saved video task.';
      job.recoverable = true;
      job.updatedAt = new Date(now()).toISOString();
      job.endedAt = job.updatedAt;
      persist();
      return;
    }
    const controller = new AbortController();
    controllers.set(jobId, controller);
    job.status = 'processing';
    job.startedAt = job.startedAt || new Date(now()).toISOString();
    job.updatedAt = new Date(now()).toISOString();
    job.error = undefined;
    job.recoverable = false;
    persist();
    try {
      const request = materializeRequest(job.request);
      let payload = { provider, request };
      if (typeof preparePayload === 'function') {
        payload = await preparePayload(payload, { signal: controller.signal, job: publicJob(job) });
      }
      const generated = await generateVideo(payload, { signal: controller.signal, job: publicJob(job) });
      if (controller.signal.aborted || job.status === 'cancelled') return;
      job.taskId = generated?.taskId;
      job.result = storedResultFromGeneration(job, generated);
      job.status = generated?.ok ? 'succeeded' : 'failed';
      job.error = generated?.error;
      job.recoverable = !generated?.ok;
    } catch (error) {
      if (controller.signal.aborted || error?.name === 'AbortError') {
        job.status = 'cancelled';
        job.error = 'Video task cancelled.';
        job.recoverable = true;
      } else {
        job.status = 'failed';
        job.error = error instanceof Error ? error.message : String(error);
        job.recoverable = true;
      }
    } finally {
      controllers.delete(jobId);
      job.updatedAt = new Date(now()).toISOString();
      job.endedAt = job.updatedAt;
      persist();
    }
  }

  function schedule(jobId) {
    setTimeout(() => {
      void run(jobId);
    }, 0);
  }

  function submit(payload = {}) {
    const provider = payload.provider || {};
    const request = stageRequest(payload.request || {});
    const projectId = String(payload.projectId || '').trim() || undefined;
    const nodeId = String(payload.nodeId || '').trim() || undefined;
    const fingerprint = requestFingerprint(provider, request);
    if (payload.resumeActive !== false) {
      const active = activeJobFor(projectId, nodeId, fingerprint);
      if (active) {
        runtimeProviders.set(active.id, provider);
        return publicJob(active);
      }
    }
    const timestamp = new Date(now()).toISOString();
    const job = {
      id: `video-job-${now()}-${crypto.randomUUID()}`,
      projectId,
      nodeId,
      status: 'queued',
      attempt: 1,
      provider: sanitizedProvider(provider),
      request,
      requestFingerprint: fingerprint,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    jobs.set(job.id, job);
    runtimeProviders.set(job.id, provider);
    persist();
    schedule(job.id);
    return publicJob(job);
  }

  function get(jobId, options) {
    const job = jobs.get(String(jobId || ''));
    return job ? publicJob(job, options) : undefined;
  }

  function list({ projectId, nodeId, limit = 100 } = {}) {
    return Array.from(jobs.values())
      .filter((job) => !projectId || job.projectId === projectId)
      .filter((job) => !nodeId || job.nodeId === nodeId)
      .sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt))
      .slice(0, Math.max(1, Math.min(500, Number(limit) || 100)))
      .map((job) => publicJob(job));
  }

  function cancel(jobId) {
    const job = jobs.get(String(jobId || ''));
    if (!job) return undefined;
    if (TERMINAL_VIDEO_JOB_STATUSES.has(job.status)) return publicJob(job);
    job.status = 'cancelled';
    job.error = 'Video task cancelled.';
    job.recoverable = true;
    job.updatedAt = new Date(now()).toISOString();
    job.endedAt = job.updatedAt;
    controllers.get(job.id)?.abort();
    persist();
    return publicJob(job);
  }

  function retry(jobId, payload = {}) {
    const job = jobs.get(String(jobId || ''));
    if (!job) return undefined;
    if (ACTIVE_VIDEO_JOB_STATUSES.has(job.status)) return publicJob(job);
    const provider = payload.provider;
    if (!provider) throw new Error('Provider credentials are required to retry a video task.');
    if (payload.request) job.request = stageRequest(payload.request);
    job.provider = sanitizedProvider(provider);
    job.requestFingerprint = requestFingerprint(provider, job.request);
    job.status = 'queued';
    job.attempt = Number(job.attempt || 0) + 1;
    job.error = undefined;
    job.recoverable = false;
    job.startedAt = undefined;
    job.endedAt = undefined;
    job.updatedAt = new Date(now()).toISOString();
    job.result = undefined;
    runtimeProviders.set(job.id, provider);
    persist();
    schedule(job.id);
    return publicJob(job);
  }

  function cleanup({ olderThanMs = retentionMs } = {}) {
    const cutoff = now() - Math.max(0, Number(olderThanMs) || retentionMs);
    const removedJobIds = [];
    for (const [jobId, job] of jobs.entries()) {
      if (!TERMINAL_VIDEO_JOB_STATUSES.has(job.status)) continue;
      const terminalTime = Date.parse(job.endedAt || job.updatedAt || job.createdAt);
      if (!Number.isFinite(terminalTime) || terminalTime > cutoff) continue;
      for (const media of [...(job.result?.videos || []), ...(job.result?.lastFrames || [])]) {
        if (media.filePath && isPathInside(resultDir, media.filePath)) {
          try { fs.rmSync(media.filePath, { force: true }); } catch {}
        }
      }
      runtimeProviders.delete(jobId);
      controllers.get(jobId)?.abort();
      controllers.delete(jobId);
      jobs.delete(jobId);
      removedJobIds.push(jobId);
    }

    const referencedMedia = new Set();
    for (const job of jobs.values()) {
      for (const media of job.request?.media || []) {
        if (String(media?.url || '').startsWith(MEDIA_CACHE_SCHEME)) {
          referencedMedia.add(path.basename(cacheFileForKey(media.url)));
        }
      }
    }
    let removedMediaFiles = 0;
    for (const entry of fs.readdirSync(mediaDir, { withFileTypes: true })) {
      if (!entry.isFile() || referencedMedia.has(entry.name)) continue;
      const filePath = path.join(mediaDir, entry.name);
      try {
        const stat = fs.statSync(filePath);
        if (stat.mtimeMs <= cutoff) {
          fs.rmSync(filePath, { force: true });
          removedMediaFiles += 1;
        }
      } catch {}
    }
    persist();
    return { removedJobIds, removedMediaFiles };
  }

  return {
    submit,
    get,
    list,
    cancel,
    retry,
    cleanup,
    run,
    paths: { rootDir, mediaDir, resultDir, statePath },
  };
}

module.exports = {
  ACTIVE_VIDEO_JOB_STATUSES,
  TERMINAL_VIDEO_JOB_STATUSES,
  createVideoJobManager,
  parseDataUrl,
};
