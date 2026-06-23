import type {
  CanvasGenerationAspectRatio,
  VideoGenerationAspectRatio,
  VideoGenerationResolution,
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
  referenceMode?: VideoReferenceMode;
  media: CanvasVideoMediaInput[];
  seed?: number;
  options?: {
    watermark?: boolean;
    generateAudio?: boolean;
    cameraFixed?: boolean;
    enhancePrompt?: boolean;
    upsample?: boolean;
  };
}

export interface CanvasGeneratedVideo {
  url?: string;
  dataUrl: string;
  mimeType: string;
  name?: string;
}

export interface CanvasVideoResult {
  ok: boolean;
  status: 'succeeded' | 'processing' | 'failed';
  taskId?: string;
  videos?: CanvasGeneratedVideo[];
  raw?: unknown;
  error?: string;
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
    throw new Error(message);
  }
  return payload as T;
}

function sidecarProviderPayload(provider: VideoProviderConfig) {
  return {
    id: provider.id,
    label: provider.label,
    protocol: provider.protocol,
    baseUrl: provider.baseUrl.trim(),
    apiKey: provider.apiKey.trim(),
    model: provider.model.trim(),
  };
}

export async function generateVideo(
  provider: VideoProviderConfig,
  request: CanvasVideoRequest,
  options: { signal?: AbortSignal; sidecarUrl?: string } = {},
): Promise<CanvasVideoResult> {
  const sidecarUrl = await ensureCodexSidecarUrl(options.sidecarUrl);
  if (!sidecarUrl) {
    return {
      ok: false,
      status: 'failed',
      error: 'Codex sidecar is not available. Please start the local canvas sidecar and try again.',
    };
  }
  const response = await fetch(`${cleanBaseUrl(sidecarUrl)}/video/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      provider: sidecarProviderPayload(provider),
      request,
    }),
    signal: options.signal,
  });
  return readSidecarJson<CanvasVideoResult>(response);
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
