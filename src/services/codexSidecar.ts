import type { CanvasCodexAuthMode, CanvasCodexReasoningEffort } from '../types';
import { normalizeCodexModel } from '../codex/codexModels';

export const DEFAULT_CODEX_SIDECAR_URL = 'http://127.0.0.1:17677';

export interface CodexDetectResult {
  available: boolean;
  version?: string;
  command?: string;
  path?: string;
  error?: string;
  candidates?: CodexDetectResult[];
}

export interface CodexSessionInfo {
  projectId: string;
  sessionId?: string;
  threadId?: string;
  workspace?: string;
  status: 'starting' | 'ready' | 'error';
  error?: string;
}

export type CodexSidecarEventType =
  | 'transport'
  | 'session'
  | 'turnStarted'
  | 'textDelta'
  | 'thinkingDelta'
  | 'toolStart'
  | 'toolStop'
  | 'imageGenerated'
  | 'turnComplete'
  | 'rateLimits'
  | 'log'
  | 'error';

export interface CodexSidecarEvent {
  type: CodexSidecarEventType;
  projectId?: string;
  sessionId?: string;
  turnId?: string;
  itemId?: string;
  text?: string;
  delta?: string;
  title?: string;
  message?: string;
  path?: string;
  data?: unknown;
  createdAt?: string;
}

export interface CodexTurnRequest {
  projectId: string;
  prompt: string;
  model?: string;
  reasoningEffort?: CanvasCodexReasoningEffort;
  authMode?: CanvasCodexAuthMode;
  apiBaseUrl?: string;
  apiKey?: string;
  quotaLabel?: string;
  timeoutMs?: number;
  source?: 'sidebar' | 'canvas-node';
}

export interface CodexTurnResult {
  ok: boolean;
  content?: string;
  turnId?: string;
  error?: string;
}

function cleanBaseUrl(baseUrl?: string) {
  return (baseUrl || DEFAULT_CODEX_SIDECAR_URL).replace(/\/+$/, '');
}

function projectPath(projectId: string, suffix: string) {
  return `/projects/${encodeURIComponent(projectId)}${suffix}`;
}

async function readResponseJson<T>(response: Response): Promise<T> {
  const text = await response.text();
  const payload = text ? JSON.parse(text) as T : {} as T;
  if (!response.ok) {
    const message = typeof payload === 'object' && payload && 'error' in payload
      ? String((payload as { error?: unknown }).error || response.statusText)
      : response.statusText;
    throw new Error(message);
  }
  return payload;
}

async function sidecarRequest<T>(
  baseUrl: string | undefined,
  path: string,
  init?: RequestInit,
  timeoutMs = 15000,
): Promise<T> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : undefined;
  const timeout = controller
    ? setTimeout(() => controller.abort(), timeoutMs)
    : undefined;
  try {
    const response = await fetch(`${cleanBaseUrl(baseUrl)}${path}`, {
      ...init,
      signal: init?.signal ?? controller?.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers ?? {}),
      },
    });
    return await readResponseJson<T>(response);
  } finally {
    if (timeout !== undefined) {
      clearTimeout(timeout);
    }
  }
}

export async function detectCodexSidecar(baseUrl?: string) {
  return sidecarRequest<CodexDetectResult>(baseUrl, '/codex/detect', {
    method: 'GET',
  });
}

export async function configureCodexSidecar({
  baseUrl,
  command,
}: {
  baseUrl?: string;
  command: string;
}) {
  return sidecarRequest<CodexDetectResult & { ok: boolean }>(baseUrl, '/codex/config', {
    method: 'POST',
    body: JSON.stringify({ command }),
  });
}

export async function fetchCodexAssetBlob(path: string, baseUrl?: string) {
  const response = await fetch(`${cleanBaseUrl(baseUrl)}/assets?path=${encodeURIComponent(path)}`);
  if (!response.ok) {
    throw new Error(`Cannot read Codex asset: ${response.statusText}`);
  }
  return response.blob();
}

export async function startCodexSession({
  projectId,
  model,
  reasoningEffort,
  authMode,
  apiBaseUrl,
  apiKey,
  quotaLabel,
  baseUrl,
}: {
  projectId: string;
  model?: string;
  reasoningEffort?: CanvasCodexReasoningEffort;
  authMode?: CanvasCodexAuthMode;
  apiBaseUrl?: string;
  apiKey?: string;
  quotaLabel?: string;
  baseUrl?: string;
}) {
  return sidecarRequest<CodexSessionInfo>(
    baseUrl,
    projectPath(projectId, '/session/start'),
    {
      method: 'POST',
      body: JSON.stringify({ model: normalizeCodexModel(model), reasoningEffort, authMode, apiBaseUrl, apiKey, quotaLabel }),
    },
  );
}

export async function sendCodexMessage({
  projectId,
  prompt,
  model,
  reasoningEffort,
  authMode,
  apiBaseUrl,
  apiKey,
  quotaLabel,
  source = 'sidebar',
  baseUrl,
}: CodexTurnRequest & { baseUrl?: string }) {
  return sidecarRequest<CodexTurnResult>(
    baseUrl,
    projectPath(projectId, '/message'),
    {
      method: 'POST',
      body: JSON.stringify({ prompt, model: normalizeCodexModel(model), reasoningEffort, authMode, apiBaseUrl, apiKey, quotaLabel, source }),
    },
  );
}

export async function sendCodexTurnAndWait({
  projectId,
  prompt,
  model,
  reasoningEffort,
  authMode,
  apiBaseUrl,
  apiKey,
  quotaLabel,
  timeoutMs,
  source = 'canvas-node',
  baseUrl,
}: CodexTurnRequest & { baseUrl?: string }) {
  return sidecarRequest<CodexTurnResult>(
    baseUrl,
    projectPath(projectId, '/turn'),
    {
      method: 'POST',
      body: JSON.stringify({ prompt, model: normalizeCodexModel(model), reasoningEffort, authMode, apiBaseUrl, apiKey, quotaLabel, timeoutMs, source }),
    },
  );
}

export async function interruptCodexTurn(projectId: string, baseUrl?: string) {
  return sidecarRequest<{ ok: boolean; error?: string }>(
    baseUrl,
    projectPath(projectId, '/interrupt'),
    { method: 'POST', body: JSON.stringify({}) },
  );
}

export function openCodexProjectEvents(projectId: string, baseUrl?: string) {
  const url = `${cleanBaseUrl(baseUrl)}${projectPath(projectId, '/events')}`;
  return new EventSource(url);
}
