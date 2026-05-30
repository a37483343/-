import { create } from 'zustand';
import {
  DEFAULT_CODEX_SIDECAR_URL,
  configureCodexSidecar,
  detectCodexSidecar,
  interruptCodexTurn as postCodexInterrupt,
  openCodexProjectEvents,
  sendCodexMessage as postCodexMessage,
  startCodexSession as postCodexSessionStart,
  type CodexDetectResult,
  type CodexSessionInfo,
  type CodexSidecarEvent,
} from '../services/codexSidecar';
import type { CanvasAgentEngine, CanvasCodexReasoningEffort, CanvasCodexSpeed } from '../types';
import { readStorage, writeStorage } from '../utils/storage';

export type CodexConnectionStatus = 'idle' | 'detecting' | 'starting' | 'ready' | 'offline' | 'error';

export type CodexPanelMessageRole = 'user' | 'assistant' | 'system';
export type CodexPanelMessageKind = 'message' | 'thinking' | 'tool' | 'error' | 'note' | 'image';

export interface CodexPanelMessage {
  id: string;
  role: CodexPanelMessageRole;
  kind: CodexPanelMessageKind;
  content: string;
  createdAt: string;
  turnId?: string;
  status?: 'streaming' | 'complete' | 'error';
  imagePath?: string;
  imageDataUrl?: string;
  imageMimeType?: string;
  imageAssetId?: string;
}

interface AgentEnginePersistedConfig {
  engine?: CanvasAgentEngine;
  reasoningEffort?: CanvasCodexReasoningEffort;
  model?: string;
  sidecarUrl?: string;
  codexCommand?: string;
  speed?: CanvasCodexSpeed;
}

interface AgentEngineState {
  engine: CanvasAgentEngine;
  reasoningEffort: CanvasCodexReasoningEffort;
  model: string;
  sidecarUrl: string;
  codexCommand: string;
  speed: CanvasCodexSpeed;
  codexStatus: CodexConnectionStatus;
  codexInfo?: CodexDetectResult;
  codexSession?: CodexSessionInfo;
  codexError?: string;
  messagesByProject: Record<string, CodexPanelMessage[]>;
  busyProjectIds: Record<string, boolean>;
  loadedProjectIds: Record<string, boolean>;
  setEngine: (engine: CanvasAgentEngine) => void;
  setReasoningEffort: (reasoningEffort: CanvasCodexReasoningEffort) => void;
  setSpeed: (speed: CanvasCodexSpeed) => void;
  setModel: (model: string) => void;
  setSidecarUrl: (sidecarUrl: string) => void;
  setCodexCommand: (command: string) => void;
  configureCodexCommand: (command: string) => Promise<CodexDetectResult | undefined>;
  updateCodexMessage: (projectId: string, messageId: string, patch: Partial<CodexPanelMessage>) => void;
  detectCodex: () => Promise<CodexDetectResult | undefined>;
  connectProjectEvents: (projectId: string) => void;
  startCodex: (projectId: string) => Promise<CodexSessionInfo | undefined>;
  sendCodexMessage: (projectId: string, content: string) => Promise<void>;
  interruptCodexTurn: (projectId: string) => Promise<void>;
  clearCodexMessages: (projectId: string) => void;
}

const CONFIG_KEY = 'ai-canvas-agent-engine-v1';
const CHAT_KEY_PREFIX = 'ai-canvas-codex-chat-v1';
const DEFAULT_CODEX_MODEL = 'GPT-5.5';

const eventSources = new Map<string, EventSource>();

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

function persistedConfigFromState(state: Pick<AgentEngineState, 'engine' | 'reasoningEffort' | 'model' | 'sidecarUrl' | 'codexCommand' | 'speed'>) {
  return {
    engine: state.engine,
    reasoningEffort: state.reasoningEffort,
    model: state.model,
    sidecarUrl: state.sidecarUrl,
    codexCommand: state.codexCommand,
    speed: state.speed,
  } satisfies AgentEnginePersistedConfig;
}

function normalizeError(error: unknown) {
  if (error instanceof Error) {
    return error.message || error.name;
  }
  if (typeof error === 'string') {
    return error;
  }
  return 'Unknown Codex Sidecar error';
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
        ? { ...message, content: `${message.content}${content}`, turnId: turnId ?? message.turnId }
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

export const useAgentEngineStore = create<AgentEngineState>((set, get) => {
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

    if (event.type === 'session') {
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

    if (event.type === 'turnStarted') {
      setProjectBusy(eventProjectId, true);
      setProjectMessages(eventProjectId, [
        ...completeStreamingMessages(messages),
        {
          id: createCodexMessageId('codex-assistant'),
          role: 'assistant',
          kind: 'message',
          content: '',
          createdAt: event.createdAt ?? new Date().toISOString(),
          turnId: event.turnId,
          status: 'streaming',
        } satisfies CodexPanelMessage,
      ]);
      return;
    }

    if (event.type === 'textDelta' && (event.delta || event.text)) {
      setProjectMessages(eventProjectId, updateStreamingAssistantMessage(messages, event, event.delta || event.text || ''));
      return;
    }

    if (event.type === 'thinkingDelta' && (event.delta || event.text)) {
      const content = event.delta || event.text || '';
      const last = messages[messages.length - 1];
      if (last?.kind === 'thinking' && last.status === 'streaming' && (!event.turnId || last.turnId === event.turnId)) {
        setProjectMessages(eventProjectId, messages.map((message, index) => (
          index === messages.length - 1
            ? { ...message, content: `${message.content}${content}` }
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
        } satisfies CodexPanelMessage,
      ]);
      return;
    }

    if (event.type === 'imageGenerated') {
      appendProjectMessage(eventProjectId, {
        role: 'system',
        kind: 'image',
        content: event.title || 'Codex Image',
        imagePath: event.path,
        turnId: event.turnId,
        status: 'complete',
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
      });
      return;
    }

    if (event.type === 'turnComplete') {
      setProjectBusy(eventProjectId, false);
      setProjectMessages(eventProjectId, completeStreamingMessages(messages, event.turnId));
      return;
    }

    if (event.type === 'error') {
      const error = event.message || event.text || 'Codex Sidecar error';
      set({ codexStatus: 'error', codexError: error });
      setProjectBusy(eventProjectId, false);
      appendProjectMessage(eventProjectId, {
        role: 'system',
        kind: 'error',
        content: error,
        turnId: event.turnId,
        status: 'error',
      });
    }
  }

  return {
    engine: persisted.engine === 'codex-sidecar' ? 'codex-sidecar' : 'native',
    reasoningEffort: persisted.reasoningEffort ?? 'high',
    model: persisted.model || DEFAULT_CODEX_MODEL,
    sidecarUrl: persisted.sidecarUrl || DEFAULT_CODEX_SIDECAR_URL,
    codexCommand: persisted.codexCommand || 'codex',
    speed: persisted.speed ?? 'balanced',
    codexStatus: 'idle',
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

    setReasoningEffort: (reasoningEffort) => {
      set({ reasoningEffort });
      persistConfig();
    },

    setSpeed: (speed) => {
      set({ speed });
      persistConfig();
    },

    setModel: (model) => {
      set({ model });
      persistConfig();
    },

    setSidecarUrl: (sidecarUrl) => {
      set({ sidecarUrl: sidecarUrl.trim() || DEFAULT_CODEX_SIDECAR_URL });
      persistConfig();
    },

    setCodexCommand: (codexCommand) => {
      set({ codexCommand });
      persistConfig();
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
      set({ codexStatus: 'detecting', codexError: undefined });
      try {
        const result = await detectCodexSidecar(get().sidecarUrl);
        set({
          codexStatus: result.available ? 'ready' : 'error',
          codexInfo: result,
          codexCommand: result.command || get().codexCommand,
          codexError: result.available ? undefined : result.error || 'Codex CLI is not available.',
        });
        persistConfig();
        return result;
      } catch (error) {
        const message = normalizeError(error);
        set({
          codexStatus: 'offline',
          codexInfo: { available: false, error: message },
          codexError: `Cannot reach Codex Sidecar at ${get().sidecarUrl}. Run npm run codex:sidecar first.`,
        });
        return undefined;
      }
    },

    connectProjectEvents: (projectId) => {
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
            set({
              codexStatus: 'offline',
              codexError: `Cannot reach Codex Sidecar at ${get().sidecarUrl}.`,
            });
          }
        };
      } catch (error) {
        set({ codexStatus: 'offline', codexError: normalizeError(error) });
      }
    },

    startCodex: async (projectId) => {
      set({ codexStatus: 'starting', codexError: undefined });
      try {
        const session = await postCodexSessionStart({
          projectId,
          model: get().model,
          reasoningEffort: get().reasoningEffort,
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

    sendCodexMessage: async (projectId, content) => {
      const prompt = content.trim();
      if (!prompt) {
        return;
      }

      get().connectProjectEvents(projectId);
      appendProjectMessage(projectId, {
        role: 'user',
        kind: 'message',
        content: prompt,
        status: 'complete',
      });
      setProjectBusy(projectId, true);

      try {
        const session = await get().startCodex(projectId);
        if (session?.status !== 'ready') {
          throw new Error(session?.error || 'Codex session failed to start.');
        }
        const result = await postCodexMessage({
          projectId,
          prompt,
          model: get().model,
          reasoningEffort: get().reasoningEffort,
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
