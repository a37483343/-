import type { CanvasCodexAuthMode, CanvasCodexReasoningEffort, CanvasCodexSpeed } from '../types';
import { normalizeCodexModel } from '../codex/codexModels';

export const DEFAULT_CODEX_SIDECAR_URL = 'http://127.0.0.1:17677';
const CODEX_SIDECAR_DISCOVERY_PORTS = Array.from({ length: 24 }, (_, index) => 17677 + index);

declare global {
  interface Window {
    __AI_CANVAS_DESKTOP__?: {
      codexSidecarUrl?: string;
      publicUrl?: string;
    };
  }
}

export interface CodexDetectResult {
  available: boolean;
  version?: string;
  command?: string;
  path?: string;
  error?: string;
  verified?: boolean;
  cached?: boolean;
  detectionMode?: 'fast' | 'full';
  warning?: string;
  checkedAt?: string;
  candidates?: CodexDetectResult[];
}

export interface CodexRuntimeInfo {
  authMode?: CanvasCodexAuthMode;
  model?: string;
  reasoningEffort?: CanvasCodexReasoningEffort;
  speed?: CanvasCodexSpeed;
  serviceTier?: string;
  command?: string;
  codexHome?: string;
  fingerprint?: string;
  apiBaseUrl?: string;
  quotaLabel?: string;
  defaultFingerprint?: string;
}

export interface CodexSessionInfo {
  projectId: string;
  sessionId?: string;
  threadId?: string;
  workspace?: string;
  status: 'starting' | 'ready' | 'error';
  error?: string;
  runtime?: CodexRuntimeInfo;
}

export interface CodexHealthResult {
  ok: boolean;
  status?: string;
  port?: number;
  version?: string;
  managedBy?: string;
  pid?: number;
  nodePath?: string;
  startedAt?: string;
  appDir?: string;
  codexCommand?: string;
  codexCommandVerified?: boolean;
  codexHome?: string;
  activeSessions?: number;
  error?: string;
}

export interface CodexSidecarStartResult {
  ok: boolean;
  started?: boolean;
  url?: string;
  error?: string;
}

export interface CodexRecoverResult extends CodexDetectResult {
  ok?: boolean;
  recovered?: boolean;
  runtime?: CodexRuntimeInfo;
}

export type CodexSkillSource = 'codex' | 'agent' | 'plugin';

export interface CodexSkillInfo {
  id: string;
  name: string;
  description?: string;
  source: CodexSkillSource;
  sourceLabel: string;
  path?: string;
}

export interface CodexSkillListResult {
  ok: boolean;
  skills: CodexSkillInfo[];
  error?: string;
}

export interface CodexSkillSelection {
  primarySkillId?: string;
  supportingSkillIds?: string[];
}

export interface CodexSkillImportFile {
  relativePath: string;
  content: string;
}

export interface CodexSkillImportArchive {
  name: string;
  dataBase64: string;
}

export interface CodexSkillImportPackage {
  files?: CodexSkillImportFile[];
  archive?: CodexSkillImportArchive;
}

export type CodexSkillImportInput = CodexSkillImportFile[] | CodexSkillImportPackage;

export interface CodexSkillImportPreview {
  ok: boolean;
  name: string;
  description?: string;
  slug: string;
  fileCount: number;
  destination?: string;
  duplicate?: boolean;
  warnings?: string[];
  error?: string;
}

export interface CodexSkillImportResult extends CodexSkillImportPreview {
  installed?: boolean;
  skill?: CodexSkillInfo;
}

export interface CodexSkillCreateInput {
  name: string;
  description: string;
  instructions: string;
}

export interface CodexSkillCreatePreview {
  ok: boolean;
  name: string;
  description?: string;
  slug: string;
  fileCount?: number;
  destination?: string;
  duplicate?: boolean;
  warnings?: string[];
  error?: string;
}

export interface CodexSkillCreateResult extends CodexSkillCreatePreview {
  installed?: boolean;
  skill?: CodexSkillInfo;
}

export type CodexSidecarEventType =
  | 'transport'
  | 'session'
  | 'connectionRetry'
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

export type CodexTurnSource = 'sidebar' | 'canvas-node';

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
  source?: CodexTurnSource;
}

export interface CodexTurnRequest {
  projectId: string;
  prompt: string;
  model?: string;
  signal?: AbortSignal;
  reasoningEffort?: CanvasCodexReasoningEffort;
  speed?: CanvasCodexSpeed;
  authMode?: CanvasCodexAuthMode;
  apiBaseUrl?: string;
  apiKey?: string;
  quotaLabel?: string;
  timeoutMs?: number;
  source?: CodexTurnSource;
  selectedSkillId?: string;
  primarySkillId?: string;
  supportingSkillIds?: string[];
  referenceImages?: CodexImageReferenceInput[];
}

export interface CodexTurnResult {
  ok: boolean;
  content?: string;
  turnId?: string;
  imagePaths?: string[];
  referencePaths?: string[];
  imageDiagnostics?: {
    imageGenerationStarted?: number;
    imageGenerationCompleted?: number;
    generatedArtifacts?: number;
    ignoredImageItems?: string[];
    errors?: string[];
  };
  error?: string;
}

function compactCodexDiagnosticText(value: unknown, maxLength = 260) {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  if (!text) {
    return '';
  }
  return text.length > maxLength ? `${text.slice(0, maxLength - 1)}…` : text;
}

function codexImageDiagnosticCounters(diagnostics: CodexTurnResult['imageDiagnostics']) {
  if (!diagnostics) {
    return '';
  }
  const started = diagnostics.imageGenerationStarted ?? 0;
  const completed = diagnostics.imageGenerationCompleted ?? 0;
  const saved = diagnostics.generatedArtifacts ?? 0;
  return `imageGeneration started=${started}, completed=${completed}, saved=${saved}`;
}

function uniqueDiagnosticLines(lines: string[]) {
  const seen = new Set<string>();
  return lines.filter((line) => {
    const clean = line.trim();
    if (!clean || seen.has(clean)) {
      return false;
    }
    seen.add(clean);
    return true;
  });
}

export function codexImageFailureDetail(
  result: Pick<CodexTurnResult, 'content' | 'error' | 'imageDiagnostics'> | undefined,
  fallback = 'Codex 没有返回图片。',
) {
  const diagnostics = result?.imageDiagnostics;
  const lines: string[] = [];
  const base = compactCodexDiagnosticText(result?.error || result?.content || fallback, 360);
  lines.push(base || fallback);

  const counters = codexImageDiagnosticCounters(diagnostics);
  if (counters) {
    lines.push(`Sidecar 诊断：${counters}。`);
  }

  const errors = diagnostics?.errors?.map((item) => compactCodexDiagnosticText(item, 320)).filter(Boolean) ?? [];
  const latestError = errors[errors.length - 1];
  if (latestError) {
    lines.push(`最近错误：${latestError}`);
  }

  const ignored = diagnostics?.ignoredImageItems?.map((item) => compactCodexDiagnosticText(item, 220)).filter(Boolean) ?? [];
  if (ignored.length) {
    lines.push(`非输出图片事件：${ignored.slice(-3).join('；')}`);
  }

  return uniqueDiagnosticLines(lines).join('\n');
}

export interface CodexImageReferenceInput {
  name: string;
  mimeType: string;
  dataUrl: string;
  width?: number;
  height?: number;
}

function cleanBaseUrl(baseUrl?: string) {
  return (baseUrl || DEFAULT_CODEX_SIDECAR_URL).replace(/\/+$/, '');
}

function uniqueUrls(urls: Array<string | undefined>) {
  const seen = new Set<string>();
  return urls
    .map((url) => cleanBaseUrl(url))
    .filter(Boolean)
    .filter((url) => {
      const key = url.toLowerCase();
      if (seen.has(key)) {
        return false;
      }
      seen.add(key);
      return true;
    });
}

export function injectedCodexSidecarUrl() {
  if (typeof window === 'undefined') {
    return undefined;
  }
  return window.__AI_CANVAS_DESKTOP__?.codexSidecarUrl?.trim() || undefined;
}

export function initialCodexSidecarUrl(persistedUrl?: string) {
  return injectedCodexSidecarUrl() || persistedUrl || DEFAULT_CODEX_SIDECAR_URL;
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
  const externalSignal = init?.signal;
  const abortFromExternal = () => {
    const reason = externalSignal && 'reason' in externalSignal
      ? (externalSignal as AbortSignal & { reason?: unknown }).reason
      : undefined;
    controller?.abort(reason);
  };
  if (externalSignal?.aborted) {
    abortFromExternal();
  } else {
    externalSignal?.addEventListener('abort', abortFromExternal, { once: true });
  }
  const timeout = controller
    ? setTimeout(() => controller.abort(), timeoutMs)
    : undefined;
  try {
    const response = await fetch(`${cleanBaseUrl(baseUrl)}${path}`, {
      ...init,
      signal: controller?.signal ?? init?.signal,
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
    externalSignal?.removeEventListener('abort', abortFromExternal);
  }
}

export async function detectCodexSidecar(baseUrl?: string) {
  return sidecarRequest<CodexDetectResult>(baseUrl, '/codex/detect?mode=fast', {
    method: 'GET',
  }, 8000);
}

export async function checkCodexSidecarHealth(baseUrl?: string) {
  return sidecarRequest<CodexHealthResult>(baseUrl, '/health', {
    method: 'GET',
  }, 9000);
}

async function probeCodexSidecarHealth(baseUrl: string, timeoutMs = 1200) {
  try {
    const health = await sidecarRequest<CodexHealthResult>(baseUrl, '/health', {
      method: 'GET',
    }, timeoutMs);
    return health.ok ? health : undefined;
  } catch {
    return undefined;
  }
}

export async function discoverCodexSidecarUrl(preferredUrl?: string) {
  const injectedUrl = injectedCodexSidecarUrl();
  const primaryCandidates = uniqueUrls([
    injectedUrl,
    preferredUrl,
    DEFAULT_CODEX_SIDECAR_URL,
  ]);

  for (const candidate of primaryCandidates) {
    const health = await probeCodexSidecarHealth(candidate);
    if (health) {
      return candidate;
    }
  }

  const remainingCandidates = uniqueUrls(CODEX_SIDECAR_DISCOVERY_PORTS.map((port) => `http://127.0.0.1:${port}`))
    .filter((candidate) => !primaryCandidates.includes(candidate));
  const results = await Promise.all(remainingCandidates.map(async (candidate) => ({
    candidate,
    health: await probeCodexSidecarHealth(candidate, 900),
  })));
  return results.find((result) => result.health)?.candidate;
}

function isLocalBrowserOrigin() {
  if (typeof window === 'undefined') {
    return false;
  }
  const hostname = window.location.hostname.toLowerCase();
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]' || hostname === '::1';
}

async function startLocalCodexSidecar(timeoutMs = 15000) {
  if (!isLocalBrowserOrigin()) {
    return undefined;
  }

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : undefined;
  const timeout = controller ? setTimeout(() => controller.abort(), timeoutMs) : undefined;
  try {
    const response = await fetch('/__canvas/codex-sidecar/start', {
      method: 'POST',
      signal: controller?.signal,
      headers: {
        'Content-Type': 'application/json',
      },
      body: '{}',
    });
    const text = await response.text();
    const payload = text ? JSON.parse(text) as CodexSidecarStartResult : { ok: response.ok };
    if (!response.ok) {
      return {
        ...payload,
        ok: false,
        error: payload.error || response.statusText,
      } satisfies CodexSidecarStartResult;
    }
    return payload;
  } catch {
    return undefined;
  } finally {
    if (timeout !== undefined) {
      clearTimeout(timeout);
    }
  }
}

export async function ensureCodexSidecarUrl(preferredUrl?: string) {
  const discoveredUrl = await discoverCodexSidecarUrl(preferredUrl);
  if (discoveredUrl) {
    return discoveredUrl;
  }

  const started = await startLocalCodexSidecar();
  if (started?.ok && started.url) {
    return started.url;
  }

  return discoverCodexSidecarUrl(preferredUrl);
}

export async function listCodexSkills(baseUrl?: string) {
  return sidecarRequest<CodexSkillListResult>(baseUrl, '/codex/skills', {
    method: 'GET',
  }, 10000);
}

function codexSkillImportBody(input: CodexSkillImportInput) {
  return Array.isArray(input) ? { files: input } : input;
}

export async function previewCodexSkillImport(baseUrl: string | undefined, input: CodexSkillImportInput) {
  return sidecarRequest<CodexSkillImportPreview>(baseUrl, '/codex/skills/import-preview', {
    method: 'POST',
    body: JSON.stringify(codexSkillImportBody(input)),
  }, 15000);
}

export async function importCodexSkill(baseUrl: string | undefined, input: CodexSkillImportInput) {
  return sidecarRequest<CodexSkillImportResult>(baseUrl, '/codex/skills/import', {
    method: 'POST',
    body: JSON.stringify(codexSkillImportBody(input)),
  }, 20000);
}

export async function previewCodexSkillCreate(baseUrl: string | undefined, input: CodexSkillCreateInput) {
  return sidecarRequest<CodexSkillCreatePreview>(baseUrl, '/codex/skills/create-preview', {
    method: 'POST',
    body: JSON.stringify(input),
  }, 10000);
}

export async function createCodexSkill(baseUrl: string | undefined, input: CodexSkillCreateInput) {
  return sidecarRequest<CodexSkillCreateResult>(baseUrl, '/codex/skills/create', {
    method: 'POST',
    body: JSON.stringify(input),
  }, 15000);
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
  }, 45000);
}

export async function recoverCodexSidecar(baseUrl?: string) {
  return sidecarRequest<CodexRecoverResult>(baseUrl, '/codex/recover', {
    method: 'POST',
    body: JSON.stringify({}),
  }, 100000);
}

export async function fetchCodexAssetBlob(path: string, baseUrl?: string, signal?: AbortSignal) {
  const response = await fetch(`${cleanBaseUrl(baseUrl)}/assets?path=${encodeURIComponent(path)}`, { signal });
  if (!response.ok) {
    let detail = response.statusText;
    try {
      const payload = await response.json() as { error?: unknown };
      detail = typeof payload.error === 'string' && payload.error ? payload.error : detail;
    } catch {
      // Use status text when the sidecar did not return JSON.
    }
    throw new Error(`Cannot read Codex asset: ${detail}`);
  }
  return response.blob();
}

export async function startCodexSession({
  projectId,
  model,
  reasoningEffort,
  speed,
  authMode,
  apiBaseUrl,
  apiKey,
  quotaLabel,
  baseUrl,
}: {
  projectId: string;
  model?: string;
  reasoningEffort?: CanvasCodexReasoningEffort;
  speed?: CanvasCodexSpeed;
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
      body: JSON.stringify({ model: normalizeCodexModel(model), reasoningEffort, speed, authMode, apiBaseUrl, apiKey, quotaLabel }),
    },
    60000,
  );
}

export async function restartCodexSession({
  projectId,
  model,
  reasoningEffort,
  speed,
  authMode,
  apiBaseUrl,
  apiKey,
  quotaLabel,
  baseUrl,
}: {
  projectId: string;
  model?: string;
  reasoningEffort?: CanvasCodexReasoningEffort;
  speed?: CanvasCodexSpeed;
  authMode?: CanvasCodexAuthMode;
  apiBaseUrl?: string;
  apiKey?: string;
  quotaLabel?: string;
  baseUrl?: string;
}) {
  return sidecarRequest<CodexSessionInfo>(
    baseUrl,
    projectPath(projectId, '/session/restart'),
    {
      method: 'POST',
      body: JSON.stringify({ model: normalizeCodexModel(model), reasoningEffort, speed, authMode, apiBaseUrl, apiKey, quotaLabel }),
    },
    60000,
  );
}

export async function sendCodexMessage({
  projectId,
  prompt,
  model,
  reasoningEffort,
  speed,
  authMode,
  apiBaseUrl,
  apiKey,
  quotaLabel,
  source = 'sidebar',
  selectedSkillId,
  primarySkillId,
  supportingSkillIds,
  referenceImages = [],
  baseUrl,
}: CodexTurnRequest & { baseUrl?: string }) {
  return sidecarRequest<CodexTurnResult>(
    baseUrl,
    projectPath(projectId, '/message'),
    {
      method: 'POST',
      body: JSON.stringify({ prompt, model: normalizeCodexModel(model), reasoningEffort, speed, authMode, apiBaseUrl, apiKey, quotaLabel, source, selectedSkillId, primarySkillId, supportingSkillIds, referenceImages }),
    },
    60000,
  );
}

export async function sendCodexTurnAndWait({
  projectId,
  prompt,
  model,
  reasoningEffort,
  speed,
  authMode,
  apiBaseUrl,
  apiKey,
  quotaLabel,
  timeoutMs,
  source = 'canvas-node',
  selectedSkillId,
  primarySkillId,
  supportingSkillIds,
  referenceImages = [],
  baseUrl,
  signal,
}: CodexTurnRequest & { baseUrl?: string }) {
  return sidecarRequest<CodexTurnResult>(
    baseUrl,
    projectPath(projectId, '/turn'),
    {
      method: 'POST',
      signal,
      body: JSON.stringify({ prompt, model: normalizeCodexModel(model), reasoningEffort, speed, authMode, apiBaseUrl, apiKey, quotaLabel, timeoutMs, source, selectedSkillId, primarySkillId, supportingSkillIds, referenceImages }),
    },
    timeoutMs ? timeoutMs + 15000 : 255000,
  );
}

export async function generateCodexImageAndWait({
  projectId,
  prompt,
  model,
  reasoningEffort,
  speed,
  authMode,
  apiBaseUrl,
  apiKey,
  quotaLabel,
  timeoutMs,
  selectedSkillId,
  primarySkillId,
  supportingSkillIds,
  referenceImages = [],
  baseUrl,
  signal,
}: CodexTurnRequest & {
  baseUrl?: string;
  referenceImages?: CodexImageReferenceInput[];
}) {
  return sidecarRequest<CodexTurnResult>(
    baseUrl,
    projectPath(projectId, '/image'),
    {
      method: 'POST',
      signal,
      body: JSON.stringify({
        prompt,
        model: normalizeCodexModel(model),
        reasoningEffort,
        speed,
        authMode,
        apiBaseUrl,
        apiKey,
        quotaLabel,
        timeoutMs,
        source: 'canvas-node',
        selectedSkillId,
        primarySkillId,
        supportingSkillIds,
        referenceImages,
      }),
    },
    timeoutMs ? timeoutMs + 15000 : 375000,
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
