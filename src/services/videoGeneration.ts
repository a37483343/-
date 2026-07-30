import type {
  CanvasGenerationAspectRatio,
  VideoGenerationAspectRatio,
  VideoGenerationResolution,
  VideoGenerationOperation,
  VideoProviderConfig,
  VideoReferenceMode,
  VideoReferenceRole,
} from '../types';
import { ensureCodexSidecarUrl } from './codexSidecar';

export interface CanvasVideoMediaInput {
  kind: 'image' | 'video' | 'audio';
  url: string;
  role?: VideoReferenceRole;
  name?: string;
  mimeType?: string;
}

export interface CanvasVideoRequest {
  prompt: string;
  model: string;
  durationSeconds: number;
  aspectRatio: CanvasGenerationAspectRatio | VideoGenerationAspectRatio;
  resolution: VideoGenerationResolution;
  qualityMode?: 'standard' | 'pro' | 'fast' | '4k';
  operation?: VideoGenerationOperation;
  referenceMode?: VideoReferenceMode;
  media: CanvasVideoMediaInput[];
  seed?: number;
  options?: {
    watermark?: boolean;
    generateAudio?: boolean;
    cameraFixed?: boolean;
    enhancePrompt?: boolean;
    upsample?: boolean;
    webSearch?: boolean;
    negativePrompt?: string;
    modelOptions?: Record<string, boolean | number | string | string[] | undefined>;
  };
}

export interface CanvasGeneratedVideo {
  url?: string;
  dataUrl: string;
  mimeType: string;
  name?: string;
}

export interface CanvasGeneratedVideoLastFrame {
  url?: string;
  dataUrl: string;
  mimeType: string;
  name?: string;
}

export interface CanvasVideoResult {
  ok: boolean;
  status: 'succeeded' | 'processing' | 'failed' | 'cancelled';
  jobId?: string;
  taskId?: string;
  videos?: CanvasGeneratedVideo[];
  lastFrames?: CanvasGeneratedVideoLastFrame[];
  raw?: unknown;
  error?: string;
}

export type CanvasVideoJobStatus =
  | 'queued'
  | 'processing'
  | 'succeeded'
  | 'failed'
  | 'cancelled'
  | 'interrupted';

export interface CanvasVideoJobSnapshot {
  id: string;
  projectId?: string;
  nodeId?: string;
  status: CanvasVideoJobStatus;
  attempt: number;
  providerId?: string;
  providerLabel?: string;
  protocol?: string;
  model?: string;
  operation?: VideoGenerationOperation;
  taskId?: string;
  error?: string;
  recoverable?: boolean;
  createdAt: string;
  startedAt?: string;
  updatedAt: string;
  endedAt?: string;
  result?: CanvasVideoResult;
}

export interface VideoProviderTestResult {
  ok: boolean;
  status: 'success' | 'error';
  message: string;
  raw?: unknown;
}

function cleanBaseUrl(baseUrl?: string) {
  return (baseUrl || '').replace(/\/+$/, '');
}

export function videoProviderConfigurationIssue(provider?: VideoProviderConfig) {
  if (!provider) return 'Video provider is not configured.';
  if (provider.protocol === 'google-genai-video') {
    if (provider.authMode === 'vertex-ai' || provider.projectId?.trim()) {
      return provider.projectId?.trim() ? undefined : 'Google Vertex AI project ID is required.';
    }
    return provider.apiKey.trim() ? undefined : 'Google GenAI API Key is required.';
  }
  if (provider.protocol === 'kling-official-video') {
    if (!provider.apiKey.trim()) {
      return provider.authMode === 'kling-jwt'
        ? 'Kling Access Key is required.'
        : 'Kling API Key is required.';
    }
    if (provider.authMode === 'kling-jwt' && !provider.secretKey?.trim()) {
      return 'Kling Secret Key is required.';
    }
    return undefined;
  }
  if (provider.protocol === 'xai-grpc-video') {
    return provider.apiKey.trim() ? undefined : 'xAI API Key is required.';
  }
  if (!cleanBaseUrl(provider.baseUrl)) return 'Video provider Base URL is required.';
  if (!provider.apiKey.trim()) return 'Video provider API Key is required.';
  return undefined;
}

async function readSidecarJson<T>(response: Response): Promise<T> {
  const text = await response.text();
  let payload: unknown = {};
  if (text.trim()) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = { error: text };
    }
  }
  if (!response.ok) {
    const message = typeof payload === 'object' && payload && 'error' in payload
      ? String((payload as { error?: unknown }).error)
      : `Video sidecar request failed (${response.status}).`;
    const error = new Error(message) as Error & { status?: number };
    error.status = response.status;
    throw error;
  }
  return payload as T;
}

function waitForVideoJobPoll(ms: number, signal?: AbortSignal) {
  if (signal?.aborted) return Promise.reject(new DOMException('Video task cancelled.', 'AbortError'));
  return new Promise<void>((resolve, reject) => {
    const timeoutId = globalThis.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    function onAbort() {
      globalThis.clearTimeout(timeoutId);
      reject(new DOMException('Video task cancelled.', 'AbortError'));
    }
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function resolvedVideoSidecarUrl(sidecarUrl?: string) {
  const resolved = await ensureCodexSidecarUrl(sidecarUrl);
  if (!resolved) throw new Error('Codex sidecar is not available. Please start the local canvas sidecar and try again.');
  return cleanBaseUrl(resolved);
}

export async function submitVideoJob(
  provider: VideoProviderConfig,
  request: CanvasVideoRequest,
  options: {
    signal?: AbortSignal;
    sidecarUrl?: string;
    projectId?: string;
    nodeId?: string;
    resumeActive?: boolean;
  } = {},
) {
  const sidecarUrl = await resolvedVideoSidecarUrl(options.sidecarUrl);
  const response = await fetch(`${sidecarUrl}/video/jobs`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      provider: sidecarProviderPayload(provider),
      request,
      projectId: options.projectId,
      nodeId: options.nodeId,
      resumeActive: options.resumeActive,
    }),
    signal: options.signal,
  });
  const payload = await readSidecarJson<{ ok: boolean; job: CanvasVideoJobSnapshot }>(response);
  return payload.job;
}

export async function getVideoJob(
  jobId: string,
  options: { signal?: AbortSignal; sidecarUrl?: string; includeResult?: boolean } = {},
) {
  const sidecarUrl = await resolvedVideoSidecarUrl(options.sidecarUrl);
  const response = await fetch(
    `${sidecarUrl}/video/jobs/${encodeURIComponent(jobId)}${options.includeResult ? '?includeResult=1' : ''}`,
    { signal: options.signal },
  );
  const payload = await readSidecarJson<{ ok: boolean; job: CanvasVideoJobSnapshot }>(response);
  return payload.job;
}

export async function listVideoJobs(
  options: { signal?: AbortSignal; sidecarUrl?: string; projectId?: string; nodeId?: string; limit?: number } = {},
) {
  const sidecarUrl = await resolvedVideoSidecarUrl(options.sidecarUrl);
  const search = new URLSearchParams();
  if (options.projectId) search.set('projectId', options.projectId);
  if (options.nodeId) search.set('nodeId', options.nodeId);
  if (options.limit) search.set('limit', String(options.limit));
  const response = await fetch(`${sidecarUrl}/video/jobs${search.size ? `?${search}` : ''}`, { signal: options.signal });
  const payload = await readSidecarJson<{ ok: boolean; jobs: CanvasVideoJobSnapshot[] }>(response);
  return payload.jobs;
}

export async function cancelVideoJob(
  jobId: string,
  options: { signal?: AbortSignal; sidecarUrl?: string } = {},
) {
  const sidecarUrl = await resolvedVideoSidecarUrl(options.sidecarUrl);
  const response = await fetch(`${sidecarUrl}/video/jobs/${encodeURIComponent(jobId)}/cancel`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
    signal: options.signal,
  });
  const payload = await readSidecarJson<{ ok: boolean; job: CanvasVideoJobSnapshot }>(response);
  return payload.job;
}

export async function retryVideoJob(
  jobId: string,
  provider: VideoProviderConfig,
  request?: CanvasVideoRequest,
  options: { signal?: AbortSignal; sidecarUrl?: string } = {},
) {
  const sidecarUrl = await resolvedVideoSidecarUrl(options.sidecarUrl);
  const response = await fetch(`${sidecarUrl}/video/jobs/${encodeURIComponent(jobId)}/retry`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ provider: sidecarProviderPayload(provider), request }),
    signal: options.signal,
  });
  const payload = await readSidecarJson<{ ok: boolean; job: CanvasVideoJobSnapshot }>(response);
  return payload.job;
}

export async function cleanupVideoMediaUploads(
  provider: VideoProviderConfig,
  options: { signal?: AbortSignal; sidecarUrl?: string; olderThanMs?: number } = {},
) {
  const sidecarUrl = await resolvedVideoSidecarUrl(options.sidecarUrl);
  const response = await fetch(`${sidecarUrl}/video/media/cleanup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      provider: sidecarProviderPayload(provider),
      olderThanMs: options.olderThanMs,
    }),
    signal: options.signal,
  });
  return readSidecarJson<{
    ok: boolean;
    removed: string[];
    failed: Array<{ key: string; error: string }>;
  }>(response);
}

function sidecarProviderPayload(provider: VideoProviderConfig) {
  return {
    id: provider.id,
    label: provider.label,
    protocol: provider.protocol,
    family: provider.family,
    baseUrl: provider.baseUrl.trim(),
    apiKey: provider.apiKey.trim(),
    secretKey: provider.secretKey?.trim(),
    authMode: provider.authMode,
    projectId: provider.projectId?.trim(),
    location: provider.location?.trim(),
    mediaUpload: provider.mediaUpload ? {
      ...provider.mediaUpload,
      endpoint: provider.mediaUpload.endpoint?.trim(),
      bucket: provider.mediaUpload.bucket?.trim(),
      region: provider.mediaUpload.region?.trim(),
      prefix: provider.mediaUpload.prefix?.trim(),
      publicBaseUrl: provider.mediaUpload.publicBaseUrl?.trim(),
      accessKey: provider.mediaUpload.accessKey?.trim(),
      secretKey: provider.mediaUpload.secretKey?.trim(),
      sessionToken: provider.mediaUpload.sessionToken?.trim(),
    } : undefined,
    model: provider.model.trim(),
  };
}

export async function generateVideo(
  provider: VideoProviderConfig,
  request: CanvasVideoRequest,
  options: {
    signal?: AbortSignal;
    sidecarUrl?: string;
    projectId?: string;
    nodeId?: string;
    pollIntervalMs?: number;
    onJobUpdate?: (job: CanvasVideoJobSnapshot) => void;
  } = {},
): Promise<CanvasVideoResult> {
  const sidecarUrl = await ensureCodexSidecarUrl(options.sidecarUrl);
  if (!sidecarUrl) {
    return {
      ok: false,
      status: 'failed',
      error: 'Codex sidecar is not available. Please start the local canvas sidecar and try again.',
    };
  }
  const configurationIssue = videoProviderConfigurationIssue(provider);
  if (configurationIssue) {
    return { ok: false, status: 'failed', error: configurationIssue };
  }
  try {
    let job = await submitVideoJob(provider, request, {
      signal: options.signal,
      sidecarUrl,
      projectId: options.projectId,
      nodeId: options.nodeId,
      resumeActive: true,
    });
    options.onJobUpdate?.(job);
    while (job.status === 'queued' || job.status === 'processing') {
      try {
        await waitForVideoJobPoll(options.pollIntervalMs ?? 1500, options.signal);
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          await cancelVideoJob(job.id, { sidecarUrl }).catch(() => undefined);
        }
        throw error;
      }
      job = await getVideoJob(job.id, { signal: options.signal, sidecarUrl });
      options.onJobUpdate?.(job);
    }
    if (job.status === 'succeeded') {
      const completed = await getVideoJob(job.id, { signal: options.signal, sidecarUrl, includeResult: true });
      options.onJobUpdate?.(completed);
      return {
        ...(completed.result ?? { ok: false, status: 'failed', error: 'Video job completed without a result.' }),
        jobId: completed.id,
        taskId: completed.taskId ?? completed.result?.taskId,
      };
    }
    return {
      ok: false,
      status: job.status === 'cancelled' ? 'cancelled' : 'failed',
      jobId: job.id,
      taskId: job.taskId,
      error: job.error || `Video job ended with status ${job.status}.`,
    };
  } catch (error) {
    const status = (error as Error & { status?: number }).status;
    if (status !== 404) throw error;
    const response = await fetch(`${cleanBaseUrl(sidecarUrl)}/video/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: sidecarProviderPayload(provider), request }),
      signal: options.signal,
    });
    return readSidecarJson<CanvasVideoResult>(response);
  }
}

export async function testVideoProvider(
  provider: VideoProviderConfig,
  options: { signal?: AbortSignal; sidecarUrl?: string } = {},
): Promise<VideoProviderTestResult> {
  const sidecarUrl = await ensureCodexSidecarUrl(options.sidecarUrl);
  if (!sidecarUrl) {
    return {
      ok: false,
      status: 'error',
      message: 'Codex sidecar is not available. Please start the local canvas sidecar and try again.',
    };
  }
  const response = await fetch(`${cleanBaseUrl(sidecarUrl)}/video/test`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ provider: sidecarProviderPayload(provider) }),
    signal: options.signal,
  });
  return readSidecarJson<VideoProviderTestResult>(response);
}
