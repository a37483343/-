import type { ConnectionStatus, DiscoveredModel, ImageGenerationSize, ProviderConfig } from './services/llm';

export interface Project {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  revision?: number;
  savedAt?: number;
}

export type WorkflowNodeType = 'api' | 'script' | 'split' | 'polish' | 'output';

export type CanvasNodeType =
  | 'prompt'
  | 'ecommerce-poster'
  | 'model-call'
  | 'result'
  | 'text-organize'
  | 'media-prompt'
  | 'api'
  | 'text'
  | 'image'
  | 'scene3d'
  | 'shotblock'
  | 'director'
  | 'video'
  | 'audio'
  | 'agent'
  | 'generator';

export type CanvasNodeStatus = 'idle' | 'running' | 'success' | 'error' | 'generating' | 'failed';

export type ImageProviderType = 'gemini' | 'openai';

export type VideoProviderProtocol =
  | 'ark-content-generation'
  | 'seedance-relay'
  | 'openai-compatible-video';

export type VideoGenerationResolution = '480p' | '720p' | '1080p';

export type VideoGenerationAspectRatio =
  | 'adaptive'
  | '16:9'
  | '9:16'
  | '1:1'
  | '4:3'
  | '3:4'
  | '21:9';

export type VideoReferenceMode = 'text' | 'first-last' | 'omni-reference';

export type LegacyVideoReferenceMode = 'auto' | 'reference-images';

export type VideoReferenceRole =
  | 'first_frame'
  | 'last_frame'
  | 'reference_image'
  | 'reference_video'
  | 'reference_audio';

export type CanvasGenerationMode = 'image' | 'video' | 'audio' | 'text' | 'agent';

export type CanvasAgentEngine = 'native' | 'codex-sidecar';

export type CanvasCodexAuthMode = 'default' | 'independent';

export type CanvasCodexReasoningEffort = 'low' | 'medium' | 'high' | 'xhigh';

export type CanvasCodexSpeed = 'balanced' | 'fast' | 'thorough';

export type CanvasCodexImageBackend = 'codex-native' | 'openai-image-api' | 'image-provider-api';

export type CanvasAgentKnowledgeScope = 'project' | 'connected';

export type CanvasReferenceInputHandle = `reference-${number}`;

export type CanvasFixedAspectRatio =
  | '1:1'
  | '2:3'
  | '3:2'
  | '3:4'
  | '4:3'
  | '4:5'
  | '5:4'
  | '9:16'
  | '16:9'
  | '21:9'
  | '2:1'
  | '1:2'
  | '3:1'
  | '1:3';

export type CanvasGenerationAspectRatio = 'auto' | CanvasFixedAspectRatio;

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
  aspectRatio: CanvasGenerationAspectRatio;
  imageSize: ImageGenerationSize;
  count: number;
  strength: number;
  codexImageBackend?: CanvasCodexImageBackend;
  openAIImageProviderId?: string;
  targetDimensions?: {
    width: number;
    height: number;
  };
  referenceAssetOrder?: string[];
  videoDurationSeconds?: number;
  videoAspectRatio?: VideoGenerationAspectRatio;
  videoResolution?: VideoGenerationResolution;
  videoWatermark?: boolean;
  videoGenerateAudio?: boolean;
  videoCameraFixed?: boolean;
  videoEnhancePrompt?: boolean;
  videoUpsample?: boolean;
  videoReferenceMode?: VideoReferenceMode;
}

export interface CanvasCodexImageWorkflowSettings {
  backend: CanvasCodexImageBackend;
  aspectRatio: CanvasGenerationConfig['aspectRatio'];
  imageSize: ImageGenerationSize;
  openAIImageProviderId?: string;
  imageProviderId?: string;
  imageModel?: string;
  targetDimensions?: CanvasGenerationConfig['targetDimensions'];
}

export interface CanvasAgentConfig {
  engine?: CanvasAgentEngine;
  codexAuthMode?: CanvasCodexAuthMode;
  codexBaseUrl?: string;
  codexApiKey?: string;
  codexQuotaLabel?: string;
  codexSessionId?: string;
  reasoningEffort?: CanvasCodexReasoningEffort;
  speed?: CanvasCodexSpeed;
  model?: string;
  knowledgeEnabled?: boolean;
  knowledgeScope?: CanvasAgentKnowledgeScope;
  knowledgeLimit?: number;
  knowledgeShowSources?: boolean;
}

export interface CanvasGenerationHistoryItem {
  id: string;
  assetId: string;
  mediaType?: 'image' | 'video' | 'audio';
  providerLabel: string;
  model: string;
  requestedModel?: string;
  routedModel?: string;
  prompt: string;
  aspectRatio: CanvasGenerationConfig['aspectRatio'];
  imageSize?: ImageGenerationSize;
  sourceWidth?: number;
  sourceHeight?: number;
  finalWidth?: number;
  finalHeight?: number;
  postProcessed?: boolean;
  createdAt: string;
  startedAt?: string;
  endedAt?: string;
  durationMs?: number;
  status: 'success' | 'error';
  error?: string;
}

export interface CanvasImageEditLayerTransform {
  x: number;
  y: number;
  scale: number;
  rotation: number;
  flipX?: boolean;
  flipY?: boolean;
}

export type CanvasImageEditLayerBlendMode =
  | 'normal'
  | 'multiply'
  | 'screen'
  | 'overlay'
  | 'soft-light'
  | 'darken'
  | 'lighten';

export interface CanvasImageEditLayer {
  id: string;
  assetId: string;
  name: string;
  visible: boolean;
  opacity: number;
  blendMode?: CanvasImageEditLayerBlendMode;
  transform?: CanvasImageEditLayerTransform;
  locked?: boolean;
  createdAt: string;
}

export interface CanvasImageEditMaskSnapshot {
  id: string;
  name: string;
  dataUrl: string;
  width: number;
  height: number;
  createdAt: string;
}

export interface CanvasImageEditRevision {
  id: string;
  beforeAssetId: string;
  afterAssetId: string;
  prompt: string;
  editMode: 'whole' | 'region' | 'brush';
  providerLabel?: string;
  model?: string;
  maskSnapshotId?: string;
  createdAt: string;
}

export type CanvasImageAnnotationType = 'arrow-text' | 'circle-text';

export interface CanvasImageAnnotation {
  id: string;
  type: CanvasImageAnnotationType;
  color: string;
  strokeWidth: number;
  start: CanvasPoint;
  end: CanvasPoint;
  label: string;
  labelPosition: CanvasPoint;
  createdAt: string;
  updatedAt: string;
}

export interface CanvasImageTransformRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type CanvasImageMoveScaleOperation = 'move' | 'copy';

export interface CanvasImageMoveScaleState {
  sourceRect?: CanvasImageTransformRect;
  targetRect?: CanvasImageTransformRect;
  operation: CanvasImageMoveScaleOperation;
  strength: number;
  updatedAt: string;
}

export interface CanvasImageEditState {
  layers: CanvasImageEditLayer[];
  activeLayerId?: string;
  resultAssetIds?: string[];
  annotations?: CanvasImageAnnotation[];
  moveScale?: CanvasImageMoveScaleState;
  draftMask?: CanvasImageEditMaskSnapshot;
  maskSnapshots?: CanvasImageEditMaskSnapshot[];
  activeMaskSnapshotId?: string;
  revisions?: CanvasImageEditRevision[];
  activeRevisionId?: string;
}

export type CanvasScene3DPrimitiveKind =
  | 'box'
  | 'cylinder'
  | 'cone'
  | 'sphere'
  | 'torus'
  | 'pyramid'
  | 'plane'
  | 'figure';

export type CanvasScene3DViewMode = 'camera' | 'free';

export type CanvasScene3DTransformMode = 'translate' | 'rotate' | 'scale';

export type CanvasScene3DVector3 = [number, number, number];

export interface CanvasScene3DTransform {
  position: CanvasScene3DVector3;
  rotation: CanvasScene3DVector3;
  scale: CanvasScene3DVector3;
}

export interface CanvasScene3DObject {
  id: string;
  name: string;
  kind: CanvasScene3DPrimitiveKind;
  color: string;
  visible?: boolean;
  locked?: boolean;
  transform: CanvasScene3DTransform;
}

export interface CanvasScene3DModel {
  fileName: string;
  dataUrl: string;
  transform: CanvasScene3DTransform;
}

export interface CanvasScene3DSceneSettings {
  backgroundColor: string;
  showGrid: boolean;
  showRuleOfThirds: boolean;
  showLabels: boolean;
  snapToGrid: boolean;
}

export interface CanvasScene3DState {
  version: 1;
  aspectRatio: CanvasFixedAspectRatio;
  focalLengthMm: number;
  viewMode: CanvasScene3DViewMode;
  transformMode: CanvasScene3DTransformMode;
  selectedObjectId?: string;
  camera: {
    position: CanvasScene3DVector3;
    target: CanvasScene3DVector3;
  };
  objects: CanvasScene3DObject[];
  model?: CanvasScene3DModel;
  scene: CanvasScene3DSceneSettings;
  updatedAt?: string;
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

export interface CanvasNodeWorkflowTemplateMeta {
  id: string;
  kind: 'video-reference';
  label: string;
  stepIndex: number;
  stepLabel: string;
}

export interface CanvasShotblockState {
  storageScopeId: string;
  projectName: string;
  sceneName: string;
  targetModel: string;
  aspectId: string;
  actorCount: number;
  propCount: number;
  cameraCount: number;
  shotCount: number;
  updatedAt: string;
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
  imageEditState?: CanvasImageEditState;
  scene3dState?: CanvasScene3DState;
  shotblockState?: CanvasShotblockState;
  workflowTemplate?: CanvasNodeWorkflowTemplateMeta;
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
  discoveredModels?: DiscoveredModel[];
  modelListUpdatedAt?: string;
  status?: ConnectionStatus;
  error?: string;
  lastCheckedAt?: string;
}

export interface VideoProviderConfig {
  id: string;
  label: string;
  protocol: VideoProviderProtocol;
  baseUrl: string;
  apiKey: string;
  model: string;
  modelList: string[];
  discoveredModels?: DiscoveredModel[];
  modelListUpdatedAt?: string;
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
  runId?: string;
  signal?: AbortSignal;
  nodes: CanvasNodeData[];
  edges: CanvasEdgeData[];
  textProviders: ProviderConfig[];
  imageProviders: ImageProviderConfig[];
  videoProviders: VideoProviderConfig[];
  isCancelled?: () => boolean;
  throwIfCancelled?: () => void;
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
