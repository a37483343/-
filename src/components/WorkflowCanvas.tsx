import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignStartHorizontal,
  AlignStartVertical,
  BellRing,
  BookOpen,
  Bot,
  Clipboard,
  Database,
  Download,
  Eye,
  EyeOff,
  ExternalLink,
  FileAudio,
  FileVideo,
  Image as ImageIcon,
  KeyRound,
  Layers3,
  Link2,
  Loader2,
  Maximize2,
  MessageSquare,
  Minus,
  Moon,
  Plus,
  RulerDimensionLine,
  Scissors,
  Send,
  Settings2,
  Images,
  Map as MapIcon,
  PanelRight,
  Pencil,
  Play,
  Square,
  SunMedium,
  TerminalSquare,
  Trash2,
  Type,
  Upload,
  Wifi,
  X,
} from 'lucide-react';
import type { CSSProperties, ChangeEvent, MouseEvent, PointerEvent, ReactNode, RefObject, SetStateAction, WheelEvent } from 'react';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { canConnectPorts, getNodeDefinition, getPortDefinition, PORTS } from '../canvas/nodeRegistry';
import { runCanvasNode } from '../canvas/execution/canvasRunner';
import { appendPromptToNodes, createImageNodeFromAsset } from '../canvas/canvasCommands';
import { buildCanvasSpatialIndex } from '../canvas/canvasSpatialIndex';
import { testImageProvider } from '../services/imageGeneration';
import { callLLM, embedTexts } from '../services/llm';
import type { ImageGenerationSize, LLMMessage, ProviderType } from '../services/llm';
import { getEmbeddingProviderIssue, resolveEmbeddingModel } from '../knowledge-base/knowledgeVectorSearch';
import { createAcceptanceCanvasFixture } from '../knowledge-base/acceptanceFixture';
import { DEFAULT_WORKFLOW_TEMPLATES } from '../knowledge-base/workflowTemplates';
import { useCanvasInteractionLayer } from '../hooks/useCanvasInteractionLayer';
import type { CanvasSnapGuide } from '../hooks/useCanvasInteractionLayer';
import { useAssetReorder } from '../hooks/useAssetReorder';
import { usePointerGlow } from '../hooks/usePointerGlow';
import { providerTypeLabel, PROVIDER_META, useApiStore } from '../store/apiStore';
import { createWorkflowId, useWorkflowStore } from '../store/workflowStore';
import { useToastStore } from '../store/toastStore';
import type {
  CanvasEdgeData,
  CanvasEdgeHandle,
  CanvasNodeData,
  CanvasNodeType,
  CanvasPoint,
  CanvasSize,
  CanvasViewport,
  CanvasImagePreviewSourceState,
  CanvasGenerationHistoryItem,
  ImageProviderConfig,
  RunLogKnowledgeSource,
} from '../types';
import {
  createAssetId,
  deleteImageAssets,
  fileToDataUrl,
  getImageAsset,
  getImageAssetThumbnail,
  readImageDimensions,
  saveImageAsset,
  withImageDimensions,
  type ImageAssetRecord,
} from '../utils/imageAssets';
import { readStorage, writeStorage } from '../utils/storage';
import {
  getLatestSystemAnnouncement,
  SYSTEM_ANNOUNCEMENT_SEEN_KEY,
  subscribeSystemAnnouncementUpdates,
} from '../system-announcements/announcements';
import { GlassButton } from './ui/GlassButton';
import { GlassPanel } from './ui/GlassPanel';
import { KnowledgeBasePanel } from './KnowledgeBasePanel';
import { SystemAnnouncementModal } from './SystemAnnouncementModal';
import {
  AIAssistantSidebar,
  AI_ASSISTANT_COLLAPSED_KEY,
  AI_ASSISTANT_IMAGE_DRAG_TYPE,
  type AssistantImageDragPayload,
} from './AIAssistantSidebar';

const MIN_ZOOM = 0.25;
const MAX_ZOOM = 1.8;
const WHEEL_ZOOM_INTENSITY = 0.0018;
const MAX_WHEEL_DELTA = 120;
const BUTTON_ZOOM_FACTOR = 1.12;
const MINIMAP_MIN_WIDTH = 3200;
const MINIMAP_MIN_HEIGHT = 2200;
const MINIMAP_PADDING = 420;
const SNAP_THRESHOLD_SCREEN = 8;
const SNAP_GRID_SIZE = 32;
const SOURCE_HANDLE_OFFSET = 34;
const TARGET_INPUT_OFFSET = 0;
const DEFAULT_TEST_PROMPT = '你好，请用一句话回复连接成功。';
const IMAGE_MODEL_PATTERN = /(image|gpt-image|imagen|dall-e|midjourney|seedream|gimage|flux)/i;
const KNOWLEDGE_PANEL_OPEN_KEY = 'dark-ai-knowledge-panel-open-v1';
const CANVAS_THEME_MODE_KEY = 'dark-ai-canvas-theme-mode-v1';
const AUTO_IMAGE_PREVIEW_NODE_SIZE: CanvasSize = { width: 760, height: 500 };
const AUTO_IMAGE_PREVIEW_OFFSET_X = 120;
const AUTO_IMAGE_PREVIEW_OFFSET_Y = 48;
const IMAGE_PREVIEW_COLLAPSED_SIZE: CanvasSize = { width: 360, height: 96 };
const IMAGE_FILE_IMPORT_GRID_GAP = 72;
const IMAGE_FILE_IMPORT_GRID_COLUMNS = 3;
type CanvasThemeMode = 'dark' | 'light';

const retrievalModeLabels: Record<RunLogKnowledgeSource['retrievalMode'], string> = {
  vector: '向量',
  keyword: '关键词',
  hybrid: '混合',
  memory: '记忆',
  template: '模板',
  recent: '最近',
  feedback: '反馈',
  unknown: '未知',
};

function formatKnowledgeSourceMeta(source: RunLogKnowledgeSource) {
  return [
    `score ${source.score.toFixed(1)}`,
    typeof source.tokens === 'number' ? `${source.tokens} tokens` : '',
    source.matchedFields?.length ? `matched: ${source.matchedFields.join(', ')}` : '',
  ].filter(Boolean).join(' / ');
}

const typeMeta: Record<CanvasNodeType, { label: string; icon: ReactNode }> = {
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
const providerTypes = Object.keys(PROVIDER_META) as ProviderType[];

const imageModelLabels: Record<string, string> = {
  'gpt-image-2': 'GPT Image 2 / OpenAI',
  'gemini-2.5-flash-image': 'Nano Banana / Gemini 2.5 Flash Image',
  'gemini-3-pro-image-preview': 'Nano Banana Pro / Gemini 3 Pro Image Preview',
};

const textModelOptions: Array<{ label: string; model: string; providerType: ProviderType }> = [
  { label: 'Gemini 3 Pro', model: 'gemini-3-pro-preview', providerType: 'gemini' },
  { label: 'Gemini 3.1 Pro', model: 'gemini-3.1-pro', providerType: 'gemini' },
  { label: 'Gemini 3.0 Pro', model: 'gemini-3.0-pro', providerType: 'gemini' },
  { label: 'GPT-5.2', model: 'gpt-5.2', providerType: 'openai-compatible' },
  { label: 'DeepSeek V3.2', model: 'deepseek-v3.2', providerType: 'deepseek' },
  { label: 'Qwen3 Max', model: 'qwen3-max', providerType: 'qwen' },
  { label: 'Kimi K2.5', model: 'kimi-k2.5', providerType: 'kimi' },
  { label: 'MiniMax M2.5', model: 'MiniMax-M2.5', providerType: 'minimax' },
];

function fullImageModelLabel(model: string) {
  return imageModelLabels[model] ?? model;
}

function shortImageModelLabel(model: string) {
  return fullImageModelLabel(model).split('/')[0].trim();
}

function textModelLabel(model: string) {
  return textModelOptions.find((option) => option.model === model)?.label ?? model;
}

function createTextGenerationConfig(
  providerId = 'openai-main',
  model = 'gpt-5.2',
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

function openExternal(url?: string) {
  const cleanUrl = url?.trim();
  if (cleanUrl) {
    window.open(cleanUrl, '_blank', 'noopener,noreferrer');
  }
}

function estimateImageCredits(config: NonNullable<CanvasNodeData['generationConfig']>) {
  return Math.max(1, Number(config.count) || 1);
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
  if (provider?.type === 'openai' && inputSummary?.images) {
    return 'GPT Image 2 暂不支持参考图输入，请断开参考图或切换 Gemini Image';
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

function isImageGeneratorNode(node: CanvasNodeData) {
  return isModelCallNode(node) && node.generationConfig?.mode === 'image';
}

function imagePreviewSourceStateForNode(node: CanvasNodeData): CanvasImagePreviewSourceState {
  const assetIds = previewAssetIdsForNode(node);
  const expectedCount = Math.max(1, assetIds.length, node.generationConfig?.count ?? 0);
  const failedCount = isNodeError(node.status) && assetIds.length < expectedCount
    ? expectedCount - assetIds.length
    : 0;

  return {
    sourceNodeId: node.id,
    sourceTitle: node.title,
    status: node.status,
    expectedCount,
    completedCount: assetIds.length,
    failedCount,
    isRunning: isNodeRunning(node.status),
    hasError: isNodeError(node.status) || failedCount > 0,
    aspectRatio: node.generationConfig?.aspectRatio ?? node.displayAspectRatio,
  };
}

function mergeImagePreviewSourceStates(
  current: CanvasImagePreviewSourceState | undefined,
  next: CanvasImagePreviewSourceState,
): CanvasImagePreviewSourceState {
  if (!current) {
    return next;
  }
  const isRunning = current.isRunning || next.isRunning;
  const hasError = current.hasError || next.hasError;
  return {
    sourceNodeId: current.sourceNodeId === next.sourceNodeId ? current.sourceNodeId : 'multiple',
    sourceTitle: current.sourceNodeId === next.sourceNodeId ? current.sourceTitle : '多来源生成结果',
    status: isRunning ? 'running' : hasError ? 'error' : next.status,
    expectedCount: current.expectedCount + next.expectedCount,
    completedCount: current.completedCount + next.completedCount,
    failedCount: current.failedCount + next.failedCount,
    isRunning,
    hasError,
    aspectRatio: current.aspectRatio === next.aspectRatio ? current.aspectRatio : undefined,
  };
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
    return 'running';
  }
  if (isNodeError(status)) {
    return 'error';
  }
  return status;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  tone?: 'normal' | 'error';
}

interface SelectionBox {
  start: CanvasPoint;
  current: CanvasPoint;
  startWorld: CanvasPoint;
  currentWorld: CanvasPoint;
  additive: boolean;
}

interface CanvasRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  centerX: number;
  centerY: number;
  width: number;
  height: number;
}

interface MinimapBounds extends CanvasRect {
  viewportLeft: number;
  viewportTop: number;
  viewportWidth: number;
  viewportHeight: number;
}

type SnapGuide = CanvasSnapGuide;

type AlignMode = 'left' | 'centerX' | 'right' | 'top' | 'centerY' | 'bottom' | 'distributeX' | 'distributeY' | 'grid';
type ResizeHandle = 'right' | 'bottom' | 'corner';
type NodeActionType = 'text' | 'image' | 'video' | 'audio' | 'agent';

interface ConnectionActionMenuState {
  x: number;
  y: number;
  world: CanvasPoint;
  fromNodeId: string;
  fromHandle: CanvasEdgeHandle;
  fromPortId: string;
}

type DragState =
  | {
      kind: 'node';
      pointerId: number;
      startX: number;
      startY: number;
      nodeOrigins: Array<{ id: string; x: number; y: number }>;
    }
  | {
      kind: 'pan';
      pointerId: number;
      startX: number;
      startY: number;
      originX: number;
      originY: number;
    }
  | {
      kind: 'select';
      pointerId: number;
      additive: boolean;
    }
  | {
      kind: 'resize';
      pointerId: number;
      nodeId: string;
      handle: ResizeHandle;
      startX: number;
      startY: number;
      originSize: CanvasSize;
    }
  | {
      kind: 'connect';
      pointerId: number;
      fromNodeId: string;
      fromHandle: CanvasEdgeHandle;
      fromPortId: string;
      startWorld: CanvasPoint;
      currentWorld: CanvasPoint;
    };

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

const MAX_NODE_SIZE: CanvasSize = { width: 1400, height: 1200 };

function minSizeForNode(type: CanvasNodeType): CanvasSize {
  if (type === 'api') {
    return { width: 520, height: 420 };
  }
  if (type === 'model-call' || type === 'agent' || type === 'generator') {
    return { width: 420, height: 220 };
  }
  if (type === 'result' || type === 'image') {
    return { width: 360, height: 240 };
  }
  if (type === 'prompt' || type === 'text') {
    return { width: 320, height: 180 };
  }
  return { width: 320, height: 160 };
}

function clampNodeSize(type: CanvasNodeType, size: CanvasSize): CanvasSize {
  const min = minSizeForNode(type);
  return {
    width: Math.round(clamp(size.width, min.width, MAX_NODE_SIZE.width)),
    height: Math.round(clamp(size.height, min.height, MAX_NODE_SIZE.height)),
  };
}

function proportionalResizeSize(type: CanvasNodeType, origin: CanvasSize, dx: number, dy: number) {
  const min = minSizeForNode(type);
  const widthScale = (origin.width + dx) / Math.max(origin.width, 1);
  const heightScale = (origin.height + dy) / Math.max(origin.height, 1);
  const dominantScale = Math.abs(widthScale - 1) >= Math.abs(heightScale - 1) ? widthScale : heightScale;
  const minScale = Math.max(min.width / origin.width, min.height / origin.height);
  const maxScale = Math.min(MAX_NODE_SIZE.width / origin.width, MAX_NODE_SIZE.height / origin.height);
  const scale = clamp(dominantScale, minScale, maxScale);

  return {
    width: Math.round(origin.width * scale),
    height: Math.round(origin.height * scale),
  };
}

function imageNodeSizeForAspectRatio(origin: CanvasSize, ratio: number) {
  if (!Number.isFinite(ratio) || ratio <= 0) {
    return origin;
  }

  const min = minSizeForNode('image');
  let width = clamp(origin.width, min.width, MAX_NODE_SIZE.width);
  let height = width / ratio;

  if (height < min.height) {
    height = min.height;
    width = height * ratio;
  }
  if (height > MAX_NODE_SIZE.height) {
    height = MAX_NODE_SIZE.height;
    width = height * ratio;
  }
  if (width < min.width) {
    width = min.width;
    height = width / ratio;
  }
  if (width > MAX_NODE_SIZE.width) {
    width = MAX_NODE_SIZE.width;
    height = width / ratio;
  }

  return {
    width: Math.round(width),
    height: Math.round(height),
  };
}

function sameCanvasSize(first: CanvasSize, second: CanvasSize) {
  return first.width === second.width && first.height === second.height;
}

function screenToWorld(point: CanvasPoint, viewport: { x: number; y: number; zoom: number }) {
  const zoom = Math.max(viewport.zoom, MIN_ZOOM);
  return {
    x: Math.round((point.x - viewport.x) / zoom),
    y: Math.round((point.y - viewport.y) / zoom),
  };
}

function normalizeViewport(viewport: CanvasViewport): CanvasViewport {
  return {
    x: Math.round(viewport.x),
    y: Math.round(viewport.y),
    zoom: Number(clamp(viewport.zoom, MIN_ZOOM, MAX_ZOOM).toFixed(3)),
  };
}

function sameViewport(a: CanvasViewport, b: CanvasViewport) {
  return a.x === b.x && a.y === b.y && a.zoom === b.zoom;
}

function normalizeWheelDelta(event: WheelEvent<HTMLDivElement>) {
  const modeScale = event.deltaMode === 1
    ? 16
    : event.deltaMode === 2
      ? window.innerHeight
      : 1;
  return clamp(event.deltaY * modeScale, -MAX_WHEEL_DELTA, MAX_WHEEL_DELTA);
}

function viewportZoomedAroundPoint(
  viewport: CanvasViewport,
  nextZoom: number,
  screenPoint: CanvasPoint,
) {
  const zoom = Number(clamp(nextZoom, MIN_ZOOM, MAX_ZOOM).toFixed(3));
  const currentZoom = Math.max(viewport.zoom, MIN_ZOOM);
  const worldX = (screenPoint.x - viewport.x) / currentZoom;
  const worldY = (screenPoint.y - viewport.y) / currentZoom;

  return normalizeViewport({
    x: Math.round(screenPoint.x - worldX * zoom),
    y: Math.round(screenPoint.y - worldY * zoom),
    zoom,
  });
}

function isInteractiveTarget(target: EventTarget) {
  return Boolean(
    (target as HTMLElement).closest('button, input, select, textarea, a, .canvas-float, .canvas-menu, .connection-handle'),
  );
}

function isEditableShortcutTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  return Boolean(target.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]')) ||
    target.isContentEditable;
}

function useStableEvent<T extends (...args: any[]) => unknown>(handler: T): T {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;
  return useCallback(((...args: Parameters<T>) => handlerRef.current(...args)) as T, []);
}

function useLatestRef<T>(value: T) {
  const valueRef = useRef(value);
  valueRef.current = value;
  return valueRef;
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

function uniqueAssetIds(assetIds: Array<string | undefined>) {
  return Array.from(new Set(assetIds.filter(Boolean) as string[]));
}

function orderedAssetIds(assetIds: Array<string | undefined>, preferredOrder?: string[]) {
  const uniqueIds = uniqueAssetIds(assetIds);
  if (!preferredOrder?.length) {
    return uniqueIds;
  }

  const available = new Set(uniqueIds);
  return uniqueAssetIds([
    ...preferredOrder.filter((assetId) => available.has(assetId)),
    ...uniqueIds,
  ]);
}

function sameImagePreviewSourceState(a?: CanvasImagePreviewSourceState, b?: CanvasImagePreviewSourceState) {
  return a === b || Boolean(a && b &&
    a.sourceNodeId === b.sourceNodeId &&
    a.sourceTitle === b.sourceTitle &&
    a.status === b.status &&
    a.expectedCount === b.expectedCount &&
    a.completedCount === b.completedCount &&
    a.failedCount === b.failedCount &&
    a.isRunning === b.isRunning &&
    a.hasError === b.hasError &&
    a.aspectRatio === b.aspectRatio);
}

function useCanvasKeyboardShortcuts({
  canvasRef,
  deleteSelectedCanvasItems,
  pasteImageFromClipboard,
}: {
  canvasRef: RefObject<HTMLDivElement | null>;
  deleteSelectedCanvasItems: () => void | Promise<void>;
  pasteImageFromClipboard: (event: ClipboardEvent) => void;
}) {
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (isEditableShortcutTarget(event.target)) {
        return;
      }
      if (event.key !== 'Delete' && event.key !== 'Backspace') {
        return;
      }
      event.preventDefault();
      void deleteSelectedCanvasItems();
    }

    function handlePaste(event: ClipboardEvent) {
      if (!canvasRef.current) {
        return;
      }
      pasteImageFromClipboard(event);
    }

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('paste', handlePaste);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('paste', handlePaste);
    };
  }, [canvasRef, deleteSelectedCanvasItems, pasteImageFromClipboard]);
}

function textModelWarning(model: string) {
  return IMAGE_MODEL_PATTERN.test(model)
    ? '当前选择的是图片生成模型，不适合用于临时对话。文本测试请换成 gemini-2.5-flash、gemini-2.5-pro、deepseek-chat 或其他聊天模型。'
    : undefined;
}

async function fileToAsset(file: File): Promise<ImageAssetRecord> {
  const dataUrl = await fileToDataUrl(file);
  const dimensions = await readImageDimensions(dataUrl);
  return {
    id: createAssetId('asset'),
    name: file.name || 'uploaded-image',
    mimeType: file.type || 'image/png',
    dataUrl,
    createdAt: new Date().toISOString(),
    ...dimensions,
  };
}

function imageAssetExtension(asset: ImageAssetRecord) {
  const mime = asset.mimeType?.toLowerCase() ?? '';
  if (mime.includes('jpeg') || mime.includes('jpg')) {
    return 'jpg';
  }
  if (mime.includes('webp')) {
    return 'webp';
  }
  if (mime.includes('gif')) {
    return 'gif';
  }
  return 'png';
}

function safeDownloadName(value: string, fallback: string) {
  const clean = value
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
  return clean || fallback;
}

function imageDownloadName(asset: ImageAssetRecord, title: string) {
  const rawName = safeDownloadName(asset.name || title || 'image', 'image');
  if (/\.[a-z0-9]{2,5}$/i.test(rawName)) {
    return rawName;
  }
  return `${rawName}.${imageAssetExtension(asset)}`;
}

function assetIdsForNode(node?: CanvasNodeData) {
  if (!node) {
    return [];
  }
  return [
    node.assetId,
    ...(node.outputAssetIds ?? []),
    ...(node.generationHistory ?? []).map((item) => item.assetId),
  ];
}

function previewAssetIdsForNode(node?: CanvasNodeData) {
  if (!node) {
    return [];
  }
  return uniqueAssetIds([
    node.assetId,
    ...(node.outputAssetIds ?? []),
  ]);
}

function isImagePreviewHidden(node?: CanvasNodeData) {
  return node?.imagePreviewMode === 'hidden';
}

function isImagePreviewCollapsed(node?: CanvasNodeData) {
  return node?.imagePreviewMode === 'collapsed';
}

function expandedImagePreviewMode(node: CanvasNodeData): Exclude<NonNullable<CanvasNodeData['imagePreviewMode']>, 'collapsed'> {
  if (node.imagePreviewMode === 'collapsed') {
    return node.expandedImagePreviewMode ?? 'thumbnail';
  }
  return node.imagePreviewMode === 'hidden' ? 'hidden' : 'thumbnail';
}

function collapseImagePreviewPatch(node: CanvasNodeData): Partial<CanvasNodeData> {
  return {
    imagePreviewMode: 'collapsed',
    expandedImagePreviewMode: expandedImagePreviewMode(node),
    expandedImagePreviewSize: isImagePreviewCollapsed(node)
      ? node.expandedImagePreviewSize ?? IMAGE_PREVIEW_COLLAPSED_SIZE
      : node.size,
    size: IMAGE_PREVIEW_COLLAPSED_SIZE,
  };
}

function restoreImagePreviewPatch(
  node: CanvasNodeData,
  mode: Exclude<NonNullable<CanvasNodeData['imagePreviewMode']>, 'collapsed'>,
): Partial<CanvasNodeData> {
  const patch: Partial<CanvasNodeData> = {
    imagePreviewMode: mode,
    expandedImagePreviewMode: undefined,
    expandedImagePreviewSize: undefined,
  };
  if (isImagePreviewCollapsed(node) && node.expandedImagePreviewSize) {
    patch.size = node.expandedImagePreviewSize;
  }
  return patch;
}

function canToggleImagePreviewMode(node: CanvasNodeData) {
  return previewAssetIdsForNode(node).length > 0;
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
  if (node.displayAspectRatio) {
    return aspectRatioCssValue(node.displayAspectRatio);
  }

  if (isGenerator && node.generationConfig?.mode === 'image') {
    return aspectRatioCssValue(node.generationConfig.aspectRatio);
  }

  if (isResult && node.size.width > 0 && node.size.height > 0) {
    return `${node.size.width} / ${node.size.height}`;
  }

  return undefined;
}

function stopNodeInput(event: PointerEvent<HTMLElement>) {
  event.stopPropagation();
}

function nodeHandlePoint(node: CanvasNodeData, handle: CanvasEdgeHandle): CanvasPoint {
  const centerY = node.position.y + node.size.height / 2;
  if (handle === 'input') {
    return { x: node.position.x - TARGET_INPUT_OFFSET, y: centerY };
  }
  if (handle === 'left') {
    return { x: node.position.x - SOURCE_HANDLE_OFFSET, y: centerY };
  }
  if (handle === 'right') {
    return { x: node.position.x + node.size.width + SOURCE_HANDLE_OFFSET, y: centerY };
  }
  return { x: node.position.x + node.size.width, y: centerY };
}

function edgePath(from: CanvasPoint, to: CanvasPoint) {
  const distance = Math.max(80, Math.abs(to.x - from.x) * 0.48);
  return `M ${from.x} ${from.y} C ${from.x + distance} ${from.y}, ${to.x - distance} ${to.y}, ${to.x} ${to.y}`;
}

function sourcePortForNode(node: CanvasNodeData) {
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

function generatorInputPortForSource(node: CanvasNodeData) {
  const sourcePort = sourcePortForNode(node);
  const sourcePortType = sourcePort ? getPortDefinition(node, sourcePort, 'output')?.type : undefined;
  if (sourcePortType === 'text') {
    return PORTS.generatorPromptIn;
  }
  if (sourcePortType === 'image') {
    return PORTS.generatorReferencesIn;
  }
  return undefined;
}

function compatibleInputPortForTarget(fromNode: CanvasNodeData, fromPortId: string, toNode: CanvasNodeData) {
  const fromPort = getPortDefinition(fromNode, fromPortId, 'output');
  if (!fromPort) {
    return undefined;
  }

  const preferredModelInput = isModelCallNode(toNode) ? generatorInputPortForSource(fromNode) : undefined;
  if (preferredModelInput && canConnectPorts(fromNode, fromPortId, toNode, preferredModelInput)) {
    return preferredModelInput;
  }

  return getNodeDefinition(toNode.type).ports.find((port) => (
    port.direction === 'input' &&
    port.type === fromPort.type &&
    canConnectPorts(fromNode, fromPortId, toNode, port.id)
  ))?.id;
}

function nodeRect(node: Pick<CanvasNodeData, 'position' | 'size'>): CanvasRect {
  const left = node.position.x;
  const top = node.position.y;
  const width = node.size.width;
  const height = node.size.height;
  const right = left + width;
  const bottom = top + height;
  return {
    left,
    top,
    right,
    bottom,
    centerX: left + width / 2,
    centerY: top + height / 2,
    width,
    height,
  };
}

function canvasRectsOverlap(a: CanvasRect, b: CanvasRect, padding = 0) {
  return a.left < b.right + padding &&
    a.right > b.left - padding &&
    a.top < b.bottom + padding &&
    a.bottom > b.top - padding;
}

function autoImagePreviewPosition(sourceNode: CanvasNodeData, nodes: CanvasNodeData[]): CanvasPoint {
  const baseX = sourceNode.position.x + sourceNode.size.width + AUTO_IMAGE_PREVIEW_OFFSET_X;
  const baseY = sourceNode.position.y;
  const columnStep = AUTO_IMAGE_PREVIEW_NODE_SIZE.width + AUTO_IMAGE_PREVIEW_OFFSET_X;
  const rowStep = AUTO_IMAGE_PREVIEW_NODE_SIZE.height + AUTO_IMAGE_PREVIEW_OFFSET_Y;
  const occupiedRects = nodes
    .filter((node) => node.id !== sourceNode.id)
    .map(nodeRect);

  for (let column = 0; column < 4; column += 1) {
    for (let row = 0; row < 18; row += 1) {
      const position = {
        x: baseX + column * columnStep,
        y: baseY + row * rowStep,
      };
      const candidate = nodeRect({ position, size: AUTO_IMAGE_PREVIEW_NODE_SIZE });
      if (!occupiedRects.some((rect) => canvasRectsOverlap(candidate, rect, 28))) {
        return position;
      }
    }
  }

  return {
    x: baseX,
    y: baseY + occupiedRects.length * AUTO_IMAGE_PREVIEW_OFFSET_Y,
  };
}

function boundsForRects(rects: CanvasRect[]): CanvasRect | undefined {
  if (!rects.length) {
    return undefined;
  }
  const left = Math.min(...rects.map((rect) => rect.left));
  const top = Math.min(...rects.map((rect) => rect.top));
  const right = Math.max(...rects.map((rect) => rect.right));
  const bottom = Math.max(...rects.map((rect) => rect.bottom));
  const width = right - left;
  const height = bottom - top;
  return {
    left,
    top,
    right,
    bottom,
    centerX: left + width / 2,
    centerY: top + height / 2,
    width,
    height,
  };
}

function translateRect(rect: CanvasRect, dx: number, dy: number): CanvasRect {
  return {
    ...rect,
    left: rect.left + dx,
    top: rect.top + dy,
    right: rect.right + dx,
    bottom: rect.bottom + dy,
    centerX: rect.centerX + dx,
    centerY: rect.centerY + dy,
  };
}

function boundsForNodes(nodes: CanvasNodeData[]) {
  return boundsForRects(nodes.map(nodeRect));
}

function minimapBoundsForCanvas(
  nodes: CanvasNodeData[],
  viewport: CanvasViewport,
  canvasSize: { width: number; height: number },
): MinimapBounds {
  const viewportWidth = canvasSize.width / viewport.zoom;
  const viewportHeight = canvasSize.height / viewport.zoom;
  const viewportLeft = -viewport.x / viewport.zoom;
  const viewportTop = -viewport.y / viewport.zoom;
  const viewportRect: CanvasRect = {
    left: viewportLeft,
    top: viewportTop,
    right: viewportLeft + viewportWidth,
    bottom: viewportTop + viewportHeight,
    centerX: viewportLeft + viewportWidth / 2,
    centerY: viewportTop + viewportHeight / 2,
    width: viewportWidth,
    height: viewportHeight,
  };
  const contentBounds = boundsForRects([viewportRect, ...nodes.map(nodeRect)]) ?? viewportRect;
  const width = Math.max(MINIMAP_MIN_WIDTH, contentBounds.width + MINIMAP_PADDING * 2);
  const height = Math.max(MINIMAP_MIN_HEIGHT, contentBounds.height + MINIMAP_PADDING * 2);
  const centerX = contentBounds.centerX;
  const centerY = contentBounds.centerY;
  const left = centerX - width / 2;
  const top = centerY - height / 2;

  return {
    left,
    top,
    right: left + width,
    bottom: top + height,
    centerX,
    centerY,
    width,
    height,
    viewportLeft,
    viewportTop,
    viewportWidth,
    viewportHeight,
  };
}

function minimapViewportStyle(bounds: MinimapBounds): CSSProperties {
  const left = ((bounds.viewportLeft - bounds.left) / bounds.width) * 100;
  const top = ((bounds.viewportTop - bounds.top) / bounds.height) * 100;
  const right = left + (bounds.viewportWidth / bounds.width) * 100;
  const bottom = top + (bounds.viewportHeight / bounds.height) * 100;
  const clippedLeft = clamp(left, 0, 100);
  const clippedTop = clamp(top, 0, 100);
  const clippedRight = clamp(right, 0, 100);
  const clippedBottom = clamp(bottom, 0, 100);

  return {
    left: `${clippedLeft}%`,
    top: `${clippedTop}%`,
    width: `${Math.max(0, clippedRight - clippedLeft)}%`,
    height: `${Math.max(0, clippedBottom - clippedTop)}%`,
  };
}

function boundsForDraggedNodes(
  origins: Array<{ id: string; x: number; y: number }>,
  nodes: CanvasNodeData[],
) {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  return boundsForRects(
    origins.flatMap((origin) => {
      const node = byId.get(origin.id);
      if (!node) {
        return [];
      }
      return nodeRect({ position: { x: origin.x, y: origin.y }, size: node.size });
    }),
  );
}

function axisSnapMatch(
  movingRect: CanvasRect,
  staticNodes: CanvasNodeData[],
  axis: 'x' | 'y',
  threshold: number,
) {
  const movingPoints = axis === 'x'
    ? [movingRect.left, movingRect.centerX, movingRect.right]
    : [movingRect.top, movingRect.centerY, movingRect.bottom];
  let best:
    | {
        distance: number;
        delta: number;
        coordinate: number;
        staticRect: CanvasRect;
      }
    | undefined;

  staticNodes.forEach((node) => {
    const staticRect = nodeRect(node);
    const staticPoints = axis === 'x'
      ? [staticRect.left, staticRect.centerX, staticRect.right]
      : [staticRect.top, staticRect.centerY, staticRect.bottom];

    movingPoints.forEach((movingPoint) => {
      staticPoints.forEach((staticPoint) => {
        const delta = staticPoint - movingPoint;
        const distance = Math.abs(delta);
        if (distance <= threshold && (!best || distance < best.distance)) {
          best = { distance, delta, coordinate: staticPoint, staticRect };
        }
      });
    });
  });

  return best;
}

function gridSnapMatch(
  movingRect: CanvasRect,
  axis: 'x' | 'y',
  threshold: number,
  gridSize = SNAP_GRID_SIZE,
) {
  const movingPoints = axis === 'x'
    ? [movingRect.left, movingRect.centerX, movingRect.right]
    : [movingRect.top, movingRect.centerY, movingRect.bottom];
  let best:
    | {
        distance: number;
        delta: number;
        coordinate: number;
      }
    | undefined;

  movingPoints.forEach((movingPoint) => {
    const coordinate = Math.round(movingPoint / gridSize) * gridSize;
    const delta = coordinate - movingPoint;
    const distance = Math.abs(delta);
    if (distance <= threshold && (!best || distance < best.distance)) {
      best = { distance, delta, coordinate };
    }
  });

  return best;
}

function snapDragToNodes(
  draggedOrigins: Array<{ id: string; x: number; y: number }>,
  nodes: CanvasNodeData[],
  dx: number,
  dy: number,
  zoom: number,
  spatialIndex?: { queryNear: (rect: CanvasRect, radius: number) => CanvasNodeData[] },
) {
  const originBounds = boundsForDraggedNodes(draggedOrigins, nodes);
  if (!originBounds) {
    return { dx, dy, guides: [] as SnapGuide[] };
  }

  const draggedIds = new Set(draggedOrigins.map((origin) => origin.id));
  const threshold = SNAP_THRESHOLD_SCREEN / zoom;
  const movingRect = translateRect(originBounds, dx, dy);
  const staticNodes = (spatialIndex ? spatialIndex.queryNear(movingRect, threshold + 120) : nodes)
    .filter((node) => !draggedIds.has(node.id));
  const xNodeMatch = axisSnapMatch(movingRect, staticNodes, 'x', threshold);
  const yNodeMatch = axisSnapMatch(movingRect, staticNodes, 'y', threshold);
  const xGridMatch = gridSnapMatch(movingRect, 'x', threshold);
  const yGridMatch = gridSnapMatch(movingRect, 'y', threshold);
  const xMatch = xNodeMatch && (!xGridMatch || xNodeMatch.distance <= xGridMatch.distance)
    ? { ...xNodeMatch, kind: 'node' as const }
    : xGridMatch
      ? { ...xGridMatch, kind: 'grid' as const }
      : undefined;
  const yMatch = yNodeMatch && (!yGridMatch || yNodeMatch.distance <= yGridMatch.distance)
    ? { ...yNodeMatch, kind: 'node' as const }
    : yGridMatch
      ? { ...yGridMatch, kind: 'grid' as const }
      : undefined;
  const snappedDx = dx + (xMatch?.delta ?? 0);
  const snappedDy = dy + (yMatch?.delta ?? 0);
  const snappedRect = translateRect(originBounds, snappedDx, snappedDy);
  const guides: SnapGuide[] = [];

  if (xMatch) {
    guides.push({
      axis: 'vertical',
      x: xMatch.coordinate,
      from: xMatch.kind === 'node' ? Math.min(snappedRect.top, xMatch.staticRect.top) : snappedRect.top - 48,
      to: xMatch.kind === 'node' ? Math.max(snappedRect.bottom, xMatch.staticRect.bottom) : snappedRect.bottom + 48,
    });
  }
  if (yMatch) {
    guides.push({
      axis: 'horizontal',
      y: yMatch.coordinate,
      from: yMatch.kind === 'node' ? Math.min(snappedRect.left, yMatch.staticRect.left) : snappedRect.left - 48,
      to: yMatch.kind === 'node' ? Math.max(snappedRect.right, yMatch.staticRect.right) : snappedRect.right + 48,
    });
  }

  return { dx: snappedDx, dy: snappedDy, guides };
}

function isNodeInsideBox(node: CanvasNodeData, box: SelectionBox) {
  const left = Math.min(box.startWorld.x, box.currentWorld.x);
  const right = Math.max(box.startWorld.x, box.currentWorld.x);
  const top = Math.min(box.startWorld.y, box.currentWorld.y);
  const bottom = Math.max(box.startWorld.y, box.currentWorld.y);
  const nodeRight = node.position.x + node.size.width;
  const nodeBottom = node.position.y + node.size.height;
  return node.position.x <= right && nodeRight >= left && node.position.y <= bottom && nodeBottom >= top;
}

function MenuItem({ children, icon, onClick }: { children: ReactNode; icon: ReactNode; onClick: () => void }) {
  return (
    <button className="canvas-menu-item" type="button" onClick={onClick}>
      {icon}
      <span>{children}</span>
    </button>
  );
}

const connectionActionItems: Array<{
  type: NodeActionType;
  title: string;
  subtitle: string;
  icon: ReactNode;
}> = [
  { type: 'text', title: '文本', subtitle: '脚本、广告词、品牌文案', icon: <Type size={19} /> },
  { type: 'image', title: '图片', subtitle: '生成图像或参考图延展', icon: <ImageIcon size={19} /> },
  { type: 'video', title: '视频', subtitle: '视频提示词与占位节点', icon: <FileVideo size={19} /> },
  { type: 'audio', title: '音频', subtitle: '音频生成占位节点', icon: <FileAudio size={19} /> },
  { type: 'agent', title: '脚本 / Agent', subtitle: '检索知识库并执行任务', icon: <Bot size={19} /> },
];

function ConnectionActionMenu({
  state,
  onSelect,
  onClose,
}: {
  state: ConnectionActionMenuState;
  onSelect: (type: NodeActionType) => void;
  onClose: () => void;
}) {
  return (
    <GlassPanel className="canvas-menu connection-action-menu" style={{ left: state.x, top: state.y }}>
      <div className="connection-action-menu__header">
        <strong>引用该节点生成</strong>
        <button className="icon-button" type="button" title="关闭" onClick={onClose}>
          <X size={14} />
        </button>
      </div>
      <div className="connection-action-menu__list">
        {connectionActionItems.map((item) => (
          <button
            className="connection-action-item"
            type="button"
            key={item.type}
            onClick={() => onSelect(item.type)}
          >
            <span className="connection-action-item__icon">{item.icon}</span>
            <span>
              <strong>{item.title}</strong>
              <small>{item.subtitle}</small>
            </span>
          </button>
        ))}
      </div>
    </GlassPanel>
  );
}

function CanvasAssetPreview({
  assetId,
  alt,
  onOpen,
  onAssetReady,
  renderMode = 'preview',
}: {
  assetId?: string;
  alt: string;
  onOpen?: (assetId: string, title: string) => void;
  onAssetReady?: (asset: ImageAssetRecord) => void;
  renderMode?: 'preview' | 'full';
}) {
  const [asset, setAsset] = useState<ImageAssetRecord | undefined>();
  const lastOpenPointerDownRef = useRef(0);

  useEffect(() => {
    let mounted = true;
    const request = renderMode === 'full'
      ? getImageAsset(assetId)
      : getImageAssetThumbnail(assetId);
    request
      .then((record) => {
        if (mounted) {
          setAsset(record);
        }
      })
      .catch(() => {
        if (mounted) {
          setAsset(undefined);
        }
      });
    return () => {
      mounted = false;
    };
  }, [assetId, renderMode]);

  useEffect(() => {
    if (asset?.width && asset.height) {
      onAssetReady?.(asset);
    }
  }, [asset, onAssetReady]);

  if (!asset) {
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
      src={asset.dataUrl}
      alt={alt}
      draggable={false}
      title={onOpen ? '双击放大预览' : undefined}
      onLoad={(event) => {
        reportAssetReady(event.currentTarget.naturalWidth, event.currentTarget.naturalHeight);
      }}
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
        if (!onOpen || event.detail < 2) {
          return;
        }
        event.stopPropagation();
        openPreview();
      }}
      onDoubleClick={(event) => {
        if (!onOpen) {
          return;
        }
        event.preventDefault();
        event.stopPropagation();
        openPreview();
      }}
    />
  );
}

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
  const countLabel = assetIds.length > 1 ? `${assetIds.length} 张图片` : '1 张图片';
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
        <Layers3 size={18} />
      </span>
      <span className="collapsed-image-preview__copy">
        <strong>{node.title || '图片预览'}</strong>
        <span>{countLabel}</span>
        <small>{stateLabel}</small>
      </span>
    </div>
  );
}

function ResultImagePreview({
  node,
  inputPreviewAssetIds,
  inputPreviewSourceState,
  onOpen,
  onDownload,
  onAssetReady,
  style,
}: {
  node: CanvasNodeData;
  inputPreviewAssetIds?: string[];
  inputPreviewSourceState?: CanvasImagePreviewSourceState;
  onOpen: (assetId: string, title: string) => void;
  onDownload: (assetId: string, title: string) => void;
  onAssetReady?: (asset: ImageAssetRecord) => void;
  style?: CSSProperties;
}) {
  const assetIds = uniqueAssetIds([...(inputPreviewAssetIds ?? []), ...previewAssetIdsForNode(node)]);
  const primaryAssetId = assetIds[0];
  if (isImagePreviewCollapsed(node)) {
    return (
      <div className="node-preview-stage image-preview-node-stage is-collapsed-preview" style={style}>
        <CollapsedImagePreviewCard
          node={node}
          assetIds={assetIds}
          sourceState={inputPreviewSourceState}
          onOpen={onOpen}
        />
      </div>
    );
  }
  if (isImagePreviewHidden(node) && assetIds.length) {
    return (
      <div className="node-preview-stage image-preview-node-stage is-hidden-preview" style={style}>
        <HiddenImagePreviewPlaceholder node={node} assetIds={assetIds} onOpen={onOpen} />
      </div>
    );
  }

  const nodeRunState = isNodeRunning(node.status) || isNodeError(node.status)
    ? {
      sourceNodeId: node.id,
      sourceTitle: node.title,
      status: node.status,
      expectedCount: Math.max(1, inputPreviewSourceState?.expectedCount ?? 0, assetIds.length),
      completedCount: assetIds.length,
      failedCount: isNodeError(node.status)
        ? Math.max(1, (inputPreviewSourceState?.expectedCount ?? 1) - assetIds.length)
        : 0,
      isRunning: isNodeRunning(node.status),
      hasError: isNodeError(node.status),
      aspectRatio: node.displayAspectRatio,
    } satisfies CanvasImagePreviewSourceState
    : undefined;
  const sourceState = inputPreviewSourceState
    ? {
      ...inputPreviewSourceState,
      status: nodeRunState?.isRunning ? 'running' : nodeRunState?.hasError ? 'error' : inputPreviewSourceState.status,
      isRunning: inputPreviewSourceState.isRunning || Boolean(nodeRunState?.isRunning),
      hasError: inputPreviewSourceState.hasError || Boolean(nodeRunState?.hasError),
      failedCount: nodeRunState?.hasError
        ? Math.max(inputPreviewSourceState.failedCount, nodeRunState.failedCount)
        : inputPreviewSourceState.failedCount,
    } satisfies CanvasImagePreviewSourceState
    : nodeRunState;
  const expectedCount = Math.max(sourceState?.expectedCount ?? 0, assetIds.length);
  const failedCount = sourceState?.failedCount ?? 0;
  const pendingCount = sourceState?.isRunning
    ? Math.max(0, expectedCount - assetIds.length - failedCount)
    : 0;
  const visibleSlotCount = Math.max(1, assetIds.length + pendingCount + failedCount);
  const columnCount = Math.min(3, Math.max(1, visibleSlotCount));
  const rowCount = Math.max(1, Math.ceil(visibleSlotCount / columnCount));
  const previewAspectRatio = aspectRatioCssValue(sourceState?.aspectRatio ?? node.displayAspectRatio);
  const galleryStyle = {
    '--image-preview-columns': String(columnCount),
    '--image-preview-rows': String(rowCount),
    ...(previewAspectRatio ? { '--image-preview-tile-aspect-ratio': previewAspectRatio } : {}),
  } as CSSProperties;
  const isGenerating = Boolean(sourceState?.isRunning);
  const progressLabel = sourceState
    ? `${isGenerating ? '生成中' : sourceState.hasError ? '生成异常' : assetIds.length ? '已完成' : '等待生成'} ${assetIds.length}/${Math.max(1, expectedCount)}`
    : assetIds.length ? `${assetIds.length} 张` : '未连接';
  const footerLabel = assetIds.length
    ? [`${assetIds.length} 张图片`, isGenerating ? progressLabel : '双击查看真实分辨率'].join(' · ')
    : sourceState
      ? `${progressLabel}${failedCount ? ` · ${failedCount} 张失败` : ''}`
      : '等待连接生成节点输出。';
  const pendingSlots = Array.from({ length: pendingCount }, (_, index) => assetIds.length + index + 1);
  const failedSlots = Array.from({ length: failedCount }, (_, index) => assetIds.length + pendingCount + index + 1);
  const stageClassName = [
    'node-preview-stage',
    'image-preview-node-stage',
    assetIds.length ? 'has-assets' : 'is-empty',
    visibleSlotCount > 1 ? 'is-gallery' : 'is-single',
    isGenerating ? 'is-generating' : '',
    failedCount ? 'has-failures' : '',
  ].filter(Boolean).join(' ');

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
          <Loader2 size={16} />
          <strong>生成中</strong>
          <span>{slot}/{Math.max(1, expectedCount)}</span>
        </div>
      </div>
    );
  }

  function renderFailedTile(slot: number) {
    return (
      <div className="image-preview-node-tile image-preview-node-tile--failed" key={`failed-${slot}`} aria-label={`第 ${slot} 张生成失败`}>
        <X size={18} />
        <strong>生成失败</strong>
        <span>{slot}/{Math.max(1, expectedCount)}</span>
      </div>
    );
  }

  return (
    <div className={stageClassName} style={style} onDoubleClick={assetIds.length ? undefined : (event) => event.stopPropagation()}>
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
            {isGenerating ? <Loader2 size={28} /> : <ImageIcon size={28} />}
            <span>{isGenerating ? '图片生成中' : '等待生成节点图片输出'}</span>
          </div>
        )}
      </div>
      <div className="image-preview-node-stage__footer">
        <span title={footerLabel}>{footerLabel}</span>
        {primaryAssetId ? (
          <button
            className="image-node-download"
            type="button"
            title="下载第一张图片"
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
}

function NodeConnectionHandles({
  node,
  selected,
  onConnectStart,
}: {
  node: CanvasNodeData;
  selected: boolean;
  onConnectStart: (event: PointerEvent<HTMLButtonElement>, node: CanvasNodeData, handle: CanvasEdgeHandle) => void;
}) {
  if (!selected || !sourcePortForNode(node)) {
    return null;
  }

  return (
    <>
      <button
        className="connection-handle connection-handle--left"
        type="button"
        data-connect-source={node.id}
        title="从左侧拖拽连接下一步"
        onPointerDown={(event) => onConnectStart(event, node, 'left')}
      >
        <Plus size={18} />
      </button>
      <button
        className="connection-handle connection-handle--right"
        type="button"
        data-connect-source={node.id}
        title="从右侧拖拽连接下一步"
        onPointerDown={(event) => onConnectStart(event, node, 'right')}
      >
        <Plus size={18} />
      </button>
    </>
  );
}

function GenerationProgressOverlay() {
  return (
    <div className="node-generation-progress" aria-live="polite">
      <div className="node-generation-progress__mark">
        <Loader2 className="is-spinning" size={20} />
      </div>
      <div className="node-generation-progress__copy">
        <strong>正在生成图片</strong>
        <span>模型请求处理中，请保持节点打开</span>
      </div>
      <div className="node-generation-progress__bar" role="progressbar" aria-label="图片生成进度">
        <span />
      </div>
    </div>
  );
}

function NodePreviewStage({
  node,
  meta,
  isResult,
  isGenerator,
  inputPreviewAssetIds,
  inputPreviewSourceState,
  onOpenImagePreview,
  onDownloadImage,
  onImageAspectRatio,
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

  function handleAssetReady(asset: ImageAssetRecord) {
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
  }

  if (isResult) {
    return (
      <ResultImagePreview
        node={node}
        inputPreviewAssetIds={inputPreviewAssetIds}
        inputPreviewSourceState={inputPreviewSourceState}
        onOpen={onOpenImagePreview}
        onDownload={onDownloadImage}
        onAssetReady={handleAssetReady}
        style={previewStyle}
      />
    );
  }

  if (isGenerator && previewAssetId) {
    if (isImagePreviewCollapsed(node)) {
      return (
        <div className={`node-preview-stage node-preview-stage--image node-preview-stage--generated is-collapsed-preview ${showGenerationProgress ? 'node-preview-stage--progressing' : ''}`} style={previewStyle}>
          <CollapsedImagePreviewCard node={node} assetIds={previewAssetIdsForNode(node)} onOpen={onOpenImagePreview} />
          {showGenerationProgress ? <GenerationProgressOverlay /> : null}
        </div>
      );
    }
    if (isImagePreviewHidden(node)) {
      return (
        <div className={`node-preview-stage node-preview-stage--image node-preview-stage--generated ${showGenerationProgress ? 'node-preview-stage--progressing' : ''}`} style={previewStyle}>
          <HiddenImagePreviewPlaceholder node={node} assetIds={previewAssetIdsForNode(node)} onOpen={onOpenImagePreview} />
          {showGenerationProgress ? <GenerationProgressOverlay /> : null}
        </div>
      );
    }

    return (
      <div className={`node-preview-stage node-preview-stage--image node-preview-stage--generated ${showGenerationProgress ? 'node-preview-stage--progressing' : ''}`} style={previewStyle}>
        <CanvasAssetPreview assetId={previewAssetId} alt={node.title} onOpen={onOpenImagePreview} onAssetReady={handleAssetReady} />
        {showGenerationProgress ? <GenerationProgressOverlay /> : null}
      </div>
    );
  }

  return (
    <div className={previewClassName} style={previewStyle}>
      <span className="node-preview-stage__icon">{fallbackIcon}</span>
      <span>{isGenerator ? '生成预览区域' : meta.label}</span>
      {showGenerationProgress ? <GenerationProgressOverlay /> : null}
    </div>
  );
}

function NodeModeChips({ mode, nodeType }: { mode?: string; nodeType: CanvasNodeType }) {
  const labels = mode === 'video'
    ? ['文生视频', '图生视频', '首尾帧', '高清']
    : mode === 'audio'
      ? ['音频生成', '配音', '音乐', '降噪']
      : mode === 'text'
        ? ['文本生成', '优化', '扩写', '提炼']
        : mode === 'agent' || nodeType === 'agent'
          ? ['Agent模式', '知识', '联网搜索', '工具调用']
          : ['文生图', '参考图', '全景图', '高级控制'];

  return (
    <div className="node-mode-chips" aria-label="节点快捷模式">
      {labels.map((label, index) => (
        <span key={label} className={index === 0 ? 'is-active' : ''}>{label}</span>
      ))}
    </div>
  );
}

function NodeControlDock({ children }: { children: ReactNode }) {
  return (
    <div className="node-control-dock">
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

function ImagePreviewModal({
  image,
  onClose,
  onDownload,
}: {
  image: { assetId: string; title: string };
  onClose: () => void;
  onDownload: (assetId: string, title: string) => void;
}) {
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onClose();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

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
          <button type="button" title="下载图片" onClick={() => onDownload(image.assetId, image.title)}>
            <Download size={15} />
            下载
          </button>
          <button type="button" title="关闭预览" onClick={onClose}>
            <X size={15} />
            关闭
          </button>
        </div>
        <div className="image-preview-modal__image">
          <CanvasAssetPreview assetId={image.assetId} alt={image.title} renderMode="full" />
        </div>
      </div>
    </div>
  );
}

function GeneratedStrip({
  assetIds,
  onOpen,
  onReorder,
}: {
  assetIds?: string[];
  onOpen: (assetId: string, title: string) => void;
  onReorder?: (assetIds: string[]) => void;
}) {
  const orderedIds = uniqueAssetIds(assetIds ?? []);
  const { canReorder, displayAssetIds, dragState, itemProps, rootRef } = useAssetReorder(orderedIds, onReorder);

  if (!orderedIds.length) {
    return null;
  }

  return (
    <div
      ref={rootRef}
      className={`generated-strip ${canReorder ? 'is-reorderable' : ''} ${dragState ? 'is-reordering' : ''}`.trim()}
      aria-label="生成图片，可拖拽调整顺序"
    >
      {displayAssetIds.map((assetId, index) => (
        <span
          className="generated-strip-item"
          key={assetId}
          title={canReorder ? '拖拽调整顺序，双击查看图片' : '双击查看图片'}
          {...itemProps(assetId)}
        >
          <CanvasAssetPreview assetId={assetId} alt={`生成图片 ${index + 1}`} onOpen={onOpen} />
        </span>
      ))}
    </div>
  );
}

function GeneratorReferencePreview({
  assetIds,
  onOpen,
  onReorder,
}: {
  assetIds?: string[];
  onOpen: (assetId: string, title: string) => void;
  onReorder?: (assetIds: string[]) => void;
}) {
  const referenceIds = uniqueAssetIds(assetIds ?? []);
  const { canReorder, displayAssetIds, dragState, itemProps, rootRef } = useAssetReorder(referenceIds, onReorder);
  const visibleAssetIds = displayAssetIds.slice(0, 4);
  const hiddenCount = Math.max(0, referenceIds.length - visibleAssetIds.length);

  if (!visibleAssetIds.length) {
    return (
      <div className="generator-thumb generator-thumb--empty" title="连接图片节点后会在这里显示参考图预览">
        <ImageIcon size={18} />
      </div>
    );
  }

  return (
    <div
      ref={rootRef}
      className={`generator-thumb generator-thumb--references ${canReorder ? 'is-reorderable' : ''} ${dragState ? 'is-reordering' : ''}`.trim()}
      title={`${referenceIds.length} 张已连接参考图${canReorder ? '，拖拽缩略图可调整顺序' : ''}`}
    >
      <div className={`generator-reference-grid generator-reference-grid--${visibleAssetIds.length}`}>
        {visibleAssetIds.map((assetId, index) => (
          <span
            className="generator-reference-thumb"
            key={assetId}
            title={canReorder ? `拖拽调整第 ${index + 1} 张参考图顺序` : '连接参考图'}
            {...itemProps(assetId)}
          >
            <CanvasAssetPreview assetId={assetId} alt="连接参考图" onOpen={onOpen} />
          </span>
        ))}
      </div>
      {hiddenCount ? <span className="generator-reference-more">+{hiddenCount}</span> : null}
    </div>
  );
}

function GeneratorReferenceRail({
  assetIds,
  onOpen,
  onReorder,
}: {
  assetIds?: string[];
  onOpen: (assetId: string, title: string) => void;
  onReorder?: (assetIds: string[]) => void;
}) {
  const referenceIds = uniqueAssetIds(assetIds ?? []);
  const { canReorder, displayAssetIds, dragState, itemProps, rootRef } = useAssetReorder(referenceIds, onReorder);

  if (!referenceIds.length) {
    return null;
  }

  return (
    <div
      ref={rootRef}
      className={`generator-reference-rail ${canReorder ? 'is-reorderable' : ''} ${dragState ? 'is-reordering' : ''}`.trim()}
      role="list"
      aria-label="参考图顺序，可直接拖拽调整"
      onPointerDown={stopNodeInput}
      onWheel={(event) => event.stopPropagation()}
    >
      {displayAssetIds.map((assetId, index) => (
        <span
          className="generator-reference-rail-item"
          key={assetId}
          role="listitem"
          title={canReorder ? `拖拽移动第 ${index + 1} 张参考图` : `第 ${index + 1} 张参考图`}
          {...itemProps(assetId)}
        >
          <CanvasAssetPreview assetId={assetId} alt={`参考图 ${index + 1}`} onOpen={onOpen} />
          <span className="generator-reference-rail-index">{index + 1}</span>
        </span>
      ))}
    </div>
  );
}

function TextModelPicker({
  selectedModel,
  open,
  onOpenChange,
  onSelect,
  className = '',
}: {
  selectedModel: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: (model: string) => void;
  className?: string;
}) {
  const pickerRef = useRef<HTMLDivElement | null>(null);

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
      className={`generator-select-shell generator-select-shell--model generator-select-shell--custom ${className}`.trim()}
      title={textModelLabel(selectedModel)}
      onPointerDown={stopNodeInput}
    >
      <button
        type="button"
        className="generator-model-trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => onOpenChange(!open)}
      >
        <Type size={14} />
        <span className="generator-select-value">{textModelLabel(selectedModel)}</span>
        <span className="select-caret" aria-hidden="true">⌄</span>
      </button>
      {open ? (
        <div className="generator-model-menu" role="menu">
          {textModelOptions.map((option) => (
            <button
              key={option.model}
              type="button"
              role="menuitemradio"
              aria-checked={option.model === selectedModel}
              className={option.model === selectedModel ? 'is-selected' : ''}
              onClick={() => onSelect(option.model)}
            >
              <span>{option.label}</span>
              {option.model === selectedModel ? <span aria-hidden="true">✓</span> : null}
            </button>
          ))}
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

function GenerationHistoryPanel({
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
  const stack = history.slice(0, 3);

  return (
    <section className={`generation-history-panel ${expanded ? 'is-expanded' : 'is-collapsed'}`}>
      <button className="generation-history-summary" type="button" onClick={onToggle}>
        <div className="history-stack-preview" onClick={(event) => event.stopPropagation()}>
          {stack.map((item, index) => (
            <span
              key={item.id}
              className="history-stack-card"
              style={{ '--stack-index': index } as CSSProperties}
            >
              <CanvasAssetPreview assetId={item.assetId} alt="历史图片" onOpen={onOpenImagePreview} />
            </span>
          ))}
        </div>
        <div className="history-summary-copy">
          <strong>生成历史</strong>
          <span>{history.length} 张 / {latest.model} / {latest.imageSize ?? '2K'}</span>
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
                <strong>{item.model}</strong>
                <span>{item.providerLabel} / {item.aspectRatio} / {item.imageSize ?? '2K'}</span>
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
  const [embeddingLoading, setEmbeddingLoading] = useState(false);
  const [embeddingTestSummary, setEmbeddingTestSummary] = useState<{ ok: boolean; message: string }>();

  const activeProvider = providers.find((provider) => provider.id === activeProviderId) ?? providers[0];
  const activeImageProvider = imageProviders.find((provider) => provider.id === activeImageProviderId) ?? imageProviders[0];
  const imageProviderStatus = activeImageProvider.status ?? 'idle';
  const warning = textModelWarning(activeProvider.model);
  const embeddingIssue = getEmbeddingProviderIssue(activeProvider);
  const embeddingModel = resolveEmbeddingModel(activeProvider);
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
      !warning,
  );
  const canTestImageProvider = Boolean(
    activeImageProvider.baseUrl.trim() &&
      activeImageProvider.apiKey.trim() &&
      activeImageProvider.model.trim() &&
      imageProviderStatus !== 'loading',
  );
  const canTestEmbedding = Boolean(!embeddingIssue && !embeddingLoading && embeddingModel);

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

  async function testConnection() {
    const startedAt = new Date().toISOString();
    if (warning) {
      setProviderStatus(activeProvider.id, 'error', warning);
      writeApiLog('failed', '文本 API 测试失败：模型类型不匹配', startedAt, warning, startedAt);
      pushToast({ tone: 'error', title: '模型类型不匹配', detail: warning });
      return;
    }

    setProviderStatus(activeProvider.id, 'loading');
    writeApiLog('started', '开始测试文本大模型 API', startedAt);
    const result = await callLLM({
      provider: activeProvider.providerType,
      baseUrl: activeProvider.baseUrl,
      apiKey: activeProvider.apiKey,
      model: activeProvider.model,
      messages: [{ role: 'user', content: 'ping' }],
      temperature: 0,
      maxTokens: 16,
      timeoutMs: 15000,
    });
    const endedAt = new Date().toISOString();

    setProviderStatus(activeProvider.id, result.ok ? 'success' : 'error', result.ok ? undefined : result.error);
    writeApiLog(result.ok ? 'success' : 'failed', result.ok ? '文本 API 连接成功' : '文本 API 连接失败', startedAt, result.error, endedAt);
    pushToast({
      tone: result.ok ? 'success' : 'error',
      title: result.ok ? '连接成功' : '连接失败',
      detail: result.ok ? `${activeProvider.profileName} 可以正常调用。` : result.error,
    });
  }

  async function testEmbeddingConnection() {
    const startedAt = new Date().toISOString();
    if (embeddingIssue || !embeddingModel) {
      const message = embeddingIssue ?? 'Embedding Model is required.';
      setEmbeddingTestSummary({ ok: false, message });
      writeApiLog('failed', 'Embedding API 测试失败：配置不完整', startedAt, message, startedAt);
      pushToast({ tone: 'error', title: 'Embedding 不可用', detail: message });
      return;
    }

    setEmbeddingLoading(true);
    setEmbeddingTestSummary(undefined);
    writeApiLog('started', '开始测试 Embedding API', startedAt);
    const result = await embedTexts({
      provider: activeProvider.providerType,
      baseUrl: activeProvider.baseUrl,
      apiKey: activeProvider.apiKey,
      model: embeddingModel,
      inputs: ['canvas vector connectivity check'],
      timeoutMs: 15000,
    });
    const endedAt = new Date().toISOString();
    setEmbeddingLoading(false);

    const dimensions = result.embeddings?.[0]?.length;
    const successMessage = dimensions
      ? `${embeddingModel} 返回 ${dimensions} 维向量。`
      : `${embeddingModel} 已返回向量。`;
    const message = result.ok ? successMessage : result.error ?? 'Embedding API test failed.';
    setEmbeddingTestSummary({ ok: result.ok, message });
    writeApiLog(
      result.ok ? 'success' : 'failed',
      result.ok ? 'Embedding API 测试成功' : 'Embedding API 测试失败',
      startedAt,
      result.ok ? undefined : result.error,
      endedAt,
    );
    pushToast({
      tone: result.ok ? 'success' : 'error',
      title: result.ok ? 'Embedding 连接成功' : 'Embedding 连接失败',
      detail: message,
    });
  }

  async function sendChat() {
    const content = chatInput.trim();
    if (!content) {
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

    const result = await callLLM({
      provider: activeProvider.providerType,
      baseUrl: activeProvider.baseUrl,
      apiKey: activeProvider.apiKey,
      model: activeProvider.model,
      messages: [...chatHistory, { role: 'user', content }],
      temperature: 0.3,
      maxTokens: 800,
      timeoutMs: 45000,
    });
    const endedAt = new Date().toISOString();
    setChatLoading(false);
    setProviderStatus(activeProvider.id, result.ok ? 'success' : 'error', result.ok ? undefined : result.error);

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
      message: '开始测试图片 API 连接，不会生成图片或消耗生成额度',
      startedAt,
    });

    const result = await testImageProvider(activeImageProvider);
    const endedAt = new Date().toISOString();
    updateImageProvider(activeImageProvider.id, {
      status: result.ok ? 'success' : 'error',
      error: result.ok ? undefined : result.error,
      lastCheckedAt: endedAt,
    });
    addLog({
      id: createWorkflowId('log'),
      nodeId: 'api',
      providerName: activeImageProvider.label,
      model: activeImageProvider.model,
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
      detail: result.ok ? '已验证接口和密钥可连接，没有生成图片。' : result.error,
    });
  }

  return (
    <div
      ref={nodeGlowRef}
      className={`free-node canvas-node api-node ${selected ? 'is-selected selected' : ''}`}
      style={{ width: node.size.width, minHeight: node.size.height }}
      onPointerDown={(event) => onPointerDown(event, node.id)}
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
          <button type="button" className="ghost-button compact-button" onPointerDown={stopNodeInput} onClick={() => addProfile(activeProvider.providerType)}>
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
                updateProvider(activeProvider.id, { providerType, profileName: PROVIDER_META[providerType].label });
              }}
            >
              {providerTypes.map((type) => (
                <option key={type} value={type}>{providerTypeLabel(type)}</option>
              ))}
            </select>
          </label>
          <label className="span-2">
            <span>Base URL</span>
            <input value={activeProvider.baseUrl} placeholder="https://api.example.com/v1" onPointerDown={stopNodeInput} onChange={(event) => updateProvider(activeProvider.id, { baseUrl: event.target.value })} />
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
          <label className="span-2">
            <span>Embedding Model</span>
            <input
              value={activeProvider.embeddingModel ?? ''}
              placeholder="text-embedding-3-small"
              onPointerDown={stopNodeInput}
              onChange={(event) => updateProvider(activeProvider.id, { embeddingModel: event.target.value })}
            />
          </label>
        </div>
        <div className="api-embedding-status">
          <div>
            <strong>向量检索</strong>
            <span>{embeddingIssue ?? `索引重建将调用 ${embeddingModel}。`}</span>
          </div>
          <button
            className="ghost-button compact-button"
            type="button"
            disabled={!canTestEmbedding}
            onPointerDown={stopNodeInput}
            onClick={() => void testEmbeddingConnection()}
            title={embeddingIssue ?? '发送一段固定文本验证 Embedding API，不写入知识索引'}
          >
            <Database size={14} /> {embeddingLoading ? '测试中...' : '测试 Embedding'}
          </button>
        </div>
        {embeddingTestSummary ? (
          <p className={embeddingTestSummary.ok ? 'free-node-success' : 'free-node-error'}>
            {embeddingTestSummary.message}
          </p>
        ) : null}
        {warning ? <p className="free-node-error">{warning}</p> : null}
        {activeProvider.error ? <p className="free-node-error">{activeProvider.error}</p> : null}
        <button className="primary-button node-wide-button" type="button" disabled={activeProvider.status === 'loading' || Boolean(warning)} onPointerDown={stopNodeInput} onClick={() => void testConnection()}>
          <Wifi size={16} /> {activeProvider.status === 'loading' ? '测试中...' : '测试接口'}
        </button>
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
            <select
              value={activeImageProvider.id}
              onPointerDown={stopNodeInput}
              onChange={(event) => setActiveImageProvider(event.target.value)}
            >
              {imageProviders.map((provider) => (
                <option key={provider.id} value={provider.id}>{provider.label}</option>
              ))}
            </select>
          </label>
          <label>
            <span>名称</span>
            <input value={activeImageProvider.label} onPointerDown={stopNodeInput} onChange={(event) => updateImageProvider(activeImageProvider.id, { label: event.target.value })} />
          </label>
          <label>
            <span>模型</span>
            <input value={activeImageProvider.model} list="api-node-image-models" onPointerDown={stopNodeInput} onChange={(event) => updateImageProvider(activeImageProvider.id, { model: event.target.value })} />
            <datalist id="api-node-image-models">
              {activeImageProvider.modelList.map((model) => (
                <option key={model} value={model} />
              ))}
            </datalist>
          </label>
          <label className="span-2">
            <span>Base URL</span>
            <input value={activeImageProvider.baseUrl} onPointerDown={stopNodeInput} onChange={(event) => updateImageProvider(activeImageProvider.id, { baseUrl: event.target.value })} />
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
          <p className="free-node-success">图片 API 连接成功，本次只做连接探测，没有生成图片。</p>
        ) : null}
        {activeImageProvider.error ? <p className="free-node-error">{activeImageProvider.error}</p> : null}
        {activeImageProvider.lastCheckedAt ? (
          <p className="free-node-note">上次测试：{new Date(activeImageProvider.lastCheckedAt).toLocaleString()}</p>
        ) : null}
        <button
          className="primary-button node-wide-button"
          type="button"
          disabled={!canTestImageProvider}
          title={canTestImageProvider ? '只测试接口连接和鉴权，不生成图片，不消耗图片生成额度' : '请先填写图片 API 的 Base URL、API Key 和 Model'}
          onPointerDown={stopNodeInput}
          onClick={() => void testImageConnection()}
        >
          {imageProviderStatus === 'loading' ? <Loader2 className="is-spinning" size={16} /> : <Wifi size={16} />}
          {imageProviderStatus === 'loading' ? '测试中...' : '测试连接'}
        </button>
        <p className="free-node-note">官方 Gemini 请填 v1beta API 端点；第三方 /v1 网关会按模型自动选择 chat 或 images 图像端点。</p>
      </div>
    </div>
  );
}

interface CanvasNodeProps {
  node: CanvasNodeData;
  textProviders: ReturnType<typeof useApiStore.getState>['providers'];
  imageProviders: ImageProviderConfig[];
  selected: boolean;
  onPointerDown: (event: PointerEvent<HTMLDivElement>, nodeId: string) => void;
  onSelect: (id: string, additive: boolean) => void;
  onDelete: (id: string) => void;
  onPatch: (id: string, patch: Partial<CanvasNodeData>) => void;
  onGenerate: (node: CanvasNodeData) => void;
  onOpenImagePreview: (assetId: string, title: string) => void;
  onDownloadImage: (assetId: string, title: string) => void;
  onConnectStart: (event: PointerEvent<HTMLButtonElement>, node: CanvasNodeData, handle: CanvasEdgeHandle) => void;
  onResizeStart: (event: PointerEvent<HTMLButtonElement>, node: CanvasNodeData, handle: ResizeHandle) => void;
  isConnectTarget?: boolean;
  inputSummary?: { images: number; texts: number };
  referenceAssetIds?: string[];
  inputPreviewAssetIds?: string[];
  inputPreviewSourceState?: CanvasImagePreviewSourceState;
}

function CanvasNode({
  node,
  textProviders,
  imageProviders,
  selected,
  onPointerDown,
  onSelect,
  onDelete,
  onPatch,
  onGenerate,
  onOpenImagePreview,
  onDownloadImage,
  onConnectStart,
  onResizeStart,
  isConnectTarget,
  inputSummary,
  referenceAssetIds,
  inputPreviewAssetIds,
  inputPreviewSourceState,
}: CanvasNodeProps) {
  const nodeGlowRef = useRef<HTMLDivElement | null>(null);
  const textAreaRef = useRef<HTMLTextAreaElement | null>(null);
  usePointerGlow(nodeGlowRef);
  const pushToast = useToastStore((state) => state.pushToast);
  const [textModelMenuOpen, setTextModelMenuOpen] = useState(false);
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
  const isAgent = node.type === 'agent';
  const isInlineTextNode = node.type === 'text' || node.type === 'prompt';
  const textConfig = config?.mode === 'text' || config?.mode === 'agent' ? config : createTextGenerationConfig();
  const selectedProvider = imageProviders.find((provider) => provider.id === config?.providerId) ?? imageProviders[0];
  const selectedTextProvider = textProviders.find((provider) => provider.id === textConfig.providerId) ??
    textProviders.find((provider) => provider.model === textConfig.model) ??
    textProviders[0];
  const selectedModel = config?.model || selectedProvider?.model || '';
  const selectedTextModel = textConfig.model || selectedTextProvider?.model || '';
  const selectedAspectRatio = config?.aspectRatio ?? '16:9';
  const selectedImageSize: ImageGenerationSize = config?.imageSize ?? '2K';
  const selectedAspectRatioIcon = aspectRatioIconMeta(selectedAspectRatio);
  const creditEstimate = config ? estimateImageCredits(config) : 0;
  const showImageSizeSelect = config?.mode === 'image' && selectedProvider?.type === 'gemini';
  const hasPromptSource = Boolean(node.prompt?.trim() || inputSummary?.texts || inputSummary?.images);
  const generateTitle = config?.mode === 'text' || config?.mode === 'agent'
    ? !selectedTextProvider?.baseUrl.trim()
      ? '请先在 API 节点填写文本 API Base URL'
      : !selectedTextProvider?.apiKey.trim()
        ? '请先在 API 节点填写文本 API Key'
        : !(config.model.trim() || selectedTextProvider.model.trim())
          ? '请先选择文本生成模型'
          : !hasPromptSource
            ? '请先填写生成描述，或连接文本节点提供提示词'
            : config.mode === 'agent' ? '运行 Agent' : '生成文本'
    : generationDisabledReason(node, selectedProvider, config, inputSummary);
  const canGenerate = Boolean(
    isGenerator &&
      config &&
      (
        config.mode === 'image'
          ? selectedProvider?.baseUrl.trim() &&
            selectedProvider?.apiKey.trim() &&
            (config.model.trim() || selectedProvider.model.trim()) &&
            !(selectedProvider.type === 'openai' && inputSummary?.images)
          : (config.mode === 'text' || config.mode === 'agent') &&
            selectedTextProvider?.baseUrl.trim() &&
            selectedTextProvider?.apiKey.trim() &&
            (config.model.trim() || selectedTextProvider.model.trim())
      ) &&
      hasPromptSource &&
      !isNodeRunning(node.status),
  );
  const canInlineGenerate = Boolean(
    isInlineTextNode &&
      selectedTextProvider?.baseUrl.trim() &&
      selectedTextProvider?.apiKey.trim() &&
      (selectedTextModel.trim() || selectedTextProvider.model.trim()) &&
      node.prompt?.trim() &&
      !inlineTextLoading &&
      !isNodeRunning(node.status),
  );
  const canRunAgent = Boolean(
    isAgent &&
      selectedTextProvider?.baseUrl.trim() &&
      selectedTextProvider?.apiKey.trim() &&
      (selectedTextModel.trim() || selectedTextProvider.model.trim()) &&
      node.prompt?.trim() &&
      !isNodeRunning(node.status),
  );
  const className = [
    'free-node',
    'canvas-node',
    `free-node--${node.type}`,
    selected ? 'is-selected' : '',
    selected ? 'selected' : '',
    isConnectTarget ? 'is-connect-target' : '',
    isGenerator ? 'generator-node' : '',
    isImagePreviewHidden(node) ? 'is-image-preview-hidden' : '',
    isImagePreviewCollapsed(node) ? 'is-image-preview-collapsed' : '',
    isNodeRunning(node.status) ? 'is-running is-generating' : '',
    node.status === 'success' ? 'is-success' : '',
    isNodeError(node.status) ? 'is-error' : '',
  ].filter(Boolean).join(' ');

  function patchConfig(patch: Partial<NonNullable<CanvasNodeData['generationConfig']>>) {
    if (!config) {
      return;
    }
    onPatch(node.id, { generationConfig: { ...config, ...patch } });
  }

  const orderedReferenceAssetIds = config
    ? orderedAssetIds(referenceAssetIds ?? [], config.referenceAssetOrder)
    : referenceAssetIds;

  function reorderReferenceAssets(nextAssetIds: string[]) {
    if (!config) {
      return;
    }
    patchConfig({ referenceAssetOrder: nextAssetIds });
  }

  function reorderOutputAssets(nextAssetIds: string[]) {
    const patch: Partial<CanvasNodeData> = { outputAssetIds: nextAssetIds };
    if (!node.assetId || (node.outputAssetIds ?? []).includes(node.assetId)) {
      patch.assetId = nextAssetIds[0];
    }
    onPatch(node.id, patch);
  }

  function selectTextModel(model: string) {
    const option = textModelOptions.find((item) => item.model === model);
    const provider = option
      ? textProviders.find((item) => item.providerType === option.providerType)
      : selectedTextProvider;
    if (config) {
      patchConfig({ mode: config.mode === 'agent' ? 'agent' : 'text', providerId: provider?.id ?? textConfig.providerId, model });
    } else {
      onPatch(node.id, { generationConfig: createTextGenerationConfig(provider?.id ?? textConfig.providerId, model) });
    }
    setTextModelMenuOpen(false);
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
      onPatch(node.id, { status: 'error', error });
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
    });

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
      timeoutMs: 60000,
    });

    setInlineTextLoading(false);
    if (!result.ok || !result.content?.trim()) {
      const error = result.error ?? '文本生成失败';
      onPatch(node.id, { status: 'error', error });
      pushToast({ tone: 'error', title: '文本生成失败', detail: error });
      return;
    }

    const content = result.content.trim();
    onPatch(node.id, {
      prompt: content,
      textOutput: content,
      status: 'success',
      error: undefined,
    });
    pushToast({ tone: 'success', title: '文本已生成' });
  }

  async function copyNodeText() {
    const text = node.prompt || node.textOutput || '';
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

  function focusNodeText() {
    textAreaRef.current?.focus();
    textAreaRef.current?.select();
  }

  function downloadNodeText() {
    const text = node.prompt || node.textOutput || '';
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
    if (!canGenerate) {
      const title = config?.mode === 'image'
        ? '暂不能生成图片'
        : config?.mode === 'agent'
          ? '暂不能运行 Agent'
          : '暂不能生成内容';
      pushToast({ tone: 'error', title, detail: generateTitle });
      onPatch(node.id, { status: 'error', error: generateTitle });
      return;
    }
    onGenerate(node);
  }

  function syncImagePreviewAspectRatio(ratio: number) {
    if (!isImagePreview || node.displayAspectRatio) {
      return;
    }
    const nextSize = imageNodeSizeForAspectRatio(node.size, ratio);
    if (!sameCanvasSize(nextSize, node.size)) {
      onPatch(node.id, { size: nextSize });
    }
  }

  return (
    <div
      ref={nodeGlowRef}
      className={className}
      {...(hasInputPorts(node) ? { 'data-connect-target': node.id } : {})}
      style={isImagePreview ? { width: node.size.width, height: node.size.height } : { width: node.size.width, minHeight: node.size.height }}
      onPointerDown={(event) => onPointerDown(event, node.id)}
      onClick={(event) => onSelect(node.id, event.shiftKey || event.ctrlKey || event.metaKey)}
    >
      <button className="node-delete-button" type="button" title="删除节点" onClick={() => onDelete(node.id)}>
        <Trash2 size={15} />
      </button>
      {(node.type === 'text' || node.type === 'image') && !isImagePreviewCollapsed(node) ? (
        <NodeResizeHandles node={node} onResizeStart={onResizeStart} />
      ) : null}

      <div className="free-node-title">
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

      <div className="node-media-shell">
        <NodePreviewStage
          node={node}
          meta={meta}
          isResult={isResult}
          isGenerator={isGenerator}
          inputPreviewAssetIds={inputPreviewAssetIds}
          inputPreviewSourceState={inputPreviewSourceState}
          onOpenImagePreview={onOpenImagePreview}
          onDownloadImage={onDownloadImage}
          onImageAspectRatio={isImagePreview && !node.displayAspectRatio ? syncImagePreviewAspectRatio : undefined}
        />
        {selected && isGenerator && orderedReferenceAssetIds?.length ? (
          <GeneratorReferenceRail
            assetIds={orderedReferenceAssetIds}
            onOpen={onOpenImagePreview}
            onReorder={reorderReferenceAssets}
          />
        ) : null}
        <NodeConnectionHandles node={node} selected={selected} onConnectStart={onConnectStart} />
      </div>

      {selected && !isImagePreview ? (
        <>
          <NodeControlDock>
            {isResult ? (
              <>
                <NodeModeChips nodeType={node.type} />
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
                <NodeModeChips mode={config.mode} nodeType={node.type} />
                <div className="node-source-row">
                  <GeneratorReferencePreview
                    assetIds={orderedReferenceAssetIds}
                    onOpen={onOpenImagePreview}
                    onReorder={reorderReferenceAssets}
                  />
                  <div className="generator-input-summary">
                    <Link2 size={14} />
                    <span>输入来源：{inputSummary?.images ?? 0} 张参考图 / {inputSummary?.texts ?? 0} 段文本</span>
                  </div>
                </div>
                <textarea
                  className="node-prompt-field node-prompt-field--generator"
                  value={node.prompt ?? ''}
                  placeholder="描述你想生成的画面..."
                  onPointerDown={stopNodeInput}
                  onChange={(event) => onPatch(node.id, { prompt: event.target.value })}
                />
                <div className="generator-toolbar">
                  <label>
                    <ImageIcon size={14} />
                    <select
                      value={config.mode}
                      onPointerDown={stopNodeInput}
                      onChange={(event) => {
                        const mode = event.target.value as typeof config.mode;
                        if (mode === 'text' || mode === 'agent') {
                          const option = textModelOptions[2];
                          const provider = textProviders.find((item) => item.providerType === option.providerType) ?? textProviders[0];
                          patchConfig({ mode, providerId: provider?.id ?? config.providerId, model: option.model });
                          return;
                        }
                        if (mode === 'image') {
                          const provider = imageProviders.find((item) => item.id === config.providerId) ?? imageProviders[0];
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
                      open={textModelMenuOpen}
                      onOpenChange={setTextModelMenuOpen}
                      onSelect={selectTextModel}
                    />
                  ) : (
                    <label
                      className="generator-select-shell generator-select-shell--model"
                      title={fullImageModelLabel(selectedModel)}
                    >
                      <ImageIcon size={14} />
                      <span className="generator-select-value">{shortImageModelLabel(selectedModel)}</span>
                      <select
                        value={selectedModel}
                        aria-label="图片模型"
                        onPointerDown={stopNodeInput}
                        onChange={(event) => patchConfig({ model: event.target.value })}
                      >
                        {Array.from(new Set([selectedProvider.model, ...(selectedProvider.modelList ?? [])])).map((model) => (
                          <option key={model} value={model}>{shortImageModelLabel(model)}</option>
                        ))}
                      </select>
                    </label>
                  )}
                  {config.mode === 'image' ? (
                    <>
                      <label className="generator-select-shell generator-select-shell--ratio" title={`${selectedAspectRatioIcon.label} ${selectedAspectRatio}`}>
                        <span className={selectedAspectRatioIcon.className} aria-hidden="true" />
                        <span className="generator-select-value">{selectedAspectRatio}</span>
                        <select value={config.aspectRatio} aria-label="图片比例" onPointerDown={stopNodeInput} onChange={(event) => patchConfig({ aspectRatio: event.target.value as typeof config.aspectRatio })}>
                          {aspectRatios.map((ratio) => (
                            <option key={ratio} value={ratio}>{ratio}</option>
                          ))}
                        </select>
                      </label>
                      {showImageSizeSelect ? (
                        <label className="generator-select-shell generator-select-shell--size" title={`输出分辨率 ${selectedImageSize}`}>
                          <RulerDimensionLine size={14} />
                          <span className="generator-select-value">{selectedImageSize}</span>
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
                      <label className="generator-select-shell generator-select-shell--count" title={`生成 ${config.count} 张`}>
                        <Images size={14} />
                        <span className="generator-select-value">x{config.count}</span>
                        <select value={config.count} aria-label="生成数量" onPointerDown={stopNodeInput} onChange={(event) => patchConfig({ count: Number(event.target.value) })}>
                          {[1, 2, 3, 4].map((count) => (
                            <option key={count} value={count}>x{count}</option>
                          ))}
                        </select>
                      </label>
                      <span className="credit-estimate" title="当前设置的实时积分消耗">
                        消耗：{creditEstimate} 积分
                      </span>
                    </>
                  ) : null}
                  <button
                    className={`generate-submit ${!canGenerate ? 'is-unavailable' : ''}`}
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
                {isImagePreviewHidden(node) || isImagePreviewCollapsed(node) ? null : (
                  <GeneratedStrip
                    assetIds={node.outputAssetIds}
                    onOpen={onOpenImagePreview}
                    onReorder={reorderOutputAssets}
                  />
                )}
              </>
            ) : null}

            {!isResult && !isGenerator ? (
              <>
                <NodeModeChips mode={node.type === 'agent' ? 'agent' : undefined} nodeType={node.type} />
                <textarea
                  ref={textAreaRef}
                  className="node-prompt-field"
                  value={node.prompt ?? ''}
                  placeholder={`${meta.label} 节点内容...`}
                  onPointerDown={stopNodeInput}
                  onChange={(event) => onPatch(node.id, { prompt: event.target.value })}
                />
                {isAgent ? (
                  <>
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
                    <div className="inline-text-toolbar">
                      <span className="inline-text-mode">
                        <Bot size={13} />
                        Agent
                      </span>
                      <TextModelPicker
                        selectedModel={selectedTextModel}
                        open={textModelMenuOpen}
                        onOpenChange={setTextModelMenuOpen}
                        onSelect={selectTextModel}
                        className="inline-text-model-picker"
                      />
                      <button
                        className="inline-text-submit"
                        type="button"
                        disabled={!canRunAgent}
                        title={canRunAgent ? '检索知识库并执行 Agent 任务' : '请先填写 Agent 任务、API Key、Base URL 和模型'}
                        onPointerDown={stopNodeInput}
                        onClick={() => onGenerate(node)}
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
                      open={textModelMenuOpen}
                      onOpenChange={setTextModelMenuOpen}
                      onSelect={selectTextModel}
                      className="inline-text-model-picker"
                    />
                    <button
                      className="inline-text-submit"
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
                {node.type !== 'prompt' && node.type !== 'text' ? (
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
    previous.selected === next.selected &&
    previous.onPointerDown === next.onPointerDown &&
    previous.onSelect === next.onSelect &&
    previous.onDelete === next.onDelete &&
    previous.onPatch === next.onPatch &&
    previous.onGenerate === next.onGenerate &&
    previous.onOpenImagePreview === next.onOpenImagePreview &&
    previous.onDownloadImage === next.onDownloadImage &&
    previous.onConnectStart === next.onConnectStart &&
    previous.onResizeStart === next.onResizeStart &&
    previous.isConnectTarget === next.isConnectTarget &&
    sameInputSummary(previous.inputSummary, next.inputSummary) &&
    sameStringList(previous.referenceAssetIds, next.referenceAssetIds) &&
    sameStringList(previous.inputPreviewAssetIds, next.inputPreviewAssetIds) &&
    sameImagePreviewSourceState(previous.inputPreviewSourceState, next.inputPreviewSourceState);
}

const MemoCanvasNode = memo(CanvasNode, areCanvasNodePropsEqual);

export function WorkflowCanvas() {
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const canvasGridRef = useRef<HTMLDivElement | null>(null);
  const worldElementRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const canvasImportRef = useRef<HTMLInputElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const dragFrameRef = useRef<number | null>(null);
  const dragPointRef = useRef<{ clientX: number; clientY: number } | null>(null);
  const interactionCommitTimerRef = useRef<number | null>(null);
  const edgeCutHideTimerRef = useRef<number | null>(null);
  const selectionBoxRef = useRef<SelectionBox | null>(null);
  const connectionTargetElementRef = useRef<HTMLElement | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; world: CanvasPoint; nodeId?: string; edgeId?: string } | null>(null);
  const [connectionActionMenu, setConnectionActionMenu] = useState<ConnectionActionMenuState | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [logsOpen, setLogsOpen] = useState(false);
  const [knowledgePanelOpen, setKnowledgePanelOpenState] = useState(() => readStorage(KNOWLEDGE_PANEL_OPEN_KEY, false));
  const [aiAssistantCollapsed, setAiAssistantCollapsed] = useState(() => readStorage(AI_ASSISTANT_COLLAPSED_KEY, true));
  const [systemAnnouncement, setSystemAnnouncement] = useState(() => getLatestSystemAnnouncement());
  const [seenAnnouncementVersion, setSeenAnnouncementVersion] = useState(() => (
    readStorage<string | undefined>(SYSTEM_ANNOUNCEMENT_SEEN_KEY, undefined)
  ));
  const [announcementOpen, setAnnouncementOpen] = useState(() => (
    readStorage<string | undefined>(SYSTEM_ANNOUNCEMENT_SEEN_KEY, undefined) !== getLatestSystemAnnouncement().version
  ));
  const [themeMode, setThemeMode] = useState<CanvasThemeMode>(() => (
    readStorage<CanvasThemeMode>(CANVAS_THEME_MODE_KEY, 'light') === 'dark' ? 'dark' : 'light'
  ));
  const [expandedHistoryNodeIds, setExpandedHistoryNodeIds] = useState<Set<string>>(() => new Set());
  const [previewImage, setPreviewImage] = useState<{ assetId: string; title: string } | null>(null);
  const [edgeCutAction, setEdgeCutAction] = useState<{ edgeId: string; world: CanvasPoint } | null>(null);
  const [isInteracting, setIsInteracting] = useState(false);
  const [isPanning, setIsPanning] = useState(false);
  const [draggingNodeIds, setDraggingNodeIds] = useState<string[]>([]);
  const nodes = useWorkflowStore((state) => state.canvasNodes);
  const currentProjectId = useWorkflowStore((state) => state.currentProjectId);
  const selectedCanvasNodeIds = useWorkflowStore((state) => state.selectedCanvasNodeIds);
  const canvasEdges = useWorkflowStore((state) => state.canvasEdges);
  const selectedCanvasEdgeId = useWorkflowStore((state) => state.selectedCanvasEdgeId);
  const viewport = useWorkflowStore((state) => state.viewport);
  const [liveViewport, setLiveViewport] = useState(viewport);
  const canvasPrefs = useWorkflowStore((state) => state.canvasPrefs);
  const textProviders = useApiStore((state) => state.providers);
  const activeTextProviderId = useApiStore((state) => state.activeProviderId);
  const imageProviders = useWorkflowStore((state) => state.imageProviders);
  const logs = useWorkflowStore((state) => state.logs);
  const addCanvasNode = useWorkflowStore((state) => state.addCanvasNode);
  const updateCanvasNode = useWorkflowStore((state) => state.updateCanvasNode);
  const updateCanvasNodesBatch = useWorkflowStore((state) => state.updateCanvasNodesBatch);
  const moveCanvasNodesBatch = useWorkflowStore((state) => state.moveCanvasNodesBatch);
  const deleteCanvasNode = useWorkflowStore((state) => state.deleteCanvasNode);
  const selectCanvasNode = useWorkflowStore((state) => state.selectCanvasNode);
  const selectCanvasNodes = useWorkflowStore((state) => state.selectCanvasNodes);
  const addCanvasEdge = useWorkflowStore((state) => state.addCanvasEdge);
  const deleteCanvasEdge = useWorkflowStore((state) => state.deleteCanvasEdge);
  const selectCanvasEdge = useWorkflowStore((state) => state.selectCanvasEdge);
  const setCanvasGraph = useWorkflowStore((state) => state.setCanvasGraph);
  const clearCanvasGraph = useWorkflowStore((state) => state.clearCanvasGraph);
  const updateCanvasPrefs = useWorkflowStore((state) => state.updateCanvasPrefs);
  const setViewport = useWorkflowStore((state) => state.setViewport);
  const commitViewport = useWorkflowStore((state) => state.commitViewport);
  const resetViewport = useWorkflowStore((state) => state.resetViewport);
  const clearLogs = useWorkflowStore((state) => state.clearLogs);
  const pushToast = useToastStore((state) => state.pushToast);
  const selectedCanvasNodeIdsRef = useLatestRef(selectedCanvasNodeIds);
  const selectedCanvasEdgeIdRef = useLatestRef(selectedCanvasEdgeId);

  const nodeById = useMemo(
    () => new Map(nodes.map((node) => [node.id, node])),
    [nodes],
  );
  const spatialIndex = useMemo(() => buildCanvasSpatialIndex(nodes), [nodes]);

  const inputReferenceAssetIdsByNodeId = useMemo(() => {
    const references = new Map<string, string[]>();
    canvasEdges.forEach((edge) => {
      if (edge.toPortId !== PORTS.generatorReferencesIn) {
        return;
      }
      const source = nodeById.get(edge.fromNodeId);
      const assetIds = previewAssetIdsForNode(source);
      if (!assetIds.length) {
        return;
      }
      const current = references.get(edge.toNodeId) ?? [];
      references.set(edge.toNodeId, Array.from(new Set([...current, ...assetIds])));
    });
    return references;
  }, [canvasEdges, nodeById]);

  const inputPreviewAssetIdsByNodeId = useMemo(() => {
    const previews = new Map<string, string[]>();
    canvasEdges.forEach((edge) => {
      if (edge.toPortId !== PORTS.imageIn && edge.type !== 'result') {
        return;
      }
      const target = nodeById.get(edge.toNodeId);
      const source = nodeById.get(edge.fromNodeId);
      if (target?.type !== 'image' || !source || previewAssetIdsForNode(target).length || isNodeError(target.status)) {
        return;
      }
      const current = previews.get(target.id) ?? [];
      previews.set(target.id, uniqueAssetIds([...current, ...previewAssetIdsForNode(source)]));
    });
    return previews;
  }, [canvasEdges, nodeById]);

  const inputPreviewSourceStateByNodeId = useMemo(() => {
    const states = new Map<string, CanvasImagePreviewSourceState>();
    canvasEdges.forEach((edge) => {
      if (edge.toPortId !== PORTS.imageIn && edge.type !== 'result') {
        return;
      }
      const target = nodeById.get(edge.toNodeId);
      const source = nodeById.get(edge.fromNodeId);
      if (target?.type !== 'image' || !source || previewAssetIdsForNode(target).length || isNodeError(target.status)) {
        return;
      }
      states.set(
        target.id,
        mergeImagePreviewSourceStates(states.get(target.id), imagePreviewSourceStateForNode(source)),
      );
    });
    return states;
  }, [canvasEdges, nodeById]);

  const inputSummaryByNodeId = useMemo(() => {
    const summaries = new Map<string, { images: number; texts: number }>();
    canvasEdges.forEach((edge) => {
      const summary = summaries.get(edge.toNodeId) ?? { images: 0, texts: 0 };
      if (edge.toPortId === PORTS.generatorReferencesIn) {
        summary.images += Math.max(1, previewAssetIdsForNode(nodeById.get(edge.fromNodeId)).length);
      }
      if (edge.toPortId === PORTS.generatorPromptIn) {
        summary.texts += 1;
      }
      summaries.set(edge.toNodeId, summary);
    });
    return summaries;
  }, [canvasEdges, nodeById]);

  const selectedNodes = useMemo(
    () => nodes.filter((node) => selectedCanvasNodeIds.includes(node.id)),
    [nodes, selectedCanvasNodeIds],
  );
  const selectedImagePreviewNodes = useMemo(
    () => selectedNodes.filter((node) => (
      canToggleImagePreviewMode(node) ||
      Boolean(inputPreviewAssetIdsByNodeId.get(node.id)?.length)
    )),
    [inputPreviewAssetIdsByNodeId, selectedNodes],
  );
  const selectedHiddenImagePreviewCount = useMemo(
    () => selectedImagePreviewNodes.filter(isImagePreviewHidden).length,
    [selectedImagePreviewNodes],
  );
  const selectedCollapsedImagePreviewCount = useMemo(
    () => selectedImagePreviewNodes.filter(isImagePreviewCollapsed).length,
    [selectedImagePreviewNodes],
  );
  const selectedNode = selectedNodes[0];
  const activeTextProvider = useMemo(
    () => textProviders.find((provider) => provider.id === activeTextProviderId) ?? textProviders[0],
    [activeTextProviderId, textProviders],
  );

  function setKnowledgePanelOpen(next: SetStateAction<boolean>) {
    setKnowledgePanelOpenState((current) => {
      const resolved = typeof next === 'function'
        ? (next as (value: boolean) => boolean)(current)
        : next;
      writeStorage(KNOWLEDGE_PANEL_OPEN_KEY, resolved);
      return resolved;
    });
  }

  function toggleThemeMode() {
    setThemeMode((current) => (current === 'dark' ? 'light' : 'dark'));
  }

  function dismissSystemAnnouncement() {
    writeStorage(SYSTEM_ANNOUNCEMENT_SEEN_KEY, systemAnnouncement.version);
    setSeenAnnouncementVersion(systemAnnouncement.version);
    setAnnouncementOpen(false);
  }

  function openSystemAnnouncement() {
    setAnnouncementOpen(true);
  }

  const selectedBounds = useMemo(() => boundsForNodes(selectedNodes), [selectedNodes]);
  const lowEffects = nodes.length > 40;
  const minimapBounds = useMemo(
    () => minimapBoundsForCanvas(nodes, liveViewport, {
      width: canvasRef.current?.clientWidth ?? window.innerWidth,
      height: canvasRef.current?.clientHeight ?? window.innerHeight,
    }),
    [nodes, liveViewport],
  );
  const nodesRef = useRef(nodes);
  const spatialIndexRef = useLatestRef(spatialIndex);
  const viewportRef = useRef(viewport);
  const {
    previewPositionsRef,
    previewSizesRef,
    applyViewportDom,
    applyNodePreviewPositions,
    applyNodePreviewSizes,
    applySelectionPreview,
    clearSelectionPreview,
    applyConnectionDraftPreview,
    clearConnectionDraftPreview,
    applySnapGuidePreview,
    clearSnapGuidePreview,
    clearNodePreviewPositions,
    clearNodePreviewSizes,
    registerNodeElement,
    registerEdgeElement,
    registerSelectionBoxElement,
    registerConnectionDraftElement,
    registerSnapGuideElement,
  } = useCanvasInteractionLayer({
    worldRef: worldElementRef,
    gridRef: canvasGridRef,
    nodes,
    edges: canvasEdges,
    nodeHandlePoint,
    edgePath,
  });

  useEffect(() => {
    nodesRef.current = nodes;
  }, [nodes]);

  useEffect(() => subscribeSystemAnnouncementUpdates(() => {
    const nextAnnouncement = getLatestSystemAnnouncement();
    const seenVersion = readStorage<string | undefined>(SYSTEM_ANNOUNCEMENT_SEEN_KEY, undefined);
    setSystemAnnouncement(nextAnnouncement);
    setSeenAnnouncementVersion(seenVersion);
    setAnnouncementOpen(seenVersion !== nextAnnouncement.version);
  }), []);

  useEffect(() => {
    document.documentElement.dataset.canvasTheme = themeMode;
    document.body.dataset.canvasTheme = themeMode;
    writeStorage(CANVAS_THEME_MODE_KEY, themeMode);
  }, [themeMode]);

  useEffect(() => {
    if (!dragRef.current) {
      const normalizedViewport = normalizeViewport(viewport);
      viewportRef.current = normalizedViewport;
      setLiveViewport(normalizedViewport);
      if (!sameViewport(normalizedViewport, viewport)) {
        setViewport(normalizedViewport);
      }
    }
  }, [setViewport, viewport]);

  useEffect(() => () => {
    if (dragFrameRef.current !== null) {
      window.cancelAnimationFrame(dragFrameRef.current);
    }
    if (interactionCommitTimerRef.current !== null) {
      window.clearTimeout(interactionCommitTimerRef.current);
    }
    if (edgeCutHideTimerRef.current !== null) {
      window.clearTimeout(edgeCutHideTimerRef.current);
    }
  }, []);

  const toWorld = useCallback((clientX: number, clientY: number) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    return screenToWorld(
      {
        x: clientX - (rect?.left ?? 0),
        y: clientY - (rect?.top ?? 0),
      },
      liveViewport,
    );
  }, [liveViewport]);

  const toCanvasScreen = useCallback((clientX: number, clientY: number) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    return {
      x: Math.round(clientX - (rect?.left ?? 0)),
      y: Math.round(clientY - (rect?.top ?? 0)),
    };
  }, []);

  function getCanvasSize() {
    const rect = canvasRef.current?.getBoundingClientRect();
    return {
      width: rect?.width ?? window.innerWidth,
      height: rect?.height ?? window.innerHeight,
    };
  }

  function applyViewport(nextViewport: CanvasViewport, options?: { persist?: boolean }) {
    viewportRef.current = nextViewport;
    applyViewportDom(nextViewport);
    if (options?.persist !== false) {
      setLiveViewport(nextViewport);
      commitViewport(nextViewport);
    }
  }

  function clientToWorld(clientX: number, clientY: number, activeViewport = viewportRef.current) {
    const rect = canvasRef.current?.getBoundingClientRect();
    return screenToWorld(
      {
        x: clientX - (rect?.left ?? 0),
        y: clientY - (rect?.top ?? 0),
      },
      activeViewport,
    );
  }

  function clearEdgeCutHideTimer() {
    if (edgeCutHideTimerRef.current !== null) {
      window.clearTimeout(edgeCutHideTimerRef.current);
      edgeCutHideTimerRef.current = null;
    }
  }

  function showEdgeCutAction(edgeId: string, event: MouseEvent<SVGPathElement>) {
    clearEdgeCutHideTimer();
    setEdgeCutAction({
      edgeId,
      world: clientToWorld(event.clientX, event.clientY, viewportRef.current),
    });
  }

  function scheduleHideEdgeCutAction() {
    clearEdgeCutHideTimer();
    edgeCutHideTimerRef.current = window.setTimeout(() => {
      edgeCutHideTimerRef.current = null;
      setEdgeCutAction(null);
    }, 160);
  }

  function cutCanvasEdge(edgeId: string) {
    clearEdgeCutHideTimer();
    deleteCanvasEdge(edgeId);
    if (selectedCanvasEdgeIdRef.current === edgeId) {
      selectCanvasEdge(undefined);
    }
    setEdgeCutAction(null);
  }

  function clearConnectTargetPreview() {
    connectionTargetElementRef.current?.classList.remove('is-connect-target', 'is-connect-invalid-target');
    connectionTargetElementRef.current = null;
  }

  function updateConnectTargetPreview(clientX: number, clientY: number, drag: Extract<DragState, { kind: 'connect' }>) {
    const element = document.elementFromPoint(clientX, clientY);
    const nodeElement = element?.closest<HTMLElement>('.node-position');
    const nodeId = nodeElement?.dataset.nodeId;
    const card = nodeElement?.querySelector<HTMLElement>('.canvas-node');
    if (!nodeId || !card) {
      clearConnectTargetPreview();
      return;
    }
    if (nodeId === drag.fromNodeId) {
      clearConnectTargetPreview();
      return;
    }

    const targetNode = nodesRef.current.find((node) => node.id === nodeId);
    const fromNode = nodesRef.current.find((node) => node.id === drag.fromNodeId);
    const valid = Boolean(
      fromNode &&
      targetNode &&
      targetNode.id !== drag.fromNodeId &&
      compatibleInputPortForTarget(fromNode, drag.fromPortId, targetNode),
    );
    if (connectionTargetElementRef.current !== card) {
      clearConnectTargetPreview();
      connectionTargetElementRef.current = card;
    }
    card.classList.toggle('is-connect-target', valid);
    card.classList.toggle('is-connect-invalid-target', !valid);
  }

  function beginInteraction() {
    if (interactionCommitTimerRef.current !== null) {
      window.clearTimeout(interactionCommitTimerRef.current);
      interactionCommitTimerRef.current = null;
    }
    setIsInteracting(true);
  }

  function scheduleInteractionCommit(delay = 140) {
    if (interactionCommitTimerRef.current !== null) {
      window.clearTimeout(interactionCommitTimerRef.current);
    }
    interactionCommitTimerRef.current = window.setTimeout(() => {
      interactionCommitTimerRef.current = null;
      const nextViewport = viewportRef.current;
      setIsInteracting(false);
      setLiveViewport(nextViewport);
      commitViewport(nextViewport);
    }, delay);
  }

  function flushDragFrame() {
    dragFrameRef.current = null;
    const point = dragPointRef.current;
    const drag = dragRef.current;
    if (!point || !drag) {
      return;
    }

    const activeViewport = viewportRef.current;
    const activeNodes = nodesRef.current;

    if (drag.kind === 'node') {
      const dx = Math.round((point.clientX - drag.startX) / activeViewport.zoom);
      const dy = Math.round((point.clientY - drag.startY) / activeViewport.zoom);
      const snapped = snapDragToNodes(
        drag.nodeOrigins,
        activeNodes,
        dx,
        dy,
        activeViewport.zoom,
        spatialIndexRef.current,
      );
      const previewPositions = new Map<string, CanvasPoint>();
      drag.nodeOrigins.forEach((origin) => {
        previewPositions.set(origin.id, { x: origin.x + snapped.dx, y: origin.y + snapped.dy });
      });
      applyNodePreviewPositions(previewPositions);
      clearSnapGuidePreview();
      return;
    }

    if (drag.kind === 'pan') {
      applyViewport(
        normalizeViewport({
          ...activeViewport,
          x: Math.round(drag.originX + point.clientX - drag.startX),
          y: Math.round(drag.originY + point.clientY - drag.startY),
        }),
        { persist: false },
      );
      return;
    }

    if (drag.kind === 'select') {
      const screen = toCanvasScreen(point.clientX, point.clientY);
      const world = clientToWorld(point.clientX, point.clientY, activeViewport);
      if (selectionBoxRef.current) {
        selectionBoxRef.current = { ...selectionBoxRef.current, current: screen, currentWorld: world };
        applySelectionPreview(selectionBoxRef.current.start, screen);
      }
      return;
    }

    if (drag.kind === 'resize') {
      const node = activeNodes.find((item) => item.id === drag.nodeId);
      if (!node) {
        return;
      }
      const dx = Math.round((point.clientX - drag.startX) / activeViewport.zoom);
      const dy = Math.round((point.clientY - drag.startY) / activeViewport.zoom);
      const nextSize = node.type === 'image'
        ? proportionalResizeSize(node.type, drag.originSize, dx, dy)
        : clampNodeSize(node.type, {
            width: drag.handle === 'bottom' ? drag.originSize.width : drag.originSize.width + dx,
            height: drag.handle === 'right' ? drag.originSize.height : drag.originSize.height + dy,
          });
      applyNodePreviewSizes(new Map([[drag.nodeId, nextSize]]));
      clearSnapGuidePreview();
      return;
    }

    const nextDraft = {
      ...drag,
      currentWorld: clientToWorld(point.clientX, point.clientY, activeViewport),
    };
    dragRef.current = nextDraft;
    applyConnectionDraftPreview(nextDraft.startWorld, nextDraft.currentWorld);
    updateConnectTargetPreview(point.clientX, point.clientY, nextDraft);
  }

  function scheduleDragFrame(clientX: number, clientY: number) {
    dragPointRef.current = { clientX, clientY };
    if (dragFrameRef.current === null) {
      dragFrameRef.current = window.requestAnimationFrame(flushDragFrame);
    }
  }

  function flushPendingDragFrame() {
    if (dragFrameRef.current !== null) {
      window.cancelAnimationFrame(dragFrameRef.current);
      flushDragFrame();
    }
  }

  function zoomViewportAtScreenPoint(nextZoom: number, screenPoint: CanvasPoint, options?: { persist?: boolean }) {
    applyViewport(
      viewportZoomedAroundPoint(viewportRef.current, nextZoom, screenPoint),
      options,
    );
  }

  function zoomViewportFromCenter(factor: number) {
    const canvasSize = getCanvasSize();
    zoomViewportAtScreenPoint(viewportRef.current.zoom * factor, {
      x: Math.round(canvasSize.width / 2),
      y: Math.round(canvasSize.height / 2),
    });
  }

  async function deleteNodesWithAssets(ids: string[]) {
    const uniqueIds = Array.from(new Set(ids));
    const deletedNodes = nodes.filter((node) => uniqueIds.includes(node.id));
    const remainingNodes = nodes.filter((node) => !uniqueIds.includes(node.id));
    const remainingAssetIds = new Set(remainingNodes.flatMap(assetIdsForNode).filter(Boolean));
    const candidateAssetIds = Array.from(new Set(deletedNodes.flatMap(assetIdsForNode).filter(Boolean)));
    const orphanAssetIds = candidateAssetIds.filter((assetId) => !remainingAssetIds.has(assetId));
    uniqueIds.forEach((id) => deleteCanvasNode(id));
    await deleteImageAssets(orphanAssetIds);
  }

  function toggleGenerationHistory(nodeId: string) {
    setExpandedHistoryNodeIds((current) => {
      const next = new Set(current);
      if (next.has(nodeId)) {
        next.delete(nodeId);
      } else {
        next.add(nodeId);
      }
      return next;
    });
  }

  function setHistoryItemAsOutput(node: CanvasNodeData, item: CanvasGenerationHistoryItem) {
    updateCanvasNode(node.id, { outputAssetIds: [item.assetId] });
    pushToast({ tone: 'success', title: '已设为当前输出' });
  }

  function createNodeFromHistoryItem(node: CanvasNodeData, item: CanvasGenerationHistoryItem) {
    const nodeSize = sizeForDisplayAspectRatio(item.aspectRatio);
    const resultNode = addCanvasNode('image', {
      x: node.position.x + node.size.width + 96,
      y: node.position.y + nodeSize.height + 56,
    }, {
      title: '历史图片',
      prompt: `来源：${node.title}\n\n${item.prompt}`,
      assetId: item.assetId,
      displayAspectRatio: item.aspectRatio,
      size: nodeSize,
    });
    addCanvasEdge({
      fromNodeId: node.id,
      fromHandle: 'right',
      fromPortId: PORTS.generatorImagesOut,
      toNodeId: resultNode.id,
      toHandle: 'left',
      toPortId: PORTS.imageIn,
      type: 'result',
    });
    pushToast({ tone: 'success', title: '已创建图片节点' });
  }

  async function deleteHistoryItem(node: CanvasNodeData, item: CanvasGenerationHistoryItem) {
    const nextHistory = (node.generationHistory ?? []).filter((entry) => entry.id !== item.id);
    const nextOutputAssetIds = (node.outputAssetIds ?? []).filter((assetId) => assetId !== item.assetId);
    const nextNodes = nodes.map((candidate) => (
      candidate.id === node.id
        ? { ...candidate, generationHistory: nextHistory, outputAssetIds: nextOutputAssetIds }
        : candidate
    ));
    const stillReferenced = nextNodes.flatMap(assetIdsForNode).includes(item.assetId);
    updateCanvasNode(node.id, {
      generationHistory: nextHistory,
      outputAssetIds: nextOutputAssetIds,
    });
    if (!stillReferenced) {
      await deleteImageAssets([item.assetId]);
    }
    pushToast({ tone: 'success', title: '历史记录已删除' });
  }

  async function addImageFile(file: File, position: CanvasPoint, options?: { notify?: boolean }) {
    if (!file.type.startsWith('image/')) {
      pushToast({ tone: 'error', title: '不支持的文件', detail: '请拖入 PNG、JPG 或 WebP 图片。' });
      return undefined;
    }
    const asset = await fileToAsset(file);
    const node = await createImageNodeFromAsset({
      asset,
      position,
      deps: { addNode: addCanvasNode, saveImageAsset },
      titleFallback: '图片',
      prompt: '',
    });
    if (options?.notify !== false) {
      pushToast({ tone: 'success', title: '图片已加入画布' });
    }
    return node;
  }

  async function addImageFiles(files: File[], basePosition: CanvasPoint) {
    const imageFiles = files.filter((file) => file.type.startsWith('image/'));
    if (!imageFiles.length) {
      pushToast({ tone: 'error', title: '没有可导入的图片', detail: '请拖入 PNG、JPG 或 WebP 图片。' });
      return;
    }

    const createdNodeIds: string[] = [];
    let column = 0;
    let cursorX = basePosition.x;
    let cursorY = basePosition.y;
    let rowHeight = 0;
    let failedCount = 0;
    for (const file of imageFiles) {
      try {
        const node = await addImageFile(file, { x: cursorX, y: cursorY }, { notify: false });
        if (node) {
          createdNodeIds.push(node.id);
          rowHeight = Math.max(rowHeight, node.size.height);
          column += 1;
          if (column >= IMAGE_FILE_IMPORT_GRID_COLUMNS) {
            column = 0;
            cursorX = basePosition.x;
            cursorY += rowHeight + IMAGE_FILE_IMPORT_GRID_GAP;
            rowHeight = 0;
          } else {
            cursorX += node.size.width + IMAGE_FILE_IMPORT_GRID_GAP;
          }
        } else {
          cursorX += IMAGE_FILE_IMPORT_GRID_GAP;
        }
      } catch {
        failedCount += 1;
        cursorX += IMAGE_FILE_IMPORT_GRID_GAP;
      }
    }

    if (createdNodeIds.length) {
      selectCanvasNodes(createdNodeIds);
      pushToast({
        tone: 'success',
        title: createdNodeIds.length > 1 ? '多张图片已加入画布' : '图片已加入画布',
        detail: [
          `${createdNodeIds.length} 张图片已创建为节点。`,
          failedCount ? `${failedCount} 张导入失败。` : '',
        ].filter(Boolean).join(' '),
      });
      return;
    }

    pushToast({ tone: 'error', title: '图片导入失败', detail: failedCount ? `${failedCount} 张图片无法读取。` : undefined });
  }

  async function addAssistantImageAsset(asset: ImageAssetRecord, position?: CanvasPoint) {
    const assetWithSize = await withImageDimensions(asset);
    await createImageNodeFromAsset({
      asset: assetWithSize,
      position: position ?? toWorld(window.innerWidth - 520, window.innerHeight / 2),
      deps: { addNode: addCanvasNode, saveImageAsset },
      titleFallback: 'AI 助手图片',
      prompt: '来自 AI 助手',
    });
    pushToast({ tone: 'success', title: 'AI 助手图片已加入画布' });
  }

  function appendPromptToSelectedNodes(instruction: string) {
    const updatedCount = appendPromptToNodes({
      nodes,
      nodeIds: selectedCanvasNodeIdsRef.current,
      instruction,
      updateNode: updateCanvasNode,
    });
    if (!updatedCount) {
      return;
    }
    pushToast({ tone: 'success', title: '已追加统一光影要求', detail: `${updatedCount} 个节点已更新。` });
  }

  function addImageGenerationNode(position = menu?.world ?? { x: 140, y: 140 }) {
    addCanvasNode('model-call', position, {
      title: '图片生成节点',
      prompt: '',
      generationConfig: {
        mode: 'image',
        providerId: imageProviders[0]?.id ?? 'openai-image',
        model: imageProviders[0]?.model ?? 'gpt-image-2',
        aspectRatio: '16:9',
        imageSize: '2K',
        count: 1,
        strength: 85,
      },
      size: { width: 560, height: 315 },
    });
    setMenu(null);
  }

  function addImagePreviewNode(position = menu?.world ?? { x: 140, y: 140 }) {
    addCanvasNode('image', position, {
      title: '图片预览',
      prompt: '',
      size: { width: 560, height: 315 },
    });
    setMenu(null);
  }

  function restoreCanvasSelection(nodeIds: string[], edgeId?: string) {
    if (edgeId) {
      selectCanvasEdge(edgeId);
      return;
    }
    if (nodeIds.length) {
      selectCanvasNodes(nodeIds);
      return;
    }
    selectCanvasNode(undefined);
  }

  function createAutoImagePreviewNode(sourceNode: CanvasNodeData) {
    const previousNodeIds = selectedCanvasNodeIdsRef.current;
    const previousEdgeId = selectedCanvasEdgeIdRef.current;
    const sourceEdges = canvasEdges.filter((edge) => (
      edge.fromNodeId === sourceNode.id &&
      edge.toPortId === PORTS.imageIn &&
      edge.type === 'result'
    ));
    const previewIndex = sourceEdges.length + 1;
    const previewNode = addCanvasNode('image', autoImagePreviewPosition(sourceNode, nodesRef.current), {
      title: `图片预览 ${previewIndex} · ${sourceNode.title}`,
      prompt: sourceNode.prompt ? `来源：${sourceNode.title}\n\n${sourceNode.prompt}` : `来源：${sourceNode.title}`,
      size: AUTO_IMAGE_PREVIEW_NODE_SIZE,
      displayAspectRatio: sourceNode.generationConfig?.aspectRatio,
      outputAssetIds: [],
      status: 'running',
      error: undefined,
    });

    addCanvasEdge({
      fromNodeId: sourceNode.id,
      fromHandle: 'right',
      fromPortId: PORTS.generatorImagesOut,
      toNodeId: previewNode.id,
      toHandle: 'input',
      toPortId: PORTS.imageIn,
      type: 'result',
    });
    restoreCanvasSelection(previousNodeIds, previousEdgeId);
    return previewNode;
  }

  function addNode(type: CanvasNodeType, position = menu?.world ?? { x: 140, y: 140 }) {
    addCanvasNode(type, position);
    setMenu(null);
  }

  function edgeTypeForInputPort(toPortId: string): CanvasEdgeData['type'] {
    if (toPortId === PORTS.generatorReferencesIn) {
      return 'reference';
    }
    if (toPortId === PORTS.imageIn) {
      return 'result';
    }
    if (toPortId === PORTS.textIn) {
      return 'text-result';
    }
    return 'prompt';
  }

  function connectCanvasNodes(
    fromNode: CanvasNodeData,
    fromHandle: CanvasEdgeHandle,
    fromPortId: string,
    toNode: CanvasNodeData,
  ) {
    const toPortId = compatibleInputPortForTarget(fromNode, fromPortId, toNode);
    if (!toPortId) {
      return undefined;
    }
    return addCanvasEdge({
      fromNodeId: fromNode.id,
      fromHandle,
      fromPortId,
      toNodeId: toNode.id,
      toHandle: 'input',
      toPortId,
      type: edgeTypeForInputPort(toPortId),
    });
  }

  function createNodeFromConnectionAction(type: NodeActionType, state: ConnectionActionMenuState) {
    const fromNode = nodesRef.current.find((node) => node.id === state.fromNodeId);
    if (!fromNode) {
      pushToast({ tone: 'error', title: '连接失败', detail: '起点节点不存在。' });
      setConnectionActionMenu(null);
      return;
    }

    const position = { x: state.world.x + 56, y: state.world.y - 120 };
    const imageProvider = imageProviders[0];
    const textOption = textModelOptions[2];
    const textProvider = textProviders.find((item) => item.providerType === textOption.providerType) ?? textProviders[0];
    const baseGenerationConfig = {
      mode: type === 'text' || type === 'agent' ? type : type,
      providerId: imageProvider?.id ?? 'openai-image',
      model: imageProvider?.model ?? 'gpt-image-2',
      aspectRatio: '16:9',
      imageSize: '2K',
      count: 1,
      strength: 85,
    } satisfies NonNullable<CanvasNodeData['generationConfig']>;

    const nextNode = type === 'agent'
      ? addCanvasNode('agent', position, {
        title: '脚本 / Agent',
        prompt: '',
        size: { width: 520, height: 292 },
        generationConfig: {
          ...createTextGenerationConfig(textProvider?.id ?? 'openai-main', textOption.model),
          mode: 'agent',
        },
      })
      : addCanvasNode('model-call', position, {
        title: type === 'text'
          ? '文本生成'
          : type === 'video'
            ? '视频生成'
            : type === 'audio'
              ? '音频生成'
              : '图片生成',
        prompt: '',
        size: { width: 560, height: 315 },
        generationConfig: type === 'text'
          ? createTextGenerationConfig(textProvider?.id ?? 'openai-main', textOption.model)
          : { ...baseGenerationConfig, mode: type },
      });

    const edge = connectCanvasNodes(fromNode, state.fromHandle, state.fromPortId, nextNode);
    selectCanvasNode(nextNode.id, 'replace');
    setConnectionActionMenu(null);
    setMenu(null);
    if (edge) {
      pushToast({ tone: 'success', title: '已创建下一步节点', detail: `已连接到${nextNode.title}。` });
    } else {
      pushToast({ tone: 'info', title: '已创建节点', detail: '该节点类型与起点输出不兼容，未自动连线。' });
    }
  }

  function createAcceptanceFixture() {
    const createdNodes = createAcceptanceCanvasFixture({
      projectId: currentProjectId,
      nodes,
      addNode: addCanvasNode,
      addEdge: addCanvasEdge,
    });
    if (createdNodes.length) {
      selectCanvasNodes(createdNodes.map((node) => node.id));
    }
    setKnowledgePanelOpen(true);
    pushToast({
      tone: 'success',
      title: '已导入验收样例',
      detail: '已创建项目设定、Agent 模板节点和知识库验收数据。',
    });
  }

  function openImagePreview(assetId: string, title: string) {
    setPreviewImage({ assetId, title });
  }

  async function downloadImageAsset(assetId: string, title: string) {
    try {
      const asset = await getImageAsset(assetId);
      if (!asset) {
        throw new Error('图片资产不存在或已被清理。');
      }
      const link = document.createElement('a');
      link.href = asset.dataUrl;
      link.download = imageDownloadName(asset, title);
      link.click();
    } catch (error) {
      pushToast({
        tone: 'error',
        title: '图片下载失败',
        detail: error instanceof Error ? error.message : '无法读取图片资产。',
      });
    }
  }

  async function importCanvasFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      return;
    }
    try {
      const payload = JSON.parse(await file.text()) as {
        nodes?: CanvasNodeData[];
        edges?: CanvasEdgeData[];
        viewport?: typeof viewport;
      };
      if (!Array.isArray(payload.nodes) || !Array.isArray(payload.edges)) {
        throw new Error('导入文件缺少 nodes 或 edges。');
      }
      setCanvasGraph(payload.nodes, payload.edges);
      if (payload.viewport && typeof payload.viewport.zoom === 'number') {
        applyViewport(normalizeViewport(payload.viewport));
      }
      pushToast({ tone: 'success', title: '画布已导入', detail: `${payload.nodes.length} 个节点 / ${payload.edges.length} 条连线` });
    } catch (error) {
      pushToast({ tone: 'error', title: '导入失败', detail: error instanceof Error ? error.message : '文件格式不正确。' });
    }
  }

  function clearCanvas() {
    clearCanvasGraph();
    setMenu(null);
    setConnectionActionMenu(null);
    pushToast({ tone: 'success', title: '画布已清空' });
  }

  function clearCanvasSelection() {
    selectCanvasNode(undefined);
    selectCanvasEdge(undefined);
    setMenu(null);
    setConnectionActionMenu(null);
  }

  async function runSelectedNode() {
    const node = selectedNode ?? nodes.find(isModelCallNode);
    if (!node) {
      pushToast({ tone: 'error', title: '没有可运行节点', detail: '请先创建或选中模型调用节点。' });
      return;
    }
    await generateForNode(node);
  }

  function stopRunningNodes() {
    const running = nodes.filter((node) => isNodeRunning(node.status));
    running.forEach((node) => updateCanvasNode(node.id, { status: 'error', error: '已手动停止。' }));
    pushToast({
      tone: running.length ? 'error' : 'info',
      title: running.length ? '已停止运行节点' : '当前没有运行中的节点',
    });
  }

  function focusMinimapPoint(event: MouseEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const worldX = minimapBounds.left + ((event.clientX - rect.left) / rect.width) * minimapBounds.width;
    const worldY = minimapBounds.top + ((event.clientY - rect.top) / rect.height) * minimapBounds.height;
    const canvasRect = canvasRef.current?.getBoundingClientRect();
    applyViewport(normalizeViewport({
      ...liveViewport,
      x: Math.round((canvasRect?.width ?? window.innerWidth) / 2 - worldX * liveViewport.zoom),
      y: Math.round((canvasRect?.height ?? window.innerHeight) / 2 - worldY * liveViewport.zoom),
    }));
  }

  function capturePointer(pointerId: number) {
    if (!canvasRef.current?.hasPointerCapture(pointerId)) {
      canvasRef.current?.setPointerCapture(pointerId);
    }
  }

  function releasePointer(pointerId: number) {
    if (canvasRef.current?.hasPointerCapture(pointerId)) {
      canvasRef.current.releasePointerCapture(pointerId);
    }
  }

  function focusCanvas() {
    canvasRef.current?.focus({ preventScroll: true });
  }

  function handleNodeSelect(id: string, additive: boolean) {
    selectCanvasNode(id, additive ? 'toggle' : 'replace');
  }

  function setSelectedImagePreviewMode(mode: NonNullable<CanvasNodeData['imagePreviewMode']>) {
    if (!selectedImagePreviewNodes.length) {
      pushToast({ tone: 'info', title: '没有可切换的图片缩略图' });
      return;
    }

    updateCanvasNodesBatch(selectedImagePreviewNodes.map((node) => ({
      id: node.id,
      patch: mode === 'collapsed'
        ? collapseImagePreviewPatch(node)
        : restoreImagePreviewPatch(node, mode),
    })));
    pushToast({
      tone: 'success',
      title: mode === 'hidden' ? '已隐藏缩略图' : mode === 'collapsed' ? '已折叠为卡片' : '已显示缩略图',
      detail: `${selectedImagePreviewNodes.length} 个图片节点已更新。`,
    });
  }

  function restoreSelectedImagePreviews() {
    if (!selectedImagePreviewNodes.length) {
      pushToast({ tone: 'info', title: '没有可打开的图片预览' });
      return;
    }

    updateCanvasNodesBatch(selectedImagePreviewNodes.map((node) => ({
      id: node.id,
      patch: restoreImagePreviewPatch(
        node,
        isImagePreviewCollapsed(node) ? expandedImagePreviewMode(node) : 'thumbnail',
      ),
    })));
    pushToast({
      tone: 'success',
      title: selectedCollapsedImagePreviewCount ? '已打开图片卡片' : '已显示缩略图',
      detail: `${selectedImagePreviewNodes.length} 个图片节点已更新。`,
    });
  }

  function alignSelectedNodes(mode: AlignMode) {
    if (!selectedNodes.length || !selectedBounds) {
      return;
    }

    if (mode === 'grid') {
      selectedNodes.forEach((node) => {
        updateCanvasNode(node.id, {
          position: {
            x: Math.round(node.position.x / SNAP_GRID_SIZE) * SNAP_GRID_SIZE,
            y: Math.round(node.position.y / SNAP_GRID_SIZE) * SNAP_GRID_SIZE,
          },
        });
      });
      return;
    }

    if (selectedNodes.length < 2) {
      return;
    }

    if (mode === 'distributeX') {
      if (selectedNodes.length < 3) {
        return;
      }
      const sorted = [...selectedNodes].sort((a, b) => a.position.x - b.position.x);
      const totalWidth = sorted.reduce((sum, node) => sum + node.size.width, 0);
      const gap = (selectedBounds.right - selectedBounds.left - totalWidth) / (sorted.length - 1);
      let cursor = selectedBounds.left;
      sorted.forEach((node) => {
        updateCanvasNode(node.id, { position: { ...node.position, x: Math.round(cursor) } });
        cursor += node.size.width + gap;
      });
      return;
    }

    if (mode === 'distributeY') {
      if (selectedNodes.length < 3) {
        return;
      }
      const sorted = [...selectedNodes].sort((a, b) => a.position.y - b.position.y);
      const totalHeight = sorted.reduce((sum, node) => sum + node.size.height, 0);
      const gap = (selectedBounds.bottom - selectedBounds.top - totalHeight) / (sorted.length - 1);
      let cursor = selectedBounds.top;
      sorted.forEach((node) => {
        updateCanvasNode(node.id, { position: { ...node.position, y: Math.round(cursor) } });
        cursor += node.size.height + gap;
      });
      return;
    }

    selectedNodes.forEach((node) => {
      const nextPosition = { ...node.position };
      if (mode === 'left') {
        nextPosition.x = selectedBounds.left;
      }
      if (mode === 'centerX') {
        nextPosition.x = Math.round(selectedBounds.centerX - node.size.width / 2);
      }
      if (mode === 'right') {
        nextPosition.x = selectedBounds.right - node.size.width;
      }
      if (mode === 'top') {
        nextPosition.y = selectedBounds.top;
      }
      if (mode === 'centerY') {
        nextPosition.y = Math.round(selectedBounds.centerY - node.size.height / 2);
      }
      if (mode === 'bottom') {
        nextPosition.y = selectedBounds.bottom - node.size.height;
      }
      updateCanvasNode(node.id, { position: nextPosition });
    });
  }

  function startNodeDrag(event: PointerEvent<HTMLDivElement>, nodeId: string) {
    if ((event.target as HTMLElement).closest('button, input, select, textarea, .connection-handle, .node-resize-handle')) {
      return;
    }
    if (event.button !== 0) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    focusCanvas();
    beginInteraction();
    const additive = event.shiftKey || event.ctrlKey || event.metaKey;
    const node = nodes.find((item) => item.id === nodeId);
    if (!node) {
      return;
    }
    if (!selectedCanvasNodeIds.includes(nodeId)) {
      selectCanvasNode(nodeId, additive ? 'add' : 'replace');
    }
    const dragIds = selectedCanvasNodeIds.includes(nodeId) ? selectedCanvasNodeIds : [nodeId];
    setDraggingNodeIds(dragIds);
    dragRef.current = {
      kind: 'node',
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      nodeOrigins: nodes
        .filter((item) => dragIds.includes(item.id))
        .map((item) => ({ id: item.id, x: item.position.x, y: item.position.y })),
    };
    capturePointer(event.pointerId);
  }

  function startNodeResize(event: PointerEvent<HTMLButtonElement>, node: CanvasNodeData, handle: ResizeHandle) {
    if (event.button !== 0) {
      return;
    }
    if (node.type !== 'text' && node.type !== 'image') {
      return;
    }
    if (node.type === 'image' && handle !== 'corner') {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    focusCanvas();
    beginInteraction();
    setDraggingNodeIds([node.id]);
    selectCanvasNode(node.id, 'replace');
    dragRef.current = {
      kind: 'resize',
      pointerId: event.pointerId,
      nodeId: node.id,
      handle,
      startX: event.clientX,
      startY: event.clientY,
      originSize: node.size,
    };
    capturePointer(event.pointerId);
  }

  function startConnect(event: PointerEvent<HTMLButtonElement>, node: CanvasNodeData, handle: CanvasEdgeHandle) {
    event.preventDefault();
    event.stopPropagation();
    beginInteraction();
    setConnectionActionMenu(null);
    setMenu(null);
    const fromPortId = sourcePortForNode(node);
    if (!fromPortId) {
      pushToast({ tone: 'error', title: '暂不支持该连接', detail: '当前节点没有可连接的输出端口。' });
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const handleCenter = toWorld(rect.left + rect.width / 2, rect.top + rect.height / 2);
    dragRef.current = {
      kind: 'connect',
      pointerId: event.pointerId,
      fromNodeId: node.id,
      fromHandle: handle,
      fromPortId,
      startWorld: handleCenter,
      currentWorld: handleCenter,
    };
    applyConnectionDraftPreview(handleCenter, handleCenter);
    selectCanvasNode(node.id, 'replace');
    capturePointer(event.pointerId);
  }

  function startCanvasPointer(event: PointerEvent<HTMLDivElement>) {
    if (isInteractiveTarget(event.target)) {
      return;
    }
    if (event.button === 2) {
      return;
    }
    event.preventDefault();
    focusCanvas();
    setMenu(null);
    setConnectionActionMenu(null);

    if (event.button === 1) {
      beginInteraction();
      setIsPanning(true);
      dragRef.current = {
        kind: 'pan',
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        originX: viewportRef.current.x,
        originY: viewportRef.current.y,
      };
      capturePointer(event.pointerId);
      return;
    }

    if (event.button !== 0) {
      return;
    }

    selectCanvasEdge(undefined);
    beginInteraction();
    const screen = toCanvasScreen(event.clientX, event.clientY);
    const world = toWorld(event.clientX, event.clientY);
    const additive = event.shiftKey || event.ctrlKey || event.metaKey;
    selectionBoxRef.current = { start: screen, current: screen, startWorld: world, currentWorld: world, additive };
    applySelectionPreview(screen, screen);
    dragRef.current = { kind: 'select', pointerId: event.pointerId, additive };
    capturePointer(event.pointerId);
  }

  function moveDrag(event: PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();

    scheduleDragFrame(event.clientX, event.clientY);
  }

  function completeConnection(event: PointerEvent<HTMLDivElement>, drag: Extract<DragState, { kind: 'connect' }>) {
    const element = document.elementFromPoint(event.clientX, event.clientY);
    const target = element?.closest<HTMLElement>('[data-connect-target]');
    const hoveredNode = element?.closest<HTMLElement>('.node-position');
    const targetNodeId = target?.dataset.connectTarget;
    const hoveredNodeId = hoveredNode?.dataset.nodeId;
    const fromNode = nodes.find((node) => node.id === drag.fromNodeId);
    if (!fromNode) {
      pushToast({ tone: 'error', title: '连接失败', detail: '起点节点不存在。' });
      return;
    }

    let toNode = nodes.find((node) => node.id === targetNodeId);
    if (!toNode && hoveredNodeId && hoveredNodeId !== fromNode.id) {
      const hovered = nodes.find((node) => node.id === hoveredNodeId);
      pushToast({
        tone: 'error',
        title: '连接目标不兼容',
        detail: hovered
          ? `无法把当前输出连接到“${hovered.title}”。请拖到兼容节点，或拖到空白处选择下一步操作。`
          : '请拖到兼容节点，或拖到空白画布选择下一步操作。',
      });
      return;
    }

    const movedDistance = Math.hypot(drag.currentWorld.x - drag.startWorld.x, drag.currentWorld.y - drag.startWorld.y);
    if (!toNode && (hoveredNodeId === fromNode.id || movedDistance < 24)) {
      pushToast({ tone: 'error', title: '连接未完成', detail: '请从手柄拖到兼容节点，或拖到空白画布选择下一步操作。' });
      return;
    }

    if (!toNode) {
      const position = toWorld(event.clientX, event.clientY);
      setConnectionActionMenu({
        x: event.clientX,
        y: event.clientY,
        world: position,
        fromNodeId: fromNode.id,
        fromHandle: drag.fromHandle,
        fromPortId: drag.fromPortId,
      });
      return;
    }

    if (toNode.id === fromNode.id) {
      pushToast({ tone: 'error', title: '连接失败', detail: '不能连接到自身节点。' });
      return;
    }

    const edge = connectCanvasNodes(fromNode, drag.fromHandle, drag.fromPortId, toNode);
    if (edge) {
      pushToast({ tone: 'success', title: '已创建节点连接' });
    } else {
      pushToast({ tone: 'error', title: '连接未创建', detail: '两个端口类型不匹配，或这两个节点之间已经有相同连接。' });
    }
  }

  function commitLiveInteraction(drag: DragState | null) {
    if (drag?.kind === 'node') {
      const preview = previewPositionsRef.current;
      if (preview?.size) {
        moveCanvasNodesBatch(
          Array.from(preview, ([id, position]) => ({ id, position })),
        );
      }
    }
    if (drag?.kind === 'resize') {
      const nextSize = previewSizesRef.current?.get(drag.nodeId);
      if (nextSize) {
        updateCanvasNode(drag.nodeId, { size: nextSize });
      }
    }
    if (drag?.kind === 'pan') {
      const nextViewport = viewportRef.current;
      setLiveViewport(nextViewport);
      commitViewport(nextViewport);
    }
    clearNodePreviewPositions();
    clearNodePreviewSizes();
  }

  function cleanupInteractionState() {
    clearSnapGuidePreview();
    clearSelectionPreview();
    clearConnectionDraftPreview();
    clearConnectTargetPreview();
    setIsInteracting(false);
    setIsPanning(false);
    setDraggingNodeIds([]);
    selectionBoxRef.current = null;
    dragRef.current = null;
    dragPointRef.current = null;
  }

  function finalizeInteraction(
    event?: PointerEvent<HTMLDivElement>,
    options: { completeConnection?: boolean; completeSelection?: boolean; releasePointer?: boolean; commitPreview?: boolean } = {},
  ) {
    let drag = dragRef.current;
    if (!drag || (event && drag.pointerId !== event.pointerId)) {
      return;
    }
    flushPendingDragFrame();
    drag = dragRef.current ?? drag;
    if (event && options.releasePointer) {
      releasePointer(event.pointerId);
    }

    const currentSelectionBox = selectionBoxRef.current;
    const finalSelectionBox = drag.kind === 'select' && currentSelectionBox && dragPointRef.current
      ? {
          ...currentSelectionBox,
          current: toCanvasScreen(dragPointRef.current.clientX, dragPointRef.current.clientY),
          currentWorld: clientToWorld(dragPointRef.current.clientX, dragPointRef.current.clientY),
        }
      : currentSelectionBox;

    if (drag.kind === 'select' && finalSelectionBox && options.completeSelection) {
      const width = Math.abs(finalSelectionBox.current.x - finalSelectionBox.start.x);
      const height = Math.abs(finalSelectionBox.current.y - finalSelectionBox.start.y);
      const selected = width < 4 && height < 4
        ? []
        : spatialIndexRef.current
          .queryRect({
            left: Math.min(finalSelectionBox.startWorld.x, finalSelectionBox.currentWorld.x),
            right: Math.max(finalSelectionBox.startWorld.x, finalSelectionBox.currentWorld.x),
            top: Math.min(finalSelectionBox.startWorld.y, finalSelectionBox.currentWorld.y),
            bottom: Math.max(finalSelectionBox.startWorld.y, finalSelectionBox.currentWorld.y),
          })
          .filter((node) => isNodeInsideBox(node, finalSelectionBox))
          .map((node) => node.id);
      selectCanvasNodes(finalSelectionBox.additive ? Array.from(new Set([...selectedCanvasNodeIds, ...selected])) : selected);
    }

    if (drag.kind === 'connect' && options.completeConnection && event) {
      completeConnection(event, drag);
    }

    if (options.commitPreview === false) {
      clearNodePreviewPositions({ resetDom: true });
      clearNodePreviewSizes({ resetDom: true });
    } else {
      commitLiveInteraction(drag);
    }
    cleanupInteractionState();
  }

  function stopDrag(event: PointerEvent<HTMLDivElement>) {
    finalizeInteraction(event, { completeConnection: true, completeSelection: true, releasePointer: true });
  }

  function cancelDrag(event: PointerEvent<HTMLDivElement>) {
    finalizeInteraction(event, { completeConnection: false, completeSelection: false, releasePointer: true, commitPreview: false });
  }

  function zoomCanvas(event: WheelEvent<HTMLDivElement>) {
    if (isInteractiveTarget(event.target)) {
      return;
    }
    event.preventDefault();
    const screenPoint = toCanvasScreen(event.clientX, event.clientY);
    const nextZoom = viewportRef.current.zoom * Math.exp(-normalizeWheelDelta(event) * WHEEL_ZOOM_INTENSITY);
    zoomViewportAtScreenPoint(nextZoom, screenPoint, { persist: false });
    beginInteraction();
    scheduleInteractionCommit();
  }

  function openContextMenu(event: MouseEvent<Element>) {
    event.preventDefault();
    const nodeId = (event.target as HTMLElement).closest<HTMLElement>('.node-position')?.dataset.nodeId;
    const edgeId = (event.target as HTMLElement).closest<SVGPathElement>('[data-edge-id]')?.dataset.edgeId;
    const world = toWorld(event.clientX, event.clientY);
    setMenu({ x: event.clientX, y: event.clientY, world, nodeId, edgeId });
    setConnectionActionMenu(null);
    if (nodeId) {
      selectCanvasNode(nodeId, 'replace');
    } else if (edgeId) {
      selectCanvasEdge(edgeId);
    }
  }

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    if (files.length) {
      await addImageFiles(files, menu?.world ?? { x: 140, y: 140 });
    }
    event.target.value = '';
    setMenu(null);
  }

  async function pasteImageAt(position = menu?.world ?? { x: 140, y: 140 }) {
    try {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const type = item.types.find((value) => value.startsWith('image/'));
        if (type) {
          const blob = await item.getType(type);
          await addImageFile(new File([blob], 'pasted-image.png', { type }), position);
          return;
        }
      }
      pushToast({ tone: 'error', title: '剪贴板没有图片' });
    } catch {
      pushToast({ tone: 'error', title: '无法读取剪贴板', detail: '浏览器可能未授权剪贴板读取。' });
    } finally {
      setMenu(null);
    }
  }

  async function generateForNode(node: CanvasNodeData) {
    const previewNode = isImageGeneratorNode(node) ? createAutoImagePreviewNode(node) : undefined;
    const result = await runCanvasNode(node.id);
    if (!previewNode) {
      return;
    }

    if (!result.ok) {
      updateCanvasNode(previewNode.id, {
        status: 'error',
        error: result.error ?? '图片生成失败',
      });
      return;
    }

    const generatedAssetIds = uniqueAssetIds(result.outputs?.imageAssetIds ?? []);
    if (!generatedAssetIds.length) {
      updateCanvasNode(previewNode.id, {
        status: 'error',
        error: '本次生成没有返回图片。',
      });
      return;
    }

    const generatedPrompt = result.outputs?.generationHistory?.[0]?.prompt ?? node.prompt ?? '';
    updateCanvasNode(previewNode.id, {
      assetId: generatedAssetIds[0],
      outputAssetIds: generatedAssetIds,
      displayAspectRatio: node.generationConfig?.aspectRatio,
      prompt: generatedPrompt ? `来源：${node.title}\n\n${generatedPrompt}` : `来源：${node.title}`,
      status: 'success',
      error: undefined,
    });
  }

  const deleteSelectedCanvasItems = useStableEvent(async () => {
    const selectedNodeIds = selectedCanvasNodeIdsRef.current;
    if (selectedNodeIds.length) {
      await deleteNodesWithAssets(selectedNodeIds);
      return;
    }
    const selectedEdgeId = selectedCanvasEdgeIdRef.current;
    if (selectedEdgeId) {
      deleteCanvasEdge(selectedEdgeId);
    }
  });

  const pasteImageFromClipboard = useStableEvent((event: ClipboardEvent) => {
    const imageItem = Array.from(event.clipboardData?.items ?? []).find((item) => item.type.startsWith('image/'));
    if (!imageItem) {
      return;
    }
    event.preventDefault();
    const file = imageItem.getAsFile();
    if (file) {
      void addImageFile(file, { x: 160, y: 160 });
    }
  });

  useCanvasKeyboardShortcuts({
    canvasRef,
    deleteSelectedCanvasItems,
    pasteImageFromClipboard,
  });

  const stableStartNodeDrag = useStableEvent(startNodeDrag);
  const stableStartNodeResize = useStableEvent(startNodeResize);
  const stableHandleNodeSelect = useStableEvent(handleNodeSelect);
  const stableStartConnect = useStableEvent(startConnect);
  const stableNodeDelete = useStableEvent((id: string) => {
    void deleteNodesWithAssets([id]);
  });
  const stableNodeGenerate = useStableEvent((node: CanvasNodeData) => {
    void generateForNode(node);
  });
  const stableOpenImagePreview = useStableEvent((assetId: string, title: string) => {
    openImagePreview(assetId, title);
  });
  const stableDownloadImage = useStableEvent((assetId: string, title: string) => {
    void downloadImageAsset(assetId, title);
  });

  return (
    <section className="canvas-stage">
      <input ref={fileInputRef} type="file" accept="image/png,image/jpeg,image/webp" multiple hidden onChange={handleFileChange} />
      <input ref={canvasImportRef} type="file" accept="application/json,.json" hidden onChange={(event) => void importCanvasFile(event)} />
      <div
        className={[
          'workflow-canvas',
          'free-canvas',
          'canvas-root',
          dragOver ? 'is-drag-over' : '',
          isInteracting ? 'is-interacting' : '',
          isPanning ? 'is-panning' : '',
          lowEffects ? 'is-low-effects' : '',
          canvasPrefs.reduceTransparency ? 'reduce-transparency' : '',
          aiAssistantCollapsed ? 'ai-assistant-collapsed' : 'ai-assistant-expanded',
          themeMode === 'light' ? 'theme-light' : 'theme-dark',
          'reduce-motion',
        ].filter(Boolean).join(' ')}
        ref={canvasRef}
        tabIndex={0}
        onPointerDown={startCanvasPointer}
        onPointerMove={moveDrag}
        onPointerUp={stopDrag}
        onPointerCancel={cancelDrag}
        onLostPointerCapture={() => {
          finalizeInteraction(undefined, { completeConnection: false, releasePointer: false, commitPreview: false });
        }}
        onWheel={zoomCanvas}
        onAuxClick={(event) => {
          if (event.button === 1) {
            event.preventDefault();
          }
        }}
        onContextMenu={openContextMenu}
        onDragOver={(event) => {
          event.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={async (event) => {
          event.preventDefault();
          setDragOver(false);
          const assistantImagePayload = event.dataTransfer.getData(AI_ASSISTANT_IMAGE_DRAG_TYPE);
          if (assistantImagePayload) {
            try {
              const payload = JSON.parse(assistantImagePayload) as AssistantImageDragPayload;
              if (payload.dataUrl && payload.mimeType) {
                await addAssistantImageAsset({
                  id: payload.assetId || payload.id || createAssetId('assistant-image'),
                  name: payload.name || 'ai-assistant-image.png',
                  mimeType: payload.mimeType,
                  dataUrl: payload.dataUrl,
                  createdAt: new Date().toISOString(),
                }, toWorld(event.clientX, event.clientY));
                return;
              }
            } catch {
              pushToast({ tone: 'error', title: '无法读取 AI 助手图片' });
              return;
            }
          }
          const files = Array.from(event.dataTransfer.files);
          if (files.length) {
            await addImageFiles(files, toWorld(event.clientX, event.clientY));
          }
        }}
      >
        <div
          className="canvas-grid"
          ref={canvasGridRef}
          style={{
            '--grid-x': `${liveViewport.x}px`,
            '--grid-y': `${liveViewport.y}px`,
            '--grid-size': `${Math.max(18, Math.round(32 * liveViewport.zoom))}px`,
          } as CSSProperties}
        />

        <GlassPanel className="canvas-topbar canvas-float floating-glass-toolbar">
          <div className="canvas-brand">
            <Layers3 size={18} />
            <strong>AI 节点画布</strong>
            <span>{nodes.length} 个节点 / {canvasEdges.length} 条连线</span>
          </div>
          <div className="canvas-topbar-actions">
            <GlassButton className="compact-button" onClick={() => addNode('api', toWorld(window.innerWidth / 2 - 520, 180))}>
              <Settings2 size={15} /> API 设置
            </GlassButton>
            <GlassButton className="compact-button" onClick={() => addNode('prompt', toWorld(window.innerWidth / 2 - 240, 180))}>
              <MessageSquare size={15} /> Prompt
            </GlassButton>
            <GlassButton className="compact-button" onClick={() => addNode('model-call', toWorld(window.innerWidth / 2, 180))}>
              <Send size={15} /> 模型调用
            </GlassButton>
            <GlassButton className="compact-button" onClick={() => addImagePreviewNode(toWorld(window.innerWidth / 2 + 220, 180))}>
              <ImageIcon size={15} /> 图片预览
            </GlassButton>
            <GlassButton className="compact-button" onClick={() => addNode('result', toWorld(window.innerWidth / 2 + 440, 180))}>
              <ImageIcon size={15} /> 结果
            </GlassButton>
            <GlassButton className="compact-button" variant="primary" onClick={() => void runSelectedNode()}>
              <Play size={15} /> 运行
            </GlassButton>
            <GlassButton className="compact-button" variant="warning" onClick={stopRunningNodes}>
              <Square size={15} /> 停止
            </GlassButton>
            <GlassButton className="compact-button" onClick={() => canvasImportRef.current?.click()}>
              <Upload size={15} /> 导入
            </GlassButton>
            <GlassButton className="compact-button" variant="danger" onClick={clearCanvas}>
              <Trash2 size={15} /> 清空
            </GlassButton>
            <GlassButton className="compact-button" active={canvasPrefs.showMinimap} onClick={() => updateCanvasPrefs({ showMinimap: !canvasPrefs.showMinimap })}>
              <MapIcon size={15} /> 小地图
            </GlassButton>
            <GlassButton className="compact-button" active={knowledgePanelOpen} onClick={() => setKnowledgePanelOpen((value) => !value)}>
              <BookOpen size={15} /> 知识库
            </GlassButton>
            <GlassButton
              className={`compact-button system-announcement-trigger ${seenAnnouncementVersion !== systemAnnouncement.version ? 'is-unread' : ''}`}
              title="查看系统公告"
              onClick={openSystemAnnouncement}
            >
              <BellRing size={15} /> 公告
            </GlassButton>
            <GlassButton
              className="compact-button theme-toggle-button"
              active={themeMode === 'light'}
              title={themeMode === 'light' ? '切换到夜间模式' : '切换到日间模式'}
              onClick={toggleThemeMode}
            >
              {themeMode === 'light' ? <Moon size={15} /> : <SunMedium size={15} />}
              {themeMode === 'light' ? '夜间' : '日间'}
            </GlassButton>
            <GlassButton className="compact-button" onClick={() => setLogsOpen((value) => !value)}>
              <TerminalSquare size={15} /> 日志 {logs.length}
            </GlassButton>
          </div>
        </GlassPanel>

        {announcementOpen ? (
          <SystemAnnouncementModal announcement={systemAnnouncement} onDismiss={dismissSystemAnnouncement} />
        ) : null}

        <div
          className="canvas-world free-canvas-world"
          ref={worldElementRef}
          style={{
            transform: `translate3d(${liveViewport.x}px, ${liveViewport.y}px, 0) scale(${liveViewport.zoom})`,
          }}
        >
          <svg className="canvas-edge-layer">
            {canvasEdges.map((edge: CanvasEdgeData) => {
              const from = nodeById.get(edge.fromNodeId);
              const to = nodeById.get(edge.toNodeId);
              if (!from || !to) {
                return null;
              }
              const runningEdge = isNodeRunning(from.status) || isNodeRunning(to.status);
              const pathD = edgePath(nodeHandlePoint(from, edge.fromHandle), nodeHandlePoint(to, edge.toHandle));
              const edgeHovered = edgeCutAction?.edgeId === edge.id;
              return (
                <g key={edge.id}>
                  <path
                    ref={(element) => registerEdgeElement(edge.id, 'visible', element)}
                    data-edge-id={edge.id}
                    className={[
                      'canvas-edge',
                      'connection-path',
                      selectedCanvasEdgeId === edge.id ? 'is-selected active' : '',
                      edgeHovered ? 'is-edge-hovered' : '',
                      runningEdge ? 'is-running active' : '',
                      `canvas-edge--${edge.type}`,
                    ].filter(Boolean).join(' ')}
                    d={pathD}
                  />
                  <path
                    ref={(element) => registerEdgeElement(edge.id, 'hit', element)}
                    data-edge-id={edge.id}
                    className="canvas-edge-hit-path"
                    d={pathD}
                    onClick={(event) => {
                      event.stopPropagation();
                      selectCanvasEdge(edge.id);
                    }}
                    onMouseEnter={(event) => showEdgeCutAction(edge.id, event)}
                    onMouseMove={(event) => showEdgeCutAction(edge.id, event)}
                    onMouseLeave={scheduleHideEdgeCutAction}
                    onContextMenu={openContextMenu}
                  />
                </g>
              );
            })}
            <path
              ref={registerConnectionDraftElement}
              className="canvas-edge connection-path canvas-edge--draft active"
              style={{ display: 'none' }}
            />
          </svg>

          {edgeCutAction ? (
            <button
              className="edge-cut-button"
              type="button"
              title="断开连接"
              style={{
                left: edgeCutAction.world.x,
                top: edgeCutAction.world.y,
              }}
              onPointerEnter={clearEdgeCutHideTimer}
              onPointerLeave={scheduleHideEdgeCutAction}
              onPointerDown={(event) => {
                event.stopPropagation();
              }}
              onClick={(event) => {
                event.stopPropagation();
                cutCanvasEdge(edgeCutAction.edgeId);
              }}
            >
              <Scissors size={16} />
            </button>
          ) : null}

          {nodes.map((node) => (
            <div
              key={node.id}
              ref={(element) => registerNodeElement(node.id, element)}
              className={`node-position ${draggingNodeIds.includes(node.id) ? 'is-dragging' : ''}`}
              data-node-id={node.id}
              style={{ transform: `translate3d(${node.position.x}px, ${node.position.y}px, 0)` }}
            >
              <MemoCanvasNode
                node={node}
                textProviders={textProviders}
                imageProviders={imageProviders}
                selected={selectedCanvasNodeIds.includes(node.id)}
                isConnectTarget={false}
                inputSummary={isModelCallNode(node) ? inputSummaryByNodeId.get(node.id) : undefined}
                referenceAssetIds={isModelCallNode(node) ? inputReferenceAssetIdsByNodeId.get(node.id) : undefined}
                inputPreviewAssetIds={node.type === 'image' ? inputPreviewAssetIdsByNodeId.get(node.id) : undefined}
                inputPreviewSourceState={node.type === 'image' ? inputPreviewSourceStateByNodeId.get(node.id) : undefined}
                onPointerDown={stableStartNodeDrag}
                onSelect={stableHandleNodeSelect}
                onDelete={stableNodeDelete}
                onPatch={updateCanvasNode}
                onGenerate={stableNodeGenerate}
                onOpenImagePreview={stableOpenImagePreview}
                onDownloadImage={stableDownloadImage}
                onConnectStart={stableStartConnect}
                onResizeStart={stableStartNodeResize}
              />
            </div>
          ))}

          <div
            ref={(element) => registerSnapGuideElement('vertical', element)}
            className="canvas-snap-guide canvas-snap-guide--vertical"
            style={{ display: 'none' }}
          />
          <div
            ref={(element) => registerSnapGuideElement('horizontal', element)}
            className="canvas-snap-guide canvas-snap-guide--horizontal"
            style={{ display: 'none' }}
          />
        </div>

        {knowledgePanelOpen ? (
          <KnowledgeBasePanel
            projectId={currentProjectId}
            nodes={nodes}
            edges={canvasEdges}
            selectedNode={selectedNode}
            initialPosition={{
              x: Math.max(16, getCanvasSize().width - 876),
              y: 86,
            }}
            onCreateAcceptanceFixture={createAcceptanceFixture}
            onClose={() => setKnowledgePanelOpen(false)}
          />
        ) : null}

        <AIAssistantSidebar
          projectId={currentProjectId ?? 'default'}
          selectedNodes={selectedNodes}
          activeTextProvider={activeTextProvider}
          onCreateImageNodeFromAsset={(asset, screenPoint) => addAssistantImageAsset(
            asset,
            screenPoint ? toWorld(screenPoint.x, screenPoint.y) : undefined,
          )}
          onAppendPromptToSelectedNodes={appendPromptToSelectedNodes}
          onCollapsedChange={setAiAssistantCollapsed}
        />

        <div ref={registerSelectionBoxElement} className="canvas-selection-box" style={{ display: 'none' }} />

        <GlassPanel className="canvas-float canvas-zoom">
          <GlassButton className="icon-button" title="缩小" onClick={() => zoomViewportFromCenter(1 / BUTTON_ZOOM_FACTOR)}>
            <Minus size={16} />
          </GlassButton>
          <span>{Math.round(liveViewport.zoom * 100)}%</span>
          <GlassButton className="icon-button" title="放大" onClick={() => zoomViewportFromCenter(BUTTON_ZOOM_FACTOR)}>
            <Plus size={16} />
          </GlassButton>
          <GlassButton onClick={resetViewport}>适应视图</GlassButton>
        </GlassPanel>

        <GlassPanel className="canvas-float canvas-hint">
          左键框选 / 滚轮缩放 / 按住鼠标滚轮移动画布 / 右键菜单 / Delete 删除
        </GlassPanel>

        {connectionActionMenu ? (
          <ConnectionActionMenu
            state={connectionActionMenu}
            onSelect={(type) => createNodeFromConnectionAction(type, connectionActionMenu)}
            onClose={() => setConnectionActionMenu(null)}
          />
        ) : null}

        {menu ? (
          <GlassPanel className="canvas-menu" style={{ left: menu.x, top: menu.y }}>
            <MenuItem icon={<Upload size={16} />} onClick={() => fileInputRef.current?.click()}>
              上传
            </MenuItem>
            <MenuItem icon={<Type size={16} />} onClick={() => addNode('text')}>
              添加文本节点
            </MenuItem>
            <MenuItem icon={<ImageIcon size={16} />} onClick={() => addImagePreviewNode()}>
              添加图片预览节点
            </MenuItem>
            <MenuItem icon={<Send size={16} />} onClick={() => addImageGenerationNode()}>
              添加图片生成节点
            </MenuItem>
            <MenuItem icon={<FileVideo size={16} />} onClick={() => addNode('video')}>
              添加视频节点
            </MenuItem>
            <MenuItem icon={<FileAudio size={16} />} onClick={() => addNode('audio')}>
              添加音频节点
            </MenuItem>
            <MenuItem icon={<Bot size={16} />} onClick={() => addNode('agent')}>
              添加Agent节点
            </MenuItem>
            <MenuItem icon={<Maximize2 size={16} />} onClick={() => { resetViewport(); setMenu(null); }}>
              适应屏幕
            </MenuItem>
            <div className="canvas-menu-separator" role="separator" />
            <MenuItem icon={<Clipboard size={16} />} onClick={() => void pasteImageAt()}>
              粘贴
            </MenuItem>
          </GlassPanel>
        ) : null}

        {previewImage ? (
          <ImagePreviewModal
            image={previewImage}
            onClose={() => setPreviewImage(null)}
            onDownload={stableDownloadImage}
          />
        ) : null}

        <GlassPanel className="canvas-inspector canvas-float">
          <div className="canvas-inspector-header">
            <div>
              <p className="eyebrow">Inspector</p>
              <strong>{selectedNode ? '节点属性' : '未选中节点'}</strong>
            </div>
            <PanelRight size={18} />
          </div>
          {selectedNode ? (
            <div className="canvas-inspector-body">
              <label>
                <span>节点名称</span>
                <input
                  value={selectedNode.title}
                  onPointerDown={stopNodeInput}
                  onChange={(event) => updateCanvasNode(selectedNode.id, { title: event.target.value })}
                />
              </label>
              <label>
                <span>节点类型</span>
                <input value={typeMeta[selectedNode.type].label} readOnly />
              </label>
              {selectedNode.generationConfig ? (
                <>
                  <label>
                    <span>模型服务商</span>
                    <select
                      value={selectedNode.generationConfig.providerId}
                      onPointerDown={stopNodeInput}
                      onChange={(event) => {
                        const provider = selectedNode.generationConfig?.mode === 'image'
                          ? imageProviders.find((item) => item.id === event.target.value)
                          : textProviders.find((item) => item.id === event.target.value);
                        updateCanvasNode(selectedNode.id, {
                          generationConfig: {
                            ...selectedNode.generationConfig!,
                            providerId: event.target.value,
                            model: provider?.model ?? selectedNode.generationConfig!.model,
                          },
                        });
                      }}
                    >
                      {(selectedNode.generationConfig.mode === 'image' ? imageProviders : textProviders).map((provider) => (
                        <option key={provider.id} value={provider.id}>
                          {'profileName' in provider ? provider.profileName : provider.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <span>模型</span>
                    <input
                      value={selectedNode.generationConfig.model}
                      onPointerDown={stopNodeInput}
                      onChange={(event) => updateCanvasNode(selectedNode.id, {
                        generationConfig: { ...selectedNode.generationConfig!, model: event.target.value },
                      })}
                    />
                  </label>
                </>
              ) : null}
              {selectedNode.type !== 'image' ? (
                <label>
                  <span>Prompt</span>
                  <textarea
                    value={selectedNode.prompt ?? ''}
                    onPointerDown={stopNodeInput}
                    onChange={(event) => updateCanvasNode(selectedNode.id, { prompt: event.target.value })}
                  />
                </label>
              ) : null}
              <div className="canvas-inspector-status">
                <span className={`canvas-node-status-dot canvas-node-status-dot--${canvasStatusClass(selectedNode.status)}`} />
                <span>{canvasStatusLabel(selectedNode.status)}</span>
              </div>
              {selectedNode.generationConfig?.mode === 'image' ? (
                <GenerationHistoryPanel
                  node={selectedNode}
                  expanded={expandedHistoryNodeIds.has(selectedNode.id)}
                  onToggle={() => toggleGenerationHistory(selectedNode.id)}
                  onSetOutput={(item) => setHistoryItemAsOutput(selectedNode, item)}
                  onCreateNode={(item) => createNodeFromHistoryItem(selectedNode, item)}
                  onDeleteItem={(item) => void deleteHistoryItem(selectedNode, item)}
                  onOpenImagePreview={stableOpenImagePreview}
                />
              ) : null}
              {selectedNode.error ? (
                <details className="canvas-inspector-error">
                  <summary>错误信息</summary>
                  <pre>{selectedNode.error}</pre>
                </details>
              ) : null}
              <div className="canvas-inspector-actions">
                {selectedNode.type !== 'image' ? (
                  <GlassButton variant="primary" onClick={() => void generateForNode(selectedNode)}>
                    <Play size={15} /> 测试单节点运行
                  </GlassButton>
                ) : null}
                <GlassButton variant="danger" onClick={() => void deleteNodesWithAssets([selectedNode.id])}>
                  <Trash2 size={15} /> 删除节点
                </GlassButton>
              </div>
            </div>
          ) : (
            <p className="muted-text">选择一个节点后，可在这里编辑标题、Prompt、模型与查看运行状态。API Key 不会显示在属性面板中。</p>
          )}
        </GlassPanel>

        {canvasPrefs.showMinimap ? (
          <GlassPanel className="canvas-minimap canvas-float" onClick={focusMinimapPoint}>
            <div className="canvas-minimap-title">
              <MapIcon size={14} />
              <span>Minimap</span>
            </div>
            <div className="canvas-minimap-stage">
              {nodes.map((node) => (
                <span
                  key={node.id}
                  className={`canvas-minimap-node ${selectedCanvasNodeIds.includes(node.id) ? 'is-selected' : ''}`}
                  style={{
                    left: `${((node.position.x - minimapBounds.left) / minimapBounds.width) * 100}%`,
                    top: `${((node.position.y - minimapBounds.top) / minimapBounds.height) * 100}%`,
                    width: `${Math.max(2, (node.size.width / minimapBounds.width) * 100)}%`,
                    height: `${Math.max(2, (node.size.height / minimapBounds.height) * 100)}%`,
                  }}
                />
              ))}
              <span
                className="canvas-minimap-viewport"
                style={minimapViewportStyle(minimapBounds)}
              />
            </div>
          </GlassPanel>
        ) : null}

        <GlassPanel className="canvas-status-bar canvas-float">
          <span>{nodes.length} nodes</span>
          <span>{canvasEdges.length} edges</span>
          <label>
            <input
              type="checkbox"
              checked={canvasPrefs.reduceTransparency}
              onChange={(event) => updateCanvasPrefs({ reduceTransparency: event.target.checked })}
            />
            减少透明
          </label>
        </GlassPanel>

        {selectedNodes.length ? (
          <GlassPanel className="canvas-float selected-node-mini">
            <div className="selected-node-mini-main">
              <div>
                <strong>{selectedNodes.length === 1 ? selectedNodes[0].title : `${selectedNodes.length} 个节点`}</strong>
                <span>{selectedNodes.length === 1 ? typeMeta[selectedNodes[0].type].label : '多选'}</span>
              </div>
              {selectedImagePreviewNodes.length ? (
                <div className="selected-node-image-tools" aria-label="图片预览显示">
                  <button
                    className="icon-button"
                    type="button"
                    title={`隐藏所选 ${selectedImagePreviewNodes.length} 个图片缩略图`}
                    disabled={selectedHiddenImagePreviewCount === selectedImagePreviewNodes.length}
                    onPointerDown={(event) => event.stopPropagation()}
                    onClick={(event) => {
                      event.stopPropagation();
                      setSelectedImagePreviewMode('hidden');
                    }}
                  >
                    <EyeOff size={15} />
                  </button>
                  <button
                    className="icon-button"
                    type="button"
                    title={`折叠所选 ${selectedImagePreviewNodes.length} 个图片为卡片`}
                    disabled={selectedCollapsedImagePreviewCount === selectedImagePreviewNodes.length}
                    onPointerDown={(event) => event.stopPropagation()}
                    onClick={(event) => {
                      event.stopPropagation();
                      setSelectedImagePreviewMode('collapsed');
                    }}
                  >
                    <Layers3 size={15} />
                  </button>
                  <button
                    className="icon-button"
                    type="button"
                    title="打开所选图片预览"
                    disabled={selectedHiddenImagePreviewCount + selectedCollapsedImagePreviewCount === 0}
                    onPointerDown={(event) => event.stopPropagation()}
                    onClick={(event) => {
                      event.stopPropagation();
                      restoreSelectedImagePreviews();
                    }}
                  >
                    <Eye size={15} />
                  </button>
                </div>
              ) : null}
              <button
                className="icon-button selected-node-delete"
                type="button"
                title="删除所选节点"
                onPointerDown={(event) => event.stopPropagation()}
                onClick={(event) => {
                  event.stopPropagation();
                  void deleteSelectedCanvasItems();
                }}
              >
                <Trash2 size={15} />
              </button>
            </div>
            {selectedNodes.length ? (
              <div className="selected-node-align-tools" aria-label="对齐所选节点">
                <button className="icon-button" type="button" title="左对齐" disabled={selectedNodes.length < 2} onPointerDown={(event) => event.stopPropagation()} onClick={() => alignSelectedNodes('left')}>
                  <AlignStartVertical size={15} />
                </button>
                <button className="icon-button" type="button" title="水平居中对齐" disabled={selectedNodes.length < 2} onPointerDown={(event) => event.stopPropagation()} onClick={() => alignSelectedNodes('centerX')}>
                  <AlignCenterVertical size={15} />
                </button>
                <button className="icon-button" type="button" title="右对齐" disabled={selectedNodes.length < 2} onPointerDown={(event) => event.stopPropagation()} onClick={() => alignSelectedNodes('right')}>
                  <AlignEndVertical size={15} />
                </button>
                <button className="icon-button" type="button" title="顶部对齐" disabled={selectedNodes.length < 2} onPointerDown={(event) => event.stopPropagation()} onClick={() => alignSelectedNodes('top')}>
                  <AlignStartHorizontal size={15} />
                </button>
                <button className="icon-button" type="button" title="垂直居中对齐" disabled={selectedNodes.length < 2} onPointerDown={(event) => event.stopPropagation()} onClick={() => alignSelectedNodes('centerY')}>
                  <AlignCenterHorizontal size={15} />
                </button>
                <button className="icon-button" type="button" title="底部对齐" disabled={selectedNodes.length < 2} onPointerDown={(event) => event.stopPropagation()} onClick={() => alignSelectedNodes('bottom')}>
                  <AlignEndHorizontal size={15} />
                </button>
                <button className="icon-button" type="button" title="横向等距分布" disabled={selectedNodes.length < 3} onPointerDown={(event) => event.stopPropagation()} onClick={() => alignSelectedNodes('distributeX')}>
                  <AlignCenterHorizontal size={15} />
                </button>
                <button className="icon-button" type="button" title="纵向等距分布" disabled={selectedNodes.length < 3} onPointerDown={(event) => event.stopPropagation()} onClick={() => alignSelectedNodes('distributeY')}>
                  <AlignCenterVertical size={15} />
                </button>
                <button className="icon-button" type="button" title="吸附到网格" onPointerDown={(event) => event.stopPropagation()} onClick={() => alignSelectedNodes('grid')}>
                  <Layers3 size={15} />
                </button>
              </div>
            ) : null}
          </GlassPanel>
        ) : selectedCanvasEdgeId ? (
          <GlassPanel className="canvas-float selected-node-mini">
            <strong>已选择连线</strong>
            <span>按 Delete 删除</span>
          </GlassPanel>
        ) : null}

        <GlassPanel className={`canvas-log-drawer ${logsOpen ? 'is-open' : ''} ${canvasPrefs.showMinimap ? 'has-minimap' : ''}`}>
          <div className="canvas-log-header">
            <strong>运行日志</strong>
            <div>
              <button className="ghost-button compact-button" type="button" onClick={clearLogs}>清空</button>
              <button className="ghost-button compact-button" type="button" onClick={() => setLogsOpen(false)}>收起</button>
            </div>
          </div>
          <div className="canvas-log-list">
            {logs.length === 0 ? <p>暂无运行日志</p> : null}
            {logs.map((log) => (
              <article className={`canvas-log-item canvas-log-item--${log.status}`} key={log.id}>
                <span>{log.status === 'success' ? '成功' : log.status === 'failed' ? '失败' : '运行中'}</span>
                <strong>{log.message}</strong>
                <small>{log.providerName} / {log.model} / {new Date(log.startedAt).toLocaleString()}</small>
                {log.contextUsage ? (
                  <small>
                    上下文 {log.contextUsage.totalTokens}/{log.contextUsage.inputBudgetTokens} tokens
                    {log.contextUsage.truncated ? ' / 已截断' : ''}
                  </small>
                ) : null}
                {log.knowledgeSources?.length ? (
                  <div className="canvas-log-knowledge">
                    <small>知识命中</small>
                    {log.knowledgeSources.map((source) => (
                      <div className="canvas-log-knowledge-row" key={`${log.id}-${source.id}`}>
                        <span className={`canvas-log-hit-mode is-${source.retrievalMode}`}>
                          {retrievalModeLabels[source.retrievalMode]}
                        </span>
                        <strong>{source.title}</strong>
                        <small>{formatKnowledgeSourceMeta(source)}</small>
                      </div>
                    ))}
                  </div>
                ) : null}
                {log.error ? <pre>{log.error}</pre> : null}
              </article>
            ))}
          </div>
        </GlassPanel>
      </div>
    </section>
  );
}
