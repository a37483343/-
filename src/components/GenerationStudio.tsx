import {
  Bot,
  BrainCircuit,
  ChevronDown,
  Check,
  Clapperboard,
  Eye,
  EyeOff,
  ExternalLink,
  FolderOpen,
  Gauge,
  House,
  ImageIcon,
  Download,
  KeyRound,
  Loader2,
  MessageSquare,
  Monitor,
  Play,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  Video,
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
  type WheelEvent as ReactWheelEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { composeImagePromptWithKnowledge, type ComposeImagePromptResult } from '../knowledge-base/imagePromptComposer';
import { searchKnowledge } from '../knowledge-base/knowledgeSearch';
import { imageGenerationDimensionsLabel, resolveImageGenerationDimensions } from '../services/imageDimensions';
import { generateImagesByCount, testImageProvider } from '../services/imageGeneration';
import { callLLM, type GenerateImageInput, type ImageGenerationSize, type LLMImageAttachment, type ProviderConfig } from '../services/llm';
import { providerTypeLabel, useApiStore } from '../store/apiStore';
import { useToastStore } from '../store/toastStore';
import { useWorkflowStore } from '../store/workflowStore';
import type { ImageProviderConfig } from '../types';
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
import { ToastViewport } from './ToastViewport';

export type StudioMode = 'image' | 'video' | 'agent';

interface GenerationStudioProps {
  mode: StudioMode;
  onBackHome: () => void;
  onModeChange: (mode: StudioMode) => void;
  onOpenCanvas: () => void;
}

interface AssistantMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  tone?: 'normal' | 'error';
}

interface ImageResult {
  id: string;
  prompt: string;
  ratio: string;
  resolution: string;
  providerLabel: string;
  model: string;
  createdAt?: string;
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

interface ReferenceImagePreview {
  key: string;
  name: string;
  url: string;
}

interface VideoDraft {
  id: string;
  prompt: string;
  duration: string;
  aspect: string;
  fps: string;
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
const videoModelOptions = [
  { value: 'veo-3', label: 'Veo 3（Google）' },
  { value: 'seedance-2', label: 'Seedance 2.0' },
  { value: 'kling-2.1', label: '可灵 2.1' },
  { value: 'hailuo-02', label: '海螺 02' },
  { value: 'vidu-q1', label: 'VIDU Q1' },
  { value: 'runway-gen-4', label: 'Runway Gen-4' },
  { value: 'luma-ray-2', label: 'Luma Ray 2' },
  { value: 'pika-2.2', label: 'Pika 2.2' },
];
const durationOptions = ['5s', '8s', '12s', '20s'];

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
  videoPrompt: string;
  videoDuration: string;
  videoFps: string;
  videoAspect: string;
  videoFrames: File[];
  videoDraft?: VideoDraft;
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

const textImageModelPattern = /(gpt-image|dall|imagen|image-preview|nano-banana|stable-diffusion|flux|midjourney)/i;
const STUDIO_IMAGE_RESULTS_STORAGE_PREFIX = 'dark-ai-studio-image-results-v1';
const STUDIO_REFERENCE_IMAGES_STORAGE_PREFIX = 'dark-ai-studio-reference-images-v1';
const STUDIO_UNDO_LIMIT = 40;
const STUDIO_ASSISTANT_LLM_IMAGE_MAX_EDGE = 1280;
const IMAGE_LOADING_MESSAGES = [
  '正在等待模型返回...',
  '正在处理高清输出...',
  '正在保存到本地素材库...',
];
const STUDIO_IMAGE_ASSET_SAVE_TIMEOUT_MS = 60000;

function videoModelLabel(value: string) {
  return videoModelOptions.find((option) => option.value === value)?.label ?? value;
}

function fileSummary(files: File[]) {
  if (!files.length) {
    return '';
  }
  if (files.length === 1) {
    return files[0].name;
  }
  return `${files[0].name} 等 ${files.length} 个文件`;
}

function isImageFile(file: File) {
  return file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|avif|heic|heif)$/i.test(file.name);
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
    { id: 'assistant-ready', role: 'assistant', text: '当前工作台已就绪，可以发送需求或调整左侧参数。' },
  ];
}

function studioImageResultsStorageKey(projectId?: string | null) {
  return `${STUDIO_IMAGE_RESULTS_STORAGE_PREFIX}:${projectId ?? 'default'}`;
}

function studioReferenceImagesStorageKey(projectId?: string | null) {
  return `${STUDIO_REFERENCE_IMAGES_STORAGE_PREFIX}:${projectId ?? 'default'}`;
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
  const labels: Record<string, string> = {
    'gpt-image-2': 'GPT Image 2 / OpenAI',
    nanobanana2: 'Nano Banana 2 大模型 / Gemini',
    'nano-banana-pro': 'Nano Banana Pro / Gemini',
    'gemini-3.1-flash-image-preview': 'Nano Banana 2 大模型 / Gemini',
    'gemini-2.5-flash-image': 'Nano Banana 2 大模型 / Gemini',
    'gemini-3-pro-image-preview': 'Nano Banana Pro / Gemini',
  };
  return labels[model] ?? model;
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

function isTextProviderConnected(provider?: ProviderConfig) {
  return Boolean(
    provider?.status === 'success' &&
      provider.baseUrl.trim() &&
      provider.apiKey.trim() &&
      provider.model.trim(),
  );
}

function textProviderConnectionLabel(provider?: ProviderConfig) {
  if (!provider) {
    return '模型未连接';
  }
  if (provider.status === 'loading') {
    return '连接测试中';
  }
  return isTextProviderConnected(provider) ? '已连接' : '模型未连接';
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
    return '模型未连接：缺少 Base URL，请先在 API 设置中补全。';
  }
  if (!provider.apiKey.trim()) {
    return '模型未连接：未配置 API Key，请先在 API 设置中填写并测试连接。';
  }
  if (!provider.model.trim()) {
    return '模型未连接：未选择模型，请先填写模型名称。';
  }
  return textModelWarning(provider.model);
}

function textProviderConnectionIssue(provider?: ProviderConfig) {
  const configIssue = textProviderConfigIssue(provider);
  if (configIssue) {
    return configIssue;
  }
  if (provider?.status === 'loading') {
    return '模型连接测试中，请等待测试完成。';
  }
  if (provider?.status !== 'success') {
    return provider?.error
      ? `模型未连接：${provider.error}`
      : '模型未连接，请先在 API 设置中测试连接成功。';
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

async function readAssistantReferenceImages(files: File[]): Promise<LLMImageAttachment[]> {
  return Promise.all(
    files.slice(0, 8).map(async (file) => {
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

function errorMessage(error: unknown) {
  if (typeof DOMException !== 'undefined' && error instanceof DOMException) {
    return `${error.name}: ${error.message || '浏览器本地存储操作失败'}`;
  }
  if (error instanceof Error) {
    return error.message || error.name;
  }
  return '未知错误';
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
              <dd>{result.model}</dd>
            </div>
            <div>
              <dt>规格</dt>
              <dd>{imageResultSpecLabel(result)}</dd>
            </div>
            <div>
              <dt>时间</dt>
              <dd>{formatResultTime(result.createdAt)}</dd>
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

export function GenerationStudio({ mode, onBackHome, onModeChange, onOpenCanvas }: GenerationStudioProps) {
  const pushToast = useToastStore((state) => state.pushToast);
  const imageProviders = useWorkflowStore((state) => state.imageProviders);
  const activeImageProviderId = useWorkflowStore((state) => state.activeImageProviderId);
  const setActiveImageProvider = useWorkflowStore((state) => state.setActiveImageProvider);
  const updateImageProvider = useWorkflowStore((state) => state.updateImageProvider);
  const currentProjectId = useWorkflowStore((state) => state.currentProjectId);
  const canvasNodes = useWorkflowStore((state) => state.canvasNodes);
  const textProviders = useApiStore((state) => state.providers);
  const activeTextProviderId = useApiStore((state) => state.activeProviderId);
  const setActiveTextProvider = useApiStore((state) => state.setActiveProvider);
  const updateTextProvider = useApiStore((state) => state.updateProvider);
  const setTextProviderStatus = useApiStore((state) => state.setProviderStatus);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const videoFilesRef = useRef<HTMLInputElement>(null);
  const imagePromptRef = useRef<HTMLTextAreaElement>(null);

  const activeImageProvider = imageProviders.find((provider) => provider.id === activeImageProviderId) ?? imageProviders[0];
  const activeTextProvider = textProviders.find((provider) => provider.id === activeTextProviderId) ?? textProviders[0];
  const activeTextWarning = activeTextProvider ? textModelWarning(activeTextProvider.model) : undefined;
  const activeTextProviderIssue = textProviderConnectionIssue(activeTextProvider);
  const activeTextProviderReady = isTextProviderConnected(activeTextProvider);

  const imageResultsStorageKey = useMemo(
    () => studioImageResultsStorageKey(currentProjectId),
    [currentProjectId],
  );
  const referenceImagesStorageKey = useMemo(
    () => studioReferenceImagesStorageKey(currentProjectId),
    [currentProjectId],
  );
  const initialAgentStateRef = useRef<{ draft?: ReturnType<typeof readStudioAgentDraft>; runs: StudioAgentRun[] } | undefined>(undefined);
  if (!initialAgentStateRef.current) {
    initialAgentStateRef.current = {
      draft: readStudioAgentDraft(currentProjectId),
      runs: readStudioAgentRuns(currentProjectId),
    };
  }

  const [imagePrompt, setImagePrompt] = useState('保湿不油腻，4K 高清，产品质感真实');
  const [imageRatio, setImageRatio] = useState<StudioAspectRatio>('2:3');
  const [imageCount, setImageCount] = useState('2');
  const [imageResolution, setImageResolution] = useState<ImageGenerationSize>('4K');
  const [referenceImages, setReferenceImages] = useState<File[]>([]);
  const [referenceImageRecords, setReferenceImageRecords] = useState<PersistedReferenceImage[]>([]);
  const [referenceImagePreviews, setReferenceImagePreviews] = useState<ReferenceImagePreview[]>([]);
  const [imageResults, setImageResults] = useState<ImageResult[]>([]);
  const [selectedImageResult, setSelectedImageResult] = useState<ImageResult | undefined>();
  const [selectedReferencePreviewKey, setSelectedReferencePreviewKey] = useState<string | undefined>();
  const [imageLoading, setImageLoading] = useState(false);
  const [imageLoadingTick, setImageLoadingTick] = useState(0);
  const [pendingImageResults, setPendingImageResults] = useState<PendingImageResult[]>([]);
  const [showImageKey, setShowImageKey] = useState(false);
  const [isImageDragActive, setIsImageDragActive] = useState(false);
  const [promptMentionOpen, setPromptMentionOpen] = useState(false);
  const [promptMentionQuery, setPromptMentionQuery] = useState('');
  const [mentionedReferenceKeys, setMentionedReferenceKeys] = useState<string[]>([]);
  const [knowledgePromptEnabled, setKnowledgePromptEnabled] = useState(true);
  const [knowledgePromptLoading, setKnowledgePromptLoading] = useState(false);
  const [knowledgePromptResult, setKnowledgePromptResult] = useState<ComposeImagePromptResult>();

  const [videoModel, setVideoModel] = useState('veo-3');
  const [videoPrompt, setVideoPrompt] = useState('产品缓慢旋转，柔和棚拍光，背景保持干净');
  const [videoDuration, setVideoDuration] = useState('8s');
  const [videoFps, setVideoFps] = useState('24fps');
  const [videoAspect, setVideoAspect] = useState('16:9');
  const [videoFrames, setVideoFrames] = useState<File[]>([]);
  const [videoDraft, setVideoDraft] = useState<VideoDraft | undefined>();

  const [agentTask, setAgentTask] = useState('你是一个专业的绘图助手，请基于当前任务给出可执行方案。');
  const [agentTaskType, setAgentTaskType] = useState<AgentTaskType>('ecommerce-image');
  const [agentReferenceSource, setAgentReferenceSource] = useState<AgentReferenceSource>('task');
  const [agentOutputMode, setAgentOutputMode] = useState<AgentOutputMode>('plan');
  const [agentRuns, setAgentRuns] = useState<StudioAgentRun[]>(initialAgentStateRef.current.runs);
  const [selectedAgentRunId, setSelectedAgentRunId] = useState<string | undefined>(initialAgentStateRef.current.runs[0]?.id);
  const [agentLoading, setAgentLoading] = useState(false);
  const [showTextKey, setShowTextKey] = useState(false);
  const [activeQuickActionId, setActiveQuickActionId] = useState('');
  const [assistantInput, setAssistantInput] = useState('');
  const [assistantComposerDragActive, setAssistantComposerDragActive] = useState(false);
  const [assistantMessages, setAssistantMessages] = useState<AssistantMessage[]>([
    { id: 'assistant-ready', role: 'assistant', text: '当前工作台已就绪，可以发送需求或调整左侧参数。' },
  ]);
  const undoStackRef = useRef<StudioUndoSnapshot[]>([]);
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
      videoPrompt,
      videoDuration,
      videoFps,
      videoAspect,
      videoFrames: [...videoFrames],
      videoDraft: videoDraft ? { ...videoDraft } : undefined,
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

  function restoreStudioUndoSnapshot(snapshot: StudioUndoSnapshot) {
    restoringUndoRef.current = true;
    setImagePrompt(snapshot.imagePrompt);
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
    setVideoPrompt(snapshot.videoPrompt);
    setVideoDuration(snapshot.videoDuration);
    setVideoFps(snapshot.videoFps);
    setVideoAspect(snapshot.videoAspect);
    setVideoFrames([...snapshot.videoFrames]);
    setVideoDraft(snapshot.videoDraft ? { ...snapshot.videoDraft } : undefined);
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
  }, [imageResultsStorageKey, referenceImagesStorageKey]);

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
    setAssistantMessages((messages) => [...messages, { id: createId(role), role, text, tone }].slice(-8));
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

  function updateFolder(event: ChangeEvent<HTMLInputElement>) {
    void addReferenceImages(Array.from(event.target.files ?? []));
    event.target.value = '';
  }

  function updateImagePromptValue(value: string) {
    setImagePrompt(value);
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
      setImagePrompt((value) => `${value}${value.endsWith(' ') || !value ? '' : ' '}${mention}`);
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
    setImagePrompt(nextValue);
    setMentionedReferenceKeys((keys) => (keys.includes(key) ? keys : [...keys, key]));
    setPromptMentionOpen(false);
    window.setTimeout(() => {
      target.focus();
      target.setSelectionRange(nextCursor, nextCursor);
    }, 0);
  }

  function updateVideoFrames(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []).filter((file) => file.type.startsWith('image/') || file.type.startsWith('video/'));
    pushStudioUndo();
    setVideoFrames(files.slice(0, 2));
    pushToast({
      tone: files.length ? 'success' : 'info',
      title: files.length ? '首帧 / 尾帧已记录' : '未选择视频参考',
      detail: files.length ? fileSummary(files.slice(0, 2)) : undefined,
    });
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

    updateImageProvider(provider.id, { status: 'loading', error: undefined });
    const result = await testImageProvider(provider);
    updateImageProvider(provider.id, {
      status: result.ok ? 'success' : 'error',
      error: result.ok ? undefined : result.error,
      lastCheckedAt: new Date().toISOString(),
      model: result.model ?? provider.model,
    });
    pushToast({
      tone: result.ok ? 'success' : 'error',
      title: result.ok ? '图片 API 连接成功' : '图片 API 连接失败',
      detail: result.ok ? '已真实生成一张测试图并丢弃，接口、密钥和额度可用。' : result.error,
    });
  }

  async function testActiveTextProvider() {
    const provider = activeTextProvider;
    const validation = textProviderConfigIssue(provider);
    if (validation || !provider) {
      if (provider) {
        setTextProviderStatus(provider.id, 'error', validation);
      }
      pushToast({ tone: 'error', title: '文本 API 不可用', detail: validation });
      return;
    }

    setTextProviderStatus(provider.id, 'loading');
    const result = await callLLM({
      provider: provider.providerType,
      baseUrl: provider.baseUrl,
      apiKey: provider.apiKey,
      model: provider.model,
      messages: [{ role: 'user', content: 'ping' }],
      temperature: 0,
      maxTokens: 16,
      timeoutMs: 15000,
    });
    setTextProviderStatus(provider.id, result.ok ? 'success' : 'error', result.ok ? undefined : result.error);
    pushToast({
      tone: result.ok ? 'success' : 'error',
      title: result.ok ? '文本 API 连接成功' : '文本 API 连接失败',
      detail: result.ok ? `${textProviderLabel(provider)} 可以正常调用。` : result.error,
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

  async function runKnowledgePromptComposer() {
    if (knowledgePromptLoading) {
      return;
    }

    const provider = activeTextProvider;
    const validation = textProviderConnectionIssue(provider);
    const prompt = imagePrompt.trim();
    if (!prompt) {
      pushToast({ tone: 'info', title: '请先输入图片需求' });
      return;
    }
    if (validation || !provider) {
      pushToast({ tone: 'error', title: '无法生成提示词', detail: validation });
      return;
    }

    setKnowledgePromptLoading(true);
    setKnowledgePromptResult(undefined);
    setTextProviderStatus(provider.id, 'loading');
    try {
      const result = await composeImagePromptWithKnowledge({
        projectId: currentProjectId,
        userPrompt: prompt,
        taskType: agentTaskType,
        aspectRatio: imageRatio,
        imageSize: imageResolution,
        referenceImageNames: referenceImages.map((file) => file.name),
        provider,
      });
      setKnowledgePromptResult(result);
      setTextProviderStatus(provider.id, result.ok ? 'success' : 'error', result.ok ? undefined : result.error);
      if (result.ok) {
        pushToast({ tone: 'success', title: '知识库提示词已生成', detail: `引用 ${result.sources.length} 条知识资料。` });
        addAssistantMessage('assistant', `已基于知识库生成图片提示词，引用 ${result.sources.length} 条资料。请在左侧预览区确认后应用。`);
        return;
      }
      pushToast({ tone: 'error', title: '知识库提示词生成失败', detail: result.error });
      addAssistantMessage('assistant', result.error ?? '知识库提示词生成失败。', 'error');
    } catch (error) {
      const message = errorMessage(error);
      setKnowledgePromptResult({
        ok: false,
        finalPrompt: '',
        structuredBrief: '',
        negativePrompt: '',
        missingInfo: [],
        sources: [],
        error: message,
      });
      setTextProviderStatus(provider.id, 'error', message);
      pushToast({ tone: 'error', title: '知识库提示词生成失败', detail: message });
      addAssistantMessage('assistant', message, 'error');
    } finally {
      setKnowledgePromptLoading(false);
    }
  }

  function applyKnowledgePrompt() {
    const finalPrompt = knowledgePromptResult?.finalPrompt.trim();
    if (!knowledgePromptResult?.ok || !finalPrompt) {
      return;
    }
    pushStudioUndo();
    updateImagePromptValue(finalPrompt);
    pushToast({ tone: 'success', title: '已应用到图片提示词' });
    window.setTimeout(() => imagePromptRef.current?.focus(), 0);
  }

  async function runImageGeneration(options: ImageGenerationRunOptions = {}) {
    if (imageLoading) {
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
    setImageLoading(true);
    setImageLoadingTick(0);
    updateImageProvider(provider.id, { status: 'loading', error: undefined, model: provider.model });
    setPendingImageResults(Array.from({ length: count }, (_, index) => ({
      id: createId(`image-pending-${index}`),
      prompt,
      ratio,
      resolution: size,
      providerLabel,
      model: provider.model,
      startedAt: requestStartedAt,
      pending: true,
      pendingIndex: index + 1,
      pendingTotal: count,
    })));
    try {
      const result = await generateImagesByCount(provider, {
        prompt,
        model: provider.model,
        aspectRatio,
        imageSize: size,
        targetDimensions,
        count,
        referenceImages: await readReferenceImages(referenceImages),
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
        error: message,
      }, ...current.filter((item) => item.id !== options.replaceResultId)]);
    } finally {
      setImageLoading(false);
      setPendingImageResults([]);
    }
  }

  async function runAgentPrompt(content: string, showUserMessage: boolean, options?: {
    recordUndo?: boolean;
    source?: 'primary' | 'assistant';
    taskType?: AgentTaskType;
    referenceSource?: AgentReferenceSource;
    outputMode?: AgentOutputMode;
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

    let requestImages: LLMImageAttachment[] = [];
    try {
      requestImages = await readAssistantReferenceImages(referenceImages);
    } catch (error) {
      const message = errorMessage(error);
      addAssistantMessage('assistant', `参考图读取失败：${message}`, 'error');
      pushToast({ tone: 'error', title: '参考图读取失败', detail: message });
      return;
    }

    setAgentLoading(true);
    setTextProviderStatus(provider.id, 'loading');
    const recentMessages = assistantMessages
      .filter((message) => message.tone !== 'error')
      .slice(-6)
      .map((message) => ({ role: message.role, content: message.text }));

    const requestStartedAt = new Date().toISOString();
    const result = await callLLM({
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
            `参考内容：\n${agentReferenceContext(prompt, runReferenceSource, runTaskType)}`,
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
      timeoutMs: requestImages.length ? 90000 : 45000,
    }).catch((error) => ({
      ok: false as const,
      error: errorMessage(error),
    }));

    setAgentLoading(false);
    setTextProviderStatus(provider.id, result.ok ? 'success' : 'error', result.ok ? undefined : result.error);
    const agentResponseText = result.ok ? result.content || '模型已返回空内容。' : undefined;
    const agentErrorText = result.ok ? undefined : result.error || '调用失败。';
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
    pushToast({ tone: 'error', title: 'Agent 调用失败', detail: result.error });
  }

  async function handlePrimaryAction() {
    if (mode === 'image') {
      await runImageGeneration();
      return;
    }

    if (mode === 'video') {
      pushStudioUndo();
      setVideoDraft({
        id: createId('video'),
        prompt: videoPrompt,
        duration: videoDuration,
        aspect: videoAspect,
        fps: videoFps,
      });
      pushToast({
        tone: 'info',
        title: '视频配置已保存',
        detail: '视频生成能力将在下一阶段接入。',
      });
      addAssistantMessage('assistant', `已记录视频配置：${videoModelLabel(videoModel)}，${videoDuration}，${videoAspect}，${videoFps}。`);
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
      pushToast({ tone: 'error', title: '模型未连接', detail: issue });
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

  async function deleteImageResult(result: ImageResult) {
    const nextResults = imageResults.filter((item) => item.id !== result.id);
    pushStudioUndo();
    commitImageResults(nextResults);
    if (selectedImageResult?.id === result.id) {
      setSelectedImageResult(undefined);
    }
    pushToast({ tone: 'success', title: result.error ? '记录已删除' : '图片已删除' });
  }

  async function retryImageResult(result: ImageResult) {
    if (imageLoading) {
      return;
    }

    const ratio = ratioOptions.includes(result.ratio as StudioAspectRatio)
      ? result.ratio as StudioAspectRatio
      : imageRatio;
    const resolution = imageSize(result.resolution);
    pushStudioUndo();
    setImagePrompt(result.prompt);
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
      `最近生成图：${latest ? `${latest.providerLabel} / ${latest.model} / ${imageResultSpecLabel(latest)}` : '暂无'}`,
      latest?.prompt ? `最近生成提示词：${latest.prompt}` : '',
    ].filter(Boolean).join('\n');
  }

  function videoContext() {
    return [
      `视频模型：${videoModelLabel(videoModel)}`,
      `镜头描述：${videoPrompt || '未填写'}`,
      `规格：${videoDuration} / ${videoAspect} / ${videoFps}`,
      `首尾帧：${videoFrames.length ? videoFrames.map((file) => file.name).join('、') : '未上传'}`,
      '注意：视频生成能力将在下一阶段接入，本次只做配置、脚本和镜头方案准备。',
    ].join('\n');
  }

  function runAssistantShortcut(id: string, content: string) {
    pushStudioUndo();
    setActiveQuickActionId(id);
    void runAgentPrompt(content, true, { recordUndo: false });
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
    const imageModelOptions = Array.from(new Set([
      activeImageProvider.model,
      ...(activeImageProvider.modelList ?? []),
    ].filter(Boolean)));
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
            value={activeImageProvider.model}
            onChange={(event) => updateImageProvider(activeImageProvider.id, { model: event.target.value })}
          >
            {imageModelOptions.map((model) => (
              <option key={model} value={model}>{imageModelLabel(model)}</option>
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
            <label className="studio-toggle-row">
              <input
                type="checkbox"
                checked={knowledgePromptEnabled}
                onChange={(event) => setKnowledgePromptEnabled(event.target.checked)}
              />
              <span>使用知识库优化提示词</span>
            </label>
            <button
              className="studio-secondary-button"
              type="button"
              disabled={!knowledgePromptEnabled || knowledgePromptLoading || Boolean(activeTextProviderIssue) || !imagePrompt.trim()}
              title={activeTextProviderIssue ?? '检索知识库并生成可直接出图的提示词'}
              onClick={() => void runKnowledgePromptComposer()}
            >
              {knowledgePromptLoading ? <Loader2 className="is-spinning" size={15} /> : <BrainCircuit size={15} />}
              {knowledgePromptLoading ? '生成中...' : 'AI 生成提示词'}
            </button>
          </div>
          <small>使用右侧已连接的文本模型读取知识库，生成后先预览，不会自动出图。</small>
          {knowledgePromptResult ? (
            <div className={`studio-knowledge-preview ${knowledgePromptResult.ok ? 'is-ready' : 'is-error'}`}>
              <div className="studio-knowledge-preview__header">
                <strong>{knowledgePromptResult.ok ? '知识库提示词预览' : '知识库提示词生成失败'}</strong>
                <span>{knowledgePromptResult.ok ? `引用 ${knowledgePromptResult.sources.length} 条资料` : knowledgePromptResult.error}</span>
              </div>
              {knowledgePromptResult.ok ? (
                <>
                  {knowledgePromptResult.structuredBrief ? <p>{knowledgePromptResult.structuredBrief}</p> : null}
                  <textarea readOnly value={knowledgePromptResult.finalPrompt} />
                  {knowledgePromptResult.negativePrompt ? (
                    <small>避免：{knowledgePromptResult.negativePrompt}</small>
                  ) : null}
                  {knowledgePromptResult.sources.length ? (
                    <div className="studio-knowledge-sources">
                      {knowledgePromptResult.sources.slice(0, 4).map((source) => (
                        <span key={source.id}>{source.title}</span>
                      ))}
                    </div>
                  ) : null}
                  {knowledgePromptResult.missingInfo.length ? (
                    <div className="studio-knowledge-missing">
                      <strong>还缺：</strong>
                      <span>{knowledgePromptResult.missingInfo.join(' / ')}</span>
                    </div>
                  ) : null}
                  <button className="studio-secondary-button" type="button" onClick={applyKnowledgePrompt}>
                    <Check size={15} />
                    应用到提示词框
                  </button>
                </>
              ) : null}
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

        <div className="studio-two-col">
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
            <small className="studio-field-note">目标尺寸：{targetImageDimensionsLabel}</small>
          </label>
        </div>

      </>
    );
  }

  function renderVideoControls() {
    return (
      <>
        <div className="studio-inline-alert">
          <Clapperboard size={16} />
          <span>视频生成能力将在下一阶段接入</span>
        </div>

        <label className="studio-field">
          <span>
            <Sparkles size={13} />
            视频模型
          </span>
          <select
            value={videoModel}
            onChange={(event) => {
              if (event.target.value !== videoModel) {
                pushStudioUndo();
                setVideoModel(event.target.value);
              }
            }}
          >
            {videoModelOptions.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
        </label>

        <label className="studio-field studio-field--prompt">
          <span>
            <MessageSquare size={13} />
            镜头描述
          </span>
          <textarea value={videoPrompt} onChange={(event) => setVideoPrompt(event.target.value)} />
        </label>

        <div className="studio-field">
          <span>
            <Gauge size={13} />
            时长
          </span>
          <div className="choice-grid">
            {durationOptions.map((duration) => (
              <button
                key={duration}
                className={duration === videoDuration ? 'is-selected' : ''}
                type="button"
                onClick={() => {
                  if (duration !== videoDuration) {
                    pushStudioUndo();
                    setVideoDuration(duration);
                  }
                }}
              >
                {duration}
              </button>
            ))}
          </div>
        </div>

        <div className="studio-two-col">
          <label className="studio-field">
            <span>帧率</span>
            <select
              value={videoFps}
              onChange={(event) => {
                if (event.target.value !== videoFps) {
                  pushStudioUndo();
                  setVideoFps(event.target.value);
                }
              }}
            >
              <option value="24fps">24fps</option>
              <option value="30fps">30fps</option>
              <option value="60fps">60fps</option>
            </select>
          </label>
          <label className="studio-field">
            <span>画幅</span>
            <select
              value={videoAspect}
              onChange={(event) => {
                if (event.target.value !== videoAspect) {
                  pushStudioUndo();
                  setVideoAspect(event.target.value);
                }
              }}
            >
              <option value="16:9">16:9</option>
              <option value="9:16">9:16</option>
              <option value="1:1">1:1</option>
            </select>
          </label>
        </div>

        <button className="studio-upload" type="button" onClick={() => videoFilesRef.current?.click()}>
          <Upload size={16} />
          首帧 / 尾帧（{videoFrames.length}/2）
        </button>
        {videoFrames.length ? <small className="studio-field-note">{fileSummary(videoFrames)}</small> : null}
      </>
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
          <small>{activeTextWarning ?? activeTextProvider.error ?? textProviderLabel(activeTextProvider)}</small>
        </div>
        <button
          className="studio-secondary-button"
          type="button"
          disabled={activeTextProvider.status === 'loading'}
          onClick={() => void testActiveTextProvider()}
        >
          {activeTextProvider.status === 'loading' ? <Loader2 className="is-spinning" size={15} /> : <Wifi size={15} />}
          测试 Agent 连接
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

  function renderStage() {
    if (mode === 'video') {
      return (
        <>
          <div className="studio-stage-hint">
            <Sparkles size={16} />
            <span>{activeMode.placeholder}</span>
          </div>
          <div className="studio-stage-banner">
            <Clapperboard size={28} />
            <strong>视频生成能力将在下一阶段接入</strong>
            <span>当前页面先支持参数配置、热门模型展示、首尾帧记录和预览占位，后续可直接接入真实视频任务。</span>
          </div>
          <div className="studio-video-preview">
            <div className="studio-video-frame">
              <Play size={34} />
            </div>
            <dl>
              <div>
                <dt>模型</dt>
                <dd>{videoModelLabel(videoModel)}</dd>
              </div>
              <div>
                <dt>规格</dt>
                <dd>{videoDuration} · {videoAspect} · {videoFps}</dd>
              </div>
              <div>
                <dt>参考</dt>
                <dd>{videoFrames.length ? `${videoFrames.length} 个文件` : '未添加'}</dd>
              </div>
            </dl>
          </div>
          {videoDraft ? <div className="studio-stage-status">已保存视频配置：{videoDraft.duration} / {videoDraft.aspect}</div> : null}
        </>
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
                <span>{result.providerLabel} · {result.model}</span>
                <span>{imageResultSpecLabel(result)}</span>
                {isPendingImageResult(result) ? <small className="studio-result-progress-copy">{imageLoadingMessage(result, imageLoadingTick)}</small> : null}
                {result.error ? <small>{result.error}</small> : null}
              </div>
              {result.error ? (
                <div className="studio-result-actions">
                  <button
                    className="studio-result-retry"
                    type="button"
                    disabled={imageLoading}
                    onKeyDown={(event) => event.stopPropagation()}
                    onClick={(event) => {
                      event.stopPropagation();
                      void retryImageResult(result);
                    }}
                  >
                    {imageLoading ? <Loader2 className="is-spinning" size={14} /> : <Sparkles size={14} />}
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
                <button
                  className="studio-result-delete"
                  type="button"
                  title={result.error ? '删除记录' : '删除图片'}
                  aria-label={result.error ? '删除记录' : `删除图片 ${index + 1}`}
                  onKeyDown={(event) => event.stopPropagation()}
                  onClick={(event) => {
                    event.stopPropagation();
                    void deleteImageResult(result);
                  }}
                >
                  <Trash2 size={15} />
                </button>
              ) : null}
            </article>
          ))}
        </div>
      </>
    );
  }

  const ActiveIcon = activeMode.icon;
  const primaryBusy = imageLoading || agentLoading || knowledgePromptLoading;
  const assistantActions = getAssistantActions();

  return (
    <main className={`studio-shell studio-shell--${mode}`}>
      <input
        ref={folderInputRef}
        className="studio-hidden-input"
        type="file"
        accept="image/*"
        multiple
        onChange={updateFolder}
      />
      <input ref={videoFilesRef} className="studio-hidden-input" type="file" accept="image/*,video/*" multiple onChange={updateVideoFrames} />

      <header className="studio-topbar">
        <button className="ghost-button" type="button" onClick={onBackHome}>
          <House size={16} />
          功能首页
        </button>

        <div className="studio-tabs" role="tablist" aria-label="生成类型">
          {studioModes.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.key}
                className={item.key === mode ? 'is-active' : ''}
                type="button"
                role="tab"
                aria-selected={item.key === mode}
                onClick={() => onModeChange(item.key)}
              >
                <Icon size={16} />
                {item.label}
              </button>
            );
          })}
        </div>

        <button className="primary-button" type="button" onClick={onOpenCanvas}>
          <Workflow size={16} />
          无限画布
        </button>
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
            {mode === 'agent' ? (agentLoading ? '执行中...' : '开始执行') : mode === 'video' ? '保存配置' : imageLoading ? '生成中...' : '开始生成'}
          </button>
        </aside>

        <section className="studio-stage" aria-label="生成结果">
          {renderStage()}
        </section>

        <aside className="studio-assistant">
          <header>
            <span>
              <Bot size={17} />
              {mode === 'agent' ? '追问与参考' : 'AI助手'}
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
                  disabled={!isTextProviderConnected(provider)}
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
