import type { CanvasCodexReasoningEffort } from '../types';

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
): Promise<T> {
  const response = await fetch(`${cleanBaseUrl(baseUrl)}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });
  return readResponseJson<T>(response);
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
  baseUrl,
}: {
  projectId: string;
  model?: string;
  reasoningEffort?: CanvasCodexReasoningEffort;
  baseUrl?: string;
}) {
  return sidecarRequest<CodexSessionInfo>(
    baseUrl,
    projectPath(projectId, '/session/start'),
    {
      method: 'POST',
      body: JSON.stringify({ model, reasoningEffort }),
    },
  );
}

export async function sendCodexMessage({
  projectId,
  prompt,
  model,
  reasoningEffort,
  source = 'sidebar',
  baseUrl,
}: CodexTurnRequest & { baseUrl?: string }) {
  return sidecarRequest<CodexTurnResult>(
    baseUrl,
    projectPath(projectId, '/message'),
    {
      method: 'POST',
      body: JSON.stringify({ prompt, model, reasoningEffort, source }),
    },
  );
}

export async function sendCodexTurnAndWait({
  projectId,
  prompt,
  model,
  reasoningEffort,
  timeoutMs,
  source = 'canvas-node',
  baseUrl,
}: CodexTurnRequest & { baseUrl?: string }) {
  return sidecarRequest<CodexTurnResult>(
    baseUrl,
    projectPath(projectId, '/turn'),
    {
      method: 'POST',
      body: JSON.stringify({ prompt, model, reasoningEffort, timeoutMs, source }),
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
