import type { ConnectionStatus, DiscoveredModel, ImageGenerationSize, ProviderConfig } from './services/llm';

export interface Project {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  revision?: number;
  savedAt?: number;
}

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
  | 'video'
  | 'audio'
  | 'agent'
  | 'generator'
  | 'loop';

export type CanvasNodeStatus = 'idle' | 'running' | 'success' | 'error' | 'generating' | 'failed';

export type ImageProviderType = 'gemini' | 'openai';

export type ImageRequestProtocol =
  | 'auto'
  | 'openai-images'
  | 'openai-chat'
  | 'gemini-native';

export type ImageResolutionProfileId =
  | 'auto'
  | 'relay-size-table-v1'
  | 'relay-size-table-strict-v1';

/**
 * Optional per-provider/model image resolution capabilities.
 * These are intentionally capability hints, not a global pixel-size table.
 */
export interface ImageProviderResolutionCapability {
  protocol?: ImageRequestProtocol;
  requestMode?: 'auto' | 'omit' | 'pixel-size' | 'quality-label' | 'provider-default';
  sizeField?: 'size' | 'image_size' | 'resolution';
  supportedAspectRatios?: string[];
  supportedSizes?: Array<'1K' | '2K' | '4K'>;
  strictOutput?: boolean;
  ratioTolerance?: number;
}

export type VideoProviderProtocol =
  | 'ark-content-generation'
  | 'seedance-relay'
  | 'openai-compatible-video'
  | 'runninghub-ai-app'
  | 'minimax-h3-video'
  | 'google-genai-video'
  | 'google-interactions-video'
  | 'kling-official-video'
  | 'xai-grpc-video'
  | 'grok-relay-video';

export type VideoModelFamily =
  | 'veo3'
  | 'seedance2'
  | 'minimax-h3'
  | 'gemini-omni'
  | 'kling'
  | 'grok';

export type RunningHubSite = 'cn' | 'ai';

export interface RunningHubVideoNodeMapping {
  promptNode?: string;
  firstFrameNode?: string;
  lastFrameNode?: string;
  referenceImageNode?: string;
  referenceVideoNode?: string;
  referenceAudioNode?: string;
  durationNode?: string;
  aspectRatioNode?: string;
  resolutionNode?: string;
}

export interface RunningHubVideoAppConfig extends RunningHubVideoNodeMapping {
  textToVideo?: string;
  firstLastFrame?: string;
  omniReference?: string;
  textToVideoMapping?: RunningHubVideoNodeMapping;
  firstLastFrameMapping?: RunningHubVideoNodeMapping;
  omniReferenceMapping?: RunningHubVideoNodeMapping;
  instanceType?: 'default' | 'plus';
}

export interface VideoMediaUploadConfig {
  mode: 'none' | 's3-compatible';
  endpoint?: string;
  bucket?: string;
  region?: string;
  prefix?: string;
  forcePathStyle?: boolean;
  delivery?: 'presigned-url' | 'public-url';
  publicBaseUrl?: string;
  urlExpiresSeconds?: number;
  cacheTtlHours?: number;
  accessKey?: string;
  secretKey?: string;
  sessionToken?: string;
}

export type VideoGenerationOperation =
  | 'text-to-video'
  | 'image-to-video'
  | 'first-last-frame'
  | 'reference-to-video'
  | 'video-edit'
  | 'video-extend'
  | 'video-upscale'
  | 'motion-control'
  | 'lip-sync'
  | 'video-effect';

export type VideoGenerationResolution = '480p' | '720p' | '768p' | '1080p' | '2k' | '4k';

export type VideoGenerationAspectRatio =
  | 'adaptive'
  | '16:9'
  | '9:16'
  | '1:1'
  | '4:3'
  | '3:4'
  | '3:2'
  | '2:3'
  | '21:9';

export type VideoReferenceMode = 'text' | 'first-last' | 'omni-reference';

export type LegacyVideoReferenceMode = 'auto' | 'reference-images';

export type VideoReferenceRole =
  | 'first_frame'
  | 'last_frame'
  | 'reference_image'
  | 'source_video'
  | 'reference_video'
  | 'source_audio'
  | 'reference_audio';

export interface VideoGenerationConfigV2 {
  version: 2;
  family: VideoModelFamily;
  variant: string;
  operation: VideoGenerationOperation;
  durationSeconds: number;
  aspectRatio: VideoGenerationAspectRatio;
  resolution?: VideoGenerationResolution;
  generateAudio?: boolean;
  watermark?: boolean;
  seed?: number;
  negativePrompt?: string;
  enhancePrompt?: boolean;
  cameraFixed?: boolean;
  webSearch?: boolean;
  qualityMode?: 'standard' | 'pro' | 'fast' | '4k';
  modelOptions?: Record<string, boolean | number | string | string[] | undefined>;
}

export type CanvasGenerationMode = 'image' | 'video' | 'audio' | 'text' | 'agent';

export type CanvasAgentEngine = 'native' | 'codex-sidecar';

export type CanvasCodexAuthMode = 'default' | 'independent';

export type CanvasCodexReasoningEffort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';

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
  | '1:3'
  | '4:1'
  | '8:1'
  | '1:4'
  | '1:8';

export type CanvasGenerationAspectRatio = 'auto' | CanvasFixedAspectRatio;

export type CanvasEdgeHandle = 'left' | 'right' | 'bottom-right' | 'input' | 'output' | CanvasReferenceInputHandle;

export type CanvasEdgeType = 'reference' | 'prompt' | 'result' | 'text-result';

export type CanvasPortType = 'text' | 'image' | 'video' | 'audio' | 'json';

export type CanvasPortDirection = 'input' | 'output';

export interface CanvasPoint {
  x: number;
  y: number;
}

export interface CanvasViewport extends CanvasPoint {
  zoom: number;
}

export type CanvasPanMode = 'wheel' | 'space-left';

export type CanvasViewMode = 'Canvas' | 'Flow' | 'Prototype' | 'Preview';

export interface CanvasPrefs {
  compactTopbar: boolean;
  reduceTransparency: boolean;
  showMinimap: boolean;
  viewMode?: CanvasViewMode;
}

export interface CanvasSize {
  width: number;
  height: number;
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

export type CanvasImageSkillOutputMode = 'alternatives' | 'sequence';
export type CanvasImageSkillCountSource = 'user' | 'skill' | 'assistant' | 'manual' | 'default';

export interface CanvasImageSkillOutputSpec {
  mode: CanvasImageSkillOutputMode;
  unitLabel: string;
  count: number;
  countSource: CanvasImageSkillCountSource;
}

export interface CanvasImageSkillConfig {
  skillId: string;
  skillVersion: number;
  /** Prevents task context from leaking across Skill versions. */
  contextSignature?: string;
  platform: string;
  stylePreset: string;
  brief: string;
  referenceSlots?: {
    product?: string;
    style?: string;
    scene?: string;
  };
  quickRequirements?: string[];
  promptVariants?: CanvasImageSkillPromptVariant[];
  /** Exact Skill/input contract that produced promptVariants. */
  promptPlanSignature?: string;
  conversation?: CanvasImageSkillConversation;
  desiredPromptCount?: number;
  desiredPromptCountMode?: 'auto' | 'manual';
  outputSpec?: CanvasImageSkillOutputSpec;
  generationConcurrency?: number;
  /** Product-scoped workspaces used to keep references, prompts and results separate. */
  productBatches?: CanvasImageSkillProductBatch[];
  activeProductBatchId?: string;
}

export type CanvasImageSkillDraftSnapshot = Omit<
  CanvasImageSkillConfig,
  'productBatches' | 'activeProductBatchId'
>;

export interface CanvasImageSkillProductBatch {
  id: string;
  title: string;
  productAssetId?: string;
  referenceAssetIds: string[];
  createdAt: string;
  updatedAt: string;
  draft: CanvasImageSkillDraftSnapshot;
  generation?: Pick<CanvasGenerationConfig, 'mode' | 'providerId' | 'model' | 'aspectRatio' | 'imageSize' | 'count' | 'strength'>;
}

export interface CanvasImageSkillQuickReplyChoice {
  id: string;
  /** Optional Skill-defined human-facing key, such as A, 3, or AA. */
  key?: string;
  title: string;
  /** A compact explanation shown below the choice title. */
  summary?: string;
  /** Structured facts committed when the operator selects this choice. */
  facts?: Record<string, string>;
  /** Whether selecting this choice requires a free-form operator answer. */
  requiresText?: boolean;
  /** Label shown next to the conditional free-form answer field. */
  inputLabel?: string;
  /** Placeholder shown in the conditional free-form answer field. */
  inputPlaceholder?: string;
  /** Maximum length for the conditional free-form answer. */
  inputMaxLength?: number;
  /** Exact reply payload sent back to the Skill assistant. */
  reply: string;
}

export interface CanvasImageSkillQuickReplyGroup {
  id: string;
  questionId?: string;
  label: string;
  /** Skill-defined selection semantics for this question group. */
  mode: 'single' | 'multiple';
  choices: CanvasImageSkillQuickReplyChoice[];
  allowCustom?: boolean;
}

export interface CanvasImageSkillConversationMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  /** Images attached to this turn. The binary data remains in the local asset repository. */
  assetIds?: string[];
  /** Assistant quick replies shown as operational shortcuts, not model reasoning. */
  quickReplies?: string[];
  /** Structured choice groups. Kept optional for compatibility with saved conversations. */
  quickReplyGroups?: CanvasImageSkillQuickReplyGroup[];
  /** Stable task state used to restore the conversational Skill workflow. */
  status?: 'analyzing' | 'needs-input' | 'ready' | 'error';
  /** Concise image findings that are safe to show to operators. */
  findings?: string[];
  /** Facts the assistant still needs from the operator before it can continue. */
  missingFields?: string[];
  /** Short operator-facing identity for the uploaded material. */
  imageSummary?: {
    title: string;
    subtitle?: string;
  };
}

export type CanvasImageSkillConversationPhase =
  | 'idle'
  | 'recognizing'
  | 'confirming'
  | 'planning'
  | 'ready'
  | 'generating';

export interface CanvasImageSkillConversation {
  id: string;
  sessionId?: string;
  assistantId?: string;
  skillId?: string;
  skillVersion?: number;
  /** Monotonic operator workflow state. Recognition may only restart explicitly or after references change. */
  phase?: CanvasImageSkillConversationPhase;
  /** Stable signature of the reference assets used by the latest completed recognition. */
  recognitionAssetSignature?: string;
  recognitionCompletedAt?: string;
  recognitionAcceptedAt?: string;
  planningStartedAt?: string;
  /** The operator has already accepted proceeding with visible reference facts only. */
  visibleFactsContinuationUsed?: boolean;
  messages: CanvasImageSkillConversationMessage[];
  updatedAt: string;
}

export type CanvasImageSkillPromptStatus =
  | 'idle'
  | 'queued'
  | 'running'
  | 'success'
  | 'error'
  | 'cancelled';

export interface CanvasImageSkillExecutionSpec {
  subjectFacts?: string[];
  audience?: string;
  sellingPoint?: string;
  headline?: string;
  subtitle?: string;
  badge?: string;
  composition?: string;
  colorStrategy?: string;
  preservationRules?: string[];
  negativeConstraints?: string[];
}

export interface CanvasImageSkillPromptVariant {
  id: string;
  title: string;
  description?: string;
  prompt: string;
  selected: boolean;
  /** Reference images captured when this task was prepared. */
  referenceAssetIds?: string[];
  /** Hidden validation and product-identity metadata; never replaces prompt. */
  executionSpec?: CanvasImageSkillExecutionSpec;
  planningProviderLabel?: string;
  planningModel?: string;
  generationStatus?: CanvasImageSkillPromptStatus;
  generationBatchId?: string;
  generationAssetIds?: string[];
  generationError?: string;
}

export type CanvasPromptDiagnosticSeverity = 'high' | 'medium' | 'low';

export interface CanvasPromptDiagnosticIssue {
  id: string;
  severity: CanvasPromptDiagnosticSeverity;
  title: string;
  detail: string;
  suggestion: string;
}

export interface CanvasPromptDiagnosticState {
  status: 'idle' | 'running' | 'success' | 'error';
  inputPrompt: string;
  selectedChecks: string[];
  platform: string;
  nextTask: string;
  includeOptimizedPrompt: boolean;
  score?: number;
  issues?: CanvasPromptDiagnosticIssue[];
  optimizedPrompt?: string;
  rawResponse?: string;
  updatedAt: string;
  error?: string;
}

export interface CanvasGenerationConfig {
  mode: CanvasGenerationMode;
  providerId: string;
  model: string;
  aspectRatio: CanvasGenerationAspectRatio;
  imageSize: ImageGenerationSize;
  count: number;
  strength: number;
  imageInputMode?: 'text' | 'reference';
  codexImageBackend?: CanvasCodexImageBackend;
  openAIImageProviderId?: string;
  targetDimensions?: {
    width: number;
    height: number;
  };
  referenceAssetOrder?: string[];
  /** Optional asset-level role overrides for video generation inputs. */
  videoInputBindings?: Record<string, VideoReferenceRole>;
  imageSkill?: CanvasImageSkillConfig;
  videoDurationSeconds?: number;
  videoAspectRatio?: VideoGenerationAspectRatio;
  videoResolution?: VideoGenerationResolution;
  videoWatermark?: boolean;
  videoGenerateAudio?: boolean;
  videoCameraFixed?: boolean;
  videoEnhancePrompt?: boolean;
  videoUpsample?: boolean;
  videoReferenceMode?: VideoReferenceMode;
  video?: VideoGenerationConfigV2;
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
  /** Skill identity is copied into history so archived results can restore their original workspace. */
  imageSkillId?: string;
  imageSkillVersion?: number;
  imageSkillTitle?: string;
  referenceAssetIds?: string[];
  providerLabel: string;
  model: string;
  requestedModel?: string;
  routedModel?: string;
  requestRoute?: 'codex-native' | 'gemini-native' | 'openai-images-generations' | 'openai-images-edits' | 'openai-compatible-chat';
  plannedReferenceImageCount?: number;
  requestedReferenceImageCount?: number;
  sentReferenceImageCount?: number;
  routeFallbackUsed?: boolean;
  planningProviderLabel?: string;
  planningModel?: string;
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
  batchId?: string;
  promptVariantId?: string;
  promptVariantTitle?: string;
  productBatchId?: string;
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


export type CanvasMultiAngleMode = 'single' | 'orbit';
export type CanvasMultiAnglePresetId =
  | 'custom'
  | 'front'
  | 'front-left'
  | 'front-right'
  | 'left'
  | 'right'
  | 'back'
  | 'top'
  | 'low';
export type CanvasMultiAngleOrbitPreset = 'three' | 'four' | 'eight';
export type CanvasMultiAngleLensStyle = 'standard' | 'wide' | 'telephoto' | 'fisheye';
export type CanvasMultiAngleVariantCount = 1 | 2 | 4 | 8;

export interface CanvasMultiAngleState {
  mode: CanvasMultiAngleMode;
  presetId: CanvasMultiAnglePresetId;
  orbitPreset: CanvasMultiAngleOrbitPreset;
  yaw: number;
  pitch: number;
  distance: number;
  fieldOfView: number;
  roll: number;
  lensStyle: CanvasMultiAngleLensStyle;
  supplementalPrompt: string;
  preserveSubject: boolean;
  preserveMaterials: boolean;
  preserveText: boolean;
  providerId?: string;
  model?: string;
  aspectRatio: CanvasGenerationConfig['aspectRatio'];
  imageSize: ImageGenerationSize;
  variantCount: CanvasMultiAngleVariantCount;
}

export type CanvasLoopMode = 'serial' | 'parallel';

export interface CanvasLoopState {
  count: number;
  mode: CanvasLoopMode;
  enableImage: boolean;
  enablePrompt: boolean;
  loopStart: number;
  batchSize: number;
  variablePrompt: string;
  currentRound?: number;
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
  loopState?: CanvasLoopState;
  metaInstructionState?: CanvasMetaInstructionState;
  displayAspectRatio?: CanvasGenerationConfig['aspectRatio'];
  imagePreviewMode?: CanvasImagePreviewMode;
  expandedImagePreviewMode?: Exclude<CanvasImagePreviewMode, 'collapsed'>;
  expandedImagePreviewSize?: CanvasSize;
  generationConfig?: CanvasGenerationConfig;
  agentConfig?: CanvasAgentConfig;
  referencedAssetIds?: string[];
  outputAssetIds?: string[];
  lastFrameAssetIds?: string[];
  generationHistory?: CanvasGenerationHistoryItem[];
  promptDiagnostic?: CanvasPromptDiagnosticState;
  imageEditState?: CanvasImageEditState;
  multiAngleState?: CanvasMultiAngleState;
  workflowTemplate?: CanvasNodeWorkflowTemplateMeta;
  status: CanvasNodeStatus;
  error?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ImageProviderModelRoute {
  providerName?: string;
  upstreamModelId?: string;
  requestProtocol?: ImageRequestProtocol;
  ready?: boolean;
  source?: 'admin-personal' | 'platform-shared' | 'unavailable';
  routeSource?: 'binding' | 'capability';
}

export interface ImageProviderConfig {
  id: string;
  label: string;
  type: ImageProviderType;
  baseUrl: string;
  apiKey: string;
  model: string;
  modelList: string[];
  /** Runtime metadata for managed models; kept separate from the persisted model IDs. */
  modelRoutes?: Record<string, ImageProviderModelRoute>;
  /** Provider-specific resolution contract. Missing values preserve the legacy auto-routing behavior. */
  resolutionProfileId?: ImageResolutionProfileId;
  /** Optional capability overrides keyed by provider/model binding. */
  resolutionCapabilities?: {
    default?: ImageProviderResolutionCapability;
    models?: Record<string, ImageProviderResolutionCapability>;
  };
  discoveredModels?: DiscoveredModel[];
  modelListUpdatedAt?: string;
  status?: ConnectionStatus;
  error?: string;
  lastCheckedAt?: string;
  capabilities?: {
    referenceImages?: boolean;
    imageEditing?: boolean;
    chineseText?: boolean;
    exactAspectRatio?: boolean;
  };
}

export interface VideoProviderConfig {
  id: string;
  label: string;
  protocol: VideoProviderProtocol;
  family?: VideoModelFamily;
  /** Persisted for backwards compatibility but excluded from new-model pickers. */
  legacy?: boolean;
  authMode?: 'api-key' | 'vertex-ai' | 'kling-jwt' | 'xai-grpc';
  projectId?: string;
  location?: string;
  secretKey?: string;
  mediaUpload?: VideoMediaUploadConfig;
  baseUrl: string;
  apiKey: string;
  model: string;
  modelList: string[];
  discoveredModels?: DiscoveredModel[];
  modelListUpdatedAt?: string;
  status?: ConnectionStatus;
  error?: string;
  lastCheckedAt?: string;
  runningHubSite?: RunningHubSite;
  runningHubApps?: RunningHubVideoAppConfig;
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
  nodeId?: string;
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
  lastFrameAssetIds?: string[];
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
