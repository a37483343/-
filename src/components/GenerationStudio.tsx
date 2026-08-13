import {
  Bot,
  BrainCircuit,
  ChevronDown,
  Check,
  CircleCheck,
  CircleX,
  Clapperboard,
  Copy,
  Clock3,
  Eye,
  EyeOff,
  ExternalLink,
  FolderOpen,
  ImageIcon,
  Download,
  KeyRound,
  Loader2,
  ListTodo,
  Maximize2,
  MessageSquare,
  Monitor,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Send,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  Video,
  Volume2,
  Wifi,
  Workflow,
  X,
} from 'lucide-react';
import {
  type CSSProperties,
  type ChangeEvent,
  type ClipboardEvent,
  type DragEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  type WheelEvent as ReactWheelEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useShallow } from 'zustand/react/shallow';
import { createImageNodeFromAsset } from '../canvas/canvasCommands';
import { composeImagePromptWithKnowledge, type ComposeImagePromptResult, type ImagePromptComposerStage } from '../knowledge/composition/imagePromptComposerService';
import { productContextSummary, type ProductContext } from '../knowledge/context/productContextService';
import { searchKnowledge } from '../knowledge/retrieval/knowledgeRetrieval';
import { imageGenerationDimensionsLabel, resolveImageGenerationDimensions } from '../services/imageDimensions';
import { generateImagesByCount, testImageProvider } from '../services/imageGeneration';
import {
  cancelVideoJob,
  generateVideo,
  testVideoProvider,
  videoProviderConfigurationIssue,
  type CanvasVideoMediaInput,
} from '../services/videoGeneration';
import { callLLM, type CallLLMInput, type CallLLMResult, type GenerateImageInput, type ImageGenerationSize, type LLMImageAttachment, type ProviderConfig } from '../services/llm';
import { OPENAI_IMAGE_MODELS, canonicalOpenAIImageModel } from '../services/llm/openaiImageModels';
import { useProviderWorkspace } from '../providers';
import { providerTypeLabel } from '../store/apiStore';
import { useToastStore } from '../store/toastStore';
import { useWorkflowStore } from '../store/workflowStore';
import { selectWorkflowGenerationStudioState } from '../store/workflow/workflowSelectors';
import { createDefaultVideoGenerationConfig } from '../store/workflow/workflowDefaults';
import { isSelectableVideoProvider } from '../store/workflow/workflowVideoProviders';
import type {
  CanvasGenerationConfig,
  ImageProviderConfig,
  VideoGenerationAspectRatio,
  VideoGenerationConfigV2,
  VideoGenerationOperation,
  VideoGenerationResolution,
  VideoProviderConfig,
  VideoReferenceMode,
  VideoReferenceRole,
} from '../types';
import {
  createAssetId,
  createImageThumbnailFromBlob,
  ensureImageAssetPreview,
  fileToDataUrl,
  getImageAsset,
  saveImageAsset,
  withImageDimensions,
  type ImageAssetRecord,
} from '../utils/assetRepository';
import { hasImageTransfer, imageFilesFromDataTransfer } from '../utils/imageTransfer';
import { readStorage, writeStorage } from '../utils/storage';
import {
  readStudioAgentDraft,
  readStudioAgentRuns,
  STUDIO_AGENT_RUN_LIMIT,
  writeStudioAgentDraft,
  writeStudioAgentRuns,
  type AgentOutputMode,
  type AgentReferenceSource,
  type AgentTaskType,
  type StudioAgentRun,
} from '../utils/studioAgentStorage';
import { AgentResultStage } from './studio/AgentResultStage';
import { CanvasWorkspaceRail } from './canvas/CanvasWorkspaceRail';
import { imageModelDisplayLabel } from './canvas/nodes/shared/providerModelOptions';
import { CanvasVideoModelControls } from './canvas/nodes/views/video/CanvasVideoModelControls';
import { ToastViewport } from './ToastViewport';
import { withVideoFileExtension } from '../utils/imageAssetNaming';
import {
  createDefaultVideoGenerationConfigV2,
  legacyReferenceModeFromVideoOperation,
  normalizeVideoGenerationConfigV2,
  videoOperationFromLegacyReferenceMode,
} from '../video/domain/videoGenerationConfig';
import { validateVideoGenerationInputs } from '../video/domain/videoInputValidation';
import {
  getVideoModelFamilyDefinition,
  getVideoModelVariantDefinition,
  inferVideoModelFamily,
  videoCapabilitiesForOperation,
} from '../video/models/videoModelRegistry';

export type StudioMode = 'image' | 'video' | 'agent';

interface GenerationStudioProps {
  mode: StudioMode;
  projectName?: string;
  onOpenProjects: () => void;
  onModeChange: (mode: StudioMode) => void;
  onOpenCanvas: () => void;
  onOpenAssetLibrary: () => void;
  onOpenKnowledge: () => void;
  onOpenSettings: () => void;
}

interface AssistantMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  tone?: 'normal' | 'error';
  createdAt?: string;
}

interface ImageResult {
  id: string;
  prompt: string;
  ratio: string;
  resolution: string;
  providerLabel: string;
  model: string;
  createdAt?: string;
  startedAt?: string;
  durationMs?: number;
  assetId?: string;
  previewDataUrl?: string;
  width?: number;
  height?: number;
  dataUrl?: string;
  mimeType?: string;
  error?: string;
}

interface PendingImageResult extends ImageResult {
  pending: true;
  pendingIndex: number;
  pendingTotal: number;
  startedAt: string;
}

interface VideoResult {
  id: string;
  taskId?: string;
  prompt: string;
  duration: string;
  aspect: VideoGenerationAspectRatio;
  resolution: VideoGenerationResolution;
  referenceMode?: VideoReferenceMode;
  operation?: VideoGenerationOperation;
  providerLabel: string;
  model: string;
  createdAt?: string;
  startedAt?: string;
  durationMs?: number;
  assetId?: string;
  dataUrl?: string;
  posterDataUrl?: string;
  mimeType?: string;
  error?: string;
}

interface PersistedVideoResult {
  id: string;
  taskId?: string;
  prompt: string;
  duration: string;
  aspect: VideoGenerationAspectRatio;
  resolution: VideoGenerationResolution;
  referenceMode?: VideoReferenceMode;
  operation?: VideoGenerationOperation;
  providerLabel: string;
  model: string;
  createdAt?: string;
  startedAt?: string;
  durationMs?: number;
  assetId?: string;
  mimeType?: string;
  error?: string;
}

type VideoGenerationTaskStatus = 'running' | 'completed' | 'failed' | 'cancelling' | 'cancelled';

interface VideoGenerationTask {
  id: string;
  sidecarJobId?: string;
  status: VideoGenerationTaskStatus;
  prompt: string;
  duration: string;
  aspect: VideoGenerationAspectRatio;
  resolution: VideoGenerationResolution;
  referenceMode?: VideoReferenceMode;
  operation?: VideoGenerationOperation;
  providerLabel: string;
  model: string;
  createdAt: string;
  finishedAt?: string;
  durationMs?: number;
  resultIds?: string[];
  error?: string;
}

interface VideoReferenceFile {
  id: string;
  file: File;
  role: Extract<VideoReferenceRole, 'reference_image' | 'reference_video' | 'reference_audio'>;
}

type StudioVideoReferencePersistedRole = 'first_frame' | 'last_frame' | VideoReferenceFile['role'];

interface PersistedVideoReferenceAsset {
  id: string;
  role: StudioVideoReferencePersistedRole;
  assetId: string;
  name: string;
  mimeType: string;
  size: number;
  lastModified: number;
}

interface ImageGenerationRunOptions {
  prompt?: string;
  ratio?: StudioAspectRatio;
  resolution?: ImageGenerationSize;
  count?: number;
  replaceResultId?: string;
}

interface PersistedImageResult {
  id: string;
  prompt: string;
  ratio: string;
  resolution: string;
  providerLabel: string;
  model: string;
  createdAt?: string;
  startedAt?: string;
  durationMs?: number;
  assetId?: string;
  width?: number;
  height?: number;
  mimeType?: string;
  error?: string;
}

interface PersistedReferenceImage {
  key: string;
  assetId: string;
  name: string;
  mimeType: string;
  size: number;
  lastModified: number;
}

interface PersistedStudioImageDraft {
  imagePrompt?: string;
}

interface PersistedStudioVideoDraft {
  videoPrompt?: string;
  videoStylePresetId?: string;
  videoModel?: string;
  videoConfigV2?: Partial<VideoGenerationConfigV2>;
  videoDuration?: string;
  videoResolution?: VideoGenerationResolution;
  videoAspect?: VideoGenerationAspectRatio;
  videoGenerateAudio?: boolean;
  videoEnhancePrompt?: boolean;
  videoCameraFixed?: boolean;
}

interface ReferenceImagePreview {
  key: string;
  name: string;
  url: string;
}

type ProductContextTextListField =
  | 'userFacts'
  | 'visualAttributes'
  | 'inferredUseCases'
  | 'retrievalHints'
  | 'uncertainty';

interface VideoDraft {
  id: string;
  prompt: string;
  duration: string;
  aspect: VideoGenerationAspectRatio;
  referenceMode?: VideoReferenceMode;
  operation?: VideoGenerationOperation;
  resolution: VideoGenerationResolution;
}

interface StudioImageDetailSize {
  width: number;
  height: number;
}

interface StudioImageDetailPoint {
  x: number;
  y: number;
}

interface AssistantQuickAction {
  id: string;
  label: string;
  icon: typeof ImageIcon;
  selected?: boolean;
  run: () => void | Promise<void>;
}

const studioModes: Array<{
  key: StudioMode;
  label: string;
  icon: typeof ImageIcon;
  placeholder: string;
}> = [
  { key: 'image', label: '图片', icon: ImageIcon, placeholder: '生成的图片会出现在这里' },
  { key: 'video', label: '视频', icon: Video, placeholder: '视频预览与配置会出现在这里' },
  { key: 'agent', label: 'Agent', icon: Bot, placeholder: 'Agent 任务结果会出现在这里' },
];

type StudioAspectRatio = NonNullable<GenerateImageInput['aspectRatio']> | 'auto';

const ratioOptions: StudioAspectRatio[] = ['1:1', '2:3', '3:4', '9:16', '16:9', '3:2', '4:3', 'auto'];
const imageSizeOptions: ImageGenerationSize[] = ['1K', '2K', '4K'];
const videoOperationLabels: Record<VideoGenerationOperation, string> = {
  'video-upscale': '2K 重生成',
  'text-to-video': '文生视频',
  'image-to-video': '图生视频',
  'first-last-frame': '首尾帧',
  'reference-to-video': '多参考生成',
  'video-edit': '视频编辑',
  'video-extend': '视频续写',
  'motion-control': '动作控制',
  'lip-sync': '视频对口型',
  'video-effect': '视频特效',
};

type VideoStudioBottomTab = 'versions' | 'queue';
type VideoStudioResultFilter = 'all' | 'ready' | 'error';

const videoStylePresets = [
  { id: 'none', label: '无风格', prompt: '' },
  { id: 'tech', label: '科技素材', prompt: '未来科技质感，冷调电影光，金属材质清晰，镜头节奏克制' },
  { id: 'minimal', label: '极简产品', prompt: '极简产品广告，干净背景，柔和棚拍光，构图高级' },
  { id: 'cinematic', label: '电影质感', prompt: '电影级光影与景深，自然运动模糊，镜头语言沉稳' },
  { id: 'cyber', label: '赛博朋克', prompt: '赛博朋克霓虹环境，雨夜反射，高对比氛围光' },
  { id: 'sport', label: '时尚运动', prompt: '时尚运动广告，动态跟拍，充满能量的节奏和光影' },
] as const;

type VideoStylePresetId = (typeof videoStylePresets)[number]['id'];

const DEFAULT_STUDIO_VIDEO_PROMPT = '产品缓慢旋转，柔和棚拍光，背景保持干净';
const DEFAULT_STUDIO_VIDEO_STYLE_PRESET_ID: VideoStylePresetId = 'none';

function normalizeVideoStylePresetId(value: unknown): VideoStylePresetId {
  return videoStylePresets.some((preset) => preset.id === value)
    ? value as VideoStylePresetId
    : DEFAULT_STUDIO_VIDEO_STYLE_PRESET_ID;
}

function composeStudioVideoPrompt(source: string, stylePresetId: string): string {
  const prompt = source.trim();
  const preset = videoStylePresets.find((item) => item.id === stylePresetId);
  return [prompt, preset?.prompt].filter(Boolean).join('，');
}

function isPlayableVideoResult(result: VideoResult): boolean {
  return Boolean(!result.error && result.dataUrl && result.mimeType?.startsWith('video/'));
}

function matchesVideoResultFilter(result: VideoResult, filter: VideoStudioResultFilter): boolean {
  if (filter === 'error') return Boolean(result.error);
  if (filter === 'ready') return isPlayableVideoResult(result);
  return true;
}

function shouldUseVideoStudioPro(mode: StudioMode): boolean {
  return mode === 'video';
}

const agentTaskTypeOptions: Array<{ value: AgentTaskType; label: string; description: string }> = [
  { value: 'ecommerce-image', label: '电商图方案', description: '卖点、画面、Prompt、检查标准' },
  { value: 'aigc-video', label: 'AIGC 视频分镜', description: '导演意图、镜头、连续性、节奏' },
];

const agentReferenceOptions: Array<{ value: AgentReferenceSource; label: string }> = [
  { value: 'task', label: '当前任务' },
  { value: 'canvas', label: '当前画布' },
  { value: 'knowledge', label: '知识库' },
  { value: 'none', label: '不使用上下文' },
];

const agentOutputOptions: Array<{ value: AgentOutputMode; label: string }> = [
  { value: 'plan', label: '执行方案' },
  { value: 'prompts', label: 'Prompt 组' },
  { value: 'storyboard', label: '分镜表' },
  { value: 'checklist', label: '检查清单' },
];

interface StudioUndoSnapshot {
  imagePrompt: string;
  imageRatio: StudioAspectRatio;
  imageCount: string;
  imageResolution: ImageGenerationSize;
  referenceImages: File[];
  referenceImageRecords: PersistedReferenceImage[];
  mentionedReferenceKeys: string[];
  imageResults: ImageResult[];
  videoModel: string;
  videoConfigV2: VideoGenerationConfigV2;
  videoPrompt: string;
  videoDuration: string;
  videoResolution: VideoGenerationResolution;
  videoAspect: VideoGenerationAspectRatio;
  videoReferenceMode: VideoReferenceMode;
  videoFirstFrame: File | null;
  videoLastFrame: File | null;
  videoReferenceFiles: VideoReferenceFile[];
  videoReferenceRecords: PersistedVideoReferenceAsset[];
  videoGenerateAudio: boolean;
  videoEnhancePrompt: boolean;
  videoCameraFixed: boolean;
  videoStylePresetId: VideoStylePresetId;
  videoDraft?: VideoDraft;
  videoResults: VideoResult[];
  agentTask: string;
  agentTaskType: AgentTaskType;
  agentReferenceSource: AgentReferenceSource;
  agentOutputMode: AgentOutputMode;
  agentRuns: StudioAgentRun[];
  selectedAgentRunId?: string;
  assistantInput: string;
  assistantMessages: AssistantMessage[];
  activeQuickActionId: string;
}

const textImageModelPattern = /(gpt-image|dall|imagen|image-preview|nano-banana|stable-diffusion|flux)/i;
const STUDIO_IMAGE_DRAFT_STORAGE_PREFIX = 'dark-ai-studio-image-draft-v1';
const STUDIO_IMAGE_RESULTS_STORAGE_PREFIX = 'dark-ai-studio-image-results-v1';
const STUDIO_VIDEO_DRAFT_STORAGE_PREFIX = 'dark-ai-studio-video-draft-v1';
const STUDIO_VIDEO_RESULTS_STORAGE_PREFIX = 'dark-ai-studio-video-results-v1';
const STUDIO_VIDEO_TASKS_STORAGE_PREFIX = 'dark-ai-studio-video-tasks-v1';
const STUDIO_VIDEO_REFERENCES_STORAGE_PREFIX = 'dark-ai-studio-video-references-v1';
const STUDIO_REFERENCE_IMAGES_STORAGE_PREFIX = 'dark-ai-studio-reference-images-v1';
const STUDIO_UNDO_LIMIT = 40;
const STUDIO_ASSISTANT_LLM_IMAGE_MAX_EDGE = 768;
const STUDIO_ASSISTANT_LLM_IMAGE_MAX_COUNT = 3;
const STUDIO_TEXT_TEST_TIMEOUT_MS = 60000;
const STUDIO_AGENT_TEXT_TIMEOUT_MS = 180000;
const STUDIO_AGENT_WITH_IMAGES_TIMEOUT_MS = 240000;
const STUDIO_AGENT_MAX_TIMEOUT_MS = 300000;
const STUDIO_AGENT_MAX_RETRIES = 1;
const STUDIO_AGENT_HISTORY_LIMIT = 4;
const STUDIO_AGENT_HISTORY_MESSAGE_MAX_LENGTH = 900;
const STUDIO_AGENT_REFERENCE_CONTEXT_MAX_LENGTH = 1800;
const STUDIO_KNOWLEDGE_PROMPT_TIMEOUT_MS = 150000;
const IMAGE_LOADING_MESSAGES = [
  '正在等待模型返回...',
  '正在处理高清输出...',
  '正在保存到本地素材库...',
];
const STUDIO_IMAGE_ASSET_SAVE_TIMEOUT_MS = 60000;
const STUDIO_VIDEO_TASK_LIMIT = 30;
const STUDIO_VIDEO_POSTER_TIMEOUT_MS = 10000;

function videoModelLabel(value: string) {
  const family = inferVideoModelFamily(value);
  return (family ? getVideoModelVariantDefinition(family, value)?.label : undefined) ?? value;
}

function isImageFile(file: File) {
  return file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|avif|heic|heif)$/i.test(file.name);
}

function isVideoFile(file: File) {
  return file.type.startsWith('video/') || /\.(mp4|mov|webm|m4v|avi|mkv)$/i.test(file.name);
}

function isAudioFile(file: File) {
  return file.type.startsWith('audio/') || /\.(mp3|wav|m4a|aac|flac|ogg)$/i.test(file.name);
}

function fileKey(file: File) {
  return `${file.name}-${file.size}-${file.lastModified}`;
}

function truncateText(value: string, maxLength: number) {
  const chars = Array.from(value);
  return chars.length > maxLength ? `${chars.slice(0, maxLength).join('')}...` : value;
}

function fileStem(name: string) {
  const dotIndex = name.lastIndexOf('.');
  return dotIndex > 0 ? name.slice(0, dotIndex) : name;
}

function mentionTokenLabel(name: string) {
  return truncateText(fileStem(name), 6);
}

function compactFileLabel(name: string) {
  return truncateText(name, 18);
}

function createId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

const DEFAULT_AGENT_TASK = '你是一个专业的绘图助手，请基于当前任务给出可执行方案。';

function defaultAssistantMessages(): AssistantMessage[] {
  return [
    { id: 'assistant-ready', role: 'assistant', text: '当前工作台已就绪，可以发送需求或调整左侧参数。', createdAt: new Date().toISOString() },
  ];
}

function isTodayAssistantMessage(message: AssistantMessage) {
  if (!message.createdAt) {
    return false;
  }
  const createdAt = new Date(message.createdAt);
  if (Number.isNaN(createdAt.getTime())) {
    return false;
  }
  const now = new Date();
  return createdAt.getFullYear() === now.getFullYear() &&
    createdAt.getMonth() === now.getMonth() &&
    createdAt.getDate() === now.getDate();
}

function assistantHistoryForToday(messages: AssistantMessage[]) {
  return messages
    .filter((message) => message.id !== 'assistant-ready' && message.tone !== 'error' && isTodayAssistantMessage(message))
    .slice(-STUDIO_AGENT_HISTORY_LIMIT)
    .map((message) => ({ role: message.role, content: truncateText(message.text, STUDIO_AGENT_HISTORY_MESSAGE_MAX_LENGTH) }));
}

function shouldAttachStudioReferenceImages(text: string, force?: boolean) {
  if (force) {
    return true;
  }
  if (!text.trim()) {
    return true;
  }
  return /参考图|这张图|这些图|看图|图片|原图|识别|分析图|图中|画面|主体|构图|风格|包装|产品|商品|海报|主图|商业视觉|商业视角/i.test(text);
}

function studioAgentTimeoutMs(imageCount: number, historyCount: number) {
  const baseTimeout = imageCount ? STUDIO_AGENT_WITH_IMAGES_TIMEOUT_MS : STUDIO_AGENT_TEXT_TIMEOUT_MS;
  const imageExtraMs = Math.max(0, imageCount - 1) * 30000;
  const historyExtraMs = Math.max(0, historyCount - 2) * 10000;
  return Math.min(STUDIO_AGENT_MAX_TIMEOUT_MS, baseTimeout + imageExtraMs + historyExtraMs);
}

function studioImageResultsStorageKey(projectId?: string | null) {
  return `${STUDIO_IMAGE_RESULTS_STORAGE_PREFIX}:${projectId ?? 'default'}`;
}

function studioVideoResultsStorageKey(projectId?: string | null) {
  return `${STUDIO_VIDEO_RESULTS_STORAGE_PREFIX}:${projectId ?? 'default'}`;
}

function studioVideoDraftStorageKey(projectId?: string | null) {
  return `${STUDIO_VIDEO_DRAFT_STORAGE_PREFIX}:${projectId ?? 'default'}`;
}

function studioVideoTasksStorageKey(projectId?: string | null) {
  return `${STUDIO_VIDEO_TASKS_STORAGE_PREFIX}:${projectId ?? 'default'}`;
}

function studioVideoReferencesStorageKey(projectId?: string | null) {
  return `${STUDIO_VIDEO_REFERENCES_STORAGE_PREFIX}:${projectId ?? 'default'}`;
}

function studioReferenceImagesStorageKey(projectId?: string | null) {
  return `${STUDIO_REFERENCE_IMAGES_STORAGE_PREFIX}:${projectId ?? 'default'}`;
}

function studioImageDraftStorageKey(projectId?: string | null) {
  return `${STUDIO_IMAGE_DRAFT_STORAGE_PREFIX}:${projectId ?? 'default'}`;
}

function readStudioImageDraft(projectId?: string | null): PersistedStudioImageDraft {
  const draft = readStorage<Partial<PersistedStudioImageDraft>>(studioImageDraftStorageKey(projectId), {});
  return {
    imagePrompt: typeof draft.imagePrompt === 'string' ? draft.imagePrompt : '',
  };
}

function writeStudioImageDraft(projectId: string | null | undefined, draft: PersistedStudioImageDraft) {
  writeStorage(studioImageDraftStorageKey(projectId), {
    imagePrompt: draft.imagePrompt ?? '',
  });
}

function readStudioVideoDraft(projectId?: string | null): PersistedStudioVideoDraft {
  const draft = readStorage<Partial<PersistedStudioVideoDraft>>(studioVideoDraftStorageKey(projectId), {});
  return {
    videoPrompt: typeof draft.videoPrompt === 'string' ? draft.videoPrompt : undefined,
    videoStylePresetId: normalizeVideoStylePresetId(draft.videoStylePresetId),
    videoModel: typeof draft.videoModel === 'string' ? draft.videoModel : undefined,
    videoConfigV2: draft.videoConfigV2 && typeof draft.videoConfigV2 === 'object'
      ? draft.videoConfigV2
      : undefined,
    videoDuration: typeof draft.videoDuration === 'string' ? draft.videoDuration : undefined,
    videoResolution: draft.videoResolution,
    videoAspect: draft.videoAspect,
    videoGenerateAudio: typeof draft.videoGenerateAudio === 'boolean' ? draft.videoGenerateAudio : undefined,
    videoEnhancePrompt: typeof draft.videoEnhancePrompt === 'boolean' ? draft.videoEnhancePrompt : undefined,
    videoCameraFixed: typeof draft.videoCameraFixed === 'boolean' ? draft.videoCameraFixed : undefined,
  };
}

function writeStudioVideoDraft(projectId: string | null | undefined, draft: PersistedStudioVideoDraft) {
  writeStorage(studioVideoDraftStorageKey(projectId), {
    ...draft,
    videoPrompt: draft.videoPrompt ?? '',
    videoStylePresetId: normalizeVideoStylePresetId(draft.videoStylePresetId),
    videoConfigV2: draft.videoConfigV2
      ? { ...draft.videoConfigV2, modelOptions: { ...draft.videoConfigV2.modelOptions } }
      : undefined,
  });
}

function readStudioVideoTasks(projectId?: string | null): VideoGenerationTask[] {
  const tasks = readStorage<VideoGenerationTask[]>(studioVideoTasksStorageKey(projectId), []);
  return tasks
    .filter((task) => Boolean(task?.id && task.prompt && task.model))
    .map((task) => ({
      ...task,
      status: task.status === 'running' || task.status === 'cancelling'
        ? 'cancelled'
        : task.status,
      aspect: normalizeStudioVideoAspect(task.aspect),
    }))
    .slice(0, STUDIO_VIDEO_TASK_LIMIT);
}

function writeStudioVideoTasks(projectId: string | null | undefined, tasks: VideoGenerationTask[]) {
  writeStorage(studioVideoTasksStorageKey(projectId), tasks.slice(0, STUDIO_VIDEO_TASK_LIMIT));
}

function serializeImageResult(result: ImageResult): PersistedImageResult {
  return {
    id: result.id,
    prompt: result.prompt,
    ratio: result.ratio,
    resolution: result.resolution,
    providerLabel: result.providerLabel,
    model: result.model,
    createdAt: result.createdAt,
    startedAt: result.startedAt,
    durationMs: result.durationMs,
    assetId: result.assetId,
    width: result.width,
    height: result.height,
    mimeType: result.mimeType,
    error: result.error,
  };
}

function hydrateImageResult(result: PersistedImageResult): ImageResult {
  return {
    ...result,
  };
}

function serializeVideoResult(result: VideoResult): PersistedVideoResult {
  return {
    id: result.id,
    taskId: result.taskId,
    prompt: result.prompt,
    duration: result.duration,
    aspect: result.aspect,
    resolution: result.resolution,
    referenceMode: result.referenceMode,
    operation: result.operation,
    providerLabel: result.providerLabel,
    model: result.model,
    createdAt: result.createdAt,
    startedAt: result.startedAt,
    durationMs: result.durationMs,
    assetId: result.assetId,
    mimeType: result.mimeType,
    error: result.error,
  };
}

function hydrateVideoResult(result: PersistedVideoResult): VideoResult {
  const operation = result.operation ?? videoOperationFromLegacyReferenceMode(result.referenceMode ?? 'text');
  return {
    ...result,
    aspect: normalizeStudioVideoAspect(result.aspect),
    referenceMode: result.referenceMode ?? legacyReferenceModeFromVideoOperation(operation),
    operation,
  };
}

function serializeReferenceImage(file: File, assetId: string): PersistedReferenceImage {
  return {
    key: fileKey(file),
    assetId,
    name: file.name,
    mimeType: file.type || 'image/png',
    size: file.size,
    lastModified: file.lastModified,
  };
}

function serializeVideoReferenceAsset(
  file: File,
  role: StudioVideoReferencePersistedRole,
  assetId: string,
): PersistedVideoReferenceAsset {
  return {
    id: role === 'first_frame' || role === 'last_frame' ? role : `${role}-${fileKey(file)}`,
    role,
    assetId,
    name: file.name,
    mimeType: file.type || (role === 'reference_video' ? 'video/mp4' : role === 'reference_audio' ? 'audio/mpeg' : 'image/png'),
    size: file.size,
    lastModified: file.lastModified,
  };
}

async function dataUrlToFile(dataUrl: string, name: string, mimeType: string, lastModified: number) {
  const response = await fetch(dataUrl);
  const blob = await response.blob();
  return new File([blob], name, {
    type: mimeType || blob.type || 'image/png',
    lastModified,
  });
}

function hasResultImage(result: ImageResult) {
  return Boolean(result.assetId || result.dataUrl || result.previewDataUrl);
}

function isPendingImageResult(result: ImageResult): result is PendingImageResult {
  return 'pending' in result && result.pending === true;
}

function resultPreviewSource(result: ImageResult) {
  return result.previewDataUrl ?? result.dataUrl;
}

function imageRatioValue(value: string) {
  const [width, height] = value.split(':').map((part) => Number(part));
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return undefined;
  }
  return width / height;
}

function ratioOptionIconStyle(value: StudioAspectRatio): CSSProperties {
  const ratio = imageRatioValue(value);
  if (!ratio) {
    return {
      '--ratio-icon-width': '22px',
      '--ratio-icon-height': '18px',
    } as CSSProperties;
  }

  const maxWidth = 28;
  const maxHeight = 24;
  let width = maxWidth;
  let height = Math.round(maxWidth / ratio);

  if (height > maxHeight) {
    height = maxHeight;
    width = Math.round(maxHeight * ratio);
  }

  return {
    '--ratio-icon-width': `${Math.max(8, width)}px`,
    '--ratio-icon-height': `${Math.max(8, height)}px`,
  } as CSSProperties;
}

function imageResultAspectRatio(result: ImageResult) {
  if (result.width && result.height && result.width > 0 && result.height > 0) {
    return result.width / result.height;
  }
  return imageRatioValue(result.ratio) ?? 1;
}

function imageResultMediaStyle(result: ImageResult): CSSProperties {
  return {
    '--studio-result-aspect': String(imageResultAspectRatio(result)),
  } as CSSProperties;
}

function imageResultDimensionsLabel(result: Pick<ImageResult, 'ratio' | 'resolution' | 'width' | 'height'>) {
  if (result.width && result.height && result.width > 0 && result.height > 0) {
    return `${Math.round(result.width)} x ${Math.round(result.height)}`;
  }
  const ratio = ratioOptions.includes(result.ratio as StudioAspectRatio)
    ? result.ratio as StudioAspectRatio
    : 'auto';
  return imageGenerationDimensionsLabel(imageAspectRatio(ratio), imageSize(result.resolution));
}

function imageResultSpecLabel(result: Pick<ImageResult, 'ratio' | 'resolution' | 'width' | 'height'>) {
  const dimensions = imageResultDimensionsLabel(result);
  return dimensions === 'auto'
    ? `${result.ratio} · ${result.resolution}`
    : `${result.ratio} · ${result.resolution} · ${dimensions}`;
}

function imageLoadingMessage(result: ImageResult, tick: number) {
  if (tick % IMAGE_LOADING_MESSAGES.length === 1) {
    return `正在处理 ${result.resolution} 输出...`;
  }
  return IMAGE_LOADING_MESSAGES[tick % IMAGE_LOADING_MESSAGES.length];
}

const STUDIO_IMAGE_DETAIL_MIN_ZOOM = 0.04;
const STUDIO_IMAGE_DETAIL_MAX_ZOOM = 6;
const STUDIO_IMAGE_DETAIL_WHEEL_INTENSITY = 0.0018;
const STUDIO_IMAGE_DETAIL_MAX_WHEEL_DELTA = 120;

function clampNumber(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function clampStudioImageDetailZoom(zoom: number) {
  if (!Number.isFinite(zoom)) {
    return 1;
  }
  return Number(clampNumber(zoom, STUDIO_IMAGE_DETAIL_MIN_ZOOM, STUDIO_IMAGE_DETAIL_MAX_ZOOM).toFixed(4));
}

function studioImageDetailNaturalSize(result: Pick<ImageResult, 'width' | 'height'>): StudioImageDetailSize | null {
  const width = Number(result.width);
  const height = Number(result.height);
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return null;
  }
  return { width, height };
}

function studioImageDetailFitZoom(
  imageSize: StudioImageDetailSize | null,
  frameSize: StudioImageDetailSize,
) {
  if (!imageSize || frameSize.width <= 0 || frameSize.height <= 0) {
    return 1;
  }

  return clampStudioImageDetailZoom(Math.min(
    1,
    frameSize.width / imageSize.width,
    frameSize.height / imageSize.height,
  ));
}

function constrainStudioImageDetailPan(
  pan: StudioImageDetailPoint,
  imageSize: StudioImageDetailSize | null,
  frameSize: StudioImageDetailSize,
  zoom: number,
) {
  if (!imageSize || frameSize.width <= 0 || frameSize.height <= 0) {
    return { x: 0, y: 0 };
  }

  const displayWidth = imageSize.width * zoom;
  const displayHeight = imageSize.height * zoom;
  const overflowX = Math.max(0, (displayWidth - frameSize.width) / 2);
  const overflowY = Math.max(0, (displayHeight - frameSize.height) / 2);

  return {
    x: overflowX ? clampNumber(pan.x, -overflowX, overflowX) : 0,
    y: overflowY ? clampNumber(pan.y, -overflowY, overflowY) : 0,
  };
}

function scaleStudioImagePanAroundCenter(
  pan: StudioImageDetailPoint,
  currentZoom: number,
  nextZoom: number,
) {
  const ratio = currentZoom > 0 ? nextZoom / currentZoom : 1;
  return {
    x: pan.x * ratio,
    y: pan.y * ratio,
  };
}

function scaleStudioImagePanAroundAnchor(
  anchor: StudioImageDetailPoint,
  pan: StudioImageDetailPoint,
  imageSize: StudioImageDetailSize,
  frameSize: StudioImageDetailSize,
  currentZoom: number,
  nextZoom: number,
) {
  const currentDisplayWidth = imageSize.width * currentZoom;
  const currentDisplayHeight = imageSize.height * currentZoom;
  const currentLeft = frameSize.width / 2 + pan.x - currentDisplayWidth / 2;
  const currentTop = frameSize.height / 2 + pan.y - currentDisplayHeight / 2;
  const imageLocalX = (anchor.x - currentLeft) / currentZoom;
  const imageLocalY = (anchor.y - currentTop) / currentZoom;
  const nextDisplayWidth = imageSize.width * nextZoom;
  const nextDisplayHeight = imageSize.height * nextZoom;

  return {
    x: anchor.x - imageLocalX * nextZoom - frameSize.width / 2 + nextDisplayWidth / 2,
    y: anchor.y - imageLocalY * nextZoom - frameSize.height / 2 + nextDisplayHeight / 2,
  };
}

function normalizeStudioImageDetailWheelDelta(event: ReactWheelEvent<HTMLElement>) {
  const modeScale = event.deltaMode === 1
    ? 16
    : event.deltaMode === 2
      ? window.innerHeight
      : 1;
  return clampNumber(event.deltaY * modeScale, -STUDIO_IMAGE_DETAIL_MAX_WHEEL_DELTA, STUDIO_IMAGE_DETAIL_MAX_WHEEL_DELTA);
}

function isEditableUndoTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  return Boolean(target.closest('input, textarea, [contenteditable="true"], [contenteditable=""]')) ||
    target.isContentEditable;
}

function imageFileExtension(mimeType?: string) {
  if (!mimeType) {
    return 'png';
  }
  if (mimeType.includes('jpeg') || mimeType.includes('jpg')) {
    return 'jpg';
  }
  if (mimeType.includes('webp')) {
    return 'webp';
  }
  if (mimeType.includes('png')) {
    return 'png';
  }
  return 'png';
}

function imageAssetName(createdAt: string, index: number, mimeType?: string) {
  const stamp = createdAt.replace(/[:.]/g, '-');
  return `studio-image-${stamp}-${index + 1}.${imageFileExtension(mimeType)}`;
}

function videoAssetName(createdAt: string, index: number, mimeType?: string) {
  const stamp = createdAt.replace(/[:.]/g, '-');
  return withVideoFileExtension(undefined, mimeType, `studio-video-${stamp}-${index + 1}`);
}

function videoProviderLabel(provider?: VideoProviderConfig) {
  if (!provider) {
    return '未配置视频 Provider';
  }
  return provider.label || '视频模型';
}

function videoModelSelectOptions(provider?: VideoProviderConfig) {
  const models = provider?.modelList?.length
    ? provider.modelList
    : [];
  return Array.from(new Set([...models, provider?.model].filter((item): item is string => Boolean(item?.trim()))));
}

function videoDurationLabel(seconds: number) {
  const normalized = Number.isFinite(seconds) ? Math.max(1, Math.min(15, Math.round(seconds))) : 5;
  return `${normalized}s`;
}

function parseVideoDurationSeconds(value: string) {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? Math.max(1, Math.min(15, parsed)) : 5;
}

function normalizeStudioVideoAspect(value: unknown): VideoGenerationAspectRatio {
  const normalized = String(value || '').trim() as VideoGenerationAspectRatio;
  return [
    'adaptive',
    '16:9',
    '9:16',
    '1:1',
    '4:3',
    '3:4',
    '3:2',
    '2:3',
    '21:9',
  ].includes(normalized) ? normalized : '16:9';
}

function resolveStudioVideoDraftConfig(
  provider: VideoProviderConfig | undefined,
  draft?: PersistedStudioVideoDraft,
): VideoGenerationConfigV2 {
  const family = provider?.family ?? inferVideoModelFamily(provider?.model) ?? 'seedance2';
  const defaults = createDefaultVideoGenerationConfigV2(family, provider?.model);
  const providerModels = videoModelSelectOptions(provider);
  const storedVariant = draft?.videoModel ?? draft?.videoConfigV2?.variant;
  const variant = storedVariant && providerModels.includes(storedVariant)
    ? storedVariant
    : providerModels.includes(provider?.model ?? '')
      ? provider!.model
      : providerModels[0] ?? defaults.variant;
  const durationSeconds = draft?.videoDuration
    ? parseVideoDurationSeconds(draft.videoDuration)
    : draft?.videoConfigV2?.durationSeconds ?? defaults.durationSeconds;
  const aspectRatio = normalizeStudioVideoAspect(
    draft?.videoAspect ?? draft?.videoConfigV2?.aspectRatio ?? defaults.aspectRatio,
  );
  const resolution = draft?.videoResolution ?? draft?.videoConfigV2?.resolution ?? defaults.resolution;

  return normalizeVideoGenerationConfigV2({
    ...defaults,
    ...draft?.videoConfigV2,
    family,
    variant,
    durationSeconds,
    aspectRatio,
    resolution,
    generateAudio: draft?.videoGenerateAudio ?? draft?.videoConfigV2?.generateAudio ?? defaults.generateAudio,
    enhancePrompt: draft?.videoEnhancePrompt ?? draft?.videoConfigV2?.enhancePrompt ?? defaults.enhancePrompt,
    cameraFixed: draft?.videoCameraFixed ?? draft?.videoConfigV2?.cameraFixed ?? defaults.cameraFixed,
    modelOptions: {
      ...defaults.modelOptions,
      ...draft?.videoConfigV2?.modelOptions,
      available_variants: providerModels,
    },
  }, {
    ...createDefaultVideoGenerationConfig(provider?.id ?? 'volcengine-seedance'),
    providerId: provider?.id ?? 'volcengine-seedance',
    model: variant,
    videoDurationSeconds: durationSeconds,
    videoAspectRatio: aspectRatio,
    videoResolution: resolution,
  }) ?? defaults;
}

function studioVideoNodeSize(aspect: VideoGenerationAspectRatio) {
  if (aspect === 'adaptive') {
    return { width: 560, height: 315 };
  }
  const [width = 16, height = 9] = aspect.split(':').map((part) => Number(part) || 1);
  const ratio = width / height;
  if (ratio >= 1) {
    return { width: 560, height: Math.max(220, Math.round(560 / ratio)) };
  }
  return { width: Math.max(260, Math.round(520 * ratio)), height: 520 };
}

function studioVideoAspectPresentation(aspect: VideoGenerationAspectRatio) {
  const normalized = aspect === 'adaptive' ? '16:9' : aspect;
  const [width = 16, height = 9] = normalized.split(':').map((part) => Number(part) || 1);
  return {
    cssAspectRatio: `${width} / ${height}`,
    orientation: width === height ? 'square' : width < height ? 'portrait' : 'landscape',
  } as const;
}

async function createStudioVideoPoster(dataUrl: string): Promise<{
  dataUrl: string;
  width: number;
  height: number;
  mimeType: string;
} | undefined> {
  if (!dataUrl || typeof document === 'undefined') return undefined;
  return new Promise((resolve) => {
    const video = document.createElement('video');
    let settled = false;
    const timeoutId = window.setTimeout(() => finish(undefined), STUDIO_VIDEO_POSTER_TIMEOUT_MS);

    function finish(value: { dataUrl: string; width: number; height: number; mimeType: string } | undefined) {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      video.onloadeddata = null;
      video.onseeked = null;
      video.onerror = null;
      video.removeAttribute('src');
      video.load();
      resolve(value);
    }

    function capture() {
      try {
        const sourceWidth = video.videoWidth;
        const sourceHeight = video.videoHeight;
        if (!sourceWidth || !sourceHeight) {
          finish(undefined);
          return;
        }
        const scale = Math.min(1, 360 / Math.max(sourceWidth, sourceHeight));
        const width = Math.max(1, Math.round(sourceWidth * scale));
        const height = Math.max(1, Math.round(sourceHeight * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext('2d');
        if (!context) {
          finish(undefined);
          return;
        }
        context.drawImage(video, 0, 0, width, height);
        finish({ dataUrl: canvas.toDataURL('image/jpeg', 0.76), width, height, mimeType: 'image/jpeg' });
      } catch {
        finish(undefined);
      }
    }

    video.muted = true;
    video.preload = 'auto';
    video.playsInline = true;
    video.onseeked = capture;
    video.onloadeddata = () => {
      if (Number.isFinite(video.duration) && video.duration > 0.2) {
        video.currentTime = Math.min(0.15, video.duration / 3);
      } else {
        capture();
      }
    };
    video.onerror = () => finish(undefined);
    video.src = dataUrl;
    video.load();
  });
}

function createVideoReferenceFile(file: File, role: VideoReferenceFile['role']): VideoReferenceFile {
  return {
    id: `${role}-${fileKey(file)}`,
    file,
    role,
  };
}

function videoReferenceRoleLabel(role: VideoReferenceFile['role']) {
  if (role === 'reference_video') {
    return '参考视频';
  }
  if (role === 'reference_audio') {
    return '参考音频';
  }
  return '参考图片';
}

function videoReferenceFilesByRole(files: VideoReferenceFile[], role: VideoReferenceFile['role']) {
  return files.filter((item) => item.role === role);
}

function videoReferenceFilesForOperation(files: VideoReferenceFile[], operation: VideoGenerationOperation) {
  if (operation === 'reference-to-video') return files;
  if (operation === 'video-edit' || operation === 'video-extend') {
    return files.filter((item) => item.role === 'reference_video');
  }
  if (operation === 'motion-control') {
    return files.filter((item) => item.role === 'reference_image' || item.role === 'reference_video');
  }
  if (operation === 'lip-sync') {
    return files.filter((item) => item.role === 'reference_video' || item.role === 'reference_audio');
  }
  if (operation === 'video-effect') {
    return files.filter((item) => item.role === 'reference_image' || item.role === 'reference_video');
  }
  return [];
}

function videoReferenceFilesWithinLimits(
  files: VideoReferenceFile[],
  operation: VideoGenerationOperation,
  limits: { images?: number; videos?: number; audios?: number; total?: number },
) {
  const relevant = videoReferenceFilesForOperation(files, operation);
  const selected = [
    ...videoReferenceFilesByRole(relevant, 'reference_image').slice(0, limits.images ?? 0),
    ...videoReferenceFilesByRole(relevant, 'reference_video').slice(0, limits.videos ?? 0),
    ...videoReferenceFilesByRole(relevant, 'reference_audio').slice(0, limits.audios ?? 0),
  ];
  const total = limits.total ?? (
    (limits.images ?? 0) +
    (limits.videos ?? 0) +
    (limits.audios ?? 0)
  );
  return selected.slice(0, total);
}

function videoApiKeyPlaceholder(provider: VideoProviderConfig) {
  if (provider.protocol === 'google-interactions-video') return '输入 Google Gemini API Key';
  if (provider.protocol === 'minimax-h3-video') return '输入 MiniMax API Key';
  if (provider.protocol === 'kling-official-video') {
    return provider.authMode === 'kling-jwt' ? '输入可灵 Access Key' : '输入可灵 API Key';
  }
  if (provider.protocol === 'xai-grpc-video') return '输入 xAI API Key';
  if (provider.protocol === 'google-genai-video') return '输入 Google GenAI API Key';
  if (provider.family === 'seedance2') return '输入火山方舟或中转 API Key';
  if (provider.family === 'grok') return '输入 Grok 中转 API Key';
  return '输入视频服务 API Key';
}

function imageProviderLabel(provider?: ImageProviderConfig) {
  if (!provider) {
    return '未配置图片供应商';
  }
  if (provider.type === 'openai') {
    return provider.label && provider.label !== 'OpenAI Image'
      ? `GPT / OpenAI · ${provider.label}`
      : 'GPT / OpenAI';
  }
  return provider.label;
}

function officialUrlForImageProvider(provider?: ImageProviderConfig) {
  if (!provider) {
    return '';
  }
  if (provider.type === 'gemini') {
    return 'https://aistudio.google.com/app/apikey';
  }
  return 'https://platform.openai.com/api-keys';
}

function imageModelLabel(model: string) {
  return imageModelDisplayLabel(model);
}

function imageModelSelectLabel(model: string) {
  return `${imageModelDisplayLabel(model)} / ${model}`;
}

const GEMINI_IMAGE_MODELS = [
  'gemini-2.5-flash-image',
  'nano-banana',
  'nanobanana2',
  'gemini-3.1-flash-image',
  'gemini-3.1-flash-image-preview',
  'nano-banana-pro',
  'gemini-3-pro-image',
  'gemini-3-pro-image-preview',
];

function canonicalImageModel(model?: string) {
  return canonicalOpenAIImageModel(model);
}

function recommendedImageModels(provider: ImageProviderConfig) {
  if (provider.type === 'gemini') {
    return GEMINI_IMAGE_MODELS;
  }
  if (provider.type === 'openai') {
    return [...OPENAI_IMAGE_MODELS];
  }
  return [];
}

function uniqueImageModelOptions(models: Array<string | undefined>) {
  const seen = new Set<string>();
  return models
    .map((model) => canonicalImageModel(model))
    .filter(Boolean)
    .filter((model) => {
      const key = model.toLowerCase();
      if (seen.has(key)) {
        return false;
      }
      seen.add(key);
      return true;
    });
}

function imageModelOptionsForProvider(provider: ImageProviderConfig) {
  if (provider.type === 'gemini') {
    return uniqueImageModelOptions([
      provider.model,
      ...(provider.modelList ?? []),
      ...GEMINI_IMAGE_MODELS,
    ]);
  }
  if (provider.type === 'openai') {
    return [...OPENAI_IMAGE_MODELS];
  }
  return uniqueImageModelOptions([
    provider.model,
    ...recommendedImageModels(provider),
    ...(provider.modelList ?? []),
  ]);
}

function textProviderLabel(provider?: ProviderConfig) {
  if (!provider) {
    return '未配置文本供应商';
  }
  const typeLabel = provider.providerType === 'openai-compatible' ? 'GPT / OpenAI' : providerTypeLabel(provider.providerType);
  return `${typeLabel} · ${provider.profileName}`;
}

function agentTaskTypeLabel(value: AgentTaskType) {
  return agentTaskTypeOptions.find((option) => option.value === value)?.label ?? value;
}

function agentReferenceLabel(value: AgentReferenceSource) {
  return agentReferenceOptions.find((option) => option.value === value)?.label ?? value;
}

function agentOutputLabel(value: AgentOutputMode) {
  return agentOutputOptions.find((option) => option.value === value)?.label ?? value;
}

interface StudioInlineSelectOption<T extends string> {
  value: T;
  label: string;
}

interface StudioInlineSelectProps<T extends string> {
  ariaLabel: string;
  value: T;
  options: ReadonlyArray<StudioInlineSelectOption<T>>;
  onChange: (value: T) => void;
}

function StudioInlineSelect<T extends string>({ ariaLabel, value, options, onChange }: StudioInlineSelectProps<T>) {
  const [isOpen, setIsOpen] = useState(false);
  const [menuSide, setMenuSide] = useState<'bottom' | 'top'>('bottom');
  const shellRef = useRef<HTMLDivElement>(null);
  const selectedOption = options.find((option) => option.value === value);

  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }

    function updateMenuSide() {
      const shell = shellRef.current;
      const trigger = shell?.querySelector<HTMLButtonElement>('.studio-inline-select-trigger');
      if (!trigger) {
        return;
      }
      const rect = trigger.getBoundingClientRect();
      const menuHeight = 188;
      const spaceAbove = rect.top;
      const spaceBelow = window.innerHeight - rect.bottom;
      setMenuSide(spaceBelow < menuHeight && spaceAbove > spaceBelow ? 'top' : 'bottom');
    }

    function handlePointerDown(event: PointerEvent) {
      if (!(event.target instanceof Node) || !shellRef.current?.contains(event.target)) {
        setIsOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    }

    updateMenuSide();
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', updateMenuSide);
    window.addEventListener('scroll', updateMenuSide, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', updateMenuSide);
      window.removeEventListener('scroll', updateMenuSide, true);
    };
  }, [isOpen]);

  return (
    <div ref={shellRef} className={`studio-inline-select${isOpen ? ' is-open' : ''}`}>
      <button
        type="button"
        className="studio-inline-select-trigger"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((current) => !current)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            setIsOpen(true);
          }
        }}
      >
        <span>{selectedOption?.label ?? value}</span>
        <ChevronDown size={15} aria-hidden="true" />
      </button>
      {isOpen ? (
        <div className="studio-inline-select-menu" data-side={menuSide} role="listbox" aria-label={ariaLabel}>
          {options.map((option) => {
            const isSelected = option.value === value;
            return (
              <button
                key={option.value}
                type="button"
                role="option"
                aria-selected={isSelected}
                className={`studio-inline-select-option${isSelected ? ' is-selected' : ''}`}
                onClick={() => {
                  setIsOpen(false);
                  if (!isSelected) {
                    onChange(option.value);
                  }
                }}
              >
                <span>{option.label}</span>
                {isSelected ? <Check size={13} aria-hidden="true" /> : null}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

function agentOutputInstruction(value: AgentOutputMode) {
  switch (value) {
    case 'prompts':
      return '输出一组可直接复制使用的 Prompt，并按用途分组。';
    case 'storyboard':
      return '输出分镜表，包含镜头、画面、动作、节奏和生成提示词。';
    case 'checklist':
      return '输出检查清单，按执行前、生成中、交付前分组。';
    case 'plan':
    default:
      return '输出可执行方案，包含目标、步骤、关键产物和下一步。';
  }
}

function agentDomainTag(value: AgentTaskType) {
  return value === 'ecommerce-image' ? 'domain:ecommerce-image' : 'domain:aigc-video';
}

function statusText(status?: string) {
  if (status === 'loading') {
    return '测试中';
  }
  if (status === 'success') {
    return '已连接';
  }
  if (status === 'error') {
    return '连接失败';
  }
  return '未测试';
}

function textModelWarning(model: string) {
  return textImageModelPattern.test(model)
    ? '当前选择的是图片生成模型，不适合用于 Agent 对话。请切换到 GPT、Gemini、DeepSeek、Qwen 等文本模型。'
    : undefined;
}

function isTextProviderUsable(provider?: ProviderConfig) {
  return Boolean(provider && !textProviderConnectionIssue(provider));
}

function textProviderConnectionLabel(provider?: ProviderConfig) {
  if (!provider) {
    return '未配置模型';
  }
  if (provider.status === 'loading') {
    return '请求中';
  }
  const configIssue = textProviderConfigIssue(provider);
  if (configIssue) {
    return '配置不完整';
  }
  if (provider.status === 'success') {
    return '已连接';
  }
  if (provider.status === 'error') {
    return '可重试';
  }
  return '已配置';
}

function textProviderStatusDetail(provider: ProviderConfig) {
  const warning = textModelWarning(provider.model);
  if (warning) {
    return warning;
  }
  if (provider.status === 'error' && provider.error) {
    return `上次请求失败：${provider.error}`;
  }
  if (provider.status === 'idle') {
    return '已填写配置，可直接发送或测试连接。';
  }
  return textProviderLabel(provider);
}

function textProviderDropdownLabel(provider: ProviderConfig) {
  const model = provider.model.trim() || '未选择模型';
  return `${textProviderLabel(provider)} · ${model} · ${textProviderConnectionLabel(provider)}`;
}

function textProviderConfigIssue(provider?: ProviderConfig) {
  if (!provider) {
    return '请先在 API 设置中配置文本模型。';
  }
  if (!provider.baseUrl.trim()) {
    return '配置不完整：缺少 Base URL，请先在 API 设置中补全。';
  }
  if (!provider.apiKey.trim()) {
    return '配置不完整：未配置 API Key，请先在 API 设置中填写。';
  }
  if (!provider.model.trim()) {
    return '配置不完整：未选择模型，请先填写模型名称。';
  }
  return textModelWarning(provider.model);
}

function textProviderConnectionIssue(provider?: ProviderConfig) {
  const configIssue = textProviderConfigIssue(provider);
  if (configIssue) {
    return configIssue;
  }
  if (provider?.status === 'loading') {
    return '模型正在请求中，请等待当前请求完成。';
  }
  return undefined;
}

function imageAspectRatio(value: StudioAspectRatio): GenerateImageInput['aspectRatio'] | undefined {
  return value === 'auto' ? undefined : value;
}

function imageSize(value: string): ImageGenerationSize {
  return imageSizeOptions.includes(value as ImageGenerationSize) ? (value as ImageGenerationSize) : '4K';
}

async function readReferenceImages(files: File[]): Promise<NonNullable<GenerateImageInput['referenceImages']>> {
  return Promise.all(
    files.slice(0, 10).map(async (file) => ({
      name: file.name,
      mimeType: file.type || 'image/png',
      dataUrl: await fileToDataUrl(file),
    })),
  );
}

async function readImageProviderTestReferenceImages(files: File[]): Promise<NonNullable<GenerateImageInput['referenceImages']>> {
  return Promise.all(
    files.slice(0, 1).map(async (file) => {
      const preview = await createImageThumbnailFromBlob(file, STUDIO_ASSISTANT_LLM_IMAGE_MAX_EDGE).catch(() => undefined);
      return {
        name: file.name,
        mimeType: preview?.mimeType || file.type || 'image/png',
        dataUrl: preview?.dataUrl || await fileToDataUrl(file),
      };
    }),
  );
}

async function readAssistantReferenceImages(files: File[]): Promise<LLMImageAttachment[]> {
  return Promise.all(
    files.slice(0, STUDIO_ASSISTANT_LLM_IMAGE_MAX_COUNT).map(async (file) => {
      const preview = await createImageThumbnailFromBlob(file, STUDIO_ASSISTANT_LLM_IMAGE_MAX_EDGE).catch(() => undefined);
      return {
        name: file.name,
        mimeType: preview?.mimeType || file.type || 'image/png',
        dataUrl: preview?.dataUrl || await fileToDataUrl(file),
      };
    }),
  );
}

async function saveReferenceImageAsset(file: File) {
  const dataUrl = await fileToDataUrl(file);
  const createdAt = new Date().toISOString();
  const asset = await ensureImageAssetPreview(await withImageDimensions({
    id: createAssetId('studio-reference'),
    name: file.name,
    mimeType: file.type || 'image/png',
    dataUrl,
    createdAt,
  }));
  await saveImageAsset(asset);
  return serializeReferenceImage(file, asset.id);
}

async function saveVideoReferenceAsset(file: File, role: StudioVideoReferencePersistedRole) {
  const dataUrl = await fileToDataUrl(file);
  const asset: ImageAssetRecord = {
    id: createAssetId('studio-video-reference'),
    name: file.name,
    mimeType: file.type || (role === 'reference_video' ? 'video/mp4' : role === 'reference_audio' ? 'audio/mpeg' : 'image/png'),
    dataUrl,
    createdAt: new Date().toISOString(),
  };
  await saveImageAsset(asset);
  return serializeVideoReferenceAsset(file, role, asset.id);
}

function errorMessage(error: unknown) {
  if (typeof DOMException !== 'undefined' && error instanceof DOMException) {
    return `${error.name}: ${error.message || '浏览器本地存储操作失败'}`;
  }
  if (error instanceof Error) {
    return error.message || error.name;
  }
  return '未知错误';
}

function isAbortError(error: unknown) {
  return typeof DOMException !== 'undefined' && error instanceof DOMException
    ? error.name === 'AbortError'
    : error instanceof Error && error.name === 'AbortError';
}

function normalizeAgentRequestError(error: string | undefined, withReferenceImages: boolean) {
  const message = error?.trim();
  if (!message) {
    return 'Agent 请求失败。';
  }
  if (/failed to fetch|networkerror|load failed/i.test(message)) {
    return withReferenceImages
      ? '带参考图 Agent 请求失败：文本连接正常不代表图片消息可用。浏览器没有拿到可读响应，常见原因是网关/CORS 中断、大图片请求体被拒绝，或当前模型不支持视觉输入。'
      : 'Agent 请求失败：浏览器没有拿到可读响应，请检查网关/CORS、代理或网络连接。';
  }
  if (/请求超时|timed out|timeout|abort/i.test(message)) {
    return withReferenceImages
      ? '带参考图 Agent 请求超时：已压缩参考图和对话上下文并自动重试，但模型或网关仍未及时返回。请减少参考图、换支持视觉输入且响应更快的模型，或稍后重试。'
      : 'Agent 请求超时：已压缩对话上下文并自动重试，但模型或网关仍未及时返回。请稍后重试、切换更快的文本模型，或减少上下文。';
  }
  return message;
}

function isRetryableStudioAgentError(error?: string) {
  return Boolean(error && /(cpu.+overload|overload|server.+busy|temporarily unavailable|try again|too many requests|rate limit|request timed out|请求超时|timed out|timeout|abort|request failed with (429|500|502|503|504))/i.test(error));
}

function waitForStudioAgentRetry(attempt: number) {
  const delayMs = 1200 + attempt * 1800;
  return new Promise<void>((resolve) => {
    window.setTimeout(resolve, delayMs);
  });
}

async function callStudioAgentWithRetry(input: CallLLMInput): Promise<CallLLMResult> {
  let lastResult: CallLLMResult | undefined;

  for (let attempt = 0; attempt <= STUDIO_AGENT_MAX_RETRIES; attempt += 1) {
    const result = await callLLM(input).catch((error): CallLLMResult => ({
      ok: false,
      error: errorMessage(error),
    }));
    lastResult = result;

    if (result.ok || !isRetryableStudioAgentError(result.error) || attempt === STUDIO_AGENT_MAX_RETRIES) {
      return result;
    }

    await waitForStudioAgentRetry(attempt);
  }

  return lastResult ?? { ok: false, error: 'Agent 请求失败。' };
}

function withStudioTimeout<T>(promise: Promise<T>, timeoutMs: number, message: string): Promise<T> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timeoutId = window.setTimeout(() => {
      if (settled) {
        return;
      }
      settled = true;
      reject(new Error(message));
    }, timeoutMs);

    promise.then(
      (value) => {
        if (settled) {
          return;
        }
        settled = true;
        window.clearTimeout(timeoutId);
        resolve(value);
      },
      (error) => {
        if (settled) {
          return;
        }
        settled = true;
        window.clearTimeout(timeoutId);
        reject(error);
      },
    );
  });
}

function formatResultTime(value?: string) {
  if (!value) {
    return '本次会话';
  }
  return new Date(value).toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatDurationMs(value?: number) {
  if (!Number.isFinite(value) || !value || value < 0) {
    return '未记录';
  }
  const totalSeconds = Math.max(1, Math.round(value / 1000));
  if (totalSeconds < 60) {
    return `${totalSeconds} 秒`;
  }
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return seconds ? `${minutes} 分 ${seconds} 秒` : `${minutes} 分钟`;
}

function formatElapsedSeconds(value: number) {
  return `${Math.max(1, Math.round(value / 1000))}s`;
}

function productContextTitle(context?: ProductContext) {
  if (!context) {
    return '未识别产品';
  }
  const product = context.canonicalProduct || context.candidates[0]?.label || '未识别产品';
  return context.productCategory ? `${product} / ${context.productCategory}` : product;
}

function productContextStatusText(context?: ProductContext) {
  if (!context) {
    return '尚未生成产品上下文。';
  }
  const confidence = `${Math.round(context.confidence * 100)}%`;
  const hints = context.retrievalHints.slice(0, 4).join('、');
  return [
    `已识别：${productContextTitle(context)}`,
    `置信度 ${confidence}`,
    hints ? `检索方向：${hints}` : '',
  ].filter(Boolean).join(' · ');
}

function productContextListText(items: string[] = []) {
  return items.join('\n');
}

function productContextTextList(value: string) {
  return Array.from(new Set(value
    .split(/[;\n,，、]/)
    .map((item) => item.trim())
    .filter(Boolean)));
}

function knowledgePromptStageLabel(stage: ImagePromptComposerStage) {
  if (stage === 'analyzing') {
    return '识别产品信息';
  }
  if (stage === 'retrieving') {
    return '检索知识库目录';
  }
  if (stage === 'screening') {
    return '筛选相关资料';
  }
  if (stage === 'composing') {
    return '汇总已选资料';
  }
  return '等待文本模型返回';
}

function imageResultWithAssetPreview(result: ImageResult, asset: ImageAssetRecord): ImageResult {
  return {
    ...result,
    assetId: asset.id,
    previewDataUrl: asset.previewDataUrl ?? asset.thumbnailDataUrl ?? result.previewDataUrl,
    width: asset.width ?? result.width,
    height: asset.height ?? result.height,
    mimeType: asset.mimeType ?? result.mimeType,
  };
}

async function ensureStoredStudioImageAsset(
  image: { dataUrl: string; mimeType?: string },
  createdAt: string,
  index: number,
) {
  return withStudioTimeout((async () => {
    const asset: ImageAssetRecord = {
      id: createAssetId('studio-image'),
      name: imageAssetName(createdAt, index, image.mimeType),
      mimeType: image.mimeType ?? 'image/png',
      dataUrl: image.dataUrl,
      createdAt,
    };
    const readyAsset = await ensureImageAssetPreview(await withImageDimensions(asset));
    await saveImageAsset(readyAsset);
    return readyAsset;
  })(), STUDIO_IMAGE_ASSET_SAVE_TIMEOUT_MS, `图片 ${index + 1} 保存到本地素材库超时，可能是 4K 图片过大、浏览器存储空间不足，或本地预览解码卡住。`);
}

async function loadStudioImageAsset(result: Pick<ImageResult, 'assetId'>) {
  if (!result.assetId) {
    return undefined;
  }

  const storedAsset = await getImageAsset(result.assetId);
  if (!storedAsset) {
    return undefined;
  }

  const readyAsset = await ensureImageAssetPreview(await withImageDimensions(storedAsset));
  if (
    readyAsset.width !== storedAsset.width ||
    readyAsset.height !== storedAsset.height ||
    readyAsset.previewGeneratedAt !== storedAsset.previewGeneratedAt ||
    readyAsset.thumbnailGeneratedAt !== storedAsset.thumbnailGeneratedAt
  ) {
    await saveImageAsset(readyAsset);
  }
  return readyAsset;
}

function StudioImageDetailModal({
  result,
  onClose,
  onDownload,
}: {
  result: ImageResult;
  onClose: () => void;
  onDownload: (result: ImageResult) => void | Promise<void>;
}) {
  const [imageSize, setImageSize] = useState<StudioImageDetailSize | null>(() => studioImageDetailNaturalSize(result));
  const [frameSize, setFrameSize] = useState<StudioImageDetailSize>({ width: 0, height: 0 });
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<StudioImageDetailPoint>({ x: 0, y: 0 });
  const [panning, setPanning] = useState(false);
  const frameRef = useRef<HTMLElement | null>(null);
  const userAdjustedRef = useRef(false);
  const transformRef = useRef<{ zoom: number; pan: StudioImageDetailPoint }>({
    zoom: 1,
    pan: { x: 0, y: 0 },
  });
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);

  const fitZoom = studioImageDetailFitZoom(imageSize, frameSize);
  const canPan = Boolean(imageSize && zoom > fitZoom + 0.01);
  const imageDisplaySize = imageSize
    ? {
        width: imageSize.width * zoom,
        height: imageSize.height * zoom,
      }
    : undefined;
  const imageLayerStyle = imageDisplaySize
    ? ({
        width: `${imageDisplaySize.width}px`,
        height: `${imageDisplaySize.height}px`,
        left: `${frameSize.width / 2 + pan.x - imageDisplaySize.width / 2}px`,
        top: `${frameSize.height / 2 + pan.y - imageDisplaySize.height / 2}px`,
      } as CSSProperties)
    : undefined;

  useEffect(() => {
    userAdjustedRef.current = false;
    transformRef.current = { zoom: 1, pan: { x: 0, y: 0 } };
    dragRef.current = null;
    setImageSize(studioImageDetailNaturalSize(result));
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setPanning(false);
  }, [result.id, result.width, result.height]);

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) {
      return undefined;
    }

    const updateFrameSize = () => {
      setFrameSize({
        width: frame.clientWidth,
        height: frame.clientHeight,
      });
    };

    updateFrameSize();
    window.addEventListener('resize', updateFrameSize);
    if (typeof ResizeObserver === 'undefined') {
      return () => window.removeEventListener('resize', updateFrameSize);
    }

    const observer = new ResizeObserver(updateFrameSize);
    observer.observe(frame);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', updateFrameSize);
    };
  }, []);

  useEffect(() => {
    if (!imageSize || !frameSize.width || !frameSize.height) {
      return;
    }

    if (!userAdjustedRef.current) {
      applyTransform(fitZoom, { center: true, userAdjusted: false });
      return;
    }

    const constrainedPan = constrainStudioImageDetailPan(transformRef.current.pan, imageSize, frameSize, transformRef.current.zoom);
    if (constrainedPan.x === transformRef.current.pan.x && constrainedPan.y === transformRef.current.pan.y) {
      return;
    }

    transformRef.current = { ...transformRef.current, pan: constrainedPan };
    setPan(constrainedPan);
  }, [fitZoom, frameSize, imageSize]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onClose();
        return;
      }
      if (isEditableUndoTarget(event.target)) {
        return;
      }
      if (event.key === '0' || event.key.toLowerCase() === 'f') {
        event.preventDefault();
        applyTransform(fitZoom, { center: true });
        return;
      }
      if (event.key === '1') {
        event.preventDefault();
        applyTransform(1, { center: true });
        return;
      }
      if (event.key === '+' || event.key === '=') {
        event.preventDefault();
        applyTransform(transformRef.current.zoom * 1.18);
        return;
      }
      if (event.key === '-' || event.key === '_') {
        event.preventDefault();
        applyTransform(transformRef.current.zoom / 1.18);
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [fitZoom, onClose]);

  function applyTransform(
    nextZoom: number,
    options?: {
      anchor?: StudioImageDetailPoint;
      center?: boolean;
      userAdjusted?: boolean;
    },
  ) {
    if (options?.userAdjusted !== false) {
      userAdjustedRef.current = true;
    }
    const clampedZoom = clampStudioImageDetailZoom(nextZoom);
    const currentTransform = transformRef.current;
    let nextPan = currentTransform.pan;

    if (options?.center || !imageSize || !frameSize.width || !frameSize.height) {
      nextPan = { x: 0, y: 0 };
    } else if (options?.anchor) {
      nextPan = scaleStudioImagePanAroundAnchor(
        options.anchor,
        currentTransform.pan,
        imageSize,
        frameSize,
        currentTransform.zoom,
        clampedZoom,
      );
    } else {
      nextPan = scaleStudioImagePanAroundCenter(currentTransform.pan, currentTransform.zoom, clampedZoom);
    }

    const constrainedPan = constrainStudioImageDetailPan(nextPan, imageSize, frameSize, clampedZoom);
    transformRef.current = {
      zoom: clampedZoom,
      pan: constrainedPan,
    };
    setZoom(clampedZoom);
    setPan(constrainedPan);
  }

  function toggleZoomAtPoint(event: ReactMouseEvent<HTMLElement>) {
    if (!imageSize) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    const rect = event.currentTarget.getBoundingClientRect();
    const anchor = {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
    };
    if (transformRef.current.zoom > fitZoom + 0.04) {
      applyTransform(fitZoom, { center: true });
      return;
    }

    applyTransform(Math.max(1, fitZoom * 2.5), { anchor });
  }

  function zoomWithWheel(event: ReactWheelEvent<HTMLElement>) {
    if (!imageSize) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    const rect = event.currentTarget.getBoundingClientRect();
    applyTransform(transformRef.current.zoom * Math.exp(-normalizeStudioImageDetailWheelDelta(event) * STUDIO_IMAGE_DETAIL_WHEEL_INTENSITY), {
      anchor: {
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
      },
    });
  }

  function startPan(event: ReactPointerEvent<HTMLElement>) {
    if (event.button !== 0 || !canPan) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: transformRef.current.pan.x,
      originY: transformRef.current.pan.y,
    };
    setPanning(true);
  }

  function movePan(event: ReactPointerEvent<HTMLElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }
    if ((event.buttons & 1) !== 1) {
      stopPan(event);
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    const nextPan = {
      x: drag.originX + event.clientX - drag.startX,
      y: drag.originY + event.clientY - drag.startY,
    };
    const constrainedPan = constrainStudioImageDetailPan(nextPan, imageSize, frameSize, transformRef.current.zoom);
    transformRef.current = {
      ...transformRef.current,
      pan: constrainedPan,
    };
    setPan(constrainedPan);
  }

  function stopPan(event: ReactPointerEvent<HTMLElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    dragRef.current = null;
    setPanning(false);
  }

  return (
    <div className="studio-image-detail-backdrop" role="presentation" onClick={onClose}>
      <section
        className="studio-image-detail"
        role="dialog"
        aria-modal="true"
        aria-label="生成图片详情"
        onClick={(event) => event.stopPropagation()}
      >
        <button className="studio-image-detail__close" type="button" onClick={onClose}>
          <X size={18} />
          关闭
        </button>
        <div className="studio-image-detail__actions">
          <button type="button" onClick={() => void onDownload(result)}>
            <Download size={16} />
            下载原图
          </button>
        </div>
        <figure
          ref={frameRef}
          className={[
            'studio-image-detail__viewer',
            canPan ? 'is-zoomed' : '',
            panning ? 'is-panning' : '',
          ].filter(Boolean).join(' ')}
          onWheel={zoomWithWheel}
          onDoubleClick={toggleZoomAtPoint}
          onPointerDown={startPan}
          onPointerMove={movePan}
          onPointerUp={stopPan}
          onPointerCancel={stopPan}
          onLostPointerCapture={stopPan}
        >
          <div className="studio-image-detail__image-layer" style={imageLayerStyle}>
            <img
              src={result.dataUrl}
              alt="生成图片详情"
              draggable={false}
              onLoad={(event) => {
                const image = event.currentTarget;
                const nextImageSize = {
                  width: image.naturalWidth || result.width || image.clientWidth,
                  height: image.naturalHeight || result.height || image.clientHeight,
                };
                if (nextImageSize.width > 0 && nextImageSize.height > 0) {
                  setImageSize((current) => (
                    current && current.width === nextImageSize.width && current.height === nextImageSize.height
                      ? current
                      : nextImageSize
                  ));
                }
              }}
            />
          </div>
          <span className="studio-image-detail__zoom-status">{Math.round(zoom * 100)}%</span>
        </figure>
        <aside>
          <h2>生成图片详情</h2>
          <dl>
            <div>
              <dt>供应商</dt>
              <dd>{result.providerLabel}</dd>
            </div>
            <div>
              <dt>模型</dt>
              <dd>{imageModelLabel(result.model)}</dd>
            </div>
            <div>
              <dt>规格</dt>
              <dd>{imageResultSpecLabel(result)}</dd>
            </div>
            <div>
              <dt>时间</dt>
              <dd>
                {formatResultTime(result.createdAt)}
                <small className="studio-image-detail__duration">耗时 {formatDurationMs(result.durationMs)}</small>
              </dd>
            </div>
          </dl>
          <label>
            <span>完整提示词</span>
            <textarea readOnly value={result.prompt} />
          </label>
        </aside>
      </section>
    </div>
  );
}

function StudioVideoLocalPreview({
  file,
  kind = 'image',
  alt,
}: {
  file: File;
  kind?: 'image' | 'video' | 'audio';
  alt: string;
}) {
  const [previewUrl, setPreviewUrl] = useState('');

  useEffect(() => {
    const nextUrl = URL.createObjectURL(file);
    setPreviewUrl(nextUrl);
    return () => URL.revokeObjectURL(nextUrl);
  }, [file]);

  if (!previewUrl) return <span className="video-pro-media-placeholder"><Loader2 className="is-spinning" size={16} /></span>;
  if (kind === 'video') {
    return <video src={previewUrl} muted playsInline preload="metadata" aria-label={alt} />;
  }
  if (kind === 'audio') {
    return <span className="video-pro-audio-preview" role="img" aria-label={alt}><Volume2 size={20} /></span>;
  }
  return <img src={previewUrl} alt={alt} />;
}

export function GenerationStudio({
  mode,
  projectName,
  onOpenProjects,
  onModeChange,
  onOpenCanvas,
  onOpenAssetLibrary,
  onOpenKnowledge,
  onOpenSettings,
}: GenerationStudioProps) {
  const pushToast = useToastStore((state) => state.pushToast);
  const {
    addCanvasNode,
    selectCanvasNode,
    currentProjectId,
    canvasNodes,
  } = useWorkflowStore(useShallow(selectWorkflowGenerationStudioState));
  const {
    textProviders,
    activeTextProviderId,
    setActiveTextProvider,
    updateTextProvider,
    setTextProviderStatus,
    imageProviders,
    activeImageProviderId,
    setActiveImageProvider,
    updateImageProvider,
    videoProviders,
    activeVideoProviderId,
    setActiveVideoProvider,
    updateVideoProvider,
  } = useProviderWorkspace();
  const folderInputRef = useRef<HTMLInputElement>(null);
  const videoFirstFrameInputRef = useRef<HTMLInputElement>(null);
  const videoLastFrameInputRef = useRef<HTMLInputElement>(null);
  const videoReferenceImagesInputRef = useRef<HTMLInputElement>(null);
  const videoReferenceVideosInputRef = useRef<HTMLInputElement>(null);
  const videoReferenceAudiosInputRef = useRef<HTMLInputElement>(null);
  const videoAdvancedSettingsRef = useRef<HTMLDetailsElement>(null);
  const imagePromptRef = useRef<HTMLTextAreaElement>(null);

  const activeImageProvider = imageProviders.find((provider) => provider.id === activeImageProviderId) ?? imageProviders[0];
  const selectableVideoProviders = videoProviders.filter(isSelectableVideoProvider);
  const activeVideoProvider = selectableVideoProviders.find((provider) => provider.id === activeVideoProviderId) ?? selectableVideoProviders[0];
  const activeTextProvider = textProviders.find((provider) => provider.id === activeTextProviderId) ?? textProviders[0];
  const activeTextProviderIssue = textProviderConnectionIssue(activeTextProvider);
  const activeTextProviderReady = isTextProviderUsable(activeTextProvider);

  const imageResultsStorageKey = useMemo(
    () => studioImageResultsStorageKey(currentProjectId),
    [currentProjectId],
  );
  const videoResultsStorageKey = useMemo(
    () => studioVideoResultsStorageKey(currentProjectId),
    [currentProjectId],
  );
  const videoDraftStorageKey = useMemo(
    () => studioVideoDraftStorageKey(currentProjectId),
    [currentProjectId],
  );
  const videoTasksStorageKey = useMemo(
    () => studioVideoTasksStorageKey(currentProjectId),
    [currentProjectId],
  );
  const videoReferencesStorageKey = useMemo(
    () => studioVideoReferencesStorageKey(currentProjectId),
    [currentProjectId],
  );
  const referenceImagesStorageKey = useMemo(
    () => studioReferenceImagesStorageKey(currentProjectId),
    [currentProjectId],
  );
  const imageDraftStorageKey = useMemo(
    () => studioImageDraftStorageKey(currentProjectId),
    [currentProjectId],
  );
  const initialImageDraftRef = useRef<PersistedStudioImageDraft | undefined>(undefined);
  if (!initialImageDraftRef.current) {
    initialImageDraftRef.current = readStudioImageDraft(currentProjectId);
  }
  const initialVideoDraftRef = useRef<PersistedStudioVideoDraft | undefined>(undefined);
  if (!initialVideoDraftRef.current) {
    initialVideoDraftRef.current = readStudioVideoDraft(currentProjectId);
  }
  const initialVideoTasksRef = useRef<VideoGenerationTask[] | undefined>(undefined);
  if (!initialVideoTasksRef.current) {
    initialVideoTasksRef.current = readStudioVideoTasks(currentProjectId);
  }
  const initialAgentStateRef = useRef<{ draft?: ReturnType<typeof readStudioAgentDraft>; runs: StudioAgentRun[] } | undefined>(undefined);
  if (!initialAgentStateRef.current) {
    initialAgentStateRef.current = {
      draft: readStudioAgentDraft(currentProjectId),
      runs: readStudioAgentRuns(currentProjectId),
    };
  }

  const [imagePrompt, setImagePrompt] = useState(() => initialImageDraftRef.current?.imagePrompt ?? '');
  const [imageRatio, setImageRatio] = useState<StudioAspectRatio>('2:3');
  const [imageCount, setImageCount] = useState('2');
  const [imageResolution, setImageResolution] = useState<ImageGenerationSize>('4K');
  const [referenceImages, setReferenceImages] = useState<File[]>([]);
  const [referenceImageRecords, setReferenceImageRecords] = useState<PersistedReferenceImage[]>([]);
  const [referenceImagePreviews, setReferenceImagePreviews] = useState<ReferenceImagePreview[]>([]);
  const [imageResults, setImageResults] = useState<ImageResult[]>([]);
  const [selectedImageResult, setSelectedImageResult] = useState<ImageResult | undefined>();
  const [selectedReferencePreviewKey, setSelectedReferencePreviewKey] = useState<string | undefined>();
  const imageSubmittingRef = useRef(false);
  const [imageSubmitting, setImageSubmitting] = useState(false);
  const [imageLoadingTick, setImageLoadingTick] = useState(0);
  const [pendingImageResults, setPendingImageResults] = useState<PendingImageResult[]>([]);
  const imageLoading = pendingImageResults.length > 0;
  const [showImageKey, setShowImageKey] = useState(false);
  const [isImageDragActive, setIsImageDragActive] = useState(false);
  const [promptMentionOpen, setPromptMentionOpen] = useState(false);
  const [promptMentionQuery, setPromptMentionQuery] = useState('');
  const [mentionedReferenceKeys, setMentionedReferenceKeys] = useState<string[]>([]);
  const [knowledgePromptEnabled, setKnowledgePromptEnabled] = useState(false);
  const [knowledgePromptLoading, setKnowledgePromptLoading] = useState(false);
  const [knowledgePromptResult, setKnowledgePromptResult] = useState<ComposeImagePromptResult>();
  const [knowledgeReviewOpen, setKnowledgeReviewOpen] = useState(false);
  const [knowledgePromptStage, setKnowledgePromptStage] = useState<ImagePromptComposerStage>('retrieving');
  const [knowledgePromptStartedAt, setKnowledgePromptStartedAt] = useState<number | null>(null);
  const [knowledgePromptElapsedMs, setKnowledgePromptElapsedMs] = useState(0);
  const [knowledgeProductContextDraft, setKnowledgeProductContextDraft] = useState<ProductContext>();
  const [knowledgeProductContextEditing, setKnowledgeProductContextEditing] = useState(false);
  const knowledgePromptAbortRef = useRef<AbortController | null>(null);

  const initialVideoConfigV2 = resolveStudioVideoDraftConfig(activeVideoProvider, initialVideoDraftRef.current);
  const [videoConfigV2, setVideoConfigV2] = useState<VideoGenerationConfigV2>(initialVideoConfigV2);
  const [videoModel, setVideoModel] = useState(initialVideoConfigV2.variant);
  const [videoPrompt, setVideoPrompt] = useState(
    initialVideoDraftRef.current?.videoPrompt ?? DEFAULT_STUDIO_VIDEO_PROMPT,
  );
  const [videoDuration, setVideoDuration] = useState(videoDurationLabel(initialVideoConfigV2.durationSeconds));
  const [videoResolution, setVideoResolution] = useState<VideoGenerationResolution>(initialVideoConfigV2.resolution ?? '720p');
  const [videoAspect, setVideoAspect] = useState<VideoGenerationAspectRatio>(initialVideoConfigV2.aspectRatio);
  const [videoReferenceMode, setVideoReferenceMode] = useState<VideoReferenceMode>('text');
  const [videoFirstFrame, setVideoFirstFrame] = useState<File | null>(null);
  const [videoLastFrame, setVideoLastFrame] = useState<File | null>(null);
  const [videoReferenceFiles, setVideoReferenceFiles] = useState<VideoReferenceFile[]>([]);
  const [videoReferenceRecords, setVideoReferenceRecords] = useState<PersistedVideoReferenceAsset[]>([]);
  const [videoGenerateAudio, setVideoGenerateAudio] = useState(true);
  const [videoEnhancePrompt, setVideoEnhancePrompt] = useState(true);
  const [videoCameraFixed, setVideoCameraFixed] = useState(false);
  const [videoDraft, setVideoDraft] = useState<VideoDraft | undefined>();
  const [videoResults, setVideoResults] = useState<VideoResult[]>([]);
  const [videoTasks, setVideoTasks] = useState<VideoGenerationTask[]>(initialVideoTasksRef.current ?? []);
  const [videoSubmitting, setVideoSubmitting] = useState(false);
  const [showVideoKey, setShowVideoKey] = useState(false);
  const [showVideoModelSettings, setShowVideoModelSettings] = useState(false);
  const [selectedVideoResultId, setSelectedVideoResultId] = useState<string | undefined>();
  const [videoBottomTab, setVideoBottomTab] = useState<VideoStudioBottomTab>('versions');
  const [videoDockCollapsed, setVideoDockCollapsed] = useState(false);
  const [videoResultFilter, setVideoResultFilter] = useState<VideoStudioResultFilter>('all');
  const [videoStylePresetId, setVideoStylePresetId] = useState<VideoStylePresetId>(
    normalizeVideoStylePresetId(initialVideoDraftRef.current?.videoStylePresetId),
  );
  const videoGenerationAbortRef = useRef<AbortController | null>(null);
  const activeVideoTaskIdRef = useRef<string | null>(null);
  const activeVideoFamily = activeVideoProvider?.family ?? inferVideoModelFamily(videoModel) ?? videoConfigV2.family;
  const activeVideoFamilyDefinition = getVideoModelFamilyDefinition(activeVideoFamily);
  const activeVideoVariant = getVideoModelVariantDefinition(activeVideoFamily, videoModel) ??
    getVideoModelVariantDefinition(videoConfigV2.family, videoConfigV2.variant);
  const activeVideoCapabilities = activeVideoVariant
    ? videoCapabilitiesForOperation(activeVideoVariant, videoConfigV2.operation)
    : undefined;
  const activeVideoMediaLimits = activeVideoCapabilities?.mediaLimits ?? { images: 0, videos: 0, audios: 0, total: 0 };

  const [agentTask, setAgentTask] = useState('你是一个专业的绘图助手，请基于当前任务给出可执行方案。');
  const [agentTaskType, setAgentTaskType] = useState<AgentTaskType>('ecommerce-image');
  const [agentReferenceSource, setAgentReferenceSource] = useState<AgentReferenceSource>('task');
  const [agentOutputMode, setAgentOutputMode] = useState<AgentOutputMode>('plan');
  const [agentRuns, setAgentRuns] = useState<StudioAgentRun[]>(initialAgentStateRef.current.runs);
  const [selectedAgentRunId, setSelectedAgentRunId] = useState<string | undefined>(initialAgentStateRef.current.runs[0]?.id);
  const [agentLoading, setAgentLoading] = useState(false);
  const [agentConnectionTestDetail, setAgentConnectionTestDetail] = useState<string | undefined>();
  const [showTextKey, setShowTextKey] = useState(false);
  const [activeQuickActionId, setActiveQuickActionId] = useState('');
  const [assistantInput, setAssistantInput] = useState('');
  const [assistantComposerDragActive, setAssistantComposerDragActive] = useState(false);
  const [assistantMessages, setAssistantMessages] = useState<AssistantMessage[]>(() => defaultAssistantMessages());
  const undoStackRef = useRef<StudioUndoSnapshot[]>([]);
  const hydratingImageDraftRef = useRef(true);
  const hydratingVideoDraftRef = useRef(true);
  const hydratingAgentStateRef = useRef(true);
  const restoringUndoRef = useRef(false);

  function createStudioUndoSnapshot(): StudioUndoSnapshot {
    return {
      imagePrompt,
      imageRatio,
      imageCount,
      imageResolution,
      referenceImages: [...referenceImages],
      referenceImageRecords: referenceImageRecords.map((record) => ({ ...record })),
      mentionedReferenceKeys: [...mentionedReferenceKeys],
      imageResults: imageResults.map((result) => ({ ...result })),
      videoModel,
      videoConfigV2: { ...videoConfigV2, modelOptions: { ...videoConfigV2.modelOptions } },
      videoPrompt,
      videoDuration,
      videoResolution,
      videoAspect,
      videoReferenceMode,
      videoFirstFrame,
      videoLastFrame,
      videoReferenceFiles: videoReferenceFiles.map((item) => ({ ...item })),
      videoReferenceRecords: videoReferenceRecords.map((item) => ({ ...item })),
      videoGenerateAudio,
      videoEnhancePrompt,
      videoCameraFixed,
      videoStylePresetId,
      videoDraft: videoDraft ? { ...videoDraft } : undefined,
      videoResults: videoResults.map((result) => ({ ...result })),
      agentTask,
      agentTaskType,
      agentReferenceSource,
      agentOutputMode,
      agentRuns: agentRuns.map((run) => ({ ...run })),
      selectedAgentRunId,
      assistantInput,
      assistantMessages: assistantMessages.map((message) => ({ ...message })),
      activeQuickActionId,
    };
  }

  function pushStudioUndo() {
    if (restoringUndoRef.current) {
      return;
    }
    undoStackRef.current = [
      ...undoStackRef.current,
      createStudioUndoSnapshot(),
    ].slice(-STUDIO_UNDO_LIMIT);
  }

  function buildStudioVideoGenerationConfig(): CanvasGenerationConfig {
    const providerId = activeVideoProvider?.id ?? 'volcengine-seedance';
    const base = createDefaultVideoGenerationConfig(providerId);
    const family = activeVideoProvider?.family ?? inferVideoModelFamily(videoModel) ?? videoConfigV2.family;
    const normalizedVideo = normalizeVideoGenerationConfigV2({
      ...videoConfigV2,
      family,
      variant: videoModel,
      durationSeconds: parseVideoDurationSeconds(videoDuration),
      aspectRatio: videoAspect,
      resolution: videoResolution,
      generateAudio: videoGenerateAudio,
      enhancePrompt: videoEnhancePrompt,
      cameraFixed: videoCameraFixed,
      modelOptions: {
        ...videoConfigV2.modelOptions,
        available_variants: videoModelSelectOptions(activeVideoProvider),
      },
    }, {
      ...base,
      providerId,
      model: videoModel,
      videoDurationSeconds: parseVideoDurationSeconds(videoDuration),
      videoAspectRatio: videoAspect,
      videoResolution,
      videoGenerateAudio,
      videoEnhancePrompt,
      videoCameraFixed,
    }) ?? createDefaultVideoGenerationConfigV2(family, videoModel);
    return {
      ...base,
      providerId,
      model: normalizedVideo.variant,
      aspectRatio: normalizedVideo.aspectRatio === 'adaptive' ? base.aspectRatio : normalizedVideo.aspectRatio,
      videoDurationSeconds: normalizedVideo.durationSeconds,
      videoAspectRatio: normalizedVideo.aspectRatio,
      videoResolution: normalizedVideo.resolution,
      videoGenerateAudio: normalizedVideo.generateAudio,
      videoWatermark: normalizedVideo.watermark,
      videoEnhancePrompt: normalizedVideo.enhancePrompt,
      videoCameraFixed: normalizedVideo.cameraFixed,
      videoReferenceMode: legacyReferenceModeFromVideoOperation(normalizedVideo.operation),
      video: normalizedVideo,
    };
  }

  function applyStudioVideoGenerationPatch(patch: Partial<CanvasGenerationConfig>, recordUndo = true) {
    const current = buildStudioVideoGenerationConfig();
    const merged = { ...current, ...patch };
    const nextVideo = normalizeVideoGenerationConfigV2(patch.video ?? current.video, merged);
    if (!nextVideo) return;
    if (recordUndo) pushStudioUndo();
    setVideoConfigV2({ ...nextVideo, modelOptions: { ...nextVideo.modelOptions } });
    setVideoModel(nextVideo.variant);
    setVideoDuration(videoDurationLabel(nextVideo.durationSeconds));
    setVideoAspect(nextVideo.aspectRatio);
    if (nextVideo.resolution) setVideoResolution(nextVideo.resolution);
    setVideoReferenceMode(legacyReferenceModeFromVideoOperation(nextVideo.operation));
    setVideoGenerateAudio(Boolean(nextVideo.generateAudio));
    setVideoEnhancePrompt(Boolean(nextVideo.enhancePrompt));
    setVideoCameraFixed(Boolean(nextVideo.cameraFixed));
    if (activeVideoProvider && activeVideoProvider.model !== nextVideo.variant) {
      updateVideoProvider(activeVideoProvider.id, { model: nextVideo.variant });
    }
  }

  function patchVideoConfig(patch: Partial<VideoGenerationConfigV2>) {
    applyStudioVideoGenerationPatch({
      video: {
        ...videoConfigV2,
        ...patch,
        modelOptions: {
          ...videoConfigV2.modelOptions,
          ...patch.modelOptions,
        },
      },
    });
  }

  function switchPrimaryVideoOperation(operation: Extract<VideoGenerationOperation, 'text-to-video' | 'image-to-video'>) {
    if (videoConfigV2.operation === operation) return;
    patchVideoConfig({ operation });
  }

  function availableVideoDurationOptions() {
    const duration = activeVideoCapabilities?.durations;
    if (!duration) return [5, 8, 10, 15];
    if (duration.values?.length) return [...duration.values];
    const preferred = [5, 8, 10, 15].filter((value) => value >= duration.min && value <= duration.max);
    const current = parseVideoDurationSeconds(videoDuration);
    return [...new Set([...preferred, current])].sort((a, b) => a - b);
  }

  function restoreStudioUndoSnapshot(snapshot: StudioUndoSnapshot) {
    restoringUndoRef.current = true;
    setImagePrompt(snapshot.imagePrompt);
    writeStudioImageDraft(currentProjectId, { imagePrompt: snapshot.imagePrompt });
    setImageRatio(snapshot.imageRatio);
    setImageCount(snapshot.imageCount);
    setImageResolution(snapshot.imageResolution);
    setReferenceImages([...snapshot.referenceImages]);
    setReferenceImageRecords(snapshot.referenceImageRecords.map((record) => ({ ...record })));
    writeStorage(referenceImagesStorageKey, snapshot.referenceImageRecords);
    setImageResults(snapshot.imageResults.map((result) => ({ ...result })));
    writeStorage(imageResultsStorageKey, snapshot.imageResults.filter(hasResultImage).map(serializeImageResult));
    setSelectedImageResult(undefined);
    setPromptMentionOpen(false);
    setPromptMentionQuery('');
    setMentionedReferenceKeys([...snapshot.mentionedReferenceKeys]);
    setVideoModel(snapshot.videoModel);
    setVideoConfigV2({ ...snapshot.videoConfigV2, modelOptions: { ...snapshot.videoConfigV2.modelOptions } });
    setVideoPrompt(snapshot.videoPrompt);
    setVideoDuration(snapshot.videoDuration);
    setVideoResolution(snapshot.videoResolution);
    setVideoAspect(snapshot.videoAspect);
    setVideoReferenceMode(snapshot.videoReferenceMode);
    setVideoFirstFrame(snapshot.videoFirstFrame);
    setVideoLastFrame(snapshot.videoLastFrame);
    setVideoReferenceFiles(snapshot.videoReferenceFiles.map((item) => ({ ...item })));
    setVideoReferenceRecords(snapshot.videoReferenceRecords.map((item) => ({ ...item })));
    writeStorage(videoReferencesStorageKey, snapshot.videoReferenceRecords);
    setVideoGenerateAudio(snapshot.videoGenerateAudio);
    setVideoEnhancePrompt(snapshot.videoEnhancePrompt);
    setVideoCameraFixed(snapshot.videoCameraFixed);
    setVideoStylePresetId(snapshot.videoStylePresetId);
    setVideoDraft(snapshot.videoDraft ? { ...snapshot.videoDraft } : undefined);
    setVideoResults(snapshot.videoResults.map((result) => ({ ...result })));
    writeStorage(videoResultsStorageKey, snapshot.videoResults.filter((result) => result.assetId).map(serializeVideoResult));
    writeStudioVideoDraft(currentProjectId, {
      videoPrompt: snapshot.videoPrompt,
      videoStylePresetId: snapshot.videoStylePresetId,
      videoModel: snapshot.videoModel,
      videoConfigV2: snapshot.videoConfigV2,
      videoDuration: snapshot.videoDuration,
      videoResolution: snapshot.videoResolution,
      videoAspect: snapshot.videoAspect,
      videoGenerateAudio: snapshot.videoGenerateAudio,
      videoEnhancePrompt: snapshot.videoEnhancePrompt,
      videoCameraFixed: snapshot.videoCameraFixed,
    });
    setAgentTask(snapshot.agentTask);
    setAgentTaskType(snapshot.agentTaskType);
    setAgentReferenceSource(snapshot.agentReferenceSource);
    setAgentOutputMode(snapshot.agentOutputMode);
    setAgentRuns(snapshot.agentRuns.map((run) => ({ ...run })));
    writeStudioAgentRuns(currentProjectId, snapshot.agentRuns);
    setSelectedAgentRunId(snapshot.selectedAgentRunId);
    setAssistantInput(snapshot.assistantInput);
    setAssistantMessages(snapshot.assistantMessages.map((message) => ({ ...message })));
    setActiveQuickActionId(snapshot.activeQuickActionId);
    window.setTimeout(() => {
      restoringUndoRef.current = false;
    }, 0);
  }

  function undoLastStudioAction() {
    const snapshot = undoStackRef.current.pop();
    if (!snapshot) {
      pushToast({ tone: 'info', title: '没有可撤回的操作' });
      return;
    }
    restoreStudioUndoSnapshot(snapshot);
    pushToast({ tone: 'success', title: '已撤回上一步操作' });
  }

  function commitImageResults(nextResults: ImageResult[] | ((current: ImageResult[]) => ImageResult[])) {
    setImageResults((current) => {
      const resolvedResults = typeof nextResults === 'function'
        ? nextResults(current)
        : nextResults;
      writeStorage(imageResultsStorageKey, resolvedResults.filter(hasResultImage).map(serializeImageResult));
      return resolvedResults;
    });
  }

  function commitVideoResults(nextResults: VideoResult[] | ((current: VideoResult[]) => VideoResult[])) {
    setVideoResults((current) => {
      const resolvedResults = typeof nextResults === 'function'
        ? nextResults(current)
        : nextResults;
      writeStorage(videoResultsStorageKey, resolvedResults.filter((result) => result.assetId).map(serializeVideoResult));
      return resolvedResults;
    });
  }

  function commitVideoTasks(nextTasks: VideoGenerationTask[] | ((current: VideoGenerationTask[]) => VideoGenerationTask[])) {
    setVideoTasks((current) => {
      const resolvedTasks = typeof nextTasks === 'function'
        ? nextTasks(current)
        : nextTasks;
      if (resolvedTasks === current) {
        return current;
      }
      const visibleTasks = resolvedTasks.slice(0, STUDIO_VIDEO_TASK_LIMIT);
      writeStudioVideoTasks(currentProjectId, visibleTasks);
      return visibleTasks;
    });
  }

  function commitVideoReferenceRecords(
    nextRecords: PersistedVideoReferenceAsset[] | ((current: PersistedVideoReferenceAsset[]) => PersistedVideoReferenceAsset[]),
  ) {
    setVideoReferenceRecords((current) => {
      const resolvedRecords = typeof nextRecords === 'function' ? nextRecords(current) : nextRecords;
      writeStorage(videoReferencesStorageKey, resolvedRecords);
      return resolvedRecords;
    });
  }

  function commitAgentRuns(nextRuns: StudioAgentRun[] | ((current: StudioAgentRun[]) => StudioAgentRun[])) {
    setAgentRuns((current) => {
      const resolvedRuns = typeof nextRuns === 'function'
        ? nextRuns(current)
        : nextRuns;
      const visibleRuns = resolvedRuns.slice(0, STUDIO_AGENT_RUN_LIMIT);
      writeStudioAgentRuns(currentProjectId, visibleRuns);
      return visibleRuns;
    });
  }

  const activeMode = studioModes.find((item) => item.key === mode) ?? studioModes[0];
  const promptMentionMatches = useMemo(() => {
    const query = promptMentionQuery.trim().toLocaleLowerCase();
    if (!query) {
      return referenceImagePreviews;
    }
    return referenceImagePreviews.filter((image) => image.name.toLocaleLowerCase().includes(query));
  }, [promptMentionQuery, referenceImagePreviews]);
  const referenceImageTestKey = useMemo(() => referenceImages.map(fileKey).join('\u0001'), [referenceImages]);
  const agentProviderStatusDetail = activeTextProvider.status === 'success' && agentConnectionTestDetail
    ? agentConnectionTestDetail
    : textProviderStatusDetail(activeTextProvider);
  const canRunKnowledgePrompt = Boolean(imagePrompt.trim() || referenceImages.length);
  const knowledgePromptStatusText = knowledgePromptLoading
    ? `${knowledgePromptStageLabel(knowledgePromptStage)} · 已等待 ${formatElapsedSeconds(knowledgePromptElapsedMs)} / 当前阶段最多 ${formatElapsedSeconds(STUDIO_KNOWLEDGE_PROMPT_TIMEOUT_MS)}`
    : referenceImages.length
      ? '会先识别产品图，再匹配知识库资料生成提示词。'
      : '检索知识库目录并选用 1-3 条相关资料，生成后进入中间审核。';
  const mentionedReferenceImages = useMemo(
    () => mentionedReferenceKeys
      .map((key) => referenceImagePreviews.find((image) => image.key === key))
      .filter((image): image is ReferenceImagePreview => Boolean(image)),
    [mentionedReferenceKeys, referenceImagePreviews],
  );
  const selectedReferencePreview = useMemo(
    () => referenceImagePreviews.find((image) => image.key === selectedReferencePreviewKey),
    [referenceImagePreviews, selectedReferencePreviewKey],
  );

  useEffect(() => {
    document.body.classList.add('studio-mode-active');
    return () => document.body.classList.remove('studio-mode-active');
  }, []);

  useEffect(() => {
    if (!imageLoading) {
      setImageLoadingTick(0);
      return undefined;
    }

    const timer = window.setInterval(() => {
      setImageLoadingTick((current) => current + 1);
    }, 8500);
    return () => window.clearInterval(timer);
  }, [imageLoading]);

  useEffect(() => {
    undoStackRef.current = [];
  }, [imageDraftStorageKey, imageResultsStorageKey, referenceImagesStorageKey, videoDraftStorageKey, videoReferencesStorageKey, videoResultsStorageKey, videoTasksStorageKey]);

  useEffect(() => {
    hydratingImageDraftRef.current = true;
    const draft = readStudioImageDraft(currentProjectId);
    setImagePrompt(draft.imagePrompt ?? '');
    setPromptMentionOpen(false);
    setPromptMentionQuery('');

    const timer = window.setTimeout(() => {
      hydratingImageDraftRef.current = false;
    }, 0);
    return () => window.clearTimeout(timer);
  }, [currentProjectId]);

  useEffect(() => {
    if (hydratingImageDraftRef.current || restoringUndoRef.current) {
      return;
    }
    writeStudioImageDraft(currentProjectId, { imagePrompt });
  }, [currentProjectId, imagePrompt]);

  useEffect(() => {
    hydratingVideoDraftRef.current = true;
    const draft = readStudioVideoDraft(currentProjectId);
    const nextConfig = resolveStudioVideoDraftConfig(activeVideoProvider, draft);
    setVideoConfigV2(nextConfig);
    setVideoModel(nextConfig.variant);
    setVideoPrompt(draft.videoPrompt ?? DEFAULT_STUDIO_VIDEO_PROMPT);
    setVideoDuration(videoDurationLabel(nextConfig.durationSeconds));
    setVideoResolution(nextConfig.resolution ?? '720p');
    setVideoAspect(nextConfig.aspectRatio);
    setVideoReferenceMode(legacyReferenceModeFromVideoOperation(nextConfig.operation));
    setVideoGenerateAudio(Boolean(nextConfig.generateAudio));
    setVideoEnhancePrompt(Boolean(nextConfig.enhancePrompt));
    setVideoCameraFixed(Boolean(nextConfig.cameraFixed));
    setVideoStylePresetId(normalizeVideoStylePresetId(draft.videoStylePresetId));
    setVideoDraft(undefined);
    setSelectedVideoResultId(undefined);

    const timer = window.setTimeout(() => {
      hydratingVideoDraftRef.current = false;
    }, 0);
    return () => window.clearTimeout(timer);
  // The provider is intentionally read as the current compatibility boundary when the project changes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentProjectId]);

  useEffect(() => {
    if (hydratingVideoDraftRef.current || restoringUndoRef.current) {
      return;
    }
    writeStudioVideoDraft(currentProjectId, {
      videoPrompt,
      videoStylePresetId,
      videoModel,
      videoConfigV2,
      videoDuration,
      videoResolution,
      videoAspect,
      videoGenerateAudio,
      videoEnhancePrompt,
      videoCameraFixed,
    });
  }, [
    currentProjectId,
    videoAspect,
    videoCameraFixed,
    videoConfigV2,
    videoDuration,
    videoEnhancePrompt,
    videoGenerateAudio,
    videoModel,
    videoPrompt,
    videoResolution,
    videoStylePresetId,
  ]);

  useEffect(() => {
    hydratingAgentStateRef.current = true;
    const draft = readStudioAgentDraft(currentProjectId);
    const runs = readStudioAgentRuns(currentProjectId);
    setAgentTask(draft?.agentTask ?? DEFAULT_AGENT_TASK);
    setAgentTaskType(draft?.agentTaskType ?? 'ecommerce-image');
    setAgentReferenceSource(draft?.agentReferenceSource ?? 'task');
    setAgentOutputMode(draft?.agentOutputMode ?? 'plan');
    setAssistantInput('');
    setAssistantMessages(draft?.assistantMessages?.length ? draft.assistantMessages : defaultAssistantMessages());
    setAgentRuns(runs);
    setSelectedAgentRunId(runs[0]?.id);

    const timer = window.setTimeout(() => {
      hydratingAgentStateRef.current = false;
    }, 0);
    return () => window.clearTimeout(timer);
  }, [currentProjectId]);

  useEffect(() => {
    setAgentConnectionTestDetail(undefined);
  }, [activeTextProvider?.id, activeTextProvider?.model, referenceImageTestKey]);

  useEffect(() => {
    if (!activeVideoProvider) return;
    const family = activeVideoProvider.family ?? inferVideoModelFamily(activeVideoProvider.model) ?? 'seedance2';
    const options = videoModelSelectOptions(activeVideoProvider);
    const requestedModel = options.includes(videoModel)
      ? videoModel
      : options.includes(activeVideoProvider.model)
        ? activeVideoProvider.model
        : options[0] ?? activeVideoProvider.model;
    const next = normalizeVideoGenerationConfigV2({
      ...videoConfigV2,
      family,
      variant: requestedModel,
      modelOptions: {
        ...videoConfigV2.modelOptions,
        available_variants: options,
      },
    }, {
      ...createDefaultVideoGenerationConfig(activeVideoProvider.id),
      model: requestedModel,
    }) ?? createDefaultVideoGenerationConfigV2(family, requestedModel);
    setVideoConfigV2(next);
    setVideoModel(next.variant);
    setVideoDuration(videoDurationLabel(next.durationSeconds));
    setVideoAspect(next.aspectRatio);
    if (next.resolution) setVideoResolution(next.resolution);
    setVideoReferenceMode(legacyReferenceModeFromVideoOperation(next.operation));
    setVideoGenerateAudio(Boolean(next.generateAudio));
    setVideoEnhancePrompt(Boolean(next.enhancePrompt));
    setVideoCameraFixed(Boolean(next.cameraFixed));
  // Provider changes intentionally rebase the studio controls onto that provider's capability family.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeVideoProvider?.id, activeVideoProvider?.family, activeVideoProvider?.model]);

  useEffect(() => {
    if (!knowledgePromptLoading || !knowledgePromptStartedAt) {
      return undefined;
    }

    setKnowledgePromptElapsedMs(Math.max(0, performance.now() - knowledgePromptStartedAt));
    const timerId = window.setInterval(() => {
      setKnowledgePromptElapsedMs(Math.max(0, performance.now() - knowledgePromptStartedAt));
    }, 1000);

    return () => window.clearInterval(timerId);
  }, [knowledgePromptLoading, knowledgePromptStartedAt]);

  useEffect(() => () => {
    knowledgePromptAbortRef.current?.abort();
  }, []);

  useEffect(() => {
    if (hydratingAgentStateRef.current) {
      return;
    }
    writeStudioAgentDraft(currentProjectId, {
      agentTask,
      agentTaskType,
      agentReferenceSource,
      agentOutputMode,
      assistantMessages,
    });
  }, [agentOutputMode, agentReferenceSource, agentTask, agentTaskType, assistantMessages, currentProjectId]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      const isUndoShortcut = (event.ctrlKey || event.metaKey) &&
        !event.altKey &&
        !event.shiftKey &&
        (event.code === 'KeyZ' || event.key.toLowerCase() === 'z');
      if (!isUndoShortcut || isEditableUndoTarget(event.target)) {
        return;
      }
      event.preventDefault();
      undoLastStudioAction();
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

  useEffect(() => {
    let cancelled = false;
    const storedResults = readStorage<PersistedImageResult[]>(imageResultsStorageKey, []).map(hydrateImageResult);
    setSelectedImageResult(undefined);
    setImageResults(storedResults);

    void Promise.all(storedResults.map(async (result) => {
      if (!result.assetId) {
        return result;
      }
      try {
        const asset = await loadStudioImageAsset(result);
        if (!asset) {
          return result;
        }
        return imageResultWithAssetPreview(result, asset);
      } catch {
        return result;
      }
    })).then((hydratedResults) => {
      if (!cancelled) {
        setImageResults(hydratedResults);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [imageResultsStorageKey]);

  useEffect(() => {
    let cancelled = false;
    const storedResults = readStorage<PersistedVideoResult[]>(videoResultsStorageKey, []).map(hydrateVideoResult);
    setVideoResults(storedResults);

    void Promise.all(storedResults.map(async (result) => {
      if (!result.assetId) {
        return result;
      }
      try {
        const asset = await getImageAsset(result.assetId);
        if (!asset) {
          return result;
        }
        return {
          ...result,
          dataUrl: asset.dataUrl,
          posterDataUrl: asset.thumbnailDataUrl ?? asset.previewDataUrl,
          mimeType: asset.mimeType,
        };
      } catch {
        return result;
      }
    })).then((hydratedResults) => {
      if (!cancelled) {
        setVideoResults(hydratedResults);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [videoResultsStorageKey]);

  useEffect(() => {
    setVideoTasks(readStudioVideoTasks(currentProjectId));
  }, [currentProjectId, videoTasksStorageKey]);

  useEffect(() => {
    let cancelled = false;
    const records = readStorage<PersistedVideoReferenceAsset[]>(videoReferencesStorageKey, []);
    setVideoReferenceRecords(records);
    setVideoFirstFrame(null);
    setVideoLastFrame(null);
    setVideoReferenceFiles([]);

    void Promise.all(records.map(async (record) => {
      try {
        const asset = await getImageAsset(record.assetId);
        if (!asset?.dataUrl) return undefined;
        const file = await dataUrlToFile(
          asset.dataUrl,
          record.name || asset.name,
          record.mimeType || asset.mimeType,
          record.lastModified || Date.parse(asset.createdAt),
        );
        return { record, file };
      } catch {
        return undefined;
      }
    })).then((items) => {
      if (cancelled) return;
      const resolved = items.filter((item): item is { record: PersistedVideoReferenceAsset; file: File } => Boolean(item));
      setVideoFirstFrame(resolved.find((item) => item.record.role === 'first_frame')?.file ?? null);
      setVideoLastFrame(resolved.find((item) => item.record.role === 'last_frame')?.file ?? null);
      setVideoReferenceFiles(resolved
        .filter((item): item is { record: PersistedVideoReferenceAsset & { role: VideoReferenceFile['role'] }; file: File } => (
          item.record.role === 'reference_image' || item.record.role === 'reference_video' || item.record.role === 'reference_audio'
        ))
        .map(({ record, file }) => ({ id: record.id, role: record.role, file })));
    });

    return () => {
      cancelled = true;
    };
  }, [videoReferencesStorageKey]);

  useEffect(() => () => {
    videoGenerationAbortRef.current?.abort();
  }, []);

  useEffect(() => {
    const visibleResults = videoResults.filter((result) => matchesVideoResultFilter(result, videoResultFilter));
    const currentIsVisible = Boolean(
      selectedVideoResultId && visibleResults.some((result) => result.id === selectedVideoResultId),
    );
    const nextSelectedId = currentIsVisible ? selectedVideoResultId : visibleResults[0]?.id;
    if (nextSelectedId !== selectedVideoResultId) {
      setSelectedVideoResultId(nextSelectedId);
    }
  }, [selectedVideoResultId, videoResultFilter, videoResults]);

  useEffect(() => {
    let cancelled = false;
    const storedReferences = readStorage<PersistedReferenceImage[]>(referenceImagesStorageKey, []);
    setReferenceImageRecords(storedReferences);
    setReferenceImages([]);

    void Promise.all(storedReferences.map(async (reference) => {
      try {
        const asset = await getImageAsset(reference.assetId);
        if (!asset) {
          return undefined;
        }
        const file = await dataUrlToFile(
          asset.dataUrl,
          reference.name || asset.name,
          reference.mimeType || asset.mimeType,
          reference.lastModified,
        );
        return {
          reference: {
            ...reference,
            key: fileKey(file),
            size: file.size,
            mimeType: file.type || reference.mimeType,
          },
          file,
        };
      } catch {
        return undefined;
      }
    })).then((restoredReferences) => {
      if (cancelled) {
        return;
      }
      const restored = restoredReferences.filter((
        item,
      ): item is { reference: PersistedReferenceImage; file: File } => Boolean(item));
      const nextReferences = restored.map((item) => item.reference);
      setReferenceImageRecords(nextReferences);
      setReferenceImages(restored.map((item) => item.file));
      if (nextReferences.length !== storedReferences.length) {
        writeStorage(referenceImagesStorageKey, nextReferences);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [referenceImagesStorageKey]);

  useEffect(() => {
    const previews = referenceImages.map((file) => ({
      key: fileKey(file),
      name: file.name,
      url: URL.createObjectURL(file),
    }));
    setReferenceImagePreviews(previews);
    return () => {
      previews.forEach((preview) => URL.revokeObjectURL(preview.url));
    };
  }, [referenceImages]);

  useEffect(() => {
    const activeKeys = new Set(referenceImagePreviews.map((image) => image.key));
    setMentionedReferenceKeys((keys) => keys.filter((key) => activeKeys.has(key)));
    if (selectedReferencePreviewKey && !activeKeys.has(selectedReferencePreviewKey)) {
      setSelectedReferencePreviewKey(undefined);
    }
  }, [referenceImagePreviews, selectedReferencePreviewKey]);

  function addAssistantMessage(role: AssistantMessage['role'], text: string, tone: AssistantMessage['tone'] = 'normal') {
    setAssistantMessages((messages) => [...messages, { id: createId(role), role, text, tone, createdAt: new Date().toISOString() }].slice(-8));
  }

  function clearAssistantContent() {
    if (agentLoading) {
      return;
    }
    const hasUserContent = assistantInput.trim() || assistantMessages.some((message) => message.id !== 'assistant-ready');
    if (!hasUserContent) {
      pushToast({ tone: 'info', title: 'AI 助手内容已是空的' });
      return;
    }
    pushStudioUndo();
    setAssistantInput('');
    setAssistantMessages(defaultAssistantMessages());
    pushToast({ tone: 'success', title: 'AI 助手内容已清空' });
  }

  async function addReferenceImages(files: File[]) {
    const imageFiles = files.filter(isImageFile);
    if (!imageFiles.length) {
      pushToast({ tone: 'info', title: '未选择图片', detail: '请上传 PNG、JPG、WebP 等图片文件。' });
      return;
    }

    const known = new Set(referenceImages.map(fileKey));
    const nextImages = [...referenceImages];
    const nextRecords = referenceImageRecords.filter((record) => known.has(record.key));
    const newFiles: File[] = [];
    imageFiles.forEach((file) => {
      const key = fileKey(file);
      if (!known.has(key) && nextImages.length < 10) {
        known.add(key);
        nextImages.push(file);
        newFiles.push(file);
      }
    });
    if (nextImages.length !== referenceImages.length) {
      pushStudioUndo();
    }

    try {
      const newRecords = await Promise.all(newFiles.map(saveReferenceImageAsset));
      const resolvedRecords = [...nextRecords, ...newRecords].slice(0, 10);
      setReferenceImages(nextImages);
      setReferenceImageRecords(resolvedRecords);
      writeStorage(referenceImagesStorageKey, resolvedRecords);
    } catch (error) {
      pushToast({ tone: 'error', title: '图片保存失败', detail: errorMessage(error) });
      return;
    }

    pushToast({
      tone: 'success',
      title: '本地图片已载入',
      detail: `当前参考图 ${Math.min(nextImages.length, 10)}/10，可在提示词中输入 @ 引用。`,
    });
  }

  function removeReferenceImage(key: string) {
    if (!referenceImages.some((file) => fileKey(file) === key)) {
      return;
    }

    pushStudioUndo();
    setReferenceImages((images) => images.filter((file) => fileKey(file) !== key));
    setReferenceImageRecords((records) => {
      const nextRecords = records.filter((record) => record.key !== key);
      writeStorage(referenceImagesStorageKey, nextRecords);
      return nextRecords;
    });
    setMentionedReferenceKeys((keys) => keys.filter((item) => item !== key));
  }

  function clearReferenceImages() {
    if (!referenceImages.length && !referenceImageRecords.length) return;
    pushStudioUndo();
    setReferenceImages([]);
    setReferenceImageRecords([]);
    setMentionedReferenceKeys([]);
    setSelectedReferencePreviewKey(undefined);
    writeStorage(referenceImagesStorageKey, []);
    pushToast({ tone: 'success', title: '参考图已清空' });
  }

  function updateFolder(event: ChangeEvent<HTMLInputElement>) {
    void addReferenceImages(Array.from(event.target.files ?? []));
    event.target.value = '';
  }

  function commitImagePromptValue(value: string) {
    setImagePrompt(value);
    if (!hydratingImageDraftRef.current && !restoringUndoRef.current) {
      writeStudioImageDraft(currentProjectId, { imagePrompt: value });
    }
  }

  function updateImagePromptValue(value: string) {
    commitImagePromptValue(value);
    setMentionedReferenceKeys((keys) => keys.filter((key) => {
      const image = referenceImagePreviews.find((item) => item.key === key);
      return image ? value.includes(`@${mentionTokenLabel(image.name)}`) : false;
    }));
  }

  function handleReferenceDrop(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    setIsImageDragActive(false);
    void addReferenceImages(Array.from(event.dataTransfer.files ?? []));
  }

  function handleAssistantComposerPaste(event: ClipboardEvent<HTMLTextAreaElement>) {
    const imageFiles = imageFilesFromDataTransfer(event.clipboardData);
    if (!imageFiles.length) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    void addReferenceImages(imageFiles);
  }

  function handleAssistantComposerDragEnter(event: DragEvent<HTMLElement>) {
    if (!hasImageTransfer(event.dataTransfer)) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = 'copy';
    setAssistantComposerDragActive(true);
  }

  function handleAssistantComposerDragOver(event: DragEvent<HTMLElement>) {
    if (!hasImageTransfer(event.dataTransfer)) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = 'copy';
    setAssistantComposerDragActive(true);
  }

  function handleAssistantComposerDragLeave(event: DragEvent<HTMLElement>) {
    const relatedTarget = event.relatedTarget;
    if (!(relatedTarget instanceof Node) || !event.currentTarget.contains(relatedTarget)) {
      setAssistantComposerDragActive(false);
    }
  }

  function handleAssistantComposerDrop(event: DragEvent<HTMLElement>) {
    const hasFilePayload = hasImageTransfer(event.dataTransfer);
    const imageFiles = imageFilesFromDataTransfer(event.dataTransfer);
    if (!imageFiles.length) {
      if (hasFilePayload) {
        event.preventDefault();
        event.stopPropagation();
      }
      setAssistantComposerDragActive(false);
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    setAssistantComposerDragActive(false);
    void addReferenceImages(imageFiles);
  }

  function updatePromptMentionState(target: HTMLTextAreaElement) {
    const beforeCursor = target.value.slice(0, target.selectionStart ?? target.value.length);
    const match = beforeCursor.match(/@([^\s@]*)$/);
    setPromptMentionQuery(match?.[1] ?? '');
    setPromptMentionOpen(Boolean(referenceImages.length && match));
  }

  function insertImageMention(file: File) {
    const target = imagePromptRef.current;
    const mention = `@${mentionTokenLabel(file.name)} `;
    const key = fileKey(file);
    if (!target) {
      pushStudioUndo();
      commitImagePromptValue(`${imagePrompt}${imagePrompt.endsWith(' ') || !imagePrompt ? '' : ' '}${mention}`);
      setMentionedReferenceKeys((keys) => (keys.includes(key) ? keys : [...keys, key]));
      setPromptMentionOpen(false);
      return;
    }

    const selectionStart = target.selectionStart ?? imagePrompt.length;
    const selectionEnd = target.selectionEnd ?? selectionStart;
    const beforeCursor = imagePrompt.slice(0, selectionStart);
    const match = beforeCursor.match(/@([^\s@]*)$/);
    const prefix = match ? beforeCursor.slice(0, beforeCursor.length - match[0].length) : beforeCursor;
    const nextValue = `${prefix}${mention}${imagePrompt.slice(selectionEnd)}`;
    const nextCursor = `${prefix}${mention}`.length;
    pushStudioUndo();
    commitImagePromptValue(nextValue);
    setMentionedReferenceKeys((keys) => (keys.includes(key) ? keys : [...keys, key]));
    setPromptMentionOpen(false);
    window.setTimeout(() => {
      target.focus();
      target.setSelectionRange(nextCursor, nextCursor);
    }, 0);
  }

  async function updateVideoFrameSlot(slot: 'first' | 'last', event: ChangeEvent<HTMLInputElement>) {
    const file = Array.from(event.target.files ?? []).find(isImageFile) ?? null;
    event.target.value = '';
    if (!file) {
      pushToast({ tone: 'info', title: `未选择${slot === 'first' ? '首帧' : '尾帧'}` });
      return;
    }
    const role = slot === 'first' ? 'first_frame' : 'last_frame';
    let record: PersistedVideoReferenceAsset;
    try {
      record = await saveVideoReferenceAsset(file, role);
    } catch (error) {
      pushToast({ tone: 'error', title: `${slot === 'first' ? '首帧' : '尾帧'}保存失败`, detail: errorMessage(error) });
      return;
    }
    pushStudioUndo();
    if (slot === 'first') {
      setVideoFirstFrame(file);
    } else {
      setVideoLastFrame(file);
    }
    commitVideoReferenceRecords((current) => [record, ...current.filter((item) => item.role !== role)]);
    pushToast({
      tone: 'success',
      title: `${slot === 'first' ? '首帧' : '尾帧'}已记录`,
      detail: file.name,
    });
  }

  function clearVideoFrameSlot(slot: 'first' | 'last') {
    pushStudioUndo();
    if (slot === 'first') {
      setVideoFirstFrame(null);
    } else {
      setVideoLastFrame(null);
    }
    const role = slot === 'first' ? 'first_frame' : 'last_frame';
    commitVideoReferenceRecords((current) => current.filter((item) => item.role !== role));
  }

  async function addVideoReferenceFiles(role: VideoReferenceFile['role'], files: File[]) {
    const filtered = files.filter((file) => (
      role === 'reference_image'
        ? isImageFile(file)
        : role === 'reference_video'
          ? isVideoFile(file)
          : isAudioFile(file)
    ));
    if (!filtered.length) {
      pushToast({ tone: 'info', title: `未选择${videoReferenceRoleLabel(role)}` });
      return;
    }
    const currentByRole = videoReferenceFilesByRole(videoReferenceFiles, role);
    const roleLimit = role === 'reference_image'
      ? activeVideoMediaLimits.images ?? 0
      : role === 'reference_video'
        ? activeVideoMediaLimits.videos ?? 0
        : activeVideoMediaLimits.audios ?? 0;
    const roleRemaining = Math.max(0, roleLimit - currentByRole.length);
    const totalLimit = activeVideoMediaLimits.total ?? (
      (activeVideoMediaLimits.images ?? 0) +
      (activeVideoMediaLimits.videos ?? 0) +
      (activeVideoMediaLimits.audios ?? 0)
    );
    const relevantCurrent = videoReferenceFilesWithinLimits(videoReferenceFiles, videoConfigV2.operation, activeVideoMediaLimits);
    const totalRemaining = Math.max(0, totalLimit - relevantCurrent.length);
    const currentIds = new Set(videoReferenceFiles.map((item) => item.id));
    const acceptedFiles = filtered
      .filter((file) => !currentIds.has(`${role}-${fileKey(file)}`))
      .slice(0, Math.min(roleRemaining, totalRemaining));
    if (!acceptedFiles.length) {
      pushToast({ tone: 'info', title: `${videoReferenceRoleLabel(role)}已达到当前模型上限` });
      return;
    }
    try {
      const records = await Promise.all(acceptedFiles.map((file) => saveVideoReferenceAsset(file, role)));
      const accepted = acceptedFiles.map((file) => createVideoReferenceFile(file, role));
      pushStudioUndo();
      setVideoReferenceFiles((current) => [...current, ...accepted.filter((item) => !current.some((existing) => existing.id === item.id))]);
      commitVideoReferenceRecords((current) => [...current, ...records.filter((record) => !current.some((existing) => existing.id === record.id))]);
    } catch (error) {
      pushToast({ tone: 'error', title: `${videoReferenceRoleLabel(role)}保存失败`, detail: errorMessage(error) });
    }
  }

  function updateVideoReferenceFiles(role: VideoReferenceFile['role'], event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    void addVideoReferenceFiles(role, files);
  }

  function removeVideoReferenceFile(id: string) {
    pushStudioUndo();
    setVideoReferenceFiles((files) => files.filter((file) => file.id !== id));
    commitVideoReferenceRecords((records) => records.filter((record) => record.id !== id));
  }

  function validateImageProvider(provider?: ImageProviderConfig) {
    if (!provider) {
      return '请先在画布 API 设置节点里配置图片供应商。';
    }
    if (!provider.baseUrl.trim() || !provider.apiKey.trim() || !provider.model.trim()) {
      return '请先填写图片 API 的 Base URL、API Key 和模型。';
    }
    return undefined;
  }

  function validateVideoProvider(provider?: VideoProviderConfig) {
    const issue = videoProviderConfigurationIssue(provider);
    if (!issue && provider && (provider.model.trim() || videoModel.trim())) return undefined;
    if (!provider) return '请先在 API 设置中配置 VEO3、Seedance 2.0、可灵或 Grok 视频服务。';
    if (!provider.model.trim() && !videoModel.trim()) return `请先填写${activeVideoFamilyDefinition?.label ?? '视频'}模型名。`;
    if (issue === 'Google Vertex AI project ID is required.') return 'Google Vertex AI 模式需要填写 Project ID。';
    if (issue === 'Google GenAI API Key is required.') return 'Google GenAI 模式需要填写 API Key。';
    if (issue === 'Kling API Key is required.') return '可灵 API 2.0 需要填写 API Key。';
    if (issue === 'Kling Access Key is required.') return '可灵官方接口需要填写 Access Key。';
    if (issue === 'Kling Secret Key is required.') return '可灵官方接口需要在 API 设置中填写 Secret Key。';
    if (issue === 'xAI API Key is required.') return 'xAI 官方接口需要填写 API Key。';
    if (issue === 'Video provider Base URL is required.') return '当前视频服务需要填写 Base URL。';
    if (issue === 'Video provider API Key is required.') return '当前视频服务需要填写 API Key。';
    return issue;
  }

  function validateTextProvider(provider?: ProviderConfig) {
    return textProviderConnectionIssue(provider);
  }

  async function testActiveImageProvider() {
    const provider = activeImageProvider;
    const validation = validateImageProvider(provider);
    if (validation || !provider) {
      pushToast({ tone: 'error', title: '图片 API 配置不完整', detail: validation });
      return;
    }

    let requestReferenceImages: NonNullable<GenerateImageInput['referenceImages']> = [];
    try {
      requestReferenceImages = referenceImages.length ? await readImageProviderTestReferenceImages(referenceImages) : [];
    } catch (error) {
      const message = `参考图读取失败：${errorMessage(error)}`;
      updateImageProvider(provider.id, { status: 'error', error: message, lastCheckedAt: new Date().toISOString() });
      pushToast({ tone: 'error', title: '带参考图图片测试失败', detail: message });
      return;
    }

    const withReferenceImages = requestReferenceImages.length > 0;
    updateImageProvider(provider.id, { status: 'loading', error: undefined });
    const result = await testImageProvider(provider, {
      referenceImages: withReferenceImages ? requestReferenceImages : undefined,
    });
    updateImageProvider(provider.id, {
      status: result.ok ? 'success' : 'error',
      error: result.ok ? undefined : result.error,
      lastCheckedAt: new Date().toISOString(),
      model: result.model ?? provider.model,
    });
    pushToast({
      tone: result.ok ? 'success' : 'error',
      title: result.ok ? (withReferenceImages ? '带参考图图片连接成功' : '图片 API 连接成功') : (withReferenceImages ? '带参考图图片连接失败' : '图片 API 连接失败'),
      detail: result.ok
        ? (withReferenceImages
          ? `已真实发送 ${requestReferenceImages.length} 张参考图并生成一张测试图，随后丢弃测试图。`
          : '已真实生成一张测试图并丢弃，接口、密钥和额度可用。')
        : result.error,
    });
  }

  async function testActiveTextProvider() {
    const provider = activeTextProvider;
    const validation = textProviderConfigIssue(provider);
    if (validation || !provider) {
      if (provider) {
        setTextProviderStatus(provider.id, 'error', validation);
      }
      setAgentConnectionTestDetail(undefined);
      pushToast({ tone: 'error', title: '文本 API 不可用', detail: validation });
      return;
    }

    let requestImages: LLMImageAttachment[] = [];
    try {
      requestImages = referenceImages.length ? await readAssistantReferenceImages(referenceImages) : [];
    } catch (error) {
      const message = `参考图读取失败：${errorMessage(error)}`;
      setTextProviderStatus(provider.id, 'error', message);
      setAgentConnectionTestDetail(undefined);
      pushToast({ tone: 'error', title: '带参考图测试失败', detail: message });
      return;
    }

    const withReferenceImages = requestImages.length > 0;
    setTextProviderStatus(provider.id, 'loading');
    setAgentConnectionTestDetail(undefined);
    const result = await callLLM({
      provider: provider.providerType,
      baseUrl: provider.baseUrl,
      apiKey: provider.apiKey,
      model: provider.model,
      messages: [
        {
          role: 'user',
          content: withReferenceImages
            ? `Agent 连接测试：请只回答“已收到 ${requestImages.length} 张参考图”。不要输出图片分析。`
            : 'ping',
          ...(withReferenceImages ? { images: requestImages } : {}),
        },
      ],
      temperature: 0,
      maxTokens: withReferenceImages ? 80 : 16,
      timeoutMs: withReferenceImages ? STUDIO_AGENT_WITH_IMAGES_TIMEOUT_MS : STUDIO_TEXT_TEST_TIMEOUT_MS,
    }).catch((error) => ({
      ok: false as const,
      error: errorMessage(error),
    }));
    const normalizedError = result.ok ? undefined : normalizeAgentRequestError(result.error, withReferenceImages);
    const successDetail = withReferenceImages
      ? `${textProviderLabel(provider)} 已通过 ${requestImages.length} 张参考图真实测试。`
      : `${textProviderLabel(provider)} 文本连接测试通过。`;
    setTextProviderStatus(provider.id, result.ok ? 'success' : 'error', normalizedError);
    setAgentConnectionTestDetail(result.ok ? successDetail : undefined);
    addAssistantMessage(
      'assistant',
      result.ok
        ? (withReferenceImages ? `带参考图连接测试成功：已真实发送 ${requestImages.length} 张参考图。` : '文本连接测试成功。')
        : normalizedError ?? 'Agent 连接测试失败。',
      result.ok ? 'normal' : 'error',
    );
    pushToast({
      tone: result.ok ? 'success' : 'error',
      title: result.ok
        ? (withReferenceImages ? '带参考图 Agent 连接成功' : '文本 API 连接成功')
        : (withReferenceImages ? '带参考图 Agent 连接失败' : '文本 API 连接失败'),
      detail: result.ok ? successDetail : normalizedError,
    });
  }

  function canvasReferenceContext() {
    if (!canvasNodes.length) {
      return '当前画布暂无节点。';
    }
    return canvasNodes.slice(0, 16).map((node, index) => [
      `${index + 1}. ${node.title || node.type}`,
      `类型：${node.type}`,
      node.prompt ? `Prompt：${truncateText(node.prompt, 240)}` : '',
      node.textOutput ? `输出：${truncateText(node.textOutput, 240)}` : '',
    ].filter(Boolean).join('\n')).join('\n\n');
  }

  function knowledgeReferenceContext(task: string, taskType: AgentTaskType = agentTaskType) {
    const domainTag = agentDomainTag(taskType);
    let results = searchKnowledge({
      projectId: currentProjectId,
      keyword: task,
      tags: [domainTag],
      type: 'all',
      limit: 6,
    });
    if (!results.length) {
      results = searchKnowledge({
        projectId: currentProjectId,
        keyword: task,
        type: 'all',
        limit: 6,
      });
    }
    if (!results.length) {
      return '未检索到匹配知识。请基于当前任务输出，并说明建议补充哪些知识库资料。';
    }
    return results.map((result, index) => [
      `${index + 1}. ${result.record.title}`,
      `类型：${result.record.type}`,
      result.record.tags.length ? `标签：${result.record.tags.join(', ')}` : '',
      result.record.summary ? `摘要：${truncateText(result.record.summary, 260)}` : '',
      `内容：${truncateText(result.record.content, 520)}`,
    ].filter(Boolean).join('\n')).join('\n\n');
  }

  function agentReferenceContext(
    task: string,
    referenceSource: AgentReferenceSource = agentReferenceSource,
    taskType: AgentTaskType = agentTaskType,
  ) {
    switch (referenceSource) {
      case 'canvas':
        return canvasReferenceContext();
      case 'knowledge':
        return knowledgeReferenceContext(task, taskType);
      case 'none':
        return '不附加额外上下文。';
      case 'task':
      default:
        return '仅使用当前任务描述。';
    }
  }

  function cancelKnowledgePromptComposer() {
    if (!knowledgePromptLoading) {
      return;
    }
    knowledgePromptAbortRef.current?.abort();
    pushToast({ tone: 'info', title: '已取消知识库提示词生成' });
  }

  async function runKnowledgePromptComposer(options?: { productContextOverride?: ProductContext }) {
    if (knowledgePromptLoading) {
      return;
    }

    const provider = activeTextProvider;
    const validation = textProviderConnectionIssue(provider);
    const prompt = imagePrompt.trim() || (referenceImages.length ? '根据参考图生成产品商业视觉海报提示词' : '');
    if (!prompt) {
      pushToast({ tone: 'info', title: '请先输入图片需求或上传产品参考图' });
      return;
    }
    if (validation || !provider) {
      pushToast({ tone: 'error', title: '无法生成提示词', detail: validation });
      return;
    }

    let requestImages: LLMImageAttachment[] = [];
    try {
      requestImages = referenceImages.length && !options?.productContextOverride
        ? await readAssistantReferenceImages(referenceImages)
        : [];
    } catch (error) {
      const message = errorMessage(error);
      pushToast({ tone: 'error', title: '参考图读取失败', detail: message });
      addAssistantMessage('assistant', `参考图读取失败：${message}`, 'error');
      return;
    }

    const controller = new AbortController();
    knowledgePromptAbortRef.current = controller;
    setKnowledgePromptLoading(true);
    setKnowledgePromptStage('analyzing');
    setKnowledgePromptStartedAt(performance.now());
    setKnowledgePromptElapsedMs(0);
    setKnowledgePromptResult(undefined);
    setKnowledgeProductContextDraft(options?.productContextOverride);
    setKnowledgeProductContextEditing(false);
    setKnowledgeReviewOpen(false);
    setTextProviderStatus(provider.id, 'loading');
    try {
      const result = await composeImagePromptWithKnowledge({
        projectId: currentProjectId,
        userPrompt: prompt,
        taskType: agentTaskType,
        aspectRatio: imageRatio,
        imageSize: imageResolution,
        referenceImageNames: referenceImages.map((file) => file.name),
        referenceImages: requestImages,
        productContextOverride: options?.productContextOverride,
        provider,
        maxSources: 3,
        signal: controller.signal,
        onStage: setKnowledgePromptStage,
      });
      if (controller.signal.aborted) {
        setTextProviderStatus(provider.id, 'idle');
        addAssistantMessage('assistant', '已取消知识库提示词生成。');
        return;
      }
      setKnowledgePromptResult(result);
      setKnowledgeProductContextDraft(result.productContext);
      if (result.ok) {
        setKnowledgeReviewOpen(true);
      }
      setTextProviderStatus(provider.id, result.ok ? 'success' : 'error', result.ok ? undefined : result.error);
      if (result.ok) {
        const productDetail = productContextStatusText(result.productContext);
        pushToast({ tone: 'success', title: '知识库提示词已生成', detail: `${productDetail}；检索 ${result.scannedCount} 条目录，选中 ${result.selectedCount} 条资料。` });
        addAssistantMessage('assistant', `${productDetail}。已检索 ${result.scannedCount} 条知识目录，选中 ${result.selectedCount} 条资料用于生成图片提示词。请在中间审核面板确认后应用。`);
        return;
      }
      pushToast({ tone: 'error', title: '知识库提示词生成失败', detail: result.error });
      addAssistantMessage('assistant', result.error ?? '知识库提示词生成失败。', 'error');
    } catch (error) {
      if (controller.signal.aborted) {
        setTextProviderStatus(provider.id, 'idle');
        addAssistantMessage('assistant', '已取消知识库提示词生成。');
        return;
      }
      const message = errorMessage(error);
      setKnowledgePromptResult({
        ok: false,
        finalPrompt: '',
        structuredBrief: '',
        negativePrompt: '',
        missingInfo: [],
        sources: [],
        productContext: options?.productContextOverride,
        scannedCount: 0,
        selectedCount: 0,
        error: message,
      });
      setTextProviderStatus(provider.id, 'error', message);
      pushToast({ tone: 'error', title: '知识库提示词生成失败', detail: message });
      addAssistantMessage('assistant', message, 'error');
    } finally {
      if (knowledgePromptAbortRef.current === controller) {
        knowledgePromptAbortRef.current = null;
      }
      setKnowledgePromptLoading(false);
      setKnowledgePromptStartedAt(null);
    }
  }

  function applyKnowledgePrompt() {
    const finalPrompt = knowledgePromptResult?.finalPrompt.trim();
    if (!knowledgePromptResult?.ok || !finalPrompt) {
      return;
    }
    pushStudioUndo();
    updateImagePromptValue(finalPrompt);
    setKnowledgeReviewOpen(false);
    pushToast({ tone: 'success', title: '已应用到图片提示词' });
    window.setTimeout(() => imagePromptRef.current?.focus(), 0);
  }

  async function copyKnowledgePrompt() {
    const finalPrompt = knowledgePromptResult?.finalPrompt.trim();
    if (!knowledgePromptResult?.ok || !finalPrompt) {
      pushToast({ tone: 'info', title: '没有可复制的提示词' });
      return;
    }

    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(finalPrompt);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = finalPrompt;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      pushToast({ tone: 'success', title: '提示词已复制' });
    } catch (error) {
      pushToast({ tone: 'error', title: '复制失败', detail: errorMessage(error) });
    }
  }

  async function runImageGeneration(options: ImageGenerationRunOptions = {}) {
    if (imageSubmittingRef.current) {
      return;
    }

    const provider = activeImageProvider;
    const validation = validateImageProvider(provider);
    const prompt = (options.prompt ?? imagePrompt).trim();
    if (!prompt) {
      pushToast({ tone: 'info', title: '请输入提示词' });
      return;
    }
    if (validation || !provider) {
      pushToast({ tone: 'error', title: '无法开始生成', detail: validation });
      return;
    }

    const count = Math.max(1, Math.min(4, options.count ?? (Number(imageCount) || 1)));
    const ratio = options.ratio ?? imageRatio;
    const size = imageSize(options.resolution ?? imageResolution);
    const aspectRatio = imageAspectRatio(ratio);
    const targetDimensions = resolveImageGenerationDimensions(aspectRatio, size);
    const providerLabel = imageProviderLabel(provider);
    const requestStartedAt = new Date().toISOString();
    const referenceImagesSnapshot = [...referenceImages];
    const pendingResults = Array.from({ length: count }, (_, index) => ({
      id: createId(`image-pending-${index}`),
      prompt,
      ratio,
      resolution: size,
      providerLabel,
      model: provider.model,
      startedAt: requestStartedAt,
      pending: true as const,
      pendingIndex: index + 1,
      pendingTotal: count,
    }));
    const pendingIds = new Set(pendingResults.map((result) => result.id));

    imageSubmittingRef.current = true;
    setImageSubmitting(true);
    setImageLoadingTick(0);
    updateImageProvider(provider.id, { status: 'loading', error: undefined, model: provider.model });
    setPendingImageResults((current) => [...pendingResults, ...current]);
    window.setTimeout(() => {
      imageSubmittingRef.current = false;
      setImageSubmitting(false);
    }, 0);

    void (async () => {
    try {
      const result = await generateImagesByCount(provider, {
        prompt,
        model: provider.model,
        aspectRatio,
        imageSize: size,
        targetDimensions,
        count,
        referenceImages: await readReferenceImages(referenceImagesSnapshot),
      });

      const createdAt = new Date().toISOString();

      if (!result.ok) {
        pushToast({ tone: 'error', title: '图片生成失败', detail: result.error });
        updateImageProvider(provider.id, {
          status: 'error',
          error: result.error ?? '图片生成失败',
          lastCheckedAt: new Date().toISOString(),
          model: result.model ?? provider.model,
        });
        pushStudioUndo();
        setImageResults((current) => [{
          id: createId('image-error'),
          prompt,
          ratio,
          resolution: size,
          providerLabel,
          model: result.model ?? provider.model,
          createdAt,
          startedAt: requestStartedAt,
          durationMs: Date.parse(createdAt) - Date.parse(requestStartedAt),
          error: result.error ?? '图片生成失败',
        }, ...current.filter((item) => item.id !== options.replaceResultId)]);
        return;
      }

      const images = result.images?.length
        ? result.images
        : result.imageDataUrl
          ? [{ dataUrl: result.imageDataUrl, mimeType: result.mimeType ?? 'image/png' }]
          : [];
      if (!images.length) {
        throw new Error('图片 API 没有返回可展示的图片。');
      }

      const completedModel = result.model ?? provider.model;

      const storedResults = await Promise.all(images.map(async (image, index) => {
        const asset = await ensureStoredStudioImageAsset(image, createdAt, index);
        return imageResultWithAssetPreview({
          id: createId(`image-${index}`),
          prompt,
          ratio,
          resolution: size,
          providerLabel,
          model: completedModel,
          createdAt,
          startedAt: requestStartedAt,
          durationMs: Date.parse(createdAt) - Date.parse(requestStartedAt),
          assetId: asset.id,
          mimeType: image.mimeType,
        }, asset);
      }));

      pushStudioUndo();
      commitImageResults((current) => [
        ...storedResults,
        ...current.filter((item) => !item.error && item.id !== options.replaceResultId),
      ]);
      updateImageProvider(provider.id, {
        status: 'success',
        error: undefined,
        lastCheckedAt: new Date().toISOString(),
        model: completedModel,
      });
      const partialError = result.error?.trim();
      pushToast({
        tone: partialError ? 'info' : 'success',
        title: partialError ? '图片部分生成成功' : '图片已生成',
        detail: [
          `${providerLabel} · ${completedModel} · 调用 ${count} 次 · 返回 ${images.length} 张`,
          partialError,
        ].filter(Boolean).join(' · '),
      });
      addAssistantMessage(
        'assistant',
        `图片生成完成：${ratio}，${size}，调用 ${count} 次，返回 ${images.length} 张。${partialError ? `\n部分失败：${partialError}` : ''}`,
      );
    } catch (error) {
      const message = errorMessage(error);
      pushToast({ tone: 'error', title: '图片生成失败', detail: message });
      updateImageProvider(provider.id, {
        status: 'error',
        error: message,
        lastCheckedAt: new Date().toISOString(),
        model: provider.model,
      });
      pushStudioUndo();
      setImageResults((current) => [{
        id: createId('image-error'),
        prompt,
        ratio,
        resolution: size,
        providerLabel,
        model: provider.model,
        createdAt: new Date().toISOString(),
        startedAt: requestStartedAt,
        durationMs: Date.now() - Date.parse(requestStartedAt),
        error: message,
      }, ...current.filter((item) => item.id !== options.replaceResultId)]);
    } finally {
      setPendingImageResults((current) => current.filter((item) => !pendingIds.has(item.id)));
    }
    })();
  }

  async function videoMediaFromCurrentReferences(operation: VideoGenerationOperation): Promise<CanvasVideoMediaInput[]> {
    if (operation === 'text-to-video') {
      return [];
    }
    if (operation === 'image-to-video') {
      if (!videoFirstFrame || !isImageFile(videoFirstFrame)) return [];
      return [{
        kind: 'image',
        url: await fileToDataUrl(videoFirstFrame),
        role: 'first_frame',
        name: videoFirstFrame.name,
        mimeType: videoFirstFrame.type || 'image/png',
      }];
    }
    if (operation === 'first-last-frame') {
      const frameFiles = [
        { file: videoFirstFrame, role: 'first_frame' as const },
        { file: videoLastFrame, role: 'last_frame' as const },
      ].filter((item): item is { file: File; role: Extract<VideoReferenceRole, 'first_frame' | 'last_frame'> } => (
        Boolean(item.file && isImageFile(item.file))
      ));
      return Promise.all(frameFiles.map(async ({ file, role }) => ({
        kind: 'image' as const,
        url: await fileToDataUrl(file),
        role,
        name: file.name,
        mimeType: file.type || 'image/png',
      })));
    }
    const totalLimit = activeVideoMediaLimits.total ?? (
      (activeVideoMediaLimits.images ?? 0) +
      (activeVideoMediaLimits.videos ?? 0) +
      (activeVideoMediaLimits.audios ?? 0)
    );
    const selected = videoReferenceFilesWithinLimits(videoReferenceFiles, operation, activeVideoMediaLimits)
      .slice(0, totalLimit || undefined);
    return Promise.all(selected.map(async ({ file, role }) => {
      const kind = role === 'reference_video' ? 'video' as const : role === 'reference_audio' ? 'audio' as const : 'image' as const;
      const requestRole: VideoReferenceRole = kind === 'video' && ['video-edit', 'video-extend', 'motion-control', 'lip-sync'].includes(operation)
        ? 'source_video'
        : kind === 'audio' && operation === 'lip-sync'
          ? 'source_audio'
          : role;
      return {
        kind,
        url: await fileToDataUrl(file),
        role: requestRole,
        name: file.name,
        mimeType: file.type || (kind === 'video' ? 'video/mp4' : kind === 'audio' ? 'audio/mpeg' : 'image/png'),
      };
    }));
  }

  async function runVideoGeneration(options: Partial<Pick<VideoResult, 'prompt' | 'duration' | 'aspect' | 'resolution' | 'model' | 'referenceMode' | 'operation'>> = {}) {
    if (videoSubmitting) {
      return;
    }

    const provider = activeVideoProvider;
    const validation = validateVideoProvider(provider);
    const promptSource = (options.prompt ?? videoPrompt).trim();
    const prompt = options.prompt === undefined
      ? composeStudioVideoPrompt(promptSource, videoStylePresetId)
      : promptSource;
    if (validation || !provider) {
      pushToast({ tone: 'error', title: '无法开始视频生成', detail: validation });
      return;
    }

    const currentConfig = buildStudioVideoGenerationConfig();
    const currentVideo = currentConfig.video ?? videoConfigV2;
    const requestedOperation = options.operation ?? (
      options.referenceMode ? videoOperationFromLegacyReferenceMode(options.referenceMode) : currentVideo.operation
    );
    const requestedModel = (options.model ?? videoModel).trim() || provider.model;
    const requestedVariant = getVideoModelVariantDefinition(
      provider.family ?? inferVideoModelFamily(requestedModel) ?? 'seedance2',
      requestedModel,
    );
    if (requestedVariant?.availability === 'pending') {
      pushToast({ tone: 'info', title: '该版本尚未开放 API', detail: requestedVariant.availabilityNote });
      return;
    }
    const requestVideo = normalizeVideoGenerationConfigV2({
      ...currentVideo,
      variant: requestedModel,
      operation: requestedOperation,
      durationSeconds: parseVideoDurationSeconds(options.duration ?? videoDuration),
      aspectRatio: normalizeStudioVideoAspect(options.aspect ?? videoAspect),
      resolution: options.resolution ?? videoResolution,
    }, {
      ...currentConfig,
      model: requestedModel,
    });
    if (!requestVideo) {
      pushToast({ tone: 'error', title: '无法开始视频生成', detail: `当前模型不受支持：${requestedModel}` });
      return;
    }
    const media = await videoMediaFromCurrentReferences(requestVideo.operation);
    const inputValidation = validateVideoGenerationInputs(requestVideo, {
      images: media.filter((item) => item.kind === 'image').length,
      videos: media.filter((item) => item.kind === 'video').length,
      audios: media.filter((item) => item.kind === 'audio').length,
    });
    if (!inputValidation.ok) {
      pushToast({ tone: 'error', title: '视频输入不完整', detail: inputValidation.errors.join(' ') });
      return;
    }
    if (!prompt && requestVideo.operation === 'text-to-video') {
      pushToast({ tone: 'info', title: '文生视频需要提示词' });
      return;
    }
    const requestReferenceMode = legacyReferenceModeFromVideoOperation(requestVideo.operation);
    const requestDuration = videoDurationLabel(requestVideo.durationSeconds);
    const requestAspect = requestVideo.aspectRatio;
    const requestResolution = requestVideo.resolution ?? videoResolution;
    const model = requestVideo.variant;
    const providerLabel = videoProviderLabel(provider);
    const requestStartedAt = new Date().toISOString();
    const studioTaskId = createId('video-task');
    const abortController = new AbortController();

    pushStudioUndo();
    activeVideoTaskIdRef.current = studioTaskId;
    videoGenerationAbortRef.current = abortController;
    setVideoSubmitting(true);
    setVideoBottomTab('queue');
    setVideoDockCollapsed(false);
    commitVideoTasks((current) => [{
      id: studioTaskId,
      status: 'running',
      prompt,
      duration: requestDuration,
      aspect: requestAspect,
      resolution: requestResolution,
      referenceMode: requestReferenceMode,
      operation: requestVideo.operation,
      providerLabel,
      model,
      createdAt: requestStartedAt,
    }, ...current]);
    setVideoDraft({
      id: studioTaskId,
      prompt,
      duration: requestDuration,
      aspect: requestAspect,
      resolution: requestResolution,
      referenceMode: requestReferenceMode,
      operation: requestVideo.operation,
    });
    updateVideoProvider(provider.id, { status: 'loading', error: undefined, model });

    try {
      const result = await generateVideo(provider, {
        prompt,
        model,
        seed: requestVideo.seed,
        operation: requestVideo.operation,
        durationSeconds: requestVideo.durationSeconds,
        aspectRatio: requestAspect,
        resolution: requestResolution,
        qualityMode: requestVideo.qualityMode,
        referenceMode: requestReferenceMode,
        media,
        options: {
          watermark: requestVideo.watermark,
          generateAudio: requestVideo.generateAudio,
          cameraFixed: requestVideo.cameraFixed,
          enhancePrompt: requestVideo.enhancePrompt,
          upsample: false,
          webSearch: requestVideo.webSearch,
          negativePrompt: requestVideo.negativePrompt,
          modelOptions: requestVideo.modelOptions,
        },
      }, {
        signal: abortController.signal,
        projectId: currentProjectId,
        nodeId: 'generation-studio-video',
        onJobUpdate: (job) => {
          commitVideoTasks((current) => {
            const task = current.find((item) => item.id === studioTaskId);
            if (!task || task.sidecarJobId === job.id) return current;
            return current.map((item) => item.id === studioTaskId
              ? { ...item, sidecarJobId: job.id }
              : item);
          });
        },
      });
      const createdAt = new Date().toISOString();
      if (!result.ok || !result.videos?.length) {
        throw new Error(result.error || `${activeVideoFamilyDefinition?.label ?? '视频模型'} 没有返回可播放的视频。`);
      }

      const storedResults = await Promise.all(result.videos.map(async (video, index) => {
        const fallbackName = videoAssetName(createdAt, index, video.mimeType);
        const poster = await createStudioVideoPoster(video.dataUrl);
        const asset: ImageAssetRecord = {
          id: createAssetId('studio-video'),
          name: withVideoFileExtension(video.name, video.mimeType, fallbackName),
          mimeType: video.mimeType || 'video/mp4',
          dataUrl: video.dataUrl,
          sourceUrl: video.url,
          sourceProviderId: provider.id,
          sourceModel: model,
          sourceTaskId: result.taskId,
          createdAt,
          thumbnailDataUrl: poster?.dataUrl,
          thumbnailWidth: poster?.width,
          thumbnailHeight: poster?.height,
          thumbnailMimeType: poster?.mimeType,
          thumbnailGeneratedAt: poster ? createdAt : undefined,
          previewDataUrl: poster?.dataUrl,
          previewWidth: poster?.width,
          previewHeight: poster?.height,
          previewGeneratedAt: poster ? createdAt : undefined,
        };
        await saveImageAsset(asset);
        return {
          id: createId(`video-${index}`),
          taskId: studioTaskId,
          prompt,
          duration: requestDuration,
          aspect: requestAspect,
          resolution: requestResolution,
          referenceMode: requestReferenceMode,
          operation: requestVideo.operation,
          providerLabel,
          model,
          createdAt,
          startedAt: requestStartedAt,
          durationMs: Date.parse(createdAt) - Date.parse(requestStartedAt),
          assetId: asset.id,
          dataUrl: asset.dataUrl,
          posterDataUrl: poster?.dataUrl,
          mimeType: asset.mimeType,
        } satisfies VideoResult;
      }));

      commitVideoResults((current) => [...storedResults, ...current.filter((item) => !item.error)]);
      commitVideoTasks((current) => current.map((task) => task.id === studioTaskId
        ? {
          ...task,
          status: 'completed',
          finishedAt: createdAt,
          durationMs: Date.parse(createdAt) - Date.parse(requestStartedAt),
          resultIds: storedResults.map((item) => item.id),
          error: undefined,
        }
        : task));
      updateVideoProvider(provider.id, {
        status: 'success',
        error: undefined,
        lastCheckedAt: new Date().toISOString(),
        model,
      });
      pushToast({
        tone: 'success',
        title: `${activeVideoFamilyDefinition?.label ?? '视频'} 已生成`,
        detail: `${providerLabel} · ${model} · 返回 ${storedResults.length} 条视频`,
      });
      addAssistantMessage('assistant', `${activeVideoFamilyDefinition?.label ?? '视频'} 生成完成：${requestDuration}，${requestAspect}，${requestResolution}，返回 ${storedResults.length} 条。`);
    } catch (error) {
      if (isAbortError(error)) {
        const cancelledAt = new Date().toISOString();
        commitVideoTasks((current) => current.map((task) => task.id === studioTaskId
          ? {
            ...task,
            status: 'cancelled',
            finishedAt: cancelledAt,
            durationMs: Date.parse(cancelledAt) - Date.parse(requestStartedAt),
            error: undefined,
          }
          : task));
        updateVideoProvider(provider.id, { status: 'idle', error: undefined, model });
        pushToast({ tone: 'info', title: '视频生成已取消' });
        return;
      }
      const message = errorMessage(error);
      const failedAt = new Date().toISOString();
      updateVideoProvider(provider.id, {
        status: 'error',
        error: message,
        lastCheckedAt: new Date().toISOString(),
        model,
      });
      commitVideoTasks((current) => current.map((task) => task.id === studioTaskId
        ? {
          ...task,
          status: 'failed',
          finishedAt: failedAt,
          durationMs: Date.parse(failedAt) - Date.parse(requestStartedAt),
          error: message,
        }
        : task));
      pushToast({ tone: 'error', title: `${activeVideoFamilyDefinition?.label ?? '视频'} 生成失败`, detail: message });
    } finally {
      if (activeVideoTaskIdRef.current === studioTaskId) {
        activeVideoTaskIdRef.current = null;
        videoGenerationAbortRef.current = null;
      }
      setVideoDraft(undefined);
      setVideoSubmitting(false);
    }
  }

  function cancelActiveVideoGeneration() {
    const activeTaskId = activeVideoTaskIdRef.current;
    if (!activeTaskId || !videoGenerationAbortRef.current) return;
    const activeTask = videoTasks.find((task) => task.id === activeTaskId);
    commitVideoTasks((current) => current.map((task) => task.id === activeTaskId
      ? { ...task, status: 'cancelling' }
      : task));
    if (activeTask?.sidecarJobId) {
      void cancelVideoJob(activeTask.sidecarJobId).catch(() => undefined);
    }
    videoGenerationAbortRef.current.abort();
  }

  async function testActiveVideoProvider() {
    const provider = activeVideoProvider;
    const validation = validateVideoProvider(provider);
    if (validation || !provider) {
      pushToast({ tone: 'error', title: '视频模型配置不完整', detail: validation });
      return;
    }

    updateVideoProvider(provider.id, { status: 'loading', error: undefined });
    const result = await testVideoProvider(provider);
    updateVideoProvider(provider.id, {
      status: result.ok ? 'success' : 'error',
      error: result.ok ? undefined : result.message,
      lastCheckedAt: new Date().toISOString(),
    });
    pushToast({
      tone: result.ok ? 'success' : 'error',
      title: result.ok ? `${activeVideoFamilyDefinition?.label ?? '视频'} API 可达` : `${activeVideoFamilyDefinition?.label ?? '视频'} 连接失败`,
      detail: result.message,
    });
  }

  async function runAgentPrompt(content: string, showUserMessage: boolean, options?: {
    recordUndo?: boolean;
    source?: 'primary' | 'assistant';
    taskType?: AgentTaskType;
    referenceSource?: AgentReferenceSource;
    outputMode?: AgentOutputMode;
    attachReferenceImages?: boolean;
  }) {
    const provider = activeTextProvider;
    const validation = validateTextProvider(provider);
    const prompt = content.trim();
    if (!prompt) {
      pushToast({ tone: 'info', title: '请输入 Agent 任务' });
      return;
    }
    if (options?.recordUndo !== false) {
      pushStudioUndo();
    }
    if (showUserMessage) {
      addAssistantMessage('user', prompt);
    }
    if (validation || !provider) {
      addAssistantMessage('assistant', validation ?? '文本 API 不可用。', 'error');
      pushToast({ tone: 'error', title: 'Agent 无法执行', detail: validation });
      return;
    }

    const runTaskType = options?.taskType ?? agentTaskType;
    const runReferenceSource = options?.referenceSource ?? agentReferenceSource;
    const runOutputMode = options?.outputMode ?? agentOutputMode;
    const runSource = options?.source ?? 'assistant';
    const shouldAttachReferenceImages = referenceImages.length > 0 && shouldAttachStudioReferenceImages(prompt, options?.attachReferenceImages);

    let requestImages: LLMImageAttachment[] = [];
    try {
      requestImages = shouldAttachReferenceImages ? await readAssistantReferenceImages(referenceImages) : [];
    } catch (error) {
      const message = errorMessage(error);
      addAssistantMessage('assistant', `参考图读取失败：${message}`, 'error');
      pushToast({ tone: 'error', title: '参考图读取失败', detail: message });
      return;
    }

    setAgentLoading(true);
    setTextProviderStatus(provider.id, 'loading');
    const recentMessages = assistantHistoryForToday(assistantMessages);
    const referenceContext = truncateText(
      agentReferenceContext(prompt, runReferenceSource, runTaskType),
      STUDIO_AGENT_REFERENCE_CONTEXT_MAX_LENGTH,
    );
    const timeoutMs = studioAgentTimeoutMs(requestImages.length, recentMessages.length);

    const requestStartedAt = new Date().toISOString();
    const result = await callStudioAgentWithRetry({
      provider: provider.providerType,
      baseUrl: provider.baseUrl,
      apiKey: provider.apiKey,
      model: provider.model,
      messages: [
        {
          role: 'system',
          content:
            '你是 AI 创作工作台中的创意任务 Agent。你服务两类任务：电商图方案和 AIGC 视频分镜。请给出结构化、可执行、适合后续转成画布节点的结果；不要声称使用了没有提供的工具或资料。',
        },
        ...recentMessages,
        {
          role: 'user',
          content: [
            `当前板块：${activeMode.label}`,
            `任务类型：${agentTaskTypeLabel(runTaskType)}`,
            `参考来源：${agentReferenceLabel(runReferenceSource)}`,
            `输出形式：${agentOutputLabel(runOutputMode)}`,
            `输出要求：${agentOutputInstruction(runOutputMode)}`,
            `参考内容：\n${referenceContext}`,
            requestImages.length
              ? `随消息附加参考图：${requestImages.map((image, index) => `${index + 1}. ${image.name || '参考图'}`).join('、')}`
              : '随消息附加参考图：无',
            `任务：${prompt}`,
          ].join('\n'),
          ...(requestImages.length ? { images: requestImages } : {}),
        },
      ],
      temperature: 0.35,
      maxTokens: 900,
      timeoutMs,
    });

    const normalizedError = result.ok ? undefined : normalizeAgentRequestError(result.error, requestImages.length > 0);
    setAgentLoading(false);
    setTextProviderStatus(provider.id, result.ok ? 'success' : 'error', normalizedError);
    const agentResponseText = result.ok ? result.content || '模型已返回空内容。' : undefined;
    const agentErrorText = result.ok ? undefined : normalizedError || '调用失败。';
    if (mode === 'agent') {
      const run: StudioAgentRun = {
        id: createId('agent-run'),
        task: prompt,
        taskType: runTaskType,
        referenceSource: runReferenceSource,
        outputMode: runOutputMode,
        providerLabel: textProviderLabel(provider),
        model: provider.model,
        createdAt: requestStartedAt,
        status: result.ok ? 'success' : 'error',
        source: runSource,
        content: agentResponseText,
        error: agentErrorText,
        referenceImageKeys: referenceImages.map(fileKey),
        referenceImageNames: referenceImages.map((file) => file.name),
      };
      commitAgentRuns((current) => [run, ...current]);
      setSelectedAgentRunId(run.id);
    }
    if (result.ok) {
      addAssistantMessage('assistant', agentResponseText || '模型已返回空内容。');
      pushToast({ tone: 'success', title: 'Agent 已返回结果', detail: `${textProviderLabel(provider)} · ${provider.model}` });
      return;
    }

    addAssistantMessage('assistant', agentErrorText || '调用失败。', 'error');
    pushToast({ tone: 'error', title: 'Agent 调用失败', detail: agentErrorText });
  }

  async function handlePrimaryAction() {
    if (mode === 'image') {
      await runImageGeneration();
      return;
    }

    if (mode === 'video') {
      await runVideoGeneration();
      return;
    }

    await runAgentPrompt(agentTask, true, {
      source: 'primary',
      taskType: agentTaskType,
      referenceSource: agentReferenceSource,
      outputMode: agentOutputMode,
    });
  }

  async function handleAssistantSend() {
    const text = assistantInput.trim() || (referenceImages.length ? '请根据当前参考图给出可执行方案。' : '');
    if (!text) {
      pushToast({ tone: 'info', title: '请输入消息' });
      return;
    }
    pushStudioUndo();
    setAssistantInput('');
    await runAgentPrompt(text, true, { recordUndo: false, source: 'assistant' });
  }

  function selectUsableTextProvider(providerId: string) {
    const provider = textProviders.find((item) => item.id === providerId);
    const issue = textProviderConnectionIssue(provider);
    if (issue) {
      pushToast({ tone: 'error', title: '模型暂不可用', detail: issue });
      return;
    }
    setActiveTextProvider(providerId);
  }

  async function openImageResult(result: ImageResult) {
    if (!hasResultImage(result)) {
      return;
    }
    if (result.dataUrl) {
      setSelectedImageResult(result);
      return;
    }

    try {
      const asset = await loadStudioImageAsset(result);
      if (!asset) {
        pushToast({ tone: 'error', title: '图片读取失败', detail: '本地图片资产不存在，可能已被浏览器清理。' });
        return;
      }
      const resultWithPreview = imageResultWithAssetPreview(result, asset);
      const fullResult = {
        ...resultWithPreview,
        dataUrl: asset.dataUrl,
        mimeType: asset.mimeType,
      };
      commitImageResults((current) => current.map((item) => (
        item.id === result.id ? resultWithPreview : item
      )));
      setSelectedImageResult(fullResult);
    } catch (error) {
      pushToast({
        tone: 'error',
        title: '图片读取失败',
        detail: errorMessage(error),
      });
    }
  }

  async function downloadImageResult(result: ImageResult) {
    try {
      const asset = result.dataUrl
        ? {
            dataUrl: result.dataUrl,
            mimeType: result.mimeType ?? 'image/png',
            name: imageAssetName(result.createdAt ?? new Date().toISOString(), 0, result.mimeType),
          }
        : await loadStudioImageAsset(result);
      if (!asset?.dataUrl) {
        pushToast({ tone: 'error', title: '下载失败', detail: '本地图片资产不存在，无法下载原图。' });
        return;
      }
      const link = document.createElement('a');
      link.href = asset.dataUrl;
      link.download = asset.name;
      link.click();
      pushToast({ tone: 'success', title: '已开始下载原图' });
    } catch (error) {
      pushToast({
        tone: 'error',
        title: '下载失败',
        detail: errorMessage(error),
      });
    }
  }

  async function addImageResultToCanvas(result: ImageResult) {
    if (!result.assetId) {
      pushToast({ tone: 'error', title: '无法加入画布', detail: '该图片没有可用的本地资产。' });
      return;
    }

    try {
      const asset = await loadStudioImageAsset(result);
      if (!asset) {
        pushToast({ tone: 'error', title: '无法加入画布', detail: '本地图片资产不存在。' });
        return;
      }
      const right = canvasNodes.length
        ? Math.max(...canvasNodes.map((node) => node.position.x + node.size.width))
        : 0;
      const node = await createImageNodeFromAsset({
        asset,
        position: { x: right + 100, y: 180 },
        prompt: result.prompt,
        deps: {
          addNode: addCanvasNode,
          saveImageAsset,
        },
      });
      selectCanvasNode(node.id);
      pushToast({ tone: 'success', title: '图片已加入画布' });
      onOpenCanvas();
    } catch (error) {
      pushToast({ tone: 'error', title: '无法加入画布', detail: errorMessage(error) });
    }
  }

  async function loadStudioVideoAsset(result: VideoResult) {
    if (result.dataUrl) {
      return {
        id: result.assetId,
        dataUrl: result.dataUrl,
        mimeType: result.mimeType ?? 'video/mp4',
        name: videoAssetName(result.createdAt ?? new Date().toISOString(), 0, result.mimeType),
      };
    }
    if (!result.assetId) {
      return undefined;
    }
    return getImageAsset(result.assetId);
  }

  async function downloadVideoResult(result: VideoResult) {
    try {
      const asset = await loadStudioVideoAsset(result);
      if (!asset?.dataUrl) {
        pushToast({ tone: 'error', title: '下载失败', detail: '本地视频资产不存在，无法下载。' });
        return;
      }
      const link = document.createElement('a');
      link.href = asset.dataUrl;
      link.download = asset.name;
      link.click();
      pushToast({ tone: 'success', title: '已开始下载视频' });
    } catch (error) {
      pushToast({ tone: 'error', title: '下载失败', detail: errorMessage(error) });
    }
  }

  async function addVideoResultToCanvas(result: VideoResult) {
    if (!result.assetId) {
      pushToast({ tone: 'error', title: '无法加入画布', detail: '该视频没有可用的本地资产。' });
      return;
    }
    const asset = await loadStudioVideoAsset(result);
    if (!asset?.dataUrl) {
      pushToast({ tone: 'error', title: '无法加入画布', detail: '本地视频资产不存在。' });
      return;
    }
    const right = canvasNodes.length
      ? Math.max(...canvasNodes.map((node) => node.position.x + node.size.width))
      : 0;
    const resultFamilyId = inferVideoModelFamily(result.model);
    const resultFamily = resultFamilyId ? getVideoModelFamilyDefinition(resultFamilyId) : undefined;
    const node = addCanvasNode('video', { x: right + 100, y: 180 }, {
      title: `${resultFamily?.label ?? result.providerLabel ?? 'AI'} 视频`,
      assetId: result.assetId,
      outputAssetIds: [result.assetId],
      displayAspectRatio: result.aspect === 'adaptive' ? '16:9' : result.aspect as CanvasGenerationConfig['aspectRatio'],
      size: studioVideoNodeSize(result.aspect),
    });
    selectCanvasNode(node.id);
    pushToast({ tone: 'success', title: '视频已加入画布' });
    onOpenCanvas();
  }

  async function deleteImageResult(result: ImageResult) {
    const nextResults = imageResults.filter((item) => item.id !== result.id);
    pushStudioUndo();
    commitImageResults(nextResults);
    if (selectedImageResult?.id === result.id) {
      setSelectedImageResult(undefined);
    }
    pushToast({ tone: 'success', title: result.error ? '记录已删除' : '图片已删除' });
  }

  async function deleteVideoResult(result: VideoResult) {
    pushStudioUndo();
    commitVideoResults((current) => current.filter((item) => item.id !== result.id));
    pushToast({ tone: 'success', title: result.error ? '记录已删除' : '视频已删除' });
  }

  async function retryVideoResult(result: VideoResult) {
    if (videoSubmitting) {
      return;
    }
    pushStudioUndo();
    setVideoPrompt(result.prompt);
    setVideoDuration(result.duration);
    setVideoAspect(result.aspect);
    setVideoResolution(result.resolution);
    setVideoModel(result.model);
    await runVideoGeneration(result);
  }

  async function retryImageResult(result: ImageResult) {
    if (imageSubmitting) {
      return;
    }

    const ratio = ratioOptions.includes(result.ratio as StudioAspectRatio)
      ? result.ratio as StudioAspectRatio
      : imageRatio;
    const resolution = imageSize(result.resolution);
    pushStudioUndo();
    commitImagePromptValue(result.prompt);
    setImageRatio(ratio);
    setImageResolution(resolution);
    setImageCount('1');
    await runImageGeneration({
      prompt: result.prompt,
      ratio,
      resolution,
      count: 1,
      replaceResultId: result.id,
    });
  }

  async function copyAgentRun(run: StudioAgentRun) {
    const text = run.status === 'error' ? run.error : run.content;
    if (!text?.trim()) {
      pushToast({ tone: 'info', title: '没有可复制的内容' });
      return;
    }

    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      pushToast({ tone: 'success', title: 'Agent 结果已复制' });
    } catch (error) {
      pushToast({ tone: 'error', title: '复制失败', detail: errorMessage(error) });
    }
  }

  function deleteAgentRun(run: StudioAgentRun) {
    const nextRuns = agentRuns.filter((item) => item.id !== run.id);
    pushStudioUndo();
    commitAgentRuns(nextRuns);
    setSelectedAgentRunId((current) => (current === run.id ? nextRuns[0]?.id : current));
    pushToast({ tone: 'success', title: 'Agent 结果已删除' });
  }

  async function retryAgentRun(run: StudioAgentRun) {
    if (agentLoading) {
      return;
    }

    pushStudioUndo();
    setAgentTask(run.task);
    setAgentTaskType(run.taskType);
    setAgentReferenceSource(run.referenceSource);
    setAgentOutputMode(run.outputMode);
    await runAgentPrompt(run.task, true, {
      recordUndo: false,
      source: 'primary',
      taskType: run.taskType,
      referenceSource: run.referenceSource,
      outputMode: run.outputMode,
    });
  }

  function latestImageContext() {
    const latest = imageResults.find(hasResultImage) ?? imageResults[0];
    return [
      `当前图片提示词：${imagePrompt || '未填写'}`,
      `当前图片模型：${activeImageProvider?.model ?? '未配置'}`,
      `当前图片供应商：${imageProviderLabel(activeImageProvider)}`,
      `出图规格：${imageRatio} / ${imageResolution} / ${imageCount} 张`,
      `参考图：${referenceImages.length ? referenceImages.map((file) => file.name).join('、') : '未上传'}`,
      `最近生成图：${latest ? `${latest.providerLabel} / ${imageModelLabel(latest.model)} / ${imageResultSpecLabel(latest)}` : '暂无'}`,
      latest?.prompt ? `最近生成提示词：${latest.prompt}` : '',
    ].filter(Boolean).join('\n');
  }

  function videoContext() {
    const latest = videoResults.find((result) => result.assetId) ?? videoResults[0];
    const currentVideo = buildStudioVideoGenerationConfig().video ?? videoConfigV2;
    const operation = currentVideo.operation;
    const imageFiles = videoReferenceFilesByRole(videoReferenceFiles, 'reference_image');
    const videoFiles = videoReferenceFilesByRole(videoReferenceFiles, 'reference_video');
    const audioFiles = videoReferenceFilesByRole(videoReferenceFiles, 'reference_audio');
    let referenceSummary = '无需输入素材';
    if (operation === 'image-to-video') {
      referenceSummary = videoFirstFrame ? `首帧：${videoFirstFrame.name}` : '首帧：未上传';
    } else if (operation === 'first-last-frame') {
      referenceSummary = [
        videoFirstFrame ? `首帧：${videoFirstFrame.name}` : '首帧：未上传',
        videoLastFrame ? `尾帧：${videoLastFrame.name}` : '尾帧：未上传',
      ].join('；');
    } else if (operation === 'reference-to-video' || operation === 'video-effect') {
      referenceSummary = `参考素材：图片 ${imageFiles.length}/${activeVideoMediaLimits.images ?? 0}，视频 ${videoFiles.length}/${activeVideoMediaLimits.videos ?? 0}，音频 ${audioFiles.length}/${activeVideoMediaLimits.audios ?? 0}`;
    } else if (operation === 'video-edit' || operation === 'video-extend') {
      referenceSummary = videoFiles[0] ? `源视频：${videoFiles[0].file.name}` : '源视频：未上传';
    } else if (operation === 'motion-control') {
      referenceSummary = `${imageFiles[0] ? `人物外观图：${imageFiles[0].file.name}` : '人物外观图：未上传'}；${videoFiles[0] ? `动作视频：${videoFiles[0].file.name}` : '动作视频：未上传'}`;
    } else if (operation === 'lip-sync') {
      referenceSummary = `${videoFiles[0] ? `源视频：${videoFiles[0].file.name}` : '源视频：未上传'}；${audioFiles[0] ? `驱动音频：${audioFiles[0].file.name}` : '驱动音频：未上传'}`;
    }
    return [
      `视频供应商：${videoProviderLabel(activeVideoProvider)}`,
      `模型家族：${activeVideoFamilyDefinition?.label ?? currentVideo.family}`,
      `视频模型：${activeVideoVariant?.label ?? videoModelLabel(currentVideo.variant)}`,
      `镜头描述：${videoPrompt || '未填写'}`,
      `规格：${currentVideo.durationSeconds}s / ${currentVideo.aspectRatio} / ${currentVideo.resolution ?? '模型默认'}`,
      `生成方式：${videoOperationLabels[operation]}`,
      referenceSummary,
      `最近视频：${latest ? `${latest.providerLabel} / ${latest.model} / ${videoOperationLabels[latest.operation ?? videoOperationFromLegacyReferenceMode(latest.referenceMode ?? 'text')]} / ${latest.duration} / ${latest.aspect}` : '暂无'}`,
    ].join('\n');
  }

  function runAssistantShortcut(id: string, content: string, options?: { attachReferenceImages?: boolean }) {
    pushStudioUndo();
    setActiveQuickActionId(id);
    void runAgentPrompt(content, true, { recordUndo: false, attachReferenceImages: options?.attachReferenceImages });
  }

  function getAssistantActions(): AssistantQuickAction[] {
    if (mode === 'image') {
      return [
        {
          id: 'image-prompt',
          label: '提示词优化',
          icon: Sparkles,
          selected: activeQuickActionId === 'image-prompt',
          run: () => runAssistantShortcut(
            'image-prompt',
            `请基于当前图片生成参数，优化为更稳定、更适合直接出图的中文提示词。只给出优化后的提示词和简短修改理由。\n\n${latestImageContext()}`,
          ),
        },
        {
          id: 'image-reference',
          label: '参考图分析',
          icon: ImageIcon,
          selected: activeQuickActionId === 'image-reference',
          run: () => runAssistantShortcut(
            'image-reference',
            `请基于当前参考图文件、最近生成图的提示词和生成参数，整理可复用的主体、构图、风格、光线和风险点。不要声称看到了像素内容，只分析已提供的上下文。\n\n${latestImageContext()}`,
            { attachReferenceImages: true },
          ),
        },
        {
          id: 'image-original',
          label: '原图创作',
          icon: BrainCircuit,
          selected: activeQuickActionId === 'image-original',
          run: () => runAssistantShortcut(
            'image-original',
            `请围绕当前图片任务给出一套原图创作方案，包含画面目标、构图、材质、光线、负面规避和可直接用于生成的提示词。\n\n${latestImageContext()}`,
            { attachReferenceImages: true },
          ),
        },
      ];
    }

    if (mode === 'video') {
      return [
        {
          id: 'video-shot',
          label: '镜头优化',
          icon: Video,
          selected: activeQuickActionId === 'video-shot',
          run: () => runAssistantShortcut(
            'video-shot',
            `请优化当前视频镜头描述，让它更适合后续视频生成模型执行，输出镜头运动、主体动作、光线、节奏和最终提示词。\n\n${videoContext()}`,
          ),
        },
        {
          id: 'video-frame',
          label: '首尾帧检查',
          icon: ImageIcon,
          selected: activeQuickActionId === 'video-frame',
          run: () => runAssistantShortcut(
            'video-frame',
            `请检查当前首帧/尾帧配置是否足够支持视频生成，指出缺失项，并给出下一步需要补充的画面要求。\n\n${videoContext()}`,
          ),
        },
        {
          id: 'video-script',
          label: '分镜脚本',
          icon: Clapperboard,
          selected: activeQuickActionId === 'video-script',
          run: () => runAssistantShortcut(
            'video-script',
            `请把当前视频需求整理成 3-5 个可执行分镜，每个分镜包含时长、镜头、动作、画面重点和提示词。\n\n${videoContext()}`,
          ),
        },
      ];
    }

    return [];
  }

  function renderImageControls() {
    if (!activeImageProvider) {
      return <p className="studio-empty-note">请先在无限画布的 API 设置节点中配置图片供应商。</p>;
    }
    const imageModelOptions = imageModelOptionsForProvider(activeImageProvider);
    const selectedImageModel = canonicalImageModel(activeImageProvider.model);
    const activeImageProviderOfficialUrl = officialUrlForImageProvider(activeImageProvider);
    const targetImageDimensionsLabel = imageGenerationDimensionsLabel(imageAspectRatio(imageRatio), imageResolution);

    return (
      <>
        <label
          className={`studio-field studio-local-image-field ${isImageDragActive ? 'is-dragging' : ''}`}
          onDragEnter={(event) => {
            event.preventDefault();
            setIsImageDragActive(true);
          }}
          onDragOver={(event) => {
            event.preventDefault();
            setIsImageDragActive(true);
          }}
          onDragLeave={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
              setIsImageDragActive(false);
            }
          }}
          onDrop={handleReferenceDrop}
        >
          <span>
            <ShieldCheck size={13} />
            本地图片素材
          </span>
          {referenceImagePreviews.length ? (
            <div className="studio-reference-dock">
              <div className="studio-reference-scroll" aria-label="已上传图片">
                {referenceImagePreviews.map((image) => (
                  <div className="studio-reference-thumb" key={image.key} title={image.name}>
                    <img src={image.url} alt="" />
                    <button
                      className="studio-reference-delete"
                      type="button"
                      aria-label={`删除 ${image.name}`}
                      title="删除图片"
                      onClick={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        removeReferenceImage(image.key);
                      }}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                ))}
              </div>
              <button
                className={`studio-reference-add ${isImageDragActive ? 'is-dragging' : ''}`}
                type="button"
                disabled={referenceImages.length >= 10}
                onClick={() => folderInputRef.current?.click()}
              >
                <Upload size={15} />
                <span>{referenceImages.length >= 10 ? '已满' : '继续上传'}</span>
              </button>
            </div>
          ) : (
            <button
              className={`studio-folder-button studio-folder-button--drop ${isImageDragActive ? 'is-dragging' : ''}`}
              type="button"
              onClick={() => folderInputRef.current?.click()}
            >
              <FolderOpen size={15} />
              选择图片 / 拖拽
            </button>
          )}
          <small className="studio-field-note">
            {referenceImages.length
              ? `已载入 ${referenceImages.length}/10 张，缩略图可滑动查看。`
              : '支持点击选择本地图片，也可以把图片拖到这里。'}
          </small>
        </label>

        <label className="studio-field">
          <span>
            <Sparkles size={13} />
            图片供应商
          </span>
          <div className="studio-secret-field">
            <select value={activeImageProvider.id} onChange={(event) => setActiveImageProvider(event.target.value)}>
              {imageProviders.map((provider) => (
                <option key={provider.id} value={provider.id}>{imageProviderLabel(provider)}</option>
              ))}
            </select>
            <button
              type="button"
              title={activeImageProviderOfficialUrl ? `打开 ${activeImageProvider.label} API 配置页面` : '当前图片供应商没有官网链接'}
              disabled={!activeImageProviderOfficialUrl}
              onClick={() => {
                if (activeImageProviderOfficialUrl) {
                  window.open(activeImageProviderOfficialUrl, '_blank', 'noopener,noreferrer');
                }
              }}
            >
              <ExternalLink size={15} />
            </button>
          </div>
        </label>

        <label className="studio-field">
          <span>Base URL</span>
          <input
            value={activeImageProvider.baseUrl}
            placeholder="https://api.openai.com/v1"
            onChange={(event) => updateImageProvider(activeImageProvider.id, { baseUrl: event.target.value })}
          />
        </label>

        <label className="studio-field">
          <span>
            <KeyRound size={13} />
            API 密钥
          </span>
          <div className="studio-secret-field">
            <input
              type={showImageKey ? 'text' : 'password'}
              value={activeImageProvider.apiKey}
              placeholder="输入图片生成 API Key"
              onChange={(event) => updateImageProvider(activeImageProvider.id, { apiKey: event.target.value })}
            />
            <button type="button" title={showImageKey ? '隐藏密钥' : '显示密钥'} onClick={() => setShowImageKey((value) => !value)}>
              {showImageKey ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </div>
        </label>

        <label className="studio-field">
          <span>
            <SlidersHorizontal size={13} />
            模型
          </span>
          <select
            value={selectedImageModel}
            onChange={(event) => updateImageProvider(activeImageProvider.id, { model: event.target.value })}
          >
            {imageModelOptions.map((model) => (
              <option key={model} value={model}>{imageModelSelectLabel(model)}</option>
            ))}
          </select>
        </label>

        <div className={`studio-status-line studio-status-line--${activeImageProvider.status ?? 'idle'}`}>
          <span>{statusText(activeImageProvider.status)}</span>
          {activeImageProvider.error ? <small>{activeImageProvider.error}</small> : null}
        </div>
        <button
          className="studio-secondary-button"
          type="button"
          disabled={(activeImageProvider.status ?? 'idle') === 'loading'}
          onClick={() => void testActiveImageProvider()}
        >
          {(activeImageProvider.status ?? 'idle') === 'loading' ? <Loader2 className="is-spinning" size={15} /> : <Wifi size={15} />}
          测试图片连接
        </button>
        <label className="studio-field studio-field--prompt">
          <span>
            <MessageSquare size={13} />
            提示词
          </span>
          <div className="studio-prompt-mention-shell">
            {mentionedReferenceImages.length ? (
              <div className="studio-mentioned-images" aria-label="已引用图片">
                {mentionedReferenceImages.map((image) => (
                  <span className="studio-mentioned-image" key={image.key} title={image.name}>
                    <img src={image.url} alt="" />
                    <span>@{compactFileLabel(image.name)}</span>
                  </span>
                ))}
              </div>
            ) : null}
            <div className="studio-prompt-editor">
              <textarea
                ref={imagePromptRef}
                value={imagePrompt}
                placeholder={referenceImages.length ? '输入提示词，键入 @ 可引用已上传图片' : '输入提示词'}
                onChange={(event) => {
                  updateImagePromptValue(event.target.value);
                  updatePromptMentionState(event.currentTarget);
                }}
                onKeyUp={(event) => updatePromptMentionState(event.currentTarget)}
                onClick={(event) => updatePromptMentionState(event.currentTarget)}
                onFocus={(event) => updatePromptMentionState(event.currentTarget)}
                onBlur={() => window.setTimeout(() => setPromptMentionOpen(false), 140)}
              />
              {promptMentionOpen ? (
                <div className="studio-mention-menu">
                  {promptMentionMatches.length ? promptMentionMatches.map((image, index) => {
                    const file = referenceImages.find((item) => fileKey(item) === image.key);
                    if (!file) {
                      return null;
                    }
                    return (
                      <button key={image.key} type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => insertImageMention(file)}>
                        <img src={image.url} alt="" />
                        <span>@{compactFileLabel(image.name)}</span>
                        <small>参考图 {index + 1}</small>
                      </button>
                    );
                  }) : (
                    <p className="studio-mention-empty">没有匹配的图片</p>
                  )}
                </div>
              ) : null}
            </div>
          </div>
        </label>

        <div className="studio-knowledge-composer">
          <div className="studio-knowledge-composer__top">
            <label className="studio-knowledge-toggle">
              <input
                type="checkbox"
                checked={knowledgePromptEnabled}
                onChange={(event) => setKnowledgePromptEnabled(event.target.checked)}
              />
              <span className="studio-knowledge-toggle__control" aria-hidden="true">
                <Check size={15} />
              </span>
              <span className="studio-knowledge-toggle__copy">
                <strong>使用知识库优化提示词</strong>
                <small>支持只上传产品图；先识别主体，再选用相关资料，生成后先审核。</small>
              </span>
            </label>
            <button
              className="studio-knowledge-generate-button"
              type="button"
              disabled={!knowledgePromptEnabled || knowledgePromptLoading || Boolean(activeTextProviderIssue) || !canRunKnowledgePrompt}
              title={!canRunKnowledgePrompt ? '先输入提示词或上传产品参考图' : activeTextProviderIssue ?? '先识别产品，再检索知识库并生成提示词'}
              onClick={() => void runKnowledgePromptComposer()}
            >
              {knowledgePromptLoading ? <Loader2 className="is-spinning" size={15} /> : <BrainCircuit size={15} />}
              {knowledgePromptLoading ? knowledgePromptStageLabel(knowledgePromptStage) : 'AI 生成提示词'}
            </button>
          </div>
          <div className={`studio-knowledge-progress ${knowledgePromptLoading ? 'is-loading' : ''}`} aria-live="polite">
            <span>{knowledgePromptStatusText}</span>
            {knowledgePromptLoading ? (
              <button type="button" onClick={cancelKnowledgePromptComposer}>
                <X size={13} />
                取消
              </button>
            ) : null}
          </div>
          {knowledgePromptResult ? (
            <div className={`studio-knowledge-status-card ${knowledgePromptResult.ok ? 'is-ready' : 'is-error'}`}>
              <div>
                <strong>{knowledgePromptResult.ok ? '提示词已生成' : '生成失败'}</strong>
                <span>{knowledgePromptResult.ok ? `${productContextStatusText(knowledgePromptResult.productContext)}；检索 ${knowledgePromptResult.scannedCount} 条目录，选中 ${knowledgePromptResult.selectedCount} 条资料，进入中间区域审核。` : knowledgePromptResult.error}</span>
              </div>
              <div className="studio-knowledge-status-actions">
                {knowledgePromptResult.ok ? (
                  <>
                    <button type="button" onClick={() => setKnowledgeReviewOpen(true)}>
                      <ExternalLink size={13} />
                      查看审核
                    </button>
                    <button type="button" onClick={applyKnowledgePrompt}>
                      <Check size={13} />
                      应用
                    </button>
                  </>
                ) : null}
                <button
                  type="button"
                  disabled={!knowledgePromptEnabled || knowledgePromptLoading || Boolean(activeTextProviderIssue) || !canRunKnowledgePrompt}
                  onClick={() => void runKnowledgePromptComposer()}
                >
                  {knowledgePromptLoading ? <Loader2 className="is-spinning" size={13} /> : <BrainCircuit size={13} />}
                  重新生成
                </button>
              </div>
            </div>
          ) : null}
        </div>

        <div className="studio-field">
          <span>
            <Monitor size={13} />
            出图比例
          </span>
          <div className="ratio-grid">
            {ratioOptions.map((ratio) => (
              <button
                key={ratio}
                className={ratio === imageRatio ? 'is-selected' : ''}
                type="button"
                onClick={() => {
                  if (ratio !== imageRatio) {
                    pushStudioUndo();
                    setImageRatio(ratio);
                  }
                }}
              >
                <i
                  className={ratio === 'auto' ? 'ratio-grid__icon--auto' : undefined}
                  style={ratioOptionIconStyle(ratio)}
                  aria-hidden="true"
                />
                {ratio}
              </button>
            ))}
          </div>
        </div>

        <div className="studio-two-col studio-two-col--image-options">
          <label className="studio-field">
            <span>数量</span>
            <select
              value={imageCount}
              onChange={(event) => {
                if (event.target.value !== imageCount) {
                  pushStudioUndo();
                  setImageCount(event.target.value);
                }
              }}
            >
              <option value="1">1</option>
              <option value="2">2</option>
              <option value="4">4</option>
            </select>
          </label>
          <label className="studio-field">
            <span>分辨率</span>
            <select
              value={imageResolution}
              onChange={(event) => {
                const nextSize = imageSize(event.target.value);
                if (nextSize !== imageResolution) {
                  pushStudioUndo();
                  setImageResolution(nextSize);
                }
              }}
            >
              {imageSizeOptions.map((size) => (
                <option key={size} value={size}>{size}</option>
              ))}
            </select>
          </label>
          <small className="studio-field-note studio-field-note--target-size">目标尺寸：{targetImageDimensionsLabel}</small>
        </div>

      </>
    );
  }

  function renderVideoFrameSlot(slot: 'first' | 'last', file: File | null, inputRef: RefObject<HTMLInputElement | null>) {
    const label = slot === 'first' ? '首帧' : '尾帧';
    return (
      <div className="studio-video-frame-slot">
        <button className="studio-upload studio-upload--slot" type="button" onClick={() => inputRef.current?.click()}>
          <Upload size={16} />
          <span>{file ? `替换${label}` : `上传${label}`}</span>
        </button>
        {file ? (
          <div className="studio-video-reference-item">
            <span>{file.name}</span>
            <button type="button" aria-label={`移除${label}`} onClick={() => clearVideoFrameSlot(slot)}>
              <X size={13} />
            </button>
          </div>
        ) : null}
      </div>
    );
  }

  function renderVideoReferenceGroup(
    role: VideoReferenceFile['role'],
    inputRef: RefObject<HTMLInputElement | null>,
    accept: string,
    limit: number,
    options?: { label?: string; multiple?: boolean },
  ) {
    const files = videoReferenceFilesByRole(videoReferenceFiles, role);
    const operationFiles = videoReferenceFilesWithinLimits(videoReferenceFiles, videoConfigV2.operation, activeVideoMediaLimits);
    const totalLimit = activeVideoMediaLimits.total ?? (
      (activeVideoMediaLimits.images ?? 0) +
      (activeVideoMediaLimits.videos ?? 0) +
      (activeVideoMediaLimits.audios ?? 0)
    );
    const label = options?.label ?? videoReferenceRoleLabel(role);
    const disabled = limit <= 0 || files.length >= limit || operationFiles.length >= totalLimit;
    return (
      <div className="studio-video-reference-group">
        <div className="studio-video-reference-group__header">
          <span>{label}</span>
          <small>{files.length}/{limit}</small>
        </div>
        <button
          className="studio-upload studio-upload--slot"
          type="button"
          disabled={disabled}
          onClick={() => inputRef.current?.click()}
        >
          <Upload size={16} />
          <span>{disabled ? '已满' : `上传${label}`}</span>
        </button>
        {files.length ? (
          <div className="studio-video-reference-list">
            {files.map((item) => (
              <div className="studio-video-reference-item" key={item.id}>
                <span>{item.file.name}</span>
                <button type="button" aria-label={`移除${item.file.name}`} onClick={() => removeVideoReferenceFile(item.id)}>
                  <X size={13} />
                </button>
              </div>
            ))}
          </div>
        ) : null}
        <input
          ref={inputRef}
          className="studio-hidden-input"
          type="file"
          accept={accept}
          multiple={options?.multiple ?? limit > 1}
          onChange={(event) => updateVideoReferenceFiles(role, event)}
        />
      </div>
    );
  }

  function renderVideoControls() {
    if (!activeVideoProvider) {
      return <p className="studio-empty-note">请先在 API 设置中配置 Seedance、VEO3、MiniMax H3 或 Gemini Omni 视频服务。</p>;
    }
    const operation = videoConfigV2.operation;
    const operationFiles = videoReferenceFilesWithinLimits(videoReferenceFiles, operation, activeVideoMediaLimits);
    const totalLimit = activeVideoMediaLimits.total ?? (
      (activeVideoMediaLimits.images ?? 0) +
      (activeVideoMediaLimits.videos ?? 0) +
      (activeVideoMediaLimits.audios ?? 0)
    );
    const isMultiReference = operation === 'reference-to-video' || operation === 'video-effect';

    return (
      <>
        <section className="studio-video-provider-summary" aria-label="当前视频模型">
          <div className="studio-video-provider-summary__main">
            <span className="studio-video-provider-summary__icon" aria-hidden="true"><Video size={16} /></span>
            <div>
              <strong>{videoProviderLabel(activeVideoProvider)}</strong>
              <small>{videoModelLabel(videoModel)} · {videoAspect} · {videoResolution}</small>
            </div>
          </div>
          <button
            type="button"
            className="studio-video-provider-summary__settings"
            onClick={() => setShowVideoModelSettings(true)}
            aria-label="打开模型设置"
          >
            <Settings2 size={15} />
            <span>模型设置</span>
          </button>
        </section>

        <p className="studio-field-note studio-video-provider-note">
          {activeVideoProvider.status === 'success'
            ? '模型已连接，调整提示词和参数后即可生成。'
            : '模型尚未测试连接，仍可先编辑提示词和参数。'}
        </p>

        <label className="studio-field studio-field--prompt">
          <span>
            <MessageSquare size={13} />
            提示词
          </span>
          <textarea
            value={videoPrompt}
            onChange={(event) => setVideoPrompt(event.target.value)}
            placeholder="描述主体、动作、镜头和氛围，例如：产品缓慢旋转，柔和棚拍光，背景保持干净。"
            rows={6}
          />
        </label>

        <CanvasVideoModelControls
          config={buildStudioVideoGenerationConfig()}
          onPatchConfig={applyStudioVideoGenerationPatch}
        />

        {operation === 'image-to-video' ? (
          <div className="studio-video-reference-panel">
            {renderVideoFrameSlot('first', videoFirstFrame, videoFirstFrameInputRef)}
          </div>
        ) : null}

        {operation === 'first-last-frame' ? (
          <div className="studio-video-reference-panel">
            <div className="studio-two-col">
              {renderVideoFrameSlot('first', videoFirstFrame, videoFirstFrameInputRef)}
              {renderVideoFrameSlot('last', videoLastFrame, videoLastFrameInputRef)}
            </div>
          </div>
        ) : null}

        {isMultiReference ? (
          <div className="studio-video-reference-panel">
            <div className="studio-video-reference-panel__header">
              <span>{operation === 'video-effect' ? '特效输入素材' : '多参考素材'}</span>
              <small>{operationFiles.length}/{totalLimit}</small>
            </div>
            {(activeVideoMediaLimits.images ?? 0) > 0
              ? renderVideoReferenceGroup('reference_image', videoReferenceImagesInputRef, 'image/*', activeVideoMediaLimits.images ?? 0)
              : null}
            {(activeVideoMediaLimits.videos ?? 0) > 0
              ? renderVideoReferenceGroup('reference_video', videoReferenceVideosInputRef, 'video/*', activeVideoMediaLimits.videos ?? 0)
              : null}
            {operation === 'reference-to-video' && (activeVideoMediaLimits.audios ?? 0) > 0
              ? renderVideoReferenceGroup('reference_audio', videoReferenceAudiosInputRef, 'audio/*', activeVideoMediaLimits.audios ?? 0)
              : null}
          </div>
        ) : null}

        {operation === 'video-edit' || operation === 'video-extend' ? (
          <div className="studio-video-reference-panel">
            {renderVideoReferenceGroup(
              'reference_video',
              videoReferenceVideosInputRef,
              'video/*',
              activeVideoMediaLimits.videos ?? 1,
              { label: '源视频', multiple: false },
            )}
          </div>
        ) : null}

        {operation === 'motion-control' ? (
          <div className="studio-video-reference-panel">
            {renderVideoReferenceGroup(
              'reference_image',
              videoReferenceImagesInputRef,
              'image/jpeg,image/png',
              activeVideoMediaLimits.images ?? 1,
              { label: '人物外观图', multiple: false },
            )}
            {renderVideoReferenceGroup(
              'reference_video',
              videoReferenceVideosInputRef,
              'video/mp4,video/quicktime',
              activeVideoMediaLimits.videos ?? 1,
              { label: '动作参考视频', multiple: false },
            )}
          </div>
        ) : null}

        {operation === 'lip-sync' ? (
          <div className="studio-video-reference-panel">
            {renderVideoReferenceGroup(
              'reference_video',
              videoReferenceVideosInputRef,
              'video/*',
              activeVideoMediaLimits.videos ?? 1,
              { label: '人物源视频', multiple: false },
            )}
            {renderVideoReferenceGroup(
              'reference_audio',
              videoReferenceAudiosInputRef,
              'audio/*',
              activeVideoMediaLimits.audios ?? 1,
              { label: '驱动音频', multiple: false },
            )}
          </div>
        ) : null}

        <input
          ref={videoFirstFrameInputRef}
          className="studio-hidden-input"
          type="file"
          accept="image/*"
          onChange={(event) => updateVideoFrameSlot('first', event)}
        />
        <input
          ref={videoLastFrameInputRef}
          className="studio-hidden-input"
          type="file"
          accept="image/*"
          onChange={(event) => updateVideoFrameSlot('last', event)}
        />
      </>
    );
  }

  function renderVideoModelSettings() {
    if (!showVideoModelSettings || mode !== 'video') {
      return null;
    }

    return (
      <div
        className="studio-model-settings-backdrop"
        role="presentation"
        onClick={() => setShowVideoModelSettings(false)}
      >
        <section
          className="studio-model-settings-drawer"
          role="dialog"
          aria-modal="true"
          aria-label="视频模型设置"
          onClick={(event) => event.stopPropagation()}
        >
          <header className="studio-model-settings-drawer__header">
            <div>
              <span className="studio-eyebrow"><Settings2 size={14} /> 模型设置</span>
              <h2>视频服务与连接</h2>
              <p>模型设置会保存到当前工作区，不会打断正在编辑的提示词。</p>
            </div>
            <button type="button" aria-label="关闭模型设置" onClick={() => setShowVideoModelSettings(false)}>
              <X size={18} />
            </button>
          </header>

          {activeVideoProvider ? (
            <div className="studio-model-settings-drawer__body">
              <label className="studio-field">
                <span>视频模型服务</span>
                <select value={activeVideoProvider.id} onChange={(event) => setActiveVideoProvider(event.target.value)}>
                  {selectableVideoProviders.map((provider) => (
                    <option key={provider.id} value={provider.id}>{videoProviderLabel(provider)}</option>
                  ))}
                </select>
              </label>

              <label className="studio-field">
                <span>Base URL</span>
                <input
                  value={activeVideoProvider.baseUrl}
                  placeholder="https://api.example.com"
                  onChange={(event) => updateVideoProvider(activeVideoProvider.id, { baseUrl: event.target.value })}
                />
              </label>

              <label className="studio-field">
                <span><KeyRound size={13} /> API 密钥</span>
                <div className="studio-secret-field">
                  <input
                    type={showVideoKey ? 'text' : 'password'}
                    value={activeVideoProvider.apiKey}
                    placeholder={videoApiKeyPlaceholder(activeVideoProvider)}
                    onChange={(event) => updateVideoProvider(activeVideoProvider.id, { apiKey: event.target.value })}
                  />
                  <button type="button" title={showVideoKey ? '隐藏密钥' : '显示密钥'} onClick={() => setShowVideoKey((value) => !value)}>
                    {showVideoKey ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </label>

              <div className={`studio-status-line studio-status-line--${activeVideoProvider.status ?? 'idle'}`}>
                <span>{statusText(activeVideoProvider.status)}</span>
                {activeVideoProvider.error ? <small>{activeVideoProvider.error}</small> : null}
              </div>

              <button
                className="studio-secondary-button"
                type="button"
                disabled={(activeVideoProvider.status ?? 'idle') === 'loading' || videoSubmitting}
                onClick={() => void testActiveVideoProvider()}
              >
                {(activeVideoProvider.status ?? 'idle') === 'loading' ? <Loader2 className="is-spinning" size={15} /> : <Wifi size={15} />}
                测试 {activeVideoFamilyDefinition?.label ?? '视频模型'} 连接
              </button>

              <div className="studio-model-settings-tip">
                <ShieldCheck size={15} />
                <span>密钥只用于当前本地工作区的请求，不会写入视频结果。</span>
              </div>
            </div>
          ) : (
            <div className="studio-model-settings-empty">
              <Video size={22} />
              <strong>还没有可用的视频服务</strong>
              <p>请先在 API 设置中添加一个视频供应商。</p>
              <button type="button" className="studio-secondary-button" onClick={onOpenSettings}>
                打开 API 设置
              </button>
            </div>
          )}

          <footer className="studio-model-settings-drawer__footer">
            <button type="button" className="studio-secondary-button" onClick={() => setShowVideoModelSettings(false)}>完成</button>
          </footer>
        </section>
      </div>
    );
  }

  function renderVideoResultRail() {
    const selectedResult = videoResults.find((result) => result.id === selectedVideoResultId) ?? videoResults[0];

    return (
      <section className="studio-video-result-rail" aria-label="视频结果">
        <div className="studio-video-result-rail__header">
          <div>
            <span className="studio-eyebrow"><Clock3 size={13} /> 结果</span>
            <strong>{videoResults.length ? `${videoResults.length} 个版本` : '还没有版本'}</strong>
          </div>
          <button
            type="button"
            className="studio-video-result-rail__more"
            onClick={() => setSelectedVideoResultId(videoResults[0]?.id)}
            aria-label="查看全部视频结果"
          >
            查看全部
          </button>
        </div>

        {videoSubmitting ? (
          <div className="studio-video-result-item is-pending">
            <span className="studio-video-result-item__media"><Loader2 className="is-spinning" size={16} /></span>
            <div>
              <strong>正在生成新版本</strong>
              <small>{videoOperationLabels[videoConfigV2.operation]} · {videoDuration} · {videoAspect}</small>
            </div>
            <span className="studio-video-result-item__status">排队中</span>
          </div>
        ) : null}

        {videoResults.length ? (
          <div className="studio-video-result-list">
            {videoResults.slice(0, 4).map((result, index) => {
              const playable = Boolean(result.dataUrl && result.mimeType?.startsWith('video/'));
              const selected = selectedResult?.id === result.id;
              return (
                <button
                  type="button"
                  key={result.id}
                  className={`studio-video-result-item ${selected ? 'is-selected' : ''} ${result.error ? 'is-error' : ''}`}
                  onClick={() => setSelectedVideoResultId(result.id)}
                  aria-label={`选择视频版本 ${index + 1}`}
                >
                  <span className="studio-video-result-item__media">
                    {playable ? <video src={result.dataUrl} muted playsInline preload="metadata" /> : <Video size={16} />}
                  </span>
                  <span className="studio-video-result-item__copy">
                    <strong>{result.error ? '生成失败' : `视频版本 ${videoResults.length - index}`}</strong>
                    <small>{videoOperationLabels[result.operation ?? videoOperationFromLegacyReferenceMode(result.referenceMode ?? 'text')]} · {result.duration} · {result.aspect}</small>
                  </span>
                  <span className={`studio-video-result-item__status ${result.error ? 'is-error' : 'is-ready'}`}>
                    {result.error ? '失败' : result.dataUrl ? '已完成' : '待处理'}
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="studio-video-result-empty">
            <Video size={18} />
            <p>生成后，视频版本会出现在这里。</p>
            <small>你可以保留多个版本，再挑选最适合的一条。</small>
          </div>
        )}

        {selectedResult ? (
          <div className="studio-video-result-rail__actions">
            <button type="button" disabled={!selectedResult.dataUrl || Boolean(selectedResult.error)} onClick={() => void addVideoResultToCanvas(selectedResult)}>
              <Workflow size={14} /> 加入画布
            </button>
            <button type="button" disabled={!selectedResult.dataUrl || Boolean(selectedResult.error)} onClick={() => void downloadVideoResult(selectedResult)}>
              <Download size={14} /> 下载
            </button>
          </div>
        ) : null}
      </section>
    );
  }

  function renderAgentControls() {
    if (!activeTextProvider) {
      return <p className="studio-empty-note">请先在无限画布的 API 设置节点中配置文本供应商。</p>;
    }

    return (
      <>
        <label className="studio-field">
          <span>
            <BrainCircuit size={13} />
            Agent 供应商
          </span>
          <select value={activeTextProvider.id} onChange={(event) => setActiveTextProvider(event.target.value)}>
            {textProviders.map((provider) => (
              <option key={provider.id} value={provider.id}>{textProviderDropdownLabel(provider)}</option>
            ))}
          </select>
        </label>

        <label className="studio-field">
          <span>Base URL</span>
          <input
            value={activeTextProvider.baseUrl}
            placeholder="https://api.openai.com/v1"
            onChange={(event) => updateTextProvider(activeTextProvider.id, { baseUrl: event.target.value })}
          />
        </label>

        <label className="studio-field">
          <span>
            <KeyRound size={13} />
            API 密钥
          </span>
          <div className="studio-secret-field">
            <input
              type={showTextKey ? 'text' : 'password'}
              value={activeTextProvider.apiKey}
              placeholder="输入文本模型 API Key"
              onChange={(event) => updateTextProvider(activeTextProvider.id, { apiKey: event.target.value })}
            />
            <button type="button" title={showTextKey ? '隐藏密钥' : '显示密钥'} onClick={() => setShowTextKey((value) => !value)}>
              {showTextKey ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </div>
        </label>

        <label className="studio-field">
          <span>
            <SlidersHorizontal size={13} />
            Agent 模型
          </span>
          <input
            value={activeTextProvider.model}
            list="studio-agent-models"
            onChange={(event) => updateTextProvider(activeTextProvider.id, { model: event.target.value })}
          />
          <datalist id="studio-agent-models">
            {activeTextProvider.modelList.map((model) => (
              <option key={model} value={model} />
            ))}
          </datalist>
        </label>

        <div className={`studio-status-line studio-status-line--${activeTextProviderReady ? 'success' : activeTextProvider.status}`}>
          <span>{textProviderConnectionLabel(activeTextProvider)}</span>
          <small>{agentProviderStatusDetail}</small>
        </div>
        <button
          className="studio-secondary-button"
          type="button"
          disabled={activeTextProvider.status === 'loading'}
          onClick={() => void testActiveTextProvider()}
        >
          {activeTextProvider.status === 'loading' ? <Loader2 className="is-spinning" size={15} /> : <Wifi size={15} />}
          {referenceImages.length ? `测试带参考图连接 (${Math.min(referenceImages.length, STUDIO_ASSISTANT_LLM_IMAGE_MAX_COUNT)})` : '测试 Agent 连接'}
        </button>

        <label className="studio-field studio-field--prompt">
          <span>
            <MessageSquare size={13} />
            任务
          </span>
          <textarea value={agentTask} onChange={(event) => setAgentTask(event.target.value)} />
        </label>

        <div className="studio-field">
          <span>
            <SlidersHorizontal size={13} />
            任务类型
          </span>
          <div className="agent-task-grid">
            {agentTaskTypeOptions.map((option) => (
              <button
                key={option.value}
                className={agentTaskType === option.value ? 'is-selected' : ''}
                type="button"
                onClick={() => {
                  if (option.value !== agentTaskType) {
                    pushStudioUndo();
                    setAgentTaskType(option.value);
                  }
                }}
              >
                <strong>{option.label}</strong>
                <small>{option.description}</small>
              </button>
            ))}
          </div>
        </div>

        <div className="studio-two-col">
          <div className="studio-field">
            <span>参考来源</span>
            <StudioInlineSelect
              ariaLabel="参考来源"
              value={agentReferenceSource}
              options={agentReferenceOptions}
              onChange={(nextSource) => {
                if (nextSource !== agentReferenceSource) {
                  pushStudioUndo();
                  setAgentReferenceSource(nextSource);
                }
              }}
            />
          </div>
          <div className="studio-field">
            <span>输出形式</span>
            <StudioInlineSelect
              ariaLabel="输出形式"
              value={agentOutputMode}
              options={agentOutputOptions}
              onChange={(nextOutputMode) => {
                if (nextOutputMode !== agentOutputMode) {
                  pushStudioUndo();
                  setAgentOutputMode(nextOutputMode);
                }
              }}
            />
          </div>
        </div>
      </>
    );
  }

  function renderControls() {
    if (mode === 'image') {
      return renderImageControls();
    }
    if (mode === 'video') {
      return renderVideoControls();
    }
    return renderAgentControls();
  }

  function beginEditKnowledgeProductContext() {
    const source = knowledgeProductContextDraft ?? knowledgePromptResult?.productContext;
    if (!source) {
      return;
    }
    setKnowledgeProductContextDraft({ ...source, candidates: source.candidates.map((candidate) => ({ ...candidate, evidence: [...candidate.evidence] })) });
    setKnowledgeProductContextEditing(true);
  }

  function updateKnowledgeProductContextField(field: 'canonicalProduct' | 'productCategory' | 'taskIntent', value: string) {
    setKnowledgeProductContextDraft((current) => {
      if (!current) {
        return current;
      }
      if (field === 'canonicalProduct') {
        const clean = value.trim();
        return {
          ...current,
          canonicalProduct: value,
          candidates: clean ? [{ label: clean, confidence: 1, evidence: ['用户在审核面板修正。'] }] : current.candidates,
          confidence: clean ? 1 : current.confidence,
        };
      }
      return { ...current, [field]: value };
    });
  }

  function updateKnowledgeProductContextListField(field: ProductContextTextListField, value: string) {
    setKnowledgeProductContextDraft((current) => current ? { ...current, [field]: productContextTextList(value) } : current);
  }

  function cancelKnowledgeProductContextEdit() {
    setKnowledgeProductContextDraft(knowledgePromptResult?.productContext);
    setKnowledgeProductContextEditing(false);
  }

  function applyKnowledgeProductContextEdit() {
    if (!knowledgeProductContextDraft) {
      return;
    }
    void runKnowledgePromptComposer({ productContextOverride: knowledgeProductContextDraft });
  }

  function renderKnowledgePromptReview() {
    if (!knowledgeReviewOpen || !knowledgePromptResult?.ok) {
      return null;
    }
    const productContext = knowledgeProductContextDraft ?? knowledgePromptResult.productContext;

    return (
      <section className="studio-prompt-review-panel" role="dialog" aria-label="知识库提示词审核面板">
        <header className="studio-prompt-review-panel__header">
          <div>
            <span>知识库提示词</span>
            <strong>审核后再应用到出图提示词</strong>
          </div>
          <div className="studio-prompt-review-panel__meta">
            <span>检索 {knowledgePromptResult.scannedCount} 条目录 · 选中 {knowledgePromptResult.selectedCount} 条资料</span>
            <button type="button" title="关闭审核面板" aria-label="关闭审核面板" onClick={() => setKnowledgeReviewOpen(false)}>
              <X size={16} />
            </button>
          </div>
        </header>

        {productContext ? (
          <div className={`studio-product-context-card ${knowledgeProductContextEditing ? 'is-editing' : ''}`}>
            <div className="studio-product-context-card__header">
              <div>
                <span>AI 已理解</span>
                <strong>{productContextTitle(productContext)}</strong>
              </div>
              <div className="studio-product-context-card__actions">
                {knowledgeProductContextEditing ? (
                  <>
                    <button type="button" onClick={cancelKnowledgeProductContextEdit} disabled={knowledgePromptLoading}>
                      <X size={13} />
                      取消修正
                    </button>
                    <button type="button" onClick={applyKnowledgeProductContextEdit} disabled={knowledgePromptLoading || Boolean(activeTextProviderIssue)}>
                      {knowledgePromptLoading ? <Loader2 className="is-spinning" size={13} /> : <BrainCircuit size={13} />}
                      按修正重新检索
                    </button>
                  </>
                ) : (
                  <button type="button" onClick={beginEditKnowledgeProductContext} disabled={knowledgePromptLoading}>
                    <SlidersHorizontal size={13} />
                    修正识别
                  </button>
                )}
              </div>
            </div>
            {knowledgeProductContextEditing ? (
              <div className="studio-product-context-form">
                <label>
                  <span>产品</span>
                  <input value={productContext.canonicalProduct} onChange={(event) => updateKnowledgeProductContextField('canonicalProduct', event.target.value)} />
                </label>
                <label>
                  <span>品类</span>
                  <input value={productContext.productCategory} onChange={(event) => updateKnowledgeProductContextField('productCategory', event.target.value)} />
                </label>
                <label>
                  <span>任务目标</span>
                  <input value={productContext.taskIntent} onChange={(event) => updateKnowledgeProductContextField('taskIntent', event.target.value)} />
                </label>
                <label>
                  <span>用户事实</span>
                  <textarea value={productContextListText(productContext.userFacts)} onChange={(event) => updateKnowledgeProductContextListField('userFacts', event.target.value)} />
                </label>
                <label>
                  <span>视觉属性</span>
                  <textarea value={productContextListText(productContext.visualAttributes)} onChange={(event) => updateKnowledgeProductContextListField('visualAttributes', event.target.value)} />
                </label>
                <label>
                  <span>适用场景</span>
                  <textarea value={productContextListText(productContext.inferredUseCases)} onChange={(event) => updateKnowledgeProductContextListField('inferredUseCases', event.target.value)} />
                </label>
                <label>
                  <span>检索方向</span>
                  <textarea value={productContextListText(productContext.retrievalHints)} onChange={(event) => updateKnowledgeProductContextListField('retrievalHints', event.target.value)} />
                </label>
                <label>
                  <span>不确定信息</span>
                  <textarea value={productContextListText(productContext.uncertainty)} onChange={(event) => updateKnowledgeProductContextListField('uncertainty', event.target.value)} />
                </label>
              </div>
            ) : (
              <div className="studio-product-context-summary">
                <p>{productContextSummary(productContext)}</p>
              </div>
            )}
          </div>
        ) : null}

        <div className="studio-prompt-review-body">
          <label className="studio-prompt-review-column">
            <span>当前提示词</span>
            <textarea readOnly value={imagePrompt || '根据参考图生成产品商业视觉海报提示词'} />
          </label>
          <label className="studio-prompt-review-column is-optimized">
            <span>AI 优化后提示词</span>
            <textarea readOnly value={knowledgePromptResult.finalPrompt} />
          </label>
        </div>

        <div className="studio-prompt-review-context">
          {knowledgePromptResult.structuredBrief ? (
            <p>{knowledgePromptResult.structuredBrief}</p>
          ) : null}
          {knowledgePromptResult.negativePrompt ? (
            <p>
              <strong>避免：</strong>
              {knowledgePromptResult.negativePrompt}
            </p>
          ) : null}
          {knowledgePromptResult.sources.length ? (
            <div className="studio-prompt-review-sources" aria-label="引用资料">
              {knowledgePromptResult.sources.slice(0, 3).map((source) => (
                <span key={source.id} title={source.selectionReason}>{source.title}</span>
              ))}
            </div>
          ) : null}
          {knowledgePromptResult.missingInfo.length ? (
            <p>
              <strong>还缺：</strong>
              {knowledgePromptResult.missingInfo.join(' / ')}
            </p>
          ) : null}
        </div>

        <footer className="studio-prompt-review-actions">
          <button className="studio-secondary-button" type="button" onClick={() => void copyKnowledgePrompt()}>
            <Copy size={15} />
            复制
          </button>
          <button
            className="studio-secondary-button"
            type="button"
            disabled={!knowledgePromptEnabled || knowledgePromptLoading || Boolean(activeTextProviderIssue) || !canRunKnowledgePrompt}
            onClick={() => void runKnowledgePromptComposer()}
          >
            {knowledgePromptLoading ? <Loader2 className="is-spinning" size={15} /> : <BrainCircuit size={15} />}
            重新生成
          </button>
          <button className="studio-secondary-button studio-prompt-review-apply" type="button" onClick={applyKnowledgePrompt}>
            <Check size={15} />
            应用到提示词框
          </button>
        </footer>
      </section>
    );
  }

  function renderStage() {
    if (mode === 'video') {
      const selectedResult = videoResults.find((result) => result.id === selectedVideoResultId) ?? videoResults[0];
      const selectedPlayable = Boolean(selectedResult?.dataUrl && selectedResult.mimeType?.startsWith('video/'));
      return (
        <div className="studio-video-stage">
          <div className="studio-stage-hint">
            <Sparkles size={16} />
            <span>{videoSubmitting ? `正在调用${activeVideoFamilyDefinition?.label ?? '视频模型'}生成视频...` : '预览与版本会显示在这里'}</span>
          </div>

          <section className={`studio-video-preview ${videoSubmitting ? 'is-generating' : ''} ${selectedResult?.error ? 'is-error' : ''}`} aria-label="视频预览">
            <div className="studio-video-preview__media">
              {selectedPlayable ? (
                <video src={selectedResult?.dataUrl} controls playsInline preload="metadata" />
              ) : (
                <div className="studio-video-preview__empty">
                  {videoSubmitting ? <Loader2 className="is-spinning" size={30} /> : selectedResult?.error ? <Video size={30} /> : <Play size={34} />}
                  <strong>{videoSubmitting ? '正在生成视频' : selectedResult?.error ? '这次生成没有成功' : videoResults.length ? '选择右侧版本预览' : '准备开始生成'}</strong>
                  <span>{videoSubmitting ? '生成完成后会自动出现在版本列表' : selectedResult?.error ? selectedResult.error : '先填写提示词，再点击“生成视频”'}</span>
                </div>
              )}
              <span className="studio-video-preview__status">
                {videoSubmitting ? '生成中' : selectedResult?.error ? '生成失败' : selectedPlayable ? '已完成' : '等待生成'}
              </span>
            </div>

            <div className="studio-video-preview__meta">
              <div>
                <strong>{selectedResult ? `视频版本 ${videoResults.indexOf(selectedResult) + 1}` : '新建视频任务'}</strong>
                <span>{selectedResult?.prompt || videoPrompt || '描述你的下一个视频镜头'}</span>
              </div>
              <div className="studio-video-preview__specs">
                <span>{videoProviderLabel(activeVideoProvider)}</span>
                <span>{videoModelLabel(selectedResult?.model ?? videoModel)}</span>
                <span>{selectedResult?.duration ?? videoDuration}</span>
                <span>{selectedResult?.aspect ?? videoAspect}</span>
                <span>{selectedResult?.resolution ?? videoResolution}</span>
              </div>
            </div>
          </section>

          {!videoResults.length && !videoSubmitting ? (
            <section className="studio-video-quick-start" aria-label="快速开始">
              <div>
                <span className="studio-eyebrow">快速开始</span>
                <strong>从一个方向开始，不必先配置所有高级选项</strong>
              </div>
              <div className="studio-video-quick-start__actions">
                {[
                  ['产品广告', '产品在柔和棚拍光下缓慢旋转，镜头稳定推进，背景保持干净。'],
                  ['氛围片段', '黄昏城市街道，微风吹动衣角，电影感光影，镜头缓慢向前。'],
                  ['图生视频', '保持参考图中的主体外观，加入自然的轻微运动和真实景深。'],
                ].map(([label, prompt]) => (
                  <button key={label} type="button" onClick={() => setVideoPrompt(prompt)}>
                    <Sparkles size={14} />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </section>
          ) : null}

          <section className="studio-video-version-strip" aria-label="视频版本">
            <div className="studio-video-version-strip__header">
              <div>
                <span className="studio-eyebrow"><Clock3 size={13} /> 版本</span>
                <strong>{videoResults.length ? `${videoResults.length} 个生成结果` : '暂无历史版本'}</strong>
              </div>
              {videoDraft ? <span>最近提交：{videoDraft.duration} / {videoDraft.aspect} / {videoDraft.resolution}</span> : null}
            </div>
            <div className="studio-video-version-strip__list">
              {videoSubmitting ? <div className="studio-video-version-card is-pending"><Loader2 className="is-spinning" size={18} /><span>正在生成</span></div> : null}
              {videoResults.map((result, index) => {
                const playable = Boolean(result.dataUrl && result.mimeType?.startsWith('video/'));
                return (
                  <div
                    key={result.id}
                    className={`studio-video-version-card ${selectedResult?.id === result.id ? 'is-selected' : ''} ${result.error ? 'is-error' : ''}`}
                  >
                    <button type="button" className="studio-video-version-card__select" onClick={() => setSelectedVideoResultId(result.id)}>
                      <span className="studio-video-version-card__media">
                        {playable ? <video src={result.dataUrl} muted playsInline preload="metadata" /> : result.error ? <Video size={18} /> : <Play size={18} />}
                      </span>
                      <span className="studio-video-version-card__copy">
                        <strong>版本 {videoResults.length - index}</strong>
                        <small>{result.error ? '失败' : playable ? '已完成' : '待处理'} · {result.duration}</small>
                      </span>
                    </button>
                    <button
                      type="button"
                      className="studio-video-version-card__delete"
                      aria-label={`删除视频版本 ${videoResults.length - index}`}
                      onClick={() => void deleteVideoResult(result)}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      );
    }

    if (mode === 'agent') {
      return (
        <AgentResultStage
          loading={agentLoading}
          runs={agentRuns}
          selectedRunId={selectedAgentRunId}
          task={agentTask}
          modelLabel={activeTextProvider?.model ?? '未配置模型'}
          taskTypeLabel={agentTaskTypeLabel(agentTaskType)}
          referenceLabel={agentReferenceLabel(agentReferenceSource)}
          outputLabel={agentOutputLabel(agentOutputMode)}
          referenceImageCount={referenceImages.length}
          providerReady={activeTextProviderReady}
          providerIssue={activeTextProviderIssue}
          onSelectRun={setSelectedAgentRunId}
          onCopyRun={copyAgentRun}
          onDeleteRun={deleteAgentRun}
          onRetryRun={retryAgentRun}
        />
      );
    }

    const previewItems: ImageResult[] = pendingImageResults.length || imageResults.length
      ? [...pendingImageResults, ...imageResults]
      : Array.from({ length: 3 }, (_, index) => ({
        id: `empty-${index}`,
        prompt: imagePrompt,
        ratio: imageRatio,
        resolution: imageResolution,
        providerLabel: imageProviderLabel(activeImageProvider),
        model: activeImageProvider?.model ?? '',
      }));

    const hasVisibleResults = Boolean(pendingImageResults.length || imageResults.length);
    const outputClassName = [
      'studio-output-strip',
      previewItems.length === 1 ? 'studio-output-strip--single' : '',
      previewItems.length > 1 ? 'studio-output-strip--grid' : '',
    ].filter(Boolean).join(' ');

    return (
      <>
        <div className="studio-stage-hint">
          <Sparkles size={16} />
          <span>{imageLoading ? '正在调用真实图片 API...' : activeMode.placeholder}</span>
        </div>
        <div className={outputClassName}>
          {previewItems.map((result, index) => (
            <article
              key={result.id}
              className={[
                'studio-result-card',
                hasResultImage(result) ? 'is-ready' : '',
                isPendingImageResult(result) ? 'is-pending' : '',
                result.error ? 'is-error' : '',
                hasVisibleResults && !isPendingImageResult(result) ? 'has-delete' : '',
              ].filter(Boolean).join(' ')}
              role={hasResultImage(result) ? 'button' : undefined}
              tabIndex={hasResultImage(result) ? 0 : undefined}
              onClick={() => {
                if (hasResultImage(result)) {
                  void openImageResult(result);
                }
              }}
              onKeyDown={(event) => {
                if (!hasResultImage(result) || (event.key !== 'Enter' && event.key !== ' ')) {
                  return;
                }
                event.preventDefault();
                void openImageResult(result);
              }}
            >
              <span className="studio-result-media" style={imageResultMediaStyle(result)}>
                {resultPreviewSource(result) ? (
                  <img src={resultPreviewSource(result)} alt={`生成图片 ${index + 1}`} />
                ) : isPendingImageResult(result) ? (
                  <span className="studio-result-loader">
                    <Loader2 className="is-spinning" size={24} />
                  </span>
                ) : (
                  <ImageIcon size={24} />
                )}
              </span>
              <div className="studio-result-meta">
                <div>
                  <strong>
                    {isPendingImageResult(result)
                      ? `正在生成图片 ${result.pendingIndex}/${result.pendingTotal}`
                      : result.error
                        ? '生成失败'
                        : imageResults.length
                          ? `图片 ${index + 1 - pendingImageResults.length}`
                          : '等待生成'}
                  </strong>
                  {hasResultImage(result) ? <em>点击查看大图</em> : null}
                </div>
                <span>{result.providerLabel} · {imageModelLabel(result.model)}</span>
                <span>{imageResultSpecLabel(result)}</span>
                {isPendingImageResult(result) ? <small className="studio-result-progress-copy">{imageLoadingMessage(result, imageLoadingTick)}</small> : null}
                {result.error ? <small>{result.error}</small> : null}
              </div>
              {result.error ? (
                <div className="studio-result-actions">
                  <button
                    className="studio-result-retry"
                    type="button"
                    disabled={imageSubmitting}
                    onKeyDown={(event) => event.stopPropagation()}
                    onClick={(event) => {
                      event.stopPropagation();
                      void retryImageResult(result);
                    }}
                  >
                    {imageSubmitting ? <Loader2 className="is-spinning" size={14} /> : <Sparkles size={14} />}
                    重试
                  </button>
                  <button
                    className="studio-result-delete"
                    type="button"
                    title="删除记录"
                    aria-label="删除记录"
                    onKeyDown={(event) => event.stopPropagation()}
                    onClick={(event) => {
                      event.stopPropagation();
                      void deleteImageResult(result);
                    }}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              ) : hasVisibleResults && !isPendingImageResult(result) ? (
                <div className="studio-result-actions">
                  <button
                    type="button"
                    className="studio-result-retry"
                    onKeyDown={(event) => event.stopPropagation()}
                    onClick={(event) => {
                      event.stopPropagation();
                      void addImageResultToCanvas(result);
                    }}
                  >
                    <Workflow size={14} />
                    加入画布
                  </button>
                  <button
                    type="button"
                    className="studio-result-retry"
                    onKeyDown={(event) => event.stopPropagation()}
                    onClick={(event) => {
                      event.stopPropagation();
                      void downloadImageResult(result);
                    }}
                  >
                    <Download size={14} />
                    下载
                  </button>
                  <button
                    className="studio-result-delete"
                    type="button"
                    title="删除图片"
                    aria-label={`删除图片 ${index + 1}`}
                    onKeyDown={(event) => event.stopPropagation()}
                    onClick={(event) => {
                      event.stopPropagation();
                      void deleteImageResult(result);
                    }}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              ) : null}
            </article>
          ))}
        </div>
        {renderKnowledgePromptReview()}
      </>
    );
  }

  function renderVideoReferenceGridPro() {
    const operation = videoConfigV2.operation;
    const operationFiles = videoReferenceFilesWithinLimits(videoReferenceFiles, operation, activeVideoMediaLimits);
    const referenceFiles = operationFiles.slice(0, 3);
    const supportsReferenceImages = (activeVideoMediaLimits.images ?? 0) > 0;
    const supportsReferenceVideos = (activeVideoMediaLimits.videos ?? 0) > 0;
    const supportsReferenceAudios = (activeVideoMediaLimits.audios ?? 0) > 0;
    const genericReferenceLabels = [
      supportsReferenceImages ? '图片' : '',
      supportsReferenceVideos ? '视频' : '',
      supportsReferenceAudios ? '音频' : '',
    ].filter(Boolean);
    const isFrameOperation = operation === 'image-to-video' || operation === 'first-last-frame';
    const materialSummary = operation === 'text-to-video'
      ? '可添加图片并切换为图生视频'
      : operation === 'image-to-video'
        ? '需要一张首帧图片'
        : operation === 'first-last-frame'
          ? '需要首帧和尾帧图片'
          : genericReferenceLabels.length
            ? `支持${genericReferenceLabels.join('、')}`
            : '当前模式不需要参考素材';
    const openPrimaryReferencePicker = () => {
      if (operation === 'text-to-video') {
        switchPrimaryVideoOperation('image-to-video');
        window.requestAnimationFrame(() => videoFirstFrameInputRef.current?.click());
        return;
      }
      if (operation === 'image-to-video') {
        videoFirstFrameInputRef.current?.click();
        return;
      }
      if (operation === 'first-last-frame') {
        (videoFirstFrame ? videoLastFrameInputRef : videoFirstFrameInputRef).current?.click();
        return;
      }
      if ((operation === 'video-edit' || operation === 'video-extend' || operation === 'lip-sync') && supportsReferenceVideos) {
        videoReferenceVideosInputRef.current?.click();
        return;
      }
      if (supportsReferenceImages) {
        videoReferenceImagesInputRef.current?.click();
      } else if (supportsReferenceVideos) {
        videoReferenceVideosInputRef.current?.click();
      } else if (supportsReferenceAudios) {
        videoReferenceAudiosInputRef.current?.click();
      }
    };

    return (
      <section className="video-pro-input-section video-pro-reference-section">
          <header className="video-pro-section-heading">
            <div>
              <span>参考素材</span>
              <small>{materialSummary}</small>
            </div>
            <span className="video-pro-count-badge">{(videoFirstFrame ? 1 : 0) + (videoLastFrame ? 1 : 0) + operationFiles.length}</span>
          </header>
        <div className="video-pro-reference-grid">
          {videoFirstFrame ? (
            <figure className="video-pro-reference-card">
              <StudioVideoLocalPreview file={videoFirstFrame} alt="首帧参考图" />
              <figcaption>首帧</figcaption>
              <button type="button" aria-label="移除首帧" onClick={() => clearVideoFrameSlot('first')}><X size={13} /></button>
            </figure>
          ) : null}
          {videoLastFrame ? (
            <figure className="video-pro-reference-card">
              <StudioVideoLocalPreview file={videoLastFrame} alt="尾帧参考图" />
              <figcaption>尾帧</figcaption>
              <button type="button" aria-label="移除尾帧" onClick={() => clearVideoFrameSlot('last')}><X size={13} /></button>
            </figure>
          ) : null}
          {referenceFiles.map((item) => (
            <figure className="video-pro-reference-card" key={item.id}>
              <StudioVideoLocalPreview
                file={item.file}
                kind={item.role === 'reference_video' ? 'video' : item.role === 'reference_audio' ? 'audio' : 'image'}
                alt={item.file.name}
              />
              <figcaption>{videoReferenceRoleLabel(item.role)}</figcaption>
              <button type="button" aria-label={`移除${item.file.name}`} onClick={() => removeVideoReferenceFile(item.id)}><X size={13} /></button>
            </figure>
          ))}
          <button type="button" className="video-pro-reference-add" onClick={openPrimaryReferencePicker}>
            <Plus size={18} />
            <span>{isFrameOperation ? (videoFirstFrame ? '添加尾帧' : '添加首帧') : '添加素材'}</span>
            <small>{isFrameOperation || operation === 'text-to-video' ? '图片' : genericReferenceLabels.join(' / ') || '无需素材'}</small>
          </button>
        </div>
        {operation === 'text-to-video' ? (
          <p className="video-pro-reference-note">添加首帧后将自动切换到图生视频。</p>
        ) : null}
        {operation === 'first-last-frame' || genericReferenceLabels.length > 1 ? (
          <div className="video-pro-reference-type-actions" aria-label="选择参考素材类型">
            {operation === 'first-last-frame' ? (
              <>
                <button type="button" onClick={() => videoFirstFrameInputRef.current?.click()}><ImageIcon size={13} />首帧</button>
                <button type="button" onClick={() => videoLastFrameInputRef.current?.click()}><ImageIcon size={13} />尾帧</button>
              </>
            ) : null}
            {operation !== 'first-last-frame' && supportsReferenceImages ? <button type="button" onClick={() => videoReferenceImagesInputRef.current?.click()}><ImageIcon size={13} />图片</button> : null}
            {operation !== 'first-last-frame' && supportsReferenceVideos ? <button type="button" onClick={() => videoReferenceVideosInputRef.current?.click()}><Video size={13} />视频</button> : null}
            {operation !== 'first-last-frame' && supportsReferenceAudios ? <button type="button" onClick={() => videoReferenceAudiosInputRef.current?.click()}><Volume2 size={13} />音频</button> : null}
          </div>
        ) : null}
        <input
          ref={videoFirstFrameInputRef}
          className="studio-hidden-input"
          type="file"
          accept="image/*"
          onChange={(event) => updateVideoFrameSlot('first', event)}
        />
        <input
          ref={videoLastFrameInputRef}
          className="studio-hidden-input"
          type="file"
          accept="image/*"
          onChange={(event) => updateVideoFrameSlot('last', event)}
        />
        <input
          ref={videoReferenceImagesInputRef}
          className="studio-hidden-input"
          type="file"
          accept="image/*"
          multiple
          onChange={(event) => updateVideoReferenceFiles('reference_image', event)}
        />
        <input
          ref={videoReferenceVideosInputRef}
          className="studio-hidden-input"
          type="file"
          accept="video/*"
          multiple
          onChange={(event) => updateVideoReferenceFiles('reference_video', event)}
        />
        <input
          ref={videoReferenceAudiosInputRef}
          className="studio-hidden-input"
          type="file"
          accept="audio/*"
          multiple
          onChange={(event) => updateVideoReferenceFiles('reference_audio', event)}
        />
      </section>
    );
  }

  function renderVideoInputPanelPro() {
    const durationOptions = availableVideoDurationOptions();
    const aspectOptions = activeVideoCapabilities?.aspectRatios ?? ['16:9', '9:16', '1:1'];
    const currentSeconds = parseVideoDurationSeconds(videoDuration);
    const activeStylePreset = videoStylePresets.find((preset) => preset.id === videoStylePresetId);
    const finalPrompt = composeStudioVideoPrompt(videoPrompt, videoStylePresetId);

    return (
      <aside className="video-pro-input-panel" aria-label="视频生成输入">
        <section className="video-pro-input-section video-pro-prompt-section">
          <header className="video-pro-section-heading">
            <div><MessageSquare size={15} /><span>提示词</span></div>
            <button type="button" aria-label="清空提示词" title="清空提示词" onClick={() => setVideoPrompt('')}><Trash2 size={14} /></button>
          </header>
          <textarea
            value={videoPrompt}
            maxLength={1000}
            placeholder="描述主体、动作、镜头运动、光线与氛围……"
            onChange={(event) => setVideoPrompt(event.target.value)}
          />
          <span className="video-pro-prompt-count">{videoPrompt.length}/1000</span>
        </section>

        {renderVideoReferenceGridPro()}

        <section className="video-pro-input-section">
          <header className="video-pro-section-heading"><span>风格</span></header>
          <div className="video-pro-style-chips">
            {videoStylePresets.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className={videoStylePresetId === preset.id ? 'is-selected' : ''}
                onClick={() => setVideoStylePresetId(preset.id)}
              >
                {videoStylePresetId === preset.id ? <Check size={12} /> : null}
                {preset.label}
              </button>
            ))}
          </div>
          <details className="video-pro-final-prompt">
            <summary>
              <span><Eye size={14} />实际提交提示词</span>
              <small>{activeStylePreset?.prompt ? `已叠加 · ${activeStylePreset.label}` : '与输入一致'}</small>
              <ChevronDown size={14} />
            </summary>
            <p>{finalPrompt || '填写提示词后，这里会显示模型实际收到的完整内容。'}</p>
          </details>
        </section>

        <section className="video-pro-input-section video-pro-quick-config">
          <div className="video-pro-option-group">
            <header className="video-pro-section-heading"><span>时长</span><strong>{currentSeconds}s</strong></header>
            <div className="video-pro-segmented-options">
              {durationOptions.slice(0, 5).map((seconds) => (
                <button
                  key={seconds}
                  type="button"
                  className={currentSeconds === seconds ? 'is-selected' : ''}
                  onClick={() => patchVideoConfig({ durationSeconds: seconds })}
                >
                  {seconds}s
                </button>
              ))}
            </div>
          </div>
          <div className="video-pro-option-group">
            <header className="video-pro-section-heading"><span>画面比例</span><strong>{videoAspect}</strong></header>
            <div className="video-pro-segmented-options video-pro-segmented-options--ratio">
              {aspectOptions.slice(0, 6).map((ratio) => (
                <button
                  key={ratio}
                  type="button"
                  className={videoAspect === ratio ? 'is-selected' : ''}
                  onClick={() => patchVideoConfig({ aspectRatio: ratio })}
                >
                  {ratio === 'adaptive' ? '自适应' : ratio}
                </button>
              ))}
            </div>
          </div>
        </section>

        <details ref={videoAdvancedSettingsRef} id="video-pro-advanced-settings" className="video-pro-advanced-settings">
          <summary><span>高级设置</span><ChevronDown size={15} /></summary>
          <div className="video-pro-advanced-settings__body">
            <CanvasVideoModelControls
              config={buildStudioVideoGenerationConfig()}
              onPatchConfig={applyStudioVideoGenerationPatch}
            />
          </div>
        </details>

        <footer className="video-pro-input-footer">
          <button
            type="button"
            className={`video-pro-generate-button ${videoSubmitting ? 'is-cancel' : ''}`}
            disabled={!activeVideoProvider}
            onClick={() => videoSubmitting ? cancelActiveVideoGeneration() : void handlePrimaryAction()}
          >
            {videoSubmitting ? <X size={17} /> : <Sparkles size={17} />}
            {videoSubmitting ? '取消生成' : '生成视频'}
          </button>
          <small>{videoModelLabel(videoModel)} · {videoResolution} · {videoAspect} · {currentSeconds}s</small>
        </footer>
      </aside>
    );
  }

  function renderVideoPreviewPro() {
    const visibleResults = videoResults.filter((result) => matchesVideoResultFilter(result, videoResultFilter));
    const selectedResult = visibleResults.find((result) => result.id === selectedVideoResultId) ?? visibleResults[0];
    const playable = Boolean(selectedResult && isPlayableVideoResult(selectedResult));
    const statusLabel = videoSubmitting ? '生成中' : selectedResult?.error ? '生成失败' : playable ? '已完成' : '等待生成';
    const currentFinalPrompt = composeStudioVideoPrompt(videoPrompt, videoStylePresetId);
    const previewAspect = selectedResult?.aspect ?? videoAspect;
    const aspectPresentation = studioVideoAspectPresentation(previewAspect);
    const previewConfig = buildStudioVideoGenerationConfig().video ?? videoConfigV2;
    const previewReferenceFiles = videoReferenceFilesWithinLimits(videoReferenceFiles, previewConfig.operation, activeVideoMediaLimits);
    const previewMediaCounts = previewConfig.operation === 'image-to-video'
      ? { images: videoFirstFrame ? 1 : 0, videos: 0, audios: 0 }
      : previewConfig.operation === 'first-last-frame'
        ? { images: Number(Boolean(videoFirstFrame)) + Number(Boolean(videoLastFrame)), videos: 0, audios: 0 }
        : {
          images: previewReferenceFiles.filter((item) => item.role === 'reference_image').length,
          videos: previewReferenceFiles.filter((item) => item.role === 'reference_video').length,
          audios: previewReferenceFiles.filter((item) => item.role === 'reference_audio').length,
        };
    const previewInputValidation = validateVideoGenerationInputs(previewConfig, previewMediaCounts);
    const providerReady = !validateVideoProvider(activeVideoProvider);
    const promptReady = previewConfig.operation !== 'text-to-video' || Boolean(currentFinalPrompt);
    const playerStyle = {
      '--video-pro-player-aspect': aspectPresentation.cssAspectRatio,
    } as CSSProperties;

    return (
      <section className="video-pro-stage" aria-label="视频预览">
        <div
          className={`video-pro-player is-${aspectPresentation.orientation} ${videoSubmitting ? 'is-generating' : ''} ${selectedResult?.error ? 'is-error' : ''}`}
          data-aspect={previewAspect}
          style={playerStyle}
        >
          {playable ? (
            <video src={selectedResult?.dataUrl} controls playsInline preload="metadata" />
          ) : (
            <div className="video-pro-player__empty">
              <span className="video-pro-player__hero-icon">
                {videoSubmitting ? <Loader2 className="is-spinning" size={27} /> : selectedResult?.error ? <CircleX size={29} /> : <Play size={30} />}
              </span>
              <strong>{videoSubmitting ? '正在生成视频' : selectedResult?.error ? '生成没有完成' : '准备开始生成'}</strong>
              <p>{videoSubmitting ? '任务正在提交并轮询真实模型状态' : selectedResult?.error ? selectedResult.error : '完成左侧输入后，从配置栏底部开始生成'}</p>
              {!videoSubmitting && !selectedResult?.error ? (
                <div className="video-pro-player__preflight" aria-label="生成前检查">
                  <span className={providerReady ? 'is-ready' : ''}>{providerReady ? <CircleCheck size={12} /> : <Clock3 size={12} />}{providerReady ? '模型已配置' : '待配置模型'}</span>
                  <span className={promptReady ? 'is-ready' : ''}>{promptReady ? <CircleCheck size={12} /> : <Clock3 size={12} />}{previewConfig.operation === 'text-to-video' ? (promptReady ? '提示词已填写' : '待填写提示词') : '提示词可选'}</span>
                  <span className={previewInputValidation.ok ? 'is-ready' : ''}>{previewInputValidation.ok ? <CircleCheck size={12} /> : <Clock3 size={12} />}{previewInputValidation.ok ? '素材已就绪' : '待补充素材'}</span>
                </div>
              ) : null}
              {videoSubmitting ? <span className="video-pro-indeterminate-progress"><i /></span> : null}
            </div>
          )}
          <span className={`video-pro-player__status ${selectedResult?.error ? 'is-error' : ''}`}>{statusLabel}</span>
          {!playable ? (
            <div className="video-pro-player__controls" aria-hidden="true">
              <Pause size={17} />
              <span>00:00 / {selectedResult?.duration ?? videoDuration}</span>
              <i><b /></i>
              <Volume2 size={17} />
              <Maximize2 size={17} />
            </div>
          ) : null}
        </div>
        <footer className="video-pro-stage-meta">
          <div>
            <strong>{selectedResult ? `视频版本 ${Math.max(1, videoResults.length - videoResults.indexOf(selectedResult))}` : '新建视频任务'}</strong>
            <span>{selectedResult?.prompt || currentFinalPrompt || '等待输入提示词'}</span>
          </div>
          <div className="video-pro-stage-specs">
            <span>{videoProviderLabel(activeVideoProvider)}</span>
            <span>{videoModelLabel(selectedResult?.model ?? videoModel)}</span>
            <span>{selectedResult?.resolution ?? videoResolution}</span>
            <span>{selectedResult?.aspect ?? videoAspect}</span>
            <span>{selectedResult?.duration ?? videoDuration}</span>
          </div>
          {selectedResult && !selectedResult.error ? (
            <div className="video-pro-stage-actions">
              <button type="button" disabled={!selectedResult.dataUrl} onClick={() => void addVideoResultToCanvas(selectedResult)}><Workflow size={14} /> 加入画布</button>
              <button type="button" disabled={!selectedResult.dataUrl} onClick={() => void downloadVideoResult(selectedResult)}><Download size={14} /> 下载</button>
            </div>
          ) : selectedResult?.error ? (
            <button type="button" className="video-pro-stage-retry" disabled={videoSubmitting} onClick={() => void retryVideoResult(selectedResult)}><RefreshCw size={14} /> 重试</button>
          ) : null}
        </footer>
      </section>
    );
  }

  function renderVideoResultsPanelPro() {
    const filteredResults = videoResults.filter((result) => matchesVideoResultFilter(result, videoResultFilter));
    const selectedResult = filteredResults.find((result) => result.id === selectedVideoResultId) ?? filteredResults[0];

    return (
      <div className="video-pro-results-panel">
        <div className="video-pro-result-filter">
          <select value={videoResultFilter} aria-label="筛选视频版本" onChange={(event) => setVideoResultFilter(event.target.value as VideoStudioResultFilter)}>
            <option value="all">全部版本</option>
            <option value="ready">已完成</option>
            <option value="error">生成失败</option>
          </select>
          <span>{videoResults.length}</span>
        </div>

        <div className="video-pro-result-list">
          {videoSubmitting ? (
            <article className="video-pro-result-card is-generating">
              <span className="video-pro-result-card__media"><Loader2 className="is-spinning" size={18} /></span>
              <div><strong>新版本</strong><small>{videoDuration} · {videoAspect} · {videoResolution}</small></div>
              <em>生成中</em>
            </article>
          ) : null}
          {filteredResults.map((result, index) => {
            const playable = isPlayableVideoResult(result);
            const selected = selectedResult?.id === result.id;
            const versionNumber = videoResults.length - videoResults.indexOf(result);
            return (
              <article key={result.id} className={`video-pro-result-card ${selected ? 'is-selected' : ''} ${result.error ? 'is-error' : ''}`}>
                <button type="button" className="video-pro-result-card__select" onClick={() => setSelectedVideoResultId(result.id)}>
                  <span className="video-pro-result-card__media">
                    {result.posterDataUrl ? <img src={result.posterDataUrl} alt="" /> : playable ? <video src={result.dataUrl} muted playsInline preload="metadata" /> : result.error ? <CircleX size={18} /> : <Video size={18} />}
                    <small>{result.duration}</small>
                  </span>
                  <span className="video-pro-result-card__copy">
                    <strong>版本 {versionNumber}</strong>
                    <span>{result.resolution} · {result.aspect} · {videoModelLabel(result.model)}</span>
                    <small>{result.createdAt ? new Date(result.createdAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }) : `结果 ${index + 1}`}</small>
                  </span>
                </button>
                <span className={`video-pro-result-card__status ${result.error ? 'is-error' : playable ? 'is-ready' : ''}`}>
                  {result.error ? '失败' : playable ? '已完成' : '待处理'}
                </span>
                <div className="video-pro-result-card__actions">
                  <button type="button" disabled={!result.dataUrl || Boolean(result.error)} aria-label={`下载版本 ${versionNumber}`} onClick={() => void downloadVideoResult(result)}><Download size={14} /></button>
                  <button type="button" aria-label={`删除版本 ${versionNumber}`} onClick={() => void deleteVideoResult(result)}><Trash2 size={14} /></button>
                </div>
              </article>
            );
          })}
          {!videoSubmitting && !filteredResults.length ? (
            <div className="video-pro-results-empty">
              <Video size={22} />
              <strong>{videoResults.length ? '当前筛选没有结果' : '还没有生成结果'}</strong>
              <p>完成一次真实生成后，版本缩略图会出现在这里。</p>
            </div>
          ) : null}
        </div>
        <button type="button" className="video-pro-results-more" onClick={() => setVideoBottomTab('versions')}>查看全部版本 <ChevronDown size={14} /></button>
      </div>
    );
  }

  function renderVideoAssistantPanelPro() {
    const actions = getAssistantActions();
    return (
      <div className="video-pro-assistant-panel">
        <div className="video-pro-assistant-messages">
          {assistantMessages.map((message) => (
            <p key={message.id} className={`studio-assistant-message studio-assistant-message--${message.role} ${message.tone === 'error' ? 'is-error' : ''}`}>
              {message.text}
            </p>
          ))}
          {agentLoading ? <p className="studio-assistant-message studio-assistant-message--assistant">正在请求 {activeTextProvider?.model ?? '模型'}...</p> : null}
        </div>
        {referenceImagePreviews.length ? (
          <section className="studio-assistant-reference-tray video-pro-assistant-reference-tray" aria-label="已载入参考图">
            <div className="studio-assistant-reference-tray__header">
              <span><ImageIcon size={13} />参考图</span>
              <span className="video-pro-assistant-reference-actions">
                <strong>{referenceImagePreviews.length}/10</strong>
                <button type="button" onClick={clearReferenceImages}>清空</button>
              </span>
            </div>
            <div className="studio-assistant-reference-tray__list">
              {referenceImagePreviews.map((image, index) => (
                <figure className="studio-assistant-reference-card" key={image.key} title={image.name}>
                  <button
                    className="studio-assistant-reference-card__preview"
                    type="button"
                    aria-label={`预览参考图 ${index + 1}`}
                    onClick={() => setSelectedReferencePreviewKey(image.key)}
                  >
                    <img src={image.url} alt="" />
                    <span>{index + 1}</span>
                  </button>
                  <figcaption>{compactFileLabel(image.name)}</figcaption>
                  <button
                    className="studio-assistant-reference-card__remove"
                    type="button"
                    aria-label={`删除参考图 ${image.name}`}
                    title="删除参考图"
                    onClick={() => removeReferenceImage(image.key)}
                  >
                    <X size={12} />
                  </button>
                </figure>
              ))}
            </div>
          </section>
        ) : null}
        {actions.length ? (
          <div className="studio-assistant-context video-pro-assistant-actions">
            {actions.map((action) => {
              const ActionIcon = action.icon;
              return (
                <button
                  key={action.id}
                  className={action.selected ? 'is-selected' : ''}
                  type="button"
                  disabled={agentLoading || Boolean(activeTextProviderIssue)}
                  title={activeTextProviderIssue ?? action.label}
                  onClick={() => void action.run()}
                >
                  {action.selected ? <Check size={13} /> : <ActionIcon size={13} />}
                  {action.label}
                </button>
              );
            })}
          </div>
        ) : null}
        <select
          className={activeTextProviderReady ? 'video-pro-assistant-model' : 'video-pro-assistant-model is-provider-unavailable'}
          value={activeTextProvider?.id ?? ''}
          title={activeTextProviderIssue ?? '选择已连接的文本模型'}
          onChange={(event) => selectUsableTextProvider(event.target.value)}
        >
          {textProviders.map((provider) => (
            <option key={provider.id} value={provider.id} disabled={!isTextProviderUsable(provider)}>{textProviderDropdownLabel(provider)}</option>
          ))}
        </select>
        <div
          className={`studio-assistant-composer video-pro-assistant-composer ${assistantComposerDragActive ? 'is-image-dragging' : ''}`.trim()}
          onDragEnter={handleAssistantComposerDragEnter}
          onDragOver={handleAssistantComposerDragOver}
          onDragLeave={handleAssistantComposerDragLeave}
          onDrop={handleAssistantComposerDrop}
        >
          <textarea
            value={assistantInput}
            placeholder="输入消息，拖拽或粘贴参考图"
            onPaste={handleAssistantComposerPaste}
            onChange={(event) => setAssistantInput(event.target.value)}
          />
          <button type="button" disabled={agentLoading || Boolean(activeTextProviderIssue)} title={activeTextProviderIssue ?? '发送'} onClick={() => void handleAssistantSend()}>
            {agentLoading ? <Loader2 className="is-spinning" size={15} /> : <Send size={15} />} 发送
          </button>
        </div>
      </div>
    );
  }

  function renderVideoRightPanelPro() {
    const selectedResult = videoResults.find((result) => result.id === selectedVideoResultId) ?? videoResults[0];
    const playable = Boolean(selectedResult && isPlayableVideoResult(selectedResult));
    const versionNumber = selectedResult
      ? Math.max(1, videoResults.length - videoResults.indexOf(selectedResult))
      : videoResults.length + 1;
    const statusLabel = videoSubmitting
      ? '生成中'
      : selectedResult?.error
        ? '失败'
        : playable
          ? '已完成'
          : '待生成';
    const detailPrompt = selectedResult?.prompt || composeStudioVideoPrompt(videoPrompt, videoStylePresetId);

    return (
      <aside className="video-pro-side-panel video-pro-version-panel" aria-label="当前版本详情">
        <header className="video-pro-version-panel__header">
          <div>
            <strong>版本详情</strong>
            <small>版本 {versionNumber}</small>
          </div>
          <span className={`video-pro-connection video-pro-connection--${activeVideoProvider?.status ?? 'idle'}`}>
            {statusText(activeVideoProvider?.status)}
          </span>
        </header>

        <div className="video-pro-version-detail">
          <section className="video-pro-version-summary">
            <div className={`video-pro-version-summary__media ${selectedResult?.error ? 'is-error' : ''}`}>
              {selectedResult?.posterDataUrl ? (
                <img src={selectedResult.posterDataUrl} alt="当前视频版本封面" />
              ) : playable ? (
                <video src={selectedResult?.dataUrl} muted playsInline preload="metadata" />
              ) : videoSubmitting ? (
                <Loader2 className="is-spinning" size={22} />
              ) : selectedResult?.error ? (
                <CircleX size={22} />
              ) : (
                <Video size={22} />
              )}
            </div>
            <div>
              <strong>{selectedResult ? `视频版本 ${versionNumber}` : '新建视频任务'}</strong>
              <span className={selectedResult?.error ? 'is-error' : playable ? 'is-ready' : ''}>{statusLabel}</span>
              <small>{selectedResult?.createdAt
                ? new Date(selectedResult.createdAt).toLocaleString('zh-CN', { hour12: false })
                : '尚未提交'}</small>
            </div>
          </section>

          <section className="video-pro-version-section">
            <header><strong>生成参数</strong></header>
            <dl className="video-pro-version-specs">
              <div><dt>模型</dt><dd>{videoModelLabel(selectedResult?.model ?? videoModel)}</dd></div>
              <div><dt>服务</dt><dd>{videoProviderLabel(activeVideoProvider)}</dd></div>
              <div><dt>分辨率</dt><dd>{selectedResult?.resolution ?? videoResolution}</dd></div>
              <div><dt>画面比例</dt><dd>{selectedResult?.aspect ?? videoAspect}</dd></div>
              <div><dt>时长</dt><dd>{selectedResult?.duration ?? videoDuration}</dd></div>
              <div><dt>模式</dt><dd>{videoOperationLabels[videoConfigV2.operation]}</dd></div>
            </dl>
          </section>

          <section className="video-pro-version-section">
            <header><strong>提交 Prompt</strong></header>
            <p>{detailPrompt || '等待填写提示词'}</p>
          </section>

          {selectedResult?.error ? <p className="video-pro-version-error">{selectedResult.error}</p> : null}

          {selectedResult ? (
            <div className="video-pro-version-actions">
              {selectedResult.error ? (
                <button type="button" disabled={videoSubmitting} onClick={() => void retryVideoResult(selectedResult)}><RefreshCw size={14} /> 重试</button>
              ) : (
                <>
                  <button type="button" disabled={!selectedResult.dataUrl} onClick={() => void addVideoResultToCanvas(selectedResult)}><Workflow size={14} /> 加入画布</button>
                  <button type="button" disabled={!selectedResult.dataUrl} onClick={() => void downloadVideoResult(selectedResult)}><Download size={14} /> 下载</button>
                </>
              )}
              <button type="button" className="is-danger" aria-label={`删除版本 ${versionNumber}`} onClick={() => void deleteVideoResult(selectedResult)}><Trash2 size={14} /></button>
            </div>
          ) : null}
        </div>
      </aside>
    );
  }

  function renderVideoBottomDockPro() {
    const selectedResult = videoResults.find((result) => result.id === selectedVideoResultId) ?? videoResults[0];
    const hasDockContent = videoTasks.length > 0 || videoResults.length > 0;
    if (!hasDockContent) {
      return (
        <section className="video-pro-bottom-dock is-empty" aria-label="版本和生成队列">
          <div className="video-pro-bottom-empty-state">
            <span><Video size={17} /></span>
            <div><strong>版本与生成队列</strong><small>完成首次生成后，真实任务状态和版本会显示在这里。</small></div>
          </div>
        </section>
      );
    }
    return (
      <section className={`video-pro-bottom-dock ${videoDockCollapsed ? 'is-collapsed' : ''}`} aria-label="版本和生成队列">
        <header className="video-pro-bottom-tabs">
          <div role="tablist" aria-label="版本与队列">
            <button type="button" role="tab" aria-selected={videoBottomTab === 'versions'} className={videoBottomTab === 'versions' ? 'is-selected' : ''} onClick={() => setVideoBottomTab('versions')}>版本</button>
            <button type="button" role="tab" aria-selected={videoBottomTab === 'queue'} className={videoBottomTab === 'queue' ? 'is-selected' : ''} onClick={() => setVideoBottomTab('queue')}>生成队列</button>
          </div>
          <div className="video-pro-bottom-tabs__meta">
            <span>{videoSubmitting ? '1 个任务运行中' : `${videoTasks.length} 个任务 · ${videoResults.length} 个版本`}</span>
            <button
              type="button"
              className="video-pro-bottom-collapse"
              aria-label={videoDockCollapsed ? '展开底部栏' : '折叠底部栏'}
              title={videoDockCollapsed ? '展开底部栏' : '折叠底部栏'}
              onClick={() => setVideoDockCollapsed((current) => !current)}
            >
              <ChevronDown size={14} />
            </button>
          </div>
        </header>

        {!videoDockCollapsed && videoBottomTab === 'versions' ? (
          <div className="video-pro-bottom-versions">
            {videoResults.map((result, index) => {
              const playable = isPlayableVideoResult(result);
              const versionNumber = videoResults.length - index;
              return (
                <article key={result.id} className={`video-pro-bottom-version ${selectedResult?.id === result.id ? 'is-selected' : ''} ${result.error ? 'is-error' : ''}`}>
                  <button type="button" onClick={() => setSelectedVideoResultId(result.id)}>
                    <span>{result.posterDataUrl ? <img src={result.posterDataUrl} alt="" /> : playable ? <video src={result.dataUrl} muted playsInline preload="metadata" /> : result.error ? <CircleX size={18} /> : <Video size={18} />}</span>
                    <strong>版本 {versionNumber}</strong>
                    <small>{result.error ? '失败' : playable ? '已完成' : '待处理'} · {result.duration}</small>
                  </button>
                  <button type="button" className="video-pro-bottom-version__delete" aria-label={`删除版本 ${versionNumber}`} onClick={() => void deleteVideoResult(result)}><Trash2 size={13} /></button>
                </article>
              );
            })}
            {!videoResults.length ? <div className="video-pro-bottom-versions-empty"><Video size={18} /><span>任务完成后，视频版本会显示在这里。</span></div> : null}
            <button type="button" className="video-pro-bottom-regenerate" disabled={videoSubmitting} onClick={() => void handlePrimaryAction()}><Plus size={18} /><span>{videoResults.length ? '重新生成' : '开始生成'}</span></button>
          </div>
        ) : !videoDockCollapsed ? (
          <div className="video-pro-queue-list">
            {videoTasks.map((task) => {
              const isActive = task.status === 'running' || task.status === 'cancelling';
              const statusLabel = task.status === 'running'
                ? '生成中'
                : task.status === 'cancelling'
                  ? '取消中'
                  : task.status === 'completed'
                    ? '已完成'
                    : task.status === 'failed'
                      ? '失败'
                      : '已取消';
              return (
                <article key={task.id} className={`video-pro-queue-row ${isActive ? 'is-active' : task.status === 'failed' ? 'is-error' : task.status === 'completed' ? 'is-ready' : 'is-cancelled'}`}>
                  <span className="video-pro-queue-thumb">{isActive ? <Loader2 className="is-spinning" size={17} /> : task.status === 'completed' ? <CircleCheck size={17} /> : <CircleX size={17} />}</span>
                  <div title={task.error || task.prompt}><strong>{task.prompt || '视频生成任务'}</strong><small>{task.providerLabel} · {videoModelLabel(task.model)} · {task.duration}{task.resultIds?.length ? ` · ${task.resultIds.length} 个结果` : ''}</small></div>
                  <span>{statusLabel}</span><i><b /></i>
                  <em>
                    {task.status === 'running' ? <button type="button" onClick={cancelActiveVideoGeneration}><X size={12} />取消</button> : null}
                    {task.status === 'cancelling' ? '取消中' : null}
                    {!isActive ? (task.durationMs ? `${Math.max(1, Math.round(task.durationMs / 1000))}s` : '—') : null}
                  </em>
                </article>
              );
            })}
            {!videoTasks.length ? <div className="video-pro-queue-empty">还没有任务记录。开始生成后，真实状态会显示在这里。</div> : null}
          </div>
        ) : null}
      </section>
    );
  }

  function renderVideoStudioPro() {
    const modelOptions = videoModelSelectOptions(activeVideoProvider);
    const supportsImageToVideo = activeVideoVariant?.operations.includes('image-to-video') ?? true;
    const advancedOperationActive = videoConfigV2.operation !== 'text-to-video' && videoConfigV2.operation !== 'image-to-video';
    const revealAdvancedVideoModes = () => {
      if (!videoAdvancedSettingsRef.current) return;
      videoAdvancedSettingsRef.current.open = true;
      videoAdvancedSettingsRef.current.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    };
    return (
      <main className="video-pro-shell studio-shell--video">
        <CanvasWorkspaceRail
          projectName={projectName}
          activeView="video"
          quickCreateMode="workspace"
          onOpenProjects={onOpenProjects}
          onOpenCanvas={onOpenCanvas}
          onOpenImageStudio={() => onModeChange('image')}
          onOpenVideoStudio={() => onModeChange('video')}
          onOpenAssetLibrary={onOpenAssetLibrary}
          onOpenKnowledge={onOpenKnowledge}
          onOpenSettings={onOpenSettings}
        />

        <header className="video-pro-topbar">
          <div className="video-pro-brand">
            <span><Video size={18} /></span>
            <strong>视频工作台</strong>
          </div>
          <button type="button" className="video-pro-project-selector" onClick={onOpenProjects}>
            <span>项目：{projectName ?? '当前项目'}</span><ChevronDown size={15} />
          </button>
          <div className="video-pro-mode-switch" role="tablist" aria-label="视频生成模式">
            <button type="button" role="tab" aria-selected={videoConfigV2.operation === 'text-to-video'} className={videoConfigV2.operation === 'text-to-video' ? 'is-selected' : ''} onClick={() => switchPrimaryVideoOperation('text-to-video')}>文生视频</button>
            <button type="button" role="tab" aria-selected={videoConfigV2.operation === 'image-to-video'} disabled={!supportsImageToVideo} className={videoConfigV2.operation === 'image-to-video' ? 'is-selected' : ''} onClick={() => switchPrimaryVideoOperation('image-to-video')}>图生视频</button>
            <button
              type="button"
              role="tab"
              aria-controls="video-pro-advanced-settings"
              aria-selected={advancedOperationActive}
              className={advancedOperationActive ? 'is-selected' : ''}
              title={advancedOperationActive ? videoOperationLabels[videoConfigV2.operation] : '打开更多生成模式'}
              onClick={revealAdvancedVideoModes}
            >
              {advancedOperationActive ? videoOperationLabels[videoConfigV2.operation] : '更多模式'}
            </button>
          </div>
          <div className="video-pro-topbar-actions">
            <label className="video-pro-provider-picker">
              <Clapperboard size={15} />
              <span>服务</span>
              <select
                value={activeVideoProvider?.id ?? ''}
                disabled={!selectableVideoProviders.length}
                aria-label="视频服务商"
                onChange={(event) => setActiveVideoProvider(event.target.value)}
              >
                {selectableVideoProviders.map((provider) => (
                  <option key={provider.id} value={provider.id}>{videoProviderLabel(provider)}</option>
                ))}
              </select>
            </label>
            <label className="video-pro-model-picker">
              <Video size={15} />
              <span>模型</span>
              <select value={videoModel} disabled={!activeVideoProvider} aria-label="视频模型" onChange={(event) => patchVideoConfig({ variant: event.target.value })}>
                {modelOptions.map((model) => {
                  const optionVariant = getVideoModelVariantDefinition(
                    activeVideoProvider?.family ?? inferVideoModelFamily(model) ?? 'seedance2',
                    model,
                  );
                  return (
                    <option key={model} value={model} disabled={optionVariant?.availability === 'pending'}>
                      {videoModelLabel(model)}
                    </option>
                  );
                })}
              </select>
            </label>
            <button type="button" className="video-pro-settings-button" aria-label="模型设置" title="模型设置" onClick={() => setShowVideoModelSettings(true)}><SlidersHorizontal size={16} /></button>
            <button
              type="button"
              className="video-pro-utility-button"
              onClick={() => {
                setVideoBottomTab('queue');
                setVideoDockCollapsed(false);
              }}
            >
              <ListTodo size={15} /> 任务队列 <b>{videoTasks.length + (videoSubmitting ? 1 : 0)}</b>
            </button>
            <button
              type="button"
              className="video-pro-utility-button"
              onClick={() => {
                setVideoBottomTab('versions');
                setVideoDockCollapsed(false);
              }}
            >
              <Clock3 size={15} /> 历史版本 <b>{videoResults.length}</b>
            </button>
            <button type="button" className="video-pro-settings-button" aria-label="返回无限画布" title="返回无限画布" onClick={onOpenCanvas}><Workflow size={16} /></button>
          </div>
        </header>

        <section className={`video-pro-workspace ${
          videoTasks.length || videoResults.length
            ? videoDockCollapsed ? 'is-dock-collapsed' : ''
            : 'is-dock-empty'
        }`.trim()}>
          {renderVideoInputPanelPro()}
          {renderVideoPreviewPro()}
          {renderVideoRightPanelPro()}
          {renderVideoBottomDockPro()}
        </section>

        {renderVideoModelSettings()}
        {selectedReferencePreview ? (
          <div className="studio-reference-preview-backdrop" role="presentation" onClick={() => setSelectedReferencePreviewKey(undefined)}>
            <section className="studio-reference-preview-dialog" role="dialog" aria-modal="true" aria-label={`参考图预览：${selectedReferencePreview.name}`} onClick={(event) => event.stopPropagation()}>
              <header><span>{selectedReferencePreview.name}</span><button type="button" aria-label="关闭参考图预览" onClick={() => setSelectedReferencePreviewKey(undefined)}><X size={16} /></button></header>
              <img src={selectedReferencePreview.url} alt={selectedReferencePreview.name} />
            </section>
          </div>
        ) : null}
        <ToastViewport />
      </main>
    );
  }

  if (shouldUseVideoStudioPro(mode)) {
    return renderVideoStudioPro();
  }

  const ActiveIcon = activeMode.icon;
  const primaryBusy = agentLoading || knowledgePromptLoading || (mode === 'image' && imageSubmitting) || (mode === 'video' && videoSubmitting);
  const assistantActions = getAssistantActions();
  const workspaceActiveView = mode === 'video' ? 'video' : 'image';

  return (
    <main className={`studio-shell studio-shell--${mode}`}>
      <CanvasWorkspaceRail
        projectName={projectName}
        activeView={workspaceActiveView}
        quickCreateMode="workspace"
        onOpenProjects={onOpenProjects}
        onOpenCanvas={onOpenCanvas}
        onOpenImageStudio={() => onModeChange('image')}
        onOpenVideoStudio={() => onModeChange('video')}
        onOpenAssetLibrary={onOpenAssetLibrary}
        onOpenKnowledge={onOpenKnowledge}
        onOpenSettings={onOpenSettings}
      />
      <input
        ref={folderInputRef}
        className="studio-hidden-input"
        type="file"
        accept="image/*"
        multiple
        onChange={updateFolder}
      />

      <header className="studio-topbar">
        <div className="studio-workspace-heading">
          <span className="studio-workspace-heading__icon" aria-hidden="true">
            <ActiveIcon size={19} />
          </span>
          <div>
            <span>{projectName ?? '当前项目'}</span>
            <h1>{activeMode.label}工作台</h1>
          </div>
        </div>
        <div className="studio-topbar-actions">
          <button className="ghost-button" type="button" onClick={() => (mode === 'video' ? setShowVideoModelSettings(true) : onOpenSettings())}>
            <SlidersHorizontal size={16} />
            模型设置
          </button>
          <button className="primary-button" type="button" onClick={onOpenCanvas}>
            <Workflow size={16} />
            无限画布
          </button>
        </div>
      </header>

      <section className="studio-layout">
        <aside className="studio-control-panel">
          <div className="studio-panel-title">
            <ActiveIcon size={18} />
            <strong>{activeMode.label}</strong>
          </div>
          {renderControls()}
          <button className="studio-launch-button" type="button" disabled={primaryBusy} onClick={() => void handlePrimaryAction()}>
            {primaryBusy ? <Loader2 className="is-spinning" size={18} /> : <Sparkles size={18} />}
            {mode === 'agent' ? (agentLoading ? '执行中...' : '开始执行') : mode === 'video' ? (videoSubmitting ? '生成中...' : '生成视频') : imageSubmitting ? '提交中...' : '开始生成'}
          </button>
        </aside>

        <section className="studio-stage" aria-label="生成结果">
          {renderStage()}
        </section>

        <aside className="studio-assistant">
          <header>
            <span>
              <Bot size={17} />
              {mode === 'agent' ? '追问与参考' : mode === 'video' ? '结果与助手' : 'AI助手'}
            </span>
            <div className="studio-assistant-header-actions">
              <strong>{textProviderConnectionLabel(activeTextProvider)}</strong>
              <button
                type="button"
                title="清空 AI 助手消息和输入框"
                aria-label="清空 AI 助手内容"
                disabled={agentLoading}
                onClick={clearAssistantContent}
              >
                <Trash2 size={13} />
                清空
              </button>
            </div>
          </header>
          <div className="studio-assistant-canvas">
            {mode === 'video' ? renderVideoResultRail() : null}
            {assistantMessages.map((message) => (
              <p
                key={message.id}
                className={`studio-assistant-message studio-assistant-message--${message.role} ${message.tone === 'error' ? 'is-error' : ''}`}
              >
                {message.text}
              </p>
            ))}
            {agentLoading ? (
              <p className="studio-assistant-message studio-assistant-message--assistant">
                正在请求 {activeTextProvider?.model ?? '模型'}...
              </p>
            ) : null}
          </div>
          {mode !== 'agent' && assistantActions.length ? (
            <div className="studio-assistant-context">
              {assistantActions.map((action) => {
                const ActionIcon = action.icon;
                return (
                  <button
                    key={action.id}
                    className={action.selected ? 'is-selected' : ''}
                    type="button"
                    disabled={agentLoading || Boolean(activeTextProviderIssue)}
                    title={activeTextProviderIssue ?? action.label}
                    onClick={() => void action.run()}
                  >
                    {action.selected ? <Check size={13} /> : <ActionIcon size={13} />}
                    {action.label}
                  </button>
                );
              })}
            </div>
          ) : null}
          {mode !== 'agent' ? (
            <select
              className={activeTextProviderReady ? '' : 'is-provider-unavailable'}
              value={activeTextProvider?.id ?? ''}
              title={activeTextProviderIssue ?? '选择已连接的文本模型'}
              onChange={(event) => selectUsableTextProvider(event.target.value)}
            >
              {textProviders.map((provider) => (
                <option
                  key={provider.id}
                  value={provider.id}
                  disabled={!isTextProviderUsable(provider)}
                >
                  {textProviderDropdownLabel(provider)}
                </option>
              ))}
            </select>
          ) : null}
          {referenceImagePreviews.length ? (
            <section className="studio-assistant-reference-tray" aria-label="已载入参考图">
              <div className="studio-assistant-reference-tray__header">
                <span>
                  <ImageIcon size={13} />
                  参考图
                </span>
                <strong>{referenceImagePreviews.length}/10</strong>
              </div>
              <div className="studio-assistant-reference-tray__list">
                {referenceImagePreviews.map((image, index) => (
                  <figure className="studio-assistant-reference-card" key={image.key} title={image.name}>
                    <button
                      className="studio-assistant-reference-card__preview"
                      type="button"
                      aria-label={`预览参考图 ${index + 1}`}
                      onClick={() => setSelectedReferencePreviewKey(image.key)}
                    >
                      <img src={image.url} alt="" />
                      <span>{index + 1}</span>
                    </button>
                    <figcaption>{compactFileLabel(image.name)}</figcaption>
                    <button
                      className="studio-assistant-reference-card__remove"
                      type="button"
                      aria-label={`删除参考图 ${image.name}`}
                      title="删除参考图"
                      onClick={() => removeReferenceImage(image.key)}
                    >
                      <X size={12} />
                    </button>
                  </figure>
                ))}
              </div>
            </section>
          ) : null}
          <div
            className={`studio-assistant-composer ${assistantComposerDragActive ? 'is-image-dragging' : ''}`.trim()}
            onDragEnter={handleAssistantComposerDragEnter}
            onDragOver={handleAssistantComposerDragOver}
            onDragLeave={handleAssistantComposerDragLeave}
            onDrop={handleAssistantComposerDrop}
          >
            <textarea
              value={assistantInput}
              placeholder={mode === 'agent' ? '追问当前结果，拖拽或粘贴参考图' : '输入消息，拖拽或粘贴参考图'}
              onPaste={handleAssistantComposerPaste}
              onChange={(event) => setAssistantInput(event.target.value)}
            />
            <button
              type="button"
              disabled={agentLoading || Boolean(activeTextProviderIssue)}
              title={activeTextProviderIssue ?? '发送'}
              onClick={() => void handleAssistantSend()}
            >
              {agentLoading ? <Loader2 className="is-spinning" size={15} /> : <Send size={15} />}
              发送
            </button>
          </div>
        </aside>
      </section>
      {renderVideoModelSettings()}
      {selectedImageResult ? (
        <StudioImageDetailModal
          result={selectedImageResult}
          onClose={() => setSelectedImageResult(undefined)}
          onDownload={downloadImageResult}
        />
      ) : null}
      {selectedReferencePreview ? (
        <div
          className="studio-reference-preview-backdrop"
          role="presentation"
          onClick={() => setSelectedReferencePreviewKey(undefined)}
        >
          <section
            className="studio-reference-preview-dialog"
            role="dialog"
            aria-modal="true"
            aria-label={`参考图预览：${selectedReferencePreview.name}`}
            onClick={(event) => event.stopPropagation()}
          >
            <header>
              <span>{selectedReferencePreview.name}</span>
              <button
                type="button"
                aria-label="关闭参考图预览"
                onClick={() => setSelectedReferencePreviewKey(undefined)}
              >
                <X size={16} />
              </button>
            </header>
            <img src={selectedReferencePreview.url} alt={selectedReferencePreview.name} />
          </section>
        </div>
      ) : null}
      <ToastViewport />
    </main>
  );
}
