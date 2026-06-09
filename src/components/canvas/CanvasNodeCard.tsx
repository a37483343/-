import {
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clipboard,
  Download,
  Eye,
  EyeOff,
  ExternalLink,
  FileAudio,
  FileVideo,
  Image as ImageIcon,
  Images,
  KeyRound,
  Link2,
  Loader2,
  Maximize2,
  MessageSquare,
  Plus,
  RefreshCcw,
  RulerDimensionLine,
  Send,
  Settings2,
  ShoppingBag,
  Sparkles,
  Trash2,
  Type,
  Wifi,
  X,
} from 'lucide-react';
import type { CSSProperties, ChangeEvent, MouseEvent, PointerEvent, ReactNode, WheelEvent } from 'react';
import { memo, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { CANVAS_NODE_PLUGIN_MANIFEST_VERSION } from '../../canvas/nodes/pluginManifest';
import { getNodeDefinition, getPortDefinition, PORTS } from '../../canvas/nodeRegistry';
import type { CodexImageWorkflowResult } from '../../canvas/codexImageWorkflow';
import {
  ECOMMERCE_POSTER_NODE_TYPE,
  ECOMMERCE_POSTER_PROMPT,
  isMetaInstructionNodeType,
  metaInstructionNodeShortLabel,
} from '../../canvas/metaInstructionKinds';
import {
  LIVE_IMAGE_NODE_SIZE_CONSTRAINTS,
  imagePreviewNodeSizeForAspectRatio,
} from '../../canvas/imageNodeSizing';
import { DEFAULT_WORKFLOW_TEMPLATES } from '../../knowledge/templates/workflowTemplateService';
import {
  getEmbeddingProviderIssue,
  knowledgeVectorModelLabel,
  type KnowledgeVectorIndexStatus,
} from '../../knowledge/retrieval/knowledgeRetrieval';
import { imageGenerationDimensionsLabel } from '../../services/imageDimensions';
import {
  FIXED_IMAGE_ASPECT_RATIOS,
  IMAGE_ASPECT_RATIO_OPTIONS,
  imageTargetDimensionsLabel,
  isAutoImageAspectRatio,
  isFixedImageAspectRatio,
} from '../../services/imageAspectRatios';
import {
  gptImageApiResolutionPresets,
  imageResolutionDimensionsLabel,
  normalizeGptImageApiAspectRatio,
  normalizeGptImageApiTargetDimensions,
} from '../../services/imageResolutionPresets';
import { MAX_IMAGE_GENERATION_COUNT, testImageProvider } from '../../services/imageGeneration';
import { callLLM, isPrimaryImageGenerationModel } from '../../services/llm';
import type { ImageGenerationSize, LLMMessage, ProviderConfig, ProviderType } from '../../services/llm';
import {
  OPENAI_IMAGE_MODELS,
  canonicalOpenAIImageModel,
  isOpenAIImageModel,
  openAIImageModelForSize,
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
import { codexModelLabel, codexModelSupportsFastMode } from '../../codex/codexModels';
import { agentKnowledgeScopeLabel, resolveAgentKnowledgeConfig } from '../../canvas/agent/agentKnowledgeConfig';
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
import { ProviderModelDiscovery, type ProviderModelDiscoveryTarget } from './ProviderModelDiscovery';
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
  releaseCachedCanvasImageSource,
} from '../../stores/canvasAssetStore';
import { useCanvasRasterImageLayerEnabled } from '../../canvas/image-layer/rasterImageLayerContext';
import { useRegisterCanvasRasterImageSlot } from '../../canvas/image-layer/rasterImageStore';
import { useCanvasRenderDiagnostics } from '../../canvas/hooks/useCanvasRenderDiagnostics';
import { markCanvasPerf, measureCanvasPerf } from '../../utils/canvasPerf';
import type { ReferenceInputSlot } from '../../canvas/referenceInputSlots';
import type { GeneratorTextInputSource } from '../../canvas/generatorInputSources';
import type { CanvasNodeRenderSnapshot } from '../../canvas/render/canvasNodeRenderSnapshot';
import { selectCanvasIsPanning, useCanvasInteractionModeStore } from '../../stores/canvasInteractionModeStore';
import { AgentNodePanel } from './agent/AgentNodePanel';
import {
  isImagePreviewCollapsed,
  isImagePreviewHidden,
  previewAssetIdsForNode,
} from '../../canvas/features/image-preview/imagePreviewState';
import {
  ImagePreviewNodeToolbar,
  type ImagePreviewToolbarActionKey,
} from './nodes/image-preview/ImagePreviewNodeToolbar';
import {
  CollapsedImagePreviewCard,
  HiddenImagePreviewPlaceholder,
  ImagePreviewNodeStage,
} from './nodes/image-preview/ImagePreviewNodeStage';
import {
  MetaInstructionBranchList,
  MetaInstructionOutputStage,
  metaInstructionStatusLabel,
} from './nodes/meta-instruction/MetaInstructionOutput';
import { GeneratedOutputSummary } from './nodes/views/image/GeneratedOutputSummary';
import {
  CanvasNodeHeader,
  CanvasNodeStatusDot,
  NodeDeleteButton,
  NodeModeChips,
} from './nodes/shared';
import { getCanvasNodePluginView } from './nodes/views';
import {
  GeneratorReferencePreview,
} from './nodes/views/image/GeneratorInputPreviews';
import { GeneratorPromptMentionEditor } from './nodes/views/image/GeneratorPromptMentionEditor';
import {
  GeneratorAspectRatioSelect,
  GeneratorCodexBackendSelect,
  GeneratorCountSelect,
  GeneratorImageSizeSelect,
  GeneratorModeSelect,
  GeneratorOutputMetrics,
  GeneratorSubmitButton,
} from './nodes/views/image/GeneratorToolbarControls';
import { CanvasSelectShell } from './ui';

const MAX_WHEEL_DELTA = 120;
const IMAGE_PREVIEW_MIN_ZOOM = 0.01;
const IMAGE_PREVIEW_MAX_ZOOM = 8;
const AGENT_SELECTED_NODE_WIDTH = 430;
const AGENT_SELECTED_NODE_MIN_HEIGHT = 236;
const AGENT_COMPACT_NODE_WIDTH = 240;
const AGENT_COMPACT_NODE_HEIGHT = 44;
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

const aspectRatios = IMAGE_ASPECT_RATIO_OPTIONS;
const fixedAspectRatios = FIXED_IMAGE_ASPECT_RATIOS;
const imageSizes = ['1K', '2K', '4K'] as const satisfies readonly ImageGenerationSize[];
const codexApiImageSizes = ['2K', '4K'] as const satisfies readonly ImageGenerationSize[];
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

function providerPrimaryImageModels(provider: ImageProviderConfig) {
  const allModels = providerImageModels(provider);
  const primaryModels = allModels.filter((model) => {
    const cleanModel = canonicalImageModel(model);
    return isPrimaryImageGenerationModel(cleanModel);
  });
  return primaryModels;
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

function imageProviderTestError(error: unknown) {
  return error instanceof Error ? error.message : 'Image API test failed before a response was returned.';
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
    providerPrimaryImageModels(provider).map((model) => ({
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
  if (isAutoImageAspectRatio(ratio)) {
    return { className: 'ratio-icon ratio-icon--square', label: '自动尺寸' };
  }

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
  const isCodexNativeImage = config.providerId === 'codex-sidecar' && config.codexImageBackend !== 'openai-image-api';
  const isCodexOpenAIImageApi = config.providerId === 'codex-sidecar' && config.codexImageBackend === 'openai-image-api';
  if (isCodexNativeImage) {
    if (!node.prompt?.trim() && !inputSummary?.texts && !inputSummary?.images) {
      return '请先填写生成描述，或连接文本/图片节点提供提示词';
    }
    return 'Codex 原生生成图片';
  }
  if (!provider?.baseUrl.trim()) {
    return config.providerId === 'codex-sidecar'
      ? '请先配置 OpenAI Image API Base URL'
      : '请先在 API 节点填写图片 API Base URL';
  }
  if (!provider?.apiKey.trim()) {
    return config.providerId === 'codex-sidecar'
      ? '请先配置 OpenAI Image API Key'
      : '请先在 API 节点填写图片 API Key';
  }
  if (!isCodexOpenAIImageApi && !provider?.model.trim() && !config.model.trim()) {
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

function canvasNodeTypeMeta(type: CanvasNodeType) {
  return typeMeta[type] ?? typeMeta['model-call'];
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

function textModelWarning(model: string) {
  return IMAGE_MODEL_PATTERN.test(model)
    ? '当前选择的是图片生成模型，不适合用于临时对话。文本测试请换成 gemini-2.5-flash、gemini-2.5-pro、deepseek-chat 或其他聊天模型。'
    : undefined;
}

function uniqueAssetIds(assetIds: Array<string | undefined>) {
  return Array.from(new Set(assetIds.filter(Boolean) as string[]));
}

function aspectRatioCssValue(ratio?: string) {
  if (!ratio || isAutoImageAspectRatio(ratio)) {
    return undefined;
  }

  const [width = 16, height = 9] = ratio.split(':').map((part) => Number(part) || 1);
  return `${width} / ${height}`;
}

function sizeForDisplayAspectRatio(ratio?: string) {
  if (isAutoImageAspectRatio(ratio)) {
    return { width: 520, height: 520 };
  }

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
  if (isAutoImageAspectRatio(ratio)) {
    return 1;
  }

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

function getCachedImageThumbnail(assetId?: string, options?: { generateIfMissing?: boolean }) {
  return getCachedCanvasImageThumbnail(assetId, options);
}

function getCachedImageSource(asset: ImageAssetRecord, renderMode: 'preview' | 'full') {
  return getCachedCanvasImageSource(asset, renderMode);
}

function releaseCachedImageSource(source?: string) {
  releaseCachedCanvasImageSource(source);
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
  preferRaster = true,
}: {
  assetId?: string;
  alt: string;
  onOpen?: (assetId: string, title: string) => void;
  onAssetReady?: (asset: ImageAssetRecord) => void;
  renderMode?: 'preview' | 'full';
  imageStyle?: CSSProperties;
  preferRaster?: boolean;
}) {
  const [asset, setAsset] = useState<ImageAssetRecord | undefined>();
  const [source, setSource] = useState<string | undefined>();
  const lastOpenPointerDownRef = useRef(0);
  const mountedRef = useRef(false);
  const activeAssetIdRef = useRef<string | undefined>(assetId);
  const fullSourceFallbackRef = useRef(false);
  const fallbackSourcesRef = useRef<string[]>([]);
  const rasterSlotId = useId();
  const rasterSlotRef = useRef<HTMLDivElement | null>(null);
  const rasterLayerEnabled = useCanvasRasterImageLayerEnabled();
  const useRasterSlot = preferRaster && rasterLayerEnabled && renderMode === 'preview' && Boolean(assetId);

  useRegisterCanvasRasterImageSlot({
    enabled: useRasterSlot,
    slotId: rasterSlotId,
    assetId,
    alt,
    elementRef: rasterSlotRef,
  });

  useEffect(() => {
    let mounted = true;
    const acquiredSources: string[] = [];
    mountedRef.current = true;
    activeAssetIdRef.current = assetId;
    fullSourceFallbackRef.current = false;
    releaseFallbackSources();
    const assignSource = (nextSource: string) => {
      acquiredSources.push(nextSource);
      if (mounted) {
        setSource(nextSource);
      } else {
        releaseCachedImageSource(nextSource);
      }
    };
    setAsset(undefined);
    setSource(undefined);
    markCanvasPerf(`assetPreview.load.${assetId ?? 'empty'}`);
    if (useRasterSlot) {
      const loadAsset = getCachedImageThumbnail(assetId, { generateIfMissing: false });
      loadAsset
        .then((record) => record ?? getCachedImageAsset(assetId))
        .then((record) => {
          measureCanvasPerf('CanvasAssetPreview.assetLoad', `assetPreview.load.${assetId ?? 'empty'}`);
          if (!mounted) {
            return;
          }
          setAsset(record);
          if (record) {
            if (!record.thumbnailDataUrl && !record.previewDataUrl) {
              void getCachedPreviewAsset(record).catch(() => undefined);
            }
            const width = record.thumbnailWidth ?? record.previewWidth ?? record.width;
            const height = record.thumbnailHeight ?? record.previewHeight ?? record.height;
            if (onAssetReady) {
              onAssetReady(width && height ? { ...record, width, height } : record);
            }
          }
        })
        .catch(() => {
          if (mounted) {
            setAsset(undefined);
          }
        });
      return () => {
        mounted = false;
        mountedRef.current = false;
        releaseFallbackSources();
      };
    }

    const loadAsset = renderMode === 'preview'
      ? getCachedImageThumbnail(assetId, { generateIfMissing: false }).then((record) => record ?? getCachedImageAsset(assetId))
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
          const fallbackSource = await getCachedImageSource(record, 'preview');
          assignSource(fallbackSource);
          void getCachedPreviewAsset(record)
            .then(async (upgraded) => {
              const previewSource = await getCachedImageSource(upgraded, 'preview');
              measureCanvasPerf('CanvasAssetPreview.previewSource', `assetPreview.source.${record.id}`);
              if (mounted) {
                setAsset(upgraded);
              }
              assignSource(previewSource);
            })
            .catch(() => undefined);
        } else {
          const nextSource = await getCachedImageSource(record, renderMode);
          measureCanvasPerf('CanvasAssetPreview.previewSource', `assetPreview.source.${record.id}`);
          assignSource(nextSource);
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
      mountedRef.current = false;
      acquiredSources.forEach((sourceValue) => releaseCachedImageSource(sourceValue));
      acquiredSources.length = 0;
      releaseFallbackSources();
    };
  }, [assetId, renderMode, useRasterSlot]);

  function releaseFallbackSources() {
    fallbackSourcesRef.current.forEach((sourceValue) => releaseCachedImageSource(sourceValue));
    fallbackSourcesRef.current = [];
  }

  async function fallbackToFullSource(failedSource?: string) {
    if (renderMode !== 'preview' || !asset || fullSourceFallbackRef.current) {
      return;
    }
    fullSourceFallbackRef.current = true;
    try {
      const targetAssetId = asset.id;
      const fullAsset = await getCachedImageAsset(targetAssetId).catch(() => undefined) ?? asset;
      const fullSource = await getCachedImageSource(fullAsset, 'full');
      if (!mountedRef.current || activeAssetIdRef.current !== targetAssetId) {
        releaseCachedImageSource(fullSource);
        return;
      }
      if (fullSource === failedSource) {
        releaseCachedImageSource(fullSource);
        return;
      }
      fallbackSourcesRef.current.push(fullSource);
      setAsset(fullAsset);
      setSource(fullSource);
    } catch {
      // A broken preview should not break node rendering; keep the placeholder.
    }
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

  if (useRasterSlot) {
    return (
      <div
        ref={rasterSlotRef}
        className={`free-image free-image--raster-slot ${onOpen ? 'is-zoomable' : ''}`.trim()}
        role={onOpen ? 'button' : 'img'}
        aria-label={alt}
        title={onOpen ? '鍙屽嚮鏀惧ぇ棰勮' : undefined}
        tabIndex={onOpen ? 0 : undefined}
        style={imageStyle}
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
  }

  if (!asset || !source) {
    return (
      <div className="free-image-placeholder">
        <ImageIcon size={34} />
      </div>
    );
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
      onError={() => {
        void fallbackToFullSource(source);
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
  preferRaster = true,
}: {
  node: CanvasNodeData;
  onOpen: (assetId: string, title: string) => void;
  onDownload: (assetId: string, title: string) => void;
  onAssetReady?: (asset: ImageAssetRecord) => void;
  preferRaster?: boolean;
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
      <CanvasAssetPreview
        assetId={node.assetId}
        alt={node.title}
        onOpen={onOpen}
        onAssetReady={onAssetReady}
        preferRaster={preferRaster}
      />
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

function compactImageSurfaceStyle(snapshot: CanvasNodeRenderSnapshot) {
  if (snapshot.compactFrame) {
    return {
      width: snapshot.compactFrame.width,
      height: snapshot.compactFrame.height,
      minHeight: snapshot.compactFrame.height,
      marginLeft: Math.max(0, snapshot.compactFrame.x - snapshot.position.x),
      '--node-title-left': '0px',
      '--node-title-max-width': `${snapshot.compactFrame.width}px`,
      '--node-delete-left': `${Math.max(8, snapshot.compactFrame.width - 36)}px`,
    } as CSSProperties;
  }

  return {
    width: snapshot.size.width,
    height: snapshot.size.height,
    minHeight: snapshot.size.height,
  } as CSSProperties;
}

function compactImagePreviewStyle(snapshot: CanvasNodeRenderSnapshot) {
  if (!snapshot.previewAspectRatio) {
    return undefined;
  }

  return {
    '--node-preview-aspect-ratio': snapshot.previewAspectRatio,
    ...(snapshot.compactFrame ? { '--node-preview-width': `${snapshot.compactFrame.width}px` } : {}),
  } as CSSProperties;
}

export const CompactImageSurfaceCard = memo(function CompactImageSurfaceCard({
  snapshot,
  inputPreviewAssetIds,
  isDragging = false,
  onPointerDown,
  onSelect,
  onOpenImagePreview,
}: {
  snapshot: CanvasNodeRenderSnapshot;
  inputPreviewAssetIds?: string[];
  isDragging?: boolean;
  onPointerDown: (event: PointerEvent<HTMLDivElement>, nodeId: string) => void;
  onSelect: (id: string, additive: boolean) => void;
  onOpenImagePreview: (assetId: string, title: string) => void;
}) {
  const nodePluginView = getCanvasNodePluginView(snapshot.type);
  const nodePluginManifest = nodePluginView.manifest;
  const assetIds = uniqueAssetIds([...(inputPreviewAssetIds ?? []), ...snapshot.previewAssetIds]);
  const primaryAssetId = assetIds[0] ?? snapshot.primaryAssetId;
  const hasInputPortsForType = getNodeDefinition(snapshot.type).ports.some((port) => port.direction === 'input');
  const className = [
    'free-node',
    'canvas-node',
    `free-node--${snapshot.type}`,
    snapshot.isGenerator ? 'generator-node' : '',
    snapshot.generationMode ? `generator-node--${snapshot.generationMode}` : '',
    snapshot.hasGeneratedPreviewFullBleed ? 'is-generated-preview-full-bleed' : '',
    snapshot.isImageSurfaceNode ? 'is-image-surface-node' : '',
    'is-compact-image-surface',
    isDragging ? 'is-dragging-node is-lightweight-drag-node' : '',
    snapshot.imagePreviewMode === 'hidden' ? 'is-image-preview-hidden' : '',
    snapshot.imagePreviewMode === 'collapsed' ? 'is-image-preview-collapsed' : '',
    snapshot.status === 'success' ? 'is-success' : '',
    isNodeError(snapshot.status) ? 'is-error' : '',
  ].filter(Boolean).join(' ');
  const previewClassName = [
    'node-preview-stage',
    'node-preview-stage--image',
    snapshot.isImageGenerator ? 'node-preview-stage--generated is-full-bleed' : '',
    snapshot.isImagePreview || snapshot.type === 'result' ? 'node-preview-stage--asset' : '',
  ].filter(Boolean).join(' ');

  return (
    <div
      className={className}
      data-testid="canvas-node-card"
      data-canvas-surface="node-card"
      data-canvas-node-status={snapshot.status}
      data-canvas-node-plugin-version={CANVAS_NODE_PLUGIN_MANIFEST_VERSION}
      data-canvas-node-family={nodePluginManifest?.family}
      data-canvas-node-view-status={nodePluginManifest?.viewStatus}
      data-canvas-node-execution={nodePluginManifest?.execution}
      data-canvas-node-graph-executor={nodePluginManifest?.capabilities.graphExecutor ? 'true' : undefined}
      data-canvas-node-inline-action={nodePluginManifest?.capabilities.inlineAction ? 'true' : undefined}
      data-node-id={snapshot.id}
      data-node-type={snapshot.type}
      {...(hasInputPortsForType ? { 'data-connect-target': snapshot.id } : {})}
      style={compactImageSurfaceStyle(snapshot)}
      onPointerDown={(event) => onPointerDown(event, snapshot.id)}
      onWheel={stopNodeWheel}
      onClick={(event) => onSelect(snapshot.id, event.shiftKey || event.ctrlKey || event.metaKey)}
    >
      <div className="node-media-shell">
        <div
          className={previewClassName}
          data-canvas-surface="image-preview-stage"
          data-asset-count={String(assetIds.length)}
          style={compactImagePreviewStyle(snapshot)}
        >
          {primaryAssetId ? (
            <CanvasAssetPreview assetId={primaryAssetId} alt={snapshot.title} onOpen={onOpenImagePreview} />
          ) : (
            <div className="result-image-preview">
              <div className="free-image-placeholder">
                <ImageIcon size={30} />
              </div>
            </div>
          )}
        </div>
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
            className={`reference-input-slot-wrap ${lightweight ? 'is-lightweight' : ''}`}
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
  isDragging,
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
  isDragging?: boolean;
  textEditorRef?: { current: HTMLTextAreaElement | null };
}) {
  const previewAssetId = previewAssetIdsForNode(node)[0] ?? inputPreviewAssetIds?.[0];
  const [resolvedAssetRatio, setResolvedAssetRatio] = useState<{
    assetId?: string;
    value: NonNullable<ReturnType<typeof assetAspectRatio>>;
  }>();
  const currentAssetRatio = resolvedAssetRatio && resolvedAssetRatio.assetId === previewAssetId
    ? resolvedAssetRatio.value
    : undefined;
  const fallbackIcon = isGenerator ? <Send size={30} /> : meta.icon;
  const lightweightPreviewDrag = Boolean(
    isDragging && (
      node.type === 'image' ||
      node.type === 'result' ||
      (isGenerator && node.generationConfig?.mode === 'image')
    ),
  );
  const showGenerationProgress = isGenerator &&
    node.generationConfig?.mode === 'image' &&
    isNodeRunning(node.status) &&
    !lightweightPreviewDrag;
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
    lightweightPreviewDrag ? 'is-lightweight-drag-preview' : '',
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
      current?.assetId === previewAssetId && current?.value?.cssValue === ratio.cssValue
        ? current
        : { assetId: previewAssetId, value: ratio }
    ));
    onImageAspectRatio?.(ratio.ratio);
  }, [onImageAspectRatio, previewAssetId]);

  function renderImagePreviewNode() {
    return (
      <ImagePreviewNodeStage
        node={node}
        inputPreviewAssetIds={inputPreviewAssetIds}
        inputPreviewSourceState={inputPreviewSourceState}
        onOpen={onOpenImagePreview}
        onDownload={onDownloadImage}
        onAssetReady={handleAssetReady}
        renderAssetPreview={(assetId, alt, options) => (
          <CanvasAssetPreview
            assetId={assetId}
            alt={alt}
            onOpen={onOpenImagePreview}
            onAssetReady={options?.onAssetReady}
            preferRaster={!selected}
          />
        )}
      />
    );
  }

  function renderResultPreview() {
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
          preferRaster={!selected}
        />
      </div>
    );
  }

  function renderGeneratorPreview() {
    if (!isGenerator || !previewAssetId) {
      return undefined;
    }

    const assetIds = previewAssetIdsForNode(node);
    const generatedPreviewClassName = [
      'node-preview-stage',
      'node-preview-stage--image',
      'node-preview-stage--generated',
      showGenerationProgress ? 'node-preview-stage--progressing' : 'is-full-bleed',
      lightweightPreviewDrag ? 'is-lightweight-drag-preview' : '',
    ].join(' ');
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
      <div className={generatedPreviewClassName} style={previewStyle}>
        <CanvasAssetPreview
          assetId={previewAssetId}
          alt={node.title}
          onOpen={onOpenImagePreview}
          onAssetReady={handleAssetReady}
          preferRaster={!selected}
        />
        {showGenerationProgress ? <GenerationProgressOverlay count={node.generationConfig?.count} /> : null}
      </div>
    );
  }

  function renderEmptyPreview() {
    return (
      <div className={previewClassName} style={previewStyle}>
        <span className="node-preview-stage__icon">{fallbackIcon}</span>
        <span>{isGenerator ? '生成预览区域' : meta.label}</span>
        {showGenerationProgress ? <GenerationProgressOverlay count={node.generationConfig?.count} /> : null}
      </div>
    );
  }

  const nodePluginView = getCanvasNodePluginView(node.type);
  const customNodePreview = nodePluginView.view?.renderPreview?.({
    node,
    selected,
    previewStyle,
    isResult,
    isGenerator,
    previewAssetId,
    showGenerationProgress,
    textEditorRef,
    onPatch,
    onStopPointerDown: stopNodeInput,
    slots: {
      renderImagePreview: renderImagePreviewNode,
      renderResultPreview,
      renderGeneratorPreview,
      renderEmptyPreview,
    },
  });

  if (isMetaInstructionNodeType(node.type)) {
    return <MetaInstructionOutputStage imageConcurrency={META_INSTRUCTION_IMAGE_CONCURRENCY} node={node} />;
  }

  if (customNodePreview) {
    return customNodePreview;
  }

  return renderEmptyPreview();
});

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

function formatHistoryDurationMs(durationMs: number) {
  if (!Number.isFinite(durationMs) || durationMs < 0) {
    return '';
  }
  if (durationMs < 1000) {
    return `${Math.max(1, Math.round(durationMs))}ms`;
  }
  const seconds = durationMs / 1000;
  if (seconds < 60) {
    return `${seconds < 10 ? seconds.toFixed(1) : Math.round(seconds)}s`;
  }
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = Math.round(seconds % 60);
  if (minutes < 60) {
    return `${minutes}m ${remainingSeconds}s`;
  }
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  return `${hours}h ${remainingMinutes}m`;
}

function historyDurationLabel(item: CanvasGenerationHistoryItem) {
  const directDuration = typeof item.durationMs === 'number'
    ? formatHistoryDurationMs(item.durationMs)
    : '';
  if (directDuration) {
    return directDuration;
  }
  if (!item.startedAt || !item.endedAt) {
    return '';
  }
  const startedAt = Date.parse(item.startedAt);
  const endedAt = Date.parse(item.endedAt);
  if (!Number.isFinite(startedAt) || !Number.isFinite(endedAt)) {
    return '';
  }
  return formatHistoryDurationMs(endedAt - startedAt);
}

function historyDimensionPair(width?: number, height?: number) {
  return width && height ? `${width} x ${height}` : '';
}

function historyTargetDimensionLabel(item: CanvasGenerationHistoryItem) {
  return historyDimensionPair(item.finalWidth, item.finalHeight) ||
    imageGenerationDimensionsLabel(item.aspectRatio, item.imageSize ?? '2K');
}

function historyDimensionTraceLabel(item: CanvasGenerationHistoryItem) {
  const source = historyDimensionPair(item.sourceWidth, item.sourceHeight);
  const final = historyTargetDimensionLabel(item);
  if (!source) {
    return final;
  }
  if (source === final && !item.postProcessed) {
    return `原生 ${final}`;
  }
  return `${source} -> ${final}`;
}

function historyPostProcessBadge(item: CanvasGenerationHistoryItem) {
  const source = historyDimensionPair(item.sourceWidth, item.sourceHeight);
  const final = historyDimensionPair(item.finalWidth, item.finalHeight);
  if (!source || !final) {
    return undefined;
  }
  if (source === final && !item.postProcessed) {
    return { label: '原生', tone: 'native' as const };
  }

  const sourcePixels = (item.sourceWidth ?? 0) * (item.sourceHeight ?? 0);
  const finalPixels = (item.finalWidth ?? 0) * (item.finalHeight ?? 0);
  if (finalPixels > sourcePixels) {
    return { label: '已放大', tone: 'upscaled' as const };
  }
  if (finalPixels < sourcePixels) {
    return { label: '已缩小', tone: 'resized' as const };
  }
  return { label: '已重采样', tone: 'resized' as const };
}

function historyModelRouteLabel(item: CanvasGenerationHistoryItem) {
  const requestedModel = item.requestedModel?.trim();
  const routedModel = item.routedModel?.trim() || item.model?.trim();
  if (!requestedModel || !routedModel || requestedModel === routedModel) {
    return '';
  }
  return `模型路由 ${requestedModel} -> ${routedModel}`;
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
  const latestBadge = historyPostProcessBadge(latest);
  const latestRoute = historyModelRouteLabel(latest);
  const latestDuration = historyDurationLabel(latest);
  return (
    <section className={`generation-history-panel ${expanded ? 'is-expanded' : 'is-collapsed'}`}>
      <button className="generation-history-summary" type="button" onClick={onToggle}>
        <div className="history-stack-preview history-stack-preview--compact" aria-hidden="true">
          <Images size={18} />
          <span>{history.length}</span>
        </div>
        <div className="history-summary-copy">
          <strong>生成历史</strong>
          <span>{history.length} 张 / {fullImageModelLabel(latest.model)} / {latest.imageSize ?? '2K'} / {historyDimensionTraceLabel(latest)}</span>
          <small>
            {latestBadge ? <span className={`history-quality-badge history-quality-badge--${latestBadge.tone}`}>{latestBadge.label}</span> : null}
            {latestRoute ? <span>{latestRoute}</span> : null}
            <span>{formatHistoryTime(latest.createdAt)}</span>
            {latestDuration ? <span className="history-duration">用时 {latestDuration}</span> : null}
          </small>
        </div>
        <span className="history-toggle-text">{expanded ? '收起' : '展开'}</span>
      </button>

      {expanded ? (
        <div className="generation-history-grid">
          {history.map((item) => {
            const badge = historyPostProcessBadge(item);
            const route = historyModelRouteLabel(item);
            const duration = historyDurationLabel(item);
            return (
              <article className="generation-history-item" key={item.id}>
                <div className="generation-history-thumb">
                  <CanvasAssetPreview assetId={item.assetId} alt="历史图片" onOpen={onOpenImagePreview} />
                </div>
                <div className="generation-history-meta">
                  <strong>{fullImageModelLabel(item.model)}</strong>
                  <span>{item.providerLabel} / {item.aspectRatio} / {item.imageSize ?? '2K'} / {historyDimensionTraceLabel(item)}</span>
                  <div className="generation-history-badges">
                    {badge ? <span className={`history-quality-badge history-quality-badge--${badge.tone}`}>{badge.label}</span> : null}
                    {route ? <span className="history-route-badge">{route}</span> : null}
                  </div>
                  <small>
                    <span>{formatHistoryTime(item.createdAt)}</span>
                    {duration ? <span className="history-duration">用时 {duration}</span> : null}
                  </small>
                </div>
                <div className="generation-history-actions">
                  <button type="button" onClick={() => onSetOutput(item)}>设为输出</button>
                  <button type="button" onClick={() => onCreateNode(item)}>创建节点</button>
                  <button type="button" className="is-danger" onClick={() => onDeleteItem(item)}>删除</button>
                </div>
              </article>
            );
          })}
        </div>
      ) : null}
    </section>
  );
}

interface ApiSettingsPanelProps {
  className?: string;
  onClose?: () => void;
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

export function ApiSettingsPanel({ className, onClose }: ApiSettingsPanelProps) {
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
  const [imageTestInFlightIds, setImageTestInFlightIds] = useState<Set<string>>(() => new Set());
  const textRequestInFlightRef = useRef<string | null>(null);

  const activeProvider = providers.find((provider) => provider.id === activeProviderId) ?? providers[0];
  const activeImageProvider = imageProviders.find((provider) => provider.id === activeImageProviderId) ?? imageProviders[0];
  const activeImageProviderModelDiscoveryTarget: ProviderModelDiscoveryTarget = {
    id: activeImageProvider.id,
    label: activeImageProvider.label,
    providerType: activeImageProvider.type === 'gemini' ? 'gemini' : 'openai-compatible',
    baseUrl: activeImageProvider.baseUrl,
    apiKey: activeImageProvider.apiKey,
    model: activeImageProvider.model,
    modelList: activeImageProvider.modelList,
    discoveredModels: activeImageProvider.discoveredModels,
    modelListUpdatedAt: activeImageProvider.modelListUpdatedAt,
  };
  const activeImageProviderModelOptions = providerPrimaryImageModels(activeImageProvider);
  const activeImageProviderSelectedModel = canonicalImageModel(activeImageProvider.model);
  const imageProviderStatus = activeImageProvider.status ?? 'idle';
  const activeImageProviderTesting = imageTestInFlightIds.has(activeImageProvider.id) || imageProviderStatus === 'loading';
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
      !activeImageProviderTesting,
  );
  const canTestAllImageProviders = imageProviders.some(isImageProviderReady) &&
    imageTestInFlightIds.size === 0 &&
    !imageProviders.some((provider) => provider.status === 'loading');
  function setImageTestInFlight(providerId: string, inFlight: boolean) {
    setImageTestInFlightIds((current) => {
      const next = new Set(current);
      if (inFlight) {
        next.add(providerId);
      } else {
        next.delete(providerId);
      }
      return next;
    });
  }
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
    if (imageTestInFlightIds.has(activeImageProvider.id) || activeImageProvider.status === 'loading') {
      pushToast({
        tone: 'info',
        title: '图片 API 测试仍在进行',
        detail: '请等待当前图片 API 测试完成后再重试。',
      });
      return;
    }

    if (!activeImageProvider.baseUrl.trim() || !activeImageProvider.apiKey.trim() || !activeImageProvider.model.trim()) {
      const error = '请先填写图片 API 的 Base URL、API Key 和 Model。';
      updateImageProvider(activeImageProvider.id, { status: 'error', error, lastCheckedAt: startedAt });
      pushToast({ tone: 'error', title: '图片 API 配置不完整', detail: error });
      return;
    }

    setImageTestInFlight(activeImageProvider.id, true);
    try {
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

    let result: Awaited<ReturnType<typeof testImageProvider>>;
    try {
      result = await testImageProvider(activeImageProvider);
    } catch (error) {
      result = { ok: false, model: activeImageProvider.model, error: imageProviderTestError(error) };
    }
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
    } finally {
      setImageTestInFlight(activeImageProvider.id, false);
    }
  }

  async function testAllImageConnections() {
    const testableProviders = imageProviders.filter(isImageProviderReady);
    if (imageTestInFlightIds.size > 0 || imageProviders.some((provider) => provider.status === 'loading')) {
      pushToast({
        tone: 'info',
        title: '图片 API 测试仍在进行',
        detail: '请等待当前图片 API 测试完成后再重试。',
      });
      return;
    }

    if (!testableProviders.length) {
      pushToast({ tone: 'error', title: '没有可测试的图片 API', detail: '请先填写 Base URL、API Key 和 Model。' });
      return;
    }

    testableProviders.forEach((provider) => {
      setImageTestInFlight(provider.id, true);
      updateImageProvider(provider.id, { status: 'loading', error: undefined, model: provider.model });
    });
    const results = await Promise.all(testableProviders.map(async (provider) => {
      const startedAt = new Date().toISOString();
      try {
      addLog({
        id: createWorkflowId('log'),
        nodeId: 'api',
        providerName: provider.label,
        model: provider.model,
        status: 'started',
        message: 'Starting image API batch test.',
        startedAt,
      });
      let result: Awaited<ReturnType<typeof testImageProvider>>;
      try {
        result = await testImageProvider(provider);
      } catch (error) {
        result = { ok: false, model: provider.model, error: imageProviderTestError(error) };
      }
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
      } finally {
        setImageTestInFlight(provider.id, false);
      }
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
      className={['api-settings-panel', className].filter(Boolean).join(' ')}
      onWheel={stopNodeWheel}
    >
      {onClose ? (
        <button className="node-delete-button api-settings-close-button" type="button" title="关闭 API 设置" onPointerDown={stopNodeInput} onClick={onClose}>
          <X size={15} />
        </button>
      ) : null}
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
              placeholder="https://api.example.com/v1 或中转站地址"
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
              placeholder="https://api.example.com/v1 或中转站地址"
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
        <ProviderModelDiscovery
          provider={activeImageProviderModelDiscoveryTarget}
          preferredCapability="image"
          title="生图模型"
          description="输入 API 中转站地址后只拉取可用于图片生成的模型。"
          emptyText="还没有生图模型，请先拉取或在上方手动填写模型。"
          onPatch={(patch) => updateImageProvider(activeImageProvider.id, patch)}
        />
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
  onCreateCodexImageWorkflow?: (content: string) => Promise<CodexImageWorkflowResult>;
  onRerunMetaInstructionBranches?: (node: CanvasNodeData, branchIds?: string[]) => void;
  onOpenImagePreview: (assetId: string, title: string) => void;
  onDownloadImage: (assetId: string, title: string) => void;
  onOpenImageEdit: (node: CanvasNodeData) => void;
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
  onCreateCodexImageWorkflow,
  onRerunMetaInstructionBranches,
  onOpenImagePreview,
  onDownloadImage,
  onOpenImageEdit,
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
  const currentProjectId = useWorkflowStore((state) => state.currentProjectId);
  const globalAgentEngine = useAgentEngineStore((state) => state.engine);
  const globalCodexAuthMode = useAgentEngineStore((state) => state.codexAuthMode);
  const globalAgentReasoningEffort = useAgentEngineStore((state) => state.reasoningEffort);
  const globalCodexSpeed = useAgentEngineStore((state) => state.speed);
  const globalCodexModel = useAgentEngineStore((state) => state.model);
  const globalCodexBaseUrl = useAgentEngineStore((state) => state.independentBaseUrl);
  const globalCodexApiKey = useAgentEngineStore((state) => state.independentApiKey);
  const globalCodexQuotaLabel = useAgentEngineStore((state) => state.independentQuotaLabel);
  const textOutputRef = useRef<HTMLTextAreaElement | null>(null);
  const [textModelMenuOpen, setTextModelMenuOpen] = useState(false);
  const [imageModelMenuOpen, setImageModelMenuOpen] = useState(false);
  const [inlineTextLoading, setInlineTextLoading] = useState(false);
  const [selectedAgentTemplateId, setSelectedAgentTemplateId] = useState(DEFAULT_WORKFLOW_TEMPLATES[0]?.id ?? '');
  const lightweightCanvasRendering = useCanvasInteractionModeStore(selectCanvasIsPanning);
  const rasterImageLayerEnabled = useCanvasRasterImageLayerEnabled();
  const nodePluginView = getCanvasNodePluginView(node.type);
  const nodePluginManifest = nodePluginView.manifest;

  if (node.type === 'api') {
    return (
      <div
        ref={nodeGlowRef}
        className={`free-node canvas-node api-node ${selected ? 'is-selected selected' : ''}`}
        data-testid="canvas-node-card"
        data-canvas-surface="node-card"
        data-canvas-node-status={node.status}
        data-canvas-node-plugin-version={CANVAS_NODE_PLUGIN_MANIFEST_VERSION}
        data-canvas-node-family={nodePluginManifest?.family}
        data-canvas-node-view-status={nodePluginManifest?.viewStatus}
        data-canvas-node-execution={nodePluginManifest?.execution}
        data-canvas-node-graph-executor={nodePluginManifest?.capabilities.graphExecutor ? 'true' : undefined}
        data-canvas-node-inline-action={nodePluginManifest?.capabilities.inlineAction ? 'true' : undefined}
        data-node-id={node.id}
        data-node-type={node.type}
        style={{ width: node.size.width, minHeight: node.size.height }}
        onPointerDown={(event) => onPointerDown(event, node.id)}
        onWheel={stopNodeWheel}
        onClick={(event) => onSelect(node.id, event.shiftKey || event.ctrlKey || event.metaKey)}
      >
        <NodeDeleteButton onClick={() => onDelete(node.id)} />
        <ApiSettingsPanel />
      </div>
    );
  }

  const meta = canvasNodeTypeMeta(node.type);
  const config = node.generationConfig;
  const isGenerator = isModelCallNode(node);
  const isResult = isResultNode(node);
  const isImagePreview = node.type === 'image';
  const imagePreviewCollapsed = isImagePreviewCollapsed(node);
  const imagePreviewHidden = isImagePreviewHidden(node);
  const nodePreviewAssetIds = previewAssetIdsForNode(node);
  const isImageGenerator = isGenerator && config?.mode === 'image';
  const lightweightImageDragRendering = Boolean(
    isDragging &&
      (
        isImagePreview ||
        isResult ||
        isImageGenerator
      ),
  );
  const lightweightImageNode = Boolean(
    isImagePreview &&
      rasterImageLayerEnabled &&
      !selected &&
      !imagePreviewCollapsed &&
      !imagePreviewHidden,
  );
  const imageSurfaceHasVisual = isImagePreview || isResult || (isImageGenerator && nodePreviewAssetIds.length > 0);
  const isImageSurfaceNode = isImagePreview || isResult || isImageGenerator;
  const compactImageSurface = Boolean(
    imageSurfaceHasVisual &&
      !selected &&
      !imagePreviewCollapsed &&
      !imagePreviewHidden &&
      !isNodeRunning(node.status),
  );
  const isAgent = node.type === 'agent';
  const isMetaInstruction = isMetaInstructionNodeType(node.type);
  const metaInstructionLabel = metaInstructionNodeShortLabel(node.type);
  const isInlineTextNode = node.type === 'text' || node.type === 'prompt';
  const agentEngine = node.agentConfig?.engine ?? globalAgentEngine;
  const agentKnowledgeConfig = resolveAgentKnowledgeConfig(node.agentConfig);
  const agentReasoningEffort = node.agentConfig?.reasoningEffort ?? globalAgentReasoningEffort;
  const agentSpeed = node.agentConfig?.speed ?? globalCodexSpeed;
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
  const agentFastModeSupported = codexModelSupportsFastMode(agentModel);
  const activeImageProvider = imageProviders.find((provider) => provider.id === activeImageProviderId);
  const configuredImageProvider = imageProviders.find((provider) => provider.id === config?.providerId);
  const modelMatchedImageProvider = imageProviders.find((provider) => imageProviderSupportsModel(provider, config?.model));
  const selectedProvider = configuredImageProvider &&
    (imageProviderSupportsModel(configuredImageProvider, config?.model) || !modelMatchedImageProvider)
    ? configuredImageProvider
    : modelMatchedImageProvider ?? activeImageProvider ?? configuredImageProvider ?? imageProviders[0];
  const isCodexImageNode = isGenerator && config?.mode === 'image' && config.providerId === 'codex-sidecar';
  const codexImageBackend = config?.codexImageBackend ?? 'codex-native';
  const openAIImageProviders = imageProviders.filter((provider) => provider.type === 'openai');
  const selectedCodexOpenAIProvider = openAIImageProviders.find((provider) => provider.id === config?.openAIImageProviderId) ??
    openAIImageProviders.find((provider) => provider.id === 'openai-image') ??
    openAIImageProviders[0];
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
  const usesGptImageApiPresets = (isCodexImageNode && codexImageBackend === 'openai-image-api') ||
    Boolean(config?.mode === 'image' && selectedProvider?.type === 'openai' && isOpenAIImageModel(selectedModel));
  const selectedApiImageSize: ImageGenerationSize = usesGptImageApiPresets && selectedImageSize === '1K'
    ? '2K'
    : selectedImageSize;
  const selectedAutoTargetDimensions = isAutoImageAspectRatio(selectedAspectRatio)
    ? config?.targetDimensions
    : undefined;
  const selectedDisplayAspectRatio = usesGptImageApiPresets && isFixedImageAspectRatio(selectedAspectRatio)
    ? normalizeGptImageApiAspectRatio(selectedAspectRatio, selectedApiImageSize)
    : selectedAspectRatio;
  const visibleAspectRatios = usesGptImageApiPresets
    ? aspectRatios.filter((ratio) => (
        isAutoImageAspectRatio(ratio) ||
        (isFixedImageAspectRatio(ratio) && gptImageApiResolutionPresets(ratio, selectedApiImageSize).length)
      ))
    : aspectRatios;
  const selectedGptImageApiTargetDimensions = usesGptImageApiPresets && isFixedImageAspectRatio(selectedDisplayAspectRatio)
    ? normalizeGptImageApiTargetDimensions(selectedDisplayAspectRatio, selectedApiImageSize, config?.targetDimensions)
    : undefined;
  const selectedTargetImageDimensionsLabel = isAutoImageAspectRatio(selectedDisplayAspectRatio)
    ? imageTargetDimensionsLabel(selectedAutoTargetDimensions)
    : selectedGptImageApiTargetDimensions
      ? imageResolutionDimensionsLabel(selectedGptImageApiTargetDimensions)
      : imageGenerationDimensionsLabel(selectedDisplayAspectRatio, selectedImageSize);
  const selectedAspectRatioIcon = aspectRatioIconMeta(selectedDisplayAspectRatio);
  const metaImageSettings = node.metaInstructionState?.settings;
  const configuredMetaImageProvider = imageProviders.find((provider) => provider.id === metaImageSettings?.imageProviderId);
  const modelMatchedMetaImageProvider = imageProviders.find((provider) => imageProviderSupportsModel(provider, metaImageSettings?.model));
  const selectedMetaImageProvider = configuredMetaImageProvider &&
    (imageProviderSupportsModel(configuredMetaImageProvider, metaImageSettings?.model) || !modelMatchedMetaImageProvider)
    ? configuredMetaImageProvider
    : modelMatchedMetaImageProvider ?? configuredMetaImageProvider ?? activeImageProvider ?? imageProviders[0];
  const selectedMetaImageModel = metaImageSettings?.model || selectedMetaImageProvider?.model || '';
  const rawMetaAspectRatio = metaImageSettings?.aspectRatio ?? textConfig.aspectRatio ?? (node.type === ECOMMERCE_POSTER_NODE_TYPE ? '9:16' : '16:9');
  const selectedMetaAspectRatio = isAutoImageAspectRatio(rawMetaAspectRatio)
    ? node.type === ECOMMERCE_POSTER_NODE_TYPE ? '9:16' : '16:9'
    : rawMetaAspectRatio;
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
    ? ({ width: `min(100%, ${sizeForDisplayAspectRatio(selectedDisplayAspectRatio).width}px)`, marginInline: 'auto' } as CSSProperties)
    : undefined;
  const imageGeneratorFrame = isGenerator && config?.mode === 'image'
    ? nodeConnectionFrame(node)
    : undefined;
  const imageGeneratorFrameOffset = imageGeneratorFrame
    ? Math.max(0, imageGeneratorFrame.x - node.position.x)
    : 0;
  const compactImageGeneratorFrame = imageGeneratorFrame && !selected ? imageGeneratorFrame : undefined;
  const compactAgentFrame = isAgent && !selected;
  const selectedAgentFrame = isAgent && selected;
  const showImageConnectionHandles = isResult || isImagePreview;
  const nodeStyle = isImagePreview
    ? ({ width: node.size.width, height: node.size.height } as CSSProperties)
    : compactAgentFrame
      ? ({
          width: AGENT_COMPACT_NODE_WIDTH,
          minHeight: AGENT_COMPACT_NODE_HEIGHT,
          height: AGENT_COMPACT_NODE_HEIGHT,
          '--node-title-left': '0px',
          '--node-title-max-width': `${AGENT_COMPACT_NODE_WIDTH}px`,
        } as CSSProperties)
    : selectedAgentFrame
      ? ({
          width: AGENT_SELECTED_NODE_WIDTH,
          minHeight: AGENT_SELECTED_NODE_MIN_HEIGHT,
          '--node-title-left': '0px',
          '--node-title-max-width': `${AGENT_SELECTED_NODE_WIDTH}px`,
        } as CSSProperties)
    : compactImageGeneratorFrame
      ? ({
          width: compactImageGeneratorFrame.width,
          height: compactImageGeneratorFrame.height,
          minHeight: compactImageGeneratorFrame.height,
          marginLeft: Math.max(0, compactImageGeneratorFrame.x - node.position.x),
          '--node-title-left': '0px',
          '--node-title-max-width': `${compactImageGeneratorFrame.width}px`,
          '--node-delete-left': `${Math.max(8, compactImageGeneratorFrame.width - 36)}px`,
        } as CSSProperties)
      : ({
          width: node.size.width,
          minHeight: node.size.height,
          ...(imageGeneratorFrame
            ? {
                '--node-title-left': `${imageGeneratorFrameOffset}px`,
                '--node-title-max-width': `${imageGeneratorFrame.width}px`,
                '--node-delete-left': `${Math.max(8, imageGeneratorFrameOffset + imageGeneratorFrame.width - 36)}px`,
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
  const imageGenerationReadinessProvider = isCodexImageNode && codexImageBackend === 'openai-image-api'
    ? selectedCodexOpenAIProvider
    : selectedProvider;
  const generateTitle = config?.mode === 'text' || config?.mode === 'agent'
    ? !selectedTextProviderReady
      ? selectedTextProviderIssue
      : !hasPromptSource
        ? '请先填写生成描述，或连接文本节点提供提示词'
        : config.mode === 'agent' ? AGENT_NEXT_PHASE_MESSAGE : '生成文本'
    : generationDisabledReason(node, imageGenerationReadinessProvider, config, inputSummary);
  const canGenerate = Boolean(
    isGenerator &&
      config &&
      config.mode !== 'agent' &&
      (
        config.mode === 'image'
          ? isCodexImageNode
            ? codexImageBackend === 'openai-image-api'
              ? selectedCodexOpenAIProvider?.baseUrl.trim() &&
                selectedCodexOpenAIProvider.apiKey.trim()
              : true
            : selectedProvider?.baseUrl.trim() &&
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
  const generatedPreviewRootAssetId = isGenerator ? nodePreviewAssetIds[0] : undefined;
  const hasGeneratedPreviewFullBleed = Boolean(
    isGenerator &&
      config?.mode === 'image' &&
      generatedPreviewRootAssetId &&
      !imagePreviewHidden &&
      !imagePreviewCollapsed &&
      !isNodeRunning(node.status),
  );
  const agentReadinessItems: AgentReadinessItem[] = [
    {
      label: isCodexAgent ? 'Codex Sidecar' : '文本模型',
      status: isCodexAgent
        ? codexAuthReady ? 'ready' : 'blocked'
        : selectedTextProviderReady
          ? 'ready'
          : 'blocked',
      detail: isCodexAgent
        ? `${codexModelLabel(agentModel)} / ${agentReasoningEffort} / ${agentCodexAuthMode === 'independent' ? agentCodexQuotaLabel || '独立 API' : `本机 Codex / ${agentSpeed === 'fast' && agentFastModeSupported ? '快速' : '标准'}速度`}`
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
      status: !agentKnowledgeConfig.enabled
        ? 'warning'
        : knowledgeRecordCount > 0
          ? 'ready'
          : 'warning',
      detail: !agentKnowledgeConfig.enabled
        ? '已关闭知识库读取，只使用画布上下文。'
        : agentKnowledgeConfig.scope === 'connected'
          ? `${agentKnowledgeScopeLabel(agentKnowledgeConfig.scope)}：最多命中 ${agentKnowledgeConfig.limit} 条资料。`
          : knowledgeRecordCount > 0
            ? `${agentKnowledgeScopeLabel(agentKnowledgeConfig.scope)}：最多命中 ${agentKnowledgeConfig.limit} / 共 ${knowledgeRecordCount} 条。`
            : '还没有上传资料，Agent 会主要依赖当前画布上下文。',
    },
    {
      label: '检索模式',
      status: !agentKnowledgeConfig.enabled
        ? 'warning'
        : knowledgeVectorStatus?.enabled
          ? 'ready'
          : 'warning',
      detail: !agentKnowledgeConfig.enabled
        ? '知识库读取关闭，跳过检索。'
        : knowledgeVectorStatus?.enabled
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
    hasGeneratedPreviewFullBleed ? 'is-generated-preview-full-bleed' : '',
    isCodexAgent ? 'is-codex-agent' : '',
    rasterImageLayerEnabled ? 'uses-raster-image-layer' : '',
    isImageSurfaceNode ? 'is-image-surface-node' : '',
    compactImageSurface ? 'is-compact-image-surface' : '',
    lightweightImageNode ? 'is-lightweight-image-node' : '',
    lightweightImageDragRendering ? 'is-lightweight-drag-node' : '',
    imagePreviewHidden ? 'is-image-preview-hidden' : '',
    imagePreviewCollapsed ? 'is-image-preview-collapsed' : '',
    isNodeRunning(node.status) ? 'is-running is-generating' : '',
    node.status === 'success' ? 'is-success' : '',
    isNodeError(node.status) ? 'is-error' : '',
  ].filter(Boolean).join(' ');

  function withCodexImageApiDefaults(nextConfig: NonNullable<CanvasNodeData['generationConfig']>) {
    if (nextConfig.mode !== 'image' || nextConfig.providerId !== 'codex-sidecar') {
      return nextConfig;
    }

    if (nextConfig.codexImageBackend === 'openai-image-api') {
      const nextImageSize = nextConfig.imageSize === '1K' ? '2K' : nextConfig.imageSize;
      if (isAutoImageAspectRatio(nextConfig.aspectRatio)) {
        return {
          ...nextConfig,
          imageSize: nextImageSize,
          model: openAIImageModelForSize(nextImageSize),
          openAIImageProviderId: nextConfig.openAIImageProviderId ?? selectedCodexOpenAIProvider?.id,
        };
      }
      const nextAspectRatio = normalizeGptImageApiAspectRatio(nextConfig.aspectRatio, nextImageSize);
      const targetDimensions = normalizeGptImageApiTargetDimensions(nextAspectRatio, nextImageSize, nextConfig.targetDimensions);
      return {
        ...nextConfig,
        aspectRatio: nextAspectRatio,
        imageSize: nextImageSize,
        model: openAIImageModelForSize(nextImageSize),
        openAIImageProviderId: nextConfig.openAIImageProviderId ?? selectedCodexOpenAIProvider?.id,
        targetDimensions: targetDimensions
          ? { width: targetDimensions.width, height: targetDimensions.height }
          : undefined,
      };
    }

    return {
      ...nextConfig,
      model: nextConfig.model || globalCodexModel,
    };
  }

  function patchConfig(patch: Partial<NonNullable<CanvasNodeData['generationConfig']>>) {
    if (!config) {
      return;
    }
    let nextConfig = { ...config, ...patch };
    if (nextConfig.mode === 'image') {
      nextConfig.count = normalizeImageGenerationCount(nextConfig.count);
    }
    nextConfig = withCodexImageApiDefaults(nextConfig);
    onPatch(node.id, { generationConfig: nextConfig });
  }

  function patchImageAspectRatio(aspectRatio: CanvasGenerationConfig['aspectRatio']) {
    if (!config) {
      return;
    }

    const nextPatch: Partial<CanvasNodeData> = {
      generationConfig: withCodexImageApiDefaults({ ...config, aspectRatio, targetDimensions: undefined }),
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
    const providerModels = providerPrimaryImageModels(provider);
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
    const nextSize = imagePreviewNodeSizeForAspectRatio(ratio, node.size, LIVE_IMAGE_NODE_SIZE_CONSTRAINTS);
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
  const imagePreviewDownloadAssetId = isImagePreview
    ? uniqueAssetIds([...(inputPreviewAssetIds ?? []), ...nodePreviewAssetIds])[0]
    : undefined;

  function handleImagePreviewToolbarAction(key: ImagePreviewToolbarActionKey, label: string) {
    if (key === 'retouch') {
      onOpenImageEdit(node);
      return;
    }
    if (key === 'download') {
      if (!imagePreviewDownloadAssetId) {
        pushToast({
          tone: 'error',
          title: '没有可下载图片',
          detail: '请先上传图片或生成图片结果。',
        });
        return;
      }
      onDownloadImage(imagePreviewDownloadAssetId, node.title || label);
      return;
    }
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

  const nodeView = nodePluginView.view;
  const inlineTextModelPicker = (
    <TextModelPicker
      selectedModel={selectedTextModel}
      selectedProviderType={selectedTextProvider?.providerType}
      providers={textProviders}
      open={textModelMenuOpen}
      onOpenChange={setTextModelMenuOpen}
      onSelect={selectTextModel}
      className="inline-text-model-picker"
    />
  );
  const nodeViewTitleActions = nodeView?.renderTitleActions?.({
    node,
    onStopPointerDown: stopNodeInput,
    onCopyText: copyNodeText,
    onFocusText: focusNodeText,
    onDownloadText: downloadNodeText,
  });
  const nodeViewFloatingToolbar = lightweightImageDragRendering ? undefined : nodeView?.renderFloatingToolbar?.({
    node,
    selected,
    isDragging,
    slots: {
      renderImagePreviewToolbar: () => (
        !imagePreviewCollapsed ? <ImagePreviewNodeToolbar onAction={handleImagePreviewToolbarAction} /> : null
      ),
    },
  });
  const renderAgentControls = () => (
    <AgentNodePanel
      projectId={currentProjectId ?? 'default'}
      node={node}
      engine={agentEngine}
      isCodexAgent={isCodexAgent}
      modelLabel={isCodexAgent
        ? codexModelLabel(agentModel)
        : textModelLabel(selectedTextModel || selectedTextProvider?.model || textConfig.model)}
      reasoningEffort={agentReasoningEffort}
      speed={agentSpeed}
      codexAuthMode={agentCodexAuthMode}
      nodeCodexAuthMode={node.agentConfig?.codexAuthMode}
      fastModeSupported={agentFastModeSupported}
      codexAuthReady={codexAuthReady}
      codexAuthDetail={agentCodexAuthMode === 'independent'
        ? codexAuthReady
          ? `${agentCodexQuotaLabel || '独立 API'} / ${agentCodexBaseUrl}`
          : '独立 API 缺少 Base URL 或 Key'
        : '默认走本机 Codex CLI 登录态和额度'}
      canRunAgent={canRunAgent}
      agentRunTitle={agentRunTitle}
      readinessItems={agentReadinessItems}
      knowledgeRecordCount={knowledgeRecordCount}
      inputSummary={inputSummary}
      selectedTemplateId={selectedAgentTemplateId}
      templates={DEFAULT_WORKFLOW_TEMPLATES}
      nativeModelPicker={(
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
      onRunAgent={handleAgentRunClick}
      onPatchNode={onPatch}
      onPatchAgentConfig={patchAgentConfig}
      onPatchAgentCodexAuthMode={patchAgentCodexAuthMode}
      onApplyAgentTemplate={applyAgentTemplate}
      onApplyKnowledgeTestPrompt={applyAgentKnowledgeTestPrompt}
      onCreateCodexImageWorkflow={onCreateCodexImageWorkflow}
    />
  );
  const loadGeneratorMentionAsset = useCallback(async (assetId: string) => {
    const thumbnail = await getCachedImageThumbnail(assetId).catch(() => undefined);
    return thumbnail ?? await getCachedImageAsset(assetId).catch(() => undefined);
  }, []);
  const renderGeneratorReferenceAssetPreview = (assetId: string, alt: string) => (
    <CanvasAssetPreview assetId={assetId} alt={alt} onOpen={onOpenImagePreview} />
  );
  const renderGeneratorControls = () => {
    if (!isGenerator || !config) {
      return null;
    }

    return (
              <>
                <NodeModeChips
                  mode={config.mode}
                  nodeType={node.type}
                  hasReferenceInput={hasReferenceInput}
                  onTextToImage={switchToTextToImageMode}
                  onReferenceMode={switchToReferenceMode}
                  onNextPhase={pushNextPhaseToast}
                  onStopPointerDown={stopNodeInput}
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
                  <GeneratorReferencePreview
                    assetIds={referenceAssetIds}
                    renderAssetPreview={renderGeneratorReferenceAssetPreview}
                  />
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
                  loadReferenceAsset={loadGeneratorMentionAsset}
                  renderAssetPreview={renderGeneratorReferenceAssetPreview}
                  onStopPointerDown={stopNodeInput}
                />
                <div className="generator-toolbar">
                  <GeneratorModeSelect
                    mode={config.mode}
                    modeLabels={generationModeLabels}
                    onModeChange={(mode) => {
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
                    onStopPointerDown={stopNodeInput}
                  />
                  {config.mode === 'text' || config.mode === 'agent' ? (
                    <TextModelPicker
                      selectedModel={selectedTextModel}
                      selectedProviderType={selectedTextProvider?.providerType}
                      providers={textProviders}
                      open={textModelMenuOpen}
                      onOpenChange={setTextModelMenuOpen}
                      onSelect={selectTextModel}
                    />
                  ) : isCodexImageNode ? (
                    <GeneratorCodexBackendSelect
                      backend={codexImageBackend}
                      title={codexImageBackend === 'openai-image-api'
                        ? `GPT Image 2 API · ${selectedCodexOpenAIProvider?.label ?? '未配置 OpenAI Image Provider'} · 消耗 OpenAI API 额度`
                        : 'Codex 原生出图，真实像素由 Codex 返回决定'}
                      onBackendChange={(backend) => {
                        const nextImageSize: ImageGenerationSize = backend === 'openai-image-api'
                          ? selectedImageSize === '1K' ? '4K' : selectedImageSize
                          : selectedImageSize;
                        patchConfig({
                          codexImageBackend: backend,
                          openAIImageProviderId: backend === 'openai-image-api' ? selectedCodexOpenAIProvider?.id : config.openAIImageProviderId,
                          imageSize: nextImageSize,
                          model: backend === 'openai-image-api' ? openAIImageModelForSize(nextImageSize) : globalCodexModel,
                          targetDimensions: backend === 'openai-image-api' ? undefined : config.targetDimensions,
                        });
                      }}
                      onStopPointerDown={stopNodeInput}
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
                      <GeneratorAspectRatioSelect
                        displayAspectRatio={selectedDisplayAspectRatio}
                        iconClassName={selectedAspectRatioIcon.className}
                        iconLabel={selectedAspectRatioIcon.label}
                        visibleAspectRatios={visibleAspectRatios}
                        onAspectRatioChange={patchImageAspectRatio}
                        onStopPointerDown={stopNodeInput}
                      />
                      {showImageSizeSelect ? (
                        <GeneratorImageSizeSelect
                          apiImageSize={selectedApiImageSize}
                          targetDimensionsLabel={selectedTargetImageDimensionsLabel}
                          sizeOptions={usesGptImageApiPresets ? codexApiImageSizes : imageSizes}
                          onImageSizeChange={(imageSize) => patchConfig({ imageSize, targetDimensions: undefined })}
                          onStopPointerDown={stopNodeInput}
                        />
                      ) : null}
                      <GeneratorCountSelect
                        count={config.count}
                        countOptions={imageGenerationCountOptions}
                        onCountChange={(count) => patchConfig({ count })}
                        onStopPointerDown={stopNodeInput}
                      />
                      <GeneratorOutputMetrics
                        creditEstimate={creditEstimate}
                        isOpenAIQuota={isCodexImageNode && codexImageBackend === 'openai-image-api'}
                        targetDimensionsLabel={selectedTargetImageDimensionsLabel}
                      />
                    </>
                  ) : null}
                  <GeneratorSubmitButton
                    canGenerate={canGenerate}
                    generateTitle={generateTitle}
                    mode={config.mode}
                    onClick={handleGenerateClick}
                    onStopPointerDown={stopNodeInput}
                    running={isNodeRunning(node.status)}
                  />
                </div>
                {node.error ? <p className="free-node-error">{node.error}</p> : null}
                {(config.mode === 'text' || config.mode === 'agent') && node.textOutput ? (
                  <div className="generator-text-output">{node.textOutput}</div>
                ) : null}
                {imagePreviewHidden || imagePreviewCollapsed ? null : (
                  <GeneratedOutputSummary
                    assetIds={node.outputAssetIds}
                    onOpen={onOpenImagePreview}
                    onStopPointerDown={stopNodeInput}
                  />
                )}
              </>
    );
  };
  const nodeViewSelectedControls = lightweightImageDragRendering ? undefined : nodeView?.renderSelectedControls?.({
    node,
    metaLabel: meta.label,
    promptEditorRef: textAreaRef,
    textModelPicker: inlineTextModelPicker,
    inlineTextLoading,
    nodeRunning: isNodeRunning(node.status),
    canInlineGenerate,
    onPatch,
    onStopPointerDown: stopNodeInput,
    onRunInlineText: runInlineTextNode,
    onNextPhase: pushNextPhaseToast,
    slots: {
      renderAgentControls,
      renderGeneratorControls,
    },
  });

  return (
    <div
      ref={nodeGlowRef}
      className={className}
      data-testid="canvas-node-card"
      data-canvas-surface="node-card"
      data-canvas-node-status={node.status}
      data-canvas-node-plugin-version={CANVAS_NODE_PLUGIN_MANIFEST_VERSION}
      data-canvas-node-family={nodePluginManifest?.family}
      data-canvas-node-view-status={nodePluginManifest?.viewStatus}
      data-canvas-node-execution={nodePluginManifest?.execution}
      data-canvas-node-graph-executor={nodePluginManifest?.capabilities.graphExecutor ? 'true' : undefined}
      data-canvas-node-inline-action={nodePluginManifest?.capabilities.inlineAction ? 'true' : undefined}
      data-node-id={node.id}
      data-node-type={node.type}
      {...(hasInputPorts(node) ? { 'data-connect-target': node.id } : {})}
      style={nodeStyle}
      onPointerDown={(event) => onPointerDown(event, node.id)}
      onWheel={stopNodeWheel}
      onClick={(event) => onSelect(node.id, event.shiftKey || event.ctrlKey || event.metaKey)}
    >
      {compactImageSurface ? null : <NodeDeleteButton onClick={() => onDelete(node.id)} />}
      {node.type === 'text' && !imagePreviewCollapsed ? <NodeResizeHandles node={node} onResizeStart={onResizeStart} /> : null}
      {nodeViewFloatingToolbar ?? (
        isImagePreview && selected && !isDragging && !imagePreviewCollapsed ? <ImagePreviewNodeToolbar onAction={handleImagePreviewToolbarAction} /> : null
      )}

      {compactImageSurface ? null : (
        <CanvasNodeHeader
        className={isMetaInstruction ? 'ecommerce-poster-header' : undefined}
        icon={meta.icon}
        typeLabel={meta.label}
        title={node.title}
        titleAriaLabel="节点名称"
        statusClass={canvasStatusClass(node.status)}
        statusLabel={canvasStatusLabel(node.status)}
        stageTag={isAgentPending ? '下一阶段' : undefined}
        onTitlePointerDown={stopNodeInput}
        onTitleChange={(title) => onPatch(node.id, { title })}
          actions={nodeViewTitleActions}
        />
      )}

      <div
        className={[
          'node-media-shell',
          isMetaInstruction ? 'ecommerce-poster-media' : '',
          isAgent ? 'agent-node-media' : '',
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
          isDragging={lightweightImageDragRendering}
          textEditorRef={textOutputRef}
        />
        {showReferenceInputRail && !compactImageSurface ? (
          <DraggableReferenceInputRail
            node={node}
            slots={referenceInputSlots}
            onConnectStart={onConnectStart}
            onReorderSlots={onReorderReferenceInputSlots}
          />
        ) : null}
        <NodeConnectionHandles
          node={node}
          selected={selected || (showImageConnectionHandles && !compactImageSurface)}
          onConnectStart={onConnectStart}
          hideLeftHandle={showReferenceInputRail}
        />
      </div>

      {selected && !isImagePreview && !lightweightImageDragRendering ? (
        <>
          <NodeControlDock className={isMetaInstruction ? 'ecommerce-poster-control-dock' : undefined}>
            {nodeViewSelectedControls}

            {!nodeViewSelectedControls && isGenerator && config ? renderGeneratorControls() : null}

            {!isResult && !isGenerator ? (
              <>
                {!nodeViewSelectedControls ? (
                  <>
                    {isInlineTextNode || isMetaInstruction || isAgent ? null : (
                      <NodeModeChips
                        mode={node.type === 'agent' ? 'agent' : undefined}
                        nodeType={node.type}
                        onNextPhase={pushNextPhaseToast}
                        onStopPointerDown={stopNodeInput}
                      />
                    )}
                    {isMetaInstruction || isAgent ? null : (
                      <textarea
                        ref={textAreaRef}
                        className="node-prompt-field"
                        value={node.prompt ?? ''}
                        placeholder={`${meta.label} 节点内容...`}
                        onPointerDown={stopNodeInput}
                        onChange={(event) => onPatch(node.id, { prompt: event.target.value })}
                      />
                    )}
                  </>
                ) : null}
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
                          <CanvasSelectShell
                            className="generator-select-shell meta-instruction-image-ratio"
                            title={`图片比例 ${selectedMetaAspectRatio}`}
                            icon={<span className={selectedMetaAspectRatioIcon.className} aria-hidden="true" />}
                            displayValue={selectedMetaAspectRatio}
                            selectValue={selectedMetaAspectRatio}
                            ariaLabel="图片比例"
                            onSelectPointerDown={stopNodeInput}
                            onValueChange={(value) => patchMetaInstructionImageSettings({ aspectRatio: value as CanvasGenerationConfig['aspectRatio'] })}
                            options={fixedAspectRatios.map((ratio) => ({ value: ratio, label: ratio }))}
                          />
                          <CanvasSelectShell
                            className="generator-select-shell meta-instruction-image-size"
                            title={`输出分辨率 ${selectedMetaImageSize} · ${selectedMetaTargetDimensionsLabel}`}
                            icon={<RulerDimensionLine size={14} />}
                            valueClassName="meta-instruction-size-copy"
                            displayValue={(
                              <>
                                <span className="generator-select-value">{selectedMetaImageSize}</span>
                                <small>{selectedMetaCompactDimensionsLabel}</small>
                              </>
                            )}
                            selectValue={selectedMetaImageSize}
                            ariaLabel="图片分辨率"
                            onSelectPointerDown={stopNodeInput}
                            onValueChange={(value) => patchMetaInstructionImageSettings({ imageSize: value as ImageGenerationSize })}
                            options={imageSizes.map((size) => ({ value: size, label: size }))}
                          />
                          <CanvasSelectShell
                            className="generator-select-shell meta-instruction-count"
                            title="生成数量"
                            icon={<Images size={14} />}
                            displayValue={`${selectedMetaBranchCount} 张`}
                            selectValue={String(selectedMetaBranchCount)}
                            ariaLabel="生成数量"
                            onSelectPointerDown={stopNodeInput}
                            onValueChange={(value) => patchMetaInstructionImageSettings({ count: Number(value) })}
                            options={metaInstructionCountOptions.map((count) => ({ value: String(count), label: `${count} 张` }))}
                          />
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
                        lightweight={lightweightCanvasRendering}
                        renderAssetPreview={(assetId, alt) => (
                          <CanvasAssetPreview assetId={assetId} alt={alt} onOpen={onOpenImagePreview} />
                        )}
                        rerunDisabled={!canRerunMetaInstructionBranches}
                        onCopyBranch={(branch) => void copyMetaInstructionBranch(branch)}
                        onRerunBranch={(branchId) => handleMetaInstructionRerun([branchId])}
                        previewAspectRatio={aspectRatioCssValue(selectedMetaAspectRatio)}
                        targetDimensionsLabel={selectedMetaTargetDimensionsLabel}
                      />
                    </section>
                  </>
                ) : null}
                {isAgent && !nodeViewSelectedControls ? (
                  renderAgentControls()
                ) : null}
                {node.type !== 'prompt' && node.type !== 'text' && !isMetaInstruction && !isAgent ? (
                  <span className="free-node-note">当前节点可编排、可连接占位；真实生成能力将在后续阶段接入。</span>
                ) : null}
              </>
            ) : null}
          </NodeControlDock>

          <div className={`canvas-node-footer canvas-node-footer--${canvasStatusClass(node.status)}`}>
            <CanvasNodeStatusDot statusClass={canvasStatusClass(node.status)} />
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
    previous.onCreateCodexImageWorkflow === next.onCreateCodexImageWorkflow &&
    previous.onRerunMetaInstructionBranches === next.onRerunMetaInstructionBranches &&
    previous.onOpenImagePreview === next.onOpenImagePreview &&
    previous.onDownloadImage === next.onDownloadImage &&
    previous.onOpenImageEdit === next.onOpenImageEdit &&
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
