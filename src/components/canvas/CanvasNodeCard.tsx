import {
  BookOpen,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clipboard,
  Download,
  Eye,
  EyeOff,
  ExternalLink,
  FileAudio,
  FileVideo,
  Grid2X2,
  Grid3X3,
  Image as ImageIcon,
  Images,
  Gauge,
  KeyRound,
  Link2,
  Loader2,
  Maximize2,
  MessageSquare,
  Pencil,
  Plus,
  RefreshCcw,
  RulerDimensionLine,
  ScanEye,
  Send,
  Settings2,
  ShoppingBag,
  Sparkles,
  StretchHorizontal,
  Trash2,
  Type,
  Wifi,
  WandSparkles,
  TerminalSquare,
  X,
} from 'lucide-react';
import type { CSSProperties, ChangeEvent, KeyboardEvent as ReactKeyboardEvent, MouseEvent, PointerEvent, ReactNode, WheelEvent } from 'react';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getNodeDefinition, getPortDefinition, PORTS } from '../../canvas/nodeRegistry';
import {
  ECOMMERCE_POSTER_NODE_TYPE,
  ECOMMERCE_POSTER_PROMPT,
  isMetaInstructionNodeType,
  metaInstructionNodeShortLabel,
} from '../../canvas/metaInstructionKinds';
import {
  LIVE_IMAGE_NODE_SIZE_CONSTRAINTS,
  imageNodeSizeForAspectRatio,
} from '../../canvas/imageNodeSizing';
import { DEFAULT_WORKFLOW_TEMPLATES } from '../../knowledge-base/workflowTemplates';
import {
  getEmbeddingProviderIssue,
  knowledgeVectorModelLabel,
  type KnowledgeVectorIndexStatus,
} from '../../knowledge-base/knowledgeVectorSearch';
import { imageGenerationDimensionsLabel } from '../../services/imageDimensions';
import { MAX_IMAGE_GENERATION_COUNT, testImageProvider } from '../../services/imageGeneration';
import { callLLM } from '../../services/llm';
import type { ImageGenerationSize, LLMMessage, ProviderConfig, ProviderType } from '../../services/llm';
import {
  OPENAI_IMAGE_MODELS,
  canonicalOpenAIImageModel,
  openAIImageModelLabel,
} from '../../services/llm/openaiImageModels';
import {
  DEFAULT_TEXT_MODEL,
  DEFAULT_TEXT_PROVIDER_ID,
  TEXT_MODEL_OPTIONS,
  defaultTextModelOption,
  modelForTextProvider,
  textProviderSupportsModel,
  type TextModelOption,
} from '../../services/llm/textModels';
import { codexModelLabel } from '../../codex/codexModels';
import {
  TEXT_CHAT_TEST_TIMEOUT_MS,
  TEXT_CONNECTION_TEST_TIMEOUT_MS,
  TEXT_GENERATION_TIMEOUT_MS,
} from '../../services/llm/timeouts';
import { useAssetReorder } from '../../hooks/useAssetReorder';
import { usePointerGlow } from '../../hooks/usePointerGlow';
import { providerTypeLabel, PROVIDER_META, useApiStore } from '../../store/apiStore';
import { DEFAULT_CODEX_API_BASE_URL, useAgentEngineStore } from '../../store/agentEngineStore';
import { createWorkflowId, useWorkflowStore } from '../../store/workflowStore';
import { useToastStore } from '../../store/toastStore';
import type {
  CanvasEdgeHandle,
  CanvasGenerationConfig,
  CanvasCodexAuthMode,
  CanvasImagePreviewSourceState,
  CanvasGenerationHistoryItem,
  CanvasMetaInstructionBranch,
  CanvasMetaInstructionState,
  CanvasNodeData,
  CanvasNodeType,
  CanvasPoint,
  CanvasSize,
  ImageProviderConfig,
} from '../../types';
import type { ImageAssetRecord } from '../../utils/assetRepository';
import {
  getCachedCanvasImageAsset,
  getCachedCanvasImageSource,
  getCachedCanvasImageThumbnail,
  getCachedCanvasPreviewAsset,
} from '../../stores/canvasAssetStore';
import { useCanvasRenderDiagnostics } from '../../canvas/hooks/useCanvasRenderDiagnostics';
import { markCanvasPerf, measureCanvasPerf } from '../../utils/canvasPerf';
import type { ReferenceInputSlot } from '../../canvas/referenceInputSlots';
import {
  compactGeneratorTextInput,
  type GeneratorTextInputSource,
} from '../../canvas/generatorInputSources';
import { selectCanvasIsPanning, useCanvasInteractionModeStore } from '../../stores/canvasInteractionModeStore';

const MAX_WHEEL_DELTA = 120;
const IMAGE_PREVIEW_MIN_ZOOM = 0.01;
const IMAGE_PREVIEW_MAX_ZOOM = 8;
type ResizeHandle = 'right' | 'bottom' | 'corner';


const DEFAULT_TEST_PROMPT = '你好，请用一句话回复连接成功。';
const IMAGE_MODEL_PATTERN = /(image|qwen-image|gpt-image|imagen|dall-e|midjourney|seedream|gimage|flux)/i;
const TEXT_PROVIDER_CONCURRENCY_RETRY_DELAY_MS = 1400;
const AGENT_KNOWLEDGE_TEST_PROMPT = [
  '请基于当前项目知识库完成一次 Agent 连通性检查：',
  '1. 总结你检索到的关键资料。',
  '2. 列出命中的知识标题或来源。',
  '3. 给出下一步可执行建议。',
  '如果没有命中知识库，请明确说明缺少哪些资料。',
].join('\n');

function sleep(ms: number) {
  return new Promise<void>((resolve) => window.setTimeout(resolve, ms));
}

function isTextProviderConcurrencyLimit(error?: string) {
  return Boolean(error && /(concurrency limit exceeded|too many concurrent|too many requests|rate limit|request failed with 429)/i.test(error));
}

function normalizeTextProviderError(error?: string) {
  const cleanError = error?.trim();
  if (isTextProviderConcurrencyLimit(cleanError)) {
    return '当前接口并发额度已满。已阻止重复请求并自动重试一次，请稍后再试或切换 API Profile。';
  }
  return cleanError || '请求失败，请检查 API 配置。';
}

async function callLLMWithConcurrencyRetry(input: Parameters<typeof callLLM>[0]) {
  const firstResult = await callLLM(input);
  if (firstResult.ok || !isTextProviderConcurrencyLimit(firstResult.error)) {
    return firstResult;
  }

  await sleep(TEXT_PROVIDER_CONCURRENCY_RETRY_DELAY_MS);
  return callLLM(input);
}

const typeMeta: Record<CanvasNodeType, { label: string; icon: ReactNode }> = {
  [ECOMMERCE_POSTER_NODE_TYPE]: { label: '电商海报通用节点', icon: <ShoppingBag size={18} /> },
  prompt: { label: 'Prompt 节点', icon: <MessageSquare size={18} /> },
  'model-call': { label: '模型调用节点', icon: <Send size={18} /> },
  result: { label: '结果节点', icon: <ImageIcon size={18} /> },
  'text-organize': { label: '文本整理节点', icon: <Type size={18} /> },
  'media-prompt': { label: '图片/视频提示词节点', icon: <FileVideo size={18} /> },
  api: { label: 'API 设置', icon: <Settings2 size={18} /> },
  text: { label: '文本', icon: <Type size={18} /> },
  image: { label: '图片预览', icon: <ImageIcon size={18} /> },
  video: { label: '视频', icon: <FileVideo size={18} /> },
  audio: { label: '音频', icon: <FileAudio size={18} /> },
  agent: { label: 'Agent', icon: <Bot size={18} /> },
  generator: { label: '图片生成', icon: <ImageIcon size={18} /> },
};

const aspectRatios = ['1:1', '2:3', '3:2', '3:4', '4:3', '4:5', '5:4', '9:16', '16:9', '21:9'] as const;
const imageSizes = ['1K', '2K', '4K'] as const satisfies readonly ImageGenerationSize[];
const imageGenerationCountOptions = [1, 2, 3, 4, 8, 12, 16, MAX_IMAGE_GENERATION_COUNT] as const;
const metaInstructionCountOptions = [1, 2, 3, 5, 8, 10, 12] as const;
const META_INSTRUCTION_IMAGE_CONCURRENCY = 2;
const generationModeLabels: Record<CanvasGenerationConfig['mode'], string> = {
  image: '图片生成',
  video: '视频生成',
  audio: '音频生成',
  text: '文本生成',
  agent: 'Agent 模式',
};
const NEXT_PHASE_DETAIL = '将在下一阶段接入。';
const AGENT_NEXT_PHASE_MESSAGE = 'Agent 节点功能将在下一阶段接入。';
const providerTypes = ['anthropic', 'gemini', 'openai-compatible', 'deepseek', 'qwen', 'modelscope'] as const satisfies readonly ProviderType[];

function isSelectableProviderType(providerType: ProviderType): providerType is (typeof providerTypes)[number] {
  return (providerTypes as readonly ProviderType[]).includes(providerType);
}
const imagePreviewFutureTools: Array<{
  key: string;
  label: string;
  icon: ReactNode;
  hasMenu?: boolean;
  iconOnly?: boolean;
}> = [
  { key: 'upscale', label: '超分', icon: <Sparkles size={14} /> },
  { key: 'retouch', label: '精修', icon: <WandSparkles size={14} />, hasMenu: true },
  { key: 'grid', label: '多宫格', icon: <Grid3X3 size={14} />, hasMenu: true },
  { key: 'split', label: '宫格切分', icon: <Grid2X2 size={14} />, hasMenu: true },
  { key: 'panorama', label: '全景', icon: <StretchHorizontal size={14} /> },
  { key: 'inspect', label: '查看', icon: <ScanEye size={14} />, iconOnly: true },
  { key: 'download', label: '下载', icon: <Download size={14} />, iconOnly: true },
];

const imageModelLabels: Record<string, string> = {
  nanobanana2: 'Nano Banana 2 大模型 / Gemini',
  'nano-banana-pro': 'Nano Banana Pro / Gemini',
  'gemini-3.1-flash-image-preview': 'Nano Banana 2 大模型 / Gemini',
  'gemini-2.5-flash-image': 'Nano Banana 2 大模型 / Gemini',
  'gemini-3-pro-image-preview': 'Nano Banana Pro / Gemini',
};
const GEMINI_IMAGE_MODELS = ['nanobanana2', 'nano-banana-pro'];

interface ImageModelOption {
  key: string;
  providerId: string;
  providerLabel: string;
  providerStatus?: ImageProviderConfig['status'];
  model: string;
  label: string;
  shortLabel: string;
}

const defaultTextProviderId = DEFAULT_TEXT_PROVIDER_ID;
const defaultTextModel = DEFAULT_TEXT_MODEL;
const textModelOptions = TEXT_MODEL_OPTIONS;

function fullImageModelLabel(model: string) {
  return imageModelLabels[model] ?? openAIImageModelLabel(model);
}

function shortImageModelLabel(model: string) {
  return fullImageModelLabel(model).split('/')[0].trim();
}

function canonicalImageModel(model: string) {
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

function providerImageModels(provider: ImageProviderConfig) {
  const recommendedModels = recommendedImageModels(provider);
  const seen = new Set<string>();
  return [
    provider.model,
    ...(provider.modelList ?? []),
    ...recommendedModels,
  ]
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

function imageProviderSupportsModel(provider: ImageProviderConfig | undefined, model?: string) {
  const cleanModel = model ? canonicalImageModel(model) : '';
  if (!provider || !cleanModel) {
    return false;
  }
  return providerImageModels(provider).some((candidate) => canonicalImageModel(candidate) === cleanModel);
}

function isImageProviderReady(provider: ImageProviderConfig) {
  return Boolean(
    provider.baseUrl.trim() &&
      provider.apiKey.trim() &&
      provider.model.trim(),
  );
}

function textProviderForOption(providers: ProviderConfig[], option: TextModelOption) {
  return providers.find((provider) => (
    provider.providerType === option.providerType &&
      isTextProviderConnected(provider) &&
      textProviderSupportsModel(provider, option.model)
  )) ??
    providers.find((provider) => provider.providerType === option.providerType && textProviderSupportsModel(provider, option.model)) ??
    providers.find((provider) => provider.providerType === option.providerType);
}

function isTextProviderConnected(provider?: ProviderConfig) {
  return Boolean(
    provider?.baseUrl.trim() &&
      provider.apiKey.trim() &&
      provider.model.trim() &&
      provider.status === 'success',
  );
}

function textProviderUnavailableMessage(option: TextModelOption, provider?: ProviderConfig) {
  const providerName = option.label;
  if (!provider) {
    return `未找到 ${providerName} 的 API Profile，请先在 API 设置中新增并连接。`;
  }
  if (!provider.baseUrl.trim()) {
    return `${providerName} API 缺少 Base URL，请先在 API 设置中补全。`;
  }
  if (!provider.apiKey.trim()) {
    return `${providerName} API 未配置 API Key，请先在 API 设置中填写并测试连接。`;
  }
  if (!provider.model.trim()) {
    return `${providerName} API 未选择模型，请先在 API 设置中填写模型名称。`;
  }
  if (!textProviderSupportsModel(provider, option.model)) {
    return `${providerName} API 当前模型与该 Provider 不匹配，请在 API 设置中改为 ${option.model} 或重新测试连接。`;
  }
  if (provider.status !== 'success') {
    return `${providerName} API 尚未连接成功，请先在 API 设置中点击测试连接。`;
  }
  return `${providerName} API 暂不可用，请检查 API 设置。`;
}

function imageModelOptionsForProviders(providers: ImageProviderConfig[]): ImageModelOption[] {
  return providers.flatMap((provider) => (
    providerImageModels(provider).map((model) => ({
      key: `${provider.id}:${model}`,
      providerId: provider.id,
      providerLabel: provider.label,
      providerStatus: provider.status,
      model,
      label: `${shortImageModelLabel(model)} / ${provider.label}`,
      shortLabel: shortImageModelLabel(model),
    }))
  ));
}

function textModelLabel(model: string) {
  return textModelOptions.find((option) => option.model === model)?.label ?? '选择大模型';
}

function textModelOptionForSelection(selectedModel: string, selectedProviderType?: ProviderType) {
  const modelOption = textModelOptions.find((option) => option.model === selectedModel);
  const providerOption = textModelOptions.find((option) => option.providerType === selectedProviderType);
  if (providerOption && (!modelOption || modelOption.providerType !== selectedProviderType)) {
    return providerOption;
  }
  return modelOption ?? providerOption;
}

function providerTypeSelectLabel(providerType: ProviderType) {
  return `${providerTypeLabel(providerType)} / ${PROVIDER_META[providerType].defaultModel}`;
}

function createTextGenerationConfig(
  providerId = defaultTextProviderId,
  model = defaultTextModel,
): NonNullable<CanvasNodeData['generationConfig']> {
  return {
    mode: 'text',
    providerId,
    model,
    aspectRatio: '16:9',
    imageSize: '2K',
    count: 1,
    strength: 85,
  };
}

function officialUrlForProvider(provider: ReturnType<typeof useApiStore.getState>['providers'][number]) {
  return provider.providerType === 'custom'
    ? provider.officialUrl.trim()
    : PROVIDER_META[provider.providerType].officialUrl;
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

const baseUrlSiteNames: Array<{ domain: string; label: string }> = [
  { domain: 'thinkai.tv', label: 'ThinkAI' },
  { domain: 'geeknow.top', label: 'GeekNow' },
  { domain: 'openai.com', label: 'OpenAI' },
  { domain: 'deepseek.com', label: 'DeepSeek' },
  { domain: 'bigmodel.cn', label: 'Zhipu AI' },
  { domain: 'googleapis.com', label: 'Google Gemini' },
  { domain: 'anthropic.com', label: 'Claude' },
  { domain: 'dashscope.aliyuncs.com', label: 'Alibaba Bailian' },
  { domain: 'api-inference.modelscope.cn', label: 'ModelScope' },
  { domain: 'modelscope.cn', label: 'ModelScope' },
  { domain: 'moonshot.cn', label: 'Moonshot Kimi' },
  { domain: 'minimax.io', label: 'MiniMax' },
];

const providerTypeSiteNames: Record<ProviderType, string> = {
  'openai-compatible': 'OpenAI',
  deepseek: 'DeepSeek',
  glm: 'Zhipu AI',
  gemini: 'Google Gemini',
  anthropic: 'Claude',
  qwen: 'Alibaba Bailian',
  modelscope: 'ModelScope',
  kimi: 'Moonshot Kimi',
  minimax: 'MiniMax',
  custom: '',
};

function hostnameFromBaseUrl(baseUrl: string) {
  const cleanUrl = baseUrl.trim();
  if (!cleanUrl) {
    return '';
  }

  try {
    const url = new URL(cleanUrl.includes('://') ? cleanUrl : `https://${cleanUrl}`);
    return url.hostname.replace(/^www\./i, '').toLowerCase();
  } catch {
    return '';
  }
}

function siteNameForBaseUrl(baseUrl: string, fallback = '') {
  const hostname = hostnameFromBaseUrl(baseUrl);
  if (!hostname) {
    return fallback.trim();
  }

  const matched = baseUrlSiteNames.find(({ domain }) => hostname === domain || hostname.endsWith(`.${domain}`));
  return matched?.label ?? fallback.trim() ?? hostname;
}

function baseUrlInputWidth(value: string, placeholder?: string) {
  const length = (value || placeholder || '').length;
  return `${Math.min(Math.max(length + 2, 20), 48)}ch`;
}

interface BaseUrlInputWithSiteProps {
  value: string;
  placeholder?: string;
  fallbackSiteName?: string;
  onPointerDown: (event: PointerEvent<HTMLElement>) => void;
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
}

function BaseUrlInputWithSite({
  value,
  placeholder,
  fallbackSiteName,
  onPointerDown,
  onChange,
}: BaseUrlInputWithSiteProps) {
  const siteName = siteNameForBaseUrl(value, fallbackSiteName);

  return (
    <div className="base-url-input-shell" onPointerDown={onPointerDown}>
      <input
        value={value}
        placeholder={placeholder}
        style={{ width: baseUrlInputWidth(value, placeholder) }}
        onChange={onChange}
      />
      {siteName ? (
        <span className="base-url-site-name" title={`当前 Base URL 对应：${siteName}`}>
          （{siteName}）
        </span>
      ) : null}
    </div>
  );
}

function openExternal(url?: string) {
  const cleanUrl = url?.trim();
  if (cleanUrl) {
    window.open(cleanUrl, '_blank', 'noopener,noreferrer');
  }
}

function estimateImageCredits(config: NonNullable<CanvasNodeData['generationConfig']>) {
  return Math.max(1, Number(config.count) || 1);
}

function normalizeImageGenerationCount(count: number) {
  return Math.max(1, Math.min(MAX_IMAGE_GENERATION_COUNT, Math.round(count || 1)));
}

function aspectRatioIconMeta(ratio: string) {
  const [width = 1, height = 1] = ratio.split(':').map((part) => Number(part) || 1);
  if (width === height) {
    return { className: 'ratio-icon ratio-icon--square', label: '方形比例' };
  }
  if (width > height) {
    return { className: 'ratio-icon ratio-icon--landscape', label: '横向比例' };
  }
  return { className: 'ratio-icon ratio-icon--portrait', label: '竖向比例' };
}

function generationDisabledReason(
  node: CanvasNodeData,
  provider: ImageProviderConfig | undefined,
  config: CanvasNodeData['generationConfig'],
  inputSummary?: { images: number; texts: number },
) {
  if (isNodeRunning(node.status)) {
    return '正在生成图片';
  }
  if (!config || config.mode !== 'image') {
    return '当前只支持图片生成模式';
  }
  if (!provider?.baseUrl.trim()) {
    return '请先在 API 节点填写图片 API Base URL';
  }
  if (!provider?.apiKey.trim()) {
    return '请先在 API 节点填写图片 API Key';
  }
  if (!provider?.model.trim() && !config.model.trim()) {
    return '请先选择图片生成模型';
  }
  if (!node.prompt?.trim() && !inputSummary?.texts && !inputSummary?.images) {
    return '请先填写生成描述，或连接文本/图片节点提供提示词';
  }
  return '生成图片';
}

function isNodeRunning(status: CanvasNodeData['status']) {
  return status === 'running' || status === 'generating';
}

function isNodeError(status: CanvasNodeData['status']) {
  return status === 'error' || status === 'failed';
}

function isResultNode(node: CanvasNodeData) {
  return node.type === 'result' || node.type === 'image';
}

function isModelCallNode(node: CanvasNodeData) {
  return node.type === 'model-call' || node.type === 'generator';
}

function hasInputPorts(node: CanvasNodeData) {
  return getNodeDefinition(node.type).ports.some((port) => port.direction === 'input');
}

function canvasStatusClass(status: CanvasNodeData['status']) {
  if (isNodeRunning(status)) {
    return 'running';
  }
  if (isNodeError(status)) {
    return 'error';
  }
  return status;
}

function canvasStatusLabel(status: CanvasNodeData['status']) {
  if (isNodeRunning(status)) {
    return '生成中';
  }
  if (isNodeError(status)) {
    return '异常';
  }
  if (status === 'success') {
    return '完成';
  }
  return status;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  tone?: 'normal' | 'error';
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function roundPreviewZoom(value: number) {
  return Number(value.toFixed(3));
}

function clampPreviewZoom(value: number) {
  return roundPreviewZoom(clamp(value, IMAGE_PREVIEW_MIN_ZOOM, IMAGE_PREVIEW_MAX_ZOOM));
}

function previewFitZoomForSize(imageSize: CanvasSize | null, frameSize: CanvasSize) {
  if (!imageSize?.width || !imageSize.height || !frameSize.width || !frameSize.height) {
    return 1;
  }

  return clampPreviewZoom(Math.min(frameSize.width / imageSize.width, frameSize.height / imageSize.height, 1));
}

function centerPanOnFittedAxes(
  pan: CanvasPoint,
  imageSize: CanvasSize | null,
  frameSize: CanvasSize,
  zoom: number,
) {
  if (!imageSize?.width || !imageSize.height || !frameSize.width || !frameSize.height) {
    return pan;
  }

  const displayWidth = imageSize.width * zoom;
  const displayHeight = imageSize.height * zoom;
  return {
    x: displayWidth <= frameSize.width ? 0 : pan.x,
    y: displayHeight <= frameSize.height ? 0 : pan.y,
  };
}

function scalePanAroundViewportCenter(
  pan: CanvasPoint,
  currentZoom: number,
  nextZoom: number,
  imageSize: CanvasSize | null,
  frameSize: CanvasSize,
) {
  const ratio = nextZoom / Math.max(currentZoom, IMAGE_PREVIEW_MIN_ZOOM);
  return centerPanOnFittedAxes({
    x: Math.round(pan.x * ratio),
    y: Math.round(pan.y * ratio),
  }, imageSize, frameSize, nextZoom);
}

function sameCanvasSize(first: CanvasSize, second: CanvasSize) {
  return first.width === second.width && first.height === second.height;
}

function normalizeWheelDelta(event: WheelEvent<HTMLDivElement>) {
  const modeScale = event.deltaMode === 1
    ? 16
    : event.deltaMode === 2
      ? window.innerHeight
      : 1;
  return clamp(event.deltaY * modeScale, -MAX_WHEEL_DELTA, MAX_WHEEL_DELTA);
}

function sameStringList(a?: string[], b?: string[]) {
  if (a === b) {
    return true;
  }
  if (!a || !b || a.length !== b.length) {
    return false;
  }
  return a.every((value, index) => value === b[index]);
}

function sameInputSummary(a?: { images: number; texts: number }, b?: { images: number; texts: number }) {
  return a === b || Boolean(a && b && a.images === b.images && a.texts === b.texts);
}

function sameImagePreviewSourceState(a?: CanvasImagePreviewSourceState, b?: CanvasImagePreviewSourceState) {
  return a === b || Boolean(a && b &&
    a.sourceNodeId === b.sourceNodeId &&
    a.sourceTitle === b.sourceTitle &&
    a.status === b.status &&
    a.expectedCount === b.expectedCount &&
    a.completedCount === b.completedCount &&
    a.failedCount === b.failedCount &&
    a.runningCount === b.runningCount &&
    a.queuedCount === b.queuedCount &&
    a.isRunning === b.isRunning &&
    a.hasError === b.hasError &&
    a.aspectRatio === b.aspectRatio &&
    a.error === b.error &&
    sameStringList(a.failedMessages, b.failedMessages));
}

function sameGeneratorTextInputSources(a?: GeneratorTextInputSource[], b?: GeneratorTextInputSource[]) {
  if (a === b) {
    return true;
  }
  if (!a || !b || a.length !== b.length) {
    return false;
  }
  return a.every((source, index) => {
    const next = b[index];
    return source.edgeId === next.edgeId &&
      source.nodeId === next.nodeId &&
      source.title === next.title &&
      source.content === next.content;
  });
}

interface ReferenceMentionOption {
  assetId: string;
  name: string;
  label: string;
  searchText: string;
}

interface PromptMentionRange {
  start: number;
  end: number;
  query: string;
}

function fileStem(name: string) {
  const dotIndex = name.lastIndexOf('.');
  return dotIndex > 0 ? name.slice(0, dotIndex) : name;
}

function compactMentionLabel(value: string) {
  return value.length > 18 ? `${value.slice(0, 18)}...` : value;
}

function normalizeMentionLabel(name: string, fallback: string) {
  const stem = fileStem(name).trim() || fallback;
  const compact = compactMentionLabel(stem)
    .replace(/\s+/g, '_')
    .replace(/@/g, '')
    .trim();
  return compact || fallback;
}

function createReferenceMentionOptions(assetIds: string[], assetsById: Map<string, ImageAssetRecord>) {
  const labelCounts = new Map<string, number>();
  const baseOptions = assetIds.map((assetId, index) => {
    const asset = assetsById.get(assetId);
    const name = asset?.name?.trim() || `参考图${index + 1}`;
    const label = normalizeMentionLabel(name, `参考图${index + 1}`);
    labelCounts.set(label, (labelCounts.get(label) ?? 0) + 1);
    return { assetId, name, label };
  });
  const duplicateIndexes = new Map<string, number>();

  return baseOptions.map((option) => {
    const duplicateCount = labelCounts.get(option.label) ?? 0;
    const duplicateIndex = duplicateCount > 1
      ? (duplicateIndexes.set(option.label, (duplicateIndexes.get(option.label) ?? 0) + 1), duplicateIndexes.get(option.label))
      : undefined;
    const label = duplicateIndex ? `${option.label}_${duplicateIndex}` : option.label;
    return {
      ...option,
      label,
      searchText: `${label} ${option.name}`.toLowerCase(),
    };
  });
}

function findPromptMention(value: string, cursor: number): PromptMentionRange | undefined {
  const beforeCursor = value.slice(0, cursor);
  const start = beforeCursor.lastIndexOf('@');
  if (start < 0) {
    return undefined;
  }
  const query = beforeCursor.slice(start + 1);
  if (query.includes('@') || /\s/.test(query)) {
    return undefined;
  }
  return {
    start,
    end: cursor,
    query,
  };
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function removeMentionToken(prompt: string, label: string) {
  const tokenPattern = new RegExp(`@${escapeRegExp(label)}(?=\\s|$)`, 'g');
  return prompt.replace(tokenPattern, '').replace(/[ \t]{2,}/g, ' ');
}

function textModelWarning(model: string) {
  return IMAGE_MODEL_PATTERN.test(model)
    ? '当前选择的是图片生成模型，不适合用于临时对话。文本测试请换成 gemini-2.5-flash、gemini-2.5-pro、deepseek-chat 或其他聊天模型。'
    : undefined;
}

function previewAssetIdsForNode(node?: CanvasNodeData) {
  if (!node) {
    return [];
  }
  return Array.from(new Set([
    node.assetId,
    ...(node.outputAssetIds ?? []),
  ].filter(Boolean) as string[]));
}

function uniqueAssetIds(assetIds: Array<string | undefined>) {
  return Array.from(new Set(assetIds.filter(Boolean) as string[]));
}

function isImagePreviewHidden(node?: CanvasNodeData) {
  return node?.imagePreviewMode === 'hidden';
}

function isImagePreviewCollapsed(node?: CanvasNodeData) {
  return node?.imagePreviewMode === 'collapsed';
}

function aspectRatioCssValue(ratio?: string) {
  if (!ratio) {
    return undefined;
  }

  const [width = 16, height = 9] = ratio.split(':').map((part) => Number(part) || 1);
  return `${width} / ${height}`;
}

function sizeForDisplayAspectRatio(ratio?: string) {
  const [width = 16, height = 9] = (ratio ?? '16:9').split(':').map((part) => Number(part) || 1);
  const value = width / height;
  const maxWidth = 560;
  const maxHeight = 520;
  const minWidth = 260;
  const minHeight = 180;

  if (value >= 1) {
    return {
      width: maxWidth,
      height: Math.max(minHeight, Math.round(maxWidth / value)),
    };
  }

  return {
    width: Math.max(minWidth, Math.round(maxHeight * value)),
    height: maxHeight,
  };
}

function numericAspectRatio(ratio?: string) {
  const [width = 16, height = 9] = (ratio ?? '16:9').split(':').map((part) => Number(part) || 1);
  return width / height;
}

function assetAspectRatio(asset?: Pick<ImageAssetRecord, 'width' | 'height'>) {
  const width = Number(asset?.width);
  const height = Number(asset?.height);
  if (!width || !height) {
    return undefined;
  }
  return {
    cssValue: `${width} / ${height}`,
    ratio: width / height,
  };
}

function nodePreviewAspectRatio(node: CanvasNodeData, isGenerator: boolean, isResult: boolean) {
  if (isGenerator && node.generationConfig?.mode === 'image') {
    return aspectRatioCssValue(node.generationConfig.aspectRatio);
  }

  if (isResult && node.size.width > 0 && node.size.height > 0) {
    return `${node.size.width} / ${node.size.height}`;
  }

  if (node.displayAspectRatio) {
    return aspectRatioCssValue(node.displayAspectRatio);
  }

  return undefined;
}

function stopNodeInput(event: PointerEvent<HTMLElement>) {
  event.stopPropagation();
}

function stopNodeDoubleClick(event: MouseEvent<HTMLElement>) {
  event.preventDefault();
  event.stopPropagation();
}

function stopNodeWheel(event: WheelEvent<HTMLElement>) {
  event.stopPropagation();
}

async function writeTextToClipboard(text: string) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }

  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.left = '-9999px';
  textarea.style.top = '0';
  document.body.appendChild(textarea);
  textarea.select();

  try {
    if (!document.execCommand('copy')) {
      throw new Error('Copy command failed');
    }
  } finally {
    document.body.removeChild(textarea);
  }
}

function metaInstructionBranchCopyText(branch: CanvasMetaInstructionBranch) {
  return [branch.title.trim(), branch.prompt.trim()].filter(Boolean).join('\n\n');
}

function hasMetaInstructionBranchCopy(branch: CanvasMetaInstructionBranch) {
  return Boolean(metaInstructionBranchCopyText(branch).trim());
}

function metaInstructionBranchesCopyText(branches: CanvasMetaInstructionBranch[]) {
  return branches
    .map((branch, index) => {
      const title = branch.title.trim() || `分支 ${index + 1}`;
      const prompt = branch.prompt.trim();
      return prompt ? `${index + 1}. ${title}\n${prompt}` : `${index + 1}. ${title}`;
    })
    .filter((item) => item.trim())
    .join('\n\n');
}

function ImagePreviewFutureToolbar({ onAction }: { onAction: (label: string) => void }) {
  return (
    <div
      className="image-preview-future-toolbar"
      role="toolbar"
      aria-label="图片预览快捷操作"
      onPointerDown={stopNodeInput}
      onClick={(event) => event.stopPropagation()}
    >
      {imagePreviewFutureTools.map((tool) => (
        <button
          key={tool.key}
          className={`image-preview-future-button ${tool.iconOnly ? 'image-preview-future-button--icon' : ''}`.trim()}
          type="button"
          title={`${tool.label}（规划中）`}
          aria-label={`${tool.label} 功能规划中`}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            onAction(tool.label);
          }}
        >
          {tool.icon}
          {tool.iconOnly ? null : <span className="image-preview-future-label">{tool.label}</span>}
          {tool.hasMenu ? <ChevronDown className="image-preview-future-chevron" size={12} /> : null}
        </button>
      ))}
    </div>
  );
}

function nodeConnectionFrame(node: CanvasNodeData): { x: number; y: number; width: number; height: number } {
  if (isModelCallNode(node) && node.generationConfig?.mode === 'image') {
    const displaySize = sizeForDisplayAspectRatio(node.generationConfig.aspectRatio);
    const width = Math.min(node.size.width, displaySize.width);
    const height = Math.round(width / numericAspectRatio(node.generationConfig.aspectRatio));
    return {
      x: node.position.x + Math.round((node.size.width - width) / 2),
      y: node.position.y,
      width,
      height,
    };
  }

  return {
    x: node.position.x,
    y: node.position.y,
    width: node.size.width,
    height: node.size.height,
  };
}

function sourcePortForNode(node: CanvasNodeData) {
  if (isMetaInstructionNodeType(node.type) && getPortDefinition(node, PORTS.generatorImagesOut, 'output')) {
    return PORTS.generatorImagesOut;
  }
  if (isModelCallNode(node)) {
    const outputId = node.generationConfig?.mode === 'text' || node.generationConfig?.mode === 'agent'
      ? PORTS.generatorTextOut
      : PORTS.generatorImagesOut;
    if (getPortDefinition(node, outputId, 'output')) {
      return outputId;
    }
  }
  if (getPortDefinition(node, PORTS.textOut, 'output')) {
    return PORTS.textOut;
  }
  if (getPortDefinition(node, PORTS.imageOut, 'output')) {
    return PORTS.imageOut;
  }
  return getNodeDefinition(node.type).ports.find((port) => port.direction === 'output')?.id;
}

function getCachedImageAsset(assetId?: string) {
  return getCachedCanvasImageAsset(assetId);
}

function getCachedImageThumbnail(assetId?: string) {
  return getCachedCanvasImageThumbnail(assetId);
}

function getCachedImageSource(asset: ImageAssetRecord, renderMode: 'preview' | 'full') {
  return getCachedCanvasImageSource(asset, renderMode);
}

function getCachedPreviewAsset(asset: ImageAssetRecord) {
  return getCachedCanvasPreviewAsset(asset);
}

const CanvasAssetPreview = memo(function CanvasAssetPreview({
  assetId,
  alt,
  onOpen,
  onAssetReady,
  renderMode = 'preview',
  imageStyle,
}: {
  assetId?: string;
  alt: string;
  onOpen?: (assetId: string, title: string) => void;
  onAssetReady?: (asset: ImageAssetRecord) => void;
  renderMode?: 'preview' | 'full';
  imageStyle?: CSSProperties;
}) {
  const [asset, setAsset] = useState<ImageAssetRecord | undefined>();
  const [source, setSource] = useState<string | undefined>();
  const lastOpenPointerDownRef = useRef(0);

  useEffect(() => {
    let mounted = true;
    setAsset(undefined);
    setSource(undefined);
    markCanvasPerf(`assetPreview.load.${assetId ?? 'empty'}`);
    const loadAsset = renderMode === 'preview'
      ? getCachedImageThumbnail(assetId)
      : getCachedImageAsset(assetId);
    loadAsset
      .then(async (record) => {
        measureCanvasPerf('CanvasAssetPreview.assetLoad', `assetPreview.load.${assetId ?? 'empty'}`);
        if (mounted) {
          setAsset(record);
        }
        if (!record) {
          return;
        }
        markCanvasPerf(`assetPreview.source.${record.id}`);
        if (renderMode === 'preview' && !record.thumbnailDataUrl && !record.previewDataUrl) {
          const upgraded = await getCachedPreviewAsset(record);
          measureCanvasPerf('CanvasAssetPreview.previewSource', `assetPreview.source.${record.id}`);
          const previewSource = await getCachedImageSource(upgraded, 'preview');
          if (mounted) {
            setAsset(upgraded);
            setSource(previewSource);
          }
        } else {
          const nextSource = await getCachedImageSource(record, renderMode);
          measureCanvasPerf('CanvasAssetPreview.previewSource', `assetPreview.source.${record.id}`);
          if (mounted) {
            setSource(nextSource);
          }
        }
      })
      .catch(() => {
        if (mounted) {
          setAsset(undefined);
          setSource(undefined);
        }
      });
    return () => {
      mounted = false;
    };
  }, [assetId, renderMode]);

  if (!asset || !source) {
    return (
      <div className="free-image-placeholder">
        <ImageIcon size={34} />
      </div>
    );
  }

  function openPreview() {
    if (onOpen && asset) {
      onOpen(asset.id, alt);
    }
  }

  function reportAssetReady(width?: number, height?: number) {
    if (!onAssetReady || !asset) {
      return;
    }
    onAssetReady(width && height ? { ...asset, width, height } : asset);
  }

  return (
    <img
      className={`free-image ${onOpen ? 'is-zoomable' : ''}`.trim()}
      src={source}
      alt={alt}
      draggable={false}
      title={onOpen ? '双击放大预览' : undefined}
      style={imageStyle}
      onLoad={(event) => {
        reportAssetReady(event.currentTarget.naturalWidth, event.currentTarget.naturalHeight);
      }}
      onDragStart={(event) => event.preventDefault()}
      decoding="async"
      onPointerDown={(event) => {
        if (!onOpen || event.button !== 0) {
          return;
        }

        const elapsed = event.timeStamp - lastOpenPointerDownRef.current;
        lastOpenPointerDownRef.current = event.timeStamp;
        if (elapsed > 0 && elapsed <= 360) {
          event.preventDefault();
          event.stopPropagation();
          lastOpenPointerDownRef.current = 0;
          openPreview();
        }
      }}
      onClick={(event) => {
        if (event.detail < 2) {
          return;
        }
        event.stopPropagation();
        if (onOpen) {
          openPreview();
        }
      }}
      onDoubleClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        if (!onOpen) {
          return;
        }
        openPreview();
      }}
    />
  );
});

const ResultImagePreview = memo(function ResultImagePreview({
  node,
  onOpen,
  onDownload,
  onAssetReady,
}: {
  node: CanvasNodeData;
  onOpen: (assetId: string, title: string) => void;
  onDownload: (assetId: string, title: string) => void;
  onAssetReady?: (asset: ImageAssetRecord) => void;
}) {
  return (
    <div
      className={`result-image-preview ${node.assetId ? 'is-zoomable' : ''}`}
      title={node.assetId ? '双击放大预览' : undefined}
      onDoubleClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        if (node.assetId) {
          onOpen(node.assetId, node.title);
        }
      }}
    >
      <CanvasAssetPreview assetId={node.assetId} alt={node.title} onOpen={onOpen} onAssetReady={onAssetReady} />
      {node.assetId ? (
        <button
          className="image-node-download"
          type="button"
          title="下载图片"
          onPointerDown={stopNodeInput}
          onClick={(event) => {
            event.stopPropagation();
            onDownload(node.assetId!, node.title);
          }}
        >
          <Download size={15} />
        </button>
      ) : null}
    </div>
  );
});

function HiddenImagePreviewPlaceholder({
  node,
  assetIds,
  onOpen,
}: {
  node: CanvasNodeData;
  assetIds: string[];
  onOpen: (assetId: string, title: string) => void;
}) {
  const primaryAssetId = assetIds[0];
  const countLabel = assetIds.length > 1 ? `${assetIds.length} 张图片` : assetIds.length ? '1 张图片' : '无图片';

  return (
    <div
      className={`hidden-image-preview ${primaryAssetId ? 'is-zoomable' : ''}`.trim()}
      title={primaryAssetId ? '双击查看原图' : '缩略图已隐藏'}
      onDoubleClick={(event) => {
        if (!primaryAssetId) {
          return;
        }
        event.preventDefault();
        event.stopPropagation();
        onOpen(primaryAssetId, node.title);
      }}
    >
      <span className="hidden-image-preview__icon">
        <EyeOff size={18} />
      </span>
      <strong>缩略图已隐藏</strong>
      <span>{countLabel}</span>
      <small>{primaryAssetId ? '双击查看原图' : '保留节点和连线'}</small>
    </div>
  );
}

function CollapsedImagePreviewCard({
  node,
  assetIds,
  sourceState,
  onOpen,
}: {
  node: CanvasNodeData;
  assetIds: string[];
  sourceState?: CanvasImagePreviewSourceState;
  onOpen: (assetId: string, title: string) => void;
}) {
  const primaryAssetId = assetIds[0];
  const countLabel = assetIds.length
    ? `${assetIds.length} 张图片`
    : sourceState?.isRunning
      ? `生成中 ${sourceState.completedCount}/${Math.max(1, sourceState.expectedCount)}`
      : '无图片';
  const stateLabel = sourceState?.hasError
    ? `${sourceState.failedCount || 1} 张失败`
    : primaryAssetId
      ? '双击查看原图'
      : '保留节点和连线';

  return (
    <div
      className={`collapsed-image-preview ${primaryAssetId ? 'is-zoomable' : ''}`.trim()}
      title={primaryAssetId ? '双击查看原图' : '图片预览已折叠'}
      onDoubleClick={(event) => {
        if (!primaryAssetId) {
          return;
        }
        event.preventDefault();
        event.stopPropagation();
        onOpen(primaryAssetId, node.title);
      }}
    >
      <span className="collapsed-image-preview__icon">
        <Grid2X2 size={18} />
      </span>
      <span className="collapsed-image-preview__copy">
        <strong>{node.title || '图片预览'}</strong>
        <span>{countLabel}</span>
        <small>{stateLabel}</small>
      </span>
    </div>
  );
}

const ImagePreviewNodeStage = memo(function ImagePreviewNodeStage({
  node,
  inputPreviewAssetIds,
  inputPreviewSourceState,
  onOpen,
  onDownload,
  onAssetReady,
}: {
  node: CanvasNodeData;
  inputPreviewAssetIds?: string[];
  inputPreviewSourceState?: CanvasImagePreviewSourceState;
  onOpen: (assetId: string, title: string) => void;
  onDownload: (assetId: string, title: string) => void;
  onAssetReady?: (asset: ImageAssetRecord) => void;
}) {
  const assetIds = useMemo(
    () => uniqueAssetIds([...(inputPreviewAssetIds ?? []), ...previewAssetIdsForNode(node)]),
    [inputPreviewAssetIds, node],
  );
  const primaryAssetId = assetIds[0];
  const [primaryAsset, setPrimaryAsset] = useState<ImageAssetRecord | undefined>();

  useEffect(() => {
    let mounted = true;
    setPrimaryAsset(undefined);
    if (!primaryAssetId) {
      return () => {
        mounted = false;
      };
    }

    getCachedImageAsset(primaryAssetId)
      .then((asset) => {
        if (mounted) {
          setPrimaryAsset(asset);
        }
      })
      .catch(() => {
        if (mounted) {
          setPrimaryAsset(undefined);
        }
      });

    return () => {
      mounted = false;
    };
  }, [primaryAssetId]);

  const primaryDimensions = primaryAsset?.width && primaryAsset?.height
    ? `${primaryAsset.width} x ${primaryAsset.height}`
    : undefined;
  const isAutoGenerationPreview = node.type === 'image' &&
    Boolean(node.generationConfig) &&
    !assetIds.length &&
    (node.title.startsWith('图片预览') || Boolean(node.prompt?.startsWith('来源：')));
  const useLocalPreviewState = isNodeRunning(node.status) || isNodeError(node.status) || isAutoGenerationPreview;
  const localPreviewSourceState: CanvasImagePreviewSourceState | undefined = inputPreviewSourceState ?? (
    useLocalPreviewState
      ? {
          sourceNodeId: node.id,
          sourceTitle: node.title,
          status: isAutoGenerationPreview && node.status === 'idle' ? 'running' : node.status,
          expectedCount: Math.max(1, node.generationConfig?.count ?? 0, assetIds.length),
          completedCount: assetIds.length,
          failedCount: isNodeError(node.status)
            ? Math.max(0, Math.max(1, node.generationConfig?.count ?? 0, assetIds.length) - assetIds.length)
            : 0,
          runningCount: isNodeRunning(node.status) || isAutoGenerationPreview ? 1 : 0,
          queuedCount: 0,
          isRunning: isNodeRunning(node.status) || isAutoGenerationPreview,
          hasError: isNodeError(node.status),
          aspectRatio: node.displayAspectRatio ?? node.generationConfig?.aspectRatio,
          error: node.error,
          failedMessages: node.error ? [node.error] : undefined,
        }
      : undefined
  );
  const expectedCount = Math.max(
    localPreviewSourceState?.expectedCount ?? 0,
    assetIds.length,
  );
  const failedCount = localPreviewSourceState?.failedCount ?? 0;
  const pendingCount = localPreviewSourceState?.isRunning
    ? Math.max(0, expectedCount - assetIds.length - failedCount)
    : 0;
  const visibleSlotCount = Math.max(1, assetIds.length + pendingCount + failedCount);
  const columnCount = Math.min(3, Math.max(1, visibleSlotCount));
  const rowCount = Math.max(1, Math.ceil(visibleSlotCount / columnCount));
  const previewAspectRatio = aspectRatioCssValue(localPreviewSourceState?.aspectRatio ?? node.displayAspectRatio);
  const galleryStyle = {
    '--image-preview-columns': String(columnCount),
    '--image-preview-rows': String(rowCount),
    ...(previewAspectRatio ? { '--image-preview-tile-aspect-ratio': previewAspectRatio } : {}),
  } as CSSProperties;
  const hasGenerationState = Boolean(localPreviewSourceState);
  const isGenerating = Boolean(localPreviewSourceState?.isRunning);
  const countLabel = assetIds.length ? `${assetIds.length} 张图片` : '等待图片输出';
  const progressLabel = hasGenerationState
    ? `${isGenerating ? '生成中' : localPreviewSourceState?.hasError ? '生成异常' : assetIds.length ? '已完成' : '等待生成'} ${assetIds.length}/${Math.max(1, expectedCount)}`
    : assetIds.length ? `${assetIds.length} 张` : '未连接';
  const footerLabel = assetIds.length
    ? [countLabel, primaryDimensions, isGenerating ? progressLabel : '双击查看真实分辨率'].filter(Boolean).join(' · ')
    : hasGenerationState
      ? `${progressLabel}${failedCount ? ` · ${failedCount} 张失败` : ''}`
      : '从生成节点右侧拖线到这里，预览会自动读取上游图片。';
  const stageClassName = [
    'node-preview-stage',
    'image-preview-node-stage',
    assetIds.length ? 'has-assets' : 'is-empty',
    visibleSlotCount > 1 ? 'is-gallery' : 'is-single',
    isGenerating ? 'is-generating' : '',
    failedCount ? 'has-failures' : '',
  ].filter(Boolean).join(' ');
  const pendingSlots = Array.from({ length: pendingCount }, (_, index) => assetIds.length + index + 1);
  const failedSlots = Array.from({ length: failedCount }, (_, index) => assetIds.length + pendingCount + index + 1);
  const failedMessages = localPreviewSourceState?.failedMessages?.length
    ? localPreviewSourceState.failedMessages
    : localPreviewSourceState?.error
      ? [localPreviewSourceState.error]
      : node.error
        ? [node.error]
        : [];
  const footerTitle = failedMessages.length
    ? [footerLabel, ...failedMessages.slice(0, 5)].filter(Boolean).join('\n')
    : footerLabel;

  if (isImagePreviewCollapsed(node)) {
    return (
      <div className="node-preview-stage image-preview-node-stage is-collapsed-preview">
        <CollapsedImagePreviewCard
          node={node}
          assetIds={assetIds}
          sourceState={localPreviewSourceState}
          onOpen={onOpen}
        />
      </div>
    );
  }

  if (isImagePreviewHidden(node) && assetIds.length) {
    return (
      <div className="node-preview-stage image-preview-node-stage is-hidden-preview">
        <HiddenImagePreviewPlaceholder node={node} assetIds={assetIds} onOpen={onOpen} />
      </div>
    );
  }

  function renderAssetTile(assetId: string, index: number) {
    return (
      <button
        className="image-preview-node-tile"
        type="button"
        key={assetId}
        title={`双击查看第 ${index + 1} 张真实分辨率图片`}
        onPointerDown={stopNodeInput}
        onDoubleClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          onOpen(assetId, `${node.title} ${index + 1}`);
        }}
      >
        <CanvasAssetPreview assetId={assetId} alt={`${node.title} ${index + 1}`} onOpen={onOpen} />
        <span className="image-preview-node-tile__index">{index + 1}</span>
      </button>
    );
  }

  function renderPendingTile(slot: number) {
    return (
      <div className="image-preview-node-tile image-preview-node-tile--pending" key={`pending-${slot}`} aria-label={`第 ${slot} 张生成中`}>
        <i className="image-preview-node-skeleton__shine" aria-hidden="true" />
        <div className="image-preview-node-skeleton__content">
          <Loader2 className="is-spinning" size={16} />
          <strong>上游生成中</strong>
          <span>{slot}/{Math.max(1, expectedCount)}</span>
        </div>
      </div>
    );
  }

  function renderFailedTile(slot: number, index: number) {
    const failureMessage = failedMessages[index] ?? failedMessages[0];
    const label = failureMessage
      ? `第 ${slot} 张生成失败：${failureMessage}`
      : `第 ${slot} 张生成失败`;
    return (
      <div
        className="image-preview-node-tile image-preview-node-tile--failed"
        key={`failed-${slot}`}
        aria-label={label}
        title={failureMessage}
      >
        <X size={18} />
        <strong>生成失败</strong>
        <span>{slot}/{Math.max(1, expectedCount)}</span>
        {failureMessage ? <small className="image-preview-node-tile__error">{failureMessage}</small> : null}
      </div>
    );
  }

  return (
    <div className={stageClassName} onDoubleClick={assetIds.length ? undefined : stopNodeDoubleClick}>
      <div className="image-preview-node-stage__header">
        <span>
          <ImageIcon size={14} />
          预览输出
        </span>
        <strong>{progressLabel}</strong>
      </div>
      <div className="image-preview-node-stage__body">
        {visibleSlotCount > 1 || pendingCount || failedCount ? (
          <div className="image-preview-node-gallery" aria-label="上游生成图片预览" style={galleryStyle}>
            {assetIds.map(renderAssetTile)}
            {pendingSlots.map(renderPendingTile)}
            {failedSlots.map(renderFailedTile)}
          </div>
        ) : primaryAssetId ? (
          <CanvasAssetPreview
            assetId={primaryAssetId}
            alt={node.title}
            onOpen={onOpen}
            onAssetReady={onAssetReady}
          />
        ) : (
          <div className="image-preview-node-empty">
            {isGenerating ? <Loader2 className="is-spinning" size={28} /> : <ImageIcon size={28} />}
            <span>{isGenerating ? progressLabel : '等待生成节点图片输出'}</span>
          </div>
        )}
      </div>
      <div className="image-preview-node-stage__footer">
        <span title={footerTitle}>{footerLabel}</span>
        {primaryAssetId ? (
          <button
            className="image-node-download"
            type="button"
            title="下载当前第一张图片"
            onPointerDown={stopNodeInput}
            onClick={(event) => {
              event.stopPropagation();
              onDownload(primaryAssetId, node.title);
            }}
          >
            <Download size={14} />
          </button>
        ) : null}
      </div>
    </div>
  );
});

function NodeConnectionHandles({
  node,
  selected,
  onConnectStart,
  hideLeftHandle = false,
}: {
  node: CanvasNodeData;
  selected: boolean;
  onConnectStart: (event: PointerEvent<HTMLButtonElement>, node: CanvasNodeData, handle: CanvasEdgeHandle) => void;
  hideLeftHandle?: boolean;
}) {
  if (!selected || !sourcePortForNode(node)) {
    return null;
  }

  return (
    <>
      {hideLeftHandle ? null : (
        <button
          className="connection-handle connection-handle--left"
          type="button"
          data-connect-source={node.id}
          data-connect-handle="left"
          title="从左侧拖拽连接下一步"
          onPointerDown={(event) => onConnectStart(event, node, 'left')}
        >
          <Plus size={18} />
        </button>
      )}
      <button
        className="connection-handle connection-handle--right"
        type="button"
        data-connect-source={node.id}
        data-connect-handle="right"
        title="从右侧拖拽连接下一步"
        onPointerDown={(event) => onConnectStart(event, node, 'right')}
      >
        <Plus size={18} />
      </button>
    </>
  );
}

function estimatedGenerationProgress(elapsedMs: number) {
  const elapsedSeconds = Math.max(0, elapsedMs / 1000);
  if (elapsedSeconds < 3) {
    return 10 + elapsedSeconds * 8;
  }
  if (elapsedSeconds < 18) {
    return 34 + (1 - Math.exp(-(elapsedSeconds - 3) / 8)) * 38;
  }
  if (elapsedSeconds < 45) {
    return 72 + (1 - Math.exp(-(elapsedSeconds - 18) / 17)) * 18;
  }
  return Math.min(96, 90 + Math.log10(elapsedSeconds - 42) * 4);
}

function generationProgressStage(progress: number) {
  if (progress < 28) {
    return '准备请求与上传素材';
  }
  if (progress < 62) {
    return '模型正在构图';
  }
  if (progress < 88) {
    return '细化画面与光影';
  }
  return '等待图像数据返回';
}

function formatElapsedSeconds(elapsedMs: number) {
  return `${Math.max(1, Math.round(elapsedMs / 1000))}s`;
}

function GenerationProgressOverlay({ count = 1 }: { count?: number }) {
  const [elapsedMs, setElapsedMs] = useState(0);
  const normalizedCount = normalizeImageGenerationCount(count);
  const batchCount = Math.ceil(normalizedCount / 2);
  const isBatch = normalizedCount > 4;

  useEffect(() => {
    const startedAt = performance.now();
    const timerId = window.setInterval(() => {
      setElapsedMs(performance.now() - startedAt);
    }, 1000);

    return () => window.clearInterval(timerId);
  }, []);

  const progress = Math.round(estimatedGenerationProgress(elapsedMs));
  const stage = generationProgressStage(progress);
  const progressStyle = {
    '--node-generation-progress': `${progress}%`,
  } as CSSProperties;

  return (
    <div className="node-generation-progress" aria-live="polite" style={progressStyle}>
      <div className="node-generation-progress__mark">
        <Loader2 className="is-spinning" size={20} />
      </div>
      <div className="node-generation-progress__copy">
        <strong>{isBatch ? `正在批量生成 ${normalizedCount} 张` : '正在生成图片'}</strong>
        <span>{stage}，已等待 {formatElapsedSeconds(elapsedMs)}</span>
      </div>
      <div
        className="node-generation-progress__bar"
        role="progressbar"
        aria-label="图片生成进行中"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress}
      >
        <span />
      </div>
      <div className="node-generation-progress__meta">
        <span>{normalizedCount} 张</span>
        <span>{isBatch ? `约 ${batchCount} 轮并发请求` : '完成后自动写入节点'}</span>
      </div>
    </div>
  );
}

function metaBranchStatusLabel(status: CanvasMetaInstructionBranch['status']) {
  if (status === 'queued') {
    return '排队';
  }
  if (status === 'running') {
    return '生成中';
  }
  if (status === 'success') {
    return '完成';
  }
  if (status === 'error') {
    return '失败';
  }
  return '待生成';
}

function metaInstructionStatusLabel(status?: CanvasMetaInstructionState['status'], nodeStatus?: CanvasNodeData['status']) {
  if (isNodeRunning(nodeStatus ?? 'idle') && (!status || status === 'idle')) {
    return '生成中';
  }
  if (status === 'planning') {
    return '规划中';
  }
  if (status === 'generating') {
    return '生成中';
  }
  if (status === 'success') {
    return '完成';
  }
  if (status === 'error') {
    return '异常';
  }
  if (status === 'needs_clarification') {
    return '需要补充';
  }
  return '待运行';
}

function MetaInstructionOutputStage({ node }: { node: CanvasNodeData }) {
  const state = node.metaInstructionState;
  const branches = state?.branches ?? [];
  const totalCount = Math.max(1, branches.length, state?.branchCount ?? node.generationConfig?.count ?? 5);
  const generatedCount = uniqueAssetIds([
    ...(node.outputAssetIds ?? []),
    ...branches.flatMap((branch) => branch.assetIds),
  ]).length;
  const runningCount = branches.filter((branch) => branch.status === 'running').length;
  const queuedCount = branches.filter((branch) => branch.status === 'queued').length;
  const isNodeGenerating = isNodeRunning(node.status);
  const status = state?.status === 'idle' && isNodeGenerating
    ? 'generating'
    : state?.status ?? (isNodeGenerating ? 'generating' : 'idle');
  const visibleDots = Array.from({ length: Math.min(12, totalCount) }, (_, index) => {
    const branchStatus = branches[index]?.status;
    return branchStatus ?? (isNodeGenerating ? 'running' : 'queued');
  });
  const activeConcurrency = runningCount || (isNodeGenerating ? Math.min(META_INSTRUCTION_IMAGE_CONCURRENCY, totalCount) : 0);

  return (
    <div className={`node-preview-stage meta-instruction-output-stage is-${status}`} onDoubleClick={stopNodeDoubleClick}>
      <div className="meta-instruction-output-stage__summary">
        <span className={`meta-instruction-output-stage__dot is-${status}`} />
        <strong>{metaInstructionStatusLabel(status, node.status)}</strong>
        <small>{generatedCount}/{totalCount} 张</small>
      </div>
      <div className="meta-instruction-output-stage__hint">
        <ImageIcon size={15} />
        <span>右侧接口输出到图片预览节点</span>
      </div>
      <div className="meta-instruction-output-stage__queue" aria-label="生成队列状态">
        {visibleDots.map((dotStatus, index) => (
          <span className={`is-${dotStatus}`} key={`${dotStatus}-${index}`} />
        ))}
      </div>
      {activeConcurrency || queuedCount ? (
        <span className="meta-instruction-output-stage__activity">
          {Math.min(META_INSTRUCTION_IMAGE_CONCURRENCY, Math.max(1, activeConcurrency || queuedCount))} 并发
        </span>
      ) : null}
    </div>
  );
}

function MetaInstructionBranchTile({
  branch,
  index,
  onOpenImagePreview,
  previewAspectRatio,
}: {
  branch?: CanvasMetaInstructionBranch;
  index: number;
  onOpenImagePreview: (assetId: string, title: string) => void;
  previewAspectRatio?: string;
}) {
  const status = branch?.status ?? 'queued';
  const title = branch?.title || `结果 ${index + 1}`;
  const assetId = branch?.assetIds[0];
  const tileStyle = previewAspectRatio
    ? ({ '--meta-branch-preview-ratio': previewAspectRatio } as CSSProperties)
    : undefined;
  return (
    <article
      className={`meta-branch-tile is-${status}`}
      title={branch ? `${branch.title}\n${branch.prompt}` : title}
      onDoubleClick={stopNodeDoubleClick}
      style={tileStyle}
    >
      <div className="meta-branch-tile__media">
        {assetId ? (
          <CanvasAssetPreview assetId={assetId} alt={title} onOpen={onOpenImagePreview} />
        ) : status === 'running' ? (
          <Loader2 className="is-spinning" size={22} />
        ) : (
          <span className="meta-branch-tile__placeholder" />
        )}
      </div>
      <div className="meta-branch-tile__footer">
        <span className={`meta-branch-tile__index is-${status}`}>
          {status === 'success' && assetId ? <CheckCircle2 size={13} /> : index + 1}
        </span>
        <small title={branch?.error || metaBranchStatusLabel(status)}>{metaBranchStatusLabel(status)}</small>
      </div>
    </article>
  );
}

function MetaInstructionPreviewStage({
  node,
  onOpenImagePreview,
}: {
  node: CanvasNodeData;
  onOpenImagePreview: (assetId: string, title: string) => void;
}) {
  const lightweight = useCanvasInteractionModeStore(selectCanvasIsPanning);
  const state = node.metaInstructionState;
  const branches = state?.branches ?? [];
  const doneCount = branches.filter((branch) => branch.status === 'success').length;
  const runningCount = branches.filter((branch) => branch.status === 'running').length;
  const previewAspectRatio = aspectRatioCssValue(state?.settings?.aspectRatio ?? node.generationConfig?.aspectRatio);
  const expectedCount = Math.max(
    branches.length,
    state?.branchCount ?? node.generationConfig?.count ?? 5,
  );
  const previewBranches = Array.from({ length: Math.min(12, Math.max(1, expectedCount)) }, (_, index) => branches[index]);
  const successfulPreviewIndex = previewBranches.findIndex((branch) => branch?.assetIds[0]);
  const runningPreviewIndex = previewBranches.findIndex((branch) => branch?.status === 'running');
  const focusedPreviewIndex = successfulPreviewIndex >= 0
    ? successfulPreviewIndex
    : runningPreviewIndex >= 0
      ? runningPreviewIndex
      : 0;
  const focusedBranch = previewBranches[focusedPreviewIndex];
  const focusedStatus = focusedBranch?.status ?? 'queued';
  const focusedTitle = focusedBranch?.title || `结果 ${focusedPreviewIndex + 1}`;
  const focusedAssetId = focusedBranch?.assetIds[0];
  const heroStyle = previewAspectRatio
    ? ({ '--meta-branch-preview-ratio': previewAspectRatio } as CSSProperties)
    : undefined;

  if (lightweight) {
    return (
      <div className="node-preview-stage meta-instruction-preview-stage meta-instruction-preview-stage--lightweight" onDoubleClick={stopNodeDoubleClick}>
        <div className="meta-instruction-preview-header">
          <span>{state?.status === 'generating' ? '生成中' : '内部结果'}</span>
          <strong>{doneCount}/{expectedCount}</strong>
          {runningCount ? <Loader2 className="is-spinning" size={14} /> : null}
        </div>
        <div className="meta-branch-progress-strip" aria-hidden="true">
          {previewBranches.map((branch, index) => (
            <span className={`meta-branch-progress-dot is-${branch?.status ?? 'queued'}`} key={branch?.id ?? `placeholder-${index}`} />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="node-preview-stage meta-instruction-preview-stage" onDoubleClick={stopNodeDoubleClick}>
      <div className="meta-instruction-preview-header">
        <span>{state?.status === 'generating' ? '生成中' : '内部结果'}</span>
        <strong>{doneCount}/{expectedCount}</strong>
        {runningCount ? <Loader2 className="is-spinning" size={14} /> : null}
      </div>
      <div className="meta-instruction-preview-layout">
        <section className={`meta-preview-hero is-${focusedStatus}`} style={heroStyle}>
          <div className="meta-preview-hero__media">
            {focusedAssetId ? (
              <CanvasAssetPreview assetId={focusedAssetId} alt={focusedTitle} onOpen={onOpenImagePreview} />
            ) : focusedStatus === 'running' ? (
              <Loader2 className="is-spinning" size={28} />
            ) : (
              <span className={`meta-preview-hero__placeholder is-${focusedStatus}`} />
            )}
          </div>
          <div className="meta-preview-hero__caption">
            <span>{focusedPreviewIndex + 1}</span>
            <strong title={focusedTitle}>{focusedTitle}</strong>
            <small>{metaBranchStatusLabel(focusedStatus)}</small>
          </div>
        </section>
        <div className="meta-branch-gallery meta-branch-gallery--rail">
          {previewBranches.map((branch, index) => (
            <MetaInstructionBranchTile
              key={branch?.id ?? `placeholder-${index}`}
              branch={branch}
              index={index}
              onOpenImagePreview={onOpenImagePreview}
              previewAspectRatio={previewAspectRatio}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function MetaInstructionBranchList({
  branches,
  onOpenImagePreview,
  onRerunBranch,
  onCopyBranch,
  rerunDisabled = false,
  previewAspectRatio,
  targetDimensionsLabel,
}: {
  branches: CanvasMetaInstructionBranch[];
  onOpenImagePreview: (assetId: string, title: string) => void;
  onRerunBranch?: (branchId: string) => void;
  onCopyBranch?: (branch: CanvasMetaInstructionBranch) => void;
  rerunDisabled?: boolean;
  previewAspectRatio?: string;
  targetDimensionsLabel: string;
}) {
  const lightweight = useCanvasInteractionModeStore(selectCanvasIsPanning);
  if (lightweight || !branches.length) {
    return null;
  }

  return (
    <div className="meta-instruction-branch-list">
      {branches.map((branch, index) => {
        const assetId = branch.assetIds[0];
        const resultStyle = previewAspectRatio
          ? ({ '--meta-branch-preview-ratio': previewAspectRatio } as CSSProperties)
          : undefined;
        return (
          <article
            className={`meta-instruction-branch-row is-${branch.status}`}
            key={branch.id}
            onDoubleClick={stopNodeDoubleClick}
          >
            <div className="meta-instruction-branch-index">{index + 1}</div>
            <div className="meta-instruction-branch-copy">
              <div className="meta-instruction-branch-heading">
                <span className={`meta-instruction-branch-status-dot is-${branch.status}`} />
                <strong>{metaBranchStatusLabel(branch.status)}</strong>
                <span title={branch.title}>{branch.title}</span>
              </div>
              <small>{targetDimensionsLabel}</small>
              {branch.error ? <small title={branch.error}>{branch.error}</small> : null}
              {branch.status === 'running' ? (
                <div className="meta-instruction-branch-progress" aria-label="生成中">
                  <span />
                </div>
              ) : null}
            </div>
            {onCopyBranch ? (
              <button
                className="meta-instruction-branch-copy-button"
                type="button"
                disabled={!hasMetaInstructionBranchCopy(branch)}
                title="复制这条提示词"
                aria-label={`复制第 ${index + 1} 条提示词`}
                onPointerDown={stopNodeInput}
                onClick={(event) => {
                  event.stopPropagation();
                  onCopyBranch(branch);
                }}
              >
                <Clipboard size={13} />
              </button>
            ) : null}
            <div className="meta-instruction-branch-result" style={resultStyle}>
              {assetId ? (
                <CanvasAssetPreview assetId={assetId} alt={branch.title} onOpen={onOpenImagePreview} />
              ) : branch.status === 'running' ? (
                <Loader2 className="is-spinning" size={18} />
              ) : (
                <span className={`meta-instruction-branch-result-dot is-${branch.status}`} />
              )}
            </div>
            {onRerunBranch ? (
              <button
                className="meta-instruction-branch-retry"
                type="button"
                disabled={rerunDisabled || branch.status === 'running' || branch.status === 'queued'}
                title={branch.status === 'error' ? '重新生成这个失败分支' : '重新生成这个分支图片'}
                onPointerDown={stopNodeInput}
                onClick={(event) => {
                  event.stopPropagation();
                  onRerunBranch(branch.id);
                }}
              >
                {branch.status === 'running' || branch.status === 'queued'
                  ? <Loader2 className="is-spinning" size={13} />
                  : <RefreshCcw size={13} />}
                <span>{branch.status === 'error' ? '重试' : '重生'}</span>
              </button>
            ) : null}
          </article>
        );
      })}
    </div>
  );
}

function ReferenceInputRail({
  node,
  slots,
  onConnectStart,
  onMoveSlot,
}: {
  node: CanvasNodeData;
  slots?: ReferenceInputSlot[];
  onConnectStart: (event: PointerEvent<HTMLButtonElement>, node: CanvasNodeData, handle: CanvasEdgeHandle) => void;
  onMoveSlot?: (nodeId: string, edgeId: string, direction: 'up' | 'down') => void;
}) {
  const lightweight = useCanvasInteractionModeStore(selectCanvasIsPanning);
  if (!slots?.length) {
    return null;
  }

  const occupiedSlots = slots.filter((slot) => slot.edgeId);
  const slotDataAttributes = (slot: ReferenceInputSlot) => ({
    'data-reference-slot': 'true',
    'data-reference-slot-node-id': node.id,
    'data-reference-slot-handle': slot.handle,
  });

  return (
    <div className="reference-input-rail" aria-label="参考图输入槽">
      {slots.map((slot) => {
        const occupied = Boolean(slot.edgeId);
        const occupiedIndex = occupiedSlots.findIndex((item) => item.edgeId === slot.edgeId);
        const canMoveUp = occupied && occupiedIndex > 0;
        const canMoveDown = occupied && occupiedIndex >= 0 && occupiedIndex < occupiedSlots.length - 1;
        const title = occupied
          ? `${slot.label}：已连接 ${Math.max(1, slot.assetIds.length)} 张参考图`
          : `${slot.label}：拖入图片连接，或从这里拖出下一步`;
        return (
          <div
            className="reference-input-slot-wrap"
            key={slot.handle}
            {...slotDataAttributes(slot)}
          >
            <button
              className={`reference-input-slot ${occupied ? 'is-occupied' : 'is-empty'} ${lightweight ? 'is-lightweight' : ''}`}
              type="button"
              title={title}
              data-reference-slot="true"
              data-reference-slot-node-id={node.id}
              data-reference-slot-handle={slot.handle}
              onPointerDown={(event) => {
                if (occupied) {
                  stopNodeInput(event);
                  return;
                }
                onConnectStart(event, node, slot.handle);
              }}
            >
              <span className="reference-input-slot__dot" aria-hidden="true">
                {slot.assetIds[0] ? (
                  lightweight ? <ImageIcon size={14} /> : <CanvasAssetPreview assetId={slot.assetIds[0]} alt={slot.label} />
                ) : (
                  <Plus size={18} />
                )}
              </span>
              <span className="reference-input-slot__label">{slot.label}</span>
            </button>
            {occupied && onMoveSlot && (canMoveUp || canMoveDown) ? (
              <span className="reference-input-slot__order" onPointerDown={stopNodeInput}>
                <button
                  type="button"
                  title="上移参考图"
                  disabled={!canMoveUp}
                  onPointerDown={stopNodeInput}
                  onClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    if (slot.edgeId) {
                      onMoveSlot(node.id, slot.edgeId, 'up');
                    }
                  }}
                >
                  <ChevronUp size={12} />
                </button>
                <button
                  type="button"
                  title="下移参考图"
                  disabled={!canMoveDown}
                  onPointerDown={stopNodeInput}
                  onClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    if (slot.edgeId) {
                      onMoveSlot(node.id, slot.edgeId, 'down');
                    }
                  }}
                >
                  <ChevronDown size={12} />
                </button>
              </span>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

function DraggableReferenceInputRail({
  node,
  slots,
  onConnectStart,
  onReorderSlots,
}: {
  node: CanvasNodeData;
  slots?: ReferenceInputSlot[];
  onConnectStart: (event: PointerEvent<HTMLButtonElement>, node: CanvasNodeData, handle: CanvasEdgeHandle) => void;
  onReorderSlots?: (nodeId: string, edgeIds: string[]) => void;
}) {
  const lightweight = useCanvasInteractionModeStore(selectCanvasIsPanning);
  if (!slots?.length) {
    return null;
  }

  const occupiedEdgeIds = slots.map((slot) => slot.edgeId).filter(Boolean) as string[];
  const { canReorder, dragState, itemProps, rootRef } = useAssetReorder(
    occupiedEdgeIds,
    occupiedEdgeIds.length > 1 && onReorderSlots ? (nextEdgeIds) => onReorderSlots(node.id, nextEdgeIds) : undefined,
  );

  return (
    <div
      ref={rootRef}
      className={`reference-input-rail ${canReorder ? 'is-reorderable' : ''} ${dragState ? 'is-reordering' : ''}`.trim()}
      aria-label="Reference image inputs"
    >
      {slots.map((slot) => {
        const occupied = Boolean(slot.edgeId);
        const reorderProps = occupied && slot.edgeId && canReorder ? itemProps(slot.edgeId) : {};
        const title = occupied
          ? `${slot.label}: connected ${Math.max(1, slot.assetIds.length)} reference image${canReorder ? ', drag to reorder' : ''}`
          : `${slot.label}: connect or start from this reference slot`;
        return (
          <div
            className="reference-input-slot-wrap"
            key={slot.edgeId ?? slot.handle}
            data-reference-slot="true"
            data-reference-slot-node-id={node.id}
            data-reference-slot-handle={slot.handle}
            {...reorderProps}
          >
            <button
              className={`reference-input-slot ${occupied ? 'is-occupied' : 'is-empty'} ${lightweight ? 'is-lightweight' : ''}`}
              type="button"
              title={title}
              data-reference-slot="true"
              data-reference-slot-node-id={node.id}
              data-reference-slot-handle={slot.handle}
              onPointerDown={(event) => {
                if (occupied) {
                  if (!canReorder) {
                    stopNodeInput(event);
                  }
                  return;
                }
                onConnectStart(event, node, slot.handle);
              }}
            >
              <span className="reference-input-slot__dot" aria-hidden="true">
                {slot.assetIds[0] ? (
                  lightweight ? <ImageIcon size={14} /> : <CanvasAssetPreview assetId={slot.assetIds[0]} alt={slot.label} />
                ) : (
                  <Plus size={18} />
                )}
              </span>
              <span className="reference-input-slot__label">{slot.label}</span>
            </button>
          </div>
        );
      })}
    </div>
  );
}

const NodePreviewStage = memo(function NodePreviewStage({
  node,
  meta,
  isResult,
  isGenerator,
  inputPreviewAssetIds,
  inputPreviewSourceState,
  onOpenImagePreview,
  onDownloadImage,
  onImageAspectRatio,
  onPatch,
  selected,
  textEditorRef,
}: {
  node: CanvasNodeData;
  meta: { label: string; icon: ReactNode };
  isResult: boolean;
  isGenerator: boolean;
  inputPreviewAssetIds?: string[];
  inputPreviewSourceState?: CanvasImagePreviewSourceState;
  onOpenImagePreview: (assetId: string, title: string) => void;
  onDownloadImage: (assetId: string, title: string) => void;
  onImageAspectRatio?: (ratio: number) => void;
  onPatch: (id: string, patch: Partial<CanvasNodeData>) => void;
  selected: boolean;
  textEditorRef?: { current: HTMLTextAreaElement | null };
}) {
  const previewAssetId = previewAssetIdsForNode(node)[0];
  const [resolvedAssetRatio, setResolvedAssetRatio] = useState<{
    assetId?: string;
    value: NonNullable<ReturnType<typeof assetAspectRatio>>;
  }>();
  const currentAssetRatio = resolvedAssetRatio && resolvedAssetRatio.assetId === previewAssetId
    ? resolvedAssetRatio.value
    : undefined;
  const fallbackIcon = isGenerator ? <Send size={30} /> : meta.icon;
  const showGenerationProgress = isGenerator && node.generationConfig?.mode === 'image' && isNodeRunning(node.status);
  const configuredPreviewAspectRatio = nodePreviewAspectRatio(node, isGenerator, isResult);
  const previewAspectRatio = configuredPreviewAspectRatio ?? currentAssetRatio?.cssValue;
  const generatorPreviewSize = isGenerator && node.generationConfig?.mode === 'image'
    ? sizeForDisplayAspectRatio(node.generationConfig.aspectRatio)
    : undefined;
  const previewStyle = previewAspectRatio
    ? ({
      '--node-preview-aspect-ratio': previewAspectRatio,
      ...(generatorPreviewSize ? { '--node-preview-width': `${generatorPreviewSize.width}px` } : {}),
    } as CSSProperties)
    : undefined;
  const previewClassName = [
    'node-preview-stage',
    'node-preview-stage--empty',
    isGenerator ? 'node-preview-stage--generator' : '',
    showGenerationProgress ? 'node-preview-stage--progressing' : '',
    node.type === 'image' || node.type === 'result' ? 'node-preview-stage--asset' : '',
    node.type === 'video' ? 'node-preview-stage--video' : '',
    node.type === 'audio' ? 'node-preview-stage--audio' : '',
    node.type === 'agent' ? 'node-preview-stage--agent' : '',
  ].filter(Boolean).join(' ');

  const handleAssetReady = useCallback((asset: ImageAssetRecord) => {
    const ratio = assetAspectRatio(asset);
    if (!ratio) {
      return;
    }
    setResolvedAssetRatio((current) => (
      current?.assetId === previewAssetId && current.value.cssValue === ratio.cssValue
        ? current
        : { assetId: previewAssetId, value: ratio }
    ));
    onImageAspectRatio?.(ratio.ratio);
  }, [onImageAspectRatio, previewAssetId]);

  if (isMetaInstructionNodeType(node.type)) {
    return <MetaInstructionOutputStage node={node} />;
  }

  if (node.type === 'image') {
    return (
      <ImagePreviewNodeStage
        node={node}
        inputPreviewAssetIds={inputPreviewAssetIds}
        inputPreviewSourceState={inputPreviewSourceState}
        onOpen={onOpenImagePreview}
        onDownload={onDownloadImage}
        onAssetReady={handleAssetReady}
      />
    );
  }

  if (isResult) {
    const assetIds = previewAssetIdsForNode(node);
    if (isImagePreviewCollapsed(node)) {
      return (
        <div className="node-preview-stage node-preview-stage--image is-collapsed-preview" style={previewStyle}>
          <CollapsedImagePreviewCard node={node} assetIds={assetIds} onOpen={onOpenImagePreview} />
        </div>
      );
    }
    if (isImagePreviewHidden(node) && assetIds.length) {
      return (
        <div className="node-preview-stage node-preview-stage--image is-hidden-preview" style={previewStyle}>
          <HiddenImagePreviewPlaceholder node={node} assetIds={assetIds} onOpen={onOpenImagePreview} />
        </div>
      );
    }

    return (
      <div className="node-preview-stage node-preview-stage--image" style={previewStyle}>
        <ResultImagePreview
          node={node}
          onOpen={onOpenImagePreview}
          onDownload={onDownloadImage}
          onAssetReady={handleAssetReady}
        />
      </div>
    );
  }

  if (node.type === 'text') {
    const textValue = node.textOutput ?? '';
    const hasTextValue = Boolean(textValue.trim());

    return (
      <div className={`node-preview-stage node-preview-stage--text ${hasTextValue ? 'has-text' : 'is-empty'}`} style={previewStyle}>
        {selected ? (
          <textarea
            ref={textEditorRef}
            className="text-node-canvas-editor"
            value={textValue}
            placeholder="生成后可在这里编辑文字"
            aria-label="画布文本内容"
            onPointerDown={stopNodeInput}
            onChange={(event) => onPatch(node.id, { textOutput: event.target.value })}
          />
        ) : hasTextValue ? (
          <div className="text-node-canvas-readonly">{textValue}</div>
        ) : null}
        {!hasTextValue ? (
          <span className="text-node-canvas-placeholder" aria-hidden="true">
            <Type size={34} />
          </span>
        ) : null}
      </div>
    );
  }

  if (isGenerator && previewAssetId) {
    const assetIds = previewAssetIdsForNode(node);
    if (isImagePreviewCollapsed(node)) {
      return (
        <div className={`node-preview-stage node-preview-stage--image node-preview-stage--generated is-collapsed-preview ${showGenerationProgress ? 'node-preview-stage--progressing' : ''}`} style={previewStyle}>
          <CollapsedImagePreviewCard node={node} assetIds={assetIds} onOpen={onOpenImagePreview} />
          {showGenerationProgress ? <GenerationProgressOverlay count={node.generationConfig?.count} /> : null}
        </div>
      );
    }
    if (isImagePreviewHidden(node)) {
      return (
        <div className={`node-preview-stage node-preview-stage--image node-preview-stage--generated is-hidden-preview ${showGenerationProgress ? 'node-preview-stage--progressing' : ''}`} style={previewStyle}>
          <HiddenImagePreviewPlaceholder node={node} assetIds={assetIds} onOpen={onOpenImagePreview} />
          {showGenerationProgress ? <GenerationProgressOverlay count={node.generationConfig?.count} /> : null}
        </div>
      );
    }

    return (
      <div className={`node-preview-stage node-preview-stage--image node-preview-stage--generated ${showGenerationProgress ? 'node-preview-stage--progressing' : ''}`} style={previewStyle}>
        <CanvasAssetPreview assetId={previewAssetId} alt={node.title} onOpen={onOpenImagePreview} onAssetReady={handleAssetReady} />
        {showGenerationProgress ? <GenerationProgressOverlay count={node.generationConfig?.count} /> : null}
      </div>
    );
  }

  return (
    <div className={previewClassName} style={previewStyle}>
      <span className="node-preview-stage__icon">{fallbackIcon}</span>
      <span>{isGenerator ? '生成预览区域' : meta.label}</span>
      {showGenerationProgress ? <GenerationProgressOverlay count={node.generationConfig?.count} /> : null}
    </div>
  );
});

interface NodeModeChip {
  key: string;
  label: string;
  active?: boolean;
  disabled?: boolean;
  nextPhase?: boolean;
  onClick?: () => void;
}

function NodeModeChips({
  mode,
  nodeType,
  hasReferenceInput = false,
  onTextToImage,
  onReferenceMode,
  onNextPhase,
}: {
  mode?: string;
  nodeType: CanvasNodeType;
  hasReferenceInput?: boolean;
  onTextToImage?: () => void;
  onReferenceMode?: () => void;
  onNextPhase?: (label: string) => void;
}) {
  const chips: NodeModeChip[] = mode === 'video'
    ? [
        { key: 'video-text', label: '文生视频', active: true, nextPhase: true },
        { key: 'video-reference', label: '参考图', nextPhase: true },
        { key: 'video-panorama', label: '全景图', nextPhase: true },
        { key: 'video-control', label: '高级控制', nextPhase: true },
      ]
      : mode === 'audio'
        ? [
            { key: 'audio-generate', label: '音频生成', active: true, nextPhase: true },
            { key: 'voiceover', label: '配音', nextPhase: true },
            { key: 'music', label: '音乐', nextPhase: true },
            { key: 'denoise', label: '降噪', nextPhase: true },
          ]
      : mode === 'text'
        ? [
            { key: 'text-generate', label: '文本生成', active: true },
            { key: 'optimize', label: '优化', nextPhase: true },
            { key: 'expand', label: '扩写', nextPhase: true },
            { key: 'extract', label: '提炼', nextPhase: true },
          ]
        : mode === 'agent' || nodeType === 'agent'
          ? [
              { key: 'agent', label: 'Agent模式', active: true, nextPhase: true },
              { key: 'knowledge', label: '知识', nextPhase: true },
              { key: 'web', label: '联网搜索', nextPhase: true },
              { key: 'tools', label: '工具调用', nextPhase: true },
            ]
          : [
              { key: 'text-image', label: '文生图', active: !hasReferenceInput, onClick: onTextToImage },
              { key: 'reference-image', label: '参考图', active: hasReferenceInput, onClick: onReferenceMode },
              { key: 'panorama', label: '全景图', nextPhase: true },
              { key: 'advanced', label: '高级控制', nextPhase: true },
            ];

  return (
    <div className="node-mode-chips" aria-label="节点快捷模式">
      {chips.map((chip) => (
        <button
          key={chip.key}
          type="button"
          className={[
            chip.active ? 'is-active' : '',
            chip.nextPhase ? 'is-next-phase' : '',
          ].filter(Boolean).join(' ')}
          disabled={chip.disabled}
          onPointerDown={stopNodeInput}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            if (chip.nextPhase) {
              onNextPhase?.(chip.label);
              return;
            }
            chip.onClick?.();
          }}
        >
          {chip.label}
        </button>
      ))}
    </div>
  );
}

function NodeControlDock({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={`node-control-dock ${className ?? ''}`.trim()}>
      <button
        className="node-dock-expand"
        type="button"
        title="展开面板"
        onPointerDown={stopNodeInput}
        onClick={(event) => event.stopPropagation()}
      >
        <Maximize2 size={13} />
      </button>
      {children}
    </div>
  );
}

export interface ImagePreviewGalleryItem {
  assetId: string;
  title: string;
}

export interface ImagePreviewSelection extends ImagePreviewGalleryItem {
  items?: ImagePreviewGalleryItem[];
  index?: number;
}

export function ImagePreviewModal({
  image,
  onClose,
  onDownload,
  onNavigate,
}: {
  image: ImagePreviewSelection;
  onClose: () => void;
  onDownload: (assetId: string, title: string) => void;
  onNavigate?: (index: number) => void;
}) {
  const [previewZoom, setPreviewZoom] = useState(1);
  const [previewPan, setPreviewPan] = useState({ x: 0, y: 0 });
  const [previewDragging, setPreviewDragging] = useState(false);
  const [previewImageSize, setPreviewImageSize] = useState<CanvasSize | null>(null);
  const [previewFrameSize, setPreviewFrameSize] = useState<CanvasSize>({ width: 0, height: 0 });
  const previewFrameRef = useRef<HTMLDivElement | null>(null);
  const previewTransformRef = useRef<{
    zoom: number;
    pan: CanvasPoint;
  }>({
    zoom: 1,
    pan: { x: 0, y: 0 },
  });
  const previewDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);
  const previewNeedsInitialFitRef = useRef(true);
  const previewItems = image.items?.length ? image.items : [{ assetId: image.assetId, title: image.title }];
  const previewIndex = clamp(image.index ?? previewItems.findIndex((item) => item.assetId === image.assetId), 0, previewItems.length - 1);
  const hasPreviewNavigation = previewItems.length > 1;

  function navigatePreviewImage(direction: -1 | 1) {
    if (!hasPreviewNavigation || !onNavigate) {
      return;
    }
    const nextIndex = (previewIndex + direction + previewItems.length) % previewItems.length;
    onNavigate(nextIndex);
  }

  useEffect(() => {
    previewTransformRef.current = {
      zoom: 1,
      pan: { x: 0, y: 0 },
    };
    setPreviewZoom(1);
    setPreviewPan({ x: 0, y: 0 });
    setPreviewDragging(false);
    setPreviewImageSize(null);
    previewDragRef.current = null;
    previewNeedsInitialFitRef.current = true;
  }, [image.assetId]);

  useEffect(() => {
    const frame = previewFrameRef.current;
    if (!frame) {
      return undefined;
    }

    const updateFrameSize = () => {
      setPreviewFrameSize({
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

  const previewFitZoom = previewFitZoomForSize(previewImageSize, previewFrameSize);
  const previewCanPan = Boolean(previewImageSize);
  const previewIsFit = Math.abs(previewZoom - previewFitZoom) <= 0.01;

  useEffect(() => {
    if (!previewNeedsInitialFitRef.current || !previewImageSize || !previewFrameSize.width || !previewFrameSize.height) {
      return;
    }
    previewNeedsInitialFitRef.current = false;
    previewTransformRef.current = {
      zoom: previewFitZoom,
      pan: { x: 0, y: 0 },
    };
    setPreviewZoom(previewFitZoom);
    setPreviewPan({ x: 0, y: 0 });
  }, [previewFitZoom, previewFrameSize.height, previewFrameSize.width, previewImageSize]);

  useEffect(() => {
    const constrainedPan = centerPanOnFittedAxes(
      previewTransformRef.current.pan,
      previewImageSize,
      previewFrameSize,
      previewTransformRef.current.zoom,
    );
    if (constrainedPan.x === previewTransformRef.current.pan.x && constrainedPan.y === previewTransformRef.current.pan.y) {
      return;
    }

    previewTransformRef.current = {
      ...previewTransformRef.current,
      pan: constrainedPan,
    };
    setPreviewPan(constrainedPan);
  }, [previewFrameSize, previewImageSize, previewZoom]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onClose();
        return;
      }
      if (event.key === 'ArrowLeft' && hasPreviewNavigation) {
        event.preventDefault();
        navigatePreviewImage(-1);
        return;
      }
      if (event.key === 'ArrowRight' && hasPreviewNavigation) {
        event.preventDefault();
        navigatePreviewImage(1);
        return;
      }
      if (event.key === '0' || event.key === '1') {
        event.preventDefault();
        resetPreviewTransform();
        return;
      }
      if (event.key.toLowerCase() === 'f') {
        event.preventDefault();
        fitPreviewToFrame();
        return;
      }
      if (event.key === '+' || event.key === '=') {
        event.preventDefault();
        setPreviewTransform(previewTransformRef.current.zoom * 1.18);
        return;
      }
      if (event.key === '-' || event.key === '_') {
        event.preventDefault();
        setPreviewTransform(previewTransformRef.current.zoom / 1.18);
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [hasPreviewNavigation, onClose, onNavigate, previewFitZoom, previewFrameSize, previewImageSize, previewIndex, previewItems.length, previewZoom]);

  function setPreviewTransform(
    nextZoom: number,
    options?: {
      center?: boolean;
    },
  ) {
    const clampedZoom = clampPreviewZoom(nextZoom);
    const currentTransform = previewTransformRef.current;
    const nextPan = options?.center
      ? { x: 0, y: 0 }
      : scalePanAroundViewportCenter(
          currentTransform.pan,
          currentTransform.zoom,
          clampedZoom,
          previewImageSize,
          previewFrameSize,
        );
    previewTransformRef.current = {
      zoom: clampedZoom,
      pan: nextPan,
    };
    setPreviewZoom(clampedZoom);
    setPreviewPan(nextPan);
  }

  function fitPreviewToFrame() {
    setPreviewTransform(previewFitZoom, { center: true });
  }

  function resetPreviewTransform() {
    setPreviewTransform(1, { center: true });
  }

  function togglePreviewFit() {
    if (previewIsFit && previewFitZoom !== 1) {
      resetPreviewTransform();
      return;
    }
    fitPreviewToFrame();
  }

  function zoomPreview(event: WheelEvent<HTMLDivElement>) {
    event.preventDefault();
    event.stopPropagation();
    const { zoom: currentZoom } = previewTransformRef.current;
    setPreviewTransform(currentZoom * Math.exp(-normalizeWheelDelta(event) * 0.0018));
  }

  function startPreviewPan(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || !previewCanPan) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    previewDragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: previewTransformRef.current.pan.x,
      originY: previewTransformRef.current.pan.y,
    };
    setPreviewDragging(true);
  }

  function movePreviewPan(event: PointerEvent<HTMLDivElement>) {
    const drag = previewDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }

    if ((event.buttons & 1) !== 1) {
      stopPreviewPan(event);
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    const nextPan = {
      x: drag.originX + event.clientX - drag.startX,
      y: drag.originY + event.clientY - drag.startY,
    };
    const constrainedPan = centerPanOnFittedAxes(
      nextPan,
      previewImageSize,
      previewFrameSize,
      previewTransformRef.current.zoom,
    );
    previewTransformRef.current = {
      ...previewTransformRef.current,
      pan: constrainedPan,
    };
    setPreviewPan(constrainedPan);
  }

  function stopPreviewPan(event: PointerEvent<HTMLDivElement>) {
    const drag = previewDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    previewDragRef.current = null;
    setPreviewDragging(false);
  }

  const previewDisplaySize = previewImageSize
    ? {
        width: previewImageSize.width * previewZoom,
        height: previewImageSize.height * previewZoom,
      }
    : undefined;
  const previewImageLayerStyle = previewDisplaySize
    ? ({
        width: `${previewDisplaySize.width}px`,
        height: `${previewDisplaySize.height}px`,
        ...(previewFrameSize.width && previewFrameSize.height
          ? {
              left: `${previewFrameSize.width / 2 + previewPan.x - previewDisplaySize.width / 2}px`,
              top: `${previewFrameSize.height / 2 + previewPan.y - previewDisplaySize.height / 2}px`,
              transform: 'none',
            }
          : {}),
      } as CSSProperties)
    : undefined;
  const originalImageStyle = previewDisplaySize
    ? ({
        display: 'block',
        width: '100%',
        height: '100%',
        maxWidth: 'none',
        maxHeight: 'none',
        minHeight: 0,
      } as CSSProperties)
    : undefined;

  return (
    <div
      className="image-preview-modal"
      role="dialog"
      aria-modal="true"
      aria-label="图片预览"
      onPointerDown={(event) => {
        event.stopPropagation();
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="image-preview-modal__panel" onPointerDown={(event) => event.stopPropagation()}>
        <div className="image-preview-modal__actions">
          <span className="image-preview-modal__zoom-status">{Math.round(previewZoom * 100)}%</span>
          {hasPreviewNavigation ? (
            <span className="image-preview-modal__gallery-status">{previewIndex + 1}/{previewItems.length}</span>
          ) : null}
          <button type="button" title="适应窗口" onClick={fitPreviewToFrame}>
            <Maximize2 size={15} />
            适应
          </button>
          <button type="button" title="按原图大小显示" onClick={resetPreviewTransform}>
            <RulerDimensionLine size={15} />
            原图
          </button>
          <button type="button" title="下载图片" onClick={() => onDownload(image.assetId, image.title)}>
            <Download size={15} />
            下载
          </button>
          <button type="button" title="关闭预览" onClick={onClose}>
            <X size={15} />
            关闭
          </button>
        </div>
        <div
          ref={previewFrameRef}
          className={`image-preview-modal__image ${previewCanPan ? 'is-zoomed' : ''} ${
            previewDragging ? 'is-panning' : ''
          }`}
          onWheel={zoomPreview}
          onPointerDown={startPreviewPan}
          onPointerMove={movePreviewPan}
          onPointerUp={stopPreviewPan}
          onPointerCancel={stopPreviewPan}
          onLostPointerCapture={stopPreviewPan}
          onDoubleClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            togglePreviewFit();
          }}
        >
          {hasPreviewNavigation ? (
            <>
              <button
                className="image-preview-modal__nav image-preview-modal__nav--prev"
                type="button"
                title="Previous image"
                aria-label="Previous image"
                onPointerDown={(event) => event.stopPropagation()}
                onDoubleClick={(event) => event.stopPropagation()}
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  navigatePreviewImage(-1);
                }}
              >
                <ChevronLeft size={28} />
              </button>
              <button
                className="image-preview-modal__nav image-preview-modal__nav--next"
                type="button"
                title="Next image"
                aria-label="Next image"
                onPointerDown={(event) => event.stopPropagation()}
                onDoubleClick={(event) => event.stopPropagation()}
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  navigatePreviewImage(1);
                }}
              >
                <ChevronRight size={28} />
              </button>
            </>
          ) : null}
          <div className="image-preview-modal__image-layer" style={previewImageLayerStyle}>
            <CanvasAssetPreview
              assetId={image.assetId}
              alt={image.title}
              renderMode="full"
              imageStyle={originalImageStyle}
              onAssetReady={(asset) => {
                if (asset.width && asset.height) {
                  const nextImageSize = { width: asset.width, height: asset.height };
                  setPreviewImageSize((currentImageSize) => (
                    currentImageSize && sameCanvasSize(currentImageSize, nextImageSize)
                      ? currentImageSize
                      : nextImageSize
                  ));
                }
              }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

function GeneratedOutputSummary({
  assetIds,
  onOpen,
}: {
  assetIds?: string[];
  onOpen: (assetId: string, title: string) => void;
}) {
  if (!assetIds?.length) {
    return null;
  }

  const latestAssetId = assetIds[0];
  if (!latestAssetId) {
    return null;
  }

  return (
    <div className="generated-strip generated-strip--summary">
      <span className="generated-strip__status" aria-hidden="true">
        <CheckCircle2 size={16} />
        已完成
      </span>
      <span className="generated-strip__copy">
        <strong>已生成 {assetIds.length} 张图片</strong>
        <span>结果图已作为图片节点放在画布上</span>
      </span>
      <button
        type="button"
        onPointerDown={stopNodeInput}
        onClick={(event) => {
          event.stopPropagation();
          onOpen(latestAssetId, '生成图片');
        }}
      >
        预览最新
      </button>
    </div>
  );
}

function GeneratorReferencePreview({
  assetIds,
  onOpen,
}: {
  assetIds?: string[];
  onOpen: (assetId: string, title: string) => void;
}) {
  const uniqueAssetIds = Array.from(new Set(assetIds ?? []));
  const visibleAssetIds = uniqueAssetIds.slice(0, 4);
  const hiddenCount = Math.max(0, uniqueAssetIds.length - visibleAssetIds.length);

  if (!visibleAssetIds.length) {
    return (
      <div className="generator-thumb generator-thumb--empty" title="连接图片节点后会在这里显示参考图预览">
        <ImageIcon size={18} />
      </div>
    );
  }

  return (
    <div className="generator-thumb generator-thumb--references" title={`${uniqueAssetIds.length} 张已连接参考图`}>
      <div className={`generator-reference-grid generator-reference-grid--${visibleAssetIds.length}`}>
        {visibleAssetIds.map((assetId) => (
          <span className="generator-reference-thumb" key={assetId}>
            <CanvasAssetPreview assetId={assetId} alt="连接参考图" onOpen={onOpen} />
          </span>
        ))}
      </div>
      {hiddenCount ? <span className="generator-reference-more">+{hiddenCount}</span> : null}
    </div>
  );
}

function GeneratorTextInputPreview({ sources }: { sources?: GeneratorTextInputSource[] }) {
  if (!sources?.length) {
    return null;
  }

  const visibleSources = sources.slice(0, 3);
  const hiddenCount = Math.max(0, sources.length - visibleSources.length);

  return (
    <div className="generator-text-inputs" aria-label="已连接文字输入">
      <div className="generator-text-inputs__header">
        <span>
          <Type size={13} />
          已连接文字
        </span>
        <small>{sources.length} 段</small>
      </div>
      <div className="generator-text-inputs__list">
        {visibleSources.map((source) => (
          <div
            className={`generator-text-source ${source.content ? '' : 'is-empty'}`.trim()}
            key={source.edgeId}
            title={`${source.title}\n${source.content || '暂无文字内容'}`}
          >
            <span className="generator-text-source__name">{source.title}</span>
            <span className="generator-text-source__excerpt">{compactGeneratorTextInput(source.content)}</span>
          </div>
        ))}
        {hiddenCount ? (
          <div className="generator-text-source generator-text-source--more">
            +{hiddenCount} 段文字
          </div>
        ) : null}
      </div>
    </div>
  );
}

function GeneratorPromptMentionEditor({
  node,
  referenceAssetIds,
  textInputSources,
  onPatch,
}: {
  node: CanvasNodeData;
  referenceAssetIds?: string[];
  textInputSources?: GeneratorTextInputSource[];
  onPatch: CanvasNodeProps['onPatch'];
}) {
  const promptTextAreaRef = useRef<HTMLTextAreaElement | null>(null);
  const [assetRecordsById, setAssetRecordsById] = useState<Map<string, ImageAssetRecord>>(new Map());
  const [mentionOpen, setMentionOpen] = useState(false);
  const [mentionQuery, setMentionQuery] = useState('');
  const [mentionRange, setMentionRange] = useState<PromptMentionRange | undefined>();
  const [activeMentionIndex, setActiveMentionIndex] = useState(0);
  const uniqueReferenceAssetIds = useMemo(
    () => Array.from(new Set(referenceAssetIds ?? [])),
    [referenceAssetIds],
  );
  const referenceAssetKey = uniqueReferenceAssetIds.join('\u0001');
  const referenceOptions = useMemo(
    () => createReferenceMentionOptions(uniqueReferenceAssetIds, assetRecordsById),
    [assetRecordsById, referenceAssetKey],
  );
  const optionByAssetId = useMemo(
    () => new Map(referenceOptions.map((option) => [option.assetId, option])),
    [referenceOptions],
  );
  const selectedAssetIds = useMemo(() => {
    const availableAssetIds = new Set(uniqueReferenceAssetIds);
    return Array.from(new Set(node.referencedAssetIds ?? []))
      .filter((assetId) => availableAssetIds.has(assetId));
  }, [node.referencedAssetIds, referenceAssetKey]);
  const selectedOptions = selectedAssetIds
    .map((assetId) => optionByAssetId.get(assetId))
    .filter(Boolean) as ReferenceMentionOption[];
  const filteredMentionOptions = useMemo(() => {
    if (!mentionOpen || !referenceOptions.length) {
      return [];
    }
    const query = mentionQuery.trim().toLowerCase();
    return (query
      ? referenceOptions.filter((option) => option.searchText.includes(query))
      : referenceOptions).slice(0, 8);
  }, [mentionOpen, mentionQuery, referenceOptions]);
  const hasConnectedTextInputs = Boolean(textInputSources?.length);
  const promptPlaceholder = uniqueReferenceAssetIds.length
    ? hasConnectedTextInputs
      ? '补充画面细节，输入 @ 选择已连接参考图...'
      : '描述你想生成的画面，输入 @ 选择已连接参考图...'
    : hasConnectedTextInputs
      ? '补充画面细节...'
      : '描述你想生成的画面...';

  useEffect(() => {
    let mounted = true;
    if (!uniqueReferenceAssetIds.length) {
      setAssetRecordsById(new Map());
      return undefined;
    }

    Promise.all(uniqueReferenceAssetIds.map(async (assetId) => {
      const thumbnail = await getCachedImageThumbnail(assetId).catch(() => undefined);
      const asset = thumbnail ?? await getCachedImageAsset(assetId).catch(() => undefined);
      return asset ? [assetId, asset] as const : undefined;
    })).then((records) => {
      if (!mounted) {
        return;
      }
      setAssetRecordsById(new Map(records.filter(Boolean) as Array<readonly [string, ImageAssetRecord]>));
    }).catch(() => {
      if (mounted) {
        setAssetRecordsById(new Map());
      }
    });

    return () => {
      mounted = false;
    };
  }, [referenceAssetKey]);

  useEffect(() => {
    setActiveMentionIndex((index) => Math.min(index, Math.max(0, filteredMentionOptions.length - 1)));
  }, [filteredMentionOptions.length]);

  function updateMentionState(target: HTMLTextAreaElement) {
    const range = findPromptMention(target.value, target.selectionStart ?? target.value.length);
    setMentionRange(range);
    setMentionQuery(range?.query ?? '');
    setMentionOpen(Boolean(range));
    setActiveMentionIndex(0);
  }

  function selectedAssetIdsForPrompt(value: string) {
    return selectedAssetIds.filter((assetId) => {
      const option = optionByAssetId.get(assetId);
      return option ? value.includes(`@${option.label}`) : false;
    });
  }

  function patchPromptValue(value: string) {
    const patch: Partial<CanvasNodeData> = { prompt: value };
    if (node.referencedAssetIds?.length) {
      const nextSelectedAssetIds = selectedAssetIdsForPrompt(value);
      if (!sameStringList(node.referencedAssetIds, nextSelectedAssetIds)) {
        patch.referencedAssetIds = nextSelectedAssetIds.length ? nextSelectedAssetIds : undefined;
      }
    }
    onPatch(node.id, patch);
  }

  function insertMention(option: ReferenceMentionOption) {
    const target = promptTextAreaRef.current;
    const prompt = target?.value ?? node.prompt ?? '';
    const selectionStart = target?.selectionStart ?? prompt.length;
    const selectionEnd = target?.selectionEnd ?? selectionStart;
    const liveRange = target ? findPromptMention(prompt, selectionStart) : undefined;
    const range = liveRange ?? mentionRange;
    const insertStart = range?.start ?? selectionStart;
    const insertEnd = Math.max(range?.end ?? selectionStart, selectionEnd);
    const mention = `@${option.label} `;
    const nextPrompt = `${prompt.slice(0, insertStart)}${mention}${prompt.slice(insertEnd)}`;
    const nextCursor = insertStart + mention.length;
    const nextSelectedAssetIds = Array.from(new Set([...selectedAssetIds, option.assetId]));

    onPatch(node.id, {
      prompt: nextPrompt,
      referencedAssetIds: nextSelectedAssetIds,
    });
    setMentionOpen(false);
    setMentionRange(undefined);
    setMentionQuery('');

    window.setTimeout(() => {
      target?.focus();
      target?.setSelectionRange(nextCursor, nextCursor);
    }, 0);
  }

  function removeSelectedReference(assetId: string) {
    const option = optionByAssetId.get(assetId);
    const nextSelectedAssetIds = selectedAssetIds.filter((item) => item !== assetId);
    onPatch(node.id, {
      prompt: option ? removeMentionToken(node.prompt ?? '', option.label) : node.prompt,
      referencedAssetIds: nextSelectedAssetIds.length ? nextSelectedAssetIds : undefined,
    });
  }

  function handlePromptChange(event: ChangeEvent<HTMLTextAreaElement>) {
    patchPromptValue(event.currentTarget.value);
    updateMentionState(event.currentTarget);
  }

  function handlePromptKeyDown(event: ReactKeyboardEvent<HTMLTextAreaElement>) {
    if (!mentionOpen) {
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      setMentionOpen(false);
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveMentionIndex((index) => Math.min(index + 1, Math.max(0, filteredMentionOptions.length - 1)));
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveMentionIndex((index) => Math.max(0, index - 1));
      return;
    }
    if ((event.key === 'Enter' || event.key === 'Tab') && filteredMentionOptions.length) {
      event.preventDefault();
      insertMention(filteredMentionOptions[activeMentionIndex] ?? filteredMentionOptions[0]);
    }
  }

  return (
    <div className="node-mention-editor" onPointerDown={stopNodeInput}>
      {selectedOptions.length ? (
        <div className="node-mentioned-images" aria-label="已选择参考图">
          {selectedOptions.map((option) => (
            <span className="node-mentioned-image" key={option.assetId} title={option.name}>
              <span className="node-mentioned-image__thumb" aria-hidden="true">
                <CanvasAssetPreview assetId={option.assetId} alt={option.name} />
              </span>
              <span>@{option.label}</span>
              <button
                type="button"
                aria-label={`移除 ${option.label}`}
                onPointerDown={stopNodeInput}
                onClick={() => removeSelectedReference(option.assetId)}
              >
                <X size={12} />
              </button>
            </span>
          ))}
        </div>
      ) : null}
      <GeneratorTextInputPreview sources={textInputSources} />
      <div className="node-mention-input-shell">
        <textarea
          ref={promptTextAreaRef}
          className="node-prompt-field node-prompt-field--generator"
          value={node.prompt ?? ''}
          placeholder={promptPlaceholder}
          onPointerDown={stopNodeInput}
          onChange={handlePromptChange}
          onKeyDown={handlePromptKeyDown}
          onKeyUp={(event) => {
            if (['Enter', 'Tab', 'Escape', 'ArrowDown', 'ArrowUp'].includes(event.key)) {
              return;
            }
            updateMentionState(event.currentTarget);
          }}
          onClick={(event) => updateMentionState(event.currentTarget)}
          onFocus={(event) => updateMentionState(event.currentTarget)}
          onBlur={() => window.setTimeout(() => setMentionOpen(false), 140)}
        />
        {mentionOpen ? (
          <div className="node-mention-menu" role="listbox" aria-label="选择参考图">
            {!uniqueReferenceAssetIds.length ? (
              <p className="node-mention-empty">先连接图片节点后再使用 @ 选择参考图</p>
            ) : filteredMentionOptions.length ? (
              filteredMentionOptions.map((option, index) => (
                <button
                  className={index === activeMentionIndex ? 'is-active' : ''}
                  key={option.assetId}
                  type="button"
                  role="option"
                  aria-selected={index === activeMentionIndex}
                  onPointerDown={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                  }}
                  onClick={() => insertMention(option)}
                >
                  <span className="node-mention-menu__thumb" aria-hidden="true">
                    <CanvasAssetPreview assetId={option.assetId} alt={option.name} />
                  </span>
                  <span className="node-mention-menu__copy">
                    <strong>@{option.label}</strong>
                    <small>{option.name}</small>
                  </span>
                </button>
              ))
            ) : (
              <p className="node-mention-empty">没有匹配的参考图</p>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function TextModelPicker({
  selectedModel,
  selectedProviderType,
  providers,
  open,
  onOpenChange,
  onSelect,
  className = '',
}: {
  selectedModel: string;
  selectedProviderType?: ProviderType;
  providers: ProviderConfig[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: (option: TextModelOption) => void;
  className?: string;
}) {
  const pickerRef = useRef<HTMLDivElement | null>(null);
  const selectedOption = textModelOptionForSelection(selectedModel, selectedProviderType);
  const selectedProvider = selectedOption ? textProviderForOption(providers, selectedOption) : undefined;
  const selectedProviderModel = selectedOption
    ? modelForTextProvider(selectedProvider, selectedOption.model, selectedOption.model)
    : selectedProvider?.model;
  const selectedLabel = selectedOption?.label ?? textModelLabel(selectedModel);
  const selectedTitle = selectedOption
    ? `${selectedOption.label}${selectedProvider?.profileName ? ` / ${selectedProvider.profileName}` : ''}${selectedProviderModel ? ` / ${selectedProviderModel}` : ''}`
    : textModelLabel(selectedModel);

  useEffect(() => {
    if (!open) {
      return undefined;
    }

    function handlePointerDown(event: globalThis.PointerEvent) {
      if (!pickerRef.current?.contains(event.target as Node)) {
        onOpenChange(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onOpenChange(false);
      }
    }

    window.addEventListener('pointerdown', handlePointerDown, true);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown, true);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onOpenChange]);

  return (
    <div
      ref={pickerRef}
      className={`generator-select-shell generator-select-shell--model generator-select-shell--custom ${open ? 'is-open' : ''} ${className}`.trim()}
      title={selectedTitle}
      onPointerDown={stopNodeInput}
    >
      <button
        type="button"
        className={`generator-model-trigger ${open ? 'is-open' : ''}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="选择大模型语言"
        onClick={() => onOpenChange(!open)}
      >
        <Type size={14} />
        <span className="generator-select-value">{selectedLabel}</span>
        <span className="select-caret" aria-hidden="true">
          <ChevronDown size={14} />
        </span>
      </button>
      {open ? (
        <div className="generator-model-menu" role="menu">
          {textModelOptions.map((option) => {
            const provider = textProviderForOption(providers, option);
            const connected = isTextProviderConnected(provider);
            const selected = option.model === selectedOption?.model || option.providerType === selectedOption?.providerType;
            return (
              <button
                key={option.providerType}
                type="button"
                role="menuitemradio"
                aria-checked={selected}
                aria-disabled={!connected}
                className={`${selected ? 'is-selected' : ''} ${connected ? '' : 'is-unavailable'}`.trim()}
                title={connected
                  ? `${provider?.profileName ?? option.label} / ${provider?.model ?? option.model}`
                  : textProviderUnavailableMessage(option, provider)}
                onClick={() => onSelect(option)}
              >
                <span className="generator-model-option-text">
                  <strong>{option.label}</strong>
                  <small>{connected ? modelForTextProvider(provider, option.model, option.model) : '未连接 API'}</small>
                </span>
                {selected ? <CheckCircle2 size={13} aria-hidden="true" /> : null}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

function ImageModelPicker({
  selectedModel,
  selectedProviderId,
  options,
  open,
  onOpenChange,
  onSelect,
  className,
}: {
  selectedModel: string;
  selectedProviderId?: string;
  options: ImageModelOption[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: (option: ImageModelOption) => void;
  className?: string;
}) {
  const pickerRef = useRef<HTMLDivElement | null>(null);
  const canonicalSelectedModel = canonicalImageModel(selectedModel);
  const selectedOption = options.find((option) => (
    option.providerId === selectedProviderId && canonicalImageModel(option.model) === canonicalSelectedModel
  )) ?? options.find((option) => canonicalImageModel(option.model) === canonicalSelectedModel);

  useEffect(() => {
    if (!open) {
      return undefined;
    }

    function handlePointerDown(event: globalThis.PointerEvent) {
      if (!pickerRef.current?.contains(event.target as Node)) {
        onOpenChange(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onOpenChange(false);
      }
    }

    window.addEventListener('pointerdown', handlePointerDown, true);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown, true);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onOpenChange]);

  return (
    <div
      ref={pickerRef}
      className={`generator-select-shell generator-select-shell--model generator-select-shell--custom ${className ?? ''} ${open ? 'is-open' : ''}`.trim()}
      title={selectedOption?.label ?? fullImageModelLabel(selectedModel)}
      onPointerDown={stopNodeInput}
    >
      <button
        type="button"
        className={`generator-model-trigger ${open ? 'is-open' : ''}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="图片模型"
        onClick={() => onOpenChange(!open)}
      >
        <ImageIcon size={14} />
        <span className="generator-select-value">{selectedOption?.label ?? shortImageModelLabel(selectedModel)}</span>
        <span className="select-caret" aria-hidden="true">
          <ChevronDown size={14} />
        </span>
      </button>
      {open ? (
        <div className="generator-model-menu generator-model-menu--image" role="menu">
          {options.map((option) => {
            const selected = option.key === selectedOption?.key;
            return (
            <button
              key={option.key}
              type="button"
              role="menuitemradio"
              aria-checked={selected}
              className={selected ? 'is-selected' : ''}
              onClick={() => onSelect(option)}
            >
              <span className="generator-model-option-text">
                <strong>{option.shortLabel}</strong>
                <small>{option.providerLabel}</small>
              </span>
              {selected ? <CheckCircle2 size={13} aria-hidden="true" /> : null}
            </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

function formatHistoryTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return date.toLocaleString();
}

export function GenerationHistoryPanel({
  node,
  expanded,
  onToggle,
  onSetOutput,
  onCreateNode,
  onDeleteItem,
  onOpenImagePreview,
}: {
  node: CanvasNodeData;
  expanded: boolean;
  onToggle: () => void;
  onSetOutput: (item: CanvasGenerationHistoryItem) => void;
  onCreateNode: (item: CanvasGenerationHistoryItem) => void;
  onDeleteItem: (item: CanvasGenerationHistoryItem) => void;
  onOpenImagePreview: (assetId: string, title: string) => void;
}) {
  const history = node.generationHistory ?? [];
  if (!history.length) {
    return (
      <section className="generation-history-panel is-empty">
        <div className="generation-history-header">
          <div>
            <strong>生成历史</strong>
            <span>运行图片生成后会保存在这里</span>
          </div>
          <Images size={16} />
        </div>
      </section>
    );
  }

  const latest = history[0];
  return (
    <section className={`generation-history-panel ${expanded ? 'is-expanded' : 'is-collapsed'}`}>
      <button className="generation-history-summary" type="button" onClick={onToggle}>
        <div className="history-stack-preview history-stack-preview--compact" aria-hidden="true">
          <Images size={18} />
          <span>{history.length}</span>
        </div>
        <div className="history-summary-copy">
          <strong>生成历史</strong>
          <span>{history.length} 张 / {fullImageModelLabel(latest.model)} / {latest.imageSize ?? '2K'} / {imageGenerationDimensionsLabel(latest.aspectRatio, latest.imageSize ?? '2K')}</span>
          <small>{formatHistoryTime(latest.createdAt)}</small>
        </div>
        <span className="history-toggle-text">{expanded ? '收起' : '展开'}</span>
      </button>

      {expanded ? (
        <div className="generation-history-grid">
          {history.map((item) => (
            <article className="generation-history-item" key={item.id}>
              <div className="generation-history-thumb">
                <CanvasAssetPreview assetId={item.assetId} alt="历史图片" onOpen={onOpenImagePreview} />
              </div>
              <div className="generation-history-meta">
                <strong>{fullImageModelLabel(item.model)}</strong>
                <span>{item.providerLabel} / {item.aspectRatio} / {item.imageSize ?? '2K'} / {imageGenerationDimensionsLabel(item.aspectRatio, item.imageSize ?? '2K')}</span>
                <small>{formatHistoryTime(item.createdAt)}</small>
              </div>
              <div className="generation-history-actions">
                <button type="button" onClick={() => onSetOutput(item)}>设为输出</button>
                <button type="button" onClick={() => onCreateNode(item)}>创建节点</button>
                <button type="button" className="is-danger" onClick={() => onDeleteItem(item)}>删除</button>
              </div>
            </article>
          ))}
        </div>
      ) : null}
    </section>
  );
}

interface ApiNodeProps {
  selected: boolean;
  node: CanvasNodeData;
  onPointerDown: (event: PointerEvent<HTMLDivElement>, nodeId: string) => void;
  onSelect: (id: string, additive: boolean) => void;
  onDelete: (id: string) => void;
}

function NodeResizeHandles({
  node,
  onResizeStart,
}: {
  node: CanvasNodeData;
  onResizeStart: (event: PointerEvent<HTMLButtonElement>, node: CanvasNodeData, handle: ResizeHandle) => void;
}) {
  const handles: ResizeHandle[] = node.type === 'image' ? ['corner'] : ['right', 'bottom', 'corner'];
  return (
    <>
      {handles.includes('right') ? (
        <button
          className="node-resize-handle node-resize-handle--right"
          type="button"
          title="横向拉伸节点"
          aria-label="横向拉伸节点"
          onPointerDown={(event) => onResizeStart(event, node, 'right')}
          onClick={(event) => event.stopPropagation()}
        />
      ) : null}
      {handles.includes('bottom') ? (
        <button
          className="node-resize-handle node-resize-handle--bottom"
          type="button"
          title="上下拉伸节点"
          aria-label="上下拉伸节点"
          onPointerDown={(event) => onResizeStart(event, node, 'bottom')}
          onClick={(event) => event.stopPropagation()}
        />
      ) : null}
      <button
        className="node-resize-handle node-resize-handle--corner"
        type="button"
        title={node.type === 'image' ? '等比缩放图片节点' : '缩放节点大小'}
        aria-label={node.type === 'image' ? '等比缩放图片节点' : '缩放节点大小'}
        onPointerDown={(event) => onResizeStart(event, node, 'corner')}
        onClick={(event) => event.stopPropagation()}
      />
    </>
  );
}

function ApiNode({ selected, node, onPointerDown, onSelect, onDelete }: ApiNodeProps) {
  const nodeGlowRef = useRef<HTMLDivElement | null>(null);
  usePointerGlow(nodeGlowRef);
  const providers = useApiStore((state) => state.providers);
  const activeProviderId = useApiStore((state) => state.activeProviderId);
  const setActiveProvider = useApiStore((state) => state.setActiveProvider);
  const addProfile = useApiStore((state) => state.addProfile);
  const deleteProfile = useApiStore((state) => state.deleteProfile);
  const updateProvider = useApiStore((state) => state.updateProvider);
  const setProviderStatus = useApiStore((state) => state.setProviderStatus);
  const imageProviders = useWorkflowStore((state) => state.imageProviders);
  const activeImageProviderId = useWorkflowStore((state) => state.activeImageProviderId);
  const setActiveImageProvider = useWorkflowStore((state) => state.setActiveImageProvider);
  const updateImageProvider = useWorkflowStore((state) => state.updateImageProvider);
  const addLog = useWorkflowStore((state) => state.addLog);
  const pushToast = useToastStore((state) => state.pushToast);
  const [showKey, setShowKey] = useState(false);
  const [showImageKey, setShowImageKey] = useState(false);
  const [chatInput, setChatInput] = useState(DEFAULT_TEST_PROMPT);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatLoading, setChatLoading] = useState(false);
  const textRequestInFlightRef = useRef<string | null>(null);

  const activeProvider = providers.find((provider) => provider.id === activeProviderId) ?? providers[0];
  const activeImageProvider = imageProviders.find((provider) => provider.id === activeImageProviderId) ?? imageProviders[0];
  const activeImageProviderModelOptions = providerImageModels(activeImageProvider);
  const activeImageProviderSelectedModel = canonicalImageModel(activeImageProvider.model);
  const imageProviderStatus = activeImageProvider.status ?? 'idle';
  const activeImageProviderOfficialUrl = officialUrlForImageProvider(activeImageProvider);
  const warning = textModelWarning(activeProvider.model);
  const textProviderStatusMessage = warning || activeProvider.error;
  const textProviderStatusTone = warning || activeProvider.error ? 'error' : undefined;
  const chatHistory = useMemo<LLMMessage[]>(
    () => chatMessages
      .filter((message) => message.tone !== 'error')
      .map((message) => ({ role: message.role, content: message.content })),
    [chatMessages],
  );
  const canChat = Boolean(
    activeProvider.baseUrl.trim() &&
      activeProvider.apiKey.trim() &&
      activeProvider.model.trim() &&
      chatInput.trim() &&
      !chatLoading &&
      activeProvider.status !== 'loading' &&
      !warning,
  );
  const canTestImageProvider = Boolean(
    isImageProviderReady(activeImageProvider) &&
      imageProviderStatus !== 'loading',
  );
  const canTestAllImageProviders = imageProviders.some(isImageProviderReady) &&
    !imageProviders.some((provider) => provider.status === 'loading');
  function appendChat(message: Omit<ChatMessage, 'id'>) {
    setChatMessages((items) => [...items, { ...message, id: createWorkflowId('chat') }].slice(-10));
  }

  function writeApiLog(
    status: 'started' | 'success' | 'failed',
    message: string,
    startedAt: string,
    error?: string,
    endedAt?: string,
  ) {
    addLog({
      id: createWorkflowId('log'),
      nodeId: 'api',
      providerName: activeProvider.profileName,
      model: activeProvider.model,
      status,
      message,
      startedAt,
      endedAt,
      durationMs: endedAt ? Date.parse(endedAt) - Date.parse(startedAt) : undefined,
      error,
    });
  }

  async function callActiveTextProvider(input: Parameters<typeof callLLM>[0]) {
    const providerId = activeProvider.id;
    textRequestInFlightRef.current = providerId;
    try {
      return await callLLMWithConcurrencyRetry(input);
    } finally {
      if (textRequestInFlightRef.current === providerId) {
        textRequestInFlightRef.current = null;
      }
    }
  }

  async function testConnection() {
    if (textRequestInFlightRef.current === activeProvider.id || activeProvider.status === 'loading') {
      pushToast({
        tone: 'info',
        title: '测试仍在进行',
        detail: '请等待当前接口测试完成后再重试。',
      });
      return;
    }

    const startedAt = new Date().toISOString();
    if (warning) {
      setProviderStatus(activeProvider.id, 'error', warning);
      writeApiLog('failed', '文本 API 测试失败：模型类型不匹配', startedAt, warning, startedAt);
      pushToast({ tone: 'error', title: '模型类型不匹配', detail: warning });
      return;
    }

    setProviderStatus(activeProvider.id, 'loading');
    writeApiLog('started', '开始测试文本大模型 API', startedAt);
    const result = await callActiveTextProvider({
      provider: activeProvider.providerType,
      baseUrl: activeProvider.baseUrl,
      apiKey: activeProvider.apiKey,
      model: activeProvider.model,
      messages: [{ role: 'user', content: 'ping' }],
      temperature: 0,
      maxTokens: 16,
      timeoutMs: TEXT_CONNECTION_TEST_TIMEOUT_MS,
    });
    const endedAt = new Date().toISOString();
    const errorMessage = result.ok ? undefined : normalizeTextProviderError(result.error);
    if (!result.ok) {
      result.error = errorMessage;
    }

    setProviderStatus(activeProvider.id, result.ok ? 'success' : 'error', errorMessage);
    writeApiLog(result.ok ? 'success' : 'failed', result.ok ? '文本 API 连接成功' : '文本 API 连接失败', startedAt, result.error, endedAt);
    pushToast({
      tone: result.ok ? 'success' : 'error',
      title: result.ok ? '连接成功' : '连接失败',
      detail: result.ok ? `${activeProvider.profileName} 可以正常调用。` : result.error,
    });
  }

  async function sendChat() {
    const content = chatInput.trim();
    if (!content) {
      return;
    }

    if (textRequestInFlightRef.current === activeProvider.id || activeProvider.status === 'loading') {
      pushToast({
        tone: 'info',
        title: '请求仍在进行',
        detail: '请等待当前文本模型请求完成后再发送。',
      });
      return;
    }

    if (!activeProvider.baseUrl.trim() || !activeProvider.apiKey.trim() || !activeProvider.model.trim()) {
      const message = '请先填写 Base URL、API Key 和 Model。';
      appendChat({ role: 'assistant', content: message, tone: 'error' });
      pushToast({ tone: 'error', title: '无法发送测试消息', detail: message });
      return;
    }

    if (warning) {
      appendChat({ role: 'assistant', content: warning, tone: 'error' });
      setProviderStatus(activeProvider.id, 'error', warning);
      pushToast({ tone: 'error', title: '模型类型不匹配', detail: warning });
      return;
    }

    const startedAt = new Date().toISOString();
    appendChat({ role: 'user', content });
    setChatInput('');
    setChatLoading(true);
    setProviderStatus(activeProvider.id, 'loading');
    writeApiLog('started', '开始临时对话测试', startedAt);

    const result = await callActiveTextProvider({
      provider: activeProvider.providerType,
      baseUrl: activeProvider.baseUrl,
      apiKey: activeProvider.apiKey,
      model: activeProvider.model,
      messages: [...chatHistory, { role: 'user', content }],
      temperature: 0.3,
      maxTokens: 800,
      timeoutMs: TEXT_CHAT_TEST_TIMEOUT_MS,
    });
    const endedAt = new Date().toISOString();
    setChatLoading(false);
    const errorMessage = result.ok ? undefined : normalizeTextProviderError(result.error);
    if (!result.ok) {
      result.error = errorMessage;
    }
    setProviderStatus(activeProvider.id, result.ok ? 'success' : 'error', errorMessage);

    if (result.ok) {
      appendChat({ role: 'assistant', content: result.content || '模型已返回空内容。' });
      writeApiLog('success', '临时对话测试成功', startedAt, undefined, endedAt);
      return;
    }

    appendChat({ role: 'assistant', content: result.error || '调用失败。', tone: 'error' });
    writeApiLog('failed', '临时对话测试失败', startedAt, result.error, endedAt);
  }

  async function testImageConnection() {
    const startedAt = new Date().toISOString();
    if (!activeImageProvider.baseUrl.trim() || !activeImageProvider.apiKey.trim() || !activeImageProvider.model.trim()) {
      const error = '请先填写图片 API 的 Base URL、API Key 和 Model。';
      updateImageProvider(activeImageProvider.id, { status: 'error', error, lastCheckedAt: startedAt });
      pushToast({ tone: 'error', title: '图片 API 配置不完整', detail: error });
      return;
    }

    updateImageProvider(activeImageProvider.id, { status: 'loading', error: undefined });
    addLog({
      id: createWorkflowId('log'),
      nodeId: 'api',
      providerName: activeImageProvider.label,
      model: activeImageProvider.model,
      status: 'started',
      message: '开始测试图片 API 连接，会真实生成一张小图以校验订阅和额度',
      startedAt,
    });

    const result = await testImageProvider(activeImageProvider);
    const endedAt = new Date().toISOString();
    updateImageProvider(activeImageProvider.id, {
      status: result.ok ? 'success' : 'error',
      error: result.ok ? undefined : result.error,
      lastCheckedAt: endedAt,
      model: result.model ?? activeImageProvider.model,
    });
    addLog({
      id: createWorkflowId('log'),
      nodeId: 'api',
      providerName: activeImageProvider.label,
      model: result.model ?? activeImageProvider.model,
      status: result.ok ? 'success' : 'failed',
      message: result.ok ? '图片 API 连接测试成功' : '图片 API 连接测试失败',
      startedAt,
      endedAt,
      durationMs: Date.parse(endedAt) - Date.parse(startedAt),
      error: result.error,
    });
    pushToast({
      tone: result.ok ? 'success' : 'error',
      title: result.ok ? '图片 API 连接成功' : '图片 API 连接失败',
      detail: result.ok ? '已真实生成一张测试图并丢弃，接口、密钥和额度可用。' : result.error,
    });
  }

  async function testAllImageConnections() {
    const testableProviders = imageProviders.filter(isImageProviderReady);
    if (!testableProviders.length) {
      pushToast({ tone: 'error', title: '没有可测试的图片 API', detail: '请先填写 Base URL、API Key 和 Model。' });
      return;
    }

    testableProviders.forEach((provider) => updateImageProvider(provider.id, { status: 'loading', error: undefined, model: provider.model }));
    const results = await Promise.all(testableProviders.map(async (provider) => {
      const startedAt = new Date().toISOString();
      addLog({
        id: createWorkflowId('log'),
        nodeId: 'api',
        providerName: provider.label,
        model: provider.model,
        status: 'started',
        message: 'Starting image API batch test.',
        startedAt,
      });
      const result = await testImageProvider(provider);
      const endedAt = new Date().toISOString();
      updateImageProvider(provider.id, {
        status: result.ok ? 'success' : 'error',
        error: result.ok ? undefined : result.error,
        lastCheckedAt: endedAt,
        model: result.model ?? provider.model,
      });
      addLog({
        id: createWorkflowId('log'),
        nodeId: 'api',
        providerName: provider.label,
        model: result.model ?? provider.model,
        status: result.ok ? 'success' : 'failed',
        message: result.ok ? 'Image API batch test succeeded.' : 'Image API batch test failed.',
        startedAt,
        endedAt,
        durationMs: Date.parse(endedAt) - Date.parse(startedAt),
        error: result.error,
      });
      return { provider, result };
    }));

    const successCount = results.filter((item) => item.result.ok).length;
    const failures = results.filter((item) => !item.result.ok);
    pushToast({
      tone: failures.length ? 'error' : 'success',
      title: `图片 API 测试完成：${successCount}/${results.length}`,
      detail: failures.length
        ? failures.map((item) => `${item.provider.label}: ${item.result.error ?? 'Unknown error'}`).join('；')
        : '所有已配置图片模型都已完成真实生成测试。',
    });
  }
  return (
    <div
      ref={nodeGlowRef}
      className={`free-node canvas-node api-node ${selected ? 'is-selected selected' : ''}`}
      style={{ width: node.size.width, minHeight: node.size.height }}
      onPointerDown={(event) => onPointerDown(event, node.id)}
      onWheel={stopNodeWheel}
      onClick={(event) => onSelect(node.id, event.shiftKey || event.ctrlKey || event.metaKey)}
    >
      <button className="node-delete-button" type="button" title="删除节点" onClick={() => onDelete(node.id)}>
        <Trash2 size={15} />
      </button>
      <div className="node-card-header">
        <span className="node-card-icon"><Settings2 size={18} /></span>
        <div>
          <strong>API 设置</strong>
          <small>文本模型测试 / 图片生成配置</small>
        </div>
        <span className={`api-status-dot api-status-dot--${activeProvider.status}`} />
      </div>

      <div className="api-node-section api-node-section--text-api">
        <div className="api-node-title">
          <KeyRound size={15} />
          <span>文本大模型 API</span>
        </div>
        <div
          className="profile-strip"
          onPointerDown={stopNodeInput}
          onWheel={(event) => event.stopPropagation()}
        >
          {providers.map((provider) => (
            <span
              key={provider.id}
              className={provider.id === activeProvider.id ? 'api-profile-pill is-active' : 'api-profile-pill'}
            >
              <button
                type="button"
                className="tab-button"
                onPointerDown={stopNodeInput}
                onClick={() => setActiveProvider(provider.id)}
              >
                {provider.profileName}
              </button>
              <button
                type="button"
                className="api-profile-link"
                title={officialUrlForProvider(provider) ? `打开 ${provider.profileName} API Key 页面` : '当前 Provider 没有官网链接'}
                disabled={!officialUrlForProvider(provider)}
                onPointerDown={stopNodeInput}
                onClick={(event) => {
                  event.stopPropagation();
                  openExternal(officialUrlForProvider(provider));
                }}
              >
                <ExternalLink size={12} />
              </button>
            </span>
          ))}
        </div>
        <div className="api-mini-actions">
          <button
            type="button"
            className="ghost-button compact-button"
            onPointerDown={stopNodeInput}
            onClick={() => addProfile(isSelectableProviderType(activeProvider.providerType) ? activeProvider.providerType : 'openai-compatible')}
          >
            <Plus size={14} /> 新增
          </button>
          <button
            type="button"
            className="danger-button compact-button"
            onPointerDown={stopNodeInput}
            onClick={() => {
              if (!deleteProfile(activeProvider.id)) {
                pushToast({ tone: 'error', title: '至少保留一个 API Profile' });
              }
            }}
          >
            <Trash2 size={14} /> 删除
          </button>
        </div>
        <div className="api-form-grid">
          <label>
            <span>Profile 名称</span>
            <input value={activeProvider.profileName} onPointerDown={stopNodeInput} onChange={(event) => updateProvider(activeProvider.id, { profileName: event.target.value })} />
          </label>
          <label>
            <span>Provider</span>
            <select
              value={activeProvider.providerType}
              onPointerDown={stopNodeInput}
              onChange={(event) => {
                const providerType = event.target.value as ProviderType;
                updateProvider(activeProvider.id, {
                  providerType,
                  profileName: providerType === 'anthropic' ? 'Claude Opus' : PROVIDER_META[providerType].label,
                });
              }}
            >
              {providerTypes.map((type) => (
                <option key={type} value={type}>{providerTypeSelectLabel(type)}</option>
              ))}
            </select>
          </label>
          <label className="span-2">
            <span>Base URL</span>
            <BaseUrlInputWithSite
              value={activeProvider.baseUrl}
              placeholder="https://api.example.com/v1"
              fallbackSiteName={providerTypeSiteNames[activeProvider.providerType] || activeProvider.profileName}
              onPointerDown={stopNodeInput}
              onChange={(event) => updateProvider(activeProvider.id, { baseUrl: event.target.value })}
            />
          </label>
          <label>
            <span>API Key</span>
            <div className="inline-input-button">
              <input type={showKey ? 'text' : 'password'} value={activeProvider.apiKey} placeholder="sk-..." onPointerDown={stopNodeInput} onChange={(event) => updateProvider(activeProvider.id, { apiKey: event.target.value })} />
              <button type="button" className="icon-button" onPointerDown={stopNodeInput} onClick={() => setShowKey((value) => !value)}>
                {showKey ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
          </label>
          <label>
            <span>Model</span>
            <input value={activeProvider.model} list="api-node-models" onPointerDown={stopNodeInput} onChange={(event) => updateProvider(activeProvider.id, { model: event.target.value })} />
            <datalist id="api-node-models">
              {activeProvider.modelList.map((model) => (
                <option key={model} value={model} />
              ))}
            </datalist>
          </label>
        </div>
        {textProviderStatusMessage && textProviderStatusTone ? (
          <p className={`api-status-message api-status-message--${textProviderStatusTone}`}>
            {textProviderStatusMessage}
          </p>
        ) : null}
        <div className="api-test-action-row">
          <button className="primary-button node-wide-button" type="button" disabled={activeProvider.status === 'loading' || Boolean(warning)} onPointerDown={stopNodeInput} onClick={() => void testConnection()}>
            <Wifi size={16} />
            {activeProvider.status === 'loading' ? '测试中...' : '测试接口'}
          </button>
          {activeProvider.status === 'loading' ? (
            <span className="api-test-loading-chip" role="status" aria-live="polite">
              <Loader2 className="is-spinning" size={14} />
              <span>正在测试</span>
            </span>
          ) : null}
        </div>
      </div>

      <div className="api-node-section">
        <div className="api-node-title">
          <MessageSquare size={15} />
          <span>临时对话测试</span>
        </div>
        <div className="node-chat-list">
          {chatMessages.length === 0 ? <p>发送一句话，验证当前文本模型能否真实回复。</p> : null}
          {chatMessages.map((message) => (
            <article className={`node-chat-message node-chat-message--${message.role} ${message.tone === 'error' ? 'is-error' : ''}`} key={message.id}>
              <strong>{message.role === 'user' ? '你' : '模型'}</strong>
              <span>{message.content}</span>
            </article>
          ))}
          {chatLoading ? (
            <article className="node-chat-message node-chat-message--assistant">
              <strong>模型</strong>
              <span>正在请求...</span>
            </article>
          ) : null}
        </div>
        <textarea className="node-chat-input" value={chatInput} placeholder={DEFAULT_TEST_PROMPT} onPointerDown={stopNodeInput} onChange={(event) => setChatInput(event.target.value)} />
        <div className="api-mini-actions">
          <button className="primary-button compact-button" type="button" disabled={!canChat} onPointerDown={stopNodeInput} onClick={() => void sendChat()}>
            <Send size={15} /> 发送
          </button>
          <button className="ghost-button compact-button" type="button" disabled={chatLoading} onPointerDown={stopNodeInput} onClick={() => setChatMessages([])}>
            清空
          </button>
        </div>
      </div>

      <div className="api-node-section">
        <div className="api-node-title">
          <ImageIcon size={15} />
          <span>图片生成 API</span>
        </div>
        <div className="api-form-grid">
          <label className="span-2">
            <span>服务商</span>
            <div className="inline-input-button">
              <select
                value={activeImageProvider.id}
                onPointerDown={stopNodeInput}
                onChange={(event) => setActiveImageProvider(event.target.value)}
              >
                {imageProviders.map((provider) => (
                  <option key={provider.id} value={provider.id}>{provider.label}</option>
                ))}
              </select>
              <button
                type="button"
                className="icon-button"
                title={activeImageProviderOfficialUrl ? `打开 ${activeImageProvider.label} API 配置页面` : '当前图片供应商没有官网链接'}
                disabled={!activeImageProviderOfficialUrl}
                onPointerDown={stopNodeInput}
                onClick={(event) => {
                  event.stopPropagation();
                  openExternal(activeImageProviderOfficialUrl);
                }}
              >
                <ExternalLink size={15} />
              </button>
            </div>
          </label>
          <label>
            <span>名称</span>
            <input value={activeImageProvider.label} onPointerDown={stopNodeInput} onChange={(event) => updateImageProvider(activeImageProvider.id, { label: event.target.value })} />
          </label>
          <label>
            <span>模型</span>
            <select
              value={activeImageProviderSelectedModel}
              onPointerDown={stopNodeInput}
              onChange={(event) => updateImageProvider(activeImageProvider.id, { model: event.target.value })}
            >
              {activeImageProviderModelOptions.map((model) => (
                <option key={model} value={model}>{fullImageModelLabel(model)}</option>
              ))}
            </select>
          </label>
          <label className="span-2">
            <span>Base URL</span>
            <BaseUrlInputWithSite
              value={activeImageProvider.baseUrl}
              fallbackSiteName={activeImageProvider.type === 'gemini' ? 'Google Gemini' : activeImageProvider.label}
              onPointerDown={stopNodeInput}
              onChange={(event) => updateImageProvider(activeImageProvider.id, { baseUrl: event.target.value })}
            />
          </label>
          <label className="span-2">
            <span>API Key</span>
            <div className="inline-input-button">
              <input type={showImageKey ? 'text' : 'password'} value={activeImageProvider.apiKey} placeholder="图片生成 API Key" onPointerDown={stopNodeInput} onChange={(event) => updateImageProvider(activeImageProvider.id, { apiKey: event.target.value })} />
              <button type="button" className="icon-button" title={showImageKey ? '隐藏图片 API Key' : '显示图片 API Key'} onPointerDown={stopNodeInput} onClick={() => setShowImageKey((value) => !value)}>
                {showImageKey ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
          </label>
        </div>
        <span className={`api-status-dot api-status-dot--${imageProviderStatus}`} title={imageProviderStatus} />
        {imageProviderStatus === 'success' ? (
          <p className="free-node-success">图片 API 连接成功，已真实生成一张测试图并丢弃。</p>
        ) : null}
        {activeImageProvider.error ? <p className="free-node-error">{activeImageProvider.error}</p> : null}
        {activeImageProvider.lastCheckedAt ? (
          <p className="free-node-note">上次测试：{new Date(activeImageProvider.lastCheckedAt).toLocaleString()}</p>
        ) : null}
        <div className="api-mini-actions api-mini-actions--image-tests">
          <button
            className="primary-button compact-button"
            type="button"
            disabled={!canTestImageProvider}
            title={canTestImageProvider ? '真实生成一张小图测试当前图片 API，会消耗一次图片生成额度。' : '请先填写当前图片 API 的 Base URL、API Key 和 Model'}
            onPointerDown={stopNodeInput}
            onClick={() => void testImageConnection()}
          >
            {imageProviderStatus === 'loading' ? <Loader2 className="is-spinning" size={16} /> : <Wifi size={16} />}
            {imageProviderStatus === 'loading' ? '测试中...' : '测试当前'}
          </button>
          <button
            className="ghost-button compact-button"
            type="button"
            disabled={!canTestAllImageProviders}
            title="真实生成测试所有已配置的图片 API，会按已填写的模型逐个消耗额度。"
            onPointerDown={stopNodeInput}
            onClick={() => void testAllImageConnections()}
          >
            <CheckCircle2 size={16} />
            测试全部
          </button>
        </div>
        <p className="free-node-note">官方 Gemini 请填 v1beta API 端点；GPT/OpenAI 供应商请填兼容的 /v1 API 端点。</p>
      </div>
    </div>
  );
}

interface CanvasNodeProps {
  node: CanvasNodeData;
  textProviders: ReturnType<typeof useApiStore.getState>['providers'];
  imageProviders: ImageProviderConfig[];
  activeImageProviderId?: string;
  knowledgeRecordCount: number;
  knowledgeVectorStatus?: KnowledgeVectorIndexStatus;
  selected: boolean;
  isDragging?: boolean;
  onPointerDown: (event: PointerEvent<HTMLDivElement>, nodeId: string) => void;
  onSelect: (id: string, additive: boolean) => void;
  onDelete: (id: string) => void;
  onPatch: (id: string, patch: Partial<CanvasNodeData>, options?: { persist?: boolean; undo?: boolean }) => void;
  onGenerate: (node: CanvasNodeData) => void;
  onRerunMetaInstructionBranches?: (node: CanvasNodeData, branchIds?: string[]) => void;
  onOpenImagePreview: (assetId: string, title: string) => void;
  onDownloadImage: (assetId: string, title: string) => void;
  onConnectStart: (event: PointerEvent<HTMLButtonElement>, node: CanvasNodeData, handle: CanvasEdgeHandle) => void;
  onResizeStart: (event: PointerEvent<HTMLButtonElement>, node: CanvasNodeData, handle: ResizeHandle) => void;
  onClearReferenceInputs?: (nodeId: string) => number;
  onReorderReferenceInputSlots?: (nodeId: string, edgeIds: string[]) => void;
  isConnectTarget?: boolean;
  inputSummary?: { images: number; texts: number };
  inputTextSources?: GeneratorTextInputSource[];
  referenceAssetIds?: string[];
  inputPreviewAssetIds?: string[];
  inputPreviewSourceState?: CanvasImagePreviewSourceState;
  referenceInputSlots?: ReferenceInputSlot[];
}

interface AgentReadinessItem {
  label: string;
  detail: string;
  status: 'ready' | 'warning' | 'blocked';
}

function statusLabel(status: AgentReadinessItem['status']) {
  if (status === 'ready') {
    return '可用';
  }
  if (status === 'warning') {
    return '提示';
  }
  return '需处理';
}

function sameKnowledgeVectorStatus(left?: KnowledgeVectorIndexStatus, right?: KnowledgeVectorIndexStatus) {
  return left?.enabled === right?.enabled &&
    left?.indexedRecords === right?.indexedRecords &&
    left?.indexedChunks === right?.indexedChunks &&
    left?.model === right?.model &&
    left?.error === right?.error;
}

function CanvasNodeCard({
  node,
  textProviders,
  imageProviders,
  activeImageProviderId,
  knowledgeRecordCount,
  knowledgeVectorStatus,
  selected,
  isDragging = false,
  onPointerDown,
  onSelect,
  onDelete,
  onPatch,
  onGenerate,
  onRerunMetaInstructionBranches,
  onOpenImagePreview,
  onDownloadImage,
  onConnectStart,
  onResizeStart,
  onClearReferenceInputs,
  onReorderReferenceInputSlots,
  isConnectTarget,
  inputSummary,
  inputTextSources,
  referenceAssetIds,
  inputPreviewAssetIds,
  inputPreviewSourceState,
  referenceInputSlots,
}: CanvasNodeProps) {
  const nodeGlowRef = useRef<HTMLDivElement | null>(null);
  const textAreaRef = useRef<HTMLTextAreaElement | null>(null);
  useCanvasRenderDiagnostics('CanvasNodeCard', {
    nodeId: node.id,
    nodeType: node.type,
    selected,
    isDragging,
  });
  usePointerGlow(nodeGlowRef);
  const pushToast = useToastStore((state) => state.pushToast);
  const globalAgentEngine = useAgentEngineStore((state) => state.engine);
  const globalCodexAuthMode = useAgentEngineStore((state) => state.codexAuthMode);
  const globalAgentReasoningEffort = useAgentEngineStore((state) => state.reasoningEffort);
  const globalCodexModel = useAgentEngineStore((state) => state.model);
  const globalCodexBaseUrl = useAgentEngineStore((state) => state.independentBaseUrl);
  const globalCodexApiKey = useAgentEngineStore((state) => state.independentApiKey);
  const globalCodexQuotaLabel = useAgentEngineStore((state) => state.independentQuotaLabel);
  const textOutputRef = useRef<HTMLTextAreaElement | null>(null);
  const [textModelMenuOpen, setTextModelMenuOpen] = useState(false);
  const [imageModelMenuOpen, setImageModelMenuOpen] = useState(false);
  const [inlineTextLoading, setInlineTextLoading] = useState(false);
  const [selectedAgentTemplateId, setSelectedAgentTemplateId] = useState(DEFAULT_WORKFLOW_TEMPLATES[0]?.id ?? '');

  if (node.type === 'api') {
    return (
      <ApiNode
        selected={selected}
        node={node}
        onPointerDown={onPointerDown}
        onSelect={onSelect}
        onDelete={onDelete}
      />
    );
  }

  const meta = typeMeta[node.type];
  const config = node.generationConfig;
  const isGenerator = isModelCallNode(node);
  const isResult = isResultNode(node);
  const isImagePreview = node.type === 'image';
  const imagePreviewCollapsed = isImagePreviewCollapsed(node);
  const imagePreviewHidden = isImagePreviewHidden(node);
  const isAgent = node.type === 'agent';
  const isMetaInstruction = isMetaInstructionNodeType(node.type);
  const metaInstructionLabel = metaInstructionNodeShortLabel(node.type);
  const isInlineTextNode = node.type === 'text' || node.type === 'prompt';
  const agentEngine = node.agentConfig?.engine ?? globalAgentEngine;
  const agentReasoningEffort = node.agentConfig?.reasoningEffort ?? globalAgentReasoningEffort;
  const isCodexAgent = isAgent && agentEngine === 'codex-sidecar';
  const agentCodexAuthMode = node.agentConfig?.codexAuthMode ?? globalCodexAuthMode;
  const agentCodexBaseUrl = (node.agentConfig?.codexBaseUrl || globalCodexBaseUrl || DEFAULT_CODEX_API_BASE_URL).trim();
  const agentCodexApiKey = (node.agentConfig?.codexApiKey || globalCodexApiKey || '').trim();
  const agentCodexQuotaLabel = (node.agentConfig?.codexQuotaLabel || globalCodexQuotaLabel || '').trim();
  const isIndependentCodexAgent = isCodexAgent && agentCodexAuthMode === 'independent';
  const codexAuthReady = !isIndependentCodexAgent || Boolean(agentCodexBaseUrl && agentCodexApiKey);
  const showReferenceInputRail = isGenerator && config?.mode === 'image';
  const textConfig = config?.mode === 'text' || config?.mode === 'agent' ? config : createTextGenerationConfig();
  const agentModel = node.agentConfig?.model || (agentEngine === 'codex-sidecar' ? globalCodexModel : textConfig.model);
  const activeImageProvider = imageProviders.find((provider) => provider.id === activeImageProviderId);
  const configuredImageProvider = imageProviders.find((provider) => provider.id === config?.providerId);
  const modelMatchedImageProvider = imageProviders.find((provider) => imageProviderSupportsModel(provider, config?.model));
  const selectedProvider = configuredImageProvider &&
    (imageProviderSupportsModel(configuredImageProvider, config?.model) || !modelMatchedImageProvider)
    ? configuredImageProvider
    : modelMatchedImageProvider ?? activeImageProvider ?? configuredImageProvider ?? imageProviders[0];
  const configuredTextProvider = textProviders.find((provider) => provider.id === textConfig.providerId);
  const selectedTextOption = textModelOptionForSelection(textConfig.model, configuredTextProvider?.providerType);
  const optionMatchedTextProvider = selectedTextOption ? textProviderForOption(textProviders, selectedTextOption) : undefined;
  const selectedTextProvider =
    configuredTextProvider && (!selectedTextOption || configuredTextProvider.providerType === selectedTextOption.providerType)
      ? configuredTextProvider
      : optionMatchedTextProvider ?? configuredTextProvider ?? textProviders.find((provider) => provider.model === textConfig.model) ?? textProviders[0];
  const selectedModel = config?.model || selectedProvider?.model || '';
  const imageModelOptions = imageModelOptionsForProviders(imageProviders);
  const selectedTextModel = modelForTextProvider(selectedTextProvider, textConfig.model, defaultTextModel);
  const selectedAspectRatio = config?.aspectRatio ?? '16:9';
  const selectedImageSize: ImageGenerationSize = config?.imageSize ?? '2K';
  const selectedTargetImageDimensionsLabel = imageGenerationDimensionsLabel(selectedAspectRatio, selectedImageSize);
  const selectedAspectRatioIcon = aspectRatioIconMeta(selectedAspectRatio);
  const metaImageSettings = node.metaInstructionState?.settings;
  const configuredMetaImageProvider = imageProviders.find((provider) => provider.id === metaImageSettings?.imageProviderId);
  const modelMatchedMetaImageProvider = imageProviders.find((provider) => imageProviderSupportsModel(provider, metaImageSettings?.model));
  const selectedMetaImageProvider = configuredMetaImageProvider &&
    (imageProviderSupportsModel(configuredMetaImageProvider, metaImageSettings?.model) || !modelMatchedMetaImageProvider)
    ? configuredMetaImageProvider
    : modelMatchedMetaImageProvider ?? configuredMetaImageProvider ?? activeImageProvider ?? imageProviders[0];
  const selectedMetaImageModel = metaImageSettings?.model || selectedMetaImageProvider?.model || '';
  const selectedMetaAspectRatio = metaImageSettings?.aspectRatio ?? textConfig.aspectRatio ?? (node.type === ECOMMERCE_POSTER_NODE_TYPE ? '9:16' : '16:9');
  const selectedMetaImageSize: ImageGenerationSize = metaImageSettings?.imageSize ?? textConfig.imageSize ?? '2K';
  const selectedMetaTargetDimensionsLabel = imageGenerationDimensionsLabel(selectedMetaAspectRatio, selectedMetaImageSize);
  const selectedMetaCompactDimensionsLabel = selectedMetaTargetDimensionsLabel.replace(/\s+x\s+/i, 'x');
  const selectedMetaAspectRatioIcon = aspectRatioIconMeta(selectedMetaAspectRatio);
  const selectedMetaBranchCount = textConfig.count || node.metaInstructionState?.branchCount || 5;
  const metaImageSourceOptions = imageProviders.map((provider) => ({
    key: provider.id,
    label: provider.label,
    provider,
  }));
  const scopedMetaImageModelOptions = imageModelOptions.filter((option) => option.providerId === selectedMetaImageProvider?.id);
  const metaImageModelPickerOptions = scopedMetaImageModelOptions.length ? scopedMetaImageModelOptions : imageModelOptions;
  const mediaShellStyle = isGenerator && config?.mode === 'image'
    ? ({ width: `min(100%, ${sizeForDisplayAspectRatio(selectedAspectRatio).width}px)`, marginInline: 'auto' } as CSSProperties)
    : undefined;
  const imageGeneratorFrame = isGenerator && config?.mode === 'image'
    ? nodeConnectionFrame(node)
    : undefined;
  const imageGeneratorFrameOffset = imageGeneratorFrame
    ? Math.max(0, imageGeneratorFrame.x - node.position.x)
    : 0;
  const compactImageGeneratorFrame = imageGeneratorFrame && !selected ? imageGeneratorFrame : undefined;
  const nodeStyle = isImagePreview
    ? ({ width: node.size.width, height: node.size.height } as CSSProperties)
    : compactImageGeneratorFrame
      ? ({
          width: compactImageGeneratorFrame.width,
          height: compactImageGeneratorFrame.height,
          minHeight: compactImageGeneratorFrame.height,
          marginLeft: Math.max(0, compactImageGeneratorFrame.x - node.position.x),
          '--node-title-left': '0px',
          '--node-title-max-width': `${compactImageGeneratorFrame.width}px`,
        } as CSSProperties)
      : ({
          width: node.size.width,
          minHeight: node.size.height,
          ...(imageGeneratorFrame
            ? {
                '--node-title-left': `${imageGeneratorFrameOffset}px`,
                '--node-title-max-width': `${imageGeneratorFrame.width}px`,
              }
            : {}),
        } as CSSProperties);
  const creditEstimate = config ? estimateImageCredits(config) : 0;
  const showImageSizeSelect = config?.mode === 'image';
  const nodePromptText = node.prompt?.trim() ?? '';
  const hasPromptSource = Boolean(nodePromptText || inputSummary?.texts || inputSummary?.images);
  const hasEffectiveMetaInstructionSource = Boolean(
    isMetaInstruction &&
      (
        (
          nodePromptText &&
          (node.type !== ECOMMERCE_POSTER_NODE_TYPE || nodePromptText !== ECOMMERCE_POSTER_PROMPT.trim())
        ) ||
        inputSummary?.texts ||
        inputSummary?.images
      ),
  );
  const hasReferenceInput = Boolean((inputSummary?.images ?? 0) > 0 || referenceAssetIds?.length);
  const isAgentPending = config?.mode === 'agent' && !isAgent;
  const selectedTextProviderReady = Boolean(
    selectedTextOption &&
      isTextProviderConnected(selectedTextProvider) &&
      textProviderSupportsModel(selectedTextProvider, selectedTextOption.model),
  );
  const selectedTextProviderIssue = selectedTextOption
    ? textProviderUnavailableMessage(selectedTextOption, selectedTextProvider)
    : '当前文本模型不在可用列表内，请在 API 设置中选择 Gemini、GPT 或 DeepSeek 并测试连接。';
  const generateTitle = config?.mode === 'text' || config?.mode === 'agent'
    ? !selectedTextProviderReady
      ? selectedTextProviderIssue
      : !hasPromptSource
        ? '请先填写生成描述，或连接文本节点提供提示词'
        : config.mode === 'agent' ? AGENT_NEXT_PHASE_MESSAGE : '生成文本'
    : generationDisabledReason(node, selectedProvider, config, inputSummary);
  const canGenerate = Boolean(
    isGenerator &&
      config &&
      config.mode !== 'agent' &&
      (
        config.mode === 'image'
          ? selectedProvider?.baseUrl.trim() &&
            selectedProvider?.apiKey.trim() &&
            (config.model.trim() || selectedProvider.model.trim())
          : config.mode === 'text'
            ? selectedTextProviderReady
            : false
      ) &&
      hasPromptSource &&
      !isNodeRunning(node.status),
  );
  const canInlineGenerate = Boolean(
    isInlineTextNode &&
      selectedTextProviderReady &&
      node.prompt?.trim() &&
      !inlineTextLoading &&
      !isNodeRunning(node.status),
  );
  const canRunMetaInstruction = Boolean(
    isMetaInstruction &&
      selectedTextProviderReady &&
      hasEffectiveMetaInstructionSource &&
      !isNodeRunning(node.status),
  );
  const codexAgentIssue = isIndependentCodexAgent && !codexAuthReady
    ? '请先在 Codex 独立模式里填写 API Base URL 和 API Key。'
    : '请先填写 Agent 任务。';
  const canRunAgent = Boolean(
    isAgent &&
      node.prompt?.trim() &&
      !isNodeRunning(node.status),
  ) && (isCodexAgent ? codexAuthReady : selectedTextProviderReady);
  const agentRunTitle = canRunAgent
    ? '运行 Agent'
    : isCodexAgent
      ? codexAgentIssue
      : selectedTextProviderIssue;
  const metaInstructionBranches = node.metaInstructionState?.branches ?? [];
  const failedMetaInstructionBranches = metaInstructionBranches.filter((branch) => branch.status === 'error');
  const runningMetaInstructionBranchCount = metaInstructionBranches.filter((branch) => branch.status === 'running').length;
  const queuedMetaInstructionBranchCount = metaInstructionBranches.filter((branch) => branch.status === 'queued').length;
  const metaInstructionModelInfo = node.metaInstructionState?.settings?.imageProviderLabel
    ? `规划模型：${selectedTextProvider?.profileName ?? '文本模型'} / ${selectedTextModel || selectedTextProvider?.model || '未选择模型'} · 生图模型：${node.metaInstructionState.settings.imageProviderLabel} / ${fullImageModelLabel(node.metaInstructionState.settings.model ?? '未选择模型')} · ${node.metaInstructionState.settings.aspectRatio} / ${node.metaInstructionState.settings.imageSize}`
    : '';
  const isMetaInstructionBusy = Boolean(
    isMetaInstruction &&
      isNodeRunning(node.status),
  );
  const canRerunMetaInstructionBranches = Boolean(
    isMetaInstruction &&
      onRerunMetaInstructionBranches &&
      metaInstructionBranches.length &&
      !isMetaInstructionBusy,
  );
  const canCopyMetaInstructionBranches = Boolean(
    isMetaInstruction &&
      metaInstructionBranches.some(hasMetaInstructionBranchCopy),
  );
  const agentEmbeddingIssue = selectedTextProvider ? getEmbeddingProviderIssue(selectedTextProvider) : '请先配置文本 Provider。';
  const agentReadinessItems: AgentReadinessItem[] = [
    {
      label: isCodexAgent ? 'Codex Sidecar' : '文本模型',
      status: isCodexAgent
        ? codexAuthReady ? 'ready' : 'blocked'
        : selectedTextProviderReady
          ? 'ready'
          : 'blocked',
      detail: isCodexAgent
        ? `${codexModelLabel(agentModel)} / ${agentReasoningEffort} / ${agentCodexAuthMode === 'independent' ? agentCodexQuotaLabel || '独立 API' : '本机 Codex'}`
        : selectedTextProviderReady
          ? `${selectedTextProvider?.profileName ?? selectedTextOption?.label ?? '文本模型'} / ${selectedTextModel || selectedTextProvider?.model || '未选择模型'}`
          : selectedTextProviderIssue,
    },
    {
      label: 'Agent 任务',
      status: node.prompt?.trim() ? 'ready' : 'blocked',
      detail: node.prompt?.trim() ? '已填写任务，可运行。' : '请填写任务，或使用下方测试任务。',
    },
    {
      label: '知识库',
      status: knowledgeRecordCount > 0 ? 'ready' : 'warning',
      detail: knowledgeRecordCount > 0
        ? `${knowledgeRecordCount} 条项目知识可参与检索。`
        : '还没有上传资料，Agent 会主要依赖当前画布上下文。',
    },
    {
      label: '检索模式',
      status: knowledgeVectorStatus?.enabled ? 'ready' : 'warning',
      detail: knowledgeVectorStatus?.enabled
        ? `向量索引 ${knowledgeVectorStatus.indexedChunks} 个分块${knowledgeVectorStatus.model ? ` / ${knowledgeVectorModelLabel(knowledgeVectorStatus.model)}` : ''}`
        : agentEmbeddingIssue
          ? `向量不可用，将回退关键词检索：${agentEmbeddingIssue}`
          : knowledgeVectorStatus?.error
            ? `向量索引不可用，将回退关键词检索：${knowledgeVectorStatus.error}`
            : '尚未建立向量索引，将回退关键词检索。',
    },
  ];
  const className = [
    'free-node',
    'canvas-node',
    `free-node--${node.type}`,
    isMetaInstruction ? 'ecommerce-poster-node' : '',
    selected ? 'is-selected' : '',
    selected ? 'selected' : '',
    isDragging ? 'is-dragging-node' : '',
    isConnectTarget ? 'is-connect-target' : '',
    isGenerator ? 'generator-node' : '',
    isGenerator && config ? `generator-node--${config.mode}` : '',
    isCodexAgent ? 'is-codex-agent' : '',
    imagePreviewHidden ? 'is-image-preview-hidden' : '',
    imagePreviewCollapsed ? 'is-image-preview-collapsed' : '',
    isNodeRunning(node.status) ? 'is-running is-generating' : '',
    node.status === 'success' ? 'is-success' : '',
    isNodeError(node.status) ? 'is-error' : '',
  ].filter(Boolean).join(' ');

  function patchConfig(patch: Partial<NonNullable<CanvasNodeData['generationConfig']>>) {
    if (!config) {
      return;
    }
    const nextConfig = { ...config, ...patch };
    if (nextConfig.mode === 'image') {
      nextConfig.count = normalizeImageGenerationCount(nextConfig.count);
    }
    onPatch(node.id, { generationConfig: nextConfig });
  }

  function patchImageAspectRatio(aspectRatio: CanvasGenerationConfig['aspectRatio']) {
    if (!config) {
      return;
    }

    const nextPatch: Partial<CanvasNodeData> = {
      generationConfig: { ...config, aspectRatio },
    };
    if (isGenerator && config.mode === 'image') {
      const nextSize = sizeForDisplayAspectRatio(aspectRatio);
      if (!sameCanvasSize(nextSize, node.size)) {
        nextPatch.size = nextSize;
      }
    }
    onPatch(node.id, nextPatch);
  }

  function patchMetaInstructionImageSettings(patch: {
    providerId?: string;
    providerLabel?: string;
    model?: string;
    aspectRatio?: CanvasGenerationConfig['aspectRatio'];
    imageSize?: ImageGenerationSize;
    count?: number;
  }) {
    const nextAspectRatio = patch.aspectRatio ?? selectedMetaAspectRatio;
    const nextImageSize = patch.imageSize ?? selectedMetaImageSize;
    const nextCount = patch.count ? Math.min(12, Math.max(1, Math.round(patch.count))) : selectedMetaBranchCount;
    const nextProvider = patch.providerId
      ? imageProviders.find((provider) => provider.id === patch.providerId)
      : selectedMetaImageProvider;
    const nextModel = patch.model ?? nextProvider?.model ?? selectedMetaImageModel ?? '';
    const nextSettings = {
      imageProviderId: nextProvider?.id,
      imageProviderLabel: patch.providerLabel ?? nextProvider?.label,
      model: nextModel,
      aspectRatio: nextAspectRatio,
      imageSize: nextImageSize,
    };
    const baseConfig = config ?? createTextGenerationConfig(selectedTextProvider?.id ?? textConfig.providerId, selectedTextModel || textConfig.model);
    const nextState: CanvasMetaInstructionState = {
      ...(node.metaInstructionState ?? {
        status: 'idle',
        branches: [],
        startedAt: undefined,
        endedAt: undefined,
      }),
      branchCount: nextCount,
      concurrency: META_INSTRUCTION_IMAGE_CONCURRENCY,
      settings: nextSettings,
      branches: node.metaInstructionState?.branches ?? [],
    };

    onPatch(node.id, {
      generationConfig: {
        ...baseConfig,
        count: nextCount,
        aspectRatio: nextAspectRatio,
        imageSize: nextImageSize,
      },
      metaInstructionState: nextState,
    });
  }

  function selectMetaInstructionImageModel(option: ImageModelOption) {
    patchMetaInstructionImageSettings({
      providerId: option.providerId,
      providerLabel: option.providerLabel,
      model: option.model,
    });
    setImageModelMenuOpen(false);
  }

  function selectMetaInstructionImageProvider(provider: ImageProviderConfig) {
    const providerModels = providerImageModels(provider);
    const preferredModel = providerModels.find((model) => canonicalImageModel(model) === canonicalImageModel(provider.model)) ??
      providerModels[0] ??
      provider.model;
    patchMetaInstructionImageSettings({
      providerId: provider.id,
      providerLabel: provider.label,
      model: preferredModel,
    });
    setImageModelMenuOpen(false);
  }

  function selectTextModel(option: TextModelOption) {
    const provider = textProviderForOption(textProviders, option);
    if (!provider || !isTextProviderConnected(provider)) {
      pushToast({
        tone: 'error',
        title: 'API 未连接',
        detail: textProviderUnavailableMessage(option, provider),
      });
      setTextModelMenuOpen(false);
      return;
    }

    const model = modelForTextProvider(provider, option.model, option.model);
    if (config) {
      patchConfig({ mode: config.mode === 'agent' ? 'agent' : 'text', providerId: provider.id, model });
    } else {
      onPatch(node.id, { generationConfig: createTextGenerationConfig(provider.id, model) });
    }
    setTextModelMenuOpen(false);
  }

  function selectImageModel(option: ImageModelOption) {
    patchConfig({ providerId: option.providerId, model: option.model });
    setImageModelMenuOpen(false);
  }

  function patchAgentConfig(patch: NonNullable<CanvasNodeData['agentConfig']>) {
    onPatch(node.id, {
      agentConfig: {
        ...node.agentConfig,
        ...patch,
      },
      generationConfig: {
        ...textConfig,
        mode: 'agent',
      },
    });
  }

  function patchAgentCodexAuthMode(codexAuthMode?: CanvasCodexAuthMode) {
    patchAgentConfig({
      codexAuthMode,
      codexBaseUrl: undefined,
      codexApiKey: undefined,
      codexQuotaLabel: undefined,
    });
  }

  function applyAgentTemplate(templateId: string) {
    const template = DEFAULT_WORKFLOW_TEMPLATES.find((item) => item.id === templateId);
    if (!template) {
      return;
    }
    setSelectedAgentTemplateId(template.id);
    onPatch(node.id, {
      title: template.title,
      prompt: template.taskPrompt,
      generationConfig: {
        ...textConfig,
        mode: 'agent',
      },
    });
  }

  async function runInlineTextNode() {
    const prompt = node.prompt?.trim() ?? '';
    const model = selectedTextModel || selectedTextProvider?.model || '';

    if (!prompt) {
      pushToast({ tone: 'error', title: '请输入文本内容后再调用模型' });
      return;
    }
    if (!selectedTextProvider?.baseUrl.trim() || !selectedTextProvider.apiKey.trim() || !model.trim()) {
      const error = '请先在 API 设置中填写文本模型的 Base URL、API Key 和 Model。';
      onPatch(node.id, { status: 'error', error }, { undo: false });
      pushToast({ tone: 'error', title: '文本模型配置不完整', detail: error });
      return;
    }

    setInlineTextLoading(true);
    onPatch(node.id, {
      status: 'running',
      error: undefined,
      generationConfig: {
        ...textConfig,
        providerId: selectedTextProvider.id,
        model,
        mode: 'text',
      },
    }, { undo: false });

    const result = await callLLM({
      provider: selectedTextProvider.providerType,
      baseUrl: selectedTextProvider.baseUrl,
      apiKey: selectedTextProvider.apiKey,
      model,
      messages: [
        { role: 'system', content: 'You are a concise, reliable text generation assistant.' },
        { role: 'user', content: prompt },
      ],
      temperature: 0.35,
      maxTokens: 2048,
      timeoutMs: TEXT_GENERATION_TIMEOUT_MS,
    });

    setInlineTextLoading(false);
    if (!result.ok || !result.content?.trim()) {
      const error = result.error ?? '文本生成失败';
      onPatch(node.id, { status: 'error', error }, { undo: false });
      pushToast({ tone: 'error', title: '文本生成失败', detail: error });
      return;
    }

    const content = result.content.trim();
    onPatch(node.id, {
      textOutput: content,
      status: 'success',
      error: undefined,
    });
    pushToast({ tone: 'success', title: '文本已生成' });
  }

  async function copyNodeText() {
    const text = node.textOutput || node.prompt || '';
    if (!text.trim()) {
      pushToast({ tone: 'error', title: '没有可复制的文本' });
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      pushToast({ tone: 'success', title: '文本已复制' });
    } catch {
      pushToast({ tone: 'error', title: '复制失败', detail: '请手动选择文本复制。' });
    }
  }

  async function copyMetaInstructionBranch(branch: CanvasMetaInstructionBranch) {
    const text = metaInstructionBranchCopyText(branch);
    if (!text.trim()) {
      pushToast({ tone: 'error', title: '没有可复制的提示词' });
      return;
    }

    try {
      await writeTextToClipboard(text);
      pushToast({ tone: 'success', title: '已复制提示词' });
    } catch {
      pushToast({ tone: 'error', title: '复制失败', detail: '请手动选择文本复制。' });
    }
  }

  async function copyAllMetaInstructionBranches() {
    const text = metaInstructionBranchesCopyText(metaInstructionBranches);
    if (!text.trim()) {
      pushToast({ tone: 'error', title: '没有可复制的提示词' });
      return;
    }

    try {
      await writeTextToClipboard(text);
      const count = metaInstructionBranches.filter(hasMetaInstructionBranchCopy).length;
      pushToast({ tone: 'success', title: `已复制 ${count} 条提示词` });
    } catch {
      pushToast({ tone: 'error', title: '复制失败', detail: '请手动选择文本复制。' });
    }
  }

  function focusNodeText() {
    const target = node.type === 'text'
      ? textOutputRef.current ?? textAreaRef.current
      : textAreaRef.current;
    target?.focus();
    target?.select();
  }

  function downloadNodeText() {
    const text = node.textOutput || node.prompt || '';
    if (!text.trim()) {
      pushToast({ tone: 'error', title: '没有可下载的文本' });
      return;
    }
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${node.title || 'text-node'}.txt`;
    link.click();
    URL.revokeObjectURL(url);
  }

  function handleGenerateClick(event: MouseEvent<HTMLButtonElement>) {
    event.stopPropagation();
    if (isNodeRunning(node.status)) {
      return;
    }
    if (config?.mode === 'agent') {
      pushNextPhaseToast('Agent');
      return;
    }
    if (!canGenerate) {
      const title = config?.mode === 'image'
        ? '暂不能生成图片'
        : '暂不能生成内容';
      pushToast({ tone: 'error', title, detail: generateTitle });
      onPatch(node.id, { status: 'error', error: generateTitle }, { undo: false });
      return;
    }
    onGenerate(node);
  }

  function applyAgentKnowledgeTestPrompt() {
    onPatch(node.id, {
      prompt: AGENT_KNOWLEDGE_TEST_PROMPT,
      generationConfig: {
        ...textConfig,
        mode: 'agent',
        providerId: selectedTextProvider?.id ?? textConfig.providerId,
        model: selectedTextModel || selectedTextProvider?.model || textConfig.model,
      },
    });
  }

  function handleAgentRunClick() {
    if (isNodeRunning(node.status)) {
      return;
    }
    if (!canRunAgent) {
      pushToast({
        tone: 'error',
        title: 'Agent 暂不能运行',
        detail: !node.prompt?.trim()
          ? '请先填写 Agent 任务。'
          : isCodexAgent
            ? codexAgentIssue
            : selectedTextProviderIssue,
      });
      return;
    }
    onGenerate(node);
  }

  function handleMetaInstructionRunClick(event: MouseEvent<HTMLButtonElement>) {
    event.preventDefault();
    event.stopPropagation();
    if (isNodeRunning(node.status)) {
      return;
    }
    if (!canRunMetaInstruction) {
      pushToast({
        tone: 'error',
        title: `${metaInstructionLabel}暂不能运行`,
        detail: !hasEffectiveMetaInstructionSource ? '请先填写需求，或连接文本/产品图片。' : selectedTextProviderIssue,
      });
      return;
    }
    onGenerate(node);
  }

  function handleMetaInstructionRerun(branchIds?: string[]) {
    if (!onRerunMetaInstructionBranches || isMetaInstructionBusy) {
      return;
    }
    if (!metaInstructionBranches.length) {
      pushToast({ tone: 'error', title: '没有可重新生成的分支' });
      return;
    }
    if (branchIds && !branchIds.length) {
      pushToast({ tone: 'error', title: '没有失败分支需要重试' });
      return;
    }
    onRerunMetaInstructionBranches(node, branchIds);
  }

  const syncImagePreviewAspectRatio = useCallback((ratio: number) => {
    if (!isImagePreview) {
      return;
    }
    const nextSize = imageNodeSizeForAspectRatio(ratio, node.size, LIVE_IMAGE_NODE_SIZE_CONSTRAINTS);
    const patch: Partial<CanvasNodeData> = {};
    if (!sameCanvasSize(nextSize, node.size)) {
      patch.size = nextSize;
    }
    if (node.displayAspectRatio) {
      patch.displayAspectRatio = undefined;
    }
    if (Object.keys(patch).length) {
      onPatch(node.id, patch, { undo: false });
    }
  }, [isImagePreview, node.displayAspectRatio, node.id, node.size, onPatch]);

  function handleImagePreviewFutureAction(label: string) {
    pushNextPhaseToast(label);
  }

  function pushNextPhaseToast(label: string) {
    pushToast({
      tone: 'info',
      title: `${label} ${NEXT_PHASE_DETAIL}`,
      detail: label === 'Agent' || label === 'Agent模式'
        ? AGENT_NEXT_PHASE_MESSAGE
        : '当前节点会保留配置占位，真实能力将在后续阶段开放。',
    });
  }

  function switchToTextToImageMode() {
    if (!isGenerator || config?.mode !== 'image') {
      return;
    }
    const removedCount = onClearReferenceInputs?.(node.id) ?? 0;
    if (node.referencedAssetIds?.length) {
      onPatch(node.id, { referencedAssetIds: undefined });
    }
    pushToast({
      tone: 'info',
      title: removedCount ? '已切换为文生图' : '当前已是文生图',
      detail: removedCount ? `已断开 ${removedCount} 条参考图连接。` : '未发现参考图连接。',
    });
  }

  function switchToReferenceMode() {
    if (hasReferenceInput) {
      pushToast({ tone: 'info', title: '已切换为参考图', detail: '当前节点会使用已连接图片作为参考图。' });
      return;
    }
    pushToast({ tone: 'info', title: '参考图模式', detail: '从图片节点拖线到左侧参考图槽后会自动切换。' });
  }

  return (
    <div
      ref={nodeGlowRef}
      className={className}
      {...(hasInputPorts(node) ? { 'data-connect-target': node.id } : {})}
      style={nodeStyle}
      onPointerDown={(event) => onPointerDown(event, node.id)}
      onWheel={stopNodeWheel}
      onClick={(event) => onSelect(node.id, event.shiftKey || event.ctrlKey || event.metaKey)}
    >
      <button className="node-delete-button" type="button" title="删除节点" onClick={() => onDelete(node.id)}>
        <Trash2 size={15} />
      </button>
      {(node.type === 'text' || node.type === 'image') && !imagePreviewCollapsed ? <NodeResizeHandles node={node} onResizeStart={onResizeStart} /> : null}
      {isImagePreview && selected && !isDragging && !imagePreviewCollapsed ? <ImagePreviewFutureToolbar onAction={handleImagePreviewFutureAction} /> : null}

      <div className={`free-node-title ${isMetaInstruction ? 'ecommerce-poster-header' : ''}`.trim()}>
        <label className="node-title-badge" title={`${meta.label}：${node.title}`}>
          {meta.icon}
          <input
            className="node-title-input"
            value={node.title}
            aria-label="节点名称"
            onPointerDown={stopNodeInput}
            onChange={(event) => onPatch(node.id, { title: event.target.value })}
          />
          <span className="node-title-text" aria-hidden="true">{node.title}</span>
          <span
            className={`canvas-node-status-dot canvas-node-status-dot--${canvasStatusClass(node.status)}`}
            title={`节点状态：${canvasStatusLabel(node.status)}`}
          />
        </label>
        {isAgentPending ? <span className="node-stage-tag">下一阶段</span> : null}
        {isInlineTextNode ? (
          <div className="text-node-actions text-node-actions--title">
            <button type="button" title="复制文本" onPointerDown={stopNodeInput} onClick={() => void copyNodeText()}>
              <Clipboard size={13} /> 复制
            </button>
            <button type="button" title="编辑文本" onPointerDown={stopNodeInput} onClick={focusNodeText}>
              <Pencil size={13} /> 编辑
            </button>
            <button type="button" title="下载文本" onPointerDown={stopNodeInput} onClick={downloadNodeText}>
              <Download size={13} /> 下载
            </button>
          </div>
        ) : null}
      </div>

      <div
        className={[
          'node-media-shell',
          isMetaInstruction ? 'ecommerce-poster-media' : '',
        ].filter(Boolean).join(' ')}
        style={mediaShellStyle}
      >
        <NodePreviewStage
          node={node}
          meta={meta}
          isResult={isResult}
          isGenerator={isGenerator}
          inputPreviewAssetIds={inputPreviewAssetIds}
          inputPreviewSourceState={inputPreviewSourceState}
          onOpenImagePreview={onOpenImagePreview}
          onDownloadImage={onDownloadImage}
          onImageAspectRatio={isImagePreview ? syncImagePreviewAspectRatio : undefined}
          onPatch={onPatch}
          selected={selected}
          textEditorRef={textOutputRef}
        />
        {showReferenceInputRail ? (
          <DraggableReferenceInputRail
            node={node}
            slots={referenceInputSlots}
            onConnectStart={onConnectStart}
            onReorderSlots={onReorderReferenceInputSlots}
          />
        ) : null}
        <NodeConnectionHandles node={node} selected={selected} onConnectStart={onConnectStart} hideLeftHandle={showReferenceInputRail} />
      </div>

      {selected && !isImagePreview ? (
        <>
          <NodeControlDock className={isMetaInstruction ? 'ecommerce-poster-control-dock' : undefined}>
            {isResult ? (
              <>
                <NodeModeChips nodeType={node.type} onNextPhase={pushNextPhaseToast} />
                <textarea
                  className="node-prompt-field"
                  value={node.prompt ?? ''}
                  placeholder="填写这张图片的角色、场景、风格，或作为参考图的说明..."
                  onPointerDown={stopNodeInput}
                  onChange={(event) => onPatch(node.id, { prompt: event.target.value })}
                />
              </>
            ) : null}

            {isGenerator && config ? (
              <>
                <NodeModeChips
                  mode={config.mode}
                  nodeType={node.type}
                  hasReferenceInput={hasReferenceInput}
                  onTextToImage={switchToTextToImageMode}
                  onReferenceMode={switchToReferenceMode}
                  onNextPhase={pushNextPhaseToast}
                />
                {config.mode === 'agent' ? (
                  <div className="node-next-phase-banner">
                    <span>
                      <Bot size={14} />
                      Agent 编排
                    </span>
                    <strong>可读取画布上下文并创建提示词分支。</strong>
                  </div>
                ) : null}
                <div className="node-source-row">
                  <GeneratorReferencePreview assetIds={referenceAssetIds} onOpen={onOpenImagePreview} />
                  <div className="generator-input-summary">
                    <Link2 size={14} />
                    <span>输入来源：{inputSummary?.images ?? 0} 张参考图 / {inputSummary?.texts ?? 0} 段文本</span>
                  </div>
                </div>
                <GeneratorPromptMentionEditor
                  node={node}
                  referenceAssetIds={referenceAssetIds}
                  textInputSources={inputTextSources}
                  onPatch={onPatch}
                />
                <div className="generator-toolbar">
                  <label className="generator-select-shell generator-select-shell--mode" title={generationModeLabels[config.mode]}>
                    <ImageIcon size={14} />
                    <span className="generator-select-value">{generationModeLabels[config.mode]}</span>
                    <span className="generator-select-chevron" aria-hidden="true">
                      <ChevronDown size={14} />
                    </span>
                    <select
                      value={config.mode}
                      aria-label="生成模式"
                      onPointerDown={stopNodeInput}
                      onChange={(event) => {
                        const mode = event.target.value as typeof config.mode;
                        if (mode === 'video' || mode === 'audio' || mode === 'agent') {
                          pushNextPhaseToast(generationModeLabels[mode]);
                          return;
                        }
                        if (mode === 'text') {
                          const defaultOption = defaultTextModelOption();
                          const option = isTextProviderConnected(textProviderForOption(textProviders, defaultOption))
                            ? defaultOption
                            : textModelOptions.find((item) => isTextProviderConnected(textProviderForOption(textProviders, item))) ?? defaultOption;
                          const provider = textProviderForOption(textProviders, option);
                          patchConfig({
                            mode,
                            providerId: provider?.id ?? config.providerId,
                            model: modelForTextProvider(provider, option.model, option.model),
                          });
                          return;
                        }
                        if (mode === 'image') {
                          const provider = selectedProvider ?? imageProviders[0];
                          patchConfig({ mode, providerId: provider?.id ?? config.providerId, model: provider?.model ?? config.model });
                          return;
                        }
                        patchConfig({ mode });
                      }}
                    >
                      <option value="image">图片生成</option>
                      <option value="video">视频生成</option>
                      <option value="audio">音频生成</option>
                      <option value="text">文本生成</option>
                      <option value="agent">Agent 模式</option>
                    </select>
                  </label>
                  {config.mode === 'text' || config.mode === 'agent' ? (
                    <TextModelPicker
                      selectedModel={selectedTextModel}
                      selectedProviderType={selectedTextProvider?.providerType}
                      providers={textProviders}
                      open={textModelMenuOpen}
                      onOpenChange={setTextModelMenuOpen}
                      onSelect={selectTextModel}
                    />
                  ) : (
                    <ImageModelPicker
                      selectedModel={selectedModel}
                      selectedProviderId={selectedProvider?.id}
                      options={imageModelOptions}
                      open={imageModelMenuOpen}
                      onOpenChange={setImageModelMenuOpen}
                      onSelect={selectImageModel}
                    />
                  )}
                  {config.mode === 'image' ? (
                    <>
                      <label className="generator-select-shell generator-select-shell--ratio" title={`${selectedAspectRatioIcon.label} ${selectedAspectRatio}`}>
                        <span className={selectedAspectRatioIcon.className} aria-hidden="true" />
                        <span className="generator-select-value">{selectedAspectRatio}</span>
                        <span className="generator-select-chevron" aria-hidden="true">
                          <ChevronDown size={14} />
                        </span>
                        <select value={config.aspectRatio} aria-label="图片比例" onPointerDown={stopNodeInput} onChange={(event) => patchImageAspectRatio(event.target.value as CanvasGenerationConfig['aspectRatio'])}>
                          {aspectRatios.map((ratio) => (
                            <option key={ratio} value={ratio}>{ratio}</option>
                          ))}
                        </select>
                      </label>
                      {showImageSizeSelect ? (
                        <label className="generator-select-shell generator-select-shell--size" title={`输出分辨率 ${selectedImageSize} · ${selectedTargetImageDimensionsLabel}`}>
                          <RulerDimensionLine size={14} />
                          <span className="generator-select-value">{selectedImageSize}</span>
                          <span className="generator-select-chevron" aria-hidden="true">
                            <ChevronDown size={14} />
                          </span>
                          <select
                            value={selectedImageSize}
                            aria-label="图片分辨率"
                            onPointerDown={stopNodeInput}
                            onChange={(event) => patchConfig({ imageSize: event.target.value as ImageGenerationSize })}
                          >
                            {imageSizes.map((size) => (
                              <option key={size} value={size}>{size}</option>
                            ))}
                          </select>
                        </label>
                      ) : null}
                      <label className="generator-select-shell generator-select-shell--count" title={`生成 ${config.count} 张，超过 4 张会自动分批并发处理`}>
                        <Images size={14} />
                        <span className="generator-select-value">{config.count} 张</span>
                        <span className="generator-select-chevron" aria-hidden="true">
                          <ChevronDown size={14} />
                        </span>
                        <select value={config.count} aria-label="生成数量" onPointerDown={stopNodeInput} onChange={(event) => patchConfig({ count: Number(event.target.value) })}>
                          {imageGenerationCountOptions.map((count) => (
                            <option key={count} value={count}>{count} 张</option>
                          ))}
                        </select>
                      </label>
                      <div className="generator-output-metrics">
                        <span className="generator-output-metric generator-output-metric--dimensions" title={`当前比例和分辨率对应 ${selectedTargetImageDimensionsLabel}`}>
                          <small>目标</small>
                          <strong>{selectedTargetImageDimensionsLabel}</strong>
                        </span>
                        <span className="generator-output-metric" title="当前设置的实时积分消耗">
                          <small>消耗</small>
                          <strong>{creditEstimate} 积分</strong>
                        </span>
                      </div>
                    </>
                  ) : null}
                  <button
                    className={`generate-submit ${!canGenerate ? 'is-unavailable' : ''} ${isNodeRunning(node.status) ? 'is-running' : ''}`}
                    type="button"
                    disabled={isNodeRunning(node.status)}
                    aria-disabled={!canGenerate}
                    title={canGenerate ? (config.mode === 'agent' ? '运行 Agent' : config.mode === 'text' ? '生成文本' : '生成图片') : generateTitle}
                    onPointerDown={stopNodeInput}
                    onClick={handleGenerateClick}
                  >
                    {isNodeRunning(node.status) ? <Loader2 className="is-spinning" size={20} /> : <Send size={20} />}
                  </button>
                </div>
                {node.error ? <p className="free-node-error">{node.error}</p> : null}
                {(config.mode === 'text' || config.mode === 'agent') && node.textOutput ? (
                  <div className="generator-text-output">{node.textOutput}</div>
                ) : null}
                {imagePreviewHidden || imagePreviewCollapsed ? null : (
                  <GeneratedOutputSummary
                    assetIds={node.outputAssetIds}
                    onOpen={onOpenImagePreview}
                  />
                )}
              </>
            ) : null}

            {!isResult && !isGenerator ? (
              <>
                {isInlineTextNode || isMetaInstruction ? null : (
                  <NodeModeChips
                    mode={node.type === 'agent' ? 'agent' : undefined}
                    nodeType={node.type}
                    onNextPhase={pushNextPhaseToast}
                  />
                )}
                {isMetaInstruction ? null : (
                  <textarea
                    ref={textAreaRef}
                    className="node-prompt-field"
                    value={node.prompt ?? ''}
                    placeholder={`${meta.label} 节点内容...`}
                    onPointerDown={stopNodeInput}
                    onChange={(event) => onPatch(node.id, { prompt: event.target.value })}
                  />
                )}
                {isMetaInstruction ? (
                  <>
                    <section className="meta-instruction-settings-panel">
                      <header className="meta-instruction-panel-title">
                        <strong>生成设置</strong>
                      </header>
                      <div className="meta-instruction-image-toolbar">
                        <div className="meta-instruction-provider-column">
                          <div className="meta-instruction-provider-tabs" role="tablist" aria-label="Image provider source">
                            {metaImageSourceOptions.map((source) => {
                              const selectedSource = selectedMetaImageProvider?.id === source.provider.id;
                              return (
                                <button
                                  key={source.key}
                                  type="button"
                                  role="tab"
                                  aria-selected={selectedSource}
                                  className={selectedSource ? 'is-selected' : ''}
                                  onPointerDown={stopNodeInput}
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    selectMetaInstructionImageProvider(source.provider);
                                  }}
                                >
                                  {source.label}
                                </button>
                              );
                            })}
                          </div>
                          <ImageModelPicker
                            selectedModel={selectedMetaImageModel}
                            selectedProviderId={selectedMetaImageProvider?.id}
                            options={metaImageModelPickerOptions}
                            open={imageModelMenuOpen}
                            onOpenChange={setImageModelMenuOpen}
                            onSelect={selectMetaInstructionImageModel}
                            className="meta-instruction-image-model-picker"
                          />
                        </div>
                        <div className="meta-instruction-parameter-column">
                          <div className="meta-instruction-control-row">
                          <label className="generator-select-shell meta-instruction-image-ratio" title={`图片比例 ${selectedMetaAspectRatio}`}>
                            <span className={selectedMetaAspectRatioIcon.className} aria-hidden="true" />
                            <span className="generator-select-value">{selectedMetaAspectRatio}</span>
                            <span className="generator-select-chevron" aria-hidden="true">
                              <ChevronDown size={14} />
                            </span>
                            <select
                              value={selectedMetaAspectRatio}
                              aria-label="图片比例"
                              onPointerDown={stopNodeInput}
                              onChange={(event) => patchMetaInstructionImageSettings({ aspectRatio: event.target.value as CanvasGenerationConfig['aspectRatio'] })}
                            >
                              {aspectRatios.map((ratio) => (
                                <option key={ratio} value={ratio}>{ratio}</option>
                              ))}
                            </select>
                          </label>
                          <label className="generator-select-shell meta-instruction-image-size" title={`输出分辨率 ${selectedMetaImageSize} · ${selectedMetaTargetDimensionsLabel}`}>
                            <RulerDimensionLine size={14} />
                            <span className="meta-instruction-size-copy">
                              <span className="generator-select-value">{selectedMetaImageSize}</span>
                              <small>{selectedMetaCompactDimensionsLabel}</small>
                            </span>
                            <span className="generator-select-chevron" aria-hidden="true">
                              <ChevronDown size={14} />
                            </span>
                            <select
                              value={selectedMetaImageSize}
                              aria-label="图片分辨率"
                              onPointerDown={stopNodeInput}
                              onChange={(event) => patchMetaInstructionImageSettings({ imageSize: event.target.value as ImageGenerationSize })}
                            >
                              {imageSizes.map((size) => (
                                <option key={size} value={size}>{size}</option>
                              ))}
                            </select>
                          </label>
                          <label className="generator-select-shell meta-instruction-count" title="生成数量">
                            <Images size={14} />
                            <span className="generator-select-value">{selectedMetaBranchCount} 张</span>
                            <span className="generator-select-chevron" aria-hidden="true">
                              <ChevronDown size={14} />
                            </span>
                            <select
                              value={selectedMetaBranchCount}
                              aria-label="生成数量"
                              onPointerDown={stopNodeInput}
                              onChange={(event) => patchMetaInstructionImageSettings({ count: Number(event.target.value) })}
                            >
                              {metaInstructionCountOptions.map((count) => (
                                <option key={count} value={count}>{count} 张</option>
                              ))}
                            </select>
                          </label>
                          <button
                            className={`meta-instruction-run-button ${!canRunMetaInstruction ? 'is-unavailable' : ''} ${isNodeRunning(node.status) ? 'is-running' : ''}`}
                            type="button"
                            disabled={isNodeRunning(node.status)}
                            aria-disabled={!canRunMetaInstruction}
                            title={canRunMetaInstruction ? `运行${metaInstructionLabel}` : selectedTextProviderIssue}
                            onPointerDown={stopNodeInput}
                            onClick={handleMetaInstructionRunClick}
                          >
                            {isNodeRunning(node.status) ? <Loader2 className="is-spinning" size={18} /> : <Send size={18} />}
                          </button>
                        </div>
                        <div className="meta-instruction-status-row" title={`队列 ${selectedMetaBranchCount} 张 / 固定并发 ${META_INSTRUCTION_IMAGE_CONCURRENCY} / 真实出图尺寸 ${selectedMetaTargetDimensionsLabel}`}>
                          <span className="meta-instruction-status-item">
                            <Images size={12} />
                            队列 {selectedMetaBranchCount} 张
                          </span>
                          <span className="meta-instruction-status-divider" aria-hidden="true" />
                          <span className="meta-instruction-status-item">并发 {META_INSTRUCTION_IMAGE_CONCURRENCY}</span>
                        </div>
                      </div>
                      </div>
                    </section>
                    {node.error ? <p className="free-node-error">{node.error}</p> : null}
                    <section className={`meta-instruction-queue-panel ${metaInstructionBranches.length ? '' : 'is-empty'}`} title={metaInstructionModelInfo}>
                      {metaInstructionBranches.length ? (
                        <div className="meta-instruction-queue-note">
                          <span>{Math.min(META_INSTRUCTION_IMAGE_CONCURRENCY, Math.max(1, runningMetaInstructionBranchCount || queuedMetaInstructionBranchCount))} 个并发中</span>
                          <span>共 {metaInstructionBranches.length} 张</span>
                          <span>不额外预览</span>
                          <strong>{metaInstructionStatusLabel(node.metaInstructionState?.status, node.status)}</strong>
                          <div className="meta-instruction-state-actions">
                          <button
                            type="button"
                            disabled={!canCopyMetaInstructionBranches}
                            title="复制全部提示词"
                            onPointerDown={stopNodeInput}
                            onClick={(event) => {
                              event.stopPropagation();
                              void copyAllMetaInstructionBranches();
                            }}
                          >
                            <Clipboard size={13} />
                            <span>复制全部</span>
                          </button>
                          <button
                            type="button"
                            disabled={!canRerunMetaInstructionBranches || !failedMetaInstructionBranches.length}
                            title={failedMetaInstructionBranches.length ? '只重新生成失败的图片分支' : '当前没有失败分支'}
                            onPointerDown={stopNodeInput}
                            onClick={(event) => {
                              event.stopPropagation();
                              handleMetaInstructionRerun(failedMetaInstructionBranches.map((branch) => branch.id));
                            }}
                          >
                            <RefreshCcw size={13} />
                            <span>重试失败</span>
                          </button>
                          <button
                            type="button"
                            disabled={!canRerunMetaInstructionBranches}
                            title="重新生成全部内部图片分支"
                            onPointerDown={stopNodeInput}
                            onClick={(event) => {
                              event.stopPropagation();
                              handleMetaInstructionRerun(metaInstructionBranches.map((branch) => branch.id));
                            }}
                          >
                            <RefreshCcw size={13} />
                            <span>全部重生</span>
                          </button>
                          </div>
                        </div>
                      ) : (
                        <div className="meta-instruction-queue-empty">
                          <div className="meta-instruction-queue-empty-copy">
                            <Sparkles size={14} />
                            <span>确认生成后，这里会按队列显示 {selectedMetaBranchCount} 张图的状态。</span>
                          </div>
                          <div className="meta-instruction-queue-skeleton" aria-hidden="true">
                            {Array.from({ length: Math.min(selectedMetaBranchCount, 6) }, (_, index) => (
                              <span key={`meta-queue-placeholder-${index}`} />
                            ))}
                          </div>
                        </div>
                      )}
                      <MetaInstructionBranchList
                        branches={metaInstructionBranches}
                        onOpenImagePreview={onOpenImagePreview}
                        rerunDisabled={!canRerunMetaInstructionBranches}
                        onCopyBranch={(branch) => void copyMetaInstructionBranch(branch)}
                        onRerunBranch={(branchId) => handleMetaInstructionRerun([branchId])}
                        previewAspectRatio={aspectRatioCssValue(selectedMetaAspectRatio)}
                        targetDimensionsLabel={selectedMetaTargetDimensionsLabel}
                      />
                    </section>
                  </>
                ) : null}
                {isAgent ? (
                  <>
                    <div className="node-next-phase-banner">
                      <span>
                        {isCodexAgent ? <TerminalSquare size={14} /> : <Bot size={14} />}
                        {isCodexAgent ? 'Codex Agent' : 'Agent 编排'}
                      </span>
                      <strong>{isCodexAgent ? '连接本机 Codex CLI，读取画布上下文并执行任务。' : '可读取画布上下文并创建提示词分支。'}</strong>
                    </div>
                    <div className="codex-agent-config-panel">
                      <div className="codex-agent-engine-toggle">
                        <button
                          type="button"
                          className={agentEngine === 'native' ? 'is-selected' : ''}
                          onPointerDown={stopNodeInput}
                          onClick={() => patchAgentConfig({ engine: 'native' })}
                        >
                          <Bot size={13} /> Native
                        </button>
                        <button
                          type="button"
                          className={agentEngine === 'codex-sidecar' ? 'is-selected' : ''}
                          onPointerDown={stopNodeInput}
                          onClick={() => patchAgentConfig({ engine: 'codex-sidecar' })}
                        >
                          <TerminalSquare size={13} /> Codex
                        </button>
                      </div>
                      {isCodexAgent ? (
                        <>
                          <div className="codex-agent-meta-row">
                            <span><TerminalSquare size={13} /> 模型</span>
                            <strong>{codexModelLabel(agentModel)}</strong>
                            <span><Gauge size={13} /> 推理</span>
                            <select
                              value={agentReasoningEffort}
                              aria-label="Codex 推理"
                              onPointerDown={stopNodeInput}
                              onChange={(event) => patchAgentConfig({ reasoningEffort: event.target.value as NonNullable<CanvasNodeData['agentConfig']>['reasoningEffort'] })}
                            >
                              <option value="low">低</option>
                              <option value="medium">中</option>
                              <option value="high">高</option>
                              <option value="xhigh">超高</option>
                            </select>
                          </div>
                          <div className="codex-agent-auth-toggle" aria-label="Codex 额度模式">
                            <button
                              type="button"
                              className={!node.agentConfig?.codexAuthMode ? 'is-selected' : ''}
                              onPointerDown={stopNodeInput}
                              onClick={() => patchAgentCodexAuthMode(undefined)}
                            >
                              跟随全局
                            </button>
                            <button
                              type="button"
                              className={node.agentConfig?.codexAuthMode === 'default' ? 'is-selected' : ''}
                              onPointerDown={stopNodeInput}
                              onClick={() => patchAgentCodexAuthMode('default')}
                            >
                              默认 CLI
                            </button>
                            <button
                              type="button"
                              className={node.agentConfig?.codexAuthMode === 'independent' ? 'is-selected' : ''}
                              onPointerDown={stopNodeInput}
                              onClick={() => patchAgentCodexAuthMode('independent')}
                            >
                              独立 API
                            </button>
                          </div>
                          <div className={`codex-agent-auth-summary ${codexAuthReady ? 'is-ready' : 'is-blocked'}`}>
                            <KeyRound size={13} />
                            <span>
                              {agentCodexAuthMode === 'independent'
                                ? codexAuthReady
                                  ? `${agentCodexQuotaLabel || '独立 API'} / ${agentCodexBaseUrl}`
                                  : '独立 API 缺少 Base URL 或 Key'
                                : '默认走本机 Codex CLI 登录态和额度'}
                            </span>
                          </div>
                        </>
                      ) : null}
                    </div>
                    <div className="agent-template-bar">
                      <select
                        value={selectedAgentTemplateId}
                        aria-label="Agent 工作流模板"
                        onPointerDown={stopNodeInput}
                        onChange={(event) => applyAgentTemplate(event.target.value)}
                      >
                        {DEFAULT_WORKFLOW_TEMPLATES.map((template) => (
                          <option key={template.id} value={template.id}>{template.title}</option>
                        ))}
                      </select>
                      <span>{DEFAULT_WORKFLOW_TEMPLATES.find((template) => template.id === selectedAgentTemplateId)?.description}</span>
                    </div>
                    <div className="agent-readiness-panel">
                      <div className="agent-readiness-header">
                        <span>
                          <Bot size={13} />
                          Agent 运行检查
                        </span>
                        <button
                          type="button"
                          onPointerDown={stopNodeInput}
                          onClick={applyAgentKnowledgeTestPrompt}
                        >
                          <BookOpen size={13} /> 填入知识库测试任务
                        </button>
                      </div>
                      <div className="agent-readiness-list">
                        {agentReadinessItems.map((item) => (
                          <div className={`agent-readiness-item is-${item.status}`} key={item.label}>
                            <CheckCircle2 size={13} />
                            <strong>{item.label}</strong>
                            <span>{statusLabel(item.status)}</span>
                            <small>{item.detail}</small>
                          </div>
                        ))}
                      </div>
                    </div>
                    <div className="inline-text-toolbar">
                      <span className="inline-text-mode">
                        {isCodexAgent ? <TerminalSquare size={13} /> : <Bot size={13} />}
                        {isCodexAgent ? 'Codex' : 'Agent'}
                      </span>
                      {isCodexAgent ? (
                        <span className="codex-agent-runtime-chip">
                          {codexModelLabel(agentModel)} / {agentReasoningEffort} / {agentCodexAuthMode === 'independent' ? '独立' : '默认'}
                        </span>
                      ) : (
                        <TextModelPicker
                          selectedModel={selectedTextModel}
                          selectedProviderType={selectedTextProvider?.providerType}
                          providers={textProviders}
                          open={textModelMenuOpen}
                          onOpenChange={setTextModelMenuOpen}
                          onSelect={selectTextModel}
                          className="inline-text-model-picker"
                        />
                      )}
                      <button
                        className={`inline-text-submit ${!canRunAgent ? 'is-unavailable' : ''} ${isNodeRunning(node.status) ? 'is-running' : ''}`}
                        type="button"
                        disabled={isNodeRunning(node.status)}
                        aria-disabled={!canRunAgent}
                        title={agentRunTitle}
                        onPointerDown={stopNodeInput}
                        onClick={handleAgentRunClick}
                      >
                        {isNodeRunning(node.status) ? <Loader2 className="is-spinning" size={18} /> : <Send size={18} />}
                      </button>
                    </div>
                  </>
                ) : null}
                {isInlineTextNode ? (
                  <div className="inline-text-toolbar">
                    <span className="inline-text-mode">
                      <Type size={13} />
                      文本生成
                    </span>
                    <TextModelPicker
                      selectedModel={selectedTextModel}
                      selectedProviderType={selectedTextProvider?.providerType}
                      providers={textProviders}
                      open={textModelMenuOpen}
                      onOpenChange={setTextModelMenuOpen}
                      onSelect={selectTextModel}
                      className="inline-text-model-picker"
                    />
                    <button
                      className={`inline-text-submit ${inlineTextLoading || isNodeRunning(node.status) ? 'is-running' : ''}`}
                      type="button"
                      disabled={!canInlineGenerate}
                      title={canInlineGenerate ? '调用所选大语言模型生成文本' : '请先填写文本、API Key、Base URL 和模型'}
                      onPointerDown={stopNodeInput}
                      onClick={() => void runInlineTextNode()}
                    >
                      {inlineTextLoading || isNodeRunning(node.status) ? <Loader2 className="is-spinning" size={18} /> : <Send size={18} />}
                    </button>
                  </div>
                ) : null}
                {node.type !== 'prompt' && node.type !== 'text' && !isMetaInstruction && !isAgent ? (
                  <span className="free-node-note">当前节点可编排、可连接占位；真实生成能力将在后续阶段接入。</span>
                ) : null}
              </>
            ) : null}
          </NodeControlDock>

          <div className={`canvas-node-footer canvas-node-footer--${canvasStatusClass(node.status)}`}>
            <span className={`canvas-node-status-dot canvas-node-status-dot--${canvasStatusClass(node.status)}`} />
            <span>{canvasStatusLabel(node.status)}</span>
            <span>{meta.label}</span>
          </div>
        </>
      ) : null}
    </div>
  );
}

function areCanvasNodePropsEqual(previous: CanvasNodeProps, next: CanvasNodeProps) {
  return previous.node === next.node &&
    previous.textProviders === next.textProviders &&
    previous.imageProviders === next.imageProviders &&
    previous.activeImageProviderId === next.activeImageProviderId &&
    previous.knowledgeRecordCount === next.knowledgeRecordCount &&
    sameKnowledgeVectorStatus(previous.knowledgeVectorStatus, next.knowledgeVectorStatus) &&
    previous.selected === next.selected &&
    previous.isDragging === next.isDragging &&
    previous.onPointerDown === next.onPointerDown &&
    previous.onSelect === next.onSelect &&
    previous.onDelete === next.onDelete &&
    previous.onPatch === next.onPatch &&
    previous.onGenerate === next.onGenerate &&
    previous.onRerunMetaInstructionBranches === next.onRerunMetaInstructionBranches &&
    previous.onOpenImagePreview === next.onOpenImagePreview &&
    previous.onDownloadImage === next.onDownloadImage &&
    previous.onConnectStart === next.onConnectStart &&
    previous.onResizeStart === next.onResizeStart &&
    previous.onClearReferenceInputs === next.onClearReferenceInputs &&
    previous.onReorderReferenceInputSlots === next.onReorderReferenceInputSlots &&
    previous.isConnectTarget === next.isConnectTarget &&
    sameInputSummary(previous.inputSummary, next.inputSummary) &&
    sameGeneratorTextInputSources(previous.inputTextSources, next.inputTextSources) &&
    sameStringList(previous.referenceAssetIds, next.referenceAssetIds) &&
    sameStringList(previous.inputPreviewAssetIds, next.inputPreviewAssetIds) &&
    sameImagePreviewSourceState(previous.inputPreviewSourceState, next.inputPreviewSourceState) &&
    previous.referenceInputSlots === next.referenceInputSlots;
}

export const MemoCanvasNode = memo(CanvasNodeCard, areCanvasNodePropsEqual);
