import { create } from 'zustand';
import {
  DEFAULT_CODEX_SIDECAR_URL,
  checkCodexSidecarHealth,
  configureCodexSidecar,
  createCodexSkill,
  detectCodexSidecar,
  ensureCodexSidecarUrl,
  importCodexSkill,
  initialCodexSidecarUrl,
  interruptCodexTurn as postCodexInterrupt,
  listCodexSkills,
  openCodexProjectEvents,
  previewCodexSkillCreate,
  previewCodexSkillImport,
  recoverCodexSidecar,
  restartCodexSession as postCodexSessionRestart,
  sendCodexMessage as postCodexMessage,
  startCodexSession as postCodexSessionStart,
  type CodexDetectResult,
  type CodexImageReferenceInput,
  type CodexRecoverResult,
  type CodexSessionInfo,
  type CodexSidecarEvent,
  type CodexSkillCreateInput,
  type CodexSkillCreatePreview,
  type CodexSkillCreateResult,
  type CodexSkillImportFile,
  type CodexSkillImportInput,
  type CodexSkillImportPreview,
  type CodexSkillImportResult,
  type CodexSkillInfo,
  type CodexSkillSelection,
  type CodexTurnSource,
} from '../services/codexSidecar';
import type {
  CanvasAgentConfig,
  CanvasAgentEngine,
  CanvasCodexAuthMode,
  CanvasCodexImageWorkflowSettings,
  CanvasCodexReasoningEffort,
  CanvasCodexSpeed,
  CanvasGenerationConfig,
} from '../types';
import { readStorage, writeStorage } from '../utils/storage';
import { normalizeCodexModel } from '../codex/codexModels';
import { localizeCodexRuntimeText } from '../codex/codexLocalization';

export type CodexConnectionStatus = 'idle' | 'detecting' | 'starting' | 'reconnecting' | 'ready' | 'offline' | 'error';

export type CodexPanelMessageRole = 'user' | 'assistant' | 'system';
export type CodexPanelMessageKind = 'message' | 'thinking' | 'tool' | 'error' | 'note' | 'image';

export interface CodexPanelMessage {
  id: string;
  role: CodexPanelMessageRole;
  kind: CodexPanelMessageKind;
  content: string;
  rawContent?: string;
  createdAt: string;
  turnId?: string;
  status?: 'streaming' | 'complete' | 'error';
  imagePath?: string;
  imageDataUrl?: string;
  imageMimeType?: string;
  imageAssetId?: string;
  source?: CodexTurnSource;
  primarySkillId?: string;
  supportingSkillIds?: string[];
  skillNames?: string[];
}

interface AgentEnginePersistedConfig {
  engine?: CanvasAgentEngine;
  codexAuthMode?: CanvasCodexAuthMode;
  reasoningEffort?: CanvasCodexReasoningEffort;
  model?: string;
  sidecarUrl?: string;
  codexCommand?: string;
  independentBaseUrl?: string;
  independentApiKey?: string;
  independentQuotaLabel?: string;
  speed?: CanvasCodexSpeed;
  selectedSkillId?: string;
  primarySkillId?: string;
  supportingSkillIds?: string[];
  pinnedSkillIds?: string[];
  recentSkillIds?: string[];
  importedSkillIds?: string[];
  includeAllLocalSkills?: boolean;
  codexImageSettings?: Partial<CanvasCodexImageWorkflowSettings>;
}

export type CodexSkillsStatus = 'idle' | 'loading' | 'ready' | 'error';

interface AgentEngineState {
  engine: CanvasAgentEngine;
  codexAuthMode: CanvasCodexAuthMode;
  reasoningEffort: CanvasCodexReasoningEffort;
  model: string;
  sidecarUrl: string;
  codexCommand: string;
  independentBaseUrl: string;
  independentApiKey: string;
  independentQuotaLabel: string;
  speed: CanvasCodexSpeed;
  selectedSkillId: string;
  primarySkillId: string;
  supportingSkillIds: string[];
  pinnedSkillIds: string[];
  recentSkillIds: string[];
  importedSkillIds: string[];
  includeAllLocalSkills: boolean;
  codexImageSettings: CanvasCodexImageWorkflowSettings;
  codexSkillsLastRefreshedAt?: number;
  codexStatus: CodexConnectionStatus;
  codexInfo?: CodexDetectResult;
  codexSession?: CodexSessionInfo;
  codexError?: string;
  codexSkills: CodexSkillInfo[];
  codexSkillsStatus: CodexSkillsStatus;
  codexSkillsError?: string;
  messagesByProject: Record<string, CodexPanelMessage[]>;
  busyProjectIds: Record<string, boolean>;
  loadedProjectIds: Record<string, boolean>;
  setEngine: (engine: CanvasAgentEngine) => void;
  setCodexAuthMode: (codexAuthMode: CanvasCodexAuthMode) => void;
  setReasoningEffort: (reasoningEffort: CanvasCodexReasoningEffort) => void;
  setSpeed: (speed: CanvasCodexSpeed) => void;
  setModel: (model: string) => void;
  setSidecarUrl: (sidecarUrl: string) => void;
  setCodexCommand: (command: string) => void;
  setIndependentBaseUrl: (baseUrl: string) => void;
  setIndependentApiKey: (apiKey: string) => void;
  setIndependentQuotaLabel: (quotaLabel: string) => void;
  setSelectedSkillId: (skillId: string) => void;
  setPrimarySkillId: (skillId: string) => void;
  addSupportingSkillId: (skillId: string) => void;
  removeSupportingSkillId: (skillId: string) => void;
  setSupportingSkillIds: (skillIds: string[]) => void;
  setCodexSkillSelection: (selection: CodexSkillSelection) => void;
  clearCodexSkillSelection: () => void;
  togglePinnedSkillId: (skillId: string) => void;
  setIncludeAllLocalSkills: (includeAllLocalSkills: boolean) => void;
  setCodexImageSettings: (patch: Partial<CanvasCodexImageWorkflowSettings>) => void;
  previewCodexSkillCreate: (input: CodexSkillCreateInput) => Promise<CodexSkillCreatePreview>;
  createCodexSkill: (input: CodexSkillCreateInput, selectAfterCreate?: boolean) => Promise<CodexSkillCreateResult>;
  previewCodexSkillImport: (input: CodexSkillImportInput) => Promise<CodexSkillImportPreview>;
  importCodexSkill: (input: CodexSkillImportInput, selectAfterImport?: boolean) => Promise<CodexSkillImportResult>;
  refreshCodexSkills: () => Promise<CodexSkillInfo[]>;
  configureCodexCommand: (command: string) => Promise<CodexDetectResult | undefined>;
  updateCodexMessage: (projectId: string, messageId: string, patch: Partial<CodexPanelMessage>) => void;
  detectCodex: () => Promise<CodexDetectResult | undefined>;
  recoverCodex: (projectId?: string) => Promise<CodexRecoverResult | undefined>;
  connectProjectEvents: (projectId: string) => void;
  startCodex: (projectId: string) => Promise<CodexSessionInfo | undefined>;
  restartCodex: (projectId: string, options?: { silent?: boolean }) => Promise<CodexSessionInfo | undefined>;
  sendCodexMessage: (
    projectId: string,
    content: string,
    displayContent?: string,
    referenceImages?: CodexImageReferenceInput[],
    options?: { skipSelectedSkills?: boolean },
  ) => Promise<void>;
  interruptCodexTurn: (projectId: string) => Promise<void>;
  clearCodexMessages: (projectId: string) => void;
}

const CONFIG_KEY = 'ai-canvas-agent-engine-v1';
const CHAT_KEY_PREFIX = 'ai-canvas-codex-chat-v1';
export const DEFAULT_CODEX_API_BASE_URL = 'https://api.openai.com/v1';
const CODEX_IMAGE_ASPECT_RATIOS: CanvasGenerationConfig['aspectRatio'][] = [
  '1:1',
  '2:3',
  '3:2',
  '3:4',
  '4:3',
  '4:5',
  '5:4',
  '9:16',
  '16:9',
  '21:9',
  '2:1',
  '1:2',
  '3:1',
  '1:3',
];
const DEFAULT_CODEX_IMAGE_SETTINGS: CanvasCodexImageWorkflowSettings = {
  backend: 'codex-native',
  aspectRatio: '1:1',
  imageSize: '1K',
};
const eventSources = new Map<string, EventSource>();
const reconnectTimers = new Map<string, number>();
const reconnectAttempts = new Map<string, number>();
const sidecarLastSeenAt = new Map<string, number>();
const SIDECAR_OFFLINE_RECONNECT_ATTEMPTS = 10;
const SIDECAR_RECENT_CONNECTION_GRACE_MS = 90000;
const RECOVERY_NOTICE_CONTENT = 'Codex 运行时已恢复。下一次运行会使用当前本机 Codex 账号或 API 设置。';

function closeProjectEventSource(projectId: string) {
  const source = eventSources.get(projectId);
  if (source) {
    source.close();
    eventSources.delete(projectId);
  }
  const reconnectTimer = reconnectTimers.get(projectId);
  if (reconnectTimer && typeof window !== 'undefined') {
    window.clearTimeout(reconnectTimer);
  }
  reconnectTimers.delete(projectId);
  reconnectAttempts.delete(projectId);
}

function markSidecarSeen(projectId: string) {
  sidecarLastSeenAt.set(projectId, Date.now());
}

function hasRecentSidecarConnection(projectId: string) {
  const seenAt = sidecarLastSeenAt.get(projectId);
  return Boolean(seenAt && Date.now() - seenAt < SIDECAR_RECENT_CONNECTION_GRACE_MS);
}

function safeReadStorage<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') {
    return fallback;
  }
  return readStorage(key, fallback);
}

function safeWriteStorage<T>(key: string, value: T) {
  if (typeof window === 'undefined') {
    return;
  }
  writeStorage(key, value);
}

function codexChatStorageKey(projectId: string) {
  return `${CHAT_KEY_PREFIX}:${projectId}`;
}

function createCodexMessageId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function serializeCodexMessages(messages: CodexPanelMessage[]) {
  return messages.slice(-80).map((message) => ({
    ...message,
    status: message.status === 'streaming' ? 'complete' as const : message.status,
  }));
}

function persistedConfigFromState(
  state: Pick<
    AgentEngineState,
    | 'engine'
    | 'codexAuthMode'
    | 'reasoningEffort'
    | 'model'
    | 'sidecarUrl'
    | 'codexCommand'
    | 'independentBaseUrl'
    | 'independentApiKey'
    | 'independentQuotaLabel'
    | 'speed'
    | 'selectedSkillId'
    | 'primarySkillId'
    | 'supportingSkillIds'
    | 'pinnedSkillIds'
    | 'recentSkillIds'
    | 'importedSkillIds'
    | 'includeAllLocalSkills'
    | 'codexImageSettings'
  >,
) {
  return {
    engine: state.engine,
    codexAuthMode: state.codexAuthMode,
    reasoningEffort: state.reasoningEffort,
    model: normalizeCodexModel(state.model),
    sidecarUrl: state.sidecarUrl,
    codexCommand: state.codexCommand,
    independentBaseUrl: state.independentBaseUrl,
    independentApiKey: state.independentApiKey,
    independentQuotaLabel: state.independentQuotaLabel,
    speed: state.speed,
    selectedSkillId: state.selectedSkillId,
    primarySkillId: state.primarySkillId,
    supportingSkillIds: state.supportingSkillIds,
    pinnedSkillIds: state.pinnedSkillIds,
    recentSkillIds: state.recentSkillIds,
    importedSkillIds: state.importedSkillIds,
    includeAllLocalSkills: state.includeAllLocalSkills,
    codexImageSettings: state.codexImageSettings,
  } satisfies AgentEnginePersistedConfig;
}

function normalizeError(error: unknown) {
  if (error instanceof Error) {
    if (error.name === 'AbortError') {
      return 'Codex 连接器检测超时。';
    }
    return normalizeCodexErrorText(error.message || error.name);
  }
  if (typeof error === 'string') {
    return normalizeCodexErrorText(error);
  }
  return '未知 Codex 连接器错误';
}

function normalizeCodexErrorText(value: unknown, fallback = 'Codex 连接器错误') {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  if (!text) {
    return localizeCodexRuntimeText(fallback);
  }
  if (/npx(?:\.cmd)?/i.test(text) && /@openai\/codex/i.test(text) && /not found|not recognized|ENOENT|\uFFFD/i.test(text)) {
    return 'Codex CLI 不可用：没有找到 npm/npx，无法启动 @openai/codex。请安装 Node.js/npm，或在高级设置里填写可用的 Codex CLI 命令。';
  }
  if (/npm(?:\.cmd)?/i.test(text) && /@openai\/codex/i.test(text) && /not found|not recognized|ENOENT|\uFFFD/i.test(text)) {
    return 'Codex CLI 不可用：没有找到 npm，无法启动 @openai/codex。请安装 Node.js/npm，或在高级设置里填写可用的 Codex CLI 命令。';
  }
  if (/spawn codex ENOENT/i.test(text)) {
    return '没有在 PATH 中找到 Codex CLI。请安装 Codex CLI，或在高级设置里填写完整路径。';
  }
  if (/Codex Desktop app was found in WindowsApps|packaged executable cannot be launched as a CLI/i.test(text)) {
    return '检测到 WindowsApps 里的 Codex 桌面版，但它的包内可执行文件不能作为 CLI 从连接器启动。请安装独立 Codex CLI，或安装 Node.js/npm 让连接器通过 npx 启动 @openai/codex。';
  }
  if (/spawn .*EPERM|access is denied|permission denied/i.test(text)) {
    return 'Windows 拒绝启动 Codex CLI。请在高级设置里使用 WindowsApps 之外的 Codex CLI 路径。';
  }
  return localizeCodexRuntimeText(text);
}

function isTransientCodexStreamError(message: string) {
  return /Reconnecting|willRetry["']?\s*:\s*true|responseStreamDisconnected|stream disconnected|stream closed before response|流连接.*中断|正在重试/i.test(message);
}

function uniqueSkillIds(skillIds: string[]) {
  const seen = new Set<string>();
  return skillIds
    .map((skillId) => skillId.trim())
    .filter(Boolean)
    .filter((skillId) => {
      if (seen.has(skillId)) {
        return false;
      }
      seen.add(skillId);
      return true;
    });
}

function normalizeCodexImageSettings(
  settings?: Partial<CanvasCodexImageWorkflowSettings>,
): CanvasCodexImageWorkflowSettings {
  const backend = settings?.backend === 'openai-image-api' || settings?.backend === 'image-provider-api'
    ? settings.backend
    : 'codex-native';
  const requestedSize = settings?.imageSize;
  const imageSize = backend === 'openai-image-api'
    ? requestedSize === '4K' ? '4K' : '2K'
    : backend === 'image-provider-api'
      ? requestedSize === '1K' || requestedSize === '4K' ? requestedSize : '2K'
      : '1K';
  const aspectRatio = settings?.aspectRatio && CODEX_IMAGE_ASPECT_RATIOS.includes(settings.aspectRatio)
    ? settings.aspectRatio
    : DEFAULT_CODEX_IMAGE_SETTINGS.aspectRatio;
  const targetDimensions = settings?.targetDimensions &&
    Number.isFinite(settings.targetDimensions.width) &&
    Number.isFinite(settings.targetDimensions.height) &&
    settings.targetDimensions.width > 0 &&
    settings.targetDimensions.height > 0
    ? {
        width: Math.round(settings.targetDimensions.width),
        height: Math.round(settings.targetDimensions.height),
      }
    : undefined;

  return {
    backend,
    aspectRatio,
    imageSize,
    openAIImageProviderId: settings?.openAIImageProviderId?.trim() || undefined,
    imageProviderId: settings?.imageProviderId?.trim() || undefined,
    imageModel: settings?.imageModel?.trim() || undefined,
    targetDimensions: backend === 'openai-image-api' ? targetDimensions : undefined,
  };
}

function namesForSkillSelection(skills: CodexSkillInfo[], selection: CodexSkillSelection) {
  const byId = new Map(skills.map((skill) => [skill.id, skill]));
  return [
    selection.primarySkillId,
    ...(selection.supportingSkillIds ?? []),
  ].filter(Boolean).map((skillId) => byId.get(skillId!)?.name || skillId!).filter(Boolean);
}

function reconnectDelayMs(attempt: number) {
  return Math.min(15000, 1000 * (2 ** Math.max(0, attempt - 1)));
}

function updateStreamingAssistantMessage(
  messages: CodexPanelMessage[],
  event: CodexSidecarEvent,
  content: string,
): CodexPanelMessage[] {
  const turnId = event.turnId;
  const lastIndex = [...messages].reverse().findIndex((message) => (
    message.role === 'assistant' &&
    message.kind === 'message' &&
    message.status === 'streaming' &&
    (!turnId || message.turnId === turnId)
  ));
  if (lastIndex >= 0) {
    const index = messages.length - 1 - lastIndex;
    return messages.map((message, messageIndex) => (
      messageIndex === index
        ? {
          ...message,
          content: `${message.content}${content}`,
          turnId: turnId ?? message.turnId,
          source: message.source ?? event.source,
        }
        : message
    ));
  }

  return [
    ...messages,
    {
      id: createCodexMessageId('codex-assistant'),
      role: 'assistant',
      kind: 'message',
      content,
      createdAt: event.createdAt ?? new Date().toISOString(),
      turnId,
      status: 'streaming',
      source: event.source,
    } satisfies CodexPanelMessage,
  ];
}

function completeStreamingMessages(messages: CodexPanelMessage[], turnId?: string) {
  return messages.map((message) => (
    message.status === 'streaming' && (!turnId || message.turnId === turnId)
      ? { ...message, status: 'complete' as const }
      : message
  ));
}

const persisted = safeReadStorage<AgentEnginePersistedConfig>(CONFIG_KEY, {});
const initialSidecarUrlValue = initialCodexSidecarUrl(persisted.sidecarUrl);

export interface ResolvedCodexAuth {
  authMode: CanvasCodexAuthMode;
  apiBaseUrl?: string;
  apiKey?: string;
  quotaLabel?: string;
}

export function resolveCodexAuthConfig(agentConfig?: CanvasAgentConfig): ResolvedCodexAuth {
  const state = useAgentEngineStore.getState();
  const authMode = agentConfig?.codexAuthMode ?? state.codexAuthMode;
  if (authMode !== 'independent') {
    return { authMode: 'default' };
  }

  return {
    authMode: 'independent',
    apiBaseUrl: (agentConfig?.codexBaseUrl || state.independentBaseUrl || DEFAULT_CODEX_API_BASE_URL).trim(),
    apiKey: (agentConfig?.codexApiKey || state.independentApiKey).trim(),
    quotaLabel: (agentConfig?.codexQuotaLabel || state.independentQuotaLabel).trim(),
  };
}

export const useAgentEngineStore = create<AgentEngineState>((set, get) => {
  let detectRequestId = 0;

  function persistConfig() {
    safeWriteStorage(CONFIG_KEY, persistedConfigFromState(get()));
  }

  function adoptSidecarUrl(sidecarUrl?: string) {
    const cleanUrl = sidecarUrl?.trim();
    if (!cleanUrl || cleanUrl === get().sidecarUrl) {
      return;
    }
    set({
      sidecarUrl: cleanUrl,
      codexSkills: [],
      codexSkillsStatus: 'idle',
      codexSkillsError: undefined,
      codexSkillsLastRefreshedAt: undefined,
    });
    persistConfig();
  }

  async function resolveSidecarUrl() {
    const discoveredUrl = await ensureCodexSidecarUrl(get().sidecarUrl);
    if (discoveredUrl) {
      adoptSidecarUrl(discoveredUrl);
    }
    return discoveredUrl || get().sidecarUrl;
  }

  function setProjectMessages(projectId: string, messages: CodexPanelMessage[]) {
    const normalized = messages.slice(-80);
    set((state) => ({
      messagesByProject: {
        ...state.messagesByProject,
        [projectId]: normalized,
      },
      loadedProjectIds: {
        ...state.loadedProjectIds,
        [projectId]: true,
      },
    }));
    safeWriteStorage(codexChatStorageKey(projectId), serializeCodexMessages(normalized));
  }

  function appendProjectMessage(projectId: string, message: Omit<CodexPanelMessage, 'id' | 'createdAt'>) {
    const messages = get().messagesByProject[projectId] ?? [];
    const messageId = createCodexMessageId(`codex-${message.role}`);
    setProjectMessages(projectId, [
      ...messages,
      {
        ...message,
        id: messageId,
        createdAt: new Date().toISOString(),
      },
    ]);
    return messageId;
  }

  function appendProjectMessageOnce(
    projectId: string,
    message: Omit<CodexPanelMessage, 'id' | 'createdAt'>,
    windowMs = 120000,
  ) {
    const messages = get().messagesByProject[projectId] ?? [];
    const nowMs = Date.now();
    const duplicate = [...messages].reverse().find((existing) => (
      existing.role === message.role &&
      existing.kind === message.kind &&
      existing.content === message.content &&
      nowMs - Date.parse(existing.createdAt) < windowMs
    ));
    if (duplicate) {
      return duplicate.id;
    }
    return appendProjectMessage(projectId, message);
  }

  async function selectedSkillsForTurn() {
    if (get().codexAuthMode !== 'default') {
      return { primarySkillId: undefined, supportingSkillIds: [] };
    }
    const primarySkillId = (get().primarySkillId || get().selectedSkillId).trim();
    const supportingSkillIds = uniqueSkillIds(get().supportingSkillIds).filter((skillId) => skillId !== primarySkillId);
    if (!primarySkillId && !supportingSkillIds.length) {
      return { primarySkillId: undefined, supportingSkillIds: [] };
    }
    await get().refreshCodexSkills();
    const available = new Set(get().codexSkills.map((skill) => skill.id));
    const missing = [primarySkillId, ...supportingSkillIds].filter((skillId) => skillId && !available.has(skillId));
    if (missing.length) {
      set((state) => ({
        primarySkillId: missing.includes(state.primarySkillId) ? '' : state.primarySkillId,
        selectedSkillId: missing.includes(state.selectedSkillId) ? '' : state.selectedSkillId,
        supportingSkillIds: state.supportingSkillIds.filter((skillId) => !missing.includes(skillId)),
        recentSkillIds: state.recentSkillIds.filter((skillId) => !missing.includes(skillId)),
      }));
      persistConfig();
      throw new Error('选中的 Codex 技能已从本机移除。列表已刷新，请重新选择。');
    }
    return { primarySkillId: primarySkillId || undefined, supportingSkillIds };
  }

  function setProjectBusy(projectId: string, busy: boolean) {
    set((state) => ({
      busyProjectIds: {
        ...state.busyProjectIds,
        [projectId]: busy,
      },
    }));
  }

  function applyCodexEvent(projectId: string, event: CodexSidecarEvent) {
    const eventProjectId = event.projectId || projectId;
    markSidecarSeen(eventProjectId);
    const messages = get().messagesByProject[eventProjectId] ?? [];

    if (event.type === 'transport') {
      reconnectAttempts.delete(eventProjectId);
      if (get().engine === 'codex-sidecar' && get().codexStatus === 'reconnecting') {
        set({ codexStatus: 'ready', codexError: undefined });
      }
      return;
    }

    if (event.type === 'session') {
      reconnectAttempts.delete(eventProjectId);
      set({
        codexStatus: 'ready',
        codexError: undefined,
        codexSession: {
          projectId: eventProjectId,
          sessionId: event.sessionId,
          threadId: typeof event.data === 'object' && event.data && 'threadId' in event.data
            ? String((event.data as { threadId?: unknown }).threadId ?? '')
            : undefined,
          runtime: typeof event.data === 'object' && event.data && 'runtime' in event.data
            ? event.data.runtime as CodexSessionInfo['runtime']
            : undefined,
          status: 'ready',
        },
      });
      return;
    }

    if (event.type === 'connectionRetry') {
      const message = localizeCodexRuntimeText(event.message || event.text || 'Codex 流连接已中断，正在重试。');
      set({
        codexStatus: 'reconnecting',
        codexError: undefined,
      });
      const last = messages[messages.length - 1];
      if (last?.kind !== 'tool' || last.content !== message) {
        appendProjectMessage(eventProjectId, {
          role: 'system',
          kind: 'tool',
          content: message,
          turnId: event.turnId,
          status: 'complete',
          source: event.source,
        });
      }
      return;
    }

    if (event.type === 'turnStarted') {
      const requestContextMessage = event.source === 'canvas-node' && event.message?.trim()
        ? {
          id: createCodexMessageId('codex-request-context'),
          role: 'system' as const,
          kind: 'tool' as const,
          content: 'Codex 请求上下文',
          rawContent: event.message.trim(),
          createdAt: event.createdAt ?? new Date().toISOString(),
          turnId: event.turnId,
          status: 'complete' as const,
          source: event.source,
        } satisfies CodexPanelMessage
        : undefined;
      setProjectBusy(eventProjectId, true);
      setProjectMessages(eventProjectId, [
        ...completeStreamingMessages(messages),
        ...(requestContextMessage ? [requestContextMessage] : []),
        {
          id: createCodexMessageId('codex-assistant'),
          role: 'assistant',
          kind: 'message',
          content: '',
          createdAt: event.createdAt ?? new Date().toISOString(),
          turnId: event.turnId,
          status: 'streaming',
          source: event.source,
        } satisfies CodexPanelMessage,
      ]);
      return;
    }

    if (event.type === 'textDelta' && (event.delta || event.text)) {
      if (get().codexStatus === 'reconnecting') {
        set({ codexStatus: 'ready', codexError: undefined });
      }
      setProjectMessages(eventProjectId, updateStreamingAssistantMessage(messages, event, event.delta || event.text || ''));
      return;
    }

    if (event.type === 'thinkingDelta' && (event.delta || event.text)) {
      const content = event.delta || event.text || '';
      const last = messages[messages.length - 1];
      if (last?.kind === 'thinking' && last.status === 'streaming' && (!event.turnId || last.turnId === event.turnId)) {
        setProjectMessages(eventProjectId, messages.map((message, index) => (
          index === messages.length - 1
            ? { ...message, content: `${message.content}${content}`, source: message.source ?? event.source }
            : message
        )));
        return;
      }
      setProjectMessages(eventProjectId, [
        ...messages,
        {
          id: createCodexMessageId('codex-thinking'),
          role: 'system',
          kind: 'thinking',
          content,
          createdAt: event.createdAt ?? new Date().toISOString(),
          turnId: event.turnId,
          status: 'streaming',
          source: event.source,
        } satisfies CodexPanelMessage,
      ]);
      return;
    }

    if (event.type === 'imageGenerated') {
      const imagePath = event.path?.trim();
      appendProjectMessage(eventProjectId, {
        role: 'system',
        kind: imagePath ? 'image' : 'tool',
        content: [
          event.title || 'Codex image artifact',
          imagePath
            ? (event.source === 'canvas-node'
              ? '图片结果已返回给画布节点。'
              : '图片结果已生成，正在加入画布。')
            : '图片结果已返回。',
        ].filter(Boolean).join('\n'),
        turnId: event.turnId,
        status: 'complete',
        imagePath,
        source: event.source,
      });
      return;
    }

    if (event.type === 'toolStart' || event.type === 'toolStop' || event.type === 'log') {
      const title = event.title || (
        event.type === 'toolStart'
          ? '工具已启动'
          : event.type === 'toolStop'
            ? '工具已完成'
            : 'Codex 日志'
      );
      appendProjectMessage(eventProjectId, {
        role: 'system',
        kind: 'tool',
        content: [title, event.message, event.path].filter(Boolean).join('\n'),
        turnId: event.turnId,
        status: 'complete',
        source: event.source,
      });
      return;
    }

    if (event.type === 'turnComplete') {
      setProjectBusy(eventProjectId, false);
      if (get().engine === 'codex-sidecar') {
        set({ codexStatus: 'ready', codexError: undefined });
      }
      setProjectMessages(eventProjectId, completeStreamingMessages(messages, event.turnId));
      return;
    }

    if (event.type === 'error') {
      const rawError = event.message || event.text || 'Codex 连接器错误';
      const error = normalizeCodexErrorText(rawError);
      if (isTransientCodexStreamError(String(rawError)) || isTransientCodexStreamError(error)) {
        set({ codexStatus: 'reconnecting', codexError: undefined });
        appendProjectMessage(eventProjectId, {
          role: 'system',
          kind: 'tool',
          content: error,
          turnId: event.turnId,
          status: 'complete',
          source: event.source,
        });
        return;
      }
      set({ codexStatus: 'error', codexError: error });
      setProjectBusy(eventProjectId, false);
      appendProjectMessage(eventProjectId, {
        role: 'system',
        kind: 'error',
        content: error,
        turnId: event.turnId,
        status: 'error',
        source: event.source,
      });
    }
  }

  return {
    engine: persisted.engine === 'codex-sidecar' ? 'codex-sidecar' : 'native',
    codexAuthMode: persisted.codexAuthMode === 'independent' ? 'independent' : 'default',
    reasoningEffort: persisted.reasoningEffort ?? 'high',
    model: normalizeCodexModel(persisted.model),
    sidecarUrl: initialSidecarUrlValue,
    codexCommand: persisted.codexCommand || 'codex',
    independentBaseUrl: persisted.independentBaseUrl || DEFAULT_CODEX_API_BASE_URL,
    independentApiKey: persisted.independentApiKey || '',
    independentQuotaLabel: persisted.independentQuotaLabel || '',
    speed: persisted.speed ?? 'balanced',
    selectedSkillId: persisted.selectedSkillId || '',
    primarySkillId: persisted.primarySkillId || persisted.selectedSkillId || '',
    supportingSkillIds: uniqueSkillIds(persisted.supportingSkillIds ?? []),
    pinnedSkillIds: uniqueSkillIds(persisted.pinnedSkillIds ?? []),
    recentSkillIds: uniqueSkillIds(persisted.recentSkillIds ?? []),
    importedSkillIds: uniqueSkillIds(persisted.importedSkillIds ?? []),
    includeAllLocalSkills: Boolean(persisted.includeAllLocalSkills),
    codexImageSettings: normalizeCodexImageSettings(persisted.codexImageSettings),
    codexStatus: 'idle',
    codexSkills: [],
    codexSkillsStatus: 'idle',
    messagesByProject: {},
    busyProjectIds: {},
    loadedProjectIds: {},

    setEngine: (engine) => {
      set({ engine });
      persistConfig();
      if (engine === 'codex-sidecar') {
        void get().detectCodex();
      }
    },

    setCodexAuthMode: (codexAuthMode) => {
      set({ codexAuthMode });
      persistConfig();
    },

    setReasoningEffort: (reasoningEffort) => {
      set({ reasoningEffort });
      persistConfig();
    },

    setSpeed: (speed) => {
      set({ speed });
      persistConfig();
    },

    setModel: (model) => {
      set({ model: normalizeCodexModel(model) });
      persistConfig();
    },

    setSidecarUrl: (sidecarUrl) => {
      set({
        sidecarUrl: sidecarUrl.trim() || DEFAULT_CODEX_SIDECAR_URL,
        codexSkills: [],
        codexSkillsStatus: 'idle',
        codexSkillsError: undefined,
        codexSkillsLastRefreshedAt: undefined,
      });
      persistConfig();
    },

    setCodexCommand: (codexCommand) => {
      set({ codexCommand });
      persistConfig();
    },

    setIndependentBaseUrl: (independentBaseUrl) => {
      set({ independentBaseUrl: independentBaseUrl.trim() || DEFAULT_CODEX_API_BASE_URL });
      persistConfig();
    },

    setIndependentApiKey: (independentApiKey) => {
      set({ independentApiKey: independentApiKey.trim() });
      persistConfig();
    },

    setIndependentQuotaLabel: (independentQuotaLabel) => {
      set({ independentQuotaLabel: independentQuotaLabel.trim() });
      persistConfig();
    },

    setSelectedSkillId: (selectedSkillId) => {
      set({ selectedSkillId, primarySkillId: selectedSkillId });
      persistConfig();
    },

    setPrimarySkillId: (primarySkillId) => {
      set((state) => ({
        primarySkillId,
        selectedSkillId: primarySkillId,
        supportingSkillIds: state.supportingSkillIds.filter((skillId) => skillId !== primarySkillId),
      }));
      persistConfig();
    },

    addSupportingSkillId: (skillId) => {
      const clean = skillId.trim();
      if (!clean) {
        return;
      }
      set((state) => ({
        supportingSkillIds: uniqueSkillIds([...state.supportingSkillIds, clean]).filter((id) => id !== state.primarySkillId),
      }));
      persistConfig();
    },

    removeSupportingSkillId: (skillId) => {
      set((state) => ({
        supportingSkillIds: state.supportingSkillIds.filter((id) => id !== skillId),
      }));
      persistConfig();
    },

    setSupportingSkillIds: (supportingSkillIds) => {
      set((state) => ({
        supportingSkillIds: uniqueSkillIds(supportingSkillIds).filter((skillId) => skillId !== state.primarySkillId),
      }));
      persistConfig();
    },

    setCodexSkillSelection: (selection) => {
      const primarySkillId = selection.primarySkillId?.trim() || '';
      set({
        primarySkillId,
        selectedSkillId: primarySkillId,
        supportingSkillIds: uniqueSkillIds(selection.supportingSkillIds ?? []).filter((skillId) => skillId !== primarySkillId),
      });
      persistConfig();
    },

    clearCodexSkillSelection: () => {
      set({
        primarySkillId: '',
        selectedSkillId: '',
        supportingSkillIds: [],
      });
      persistConfig();
    },

    togglePinnedSkillId: (skillId) => {
      const clean = skillId.trim();
      if (!clean) {
        return;
      }
      set((state) => ({
        pinnedSkillIds: state.pinnedSkillIds.includes(clean)
          ? state.pinnedSkillIds.filter((id) => id !== clean)
          : uniqueSkillIds([clean, ...state.pinnedSkillIds]).slice(0, 24),
      }));
      persistConfig();
    },

    setIncludeAllLocalSkills: (includeAllLocalSkills) => {
      set({ includeAllLocalSkills });
      persistConfig();
    },

    setCodexImageSettings: (patch) => {
      set((state) => ({
        codexImageSettings: normalizeCodexImageSettings({
          ...state.codexImageSettings,
          ...patch,
        }),
      }));
      persistConfig();
    },

    previewCodexSkillCreate: async (input) => previewCodexSkillCreate(get().sidecarUrl, input),

    createCodexSkill: async (input, selectAfterCreate = true) => {
      const result = await createCodexSkill(get().sidecarUrl, input);
      await get().refreshCodexSkills();
      const skillId = result.skill?.id;
      if (skillId) {
        set((state) => ({
          importedSkillIds: uniqueSkillIds([skillId, ...state.importedSkillIds]).slice(0, 40),
          recentSkillIds: uniqueSkillIds([skillId, ...state.recentSkillIds]).slice(0, 16),
          ...(selectAfterCreate ? { primarySkillId: skillId, selectedSkillId: skillId } : {}),
        }));
        persistConfig();
      }
      return result;
    },

    previewCodexSkillImport: async (files) => previewCodexSkillImport(get().sidecarUrl, files),

    importCodexSkill: async (files, selectAfterImport = true) => {
      const result = await importCodexSkill(get().sidecarUrl, files);
      await get().refreshCodexSkills();
      const skillId = result.skill?.id;
      if (skillId) {
        set((state) => ({
          importedSkillIds: uniqueSkillIds([skillId, ...state.importedSkillIds]).slice(0, 40),
          recentSkillIds: uniqueSkillIds([skillId, ...state.recentSkillIds]).slice(0, 16),
          ...(selectAfterImport ? { primarySkillId: skillId, selectedSkillId: skillId } : {}),
        }));
        persistConfig();
      }
      return result;
    },

    refreshCodexSkills: async () => {
      set({ codexSkillsStatus: 'loading', codexSkillsError: undefined });
      try {
        const sidecarUrl = await resolveSidecarUrl();
        const result = await listCodexSkills(sidecarUrl);
        const skills = Array.isArray(result.skills) ? result.skills : [];
        const skillIds = new Set(skills.map((skill) => skill.id));
        set((state) => ({
          codexSkills: skills,
          codexSkillsStatus: 'ready',
          codexSkillsError: undefined,
          codexSkillsLastRefreshedAt: Date.now(),
          selectedSkillId: state.selectedSkillId && !skillIds.has(state.selectedSkillId)
            ? ''
            : state.selectedSkillId,
          primarySkillId: state.primarySkillId && !skillIds.has(state.primarySkillId)
            ? ''
            : state.primarySkillId,
          supportingSkillIds: state.supportingSkillIds.filter((skillId) => skillIds.has(skillId)),
          recentSkillIds: state.recentSkillIds.filter((skillId) => skillIds.has(skillId)),
          importedSkillIds: state.importedSkillIds.filter((skillId) => skillIds.has(skillId)),
        }));
        persistConfig();
        return skills;
      } catch (error) {
        const message = normalizeError(error);
        set({
          codexSkillsStatus: 'error',
          codexSkillsError: message,
        });
        return [];
      }
    },

    configureCodexCommand: async (command) => {
      const codexCommand = command.trim() || 'codex';
      set({ codexCommand, codexStatus: 'detecting', codexError: undefined });
      persistConfig();
      try {
        const sidecarUrl = await resolveSidecarUrl();
        const result = await configureCodexSidecar({
          baseUrl: sidecarUrl,
          command: codexCommand,
        });
        set({
          codexInfo: result,
          codexStatus: result.available ? 'ready' : 'error',
          codexCommand: result.command || codexCommand,
          codexError: result.available ? undefined : normalizeCodexErrorText(result.error, 'Codex CLI 不可用。'),
        });
        persistConfig();
        return result;
      } catch (error) {
        const message = normalizeError(error);
        set({
          codexStatus: 'offline',
          codexError: `无法配置 Codex 连接器：${message}`,
        });
        return undefined;
      }
    },

    detectCodex: async () => {
      const requestId = ++detectRequestId;
      set({ codexStatus: 'detecting', codexError: undefined });
      try {
        const sidecarUrl = await resolveSidecarUrl();
        const result = await detectCodexSidecar(sidecarUrl);
        if (requestId !== detectRequestId) {
          return result;
        }
        set({
          codexStatus: result.available ? 'ready' : 'error',
          codexInfo: result,
          codexCommand: result.command || get().codexCommand,
          codexError: result.available ? undefined : normalizeCodexErrorText(result.error, 'Codex CLI 不可用。'),
        });
        persistConfig();
        return result;
      } catch (error) {
        if (requestId !== detectRequestId) {
          return undefined;
        }
        const message = normalizeError(error);
        set({
          codexStatus: 'offline',
          codexInfo: { available: false, error: message },
          codexError: message.includes('timed out')
            ? `Codex 连接器在 ${get().sidecarUrl} 检测超时。`
            : `画布没有检测到本机 Codex 连接器。EXE 版会自动启动；网页版开发时需要本机连接器正在运行。`,
        });
        return undefined;
      }
    },

    recoverCodex: async (projectId) => {
      const requestId = ++detectRequestId;
      if (projectId) {
        closeProjectEventSource(projectId);
        setProjectBusy(projectId, false);
      }
      set({ codexStatus: 'reconnecting', codexError: undefined });
      try {
        const sidecarUrl = await resolveSidecarUrl();
        const result = await recoverCodexSidecar(sidecarUrl);
        if (requestId !== detectRequestId) {
          return result;
        }
        set({
          codexStatus: result.available ? 'ready' : 'error',
          codexInfo: result,
          codexSession: undefined,
          codexCommand: result.command || get().codexCommand,
          codexError: result.available ? undefined : normalizeCodexErrorText(result.error, 'Codex CLI 不可用。'),
        });
        persistConfig();
        if (projectId) {
          get().connectProjectEvents(projectId);
          appendProjectMessageOnce(projectId, {
            role: 'system',
            kind: result.available ? 'note' : 'error',
            content: result.available
              ? RECOVERY_NOTICE_CONTENT
              : normalizeCodexErrorText(result.error, 'Codex 恢复失败。'),
            status: result.available ? 'complete' : 'error',
          });
        }
        return result;
      } catch (error) {
        if (requestId !== detectRequestId) {
          return undefined;
        }
        const message = normalizeError(error);
        set({
          codexStatus: 'offline',
          codexInfo: { available: false, error: message },
          codexSession: undefined,
          codexError: message.includes('timed out')
            ? `Codex 连接器在 ${get().sidecarUrl} 恢复超时。`
            : `画布没有检测到本机 Codex 连接器。EXE 版会自动启动；网页版开发时需要本机连接器正在运行。`,
        });
        if (projectId) {
          appendProjectMessageOnce(projectId, {
            role: 'system',
            kind: 'error',
            content: get().codexError || message,
            status: 'error',
          });
        }
        return undefined;
      }
    },

    connectProjectEvents: (projectId) => {
      if (typeof window !== 'undefined') {
        const reconnectTimer = reconnectTimers.get(projectId);
        if (reconnectTimer) {
          window.clearTimeout(reconnectTimer);
          reconnectTimers.delete(projectId);
        }
      }

      if (!get().loadedProjectIds[projectId]) {
        const messages = safeReadStorage<CodexPanelMessage[]>(codexChatStorageKey(projectId), []);
        set((state) => ({
          messagesByProject: {
            ...state.messagesByProject,
            [projectId]: serializeCodexMessages(messages),
          },
          loadedProjectIds: {
            ...state.loadedProjectIds,
            [projectId]: true,
          },
        }));
      }

      if (eventSources.has(projectId) || typeof window === 'undefined') {
        return;
      }

      try {
        const source = openCodexProjectEvents(projectId, get().sidecarUrl);
        eventSources.set(projectId, source);
        source.onopen = () => {
          markSidecarSeen(projectId);
          reconnectAttempts.delete(projectId);
          if (get().engine === 'codex-sidecar') {
            set((state) => ({
              codexStatus: state.codexStatus === 'detecting' || state.codexStatus === 'starting'
                ? state.codexStatus
                : 'ready',
              codexError: undefined,
            }));
          }
        };
        source.onmessage = (message) => {
          try {
            applyCodexEvent(projectId, JSON.parse(message.data) as CodexSidecarEvent);
          } catch (error) {
            appendProjectMessage(projectId, {
              role: 'system',
              kind: 'error',
              content: normalizeError(error),
              status: 'error',
            });
          }
        };
        source.onerror = () => {
          eventSources.delete(projectId);
          source.close();
          if (get().engine === 'codex-sidecar') {
            const attempt = (reconnectAttempts.get(projectId) ?? 0) + 1;
            reconnectAttempts.set(projectId, attempt);
            const delay = reconnectDelayMs(attempt);
            const shouldMarkOffline = attempt >= SIDECAR_OFFLINE_RECONNECT_ATTEMPTS && !hasRecentSidecarConnection(projectId);
            set({
              codexStatus: shouldMarkOffline ? 'offline' : 'reconnecting',
              codexError: shouldMarkOffline
                ? `无法连接到 Codex 连接器 ${get().sidecarUrl}，将在 ${Math.round(delay / 1000)} 秒后重试。`
                : undefined,
            });
            const timer = window.setTimeout(() => {
              reconnectTimers.delete(projectId);
              void checkCodexSidecarHealth(get().sidecarUrl).then((health) => {
                if (health.ok) {
                  markSidecarSeen(projectId);
                  get().connectProjectEvents(projectId);
                } else {
                  throw new Error(health.error || 'Codex 连接器健康检查失败。');
                }
              }).catch(() => {
                if (get().engine === 'codex-sidecar') {
                  get().connectProjectEvents(projectId);
                }
              });
            }, delay);
            reconnectTimers.set(projectId, timer);
          }
        };
      } catch (error) {
        set({ codexStatus: 'offline', codexError: normalizeError(error) });
      }
    },

    startCodex: async (projectId) => {
      set({ codexStatus: 'starting', codexError: undefined });
      try {
        const auth = resolveCodexAuthConfig();
        const sidecarUrl = await resolveSidecarUrl();
        const session = await postCodexSessionStart({
          projectId,
          model: get().model,
          reasoningEffort: get().reasoningEffort,
          authMode: auth.authMode,
          speed: auth.authMode === 'default' ? get().speed : undefined,
          apiBaseUrl: auth.apiBaseUrl,
          apiKey: auth.apiKey,
          quotaLabel: auth.quotaLabel,
          baseUrl: sidecarUrl,
        });
        set({
          codexStatus: session.status === 'ready' ? 'ready' : 'error',
          codexSession: session,
          codexError: session.error ? normalizeCodexErrorText(session.error) : undefined,
        });
        return session;
      } catch (error) {
        const message = normalizeError(error);
        set({ codexStatus: 'error', codexError: message });
        return undefined;
      }
    },

    restartCodex: async (projectId, options) => {
      setProjectBusy(projectId, false);
      set({ codexStatus: 'starting', codexError: undefined });
      try {
        const auth = resolveCodexAuthConfig();
        const sidecarUrl = await resolveSidecarUrl();
        const session = await postCodexSessionRestart({
          projectId,
          model: get().model,
          reasoningEffort: get().reasoningEffort,
          authMode: auth.authMode,
          speed: auth.authMode === 'default' ? get().speed : undefined,
          apiBaseUrl: auth.apiBaseUrl,
          apiKey: auth.apiKey,
          quotaLabel: auth.quotaLabel,
          baseUrl: sidecarUrl,
        });
        set({
          codexStatus: session.status === 'ready' ? 'ready' : 'error',
          codexSession: session,
          codexError: session.error ? normalizeCodexErrorText(session.error) : undefined,
        });
        if (!options?.silent || session.status !== 'ready') {
          appendProjectMessage(projectId, {
            role: 'system',
            kind: 'note',
            content: session.status === 'ready' ? 'Codex 会话已重启。' : session.error || 'Codex 会话重启失败。',
            status: session.status === 'ready' ? 'complete' : 'error',
          });
        }
        return session;
      } catch (error) {
        const message = normalizeError(error);
        set({ codexStatus: 'error', codexError: message });
        appendProjectMessage(projectId, {
          role: 'system',
          kind: 'error',
          content: message,
          status: 'error',
        });
        return undefined;
      }
    },

    sendCodexMessage: async (projectId, content, displayContent, referenceImages = [], options = {}) => {
      const prompt = content.trim();
      if (!prompt) {
        return;
      }
      const visiblePrompt = displayContent?.trim() || prompt;

      get().connectProjectEvents(projectId);
      const userMessageId = appendProjectMessage(projectId, {
        role: 'user',
        kind: 'message',
        content: visiblePrompt,
        rawContent: visiblePrompt === prompt ? undefined : prompt,
        status: 'complete',
        source: 'sidebar',
      });
      setProjectBusy(projectId, true);

      try {
        const session = await get().startCodex(projectId);
        if (session?.status !== 'ready') {
          throw new Error(session?.error || get().codexError || 'Codex 会话启动失败。');
        }
        const auth = resolveCodexAuthConfig();
        const skillSelection = options.skipSelectedSkills
          ? { primarySkillId: '', supportingSkillIds: [] }
          : await selectedSkillsForTurn();
        const skillNames = namesForSkillSelection(get().codexSkills, skillSelection);
        if (skillNames.length) {
          setProjectMessages(projectId, (get().messagesByProject[projectId] ?? []).map((message) => (
            message.id === userMessageId
              ? {
                ...message,
                primarySkillId: skillSelection.primarySkillId,
                supportingSkillIds: skillSelection.supportingSkillIds,
                skillNames,
              }
              : message
          )));
          set((state) => ({
            recentSkillIds: uniqueSkillIds([
              skillSelection.primarySkillId || '',
              ...(skillSelection.supportingSkillIds ?? []),
              ...state.recentSkillIds,
            ]).slice(0, 16),
          }));
          persistConfig();
        }
        const sidecarUrl = await resolveSidecarUrl();
        const result = await postCodexMessage({
          projectId,
          prompt,
          model: get().model,
          reasoningEffort: get().reasoningEffort,
          ...auth,
          speed: auth.authMode === 'default' ? get().speed : undefined,
          primarySkillId: skillSelection.primarySkillId,
          supportingSkillIds: skillSelection.supportingSkillIds,
          referenceImages,
          baseUrl: sidecarUrl,
        });
        if (!result.ok) {
          throw new Error(result.error || 'Codex 回合启动失败。');
        }
      } catch (error) {
        const message = normalizeError(error);
        setProjectBusy(projectId, false);
        set({ codexStatus: 'error', codexError: message });
        appendProjectMessage(projectId, {
          role: 'system',
          kind: 'error',
          content: message,
          status: 'error',
        });
      }
    },

    interruptCodexTurn: async (projectId) => {
      try {
        const sidecarUrl = await resolveSidecarUrl();
        await postCodexInterrupt(projectId, sidecarUrl);
      } catch (error) {
        appendProjectMessage(projectId, {
          role: 'system',
          kind: 'error',
          content: normalizeError(error),
          status: 'error',
        });
      } finally {
        setProjectBusy(projectId, false);
      }
    },

    clearCodexMessages: (projectId) => {
      setProjectBusy(projectId, false);
      set((state) => ({
        codexError: undefined,
        codexStatus: state.codexInfo?.available ? 'ready' : state.codexStatus,
      }));
      setProjectMessages(projectId, []);
    },

    updateCodexMessage: (projectId, messageId, patch) => {
      const messages = get().messagesByProject[projectId] ?? [];
      setProjectMessages(projectId, messages.map((message) => (
        message.id === messageId ? { ...message, ...patch } : message
      )));
    },
  };
});
