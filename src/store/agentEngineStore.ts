import { create } from 'zustand';
import {
  DEFAULT_CODEX_SIDECAR_URL,
  checkCodexSidecarHealth,
  configureCodexSidecar,
  detectCodexSidecar,
  interruptCodexTurn as postCodexInterrupt,
  listCodexSkills,
  openCodexProjectEvents,
  restartCodexSession as postCodexSessionRestart,
  sendCodexMessage as postCodexMessage,
  startCodexSession as postCodexSessionStart,
  type CodexDetectResult,
  type CodexSessionInfo,
  type CodexSidecarEvent,
  type CodexSkillInfo,
  type CodexTurnSource,
} from '../services/codexSidecar';
import type { CanvasAgentConfig, CanvasAgentEngine, CanvasCodexAuthMode, CanvasCodexReasoningEffort, CanvasCodexSpeed } from '../types';
import { readStorage, writeStorage } from '../utils/storage';
import { normalizeCodexModel } from '../codex/codexModels';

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
  refreshCodexSkills: () => Promise<CodexSkillInfo[]>;
  configureCodexCommand: (command: string) => Promise<CodexDetectResult | undefined>;
  updateCodexMessage: (projectId: string, messageId: string, patch: Partial<CodexPanelMessage>) => void;
  detectCodex: () => Promise<CodexDetectResult | undefined>;
  connectProjectEvents: (projectId: string) => void;
  startCodex: (projectId: string) => Promise<CodexSessionInfo | undefined>;
  restartCodex: (projectId: string) => Promise<CodexSessionInfo | undefined>;
  sendCodexMessage: (projectId: string, content: string, displayContent?: string) => Promise<void>;
  interruptCodexTurn: (projectId: string) => Promise<void>;
  clearCodexMessages: (projectId: string) => void;
}

const CONFIG_KEY = 'ai-canvas-agent-engine-v1';
const CHAT_KEY_PREFIX = 'ai-canvas-codex-chat-v1';
export const DEFAULT_CODEX_API_BASE_URL = 'https://api.openai.com/v1';
const eventSources = new Map<string, EventSource>();
const reconnectTimers = new Map<string, ReturnType<typeof setTimeout>>();
const reconnectAttempts = new Map<string, number>();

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
  } satisfies AgentEnginePersistedConfig;
}

function normalizeError(error: unknown) {
  if (error instanceof Error) {
    if (error.name === 'AbortError') {
      return 'Codex Sidecar detection timed out.';
    }
    return error.message || error.name;
  }
  if (typeof error === 'string') {
    return error;
  }
  return 'Unknown Codex Sidecar error';
}

function isTransientCodexStreamError(message: string) {
  return /Reconnecting|willRetry["']?\s*:\s*true|responseStreamDisconnected|stream disconnected|stream closed before response/i.test(message);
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
    setProjectMessages(projectId, [
      ...messages,
      {
        ...message,
        id: createCodexMessageId(`codex-${message.role}`),
        createdAt: new Date().toISOString(),
      },
    ]);
  }

  async function selectedSkillIdForTurn() {
    const skillId = get().selectedSkillId.trim();
    if (!skillId || get().codexAuthMode !== 'default') {
      return undefined;
    }
    if (get().codexSkillsStatus !== 'ready') {
      await get().refreshCodexSkills();
    }
    const selectedSkill = get().codexSkills.find((skill) => skill.id === skillId);
    if (!selectedSkill) {
      throw new Error('Selected Codex skill is not available locally. Refresh skills or choose Auto.');
    }
    return selectedSkill.id;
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
          status: 'ready',
        },
      });
      return;
    }

    if (event.type === 'connectionRetry') {
      const message = event.message || event.text || 'Codex stream interrupted; retrying.';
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
          content: 'Codex request context',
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
      appendProjectMessage(eventProjectId, {
        role: 'system',
        kind: 'tool',
        content: [
          event.title || 'Codex image artifact',
          event.path ? '图片结果已返回给画布节点，不在聊天区直接展示。' : '图片结果已返回。'
        ].filter(Boolean).join('\n'),
        turnId: event.turnId,
        status: 'complete',
        source: event.source,
      });
      return;
    }

    if (event.type === 'toolStart' || event.type === 'toolStop' || event.type === 'log') {
      const title = event.title || (
        event.type === 'toolStart'
          ? 'Tool started'
          : event.type === 'toolStop'
            ? 'Tool finished'
            : 'Codex log'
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
      const error = event.message || event.text || 'Codex Sidecar error';
      if (isTransientCodexStreamError(error)) {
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
    sidecarUrl: persisted.sidecarUrl || DEFAULT_CODEX_SIDECAR_URL,
    codexCommand: persisted.codexCommand || 'codex',
    independentBaseUrl: persisted.independentBaseUrl || DEFAULT_CODEX_API_BASE_URL,
    independentApiKey: persisted.independentApiKey || '',
    independentQuotaLabel: persisted.independentQuotaLabel || '',
    speed: persisted.speed ?? 'balanced',
    selectedSkillId: persisted.selectedSkillId || '',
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
      set({ selectedSkillId });
      persistConfig();
    },

    refreshCodexSkills: async () => {
      set({ codexSkillsStatus: 'loading', codexSkillsError: undefined });
      try {
        const result = await listCodexSkills(get().sidecarUrl);
        const skills = Array.isArray(result.skills) ? result.skills : [];
        set((state) => ({
          codexSkills: skills,
          codexSkillsStatus: 'ready',
          codexSkillsError: undefined,
          selectedSkillId: state.selectedSkillId && !skills.some((skill) => skill.id === state.selectedSkillId)
            ? ''
            : state.selectedSkillId,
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
        const result = await configureCodexSidecar({
          baseUrl: get().sidecarUrl,
          command: codexCommand,
        });
        set({
          codexInfo: result,
          codexStatus: result.available ? 'ready' : 'error',
          codexError: result.available ? undefined : result.error || 'Codex CLI is not available.',
        });
        return result;
      } catch (error) {
        const message = normalizeError(error);
        set({
          codexStatus: 'offline',
          codexError: `Cannot configure Codex Sidecar: ${message}`,
        });
        return undefined;
      }
    },

    detectCodex: async () => {
      const requestId = ++detectRequestId;
      set({ codexStatus: 'detecting', codexError: undefined });
      try {
        const result = await detectCodexSidecar(get().sidecarUrl);
        if (requestId !== detectRequestId) {
          return result;
        }
        set({
          codexStatus: result.available ? 'ready' : 'error',
          codexInfo: result,
          codexCommand: result.command || get().codexCommand,
          codexError: result.available ? undefined : result.error || 'Codex CLI is not available.',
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
            ? `Codex Sidecar did not answer detection within 15s at ${get().sidecarUrl}.`
            : `Cannot reach Codex Sidecar at ${get().sidecarUrl}. Run npm run codex:sidecar first.`,
        });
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
            set({
              codexStatus: attempt <= 4 ? 'reconnecting' : 'offline',
              codexError: attempt <= 4
                ? undefined
                : `Cannot reach Codex Sidecar at ${get().sidecarUrl}. Retrying in ${Math.round(delay / 1000)}s.`,
            });
            const timer = window.setTimeout(() => {
              reconnectTimers.delete(projectId);
              void checkCodexSidecarHealth(get().sidecarUrl).then((health) => {
                if (health.ok) {
                  get().connectProjectEvents(projectId);
                } else {
                  throw new Error(health.error || 'Codex Sidecar health check failed.');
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
        const session = await postCodexSessionStart({
          projectId,
          model: get().model,
          reasoningEffort: get().reasoningEffort,
          authMode: auth.authMode,
          speed: auth.authMode === 'default' ? get().speed : undefined,
          apiBaseUrl: auth.apiBaseUrl,
          apiKey: auth.apiKey,
          quotaLabel: auth.quotaLabel,
          baseUrl: get().sidecarUrl,
        });
        set({
          codexStatus: session.status === 'ready' ? 'ready' : 'error',
          codexSession: session,
          codexError: session.error,
        });
        return session;
      } catch (error) {
        const message = normalizeError(error);
        set({ codexStatus: 'error', codexError: message });
        return undefined;
      }
    },

    restartCodex: async (projectId) => {
      setProjectBusy(projectId, false);
      set({ codexStatus: 'starting', codexError: undefined });
      try {
        const auth = resolveCodexAuthConfig();
        const session = await postCodexSessionRestart({
          projectId,
          model: get().model,
          reasoningEffort: get().reasoningEffort,
          authMode: auth.authMode,
          speed: auth.authMode === 'default' ? get().speed : undefined,
          apiBaseUrl: auth.apiBaseUrl,
          apiKey: auth.apiKey,
          quotaLabel: auth.quotaLabel,
          baseUrl: get().sidecarUrl,
        });
        set({
          codexStatus: session.status === 'ready' ? 'ready' : 'error',
          codexSession: session,
          codexError: session.error,
        });
        appendProjectMessage(projectId, {
          role: 'system',
          kind: 'note',
          content: session.status === 'ready' ? 'Codex 会话已重启。' : session.error || 'Codex 会话重启失败。',
          status: session.status === 'ready' ? 'complete' : 'error',
        });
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

    sendCodexMessage: async (projectId, content, displayContent) => {
      const prompt = content.trim();
      if (!prompt) {
        return;
      }
      const visiblePrompt = displayContent?.trim() || prompt;

      get().connectProjectEvents(projectId);
      appendProjectMessage(projectId, {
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
          throw new Error(session?.error || 'Codex session failed to start.');
        }
        const auth = resolveCodexAuthConfig();
        const selectedSkillId = await selectedSkillIdForTurn();
        const result = await postCodexMessage({
          projectId,
          prompt,
          model: get().model,
          reasoningEffort: get().reasoningEffort,
          ...auth,
          speed: auth.authMode === 'default' ? get().speed : undefined,
          selectedSkillId,
          baseUrl: get().sidecarUrl,
        });
        if (!result.ok) {
          throw new Error(result.error || 'Codex turn failed to start.');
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
        await postCodexInterrupt(projectId, get().sidecarUrl);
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
