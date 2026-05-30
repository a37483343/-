import type { ConnectionStatus, ImageGenerationSize, ProviderConfig } from './services/llm';

export interface Project {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
}

export type WorkflowNodeType = 'api' | 'script' | 'split' | 'polish' | 'output';

export type CanvasNodeType =
  | 'prompt'
  | 'meta-instruction'
  | 'ecommerce-poster'
  | 'prompt-optimizer'
  | 'model-call'
  | 'result'
  | 'text-organize'
  | 'media-prompt'
  | 'api'
  | 'text'
  | 'image'
  | 'video'
  | 'audio'
  | 'agent'
  | 'generator';

export type CanvasNodeStatus = 'idle' | 'running' | 'success' | 'error' | 'generating' | 'failed';

export type ImageProviderType = 'gemini' | 'openai';

export type CanvasGenerationMode = 'image' | 'video' | 'audio' | 'text' | 'agent';

export type CanvasAgentEngine = 'native' | 'codex-sidecar';

export type CanvasCodexReasoningEffort = 'low' | 'medium' | 'high' | 'xhigh';

export type CanvasCodexSpeed = 'balanced' | 'fast' | 'thorough';

export type CanvasReferenceInputHandle = `reference-${number}`;

export type CanvasEdgeHandle = 'left' | 'right' | 'input' | 'output' | CanvasReferenceInputHandle;

export type CanvasEdgeType = 'reference' | 'prompt' | 'result' | 'text-result';

export type CanvasPortType = 'text' | 'image' | 'video' | 'audio' | 'json';

export type CanvasPortDirection = 'input' | 'output';

export type NodeRunStatus = 'idle' | 'running' | 'success' | 'failed';

export type QueueMode = 'idle' | 'running' | 'paused' | 'stopped' | 'completed';

export type ShotStatus = 'pending' | 'splitting' | 'polishing' | 'done' | 'failed';

export type ShotImageStatus = 'idle' | 'generating' | 'success' | 'failed';

export interface CanvasPoint {
  x: number;
  y: number;
}

export interface CanvasViewport extends CanvasPoint {
  zoom: number;
}

export type CanvasPanMode = 'wheel' | 'space-left';

export interface CanvasPrefs {
  compactTopbar: boolean;
  reduceTransparency: boolean;
  showMinimap: boolean;
}

export interface CanvasSize {
  width: number;
  height: number;
}

export interface WorkflowNodeData {
  id: WorkflowNodeType;
  type: WorkflowNodeType;
  title: string;
  description: string;
  position: CanvasPoint;
  status: NodeRunStatus;
}

export interface WorkflowEdge {
  id: string;
  from: WorkflowNodeType;
  to: WorkflowNodeType;
}

export interface CanvasEdgeData {
  id: string;
  fromNodeId: string;
  fromHandle: CanvasEdgeHandle;
  fromPortId: string;
  toNodeId: string;
  toHandle: CanvasEdgeHandle;
  toPortId: string;
  type: CanvasEdgeType;
}

export interface CanvasPortDefinition {
  id: string;
  name: string;
  type: CanvasPortType;
  direction: CanvasPortDirection;
  required?: boolean;
  multiple?: boolean;
}

export interface CanvasGenerationConfig {
  mode: CanvasGenerationMode;
  providerId: string;
  model: string;
  aspectRatio: '1:1' | '2:3' | '3:2' | '3:4' | '4:3' | '4:5' | '5:4' | '9:16' | '16:9' | '21:9';
  imageSize: ImageGenerationSize;
  count: number;
  strength: number;
  referenceAssetOrder?: string[];
}

export interface CanvasAgentConfig {
  engine?: CanvasAgentEngine;
  codexSessionId?: string;
  reasoningEffort?: CanvasCodexReasoningEffort;
  speed?: CanvasCodexSpeed;
  model?: string;
}

export interface CanvasGenerationHistoryItem {
  id: string;
  assetId: string;
  providerLabel: string;
  model: string;
  prompt: string;
  aspectRatio: CanvasGenerationConfig['aspectRatio'];
  imageSize?: ImageGenerationSize;
  createdAt: string;
  status: 'success' | 'error';
  error?: string;
}

export type CanvasMetaInstructionStatus =
  | 'idle'
  | 'planning'
  | 'generating'
  | 'success'
  | 'error'
  | 'needs_clarification';

export type CanvasMetaInstructionBranchStatus =
  | 'idle'
  | 'queued'
  | 'running'
  | 'success'
  | 'error';

export interface CanvasMetaInstructionBranch {
  id: string;
  title: string;
  prompt: string;
  rationale?: string;
  status: CanvasMetaInstructionBranchStatus;
  assetIds: string[];
  error?: string;
  startedAt?: string;
  endedAt?: string;
}

export interface CanvasMetaInstructionState {
  status: CanvasMetaInstructionStatus;
  branchCount: number;
  concurrency: number;
  summary?: string;
  questions?: string[];
  productName?: string;
  productCategory?: string;
  productDescription?: string;
  visibleText?: string[];
  settings?: {
    imageProviderId?: string;
    imageProviderLabel?: string;
    model?: string;
    aspectRatio: CanvasGenerationConfig['aspectRatio'];
    imageSize: ImageGenerationSize;
  };
  branches: CanvasMetaInstructionBranch[];
  startedAt?: string;
  endedAt?: string;
}

export interface CanvasImagePreviewSourceState {
  sourceNodeId: string;
  sourceTitle: string;
  status: CanvasNodeStatus | CanvasMetaInstructionStatus;
  expectedCount: number;
  completedCount: number;
  failedCount: number;
  runningCount: number;
  queuedCount: number;
  isRunning: boolean;
  hasError: boolean;
  aspectRatio?: CanvasGenerationConfig['aspectRatio'];
  error?: string;
  failedMessages?: string[];
}

export type CanvasImagePreviewMode = 'thumbnail' | 'hidden' | 'collapsed';

export type PromptOptimizationType =
  | 'user-prompt'
  | 'system-prompt'
  | 'image-prompt'
  | 'agent-instruction'
  | 'code-task';

export interface PromptOptimizationHistoryItem {
  id: string;
  type: PromptOptimizationType;
  source: string;
  optimized: string;
  optimizer?: 'local' | 'llm';
  providerId?: string;
  providerLabel?: string;
  model?: string;
  createdAt: string;
}

export interface CanvasNodeData {
  id: string;
  type: CanvasNodeType;
  title: string;
  position: CanvasPoint;
  size: CanvasSize;
  assetId?: string;
  prompt?: string;
  textOutput?: string;
  promptOptimizationType?: PromptOptimizationType;
  promptOptimizationHistory?: PromptOptimizationHistoryItem[];
  metaInstructionState?: CanvasMetaInstructionState;
  displayAspectRatio?: CanvasGenerationConfig['aspectRatio'];
  imagePreviewMode?: CanvasImagePreviewMode;
  expandedImagePreviewMode?: Exclude<CanvasImagePreviewMode, 'collapsed'>;
  expandedImagePreviewSize?: CanvasSize;
  generationConfig?: CanvasGenerationConfig;
  agentConfig?: CanvasAgentConfig;
  referencedAssetIds?: string[];
  outputAssetIds?: string[];
  generationHistory?: CanvasGenerationHistoryItem[];
  status: CanvasNodeStatus;
  error?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ImageProviderConfig {
  id: string;
  label: string;
  type: ImageProviderType;
  baseUrl: string;
  apiKey: string;
  model: string;
  modelList: string[];
  status?: ConnectionStatus;
  error?: string;
  lastCheckedAt?: string;
}

export interface DirectorConfig {
  projectId: string;
  taskId: string;
  projectBrief: string;
  characterProfile: string;
  visualGoal: string;
  styleGuide: string;
  shotCount: number;
  language: string;
}

export interface ShotRecord {
  id: string;
  index: number;
  title: string;
  duration: string;
  scene: string;
  action: string;
  camera: string;
  rawPrompt: string;
  polishedPrompt?: string;
  status: ShotStatus;
  error?: string;
  imageStatus?: ShotImageStatus;
  imageDataUrl?: string;
  imageMimeType?: string;
  imageModel?: string;
  imageError?: string;
  imageGeneratedAt?: string;
  updatedAt: string;
}

export interface ModelCallConfig {
  concurrency: number;
  retries: number;
}

export type RunLogKnowledgeRetrievalMode =
  | 'vector'
  | 'keyword'
  | 'hybrid'
  | 'memory'
  | 'template'
  | 'recent'
  | 'feedback'
  | 'unknown';

export interface RunLogKnowledgeSource {
  id: string;
  title: string;
  type: string;
  retrievalMode: RunLogKnowledgeRetrievalMode;
  score: number;
  tokens?: number;
  matchedFields?: string[];
}

export interface RunLogContextUsage {
  totalTokens: number;
  inputBudgetTokens: number;
  truncated: boolean;
}

export interface RunLog {
  id: string;
  nodeId?: WorkflowNodeType;
  shotId?: string;
  providerName: string;
  model: string;
  status: 'started' | 'success' | 'failed';
  message: string;
  startedAt: string;
  endedAt?: string;
  durationMs?: number;
  error?: string;
  knowledgeSources?: RunLogKnowledgeSource[];
  contextUsage?: RunLogContextUsage;
}

export interface CanvasRunOutputs {
  text?: string[];
  textOutput?: string;
  imageAssetIds?: string[];
  generationHistory?: CanvasGenerationHistoryItem[];
  videoAssetIds?: string[];
  audioAssetIds?: string[];
  json?: unknown[];
}

export interface CanvasRunResult {
  ok: boolean;
  outputs?: CanvasRunOutputs;
  createdNodeIds?: string[];
  error?: string;
}

export interface CanvasRunContext {
  projectId?: string;
  nodes: CanvasNodeData[];
  edges: CanvasEdgeData[];
  textProviders: ProviderConfig[];
  imageProviders: ImageProviderConfig[];
  updateNode: (id: string, patch: Partial<CanvasNodeData>) => void;
  addNode: (type: CanvasNodeType, position: CanvasPoint, patch?: Partial<CanvasNodeData>) => CanvasNodeData;
  addNodes: (nodes: Array<{ type: CanvasNodeType; position: CanvasPoint; patch?: Partial<CanvasNodeData> }>) => CanvasNodeData[];
  addEdge: (edge: Omit<CanvasEdgeData, 'id'>) => CanvasEdgeData | undefined;
  addEdges: (edges: Array<Omit<CanvasEdgeData, 'id'>>) => CanvasEdgeData[];
  addLog: (log: RunLog) => void;
  pushToast: (toast: { tone: 'success' | 'error' | 'info'; title: string; detail?: string }) => void;
}

export interface CanvasNodeDefinition {
  type: CanvasNodeType;
  title: string;
  defaults?: Partial<CanvasNodeData>;
  ports: CanvasPortDefinition[];
  executable?: boolean;
  executor?: (node: CanvasNodeData, context: CanvasRunContext) => Promise<CanvasRunResult>;
}

export interface QueueProgress {
  total: number;
  completed: number;
  failed: number;
  running: number;
  percent: number;
}

export interface RunnerContext {
  provider: ProviderConfig;
  director: DirectorConfig;
  retries: number;
}
