import { readStorage, removeStorage, writeStorage } from './storage';

export type AgentTaskType = 'ecommerce-image' | 'aigc-video';
export type AgentReferenceSource = 'none' | 'task' | 'canvas' | 'knowledge';
export type AgentOutputMode = 'plan' | 'prompts' | 'storyboard' | 'checklist';

export type StudioAgentRunStatus = 'success' | 'error';
export type StudioAgentRunSource = 'primary' | 'assistant';

export interface StudioAgentMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  tone?: 'normal' | 'error';
}

export interface StudioAgentDraft {
  agentTask?: string;
  agentTaskType?: AgentTaskType;
  agentReferenceSource?: AgentReferenceSource;
  agentOutputMode?: AgentOutputMode;
  assistantMessages?: StudioAgentMessage[];
}

export interface StudioAgentRun {
  id: string;
  task: string;
  taskType: AgentTaskType;
  referenceSource: AgentReferenceSource;
  outputMode: AgentOutputMode;
  providerLabel: string;
  model: string;
  createdAt: string;
  status: StudioAgentRunStatus;
  source: StudioAgentRunSource;
  content?: string;
  error?: string;
  referenceImageKeys?: string[];
  referenceImageNames?: string[];
}

const STUDIO_AGENT_RUNS_STORAGE_PREFIX = 'dark-ai-studio-agent-runs-v1';
const STUDIO_AGENT_DRAFT_STORAGE_PREFIX = 'dark-ai-studio-agent-draft-v1';
export const STUDIO_AGENT_RUN_LIMIT = 30;

function projectScopedStorageKey(prefix: string, projectId?: string | null) {
  return `${prefix}:${projectId ?? 'default'}`;
}

export function studioAgentRunsStorageKey(projectId?: string | null) {
  return projectScopedStorageKey(STUDIO_AGENT_RUNS_STORAGE_PREFIX, projectId);
}

export function studioAgentDraftStorageKey(projectId?: string | null) {
  return projectScopedStorageKey(STUDIO_AGENT_DRAFT_STORAGE_PREFIX, projectId);
}

function isAgentTaskType(value: unknown): value is AgentTaskType {
  return value === 'ecommerce-image' || value === 'aigc-video';
}

function isAgentReferenceSource(value: unknown): value is AgentReferenceSource {
  return value === 'none' || value === 'task' || value === 'canvas' || value === 'knowledge';
}

function isAgentOutputMode(value: unknown): value is AgentOutputMode {
  return value === 'plan' || value === 'prompts' || value === 'storyboard' || value === 'checklist';
}

function normalizeAgentRun(run: Partial<StudioAgentRun>): StudioAgentRun | undefined {
  if (!run || !run.id || !run.task || !run.createdAt) {
    return undefined;
  }

  return {
    id: run.id,
    task: run.task,
    taskType: isAgentTaskType(run.taskType) ? run.taskType : 'ecommerce-image',
    referenceSource: isAgentReferenceSource(run.referenceSource) ? run.referenceSource : 'task',
    outputMode: isAgentOutputMode(run.outputMode) ? run.outputMode : 'plan',
    providerLabel: run.providerLabel || 'Agent',
    model: run.model || '',
    createdAt: run.createdAt,
    status: run.status === 'error' ? 'error' : 'success',
    source: run.source === 'assistant' ? 'assistant' : 'primary',
    content: run.content,
    error: run.error,
    referenceImageKeys: Array.isArray(run.referenceImageKeys) ? run.referenceImageKeys.filter(Boolean) : [],
    referenceImageNames: Array.isArray(run.referenceImageNames) ? run.referenceImageNames.filter(Boolean) : [],
  };
}

function normalizeAgentMessage(message: Partial<StudioAgentMessage>): StudioAgentMessage | undefined {
  if (!message?.id || !message.text) {
    return undefined;
  }
  return {
    id: message.id,
    role: message.role === 'user' ? 'user' : 'assistant',
    text: message.text,
    tone: message.tone === 'error' ? 'error' : 'normal',
  };
}

export function normalizeStudioAgentRuns(runs: Partial<StudioAgentRun>[] = []) {
  return runs
    .map(normalizeAgentRun)
    .filter((run): run is StudioAgentRun => Boolean(run))
    .sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt))
    .slice(0, STUDIO_AGENT_RUN_LIMIT);
}

export function readStudioAgentRuns(projectId?: string | null) {
  return normalizeStudioAgentRuns(readStorage<Partial<StudioAgentRun>[]>(studioAgentRunsStorageKey(projectId), []));
}

export function writeStudioAgentRuns(projectId: string | undefined | null, runs: StudioAgentRun[]) {
  writeStorage(studioAgentRunsStorageKey(projectId), normalizeStudioAgentRuns(runs));
}

export function clearStudioAgentRuns(projectId?: string | null) {
  removeStorage(studioAgentRunsStorageKey(projectId));
}

export function readStudioAgentDraft(projectId?: string | null): StudioAgentDraft | undefined {
  const draft = readStorage<Partial<StudioAgentDraft> | undefined>(studioAgentDraftStorageKey(projectId), undefined);
  if (!draft) {
    return undefined;
  }

  return {
    agentTask: typeof draft.agentTask === 'string' ? draft.agentTask : undefined,
    agentTaskType: isAgentTaskType(draft.agentTaskType) ? draft.agentTaskType : undefined,
    agentReferenceSource: isAgentReferenceSource(draft.agentReferenceSource) ? draft.agentReferenceSource : undefined,
    agentOutputMode: isAgentOutputMode(draft.agentOutputMode) ? draft.agentOutputMode : undefined,
    assistantMessages: Array.isArray(draft.assistantMessages)
      ? draft.assistantMessages
        .map(normalizeAgentMessage)
        .filter((message): message is StudioAgentMessage => Boolean(message))
        .slice(-8)
      : undefined,
  };
}

export function writeStudioAgentDraft(projectId: string | undefined | null, draft: StudioAgentDraft) {
  writeStorage(studioAgentDraftStorageKey(projectId), {
    ...draft,
    assistantMessages: draft.assistantMessages?.slice(-8),
  });
}
