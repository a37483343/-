import {
  Bot,
  Clipboard,
  FileAudio,
  FileVideo,
  Image as ImageIcon,
  Maximize2,
  MessageSquare,
  Send,
  Settings2,
  ShoppingBag,
  Type,
  Upload,
  X,
} from 'lucide-react';
import type { CSSProperties, ChangeEvent, MouseEvent, PointerEvent, ReactNode, RefObject, SetStateAction, WheelEvent } from 'react';
import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { canConnectPorts, getNodeDefinition, getPortDefinition, PORTS } from '../canvas/nodeRegistry';
import { rerunMetaInstructionNodeBranches, runCanvasNode } from '../canvas/execution/canvasRunner';
import {
  ECOMMERCE_POSTER_NODE_TYPE,
  isMetaInstructionNodeType,
  metaInstructionNodeLabel,
} from '../canvas/metaInstructionKinds';
import { appendPromptToNodes, createImageNodeFromAsset } from '../canvas/canvasCommands';
import { cleanupCanvasStorage } from '../canvas/canvasCleanup';
import {
  extractCodexImagePrompts,
  stitchImageAssetsVertically,
  type CodexImageStitchResult,
  type CodexImageWorkflowOptions,
  type CodexImageWorkflowResult,
} from '../canvas/codexImageWorkflow';
import { buildCanvasSpatialIndex } from '../canvas/canvasSpatialIndex';
import {
  GENERATED_IMAGE_NODE_SIZE_CONSTRAINTS,
  imagePreviewNodeSizeForAspectRatioString,
  imagePreviewNodeSizeForAsset,
} from '../canvas/imageNodeSizing';
import {
  compareReferenceInputEdges,
  isReferenceInputHandle,
  referenceInputHandleForIndex,
  referenceInputSlotLabel,
  referenceInputSlotPoint,
  type ReferenceInputSlot,
} from '../canvas/referenceInputSlots';
import {
  collectGeneratorReferenceAssetIds,
  createGeneratorTextInputSource,
  previewAssetIdsForGeneratorSource,
  type GeneratorTextInputSource,
} from '../canvas/generatorInputSources';
import { codexImageFailureDetail, fetchCodexAssetBlob, generateCodexImageAndWait, type CodexImageReferenceInput } from '../services/codexSidecar';
import { collectCodexSkillImportFiles, dispatchCodexSkillDrop } from '../codex/codexSkillDrop';
import { resolveImageGenerationDimensions } from '../services/imageDimensions';
import type { ImageGenerationSize, ProviderConfig } from '../services/llm';
import {
  OPENAI_IMAGE_DEFAULT_MODEL,
  canonicalOpenAIImageModel,
  openAIImageModelForSize,
} from '../services/llm/openaiImageModels';
import {
  normalizeGptImageApiAspectRatio,
  normalizeGptImageApiTargetDimensions,
} from '../services/imageResolutionPresets';
import {
  DEFAULT_TEXT_MODEL,
  DEFAULT_TEXT_PROVIDER_ID,
  defaultTextModelOption,
  modelForTextProvider,
  textProviderSupportsModel,
} from '../services/llm/textModels';
import { listKnowledge } from '../knowledge-base/knowledgeStore';
import {
  readProjectKnowledgeVectorIndexStatus,
  type KnowledgeVectorIndexStatus,
} from '../knowledge-base/knowledgeVectorSearch';
import { useCanvasInteractionLayer } from '../hooks/useCanvasInteractionLayer';
import type { CanvasSnapGuide } from '../hooks/useCanvasInteractionLayer';
import { useCanvasCommands } from '../canvas/hooks/useCanvasCommands';
import { useCanvasRenderDiagnostics } from '../canvas/hooks/useCanvasRenderDiagnostics';
import { useNodeDragController, type NodeDragSession, type NodeDragSnapInput } from '../canvas/hooks/useNodeDragController';
import { useApiStore } from '../store/apiStore';
import {
  resolveCodexAuthConfig,
  useAgentEngineStore,
} from '../store/agentEngineStore';
import { useGeneratedHistoryStore } from '../store/generatedHistoryStore';
import { createWorkflowId, deferWorkflowPersistence, useWorkflowStore } from '../store/workflowStore';
import { selectCanvasEdges as selectCanvasDataEdges, selectCanvasNodes as selectCanvasDataNodes, useCanvasDataStore } from '../stores/canvasDataStore';
import { useCanvasInteractionStore } from '../stores/canvasInteractionStore';
import { setCanvasInteractionMode } from '../stores/canvasInteractionModeStore';
import { releaseCanvasAssetPreviewUrls } from '../stores/canvasAssetStore';
import { useToastStore } from '../store/toastStore';
import type {
  CanvasEdgeData,
  CanvasEdgeHandle,
  CanvasNodeData,
  CanvasNodeType,
  CanvasPanMode,
  CanvasPoint,
  CanvasSize,
  CanvasViewport,
  CanvasGenerationConfig,
  CanvasImagePreviewSourceState,
  CanvasGenerationHistoryItem,
  CanvasMetaInstructionBranch,
  CanvasMetaInstructionState,
} from '../types';
import {
  createAssetId,
  createImageThumbnailFromBlob,
  deleteImageAssets,
  ensureImageAssetPreview,
  fileToDataUrl,
  getImageAsset,
  saveImageAsset,
  type ImageAssetRecord,
} from '../utils/assetRepository';
import { markCanvasPerf, timeCanvasPerf } from '../utils/canvasPerf';
import { readStorage, removeStorage, writeStorage } from '../utils/storage';
import {
  getLatestSystemAnnouncement,
  SYSTEM_ANNOUNCEMENT_SEEN_KEY,
  subscribeSystemAnnouncementUpdates,
} from '../system-announcements/announcements';
import { GlassButton } from './ui/GlassButton';
import { GlassPanel } from './ui/GlassPanel';
import {
  AIAssistantSidebar,
  AI_ASSISTANT_COLLAPSED_KEY,
  AI_ASSISTANT_IMAGE_DRAG_TYPE,
  type AssistantImageDragPayload,
} from './AIAssistantSidebar';
import type { AssistantImageAttachment } from '../assistant/assistantTypes';
import { imageFilesFromDataTransfer } from '../utils/imageTransfer';
import { CanvasTopbar } from './canvas/CanvasTopbar';
import { CanvasHud, type CanvasMinimapNodeItem, type CanvasSelectedNodeSummary } from './canvas/CanvasHud';
import { CanvasInspector } from './canvas/CanvasInspector';
import { GeneratedHistoryPanel } from './canvas/GeneratedHistoryPanel';
import { CanvasViewport as CanvasViewportLayer } from '../canvas/layers/CanvasViewport';
import { EdgeLayer } from '../canvas/layers/EdgeLayer';
import { InteractionLayer } from '../canvas/layers/InteractionLayer';
import { NodeLayer } from '../canvas/layers/NodeLayer';
import { ApiSettingsPanel, ImagePreviewModal, type ImagePreviewGalleryItem, type ImagePreviewSelection } from './canvas/CanvasNodeCard';
import { ImageEditWorkspace } from './canvas/image-edit/ImageEditWorkspace';
import { SelectionLayer, WorldSelectionLayer } from '../canvas/layers/SelectionLayer';
import type { GeneratedHistoryItem } from '../utils/generatedHistoryStorage';

const LazyKnowledgeBasePanel = lazy(() => (
  import('./KnowledgeBasePanel').then((module) => ({ default: module.KnowledgeBasePanel }))
));
const LazySystemAnnouncementModal = lazy(() => (
  import('./SystemAnnouncementModal').then((module) => ({ default: module.SystemAnnouncementModal }))
));
const LazyCanvasLogDrawer = lazy(() => (
  import('./canvas/CanvasLogDrawer').then((module) => ({ default: module.CanvasLogDrawer }))
));

const DEFAULT_MIN_ZOOM = 0.25;
const ABSOLUTE_MIN_ZOOM = 0.08;
const MAX_ZOOM = 1.8;
const WHEEL_ZOOM_INTENSITY = 0.0018;
const MAX_WHEEL_DELTA = 120;
const BUTTON_ZOOM_FACTOR = 1.12;
const FIT_VIEW_PADDING_SCREEN = 160;
const MIN_ZOOM_FIT_PADDING_SCREEN = 96;
const FIT_VIEW_MIN_SCREEN_SIZE: CanvasSize = { width: 320, height: 240 };
const FIT_VIEW_ZOOM_HEADROOM = 0.92;
const CANVAS_SAFE_AREA_EDGE_MARGIN = 24;
const CANVAS_SAFE_AREA_MARGIN = 18;
const MINIMAP_MIN_WIDTH = 3200;
const MINIMAP_MIN_HEIGHT = 2200;
const MINIMAP_PADDING = 420;
const MINIMAP_NODE_DIMENSION = 'var(--canvas-minimap-node-size, 12px)';
const SNAP_THRESHOLD_SCREEN = 8;
const SNAP_GRID_SIZE = 32;
const CANVAS_CULLING_NODE_THRESHOLD = 80;
const CANVAS_IMAGE_CULLING_NODE_THRESHOLD = 10;
const CANVAS_UI_SESSION_KEY = 'dark-ai-canvas-ui-session-v1';

interface CanvasUiSessionState {
  projectId: string;
  surface: 'image-edit';
  nodeId: string;
}
const CANVAS_LOW_EFFECT_IMAGE_NODE_THRESHOLD = 10;
const CANVAS_CULLING_OVERSCAN_SCREEN = 1400;
const CANVAS_IMAGE_CULLING_OVERSCAN_SCREEN = 520;
const CANVAS_EDGE_CULLING_PADDING = 360;
const PAN_CULLING_REFRESH_INTERVAL_MS = 125;
const PAN_CULLING_REFRESH_MIN_SCREEN = 260;
const PAN_CULLING_REFRESH_THRESHOLD_RATIO = 0.45;
const NODE_SNAP_MAX_NODES = 40;
const NODE_SNAP_MAX_IMAGES = 0;
const NODE_DRAG_EDGE_SYNC_INTERVAL = 1;
const AUTO_IMAGE_PREVIEW_NODE_SIZE: CanvasSize = { width: 760, height: 500 };
const AUTO_IMAGE_PREVIEW_OFFSET_X = 120;
const AUTO_IMAGE_PREVIEW_OFFSET_Y = 48;
const CODEX_IMAGE_GENERATION_TIMEOUT_MS = 600000;
const IMAGE_PREVIEW_COLLAPSED_SIZE: CanvasSize = { width: 360, height: 96 };
const AGENT_COMPACT_NODE_SIZE: CanvasSize = { width: 240, height: 44 };
const ENABLE_NODE_ALIGNMENT_SNAP_DURING_DRAG = false;
const DROPPED_IMAGE_NODE_GAP = 32;
const DROPPED_IMAGE_NODE_COLUMNS = 3;
const SOURCE_HANDLE_OFFSET = 0;
const TARGET_INPUT_OFFSET = 0;
const KNOWLEDGE_PANEL_OPEN_KEY = 'dark-ai-knowledge-panel-open-v1';
const CANVAS_THEME_MODE_KEY = 'dark-ai-canvas-theme-mode-v1';
const CANVAS_PAN_MODE_KEY = 'dark-ai-canvas-pan-mode-v1';
type CanvasThemeMode = 'dark' | 'light';
const GENERATOR_INPUT_PORTS = {
  generatorPromptIn: PORTS.generatorPromptIn,
  generatorReferencesIn: PORTS.generatorReferencesIn,
  imageIn: PORTS.imageIn,
} as const;
const CODEX_ASPECT_RATIO_OPTIONS = ['1:1', '2:3', '3:2', '3:4', '4:3', '4:5', '5:4', '9:16', '16:9', '21:9', '2:1', '1:2', '3:1', '1:3'] as const satisfies readonly CanvasGenerationConfig['aspectRatio'][];
const CODEX_ASPECT_RATIO_LABELS: Record<CanvasGenerationConfig['aspectRatio'], string> = {
  '1:1': '方图',
  '2:3': '竖图',
  '3:2': '横图',
  '3:4': '竖图',
  '4:3': '横图',
  '4:5': '竖图',
  '5:4': '横图',
  '9:16': '手机竖屏',
  '16:9': '横屏',
  '21:9': '超宽屏',
  '2:1': '宽横图',
  '1:2': '长竖图',
  '3:1': '超宽图',
  '1:3': '超长图',
};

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

const defaultTextProviderId = DEFAULT_TEXT_PROVIDER_ID;
const defaultTextModel = DEFAULT_TEXT_MODEL;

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

interface MetaInstructionWriteOptions {
  run?: boolean;
  imageProviderId?: string;
  imageModel?: string;
  imageAspectRatio?: CanvasGenerationConfig['aspectRatio'];
  imageSize?: ImageGenerationSize;
  branchCount?: number;
  imageConcurrency?: number;
}

const META_INSTRUCTION_DEFAULT_IMAGE_CONCURRENCY = 2;

function normalizeMetaInstructionBranchCount(count?: number) {
  return Number.isFinite(count) ? Math.min(12, Math.max(1, Math.round(count!))) : undefined;
}

function normalizeMetaInstructionImageConcurrency(concurrency?: number) {
  return Number.isFinite(concurrency)
    ? Math.min(4, Math.max(1, Math.round(concurrency!)))
    : META_INSTRUCTION_DEFAULT_IMAGE_CONCURRENCY;
}

function hasTextProviderConfig(provider: ProviderConfig | undefined, model?: string) {
  const selectedModel = model?.trim() || provider?.model.trim();
  return Boolean(provider?.baseUrl.trim() && provider.apiKey.trim() && selectedModel);
}

function isVerifiedTextProvider(provider: ProviderConfig | undefined, model?: string) {
  return Boolean(
    provider &&
      provider.status === 'success' &&
      hasTextProviderConfig(provider, model) &&
      (!model || textProviderSupportsModel(provider, model)),
  );
}

function canAttemptTextProvider(provider: ProviderConfig | undefined, model?: string) {
  return Boolean(
    provider &&
      provider.status !== 'error' &&
      hasTextProviderConfig(provider, model) &&
      (!model || textProviderSupportsModel(provider, model)),
  );
}

function resolveMetaInstructionPlanningConfig(
  node: CanvasNodeData,
  textProviders: ProviderConfig[],
  activeProviderId: string,
) {
  const config = node.generationConfig?.mode === 'text' || node.generationConfig?.mode === 'agent'
    ? node.generationConfig
    : undefined;
  const currentProvider = textProviders.find((provider) => provider.id === config?.providerId);
  const currentModel = config?.model?.trim() || currentProvider?.model || defaultTextModel;
  const activeProvider = textProviders.find((provider) => provider.id === activeProviderId);
  const defaultModelProvider = textProviders.find((provider) => provider.id === defaultTextProviderId);
  const defaultModelProviders = textProviders.filter((provider) => textProviderSupportsModel(provider, defaultTextModel));

  const selectedProvider =
    (isVerifiedTextProvider(currentProvider, currentModel) ? currentProvider : undefined) ??
    defaultModelProviders.find((provider) => isVerifiedTextProvider(provider, defaultTextModel)) ??
    (isVerifiedTextProvider(activeProvider) ? activeProvider : undefined) ??
    defaultModelProviders.find((provider) => canAttemptTextProvider(provider, defaultTextModel)) ??
    (canAttemptTextProvider(activeProvider) ? activeProvider : undefined) ??
    textProviders.find((provider) => isVerifiedTextProvider(provider)) ??
    textProviders.find((provider) => canAttemptTextProvider(provider)) ??
    defaultModelProvider ??
    textProviders[0];

  const selectedModel = selectedProvider === currentProvider
    ? modelForTextProvider(selectedProvider, currentModel, defaultTextModel)
    : modelForTextProvider(selectedProvider, textProviderSupportsModel(selectedProvider, defaultTextModel) ? defaultTextModel : undefined, defaultTextModel);

  return {
    providerId: selectedProvider?.id ?? defaultTextProviderId,
    model: selectedModel,
  };
}

function isNodeRunning(status: CanvasNodeData['status']) {
  return status === 'running' || status === 'generating';
}

function isNodeError(status: CanvasNodeData['status']) {
  return status === 'error' || status === 'failed';
}

function canvasRunErrorMessage(error: unknown, fallback = '图片生成失败') {
  if (error instanceof Error) {
    return error.message || error.name || fallback;
  }
  if (typeof error === 'string' && error.trim()) {
    return error.trim();
  }
  return fallback;
}

function expectedImageOutputCountForNode(node: CanvasNodeData) {
  return Math.max(
    1,
    node.metaInstructionState?.branchCount ?? 0,
    node.generationConfig?.count ?? 0,
  );
}

function nonEmptyUniqueMessages(messages: Array<string | undefined>) {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const message of messages) {
    const value = message?.trim();
    if (!value || seen.has(value)) {
      continue;
    }
    seen.add(value);
    result.push(value);
  }
  return result;
}

function metaInstructionBranchFailureMessages(branches: CanvasMetaInstructionBranch[]) {
  return nonEmptyUniqueMessages(branches
    .filter((branch) => branch.status === 'error')
    .map((branch, index) => {
      const detail = branch.error?.trim();
      if (detail && branch.title) {
        return `${branch.title}: ${detail}`;
      }
      return detail || `${branch.title || `分支 ${index + 1}`} 生成失败`;
    }));
}

function imagePreviewSourceStateForNode(node: CanvasNodeData): CanvasImagePreviewSourceState {
  const assetIds = previewAssetIdsForNode(node);
  const metaState = isMetaInstructionNodeType(node.type) ? node.metaInstructionState : undefined;
  const branches = metaState?.branches ?? [];
  const completedCount = assetIds.length;
  const branchFailedCount = branches.filter((branch) => branch.status === 'error').length;
  const runningCount = branches.filter((branch) => branch.status === 'running').length;
  const queuedCount = branches.filter((branch) => branch.status === 'queued').length;
  const expectedCount = Math.max(
    1,
    completedCount,
    branches.length,
    metaState?.branchCount ?? 0,
    node.generationConfig?.count ?? 0,
  );
  const failedCount = Math.max(
    branchFailedCount,
    isNodeError(node.status) && completedCount < expectedCount ? expectedCount - completedCount : 0,
  );
  const resolvedCount = completedCount + failedCount;
  const status = metaState?.status ?? node.status;
  const isRunning = resolvedCount < expectedCount && (
    isNodeRunning(node.status) ||
    status === 'planning' ||
    status === 'generating' ||
    runningCount > 0 ||
    queuedCount > 0
  );
  const failedMessages = nonEmptyUniqueMessages([
    ...metaInstructionBranchFailureMessages(branches),
    node.error,
  ]);

  return {
    sourceNodeId: node.id,
    sourceTitle: node.title,
    status,
    expectedCount,
    completedCount,
    failedCount,
    runningCount,
    queuedCount,
    isRunning,
    hasError: isNodeError(node.status) || status === 'error' || failedCount > 0,
    aspectRatio: metaState?.settings?.aspectRatio ?? node.generationConfig?.aspectRatio ?? node.displayAspectRatio,
    error: failedMessages[0],
    failedMessages: failedMessages.length ? failedMessages : undefined,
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
  const failedMessages = nonEmptyUniqueMessages([
    ...(current.failedMessages ?? []),
    ...(next.failedMessages ?? []),
    current.error,
    next.error,
  ]);
  return {
    sourceNodeId: current.sourceNodeId === next.sourceNodeId ? current.sourceNodeId : 'multiple',
    sourceTitle: current.sourceNodeId === next.sourceNodeId ? current.sourceTitle : '多来源生成结果',
    status: isRunning ? 'generating' : hasError ? 'error' : next.status,
    expectedCount: current.expectedCount + next.expectedCount,
    completedCount: current.completedCount + next.completedCount,
    failedCount: current.failedCount + next.failedCount,
    runningCount: current.runningCount + next.runningCount,
    queuedCount: current.queuedCount + next.queuedCount,
    isRunning,
    hasError,
    aspectRatio: current.aspectRatio === next.aspectRatio ? current.aspectRatio : undefined,
    error: failedMessages[0],
    failedMessages: failedMessages.length ? failedMessages : undefined,
  };
}

function isModelCallNode(node: CanvasNodeData) {
  return node.type === 'model-call' || node.type === 'generator';
}

function isImageGeneratorNode(node: CanvasNodeData) {
  return isModelCallNode(node) && node.generationConfig?.mode === 'image';
}

function isCodexImageGeneratorNode(node: CanvasNodeData) {
  return isImageGeneratorNode(node) && node.generationConfig?.providerId === 'codex-sidecar';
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

const EMPTY_CANVAS_NODES: CanvasNodeData[] = [];
const EMPTY_CANVAS_EDGES: CanvasEdgeData[] = [];
const EMPTY_MINIMAP_NODES: CanvasMinimapNodeItem[] = [];
const EMPTY_MINIMAP_STYLE: CSSProperties = {};
const EMPTY_MINIMAP_BOUNDS: MinimapBounds = {
  left: 0,
  top: 0,
  right: 1,
  bottom: 1,
  centerX: 0.5,
  centerY: 0.5,
  width: 1,
  height: 1,
  viewportLeft: 0,
  viewportTop: 0,
  viewportWidth: 1,
  viewportHeight: 1,
};
const knowledgeRecordCountCache = new Map<string, number>();

interface CanvasClipboard {
  nodes: CanvasNodeData[];
  edges: CanvasEdgeData[];
  pasteCount: number;
}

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

function screenToWorld(point: CanvasPoint, viewport: { x: number; y: number; zoom: number }) {
  const zoom = Math.max(viewport.zoom, ABSOLUTE_MIN_ZOOM);
  return {
    x: Math.round((point.x - viewport.x) / zoom),
    y: Math.round((point.y - viewport.y) / zoom),
  };
}

function normalizeViewport(viewport: CanvasViewport, minZoom = ABSOLUTE_MIN_ZOOM): CanvasViewport {
  return {
    x: Math.round(viewport.x),
    y: Math.round(viewport.y),
    zoom: Number(clamp(viewport.zoom, minZoom, MAX_ZOOM).toFixed(3)),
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
  minZoom = ABSOLUTE_MIN_ZOOM,
) {
  const zoom = Number(clamp(nextZoom, minZoom, MAX_ZOOM).toFixed(3));
  const currentZoom = Math.max(viewport.zoom, ABSOLUTE_MIN_ZOOM);
  const worldX = (screenPoint.x - viewport.x) / currentZoom;
  const worldY = (screenPoint.y - viewport.y) / currentZoom;

  return normalizeViewport({
    x: Math.round(screenPoint.x - worldX * zoom),
    y: Math.round(screenPoint.y - worldY * zoom),
    zoom,
  }, minZoom);
}

function isInteractiveTarget(target: EventTarget) {
  return Boolean(
    (target as HTMLElement).closest('button, input, select, textarea, a, .canvas-float, .canvas-menu, .connection-handle'),
  );
}

function isCanvasDoubleClickBlockedTarget(target: EventTarget) {
  return Boolean(
    (target as HTMLElement).closest([
      '.node-position',
      '[data-edge-id]',
      '.free-image',
      '.node-preview-stage',
      '.meta-branch-tile',
      '.meta-instruction-branch-row',
      '.image-preview-modal',
      '.canvas-float',
      '.canvas-menu',
      '.connection-handle',
      'button',
      'input',
      'select',
      'textarea',
      'a',
    ].join(', ')),
  );
}

function isPointInsideCanvasNode(root: HTMLElement | null, x: number, y: number) {
  if (!root) {
    return false;
  }

  const nodeElements = root.querySelectorAll<HTMLElement>('.node-position');
  for (const element of nodeElements) {
    const rect = element.getBoundingClientRect();
    if (
      rect.width > 0 &&
      rect.height > 0 &&
      x >= rect.left &&
      x <= rect.right &&
      y >= rect.top &&
      y <= rect.bottom
    ) {
      return true;
    }
  }
  return false;
}

function referenceSlotTargetFromElement(element: Element | null) {
  const slot = element?.closest<HTMLElement>('[data-reference-slot]');
  const nodeId = slot?.dataset.referenceSlotNodeId;
  const handle = slot?.dataset.referenceSlotHandle;
  if (!slot || !nodeId || !isReferenceInputHandle(handle)) {
    return undefined;
  }
  return { element: slot, nodeId, handle: handle as CanvasEdgeHandle };
}

function isEditableShortcutTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  return Boolean(target.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]')) ||
    target.isContentEditable;
}

function isAiAssistantTarget(target: EventTarget | null) {
  return target instanceof HTMLElement && Boolean(target.closest('.ai-assistant-sidebar'));
}

function isNodeInsideAiAssistant(node: Node | null) {
  if (!node) {
    return false;
  }
  const element = node instanceof HTMLElement ? node : node.parentElement;
  return Boolean(element?.closest('.ai-assistant-sidebar'));
}

function hasAiAssistantTextSelection() {
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed || !selection.rangeCount) {
    return false;
  }
  return isNodeInsideAiAssistant(selection.anchorNode) || isNodeInsideAiAssistant(selection.focusNode);
}

function shouldIgnoreCanvasKeyboardShortcut(target: EventTarget | null) {
  if (typeof document !== 'undefined' && document.querySelector('.image-edit-workspace')) {
    return true;
  }
  return isEditableShortcutTarget(target) || isAiAssistantTarget(target) || hasAiAssistantTextSelection();
}

function shouldIgnoreSpacePanShortcut(target: EventTarget | null) {
  if (isEditableShortcutTarget(target) || isAiAssistantTarget(target)) {
    return true;
  }
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  return Boolean(target.closest('button, [role="button"], input, textarea, select, a, .canvas-float, .canvas-menu, .image-preview-modal, .image-edit-workspace'));
}

function isSpaceKeyEvent(event: KeyboardEvent) {
  return event.code === 'Space' || event.key === ' ';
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

function useStableSelectedNodeSummaries(nodes: CanvasNodeData[]) {
  const summariesRef = useRef<CanvasSelectedNodeSummary[]>([]);
  const next = useMemo<CanvasSelectedNodeSummary[]>(() => nodes.map((node) => ({
    id: node.id,
    title: node.title,
    type: node.type,
  })), [nodes]);

  if (!sameSelectedNodeSummaryList(summariesRef.current, next)) {
    summariesRef.current = next;
  }

  return summariesRef.current;
}

function useStableInspectorNode(node?: CanvasNodeData) {
  const nodeRef = useRef<CanvasNodeData | undefined>(node);
  if (!sameInspectorNode(nodeRef.current, node)) {
    nodeRef.current = node;
  }
  return nodeRef.current;
}

function useStableKnowledgeGraph(nodes: CanvasNodeData[], edges: CanvasEdgeData[]) {
  const graphRef = useRef({ nodes, edges });
  if (!sameKnowledgeNodeList(graphRef.current.nodes, nodes) || !sameCanvasEdgeList(graphRef.current.edges, edges)) {
    graphRef.current = { nodes, edges };
  }
  return graphRef.current;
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

function sameSelectedNodeSummaryList(a: CanvasSelectedNodeSummary[], b: CanvasSelectedNodeSummary[]) {
  if (a === b) {
    return true;
  }
  if (a.length !== b.length) {
    return false;
  }
  return a.every((item, index) => {
    const other = b[index];
    return item.id === other.id && item.title === other.title && item.type === other.type;
  });
}

function sameInspectorNode(a?: CanvasNodeData, b?: CanvasNodeData) {
  if (a === b) {
    return true;
  }
  if (!a || !b) {
    return false;
  }
  return a.id === b.id &&
    a.type === b.type &&
    a.title === b.title &&
    a.assetId === b.assetId &&
    a.prompt === b.prompt &&
    a.textOutput === b.textOutput &&
    a.displayAspectRatio === b.displayAspectRatio &&
    a.status === b.status &&
    a.error === b.error &&
    a.generationConfig === b.generationConfig &&
    a.referencedAssetIds === b.referencedAssetIds &&
    a.outputAssetIds === b.outputAssetIds &&
    a.generationHistory === b.generationHistory;
}

function sameKnowledgeNode(a: CanvasNodeData, b: CanvasNodeData) {
  return a.id === b.id &&
    a.type === b.type &&
    a.title === b.title &&
    a.assetId === b.assetId &&
    a.prompt === b.prompt &&
    a.textOutput === b.textOutput &&
    a.createdAt === b.createdAt &&
    a.generationConfig === b.generationConfig &&
    a.referencedAssetIds === b.referencedAssetIds &&
    a.outputAssetIds === b.outputAssetIds;
}

function sameKnowledgeNodeList(a: CanvasNodeData[], b: CanvasNodeData[]) {
  if (a === b) {
    return true;
  }
  if (a.length !== b.length) {
    return false;
  }
  return a.every((node, index) => sameKnowledgeNode(node, b[index]));
}

function sameCanvasEdgeList(a: CanvasEdgeData[], b: CanvasEdgeData[]) {
  if (a === b) {
    return true;
  }
  if (a.length !== b.length) {
    return false;
  }
  return a.every((edge, index) => {
    const other = b[index];
    return edge.id === other.id &&
      edge.fromNodeId === other.fromNodeId &&
      edge.fromHandle === other.fromHandle &&
      edge.fromPortId === other.fromPortId &&
      edge.toNodeId === other.toNodeId &&
      edge.toHandle === other.toHandle &&
      edge.toPortId === other.toPortId &&
      edge.type === other.type;
  });
}

function uniqueAssetIds(assetIds: Array<string | undefined>) {
  return Array.from(new Set(assetIds.filter(Boolean) as string[]));
}

function blobToDataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('无法读取 Codex 图片。'));
    reader.readAsDataURL(blob);
  });
}

function useCanvasKeyboardShortcuts({
  canvasRef,
  copyCanvasSelection,
  deleteSelectedCanvasItems,
  pasteCanvasClipboard,
  pasteImageFromClipboard,
  undoCanvas,
}: {
  canvasRef: RefObject<HTMLDivElement | null>;
  copyCanvasSelection: () => boolean;
  deleteSelectedCanvasItems: () => void | Promise<void>;
  pasteCanvasClipboard: () => boolean;
  pasteImageFromClipboard: (event: ClipboardEvent) => void;
  undoCanvas: () => boolean;
}) {
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (shouldIgnoreCanvasKeyboardShortcut(event.target)) {
        return;
      }
      const isUndoShortcut = event.ctrlKey &&
        !event.altKey &&
        !event.metaKey &&
        !event.shiftKey &&
        (event.code === 'KeyZ' || event.key.toLowerCase() === 'z');
      if (isUndoShortcut) {
        event.preventDefault();
        undoCanvas();
        return;
      }
      const isCopyShortcut = event.ctrlKey &&
        !event.altKey &&
        !event.metaKey &&
        !event.shiftKey &&
        (event.code === 'KeyC' || event.key.toLowerCase() === 'c');
      if (isCopyShortcut) {
        if (copyCanvasSelection()) {
          event.preventDefault();
        }
        return;
      }
      const isPasteShortcut = event.ctrlKey &&
        !event.altKey &&
        !event.metaKey &&
        !event.shiftKey &&
        (event.code === 'KeyV' || event.key.toLowerCase() === 'v');
      if (isPasteShortcut && pasteCanvasClipboard()) {
        event.preventDefault();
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
      if (isEditableShortcutTarget(event.target) || isAiAssistantTarget(event.target)) {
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
  }, [canvasRef, copyCanvasSelection, deleteSelectedCanvasItems, pasteCanvasClipboard, pasteImageFromClipboard, undoCanvas]);
}

function isSupportedImageFile(file: File) {
  return file.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(file.name);
}

function isLikelyCodexSkillTransfer(dataTransfer: DataTransfer | null | undefined) {
  if (!dataTransfer) {
    return false;
  }
  const files = Array.from(dataTransfer.files ?? []);
  if (files.some((file) => file.name === 'SKILL.md' || /\.zip$/i.test(file.name))) {
    return true;
  }
  return Array.from(dataTransfer.items ?? []).some((item) => {
    const entry = item.webkitGetAsEntry();
    return Boolean(entry?.isDirectory || entry?.name === 'SKILL.md' || (entry?.name && /\.zip$/i.test(entry.name)));
  });
}

async function fileToAsset(file: File): Promise<ImageAssetRecord> {
  const [dataUrl, thumbnail] = await Promise.all([
    fileToDataUrl(file),
    createImageThumbnailFromBlob(file).catch(() => undefined),
  ]);
  return {
    id: createAssetId('asset'),
    name: file.name || 'uploaded-image',
    mimeType: file.type || 'image/png',
    dataUrl,
    createdAt: new Date().toISOString(),
    width: thumbnail?.originalWidth,
    height: thumbnail?.originalHeight,
    thumbnailDataUrl: thumbnail?.dataUrl,
    thumbnailWidth: thumbnail?.width,
    thumbnailHeight: thumbnail?.height,
    thumbnailGeneratedAt: thumbnail ? new Date().toISOString() : undefined,
    thumbnailMimeType: thumbnail?.mimeType,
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
    ...(node.imageEditState?.layers ?? []).map((layer) => layer.assetId),
    ...(node.imageEditState?.resultAssetIds ?? []),
  ];
}

function assistantContextAssetIdsForNode(node?: CanvasNodeData) {
  if (!node) {
    return [];
  }

  const currentAssetIds = previewAssetIdsForNode(node);
  if (currentAssetIds.length) {
    return currentAssetIds;
  }

  const imageEditResultAssetIds = node.imageEditState?.resultAssetIds ?? [];
  if (imageEditResultAssetIds.length) {
    return uniqueAssetIds(imageEditResultAssetIds);
  }

  const visibleLayerAssetIds = (node.imageEditState?.layers ?? [])
    .filter((layer) => layer.visible !== false)
    .map((layer) => layer.assetId);
  if (visibleLayerAssetIds.length) {
    return uniqueAssetIds(visibleLayerAssetIds);
  }

  const latestHistoryAssetId = (node.generationHistory ?? [])
    .find((item) => item.status !== 'error')?.assetId;
  return latestHistoryAssetId ? [latestHistoryAssetId] : [];
}

function uniqueImagePreviewItems(items: ImagePreviewGalleryItem[]) {
  const seen = new Set<string>();
  return items.filter((item) => {
    if (!item.assetId || seen.has(item.assetId)) {
      return false;
    }
    seen.add(item.assetId);
    return true;
  });
}

function titleForPreviewItem(title: string | undefined, fallback: string) {
  return title?.trim() || fallback;
}

function metaInstructionPreviewItems(node: CanvasNodeData) {
  return uniqueImagePreviewItems(
    (node.metaInstructionState?.branches ?? []).flatMap((branch, branchIndex) => (
      branch.assetIds.map((assetId, assetIndex) => ({
        assetId,
        title: titleForPreviewItem(
          branch.title,
          assetIndex > 0 ? `${node.title} ${branchIndex + 1}-${assetIndex + 1}` : `${node.title} ${branchIndex + 1}`,
        ),
      }))
    )),
  );
}

function outputPreviewItems(node: CanvasNodeData) {
  return uniqueImagePreviewItems(
    (node.outputAssetIds ?? []).map((assetId, index) => ({
      assetId,
      title: titleForPreviewItem(node.title, `输出图片 ${index + 1}`),
    })),
  );
}

function historyPreviewItems(node: CanvasNodeData) {
  return uniqueImagePreviewItems(
    (node.generationHistory ?? [])
      .filter((item) => item.status === 'success')
      .map((item, index) => ({
        assetId: item.assetId,
        title: titleForPreviewItem(item.prompt.split('\n')[0], `${node.title} 历史 ${index + 1}`),
      })),
  );
}

function assetPreviewItems(node: CanvasNodeData) {
  return node.assetId
    ? [{ assetId: node.assetId, title: titleForPreviewItem(node.title, '图片预览') }]
    : [];
}

function previewSelectionForAsset(assetId: string, title: string, nodes: CanvasNodeData[]): ImagePreviewSelection {
  const candidateGroups = nodes.flatMap((node) => [
    metaInstructionPreviewItems(node),
    outputPreviewItems(node),
    historyPreviewItems(node),
    assetPreviewItems(node),
  ]);
  const group = candidateGroups.find((items) => items.some((item) => item.assetId === assetId));
  const items = group?.length ? group : [{ assetId, title }];
  const index = Math.max(0, items.findIndex((item) => item.assetId === assetId));
  const current = items[index] ?? { assetId, title };
  return {
    ...current,
    items,
    index,
  };
}

function previewAssetIdsForNode(node?: CanvasNodeData) {
  return previewAssetIdsForGeneratorSource(node);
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

function textForAssistantNode(node?: CanvasNodeData) {
  return node?.textOutput?.trim() || node?.prompt?.trim() || '';
}

function collectAssistantUpstreamContext(
  selectedNodes: CanvasNodeData[],
  allNodes: CanvasNodeData[],
  edges: CanvasEdgeData[],
) {
  const nodeById = new Map(allNodes.map((node) => [node.id, node]));
  const incomingByNodeId = new Map<string, CanvasEdgeData[]>();
  edges.forEach((edge) => {
    const incoming = incomingByNodeId.get(edge.toNodeId) ?? [];
    incoming.push(edge);
    incomingByNodeId.set(edge.toNodeId, incoming);
  });

  const assetIds: string[] = [];
  const textSources: Array<{ nodeId: string; title: string; content: string }> = [];
  const seenAssetIds = new Set<string>();
  const seenTextNodeIds = new Set<string>();
  const visitedNodeIds = new Set<string>();

  function addAssetIds(ids: Array<string | undefined>) {
    ids.filter(Boolean).forEach((assetId) => {
      if (!assetId || seenAssetIds.has(assetId)) {
        return;
      }
      seenAssetIds.add(assetId);
      assetIds.push(assetId);
    });
  }

  function addTextSource(node: CanvasNodeData) {
    const content = textForAssistantNode(node);
    if (!content || seenTextNodeIds.has(node.id) || node.type === 'image' || node.type === 'result') {
      return;
    }
    seenTextNodeIds.add(node.id);
    textSources.push({
      nodeId: node.id,
      title: node.title.trim() || '上游文本',
      content,
    });
  }

  function visitUpstream(nodeId: string) {
    if (visitedNodeIds.has(nodeId)) {
      return;
    }
    visitedNodeIds.add(nodeId);

    (incomingByNodeId.get(nodeId) ?? []).forEach((edge) => {
      const source = nodeById.get(edge.fromNodeId);
      if (!source) {
        return;
      }
      addTextSource(source);
      addAssetIds(assistantContextAssetIdsForNode(source));
      visitUpstream(source.id);
    });
  }

  selectedNodes.forEach((node) => {
    addAssetIds(assistantContextAssetIdsForNode(node));
    visitUpstream(node.id);
  });

  return { assetIds, textSources };
}

const ASSISTANT_SELECTED_NODE_TEXT_LIMIT = 12000;
const ASSISTANT_SELECTED_NODE_OUTPUT_LIMIT = 6000;
const ASSISTANT_UPSTREAM_TEXT_LIMIT = 2200;
const ASSISTANT_CONTEXT_TOTAL_LIMIT = 36000;

function truncateAssistantContextText(value: string, limit: number) {
  const clean = value.trim();
  if (clean.length <= limit) {
    return clean;
  }
  return `${clean.slice(0, limit)}\n\n[内容较长，已截取前 ${limit} 字。]`;
}

function compactCodexWorkflowFailure(value: string, limit = 220) {
  const clean = value.replace(/\s+/g, ' ').trim();
  if (clean.length <= limit) {
    return clean;
  }
  return `${clean.slice(0, limit - 1)}…`;
}

function assistantContextTextForNodes(
  selectedNodes: CanvasNodeData[],
  allNodes: CanvasNodeData[],
  edges: CanvasEdgeData[],
) {
  if (!selectedNodes.length) {
    return '';
  }

  const upstream = collectAssistantUpstreamContext(selectedNodes, allNodes, edges);
  const nodeBlocks = selectedNodes.slice(0, 4).map((node, index) => {
    const config = node.generationConfig;
    const lines = [
      `${index + 1}. ${node.title} (${node.type})`,
      config ? `节点配置：模式=${config.mode}，文本/模型=${config.model || '未设置'}，分支/生成数量=${config.count || 1}，图片比例=${config.aspectRatio}，图片尺寸=${config.imageSize}` : '',
      node.prompt?.trim() ? `节点内置或当前 Prompt：\n${truncateAssistantContextText(node.prompt, ASSISTANT_SELECTED_NODE_TEXT_LIMIT)}` : '',
      node.textOutput?.trim() ? `节点已有输出：\n${truncateAssistantContextText(node.textOutput, ASSISTANT_SELECTED_NODE_OUTPUT_LIMIT)}` : '',
    ].filter(Boolean);
    return lines.join('\n');
  });

  const upstreamTextBlocks = upstream.textSources.slice(0, 8).map((source, index) => (
    `${index + 1}. ${source.title} (${source.nodeId})\n${truncateAssistantContextText(source.content, ASSISTANT_UPSTREAM_TEXT_LIMIT)}`
  ));

  return truncateAssistantContextText([
    '请把以下内容作为本次 AI 助手任务的主要上下文。若选中节点包含内置 Prompt 或模板，优先按该模板执行。',
    '',
    '当前选中节点完整信息：',
    ...nodeBlocks,
    upstreamTextBlocks.length ? '\n上游文本输入：' : '',
    ...upstreamTextBlocks,
    upstream.assetIds.length ? `\n选中或上游图片输入：检测到 ${upstream.assetIds.length} 张图片；发送到支持图片输入的助手时会作为参考图使用。请先识别图片中的产品/主体/包装文字/外观信息，再结合节点内置 Prompt 输出。` : '',
  ].filter(Boolean).join('\n\n'), ASSISTANT_CONTEXT_TOTAL_LIMIT);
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

function nodeConnectionFrame(node: CanvasNodeData): { x: number; y: number; width: number; height: number } {
  if (node.type === 'agent') {
    return {
      x: node.position.x,
      y: node.position.y,
      width: AGENT_COMPACT_NODE_SIZE.width,
      height: AGENT_COMPACT_NODE_SIZE.height,
    };
  }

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

function visibleConnectionHandleForEdgeHandle(handle: CanvasEdgeHandle) {
  if (handle === 'left' || handle === 'input') {
    return 'left';
  }
  if (handle === 'right' || handle === 'output') {
    return 'right';
  }
  return undefined;
}

function visibleConnectionHandleCenterPoint(
  canvasElement: HTMLDivElement | null,
  viewport: CanvasViewport,
  nodeId: string,
  handle: CanvasEdgeHandle,
) {
  const visibleHandle = visibleConnectionHandleForEdgeHandle(handle);
  if (!canvasElement || !visibleHandle) {
    return undefined;
  }

  const handles = canvasElement.querySelectorAll<HTMLElement>('.connection-handle[data-connect-source][data-connect-handle]');
  const element = Array.from(handles).find((item) => (
    item.dataset.connectSource === nodeId && item.dataset.connectHandle === visibleHandle
  ));
  if (!element) {
    return undefined;
  }

  const canvasRect = canvasElement.getBoundingClientRect();
  const handleRect = element.getBoundingClientRect();
  return screenToWorld({
    x: handleRect.left + handleRect.width / 2 - canvasRect.left,
    y: handleRect.top + handleRect.height / 2 - canvasRect.top,
  }, viewport);
}

function nodeHandlePoint(node: CanvasNodeData, handle: CanvasEdgeHandle, referenceSlotCount?: number): CanvasPoint {
  const frame = nodeConnectionFrame(node);
  const referencePoint = referenceInputSlotPoint(handle, frame, referenceSlotCount);
  if (referencePoint) {
    return referencePoint;
  }
  const centerY = frame.y + frame.height / 2;
  if (handle === 'input') {
    return { x: frame.x - TARGET_INPUT_OFFSET, y: centerY };
  }
  if (handle === 'left') {
    return { x: frame.x - SOURCE_HANDLE_OFFSET, y: centerY };
  }
  if (handle === 'right') {
    return { x: frame.x + frame.width + SOURCE_HANDLE_OFFSET, y: centerY };
  }
  return { x: frame.x + frame.width, y: centerY };
}

function edgePath(from: CanvasPoint, to: CanvasPoint) {
  const distance = Math.max(80, Math.abs(to.x - from.x) * 0.48);
  const direction = to.x >= from.x ? 1 : -1;
  return `M ${from.x} ${from.y} C ${from.x + direction * distance} ${from.y}, ${to.x - direction * distance} ${to.y}, ${to.x} ${to.y}`;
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
  canvasSize: { width: number; height: number },
): MinimapBounds {
  const fallbackRect: CanvasRect = {
    left: 0,
    top: 0,
    right: Math.max(1, canvasSize.width),
    bottom: Math.max(1, canvasSize.height),
    centerX: Math.max(1, canvasSize.width) / 2,
    centerY: Math.max(1, canvasSize.height) / 2,
    width: Math.max(1, canvasSize.width),
    height: Math.max(1, canvasSize.height),
  };
  const contentBounds = boundsForRects(nodes.map(nodeRect)) ?? fallbackRect;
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
    viewportLeft: 0,
    viewportTop: 0,
    viewportWidth: 1,
    viewportHeight: 1,
  };
}

function minimapViewportStyle(
  bounds: MinimapBounds,
  viewport: CanvasViewport,
  canvasSize: { width: number; height: number },
): CSSProperties {
  const viewportWidth = canvasSize.width / viewport.zoom;
  const viewportHeight = canvasSize.height / viewport.zoom;
  const viewportLeft = -viewport.x / viewport.zoom;
  const viewportTop = -viewport.y / viewport.zoom;
  const left = ((viewportLeft - bounds.left) / bounds.width) * 100;
  const top = ((viewportTop - bounds.top) / bounds.height) * 100;
  const right = left + (viewportWidth / bounds.width) * 100;
  const bottom = top + (viewportHeight / bounds.height) * 100;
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

function scheduleCanvasIdle(callback: () => void, timeout = 800) {
  if (typeof window === 'undefined') {
    return () => {};
  }

  const idleWindow = window as Window & {
    requestIdleCallback?: (callback: () => void, options?: { timeout?: number }) => number;
    cancelIdleCallback?: (handle: number) => void;
  };

  if (idleWindow.requestIdleCallback) {
    const handle = idleWindow.requestIdleCallback(callback, { timeout });
    return () => idleWindow.cancelIdleCallback?.(handle);
  }

  const handle = window.setTimeout(callback, 0);
  return () => window.clearTimeout(handle);
}

function expandedRect(rect: CanvasRect, padding: number): CanvasRect {
  const left = rect.left - padding;
  const top = rect.top - padding;
  const right = rect.right + padding;
  const bottom = rect.bottom + padding;
  return {
    left,
    top,
    right,
    bottom,
    centerX: left + (right - left) / 2,
    centerY: top + (bottom - top) / 2,
    width: right - left,
    height: bottom - top,
  };
}

function rectsIntersect(left: CanvasRect, right: CanvasRect) {
  return left.left <= right.right &&
    left.right >= right.left &&
    left.top <= right.bottom &&
    left.bottom >= right.top;
}

function viewportWorldRect(viewport: CanvasViewport, canvasSize: { width: number; height: number }, overscanScreen = CANVAS_CULLING_OVERSCAN_SCREEN) {
  const width = canvasSize.width / viewport.zoom;
  const height = canvasSize.height / viewport.zoom;
  const left = -viewport.x / viewport.zoom;
  const top = -viewport.y / viewport.zoom;
  return expandedRect({
    left,
    top,
    right: left + width,
    bottom: top + height,
    centerX: left + width / 2,
    centerY: top + height / 2,
    width,
    height,
  }, overscanScreen / viewport.zoom);
}

function canvasScreenRect(canvasSize: { width: number; height: number }): CanvasRect {
  const width = Math.max(1, canvasSize.width);
  const height = Math.max(1, canvasSize.height);
  return {
    left: 0,
    top: 0,
    right: width,
    bottom: height,
    centerX: width / 2,
    centerY: height / 2,
    width,
    height,
  };
}

function rectFromScreenBounds(left: number, top: number, right: number, bottom: number): CanvasRect {
  const width = Math.max(1, right - left);
  const height = Math.max(1, bottom - top);
  return {
    left,
    top,
    right: left + width,
    bottom: top + height,
    centerX: left + width / 2,
    centerY: top + height / 2,
    width,
    height,
  };
}

function minZoomForRect(rect: CanvasRect, viewportRect: CanvasRect, paddingScreen = MIN_ZOOM_FIT_PADDING_SCREEN) {
  const availableWidth = Math.max(FIT_VIEW_MIN_SCREEN_SIZE.width, viewportRect.width - paddingScreen * 2);
  const availableHeight = Math.max(FIT_VIEW_MIN_SCREEN_SIZE.height, viewportRect.height - paddingScreen * 2);
  const fitZoom = Math.min(
    1,
    availableWidth / Math.max(rect.width, 1),
    availableHeight / Math.max(rect.height, 1),
  );
  return Number(clamp(fitZoom * FIT_VIEW_ZOOM_HEADROOM, ABSOLUTE_MIN_ZOOM, DEFAULT_MIN_ZOOM).toFixed(3));
}

function viewportForRect(
  rect: CanvasRect,
  canvasSize: { width: number; height: number },
  options?: {
    paddingScreen?: number;
    minZoom?: number;
    safeViewport?: CanvasRect;
  },
): CanvasViewport {
  const paddingScreen = options?.paddingScreen ?? FIT_VIEW_PADDING_SCREEN;
  const safeViewport = options?.safeViewport ?? canvasScreenRect(canvasSize);
  const minZoom = options?.minZoom ?? ABSOLUTE_MIN_ZOOM;
  const availableWidth = Math.max(FIT_VIEW_MIN_SCREEN_SIZE.width, safeViewport.width - paddingScreen * 2);
  const availableHeight = Math.max(FIT_VIEW_MIN_SCREEN_SIZE.height, safeViewport.height - paddingScreen * 2);
  const zoom = Number(clamp(
    Math.min(1, availableWidth / Math.max(rect.width, 1), availableHeight / Math.max(rect.height, 1)),
    minZoom,
    1,
  ).toFixed(3));

  return normalizeViewport({
    x: Math.round(safeViewport.centerX - rect.centerX * zoom),
    y: Math.round(safeViewport.centerY - rect.centerY * zoom),
    zoom,
  }, minZoom);
}

function edgeWorldRect(from: CanvasPoint, to: CanvasPoint, padding: number): CanvasRect {
  const left = Math.min(from.x, to.x) - padding;
  const top = Math.min(from.y, to.y) - padding;
  const right = Math.max(from.x, to.x) + padding;
  const bottom = Math.max(from.y, to.y) + padding;
  return {
    left,
    top,
    right,
    bottom,
    centerX: left + (right - left) / 2,
    centerY: top + (bottom - top) / 2,
    width: right - left,
    height: bottom - top,
  };
}

function boundsForDraggedNodes(
  origins: Array<{ id: string; x: number; y: number; width: number; height: number }>,
) {
  return boundsForRects(
    origins.map((origin) => nodeRect({
      position: { x: origin.x, y: origin.y },
      size: { width: origin.width, height: origin.height },
    })),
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
  draggedIds: Set<string>,
  originBounds: CanvasRect,
  nodes: CanvasNodeData[],
  dx: number,
  dy: number,
  zoom: number,
  enableNodeSnap: boolean,
  spatialIndex?: { queryNear: (rect: CanvasRect, radius: number) => CanvasNodeData[] },
) {
  const threshold = SNAP_THRESHOLD_SCREEN / zoom;
  const movingRect = translateRect(originBounds, dx, dy);
  const staticNodes = enableNodeSnap
    ? (spatialIndex ? spatialIndex.queryNear(movingRect, threshold + 120) : nodes)
      .filter((node) => !draggedIds.has(node.id))
    : [];
  const xNodeMatch = enableNodeSnap ? axisSnapMatch(movingRect, staticNodes, 'x', threshold) : undefined;
  const yNodeMatch = enableNodeSnap ? axisSnapMatch(movingRect, staticNodes, 'y', threshold) : undefined;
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

function cloneCanvasNode(node: CanvasNodeData): CanvasNodeData {
  return {
    ...node,
    position: { ...node.position },
    size: { ...node.size },
    generationConfig: node.generationConfig ? { ...node.generationConfig } : undefined,
    outputAssetIds: node.outputAssetIds ? [...node.outputAssetIds] : undefined,
    generationHistory: node.generationHistory?.map((item) => ({ ...item })),
  };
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
  { type: 'text', title: '大模型语言', subtitle: 'Gemini、GPT5.5、DeepSeek 文本推理', icon: <Type size={19} /> },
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

interface CanvasCleanupDialogProps {
  running: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

function CanvasCleanupDialog({ running, onCancel, onConfirm }: CanvasCleanupDialogProps) {
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !running) {
        onCancel();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onCancel, running]);

  return (
    <div
      className="canvas-cleanup-dialog-backdrop"
      role="presentation"
      onPointerDown={(event) => {
        event.stopPropagation();
        if (event.target === event.currentTarget && !running) {
          onCancel();
        }
      }}
      onWheel={(event) => event.stopPropagation()}
    >
      <section
        className="canvas-cleanup-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="canvas-cleanup-dialog-title"
        onPointerDown={(event) => event.stopPropagation()}
      >
        <h2 id="canvas-cleanup-dialog-title">一键清理</h2>
        <p>确定要执行一键清理吗？</p>
        <small>
          会释放运行日志、临时预览状态、失效图片引用、无效生成历史和未被任何项目引用的图片资产。
          不会删除当前画布节点、提示词、有效生成图片、项目文件和知识库内容。
        </small>
        <div className="canvas-cleanup-dialog-actions">
          <GlassButton disabled={running} onClick={onCancel}>
            取消
          </GlassButton>
          <GlassButton variant="primary" disabled={running} onClick={onConfirm}>
            {running ? '清理中...' : '清理'}
          </GlassButton>
        </div>
      </section>
    </div>
  );
}

interface CodexAspectRatioDialogState {
  promptCount: number;
  missingCount: number;
  defaultRatio: CanvasGenerationConfig['aspectRatio'];
  imageSize: ImageGenerationSize;
}

interface CodexAspectRatioDialogProps {
  state: CodexAspectRatioDialogState;
  onCancel: () => void;
  onSelect: (aspectRatio: CanvasGenerationConfig['aspectRatio']) => void;
}

function CodexAspectRatioDialog({ state, onCancel, onSelect }: CodexAspectRatioDialogProps) {
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onCancel();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onCancel]);

  return (
    <div
      className="canvas-cleanup-dialog-backdrop codex-aspect-dialog-backdrop"
      role="presentation"
      onPointerDown={(event) => {
        event.stopPropagation();
        if (event.target === event.currentTarget) {
          onCancel();
        }
      }}
      onWheel={(event) => event.stopPropagation()}
    >
      <section
        className="canvas-cleanup-dialog codex-aspect-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="codex-aspect-dialog-title"
        onPointerDown={(event) => event.stopPropagation()}
      >
        <h2 id="codex-aspect-dialog-title">选择图片比例</h2>
        <p>
          Codex 内容里有 {state.missingCount}/{state.promptCount} 条图片提示词没有明确比例。请选择这些图片生成节点要使用的比例。
        </p>
        <div className="codex-aspect-grid">
          {CODEX_ASPECT_RATIO_OPTIONS.map((ratio) => {
            const dimensions = resolveImageGenerationDimensions(ratio, state.imageSize);
            return (
              <button
                key={ratio}
                className={ratio === state.defaultRatio ? 'is-default' : ''}
                type="button"
                onClick={() => onSelect(ratio)}
              >
                <strong>{ratio}</strong>
                <span>{CODEX_ASPECT_RATIO_LABELS[ratio]}</span>
                <small>{dimensions ? `${dimensions.width} x ${dimensions.height}` : state.imageSize}</small>
              </button>
            );
          })}
        </div>
        <div className="canvas-cleanup-dialog-actions">
          <GlassButton onClick={onCancel}>
            取消
          </GlassButton>
        </div>
      </section>
    </div>
  );
}


export function WorkflowCanvas() {
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const canvasGridRef = useRef<HTMLDivElement | null>(null);
  const worldElementRef = useRef<HTMLDivElement | null>(null);
  const apiSettingsRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const canvasImportRef = useRef<HTMLInputElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const dragFrameRef = useRef<number | null>(null);
  const dragPointRef = useRef<{ clientX: number; clientY: number } | null>(null);
  const suppressNodeClickSelectionRef = useRef<string | null>(null);
  const canvasClipboardRef = useRef<CanvasClipboard | null>(null);
  const interactionCommitTimerRef = useRef<number | null>(null);
  const edgeCutHideTimerRef = useRef<number | null>(null);
  const selectionBoxRef = useRef<SelectionBox | null>(null);
  const connectionTargetElementRef = useRef<HTMLElement | null>(null);
  const deferredSelectionFrameRef = useRef<number | null>(null);
  const cullingPerfKeyRef = useRef('');
  const recoveredViewportProjectRef = useRef<string | undefined>(undefined);
  const interactionActiveRef = useRef(false);
  const panningActiveRef = useRef(false);
  const panCullingViewportRef = useRef<CanvasViewport | null>(null);
  const panCullingSyncAtRef = useRef(0);
  const [canvasSize, setCanvasSize] = useState(() => ({
    width: typeof window === 'undefined' ? 1280 : window.innerWidth,
    height: typeof window === 'undefined' ? 720 : window.innerHeight,
  }));
  const [menu, setMenu] = useState<{ x: number; y: number; world: CanvasPoint; nodeId?: string; edgeId?: string } | null>(null);
  const [connectionActionMenu, setConnectionActionMenu] = useState<ConnectionActionMenuState | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [logsOpen, setLogsOpen] = useState(false);
  const [knowledgePanelOpen, setKnowledgePanelOpenState] = useState(() => readStorage(KNOWLEDGE_PANEL_OPEN_KEY, false));
  const [aiAssistantCollapsed, setAiAssistantCollapsed] = useState(() => readStorage(AI_ASSISTANT_COLLAPSED_KEY, false));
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
  const [canvasPanMode, setCanvasPanModeState] = useState<CanvasPanMode>(() => (
    readStorage<CanvasPanMode>(CANVAS_PAN_MODE_KEY, 'wheel') === 'space-left' ? 'space-left' : 'wheel'
  ));
  const [spacePanActive, setSpacePanActiveState] = useState(false);
  const canvasPanModeRef = useRef<CanvasPanMode>(canvasPanMode);
  const spacePanActiveRef = useRef(false);
  const [knowledgeVersion, setKnowledgeVersion] = useState(0);
  const [knowledgeRecordCount, setKnowledgeRecordCount] = useState(0);
  const [knowledgeVectorStatus, setKnowledgeVectorStatus] = useState<KnowledgeVectorIndexStatus>();
  const [expandedHistoryNodeIds, setExpandedHistoryNodeIds] = useState<Set<string>>(() => new Set());
  const [previewImage, setPreviewImage] = useState<ImagePreviewSelection | null>(null);
  const [editingImageNodeId, setEditingImageNodeId] = useState<string | null>(null);
  const uiSessionHydratedProjectIdRef = useRef<string | undefined>(undefined);
  const [assistantNodeContextImages, setAssistantNodeContextImages] = useState<AssistantImageAttachment[]>([]);
  const [edgeCutAction, setEdgeCutAction] = useState<{ edgeId: string; world: CanvasPoint } | null>(null);
  const [apiSettingsOpen, setApiSettingsOpen] = useState(false);
  const [cleanupDialogOpen, setCleanupDialogOpen] = useState(false);
  const [cleanupRunning, setCleanupRunning] = useState(false);
  const [codexAspectRatioDialog, setCodexAspectRatioDialog] = useState<CodexAspectRatioDialogState | null>(null);
  const codexAspectRatioResolveRef = useRef<((aspectRatio?: CanvasGenerationConfig['aspectRatio']) => void) | null>(null);
  const storedNodes = useCanvasDataStore(selectCanvasDataNodes);
  const nodes = useMemo(() => storedNodes.filter((node) => node.type !== 'api'), [storedNodes]);
  const canvasEdges = useCanvasDataStore(selectCanvasDataEdges);
  const currentProjectId = useWorkflowStore((state) => state.currentProjectId);
  const selectedCanvasNodeIds = useCanvasInteractionStore((state) => state.selectedNodeIds);
  const selectedCanvasNodeIdSet = useMemo(() => new Set(selectedCanvasNodeIds), [selectedCanvasNodeIds]);
  const [deferredSelectedNodeIds, setDeferredSelectedNodeIds] = useState(() => selectedCanvasNodeIds);
  const selectedCanvasEdgeId = useCanvasInteractionStore((state) => state.selectedEdgeId);
  const viewport = useWorkflowStore((state) => state.viewport);
  const [liveViewport, setLiveViewport] = useState(viewport);
  const [cullingViewport, setCullingViewport] = useState(viewport);
  const cullingViewportRef = useRef(viewport);
  const canvasPrefs = useWorkflowStore((state) => state.canvasPrefs);
  const textProviders = useApiStore((state) => state.providers);
  const activeTextProviderId = useApiStore((state) => state.activeProviderId);
  const agentEngine = useAgentEngineStore((state) => state.engine);
  const imageProviders = useWorkflowStore((state) => state.imageProviders);
  const activeImageProviderId = useWorkflowStore((state) => state.activeImageProviderId);
  const selectCanvasNode = useCanvasInteractionStore((state) => state.selectNode);
  const selectCanvasNodes = useCanvasInteractionStore((state) => state.selectNodes);
  const selectCanvasEdge = useCanvasInteractionStore((state) => state.selectEdge);
  const setHoveredEdgeId = useCanvasInteractionStore((state) => state.setHoveredEdgeId);
  const undoCanvas = useWorkflowStore((state) => state.undoCanvas);
  const setCanvasGraph = useWorkflowStore((state) => state.setCanvasGraph);
  const clearCanvasGraph = useWorkflowStore((state) => state.clearCanvasGraph);
  const updateCanvasPrefs = useWorkflowStore((state) => state.updateCanvasPrefs);
  const setViewport = useWorkflowStore((state) => state.setViewport);
  const commitViewport = useWorkflowStore((state) => state.commitViewport);
  const resetViewport = useWorkflowStore((state) => state.resetViewport);
  const pushToast = useToastStore((state) => state.pushToast);
  const generatedHistoryPanelOpen = useGeneratedHistoryStore((state) => state.panelOpen);
  const setGeneratedHistoryPanelOpen = useGeneratedHistoryStore((state) => state.setPanelOpen);
  const canvasCommands = useCanvasCommands();
  const addCanvasNode = canvasCommands.addNode;
  const updateCanvasNode = canvasCommands.patchNode;
  const updateCanvasNodesBatch = canvasCommands.patchNodes;
  const deleteCanvasNodes = canvasCommands.deleteNodes;
  const addCanvasEdge = canvasCommands.addEdge;
  const deleteCanvasEdge = canvasCommands.deleteEdge;
  const selectedCanvasNodeIdsRef = useLatestRef(selectedCanvasNodeIds);
  const selectedCanvasEdgeIdRef = useLatestRef(selectedCanvasEdgeId);

  useEffect(() => () => {
    codexAspectRatioResolveRef.current?.(undefined);
    codexAspectRatioResolveRef.current = null;
  }, []);
  const canvasEdgesRef = useLatestRef(canvasEdges);
  const edgeCutActionRef = useLatestRef(edgeCutAction);
  const systemAnnouncementVersionRef = useLatestRef(systemAnnouncement.version);
  useCanvasRenderDiagnostics('WorkflowCanvas', {
    nodes: nodes.length,
    edges: canvasEdges.length,
    selectedNodes: selectedCanvasNodeIds.length,
    selectedEdge: Boolean(selectedCanvasEdgeId),
    logsOpen,
    knowledgePanelOpen,
  });

  useEffect(() => {
    if (!apiSettingsOpen) {
      return undefined;
    }

    function closeOnOutsidePointer(event: globalThis.PointerEvent) {
      if (event.target instanceof Node && apiSettingsRef.current?.contains(event.target)) {
        return;
      }
      if (event.target instanceof Element && event.target.closest('.canvas-api-settings-toggle')) {
        return;
      }
      setApiSettingsOpen(false);
    }

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setApiSettingsOpen(false);
      }
    }

    window.addEventListener('pointerdown', closeOnOutsidePointer);
    window.addEventListener('keydown', closeOnEscape);
    return () => {
      window.removeEventListener('pointerdown', closeOnOutsidePointer);
      window.removeEventListener('keydown', closeOnEscape);
    };
  }, [apiSettingsOpen]);

  const nodeById = useMemo(
    () => new Map(nodes.map((node) => [node.id, node])),
    [nodes],
  );
  const editingImageNode = editingImageNodeId ? nodeById.get(editingImageNodeId) : undefined;
  useEffect(() => {
    if (editingImageNodeId && !editingImageNode) {
      setEditingImageNodeId(null);
    }
  }, [editingImageNode, editingImageNodeId]);

  useEffect(() => {
    if (!currentProjectId || uiSessionHydratedProjectIdRef.current === currentProjectId) {
      return;
    }

    uiSessionHydratedProjectIdRef.current = currentProjectId;
    const session = readStorage<CanvasUiSessionState | undefined>(CANVAS_UI_SESSION_KEY, undefined);
    if (
      !session ||
      session.projectId !== currentProjectId ||
      session.surface !== 'image-edit'
    ) {
      return;
    }

    const node = nodeById.get(session.nodeId);
    if (!node || !previewAssetIdsForNode(node).length) {
      removeStorage(CANVAS_UI_SESSION_KEY);
      return;
    }

    setPreviewImage(null);
    selectCanvasNode(node.id, 'replace');
    setEditingImageNodeId(node.id);
  }, [currentProjectId, nodeById, selectCanvasNode]);

  useEffect(() => {
    if (!currentProjectId || uiSessionHydratedProjectIdRef.current !== currentProjectId) {
      return;
    }

    if (!editingImageNodeId) {
      const session = readStorage<CanvasUiSessionState | undefined>(CANVAS_UI_SESSION_KEY, undefined);
      if (session?.projectId === currentProjectId && session.surface === 'image-edit') {
        removeStorage(CANVAS_UI_SESSION_KEY);
      }
      return;
    }

    if (!editingImageNode || !previewAssetIdsForNode(editingImageNode).length) {
      return;
    }

    writeStorage<CanvasUiSessionState>(CANVAS_UI_SESSION_KEY, {
      projectId: currentProjectId,
      surface: 'image-edit',
      nodeId: editingImageNodeId,
    });
  }, [currentProjectId, editingImageNode, editingImageNodeId]);
  const codexGeneratedImageAssetIds = useMemo(
    () => {
      const codexNodeIds = new Set(nodes.filter(isCodexImageGeneratorNode).map((node) => node.id));
      const linkedPreviewNodeIds = new Set<string>();
      canvasEdges.forEach((edge) => {
        if (
          codexNodeIds.has(edge.fromNodeId) &&
          (edge.toPortId === PORTS.imageIn || edge.type === 'result')
        ) {
          linkedPreviewNodeIds.add(edge.toNodeId);
        }
      });
      return uniqueAssetIds(nodes.filter((node) => (
        codexNodeIds.has(node.id) || linkedPreviewNodeIds.has(node.id)
      )).flatMap(assistantContextAssetIdsForNode));
    },
    [canvasEdges, nodes],
  );
  const spatialIndex = useMemo(() => buildCanvasSpatialIndex(nodes), [nodes]);

  const inputReferenceAssetIdsByNodeId = useMemo(() => {
    const references = new Map<string, string[]>();
    nodes.forEach((node) => {
      if (!isModelCallNode(node) || node.generationConfig?.mode !== 'image') {
        return;
      }
      const assetIds = collectGeneratorReferenceAssetIds(
        node.id,
        nodes,
        canvasEdges,
        GENERATOR_INPUT_PORTS,
      );
      if (!assetIds.length) {
        return;
      }
      references.set(node.id, assetIds);
    });
    return references;
  }, [canvasEdges, nodes]);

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
      previewAssetIdsForNode(source).forEach((assetId) => {
        if (!current.includes(assetId)) {
          current.push(assetId);
        }
      });

      if (current.length) {
        previews.set(target.id, current);
      }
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

  const inputReferenceSlotsByNodeId = useMemo(() => {
    const edgeGroups = new Map<string, CanvasEdgeData[]>();
    canvasEdges.forEach((edge) => {
      if (edge.toPortId !== PORTS.generatorReferencesIn) {
        return;
      }
      const group = edgeGroups.get(edge.toNodeId) ?? [];
      group.push(edge);
      edgeGroups.set(edge.toNodeId, group);
    });

    const slotsByNodeId = new Map<string, ReferenceInputSlot[]>();
    nodes.forEach((node) => {
      if (!isModelCallNode(node) || node.generationConfig?.mode !== 'image') {
        return;
      }

      const connectedSlots = (edgeGroups.get(node.id) ?? [])
        .slice()
        .sort(compareReferenceInputEdges)
        .map((edge, index): ReferenceInputSlot => ({
          handle: isReferenceInputHandle(edge.toHandle)
            ? edge.toHandle
            : referenceInputHandleForIndex(index + 1),
          label: referenceInputSlotLabel(index + 1),
          edgeId: edge.id,
          assetIds: previewAssetIdsForNode(nodeById.get(edge.fromNodeId)),
        }));

      slotsByNodeId.set(node.id, [
        ...connectedSlots,
        {
          handle: referenceInputHandleForIndex(connectedSlots.length + 1),
          label: referenceInputSlotLabel(connectedSlots.length + 1),
          assetIds: [],
        },
      ]);
    });

    return slotsByNodeId;
  }, [canvasEdges, nodeById, nodes]);

  const referenceInputSlotCountByNodeId = useMemo(() => {
    const counts = new Map<string, number>();
    inputReferenceSlotsByNodeId.forEach((slots, nodeId) => {
      counts.set(nodeId, slots.length);
    });
    return counts;
  }, [inputReferenceSlotsByNodeId]);

  const nodeHandlePointForEdge = useCallback((node: CanvasNodeData, handle: CanvasEdgeHandle) => (
    (selectedCanvasNodeIdSet.has(node.id)
      ? visibleConnectionHandleCenterPoint(canvasRef.current, liveViewport, node.id, handle)
      : undefined) ??
    nodeHandlePoint(node, handle, referenceInputSlotCountByNodeId.get(node.id))
  ), [liveViewport, referenceInputSlotCountByNodeId, selectedCanvasNodeIdSet]);

  const inputSummaryByNodeId = useMemo(() => {
    const summaries = new Map<string, { images: number; texts: number }>();
    const directReferenceEdgeCounts = new Map<string, number>();
    const textEdgeCounts = new Map<string, number>();

    canvasEdges.forEach((edge) => {
      if (edge.toPortId === PORTS.generatorReferencesIn) {
        directReferenceEdgeCounts.set(edge.toNodeId, (directReferenceEdgeCounts.get(edge.toNodeId) ?? 0) + 1);
      }
      const isTextInputEdge =
        edge.toPortId === PORTS.generatorPromptIn ||
        edge.toPortId === 'input' ||
        edge.toPortId === PORTS.textIn ||
        edge.type === 'text-result' ||
        edge.type === 'prompt';
      if (isTextInputEdge) {
        textEdgeCounts.set(edge.toNodeId, (textEdgeCounts.get(edge.toNodeId) ?? 0) + 1);
      }
    });

    nodes.forEach((node) => {
      if (node.type === 'agent') {
        const texts = textEdgeCounts.get(node.id) ?? 0;
        if (texts) {
          summaries.set(node.id, { images: 0, texts });
        }
        return;
      }
      if (!isModelCallNode(node) || node.generationConfig?.mode !== 'image') {
        return;
      }
      const referenceAssetIds = collectGeneratorReferenceAssetIds(
        node.id,
        nodes,
        canvasEdges,
        GENERATOR_INPUT_PORTS,
      );
      const images = referenceAssetIds.length || directReferenceEdgeCounts.get(node.id) || 0;
      const texts = textEdgeCounts.get(node.id) ?? 0;
      if (images || texts) {
        summaries.set(node.id, { images, texts });
      }
    });
    return summaries;
  }, [canvasEdges, nodes]);

  const inputTextSourcesByNodeId = useMemo(() => {
    const sourcesByNodeId = new Map<string, GeneratorTextInputSource[]>();
    canvasEdges.forEach((edge) => {
      if (edge.toPortId !== PORTS.generatorPromptIn) {
        return;
      }
      const source = nodeById.get(edge.fromNodeId);
      if (!source) {
        return;
      }
      const current = sourcesByNodeId.get(edge.toNodeId) ?? [];
      current.push(createGeneratorTextInputSource(edge.id, source));
      sourcesByNodeId.set(edge.toNodeId, current);
    });
    return sourcesByNodeId;
  }, [canvasEdges, nodeById]);

  const selectedNodes = useMemo(
    () => timeCanvasPerf('WorkflowCanvas.selectedNodes', () => (
      selectedCanvasNodeIds
        .map((id) => nodeById.get(id))
        .filter(Boolean) as CanvasNodeData[]
    )),
    [nodeById, selectedCanvasNodeIds],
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
  const deferredSelectedNodes = useMemo(
    () => timeCanvasPerf('WorkflowCanvas.deferredSelectedNodes', () => (
      deferredSelectedNodeIds
        .map((id) => nodeById.get(id))
        .filter(Boolean) as CanvasNodeData[]
    )),
    [deferredSelectedNodeIds, nodeById],
  );
  const deferredSelectedNode = deferredSelectedNodes[0];
  const assistantNodeContext = useMemo(() => {
    const upstream = collectAssistantUpstreamContext(deferredSelectedNodes, nodes, canvasEdges);
    return {
      text: assistantContextTextForNodes(deferredSelectedNodes, nodes, canvasEdges),
      assetIds: upstream.assetIds,
    };
  }, [canvasEdges, deferredSelectedNodes, nodes]);
  const deferredSelectedNodeSummaries = useStableSelectedNodeSummaries(deferredSelectedNodes);
  const deferredInspectorNode = useStableInspectorNode(deferredSelectedNode);
  const deferredSelectedImageGeneratorCount = useMemo(
    () => deferredSelectedNodes.filter(isImageGeneratorNode).length,
    [deferredSelectedNodes],
  );
  const deferredSelectedImageGeneratorRunningCount = useMemo(
    () => deferredSelectedNodes.filter((node) => isImageGeneratorNode(node) && isNodeRunning(node.status)).length,
    [deferredSelectedNodes],
  );
  const knowledgeGraph = useStableKnowledgeGraph(
    knowledgePanelOpen ? nodes : EMPTY_CANVAS_NODES,
    knowledgePanelOpen ? canvasEdges : EMPTY_CANVAS_EDGES,
  );
  const imageNodeCount = useMemo(
    () => nodes.reduce((count, node) => (
      node.type === 'image' || node.type === 'result' || node.assetId ? count + 1 : count
    ), 0),
    [nodes],
  );
  const activeTextProvider = useMemo(
    () => textProviders.find((provider) => provider.id === activeTextProviderId) ?? textProviders[0],
    [activeTextProviderId, textProviders],
  );

  useEffect(() => {
    let cancelled = false;
    const assetIds = assistantNodeContext.assetIds.slice(0, 8);
    if (!assetIds.length) {
      setAssistantNodeContextImages([]);
      return () => {
        cancelled = true;
      };
    }

    void Promise.all(assetIds.map((assetId) => getImageAsset(assetId)))
      .then((assets) => {
        if (cancelled) {
          return;
        }
        setAssistantNodeContextImages(
          assets.flatMap((asset): AssistantImageAttachment[] => {
            if (!asset) {
              return [];
            }
            const previewDataUrl = asset.previewDataUrl ?? asset.thumbnailDataUrl;
            return [{
              id: asset.id,
              assetId: asset.id,
              name: asset.name,
              mimeType: asset.mimeType,
              dataUrl: asset.dataUrl,
              previewDataUrl,
              previewMimeType: previewDataUrl ? (asset.thumbnailMimeType ?? 'image/webp') : undefined,
            }];
          }),
        );
      })
      .catch(() => {
        if (!cancelled) {
          setAssistantNodeContextImages([]);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [assistantNodeContext.assetIds]);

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
  const hasRunningCanvasNode = useMemo(() => nodes.some((node) => isNodeRunning(node.status)), [nodes]);
  const lowEffects = nodes.length > 40 || imageNodeCount > CANVAS_LOW_EFFECT_IMAGE_NODE_THRESHOLD || hasRunningCanvasNode;
  const minimapBounds = useMemo(
    () => (
      canvasPrefs.showMinimap
        ? minimapBoundsForCanvas(nodes, canvasSize)
        : EMPTY_MINIMAP_BOUNDS
    ),
    [canvasPrefs.showMinimap, canvasSize, nodes],
  );
  const minimapNodes = useMemo<CanvasMinimapNodeItem[]>(
    () => {
      if (!canvasPrefs.showMinimap) {
        return EMPTY_MINIMAP_NODES;
      }
      return timeCanvasPerf('WorkflowCanvas.minimapNodes', () => nodes.map((node) => {
        const centerX = node.position.x + node.size.width / 2;
        const centerY = node.position.y + node.size.height / 2;
        return {
          id: node.id,
          left: `${((centerX - minimapBounds.left) / minimapBounds.width) * 100}%`,
          top: `${((centerY - minimapBounds.top) / minimapBounds.height) * 100}%`,
          width: MINIMAP_NODE_DIMENSION,
          height: MINIMAP_NODE_DIMENSION,
        };
      }));
    },
    [canvasPrefs.showMinimap, minimapBounds, nodes],
  );
  const cullingEnabled = nodes.length > CANVAS_CULLING_NODE_THRESHOLD || imageNodeCount > CANVAS_IMAGE_CULLING_NODE_THRESHOLD;
  const cullingOverscanScreen = imageNodeCount > CANVAS_IMAGE_CULLING_NODE_THRESHOLD
    ? CANVAS_IMAGE_CULLING_OVERSCAN_SCREEN
    : CANVAS_CULLING_OVERSCAN_SCREEN;
  const cullingRect = useMemo(
    () => viewportWorldRect(cullingViewport, canvasSize, cullingOverscanScreen),
    [canvasSize, cullingOverscanScreen, cullingViewport],
  );
  const forcedVisibleNodeIds = useMemo(() => {
    const ids = new Set<string>(selectedCanvasNodeIds);
    if (menu?.nodeId) {
      ids.add(menu.nodeId);
    }
    if (connectionActionMenu?.fromNodeId) {
      ids.add(connectionActionMenu.fromNodeId);
    }

    const forceEdgeEndpoints = (edgeId?: string) => {
      if (!edgeId) {
        return;
      }
      const edge = canvasEdges.find((item) => item.id === edgeId);
      if (edge) {
        ids.add(edge.fromNodeId);
        ids.add(edge.toNodeId);
      }
    };
    forceEdgeEndpoints(selectedCanvasEdgeId);
    forceEdgeEndpoints(edgeCutAction?.edgeId);
    return ids;
  }, [
    canvasEdges,
    connectionActionMenu?.fromNodeId,
    edgeCutAction?.edgeId,
    menu?.nodeId,
    selectedCanvasEdgeId,
    selectedCanvasNodeIds,
  ]);
  const visibleCanvasNodeIds = useMemo(() => {
    if (!cullingEnabled) {
      return new Set(nodes.map((node) => node.id));
    }
    const ids = new Set(spatialIndex.queryRect(cullingRect).map((node) => node.id));
    forcedVisibleNodeIds.forEach((id) => {
      if (nodeById.has(id)) {
        ids.add(id);
      }
    });
    return ids;
  }, [cullingEnabled, cullingRect, forcedVisibleNodeIds, nodeById, nodes, spatialIndex]);
  const visibleNodes = useMemo(
    () => timeCanvasPerf('WorkflowCanvas.visibleNodes', () => (
      cullingEnabled ? nodes.filter((node) => visibleCanvasNodeIds.has(node.id)) : nodes
    )),
    [cullingEnabled, nodes, visibleCanvasNodeIds],
  );
  const visibleNodeIds = useMemo(
    () => visibleNodes.map((node) => node.id),
    [visibleNodes],
  );
  useEffect(() => {
    if (!import.meta.env.DEV || !cullingEnabled) {
      return;
    }
    const visibleImageNodes = visibleNodes.reduce((count, node) => (
      node.type === 'image' || node.type === 'result' || node.assetId ? count + 1 : count
    ), 0);
    const key = `${nodes.length}:${imageNodeCount}:${visibleNodes.length}:${visibleImageNodes}:${forcedVisibleNodeIds.size}`;
    if (cullingPerfKeyRef.current === key) {
      return;
    }
    cullingPerfKeyRef.current = key;
    console.info(
      `[canvas-perf] culling nodes=${nodes.length} images=${imageNodeCount} visible=${visibleNodes.length} visibleImages=${visibleImageNodes} forced=${forcedVisibleNodeIds.size}`,
    );
  }, [cullingEnabled, forcedVisibleNodeIds.size, imageNodeCount, nodes.length, visibleNodes]);
  const renderableCanvasEdges = useMemo(
    () => canvasEdges.filter((edge) => nodeById.has(edge.fromNodeId) && nodeById.has(edge.toNodeId)),
    [canvasEdges, nodeById],
  );
  const visibleCanvasEdges = useMemo(() => {
    if (!cullingEnabled) {
      return renderableCanvasEdges;
    }
    return renderableCanvasEdges.filter((edge) => {
      if (edge.id === selectedCanvasEdgeId || edge.id === edgeCutAction?.edgeId) {
        return true;
      }
      if (visibleCanvasNodeIds.has(edge.fromNodeId) || visibleCanvasNodeIds.has(edge.toNodeId)) {
        return true;
      }
      const from = nodeById.get(edge.fromNodeId);
      const to = nodeById.get(edge.toNodeId);
      if (!from || !to) {
        return false;
      }
      return rectsIntersect(
        edgeWorldRect(
          nodeHandlePointForEdge(from, edge.fromHandle),
          nodeHandlePointForEdge(to, edge.toHandle),
          CANVAS_EDGE_CULLING_PADDING / cullingViewport.zoom,
        ),
        cullingRect,
      );
    });
  }, [
    cullingEnabled,
    cullingRect,
    edgeCutAction?.edgeId,
    cullingViewport.zoom,
    nodeById,
    nodeHandlePointForEdge,
    renderableCanvasEdges,
    selectedCanvasEdgeId,
    visibleCanvasNodeIds,
  ]);
  const visibleEdgeIds = useMemo(
    () => visibleCanvasEdges.map((edge) => edge.id),
    [visibleCanvasEdges],
  );
  const nodesRef = useRef(nodes);
  const spatialIndexRef = useLatestRef(spatialIndex);
  const imageNodeCountRef = useLatestRef(imageNodeCount);
  const viewportRef = useRef(viewport);
  const {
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
    markDraggingNodes,
    clearDraggingNodes,
    registerNodeElement,
    registerEdgeElement,
    syncConnectedEdgeDomPositions,
    registerSelectionBoxElement,
    registerConnectionDraftElement,
    registerSnapGuideElement,
  } = useCanvasInteractionLayer({
    worldRef: worldElementRef,
    gridRef: canvasGridRef,
    nodes,
    edges: canvasEdges,
    nodeHandlePoint: nodeHandlePointForEdge,
    edgePath,
  });

  useLayoutEffect(() => {
    if (!selectedCanvasNodeIds.length) {
      return;
    }
    syncConnectedEdgeDomPositions(new Set(selectedCanvasNodeIds));
  }, [liveViewport, selectedCanvasNodeIds, syncConnectedEdgeDomPositions]);

  const resolveNodeDragSnap = useStableEvent((input: NodeDragSnapInput) => snapDragToNodes(
    input.draggedIdSet,
    input.originBounds,
    input.nodes,
    input.dx,
    input.dy,
    input.zoom,
    input.enableNodeSnap,
    input.spatialIndex,
  ));
  const handleNodeDragFirstMove = useStableEvent((session: NodeDragSession) => {
    beginInteraction();
    setNodeDraggingDomState(true);
    markDraggingNodes(session.draggedIdSet);
  });
  const nodeDragController = useNodeDragController({
    nodesRef,
    viewportRef,
    spatialIndexRef,
    imageNodeCountRef,
    enableAlignmentSnapDuringDrag: ENABLE_NODE_ALIGNMENT_SNAP_DURING_DRAG,
    nodeSnapMaxNodes: NODE_SNAP_MAX_NODES,
    nodeSnapMaxImages: NODE_SNAP_MAX_IMAGES,
    edgeSyncInterval: NODE_DRAG_EDGE_SYNC_INTERVAL,
    snapDrag: resolveNodeDragSnap,
    applyNodePreviewPositions,
    applySnapGuidePreview,
    onFirstMove: handleNodeDragFirstMove,
  });

  useLayoutEffect(() => {
    const drag = dragRef.current;
    if (!drag) {
      return;
    }
    applyViewportDom(viewportRef.current, { syncGrid: drag.kind !== 'pan' });
  });

  useLayoutEffect(() => {
    canvasRef.current?.classList.toggle('is-interacting', interactionActiveRef.current);
    canvasRef.current?.classList.toggle('is-panning', panningActiveRef.current);
  });

  useEffect(() => {
    nodesRef.current = nodes;
  }, [nodes]);

  useEffect(() => {
    if (deferredSelectionFrameRef.current !== null) {
      window.cancelAnimationFrame(deferredSelectionFrameRef.current);
      deferredSelectionFrameRef.current = null;
    }

    if (interactionActiveRef.current) {
      return undefined;
    }

    deferredSelectionFrameRef.current = window.requestAnimationFrame(() => {
      deferredSelectionFrameRef.current = null;
      setDeferredSelectedNodeIds((current) => (
        sameStringList(current, selectedCanvasNodeIds) ? current : selectedCanvasNodeIds
      ));
    });

    return () => {
      if (deferredSelectionFrameRef.current !== null) {
        window.cancelAnimationFrame(deferredSelectionFrameRef.current);
        deferredSelectionFrameRef.current = null;
      }
    };
  }, [selectedCanvasNodeIds]);

  useEffect(() => {
    canvasClipboardRef.current = null;
    return () => {
      releaseCanvasAssetPreviewUrls();
    };
  }, [currentProjectId]);

  useEffect(() => {
    const updateCanvasSize = () => {
      const rect = canvasRef.current?.getBoundingClientRect();
      const nextSize = {
        width: Math.round(rect?.width ?? window.innerWidth),
        height: Math.round(rect?.height ?? window.innerHeight),
      };
      setCanvasSize((current) => (
        current.width === nextSize.width && current.height === nextSize.height ? current : nextSize
      ));
    };
    updateCanvasSize();
    const observer = typeof ResizeObserver !== 'undefined' && canvasRef.current
      ? new ResizeObserver(updateCanvasSize)
      : undefined;
    if (canvasRef.current && observer) {
      observer.observe(canvasRef.current);
    }
    window.addEventListener('resize', updateCanvasSize);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', updateCanvasSize);
    };
  }, []);

  useEffect(() => {
    function syncSystemAnnouncement() {
      const nextAnnouncement = getLatestSystemAnnouncement();
      const seenVersion = readStorage<string | undefined>(SYSTEM_ANNOUNCEMENT_SEEN_KEY, undefined);
      const versionChanged = systemAnnouncementVersionRef.current !== nextAnnouncement.version;

      if (versionChanged) {
        setSystemAnnouncement(nextAnnouncement);
      }
      setSeenAnnouncementVersion((current) => (current === seenVersion ? current : seenVersion));
      if (versionChanged && seenVersion !== nextAnnouncement.version) {
        setAnnouncementOpen(true);
      }
    }

    const unsubscribe = subscribeSystemAnnouncementUpdates(syncSystemAnnouncement);
    const syncWhenVisible = () => {
      if (document.visibilityState === 'visible') {
        syncSystemAnnouncement();
      }
    };
    const syncTimer = window.setInterval(syncSystemAnnouncement, 2000);

    syncSystemAnnouncement();
    window.addEventListener('focus', syncSystemAnnouncement);
    document.addEventListener('visibilitychange', syncWhenVisible);

    return () => {
      unsubscribe();
      window.clearInterval(syncTimer);
      window.removeEventListener('focus', syncSystemAnnouncement);
      document.removeEventListener('visibilitychange', syncWhenVisible);
    };
  }, [systemAnnouncementVersionRef]);

  useEffect(() => {
    function refreshKnowledgeStatus() {
      setKnowledgeVersion((value) => value + 1);
    }
    window.addEventListener('knowledge-base:changed', refreshKnowledgeStatus);
    window.addEventListener('knowledge-vector-index:changed', refreshKnowledgeStatus);
    return () => {
      window.removeEventListener('knowledge-base:changed', refreshKnowledgeStatus);
      window.removeEventListener('knowledge-vector-index:changed', refreshKnowledgeStatus);
    };
  }, []);

  useEffect(() => {
    let active = true;
    const cacheKey = `${currentProjectId ?? 'default'}:${knowledgeVersion}`;
    const cachedCount = knowledgeRecordCountCache.get(cacheKey);
    if (typeof cachedCount === 'number') {
      setKnowledgeRecordCount((current) => (current === cachedCount ? current : cachedCount));
    }

    const cancelIdle = scheduleCanvasIdle(() => {
      if (!active) {
        return;
      }
      const count = listKnowledge(currentProjectId).length;
      knowledgeRecordCountCache.set(cacheKey, count);
      if (active) {
        setKnowledgeRecordCount((current) => (current === count ? current : count));
      }
    }, 900);

    return () => {
      active = false;
      cancelIdle();
    };
  }, [currentProjectId, knowledgeVersion]);

  useEffect(() => {
    let active = true;
    const cancelIdle = scheduleCanvasIdle(() => {
      void readProjectKnowledgeVectorIndexStatus(currentProjectId)
        .then((status) => {
          if (active) {
            setKnowledgeVectorStatus(status);
          }
        })
        .catch((error) => {
          if (active) {
            setKnowledgeVectorStatus({
              enabled: false,
              indexedRecords: 0,
              indexedChunks: 0,
              reindexedRecords: 0,
              error: error instanceof Error ? error.message : 'Unable to read vector index status.',
            });
          }
        });
    }, 900);
    return () => {
      active = false;
      cancelIdle();
    };
  }, [currentProjectId, knowledgeVersion]);

  useEffect(() => {
    document.documentElement.dataset.canvasTheme = themeMode;
    document.body.dataset.canvasTheme = themeMode;
    writeStorage(CANVAS_THEME_MODE_KEY, themeMode);
  }, [themeMode]);

  useEffect(() => {
    canvasPanModeRef.current = canvasPanMode;
    writeStorage(CANVAS_PAN_MODE_KEY, canvasPanMode);
    if (canvasPanMode !== 'space-left') {
      setSpacePanActiveValue(false);
    }
  }, [canvasPanMode]);

  useEffect(() => {
    if (canvasPanMode !== 'space-left') {
      return undefined;
    }

    function handleSpacePanKeyDown(event: KeyboardEvent) {
      if (
        !isSpaceKeyEvent(event) ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        shouldIgnoreSpacePanShortcut(event.target)
      ) {
        return;
      }
      event.preventDefault();
      if (!spacePanActiveRef.current) {
        setSpacePanActiveValue(true);
      }
    }

    function handleSpacePanKeyUp(event: KeyboardEvent) {
      if (!isSpaceKeyEvent(event)) {
        return;
      }
      setSpacePanActiveValue(false);
    }

    function resetSpacePan() {
      setSpacePanActiveValue(false);
    }

    window.addEventListener('keydown', handleSpacePanKeyDown);
    window.addEventListener('keyup', handleSpacePanKeyUp);
    window.addEventListener('blur', resetSpacePan);

    return () => {
      window.removeEventListener('keydown', handleSpacePanKeyDown);
      window.removeEventListener('keyup', handleSpacePanKeyUp);
      window.removeEventListener('blur', resetSpacePan);
    };
  }, [canvasPanMode]);

  useEffect(() => {
    if (!dragRef.current) {
      const normalizedViewport = normalizeCanvasViewport(viewport);
      viewportRef.current = normalizedViewport;
      setLiveViewport((current) => (sameViewport(current, normalizedViewport) ? current : normalizedViewport));
      if (!sameViewport(normalizedViewport, viewport)) {
        setViewport(normalizedViewport);
      }
    }
  }, [aiAssistantCollapsed, agentEngine, canvasPrefs.showMinimap, canvasSize, logsOpen, nodes, setViewport, viewport]);

  useEffect(() => {
    const recoveryKey = currentProjectId ?? 'default';
    if (recoveredViewportProjectRef.current === recoveryKey || !nodes.length) {
      return;
    }

    const contentBounds = boundsForNodes(nodes);
    if (!contentBounds || canvasSize.width <= 1 || canvasSize.height <= 1) {
      return;
    }

    const activeViewport = normalizeCanvasViewport(viewportRef.current);
    const visibleWorld = viewportWorldRect(activeViewport, canvasSize, Math.max(canvasSize.width, canvasSize.height));
    recoveredViewportProjectRef.current = recoveryKey;

    if (rectsIntersect(visibleWorld, contentBounds)) {
      return;
    }

    applyViewport(viewportForRect(contentBounds, canvasSize, {
      minZoom: ABSOLUTE_MIN_ZOOM,
      safeViewport: getCanvasSafeViewport(),
    }));
  }, [canvasSize, currentProjectId, nodes]);

  useEffect(() => {
    if (!panningActiveRef.current) {
      syncCullingViewport(liveViewport);
    }
  }, [liveViewport]);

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

  function getCanvasSafeViewport() {
    const canvasSize = getCanvasSize();
    const fallback = canvasScreenRect(canvasSize);
    const canvasElement = canvasRef.current;
    const canvasRect = canvasElement?.getBoundingClientRect();
    if (!canvasElement || !canvasRect) {
      return fallback;
    }

    let left = CANVAS_SAFE_AREA_EDGE_MARGIN;
    let top = CANVAS_SAFE_AREA_EDGE_MARGIN;
    let right = Math.max(left + 1, canvasSize.width - CANVAS_SAFE_AREA_EDGE_MARGIN);
    let bottom = Math.max(top + 1, canvasSize.height - CANVAS_SAFE_AREA_EDGE_MARGIN);

    const topbarRect = canvasElement.querySelector<HTMLElement>('.canvas-topbar')?.getBoundingClientRect();
    if (topbarRect && topbarRect.bottom > canvasRect.top && topbarRect.top < canvasRect.top + canvasSize.height * 0.4) {
      top = Math.max(top, Math.round(topbarRect.bottom - canvasRect.top + CANVAS_SAFE_AREA_MARGIN));
    }

    const assistantRect = canvasElement.querySelector<HTMLElement>('.ai-assistant-sidebar:not(.is-collapsed)')?.getBoundingClientRect();
    if (
      assistantRect &&
      assistantRect.left < canvasRect.right &&
      assistantRect.right > canvasRect.left &&
      assistantRect.left > canvasRect.left + canvasSize.width * 0.35
    ) {
      right = Math.min(right, Math.round(assistantRect.left - canvasRect.left - CANVAS_SAFE_AREA_MARGIN));
    }

    const bottomSelectors = [
      '.canvas-zoom',
      '.canvas-hint',
      '.canvas-bottom-right-hud',
      '.canvas-log-drawer.is-open',
    ];
    bottomSelectors.forEach((selector) => {
      canvasElement.querySelectorAll<HTMLElement>(selector).forEach((element) => {
        const rect = element.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0 || rect.top < canvasRect.top + canvasSize.height * 0.5) {
          return;
        }
        const elementLeft = rect.left - canvasRect.left;
        const elementRight = rect.right - canvasRect.left;
        if (elementRight <= left || elementLeft >= right) {
          return;
        }
        bottom = Math.min(bottom, Math.round(rect.top - canvasRect.top - CANVAS_SAFE_AREA_MARGIN));
      });
    });

    if (right - left < 1 || bottom - top < 1) {
      return fallback;
    }

    return rectFromScreenBounds(left, top, right, bottom);
  }

  function getCanvasViewportMinZoom(candidateNodes = nodesRef.current) {
    const contentBounds = boundsForNodes(candidateNodes);
    if (!contentBounds) {
      return DEFAULT_MIN_ZOOM;
    }
    return minZoomForRect(contentBounds, getCanvasSafeViewport());
  }

  function normalizeCanvasViewport(nextViewport: CanvasViewport, candidateNodes = nodesRef.current) {
    return normalizeViewport(nextViewport, getCanvasViewportMinZoom(candidateNodes));
  }

  function syncCullingViewport(nextViewport: CanvasViewport) {
    cullingViewportRef.current = nextViewport;
    setCullingViewport((current) => (
      sameViewport(current, nextViewport) ? current : nextViewport
    ));
  }

  function maybeSyncPanCullingViewport(nextViewport: CanvasViewport) {
    if (!cullingEnabled || !panningActiveRef.current) {
      return;
    }
    const baseline = panCullingViewportRef.current ?? cullingViewportRef.current;
    const threshold = Math.max(
      PAN_CULLING_REFRESH_MIN_SCREEN,
      cullingOverscanScreen * PAN_CULLING_REFRESH_THRESHOLD_RATIO,
    );
    if (
      Math.abs(nextViewport.x - baseline.x) < threshold &&
      Math.abs(nextViewport.y - baseline.y) < threshold
    ) {
      return;
    }
    const now = typeof performance === 'undefined' ? Date.now() : performance.now();
    if (now - panCullingSyncAtRef.current < PAN_CULLING_REFRESH_INTERVAL_MS) {
      return;
    }
    panCullingSyncAtRef.current = now;
    panCullingViewportRef.current = nextViewport;
    syncCullingViewport(nextViewport);
  }

  function applyViewport(
    nextViewport: CanvasViewport,
    options?: { persist?: boolean; syncGrid?: boolean; candidateNodes?: CanvasNodeData[] },
  ) {
    const normalizedViewport = normalizeCanvasViewport(nextViewport, options?.candidateNodes);
    viewportRef.current = normalizedViewport;
    applyViewportDom(normalizedViewport, { syncGrid: options?.syncGrid });
    if (options?.persist !== false) {
      setLiveViewport(normalizedViewport);
      commitViewport(normalizedViewport);
    }
  }

  function applyInteractionDomState(active: boolean, panning = false) {
    interactionActiveRef.current = active;
    panningActiveRef.current = panning;
    canvasRef.current?.classList.toggle('is-interacting', active);
    canvasRef.current?.classList.toggle('is-panning', panning);
    setCanvasInteractionMode(panning ? 'pan' : active ? 'interacting' : 'idle');
    if (panning) {
      panCullingViewportRef.current = viewportRef.current;
      panCullingSyncAtRef.current = 0;
    } else if (!active) {
      panCullingViewportRef.current = null;
      panCullingSyncAtRef.current = 0;
    }
  }

  function setSpacePanActiveValue(active: boolean) {
    spacePanActiveRef.current = active;
    setSpacePanActiveState(active);
  }

  function beginPanInteraction(clientX: number, clientY: number, pointerId: number) {
    beginInteraction();
    applyInteractionDomState(true, true);
    dragRef.current = {
      kind: 'pan',
      pointerId,
      startX: clientX,
      startY: clientY,
      originX: viewportRef.current.x,
      originY: viewportRef.current.y,
    };
    capturePointer(pointerId);
  }

  function updateCanvasPanMode(mode: CanvasPanMode) {
    setCanvasPanModeState(mode);
    canvasPanModeRef.current = mode;
    if (mode !== 'space-left') {
      setSpacePanActiveValue(false);
    }
  }

  function setNodeDraggingDomState(active: boolean) {
    canvasRef.current?.classList.toggle('is-node-dragging', active);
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
    setHoveredEdgeId(edgeId);
    if (edgeCutActionRef.current?.edgeId === edgeId) {
      return;
    }
    setEdgeCutAction({
      edgeId,
      world: clientToWorld(event.clientX, event.clientY, viewportRef.current),
    });
  }

  function scheduleHideEdgeCutAction() {
    clearEdgeCutHideTimer();
    edgeCutHideTimerRef.current = window.setTimeout(() => {
      edgeCutHideTimerRef.current = null;
      setHoveredEdgeId(undefined);
      setEdgeCutAction(null);
    }, 360);
  }

  function cutCanvasEdge(edgeId: string) {
    clearEdgeCutHideTimer();
    deleteCanvasEdge(edgeId);
    if (selectedCanvasEdgeIdRef.current === edgeId) {
      selectCanvasEdge(undefined);
    }
    setHoveredEdgeId(undefined);
    setEdgeCutAction(null);
  }

  function clearConnectTargetPreview() {
    connectionTargetElementRef.current?.classList.remove('is-connect-target', 'is-connect-invalid-target');
    connectionTargetElementRef.current = null;
  }

  function updateConnectTargetPreview(clientX: number, clientY: number, drag: Extract<DragState, { kind: 'connect' }>) {
    const element = document.elementFromPoint(clientX, clientY);
    const slotTarget = referenceSlotTargetFromElement(element);
    const nodeElement = slotTarget?.element.closest<HTMLElement>('.node-position') ?? element?.closest<HTMLElement>('.node-position');
    const nodeId = slotTarget?.nodeId ?? nodeElement?.dataset.nodeId;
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
      (
        slotTarget
          ? canConnectPorts(fromNode, drag.fromPortId, targetNode, PORTS.generatorReferencesIn)
          : compatibleInputPortForTarget(fromNode, drag.fromPortId, targetNode)
      ),
    );
    if (connectionTargetElementRef.current !== card) {
      clearConnectTargetPreview();
      connectionTargetElementRef.current = card;
    }
    card.classList.toggle('is-connect-target', valid);
    card.classList.toggle('is-connect-invalid-target', !valid);
  }

  function beginInteraction() {
    deferWorkflowPersistence();
    if (interactionCommitTimerRef.current !== null) {
      window.clearTimeout(interactionCommitTimerRef.current);
      interactionCommitTimerRef.current = null;
    }
    applyInteractionDomState(true, panningActiveRef.current);
  }

  function scheduleInteractionCommit(delay = 140) {
    if (interactionCommitTimerRef.current !== null) {
      window.clearTimeout(interactionCommitTimerRef.current);
    }
    interactionCommitTimerRef.current = window.setTimeout(() => {
      interactionCommitTimerRef.current = null;
      const nextViewport = viewportRef.current;
      applyInteractionDomState(false);
      setLiveViewport(nextViewport);
      syncCullingViewport(nextViewport);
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

    if (drag.kind === 'pan') {
      const nextViewport = normalizeCanvasViewport({
        ...activeViewport,
        x: Math.round(drag.originX + point.clientX - drag.startX),
        y: Math.round(drag.originY + point.clientY - drag.startY),
      });
      applyViewport(nextViewport, { persist: false, syncGrid: false });
      maybeSyncPanCullingViewport(nextViewport);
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

    if (drag.kind !== 'connect') {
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
    if (dragRef.current?.kind === 'node') {
      nodeDragController.flushPendingFrame();
      return;
    }
    if (dragFrameRef.current !== null) {
      window.cancelAnimationFrame(dragFrameRef.current);
      flushDragFrame();
    }
  }

  function clearReferenceInputsForNode(nodeId: string) {
    const referenceEdges = useWorkflowStore.getState().canvasEdges.filter((edge) => (
      edge.toNodeId === nodeId && edge.toPortId === PORTS.generatorReferencesIn
    ));
    referenceEdges.forEach((edge) => deleteCanvasEdge(edge.id));
    return referenceEdges.length;
  }

  function reorderReferenceInputSlots(nodeId: string, edgeIds: string[]) {
    const state = useWorkflowStore.getState();
    const referenceEdges = state.canvasEdges
      .filter((edge) => edge.toNodeId === nodeId && edge.toPortId === PORTS.generatorReferencesIn)
      .slice()
      .sort(compareReferenceInputEdges);
    if (referenceEdges.length < 2) {
      return;
    }

    const availableEdgeIds = new Set(referenceEdges.map((edge) => edge.id));
    const requestedEdgeIds = edgeIds.filter((edgeId) => availableEdgeIds.has(edgeId));
    if (requestedEdgeIds.length !== referenceEdges.length) {
      return;
    }
    if (requestedEdgeIds.every((edgeId, index) => edgeId === referenceEdges[index].id)) {
      return;
    }

    const handleByEdgeId = new Map(
      requestedEdgeIds.map((edgeId, slotIndex) => [edgeId, referenceInputHandleForIndex(slotIndex + 1)]),
    );
    const nextEdges = state.canvasEdges.map((edge) => {
      const toHandle = handleByEdgeId.get(edge.id);
      return toHandle && edge.toHandle !== toHandle ? { ...edge, toHandle } : edge;
    });

    setCanvasGraph(state.canvasNodes, nextEdges);
    selectCanvasNode(nodeId, 'replace');
    pushToast({ tone: 'info', title: '已调整参考图顺序' });
  }

  function zoomViewportAtScreenPoint(nextZoom: number, screenPoint: CanvasPoint, options?: { persist?: boolean }) {
    applyViewport(
      viewportZoomedAroundPoint(viewportRef.current, nextZoom, screenPoint, getCanvasViewportMinZoom()),
      options,
    );
  }

  function zoomViewportFromCenter(factor: number) {
    const safeViewport = getCanvasSafeViewport();
    zoomViewportAtScreenPoint(viewportRef.current.zoom * factor, {
      x: Math.round(safeViewport.centerX),
      y: Math.round(safeViewport.centerY),
    });
  }

  function fitCanvasContent() {
    const contentBounds = boundsForNodes(nodes);
    if (!contentBounds) {
      resetViewport();
      return;
    }

    applyViewport(viewportForRect(contentBounds, getCanvasSize(), {
      minZoom: ABSOLUTE_MIN_ZOOM,
      safeViewport: getCanvasSafeViewport(),
    }));
  }

  async function deleteNodesWithAssets(ids: string[]) {
    const uniqueIds = Array.from(new Set(ids));
    deleteCanvasNodes(uniqueIds);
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

  async function createNodeFromHistoryItem(node: CanvasNodeData, item: CanvasGenerationHistoryItem) {
    let sizedAsset: ImageAssetRecord | undefined;
    try {
      const storedAsset = await getImageAsset(item.assetId);
      sizedAsset = storedAsset ? await ensureImageAssetPreview(storedAsset) : undefined;
      if (
        storedAsset &&
        sizedAsset &&
        (
          storedAsset.width !== sizedAsset.width ||
          storedAsset.height !== sizedAsset.height ||
          storedAsset.previewGeneratedAt !== sizedAsset.previewGeneratedAt
        )
      ) {
        await saveImageAsset(sizedAsset);
      }
    } catch (error) {
      pushToast({
        tone: 'error',
        title: '图片尺寸读取失败',
        detail: error instanceof Error ? error.message : '无法读取历史图片尺寸，已使用记录中的比例创建节点。',
      });
    }
    const nodeSize = sizedAsset
      ? imagePreviewNodeSizeForAsset(sizedAsset, GENERATED_IMAGE_NODE_SIZE_CONSTRAINTS)
      : imagePreviewNodeSizeForAspectRatioString(item.aspectRatio, GENERATED_IMAGE_NODE_SIZE_CONSTRAINTS);
    const resultNode = addCanvasNode('image', {
      x: node.position.x + node.size.width + 96,
      y: node.position.y + nodeSize.height + 56,
    }, {
      title: '历史图片',
      prompt: `来源：${node.title}\n\n${item.prompt}`,
      assetId: item.assetId,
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
    }, { undo: false });
    if (!stillReferenced) {
      await deleteImageAssets([item.assetId]);
    }
    pushToast({ tone: 'success', title: '历史记录已删除' });
  }

  async function addImageFile(file: File, position: CanvasPoint, options?: { quiet?: boolean }) {
    if (!isSupportedImageFile(file)) {
      if (!options?.quiet) {
        pushToast({ tone: 'error', title: '不支持的文件', detail: '请拖入 PNG、JPG 或 WebP 图片。' });
      }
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
    if (!options?.quiet) {
      pushToast({ tone: 'success', title: '图片已加入画布' });
    }
    return node;
  }

  async function addImageFiles(files: File[], position: CanvasPoint) {
    const imageFiles = files.filter(isSupportedImageFile);
    if (!imageFiles.length) {
      if (files.length) {
        pushToast({ tone: 'error', title: '不支持的文件', detail: '请拖入 PNG、JPG 或 WebP 图片。' });
      }
      return;
    }

    const createdNodes: CanvasNodeData[] = [];
    let nextPosition = { ...position };
    let rowHeight = 0;
    let column = 0;

    for (const file of imageFiles) {
      const node = await addImageFile(file, nextPosition, { quiet: true });
      if (!node) {
        continue;
      }

      createdNodes.push(node);
      rowHeight = Math.max(rowHeight, node.size.height);
      column += 1;

      if (column >= DROPPED_IMAGE_NODE_COLUMNS) {
        column = 0;
        nextPosition = {
          x: position.x,
          y: nextPosition.y + rowHeight + DROPPED_IMAGE_NODE_GAP,
        };
        rowHeight = 0;
      } else {
        nextPosition = {
          x: nextPosition.x + node.size.width + DROPPED_IMAGE_NODE_GAP,
          y: nextPosition.y,
        };
      }
    }

    if (!createdNodes.length) {
      return;
    }

    selectCanvasNodes(createdNodes.map((node) => node.id));
    const skippedCount = files.length - imageFiles.length;
    pushToast({
      tone: 'success',
      title: createdNodes.length === 1 ? '图片已加入画布' : `已加入 ${createdNodes.length} 张图片`,
      detail: skippedCount ? `已跳过 ${skippedCount} 个非图片文件。` : undefined,
    });
  }

  async function addAssistantImageAsset(asset: ImageAssetRecord, position?: CanvasPoint) {
    await createImageNodeFromAsset({
      asset,
      position: position ?? toWorld(window.innerWidth - 520, window.innerHeight / 2),
      deps: { addNode: addCanvasNode, saveImageAsset },
      titleFallback: 'AI 助手图片',
      prompt: '来自 AI 助手',
    });
    pushToast({ tone: 'success', title: 'AI 助手图片已加入画布' });
  }

  async function createNodeFromGeneratedHistoryItem(item: GeneratedHistoryItem) {
    if (item.type !== 'image') {
      pushToast({ tone: 'error', title: '该类型暂不支持加入画布' });
      return;
    }
    const asset: ImageAssetRecord = {
      id: createAssetId('history-image'),
      name: `${item.title || '历史图片'}.png`,
      mimeType: item.mimeType,
      dataUrl: item.dataUrl,
      createdAt: new Date().toISOString(),
      width: item.width,
      height: item.height,
      thumbnailDataUrl: item.thumbnailDataUrl,
      thumbnailWidth: item.thumbnailWidth,
      thumbnailHeight: item.thumbnailHeight,
      previewDataUrl: item.thumbnailDataUrl,
      previewWidth: item.thumbnailWidth,
      previewHeight: item.thumbnailHeight,
    };
    await createImageNodeFromAsset({
      asset,
      position: toWorld(Math.round(window.innerWidth / 2 - 160), Math.round(window.innerHeight / 2 - 120)),
      deps: { addNode: addCanvasNode, saveImageAsset },
      titleFallback: item.title || '历史图片',
      prompt: item.prompt ? `来自历史记录\n\n${item.prompt}` : '来自历史记录',
    });
    pushToast({ tone: 'success', title: '历史图片已加入画布' });
  }

  function appendPromptToSelectedNodes(instruction: string) {
    const updatedCount = appendPromptToNodes({
      nodes,
      nodeIds: selectedCanvasNodeIdsRef.current,
      instruction,
      updateNode: updateCanvasNode,
    });
    if (!updatedCount) {
      pushToast({ tone: 'error', title: '没有写入节点', detail: '请先选中可写入内容的画布节点，或确认内容没有重复。' });
      return 0;
    }
    pushToast({ tone: 'success', title: '已追加提示词内容', detail: `${updatedCount} 个节点已更新。` });
    return updatedCount;
  }

  function metaInstructionBranchCountFromText(instruction: string) {
    const labeledMatch = instruction.match(/(?:分支数量|生成数量|场景方向|方向数量|图片数量|生成)\s*[：:为是]?\s*(\d{1,2})/);
    const looseMatch = labeledMatch ?? instruction.match(/(\d{1,2})\s*(?:个|条|组|张)?\s*(?:分支|方向|场景|图片)/);
    const count = looseMatch ? Number(looseMatch[1]) : undefined;
    return normalizeMetaInstructionBranchCount(count);
  }

  function metaInstructionImageStateForNode(
    node: CanvasNodeData,
    branchCount: number | undefined,
    imageProviderId: string | undefined,
    imageModel: string | undefined,
    imageAspectRatio?: CanvasGenerationConfig['aspectRatio'],
    imageSize?: ImageGenerationSize,
    imageConcurrency?: number,
  ): CanvasMetaInstructionState | undefined {
    if (!imageProviderId) {
      return undefined;
    }

    const provider = imageProviders.find((item) => item.id === imageProviderId);
    if (!provider) {
      return undefined;
    }

    return {
      status: 'idle',
      branchCount: branchCount ?? node.generationConfig?.count ?? 5,
      concurrency: normalizeMetaInstructionImageConcurrency(imageConcurrency),
      settings: {
        imageProviderId: provider.id,
        imageProviderLabel: provider.label,
        model: canonicalOpenAIImageModel(imageModel || provider.model),
        aspectRatio: imageAspectRatio ?? node.generationConfig?.aspectRatio ?? (node.type === ECOMMERCE_POSTER_NODE_TYPE ? '9:16' : '16:9'),
        imageSize: imageSize ?? node.generationConfig?.imageSize ?? '2K',
      },
      branches: [],
    };
  }

  function writeToSelectedMetaInstructionNode(
    instruction: string,
    options?: MetaInstructionWriteOptions,
  ) {
    const cleanInstruction = instruction.trim();
    if (!cleanInstruction) {
      return { ok: false, message: '没有可写入电商海报通用节点的内容。' };
    }

    const initialSelectedNodeIds = selectedCanvasNodeIdsRef.current;
    const selectedIdSet = new Set(initialSelectedNodeIds);
    const targetNodes = nodesRef.current.filter((node) => selectedIdSet.has(node.id) && isMetaInstructionNodeType(node.type));
    if (!targetNodes.length) {
      pushToast({ tone: 'error', title: '未选择电商海报通用节点', detail: '请先在画布中选择一个电商海报通用节点。' });
      return { ok: false, message: '请先在画布中选择一个电商海报通用节点。' };
    }
    const targetLabel = targetNodes.length === 1
      ? metaInstructionNodeLabel(targetNodes[0].type)
      : '电商海报通用节点';

    const branchCount = normalizeMetaInstructionBranchCount(options?.branchCount) ?? metaInstructionBranchCountFromText(cleanInstruction);
    const runTargets: CanvasNodeData[] = [];
    targetNodes.forEach((node) => {
      const selectedImageState = metaInstructionImageStateForNode(
        node,
        branchCount,
        options?.imageProviderId,
        options?.imageModel,
        options?.imageAspectRatio,
        options?.imageSize,
        options?.imageConcurrency,
      );
      const planningConfig = resolveMetaInstructionPlanningConfig(node, textProviders, activeTextProviderId);
      const baseGenerationConfig = node.generationConfig ?? createTextGenerationConfig(
        planningConfig.providerId,
        planningConfig.model,
      );
      const nextMetaInstructionState = selectedImageState
        ? {
            ...selectedImageState,
            status: options?.run ? 'planning' as const : selectedImageState.status,
            branches: [],
            endedAt: undefined,
          }
        : undefined;
      const nextGenerationConfig: CanvasGenerationConfig = {
        ...baseGenerationConfig,
        mode: 'text',
        providerId: planningConfig.providerId,
        model: planningConfig.model,
        ...(branchCount !== undefined ? { count: branchCount } : {}),
        ...(options?.imageAspectRatio ? { aspectRatio: options.imageAspectRatio } : {}),
        ...(options?.imageSize ? { imageSize: options.imageSize } : {}),
      };
      const nodePatch: Partial<CanvasNodeData> = {
        prompt: cleanInstruction,
        textOutput: undefined,
        outputAssetIds: [],
        generationHistory: [],
        metaInstructionState: nextMetaInstructionState,
        status: options?.run ? 'running' : 'idle',
        error: undefined,
        generationConfig: nextGenerationConfig,
      };
      const nextNode: CanvasNodeData = {
        ...node,
        ...nodePatch,
        status: nodePatch.status ?? node.status,
        metaInstructionState: nextMetaInstructionState,
        generationConfig: nextGenerationConfig,
      };

      updateCanvasNode(node.id, nodePatch);
      if (options?.run) {
        runTargets.push(nextNode);
      }
    });

    if (options?.run) {
      const createdPreviewNodes: CanvasNodeData[] = [];
      runTargets.forEach((node) => {
        const previewNode = createAutoImagePreviewNode(node, [...nodesRef.current, ...createdPreviewNodes]);
        if (previewNode) {
          createdPreviewNodes.push(previewNode);
        }
        window.setTimeout(() => {
          void runCanvasNodeWithImagePreview(node, previewNode);
        }, 0);
      });
      if (createdPreviewNodes.length) {
        selectCanvasNodes(initialSelectedNodeIds);
      }
      pushToast({ tone: 'success', title: '已写入并开始生成', detail: `${targetNodes.length} 个${targetLabel}已启动。` });
      return {
        ok: true,
        message: `已写入 ${targetNodes.length} 个${targetLabel}，并开始规划生成。`,
      };
    }

    pushToast({ tone: 'success', title: `已写入${targetLabel}`, detail: `${targetNodes.length} 个节点已更新。` });
    return {
      ok: true,
      message: `已写入 ${targetNodes.length} 个${targetLabel}。你可以检查内容后点击节点生成。`,
    };
  }

  function defaultImageProviderForNewNode() {
    return imageProviders.find((provider) => provider.id === activeImageProviderId) ?? imageProviders[0];
  }

  function addImageGenerationNode(position = menu?.world ?? { x: 140, y: 140 }) {
    const imageProvider = defaultImageProviderForNewNode();
    addCanvasNode('model-call', position, {
      title: '图片生成节点',
      prompt: '',
      generationConfig: {
        mode: 'image',
        providerId: imageProvider?.id ?? 'openai-image',
        model: imageProvider?.model ?? OPENAI_IMAGE_DEFAULT_MODEL,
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
      title: '图片预览节点',
      prompt: '',
      size: { width: 640, height: 420 },
    });
    setMenu(null);
  }

  function canvasRectsOverlap(left: CanvasRect, right: CanvasRect, padding = 0) {
    return left.left < right.right + padding &&
      left.right > right.left - padding &&
      left.top < right.bottom + padding &&
      left.bottom > right.top - padding;
  }

  function autoImagePreviewPosition(sourceNode: CanvasNodeData, occupiedNodes: CanvasNodeData[]) {
    let position = {
      x: sourceNode.position.x + sourceNode.size.width + AUTO_IMAGE_PREVIEW_OFFSET_X,
      y: sourceNode.position.y,
    };

    for (let attempt = 0; attempt < 18; attempt += 1) {
      const candidateRect = nodeRect({ position, size: AUTO_IMAGE_PREVIEW_NODE_SIZE });
      const hasCollision = occupiedNodes.some((node) => (
        node.id !== sourceNode.id && canvasRectsOverlap(candidateRect, nodeRect(node), 28)
      ));
      if (!hasCollision) {
        return position;
      }
      position = {
        ...position,
        y: position.y + AUTO_IMAGE_PREVIEW_OFFSET_Y,
      };
    }

    return position;
  }

  function shouldCreateAutoImagePreviewNode(sourceNode: CanvasNodeData) {
    return Boolean(getPortDefinition(sourceNode, PORTS.generatorImagesOut, 'output')) &&
      isMetaInstructionNodeType(sourceNode.type);
  }

  function createAutoImagePreviewNode(sourceNode: CanvasNodeData, occupiedNodes: CanvasNodeData[]) {
    if (!shouldCreateAutoImagePreviewNode(sourceNode)) {
      return undefined;
    }

    const previewIndex = canvasEdgesRef.current.filter((edge) => (
      edge.fromNodeId === sourceNode.id &&
      edge.toPortId === PORTS.imageIn &&
      edge.type === 'result'
    )).length + 1;
    const previewNode = addCanvasNode('image', autoImagePreviewPosition(sourceNode, occupiedNodes), {
      title: `图片预览 ${previewIndex} · ${sourceNode.title}`,
      prompt: sourceNode.prompt ? `来源：${sourceNode.title}\n\n${sourceNode.prompt}` : `来源：${sourceNode.title}`,
      size: AUTO_IMAGE_PREVIEW_NODE_SIZE,
      displayAspectRatio: sourceNode.metaInstructionState?.settings?.aspectRatio ?? sourceNode.generationConfig?.aspectRatio,
      generationConfig: sourceNode.generationConfig ? { ...sourceNode.generationConfig } : undefined,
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

    return previewNode;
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

  function finalizeAutoImagePreviewNode(
    sourceNode: CanvasNodeData,
    previewNode: CanvasNodeData | undefined,
    result: Awaited<ReturnType<typeof runCanvasNode>>,
  ) {
    if (!previewNode) {
      return;
    }

    const latestSourceNode = useWorkflowStore.getState().canvasNodes.find((item) => item.id === sourceNode.id) ??
      nodesRef.current.find((item) => item.id === sourceNode.id) ??
      sourceNode;
    const sourceState = imagePreviewSourceStateForNode(latestSourceNode);
    const sourceGenerationConfig = latestSourceNode.generationConfig
      ? { ...latestSourceNode.generationConfig }
      : previewNode.generationConfig;
    const sourceAspectRatio = latestSourceNode.metaInstructionState?.settings?.aspectRatio ??
      latestSourceNode.generationConfig?.aspectRatio ??
      latestSourceNode.displayAspectRatio;
    const sourceFailureMessages = sourceState.failedMessages ?? [];
    const failureDetail = sourceFailureMessages[0] ??
      sourceState.error ??
      result.error ??
      '图片生成失败';

    if (!result.ok) {
      updateCanvasNode(previewNode.id, {
        status: 'error',
        error: failureDetail,
        displayAspectRatio: sourceAspectRatio,
        generationConfig: sourceGenerationConfig,
      });
      return;
    }

    const generatedAssetIds = uniqueAssetIds(result.outputs?.imageAssetIds ?? []);
    if (!generatedAssetIds.length) {
      updateCanvasNode(previewNode.id, {
        status: 'error',
        error: sourceFailureMessages[0] ?? '本次生成没有返回图片。',
        displayAspectRatio: sourceAspectRatio,
        generationConfig: sourceGenerationConfig,
      });
      return;
    }

    const generatedPrompt = result.outputs?.generationHistory?.[0]?.prompt ??
      latestSourceNode.prompt ??
      latestSourceNode.textOutput ??
      '';
    const expectedCount = Math.max(sourceState.expectedCount, expectedImageOutputCountForNode(latestSourceNode));
    const hasPartialFailure = generatedAssetIds.length < expectedCount;
    const partialFailureDetail = sourceFailureMessages.length
      ? sourceFailureMessages.slice(0, 5).join('\n')
      : `已生成 ${generatedAssetIds.length}/${expectedCount} 张图片，部分生成失败。`;
    updateCanvasNode(previewNode.id, {
      assetId: generatedAssetIds[0],
      outputAssetIds: generatedAssetIds,
      displayAspectRatio: sourceAspectRatio,
      generationConfig: sourceGenerationConfig,
      prompt: generatedPrompt ? `来源：${latestSourceNode.title}\n\n${generatedPrompt}` : `来源：${latestSourceNode.title}`,
      status: hasPartialFailure ? 'error' : 'success',
      error: hasPartialFailure ? partialFailureDetail : undefined,
    });
  }

  async function runCanvasNodeWithImagePreview(sourceNode: CanvasNodeData, previewNode?: CanvasNodeData) {
    try {
      const runningSourcePatch: Partial<CanvasNodeData> = {
        status: 'running',
        error: undefined,
      };
      if (isMetaInstructionNodeType(sourceNode.type)) {
        runningSourcePatch.metaInstructionState = {
          ...(sourceNode.metaInstructionState ?? {
            branchCount: sourceNode.generationConfig?.count ?? 5,
            concurrency: META_INSTRUCTION_DEFAULT_IMAGE_CONCURRENCY,
            branches: [],
          }),
          status: sourceNode.metaInstructionState?.status === 'generating' ? 'generating' : 'planning',
          branchCount: expectedImageOutputCountForNode(sourceNode),
          branches: sourceNode.metaInstructionState?.branches ?? [],
          endedAt: undefined,
        };
      }
      updateCanvasNode(sourceNode.id, runningSourcePatch, { undo: false, persist: false });
      if (previewNode) {
        updateCanvasNode(previewNode.id, {
          status: 'running',
          error: undefined,
          displayAspectRatio: sourceNode.metaInstructionState?.settings?.aspectRatio ?? sourceNode.generationConfig?.aspectRatio,
          generationConfig: sourceNode.generationConfig ? { ...sourceNode.generationConfig } : previewNode.generationConfig,
        }, { undo: false, persist: false });
      }
      const result = await runCanvasNode(sourceNode.id);
      finalizeAutoImagePreviewNode(sourceNode, previewNode, result);
      return result;
    } catch (error) {
      const message = canvasRunErrorMessage(error);
      updateCanvasNode(sourceNode.id, {
        status: 'error',
        error: message,
      });
      if (previewNode) {
        updateCanvasNode(previewNode.id, {
          status: 'error',
          error: message,
        });
      }
      pushToast({ tone: 'error', title: '图片生成失败', detail: message });
      return { ok: false, error: message };
    }
  }

  function codexReferenceOutputPort(node: CanvasNodeData) {
    if (getPortDefinition(node, PORTS.imageOut, 'output')) {
      return PORTS.imageOut;
    }
    if (getPortDefinition(node, PORTS.generatorImagesOut, 'output')) {
      return PORTS.generatorImagesOut;
    }
    return undefined;
  }

  function codexSelectedReferenceNodes() {
    const selectedIdSet = new Set(selectedCanvasNodeIdsRef.current);
    return nodesRef.current.filter((node) => (
      selectedIdSet.has(node.id) &&
      previewAssetIdsForGeneratorSource(node).length > 0 &&
      Boolean(codexReferenceOutputPort(node))
    )).slice(0, 4);
  }

  function codexImageWorkflowAnchor(referenceNodes: CanvasNodeData[]) {
    const selectedNodes = nodesRef.current.filter((node) => selectedCanvasNodeIdsRef.current.includes(node.id));
    const relatedBounds = boundsForRects((selectedNodes.length ? selectedNodes : referenceNodes).map(nodeRect));
    if (relatedBounds) {
      return {
        x: relatedBounds.right + 180,
        y: relatedBounds.top,
      };
    }
    return toWorld(Math.max(120, window.innerWidth - 1180), 132);
  }

  async function codexReferenceImagesForNodes(referenceNodes: CanvasNodeData[]): Promise<CodexImageReferenceInput[]> {
    const assetIds = uniqueAssetIds(referenceNodes.flatMap((node) => previewAssetIdsForGeneratorSource(node))).slice(0, 6);
    const assets = (await Promise.all(assetIds.map((assetId) => getImageAsset(assetId))))
      .filter(Boolean) as ImageAssetRecord[];
    return assets
      .filter((asset) => Boolean(asset.dataUrl?.startsWith('data:image/')))
      .map((asset, index) => ({
        name: asset.name || `reference-${index + 1}.png`,
        mimeType: asset.mimeType || 'image/png',
        dataUrl: asset.dataUrl,
      }));
  }

  function requestCodexAspectRatioChoice(state: CodexAspectRatioDialogState) {
    codexAspectRatioResolveRef.current?.(undefined);
    setCodexAspectRatioDialog(state);
    return new Promise<CanvasGenerationConfig['aspectRatio'] | undefined>((resolve) => {
      codexAspectRatioResolveRef.current = resolve;
    });
  }

  function resolveCodexAspectRatioChoice(aspectRatio?: CanvasGenerationConfig['aspectRatio']) {
    const resolve = codexAspectRatioResolveRef.current;
    codexAspectRatioResolveRef.current = null;
    setCodexAspectRatioDialog(null);
    resolve?.(aspectRatio);
  }

  function codexImageTargetInstruction(
    aspectRatio: CanvasGenerationConfig['aspectRatio'],
    imageSize: ImageGenerationSize,
  ) {
    const dimensions = resolveImageGenerationDimensions(aspectRatio, imageSize);
    return dimensions
      ? `Target canvas output: aspect ratio ${aspectRatio}, exact image size ${dimensions.width} x ${dimensions.height}px. Generate the image in this ratio without borders or padding.`
      : `Target canvas output: aspect ratio ${aspectRatio}, image size ${imageSize}. Generate the image in this ratio without borders or padding.`;
  }

  function codexDirectImagePrompt(
    prompt: string,
    index: number,
    total: number,
    hasReferences: boolean,
    aspectRatio: CanvasGenerationConfig['aspectRatio'],
    imageSize: ImageGenerationSize,
  ) {
    return [
      'Generate exactly one image artifact for the canvas.',
      'Use the built-in Codex image generation capability. Do not write code, do not call external APIs, and do not only describe the image.',
      'Return the generated image as an image artifact. Keep text replies minimal.',
      'If image generation is unavailable in this Codex runtime, reply exactly: IMAGE_GENERATION_UNAVAILABLE',
      codexImageTargetInstruction(aspectRatio, imageSize),
      hasReferences
        ? 'Use the provided reference image files as visual/product references. Preserve product shape, packaging, colors, logo/text placement, and proportions when requested.'
        : '',
      '',
      `[Image ${index + 1} of ${total}]`,
      prompt.trim(),
    ].filter(Boolean).join('\n');
  }

  async function importCodexGeneratedImage(path: string, itemTitle: string, imageIndex: number) {
    const sidecarUrl = useAgentEngineStore.getState().sidecarUrl;
    const blob = await fetchCodexAssetBlob(path, sidecarUrl);
    const dataUrl = await blobToDataUrl(blob);
    const ext = blob.type.includes('jpeg')
      ? 'jpg'
      : blob.type.includes('webp')
        ? 'webp'
        : 'png';
    const asset = await ensureImageAssetPreview({
      id: createAssetId('codex-image'),
      name: `${itemTitle || 'codex-image'}-${imageIndex + 1}.${ext}`,
      mimeType: blob.type || 'image/png',
      dataUrl,
      createdAt: new Date().toISOString(),
    });
    await saveImageAsset(asset);
    return asset;
  }

  async function createCodexImageWorkflow(
    content: string,
    options?: CodexImageWorkflowOptions,
  ): Promise<CodexImageWorkflowResult> {
    const promptItems = extractCodexImagePrompts(content, 20);
    if (!promptItems.length) {
      const message = '没有识别到可拆分的图片提示词。请让 Codex 用“第1屏/第2屏”格式输出。';
      pushToast({ tone: 'error', title: '无法生成图片节点', detail: message });
      return {
        ok: false,
        message,
        promptCount: 0,
        generatedCount: 0,
        generatorNodeIds: [],
        previewNodeIds: [],
        imageAssetIds: [],
      };
    }

    const selectedImageConfig = nodesRef.current
      .filter((node) => selectedCanvasNodeIdsRef.current.includes(node.id))
      .map((node) => node.generationConfig)
      .find((config) => config?.mode === 'image' || config?.aspectRatio);
    const codexSettings = useAgentEngineStore.getState();
    const requestedBackend = options?.backend === 'openai-image-api' ? 'openai-image-api' : 'codex-native';
    const imageSize: ImageGenerationSize = options
      ? requestedBackend === 'openai-image-api'
        ? options.imageSize === '4K' ? '4K' : '2K'
        : '1K'
      : selectedImageConfig?.imageSize ?? '2K';
    const defaultAspectRatio = options?.aspectRatio ?? selectedImageConfig?.aspectRatio ?? '1:1';
    const missingAspectRatioItems = promptItems.filter((item) => !item.aspectRatio);
    const manualAspectRatio = missingAspectRatioItems.length
      ? await requestCodexAspectRatioChoice({
          promptCount: promptItems.length,
          missingCount: missingAspectRatioItems.length,
          defaultRatio: defaultAspectRatio,
          imageSize,
        })
      : undefined;
    if (missingAspectRatioItems.length && !manualAspectRatio) {
      const message = '已取消创建图片生成节点。';
      pushToast({ tone: 'info', title: '已取消生图', detail: message });
      return {
        ok: false,
        message,
        promptCount: promptItems.length,
        generatedCount: 0,
        generatorNodeIds: [],
        previewNodeIds: [],
        imageAssetIds: [],
      };
    }

    const resolvedPromptItems = promptItems.map((item) => {
      const rawAspectRatio = item.aspectRatio ?? manualAspectRatio ?? defaultAspectRatio;
      return {
        ...item,
        aspectRatio: requestedBackend === 'openai-image-api'
          ? normalizeGptImageApiAspectRatio(rawAspectRatio, imageSize)
          : rawAspectRatio,
      };
    });
    const referenceNodes = codexSelectedReferenceNodes();
    const referenceImages = await codexReferenceImagesForNodes(referenceNodes);
    const anchor = codexImageWorkflowAnchor(referenceNodes);
    const codexAuth = resolveCodexAuthConfig();
    let nextY = anchor.y;
    const createdNodes = resolvedPromptItems.map((item, index) => {
      const generatorSize = sizeForDisplayAspectRatio(item.aspectRatio);
      const targetDimensions = requestedBackend === 'openai-image-api'
        ? normalizeGptImageApiTargetDimensions(item.aspectRatio, imageSize, options?.targetDimensions) ??
          resolveImageGenerationDimensions(item.aspectRatio, imageSize)
        : undefined;
      const imageModel = requestedBackend === 'openai-image-api'
        ? openAIImageModelForSize(imageSize)
        : codexSettings.model;
      const generatorNode = addCanvasNode('model-call', { x: anchor.x, y: nextY }, {
        title: item.title || `Codex 图片 ${index + 1}`,
        prompt: item.prompt,
        generationConfig: {
          mode: 'image',
          providerId: 'codex-sidecar',
          model: imageModel,
          aspectRatio: item.aspectRatio,
          imageSize,
          count: 1,
          strength: selectedImageConfig?.strength ?? 85,
          codexImageBackend: requestedBackend,
          ...(requestedBackend === 'openai-image-api'
            ? {
                openAIImageProviderId: options?.openAIImageProviderId,
                targetDimensions,
              }
            : {}),
        },
        size: generatorSize,
        status: 'idle',
        error: undefined,
        outputAssetIds: [],
        generationHistory: [],
      });
      referenceNodes.forEach((referenceNode, referenceIndex) => {
        const fromPortId = codexReferenceOutputPort(referenceNode);
        if (!fromPortId) {
          return;
        }
        addCanvasEdge({
          fromNodeId: referenceNode.id,
          fromHandle: 'right',
          fromPortId,
          toNodeId: generatorNode.id,
          toHandle: referenceInputHandleForIndex(referenceIndex + 1),
          toPortId: PORTS.generatorReferencesIn,
          type: 'reference',
        });
      });

      nextY += generatorSize.height + 72;
      return generatorNode;
    });

    selectCanvasNodes(createdNodes.map((node) => node.id));
    pushToast({
      tone: 'success',
      title: '已创建图片生成节点',
      detail: `已创建 ${createdNodes.length} 个图片生成节点，开始自动生成。`,
    });

    const generatedAssetIds: string[] = [];
    const successfulNodeIds: string[] = [];
    const failureMessages: string[] = [];
    for (const [index, generatorNode] of createdNodes.entries()) {
      const item = resolvedPromptItems[index];
      if (!item) {
        continue;
      }
      const generationConfig = generatorNode.generationConfig;
      const aspectRatio = generationConfig?.aspectRatio ?? item.aspectRatio;
      const nodeImageSize = generationConfig?.imageSize ?? imageSize;
      try {
        updateCanvasNode(generatorNode.id, { status: 'running', error: undefined }, { undo: false, persist: false });
        if (requestedBackend === 'openai-image-api') {
          const apiResult = await runCanvasNodeWithImagePreview(generatorNode);
          const latestNode = useWorkflowStore.getState().canvasNodes.find((node) => node.id === generatorNode.id);
          const assetIds = uniqueAssetIds(apiResult.outputs?.imageAssetIds ?? latestNode?.outputAssetIds ?? []);
          if (!apiResult.ok || !assetIds.length) {
            const error = apiResult.error ?? latestNode?.error ?? 'GPT Image 2 API 没有返回图片。';
            failureMessages.push(`${item.title || `第 ${index + 1} 屏`}：${compactCodexWorkflowFailure(error)}`);
            continue;
          }
          generatedAssetIds.push(...assetIds);
          successfulNodeIds.push(generatorNode.id);
          continue;
        }
        const result = await generateCodexImageAndWait({
          projectId: currentProjectId || 'default',
          prompt: codexDirectImagePrompt(
            item.prompt,
            index,
            createdNodes.length,
            referenceImages.length > 0,
            aspectRatio,
            nodeImageSize,
          ),
          model: codexSettings.model,
          reasoningEffort: codexSettings.reasoningEffort,
          speed: codexAuth.authMode === 'default' ? codexSettings.speed : undefined,
          authMode: codexAuth.authMode,
          apiBaseUrl: codexAuth.apiBaseUrl,
          apiKey: codexAuth.apiKey,
          quotaLabel: codexAuth.quotaLabel,
          baseUrl: codexSettings.sidecarUrl,
          timeoutMs: CODEX_IMAGE_GENERATION_TIMEOUT_MS,
          referenceImages,
          source: 'canvas-node',
        });

        const imagePaths = result.imagePaths?.filter(Boolean) ?? [];
        if (!result.ok || !imagePaths.length) {
          const error = codexImageFailureDetail(result);
          failureMessages.push(`${item.title || `第 ${index + 1} 屏`}：${compactCodexWorkflowFailure(error)}`);
          updateCanvasNode(generatorNode.id, { status: 'error', error }, { undo: false });
          continue;
        }

        const assets = await Promise.all(imagePaths.map((imagePath, imageIndex) => (
          importCodexGeneratedImage(imagePath, item.title || `Codex 图片 ${index + 1}`, imageIndex)
        )));
        const assetIds = assets.map((asset) => asset.id);
        generatedAssetIds.push(...assetIds);
        successfulNodeIds.push(generatorNode.id);
        const createdAt = new Date().toISOString();
        const generationHistory = assets.map((asset) => ({
          id: createWorkflowId('history'),
          assetId: asset.id,
          providerLabel: 'Codex Sidecar',
          model: codexSettings.model,
          prompt: item.prompt,
          aspectRatio,
          imageSize: nodeImageSize,
          createdAt: asset.createdAt || createdAt,
          status: 'success' as const,
        }));
        updateCanvasNode(generatorNode.id, {
          status: 'success',
          error: undefined,
          assetId: assetIds[0],
          outputAssetIds: assetIds,
          generationHistory,
          generationConfig: generationConfig ? { ...generationConfig, aspectRatio, imageSize: nodeImageSize } : undefined,
          size: sizeForDisplayAspectRatio(aspectRatio),
        }, { undo: false });
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Codex 图片生成失败。';
        failureMessages.push(`${item.title || `第 ${index + 1} 屏`}：${compactCodexWorkflowFailure(message)}`);
        updateCanvasNode(generatorNode.id, { status: 'error', error: message }, { undo: false });
      }
    }

    const imageAssetIds = uniqueAssetIds(generatedAssetIds);
    const failedCount = createdNodes.length - successfulNodeIds.length;
    const ok = imageAssetIds.length > 0;
    const failureSummary = failureMessages.length
      ? `失败原因：${failureMessages.slice(0, 2).join('；')}${failureMessages.length > 2 ? `；另有 ${failureMessages.length - 2} 个失败节点` : ''}`
      : '请查看节点错误。';
    const message = ok
      ? `已生成 ${successfulNodeIds.length}/${createdNodes.length} 个图片生成节点。${failedCount > 0 ? `有 ${failedCount} 个失败。${failureSummary}` : '可以继续拼接详情页长图。'}`
      : `图片节点已创建，但 Codex 没有返回图片。${failureSummary}`;
    pushToast({
      tone: ok ? 'success' : 'error',
      title: ok ? 'Codex 图片生成完成' : 'Codex 图片生成失败',
      detail: message,
    });

    return {
      ok,
      message,
      promptCount: createdNodes.length,
      generatedCount: imageAssetIds.length,
      generatorNodeIds: createdNodes.map((node) => node.id),
      previewNodeIds: [],
      imageAssetIds,
    };
  }

  async function stitchCodexImageWorkflow(imageAssetIds: string[]): Promise<CodexImageStitchResult> {
    const uniqueIds = uniqueAssetIds(imageAssetIds);
    if (uniqueIds.length < 2) {
      return { ok: false, message: '至少需要 2 张生成图才能拼接详情页长图。' };
    }

    const loadedAssets = (await Promise.all(uniqueIds.map((assetId) => getImageAsset(assetId))))
      .filter(Boolean) as ImageAssetRecord[];
    if (loadedAssets.length < 2) {
      return { ok: false, message: '没有读取到足够的本地图片资产。' };
    }

    const stitchedAsset = await stitchImageAssetsVertically(loadedAssets, {
      name: 'Codex 详情页长图.png',
      background: '#ffffff',
    });
    await saveImageAsset(stitchedAsset);

    const relatedAssetIdSet = new Set(uniqueIds);
    const relatedNodes = nodesRef.current.filter((node) => (
      assetIdsForNode(node).some((assetId) => Boolean(assetId && relatedAssetIdSet.has(assetId)))
    ));
    const relatedBounds = boundsForRects(relatedNodes.map(nodeRect));
    const nodePosition = relatedBounds
      ? { x: relatedBounds.right + 180, y: relatedBounds.top }
      : toWorld(Math.max(120, window.innerWidth - 920), Math.max(96, window.innerHeight / 2 - 260));
    const stitchedNode = await createImageNodeFromAsset({
      asset: stitchedAsset,
      position: nodePosition,
      deps: { addNode: addCanvasNode, saveImageAsset },
      titleFallback: 'Codex 详情页长图',
      prompt: `由 ${loadedAssets.length} 张 Codex 生成图自动拼接。`,
    });
    selectCanvasNodes([stitchedNode.id]);
    const message = `已拼接 ${loadedAssets.length} 张图片，并创建详情页长图节点。`;
    pushToast({ tone: 'success', title: '详情页长图已生成', detail: message });
    return {
      ok: true,
      message,
      imageAssetId: stitchedAsset.id,
      nodeId: stitchedNode.id,
    };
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

  function nextReferenceInputHandleForNode(nodeId: string) {
    const count = canvasEdges.filter((edge) => (
      edge.toNodeId === nodeId && edge.toPortId === PORTS.generatorReferencesIn
    )).length;
    return referenceInputHandleForIndex(count + 1);
  }

  function connectCanvasNodes(
    fromNode: CanvasNodeData,
    fromHandle: CanvasEdgeHandle,
    fromPortId: string,
    toNode: CanvasNodeData,
    requestedToHandle?: CanvasEdgeHandle,
  ) {
    const toPortId = compatibleInputPortForTarget(fromNode, fromPortId, toNode);
    if (!toPortId) {
      return undefined;
    }
    const toHandle = toPortId === PORTS.generatorReferencesIn
      ? requestedToHandle && isReferenceInputHandle(requestedToHandle)
        ? requestedToHandle
        : nextReferenceInputHandleForNode(toNode.id)
      : 'input';
    return addCanvasEdge({
      fromNodeId: fromNode.id,
      fromHandle,
      fromPortId,
      toNodeId: toNode.id,
      toHandle,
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
    const imageProvider = defaultImageProviderForNewNode();
    const textOption = defaultTextModelOption();
    const textProvider = textProviders.find((item) => item.providerType === textOption.providerType) ?? textProviders[0];
    const baseGenerationConfig = {
      mode: type === 'text' || type === 'agent' ? type : type,
      providerId: imageProvider?.id ?? 'openai-image',
      model: imageProvider?.model ?? OPENAI_IMAGE_DEFAULT_MODEL,
      aspectRatio: '16:9',
      imageSize: '2K',
      count: 1,
      strength: 85,
    } satisfies NonNullable<CanvasNodeData['generationConfig']>;

    let nextNode: CanvasNodeData;
    if (type === 'agent') {
      nextNode = addCanvasNode('agent', position, {
        title: '脚本 / Agent',
        prompt: '',
        size: { width: 520, height: 292 },
        generationConfig: {
          ...createTextGenerationConfig(textProvider?.id ?? defaultTextProviderId, textOption.model),
          mode: 'agent',
        },
      });
    } else {
      nextNode = addCanvasNode('model-call', position, {
        title: type === 'text'
          ? '大模型语言'
          : type === 'video'
            ? '视频生成'
            : type === 'audio'
              ? '音频生成'
              : '图片生成',
        prompt: '',
        size: { width: 560, height: 315 },
        generationConfig: type === 'text'
          ? createTextGenerationConfig(textProvider?.id ?? defaultTextProviderId, textOption.model)
          : { ...baseGenerationConfig, mode: type },
      });
    }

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

  function openImagePreview(assetId: string, title: string) {
    setPreviewImage(previewSelectionForAsset(assetId, title, nodesRef.current));
  }

  function openImageEdit(node: CanvasNodeData) {
    if (!previewAssetIdsForNode(node).length) {
      pushToast({ tone: 'error', title: '当前节点没有可精修图片', detail: '请先上传图片或生成图片结果。' });
      return;
    }
    setPreviewImage(null);
    setEditingImageNodeId(node.id);
  }

  function navigateImagePreview(index: number) {
    setPreviewImage((current) => {
      if (!current?.items?.length) {
        return current;
      }
      const nextIndex = Math.max(0, Math.min(index, current.items.length - 1));
      const next = current.items[nextIndex];
      return next ? { ...next, items: current.items, index: nextIndex } : current;
    });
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
        applyViewport(payload.viewport, { candidateNodes: payload.nodes });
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

  function openCleanupDialog() {
    setMenu(null);
    setConnectionActionMenu(null);
    setCleanupDialogOpen(true);
  }

  async function cleanupCanvas() {
    if (cleanupRunning) {
      return;
    }

    setCleanupRunning(true);
    try {
      const latestNodes = useWorkflowStore.getState().canvasNodes;
      const result = await cleanupCanvasStorage({
        currentProjectId,
        currentNodes: latestNodes,
      });
      const cleanedNodeById = new Map(result.cleanedNodes.map((node) => [node.id, node]));
      const patches = result.changedNodeIds.flatMap((id) => {
        const node = cleanedNodeById.get(id);
        return node
          ? [{
              id,
              patch: {
                assetId: node.assetId,
                referencedAssetIds: node.referencedAssetIds,
                outputAssetIds: node.outputAssetIds,
                generationHistory: node.generationHistory,
                imageEditState: node.imageEditState,
              },
            }]
          : [];
      });
      if (patches.length) {
        updateCanvasNodesBatch(patches);
      }

      const removedLogs = useWorkflowStore.getState().logs.length;
      useWorkflowStore.getState().clearLogs();
      setMenu(null);
      setConnectionActionMenu(null);
      setPreviewImage(null);
      setEdgeCutAction(null);
      setDragOver(false);
      setLogsOpen(false);
      setExpandedHistoryNodeIds(new Set());
      clearSelectionPreview();
      clearConnectionDraftPreview();
      clearSnapGuidePreview();
      clearNodePreviewPositions({ resetDom: true });
      clearNodePreviewSizes({ resetDom: true });

      const summary = [
        removedLogs ? `${removedLogs} 条运行日志` : '',
        result.removedHistoryItems ? `${result.removedHistoryItems} 条无效历史` : '',
        result.removedInvalidAssetRefs ? `${result.removedInvalidAssetRefs} 个失效图片引用` : '',
        result.deletedOrphanAssets ? `${result.deletedOrphanAssets} 个孤儿图片资产` : '',
      ].filter(Boolean).join('，');

      pushToast({
        tone: 'success',
        title: summary ? '清理完成' : '清理完成，未发现可释放内容',
        detail: summary || `已检查 ${result.totalIndexedAssets} 个图片资产。`,
      });
    } catch (error) {
      pushToast({
        tone: 'error',
        title: '清理失败',
        detail: error instanceof Error ? error.message : '无法完成本地缓存清理。',
      });
    } finally {
      setCleanupRunning(false);
      setCleanupDialogOpen(false);
    }
  }

  async function runImageGeneratorNodesBatch(targetNodes: CanvasNodeData[]) {
    const runnableNodes = targetNodes.filter((node) => isImageGeneratorNode(node) && !isNodeRunning(node.status));
    if (!runnableNodes.length) {
      pushToast({ tone: 'info', title: '没有可批量生成的图片节点' });
      return;
    }

    pushToast({
      tone: 'info',
      title: `开始批量生成 ${runnableNodes.length} 个图片节点`,
    });
    const previousNodeIds = selectedCanvasNodeIdsRef.current;
    const previousEdgeId = selectedCanvasEdgeIdRef.current;
    const createdPreviewNodes: CanvasNodeData[] = [];
    const results = await Promise.allSettled(runnableNodes.map((node) => {
      const previewNode = createAutoImagePreviewNode(node, [...nodesRef.current, ...createdPreviewNodes]);
      if (previewNode) {
        createdPreviewNodes.push(previewNode);
      }
      return runCanvasNodeWithImagePreview(node, previewNode);
    }));
    if (createdPreviewNodes.length) {
      restoreCanvasSelection(previousNodeIds, previousEdgeId);
    }
    const failedCount = results.reduce((count, result) => (
      result.status === 'rejected' || (result.status === 'fulfilled' && !result.value.ok)
        ? count + 1
        : count
    ), 0);

    pushToast({
      tone: failedCount ? 'error' : 'success',
      title: failedCount
        ? `批量生成完成，${failedCount} 个节点失败`
        : `批量生成完成：${runnableNodes.length} 个图片节点`,
    });
  }

  async function runSelectedGeneratorNodes(nodeIds = selectedCanvasNodeIdsRef.current) {
    const selectedIdSet = new Set(nodeIds);
    const targetNodes = nodesRef.current.filter((node) => selectedIdSet.has(node.id) && isImageGeneratorNode(node));
    await runImageGeneratorNodesBatch(targetNodes);
  }

  async function runSelectedNode() {
    const selectedIdSet = new Set(selectedCanvasNodeIdsRef.current);
    const selectedImageGenerators = nodesRef.current.filter((node) => selectedIdSet.has(node.id) && isImageGeneratorNode(node));
    if (selectedImageGenerators.length > 1) {
      await runImageGeneratorNodesBatch(selectedImageGenerators);
      return;
    }

    const node = selectedNode ?? nodes.find(isModelCallNode);
    if (!node) {
      pushToast({ tone: 'error', title: '没有可运行节点', detail: '请先创建或选中模型调用节点。' });
      return;
    }
    await generateForNode(node);
  }

  function stopRunningNodes() {
    const running = nodes.filter((node) => isNodeRunning(node.status));
    running.forEach((node) => {
      const metaInstructionState = node.metaInstructionState
        ? {
          ...node.metaInstructionState,
          status: 'error' as const,
          endedAt: new Date().toISOString(),
          branches: node.metaInstructionState.branches.map((branch) => (
            branch.status === 'running' || branch.status === 'queued'
              ? {
                ...branch,
                status: 'error' as const,
                error: '已手动停止。',
                endedAt: new Date().toISOString(),
              }
              : branch
          )),
        }
        : undefined;
      updateCanvasNode(node.id, {
        status: 'error',
        error: '已手动停止。',
        ...(metaInstructionState ? { metaInstructionState } : {}),
      }, { undo: false });
    });
    pushToast({
      tone: running.length ? 'error' : 'info',
      title: running.length ? '已停止运行节点' : '当前没有运行中的节点',
    });
  }

  function focusMinimapPoint(event: MouseEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const worldX = minimapBounds.left + ((event.clientX - rect.left) / rect.width) * minimapBounds.width;
    const worldY = minimapBounds.top + ((event.clientY - rect.top) / rect.height) * minimapBounds.height;
    const safeViewport = getCanvasSafeViewport();
    applyViewport(normalizeViewport({
      ...liveViewport,
      x: Math.round(safeViewport.centerX - worldX * liveViewport.zoom),
      y: Math.round(safeViewport.centerY - worldY * liveViewport.zoom),
    }, getCanvasViewportMinZoom()));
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
    if (suppressNodeClickSelectionRef.current === id) {
      suppressNodeClickSelectionRef.current = null;
      return;
    }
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
      updateCanvasNodesBatch(selectedNodes.map((node) => ({
        id: node.id,
        patch: {
          position: {
            x: Math.round(node.position.x / SNAP_GRID_SIZE) * SNAP_GRID_SIZE,
            y: Math.round(node.position.y / SNAP_GRID_SIZE) * SNAP_GRID_SIZE,
          },
        },
      })));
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
      const patches = sorted.map((node) => {
        const patch = { id: node.id, patch: { position: { ...node.position, x: Math.round(cursor) } } };
        cursor += node.size.width + gap;
        return patch;
      });
      updateCanvasNodesBatch(patches);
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
      const patches = sorted.map((node) => {
        const patch = { id: node.id, patch: { position: { ...node.position, y: Math.round(cursor) } } };
        cursor += node.size.height + gap;
        return patch;
      });
      updateCanvasNodesBatch(patches);
      return;
    }

    updateCanvasNodesBatch(selectedNodes.map((node) => {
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
      return { id: node.id, patch: { position: nextPosition } };
    }));
  }

  function startNodeDrag(event: PointerEvent<HTMLDivElement>, nodeId: string) {
    markCanvasPerf('nodeDrag.pointerdown');
    if ((event.target as HTMLElement).closest('button, input, select, textarea, .connection-handle, .node-resize-handle')) {
      return;
    }
    if (event.button !== 0) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    focusCanvas();
    if (canvasPanModeRef.current === 'space-left' && spacePanActiveRef.current) {
      if (generatedHistoryPanelOpen) {
        setGeneratedHistoryPanelOpen(false);
      }
      setMenu(null);
      setConnectionActionMenu(null);
      beginPanInteraction(event.clientX, event.clientY, event.pointerId);
      return;
    }
    deferWorkflowPersistence();
    const additive = event.shiftKey || event.ctrlKey || event.metaKey;
    const node = nodes.find((item) => item.id === nodeId);
    if (!node) {
      return;
    }
    const isAlreadySelected = selectedCanvasNodeIds.includes(nodeId);
    const dragIds = isAlreadySelected ? selectedCanvasNodeIds : [nodeId];
    const dragIdSet = new Set(dragIds);
    const nodeOrigins = nodes
      .filter((item) => dragIdSet.has(item.id))
      .map((item) => ({
        id: item.id,
        x: item.position.x,
        y: item.position.y,
        width: item.size.width,
        height: item.size.height,
      }));
    nodeDragController.start({
      pointerId: event.pointerId,
      sourceNodeId: nodeId,
      startX: event.clientX,
      startY: event.clientY,
      nodeOrigins,
      draggedIdSet: dragIdSet,
      originBounds: boundsForDraggedNodes(nodeOrigins) ?? {
          left: node.position.x,
          top: node.position.y,
          right: node.position.x + node.size.width,
          bottom: node.position.y + node.size.height,
          centerX: node.position.x + node.size.width / 2,
          centerY: node.position.y + node.size.height / 2,
          width: node.size.width,
          height: node.size.height,
        },
      previewPositions: new Map(),
      moved: false,
      pendingSelection: isAlreadySelected
        ? undefined
        : {
            id: nodeId,
            clickMode: additive ? 'toggle' : 'replace',
            dragMode: additive ? 'add' : 'replace',
          },
    });
    canvasCommands.beginTransaction('drag-nodes', { nodeIds: dragIds });
    dragRef.current = { kind: 'node', pointerId: event.pointerId };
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
    markDraggingNodes([node.id]);
    selectCanvasNode(node.id, 'replace');
    canvasCommands.beginTransaction('resize-node', { nodeId: node.id, handle });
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
    if (generatedHistoryPanelOpen) {
      setGeneratedHistoryPanelOpen(false);
    }
    setMenu(null);
    setConnectionActionMenu(null);

    const shouldStartSpacePan = event.button === 0 &&
      canvasPanModeRef.current === 'space-left' &&
      spacePanActiveRef.current;

    if (event.button === 1 || shouldStartSpacePan) {
      beginPanInteraction(event.clientX, event.clientY, event.pointerId);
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
    if (drag.kind === 'node') {
      nodeDragController.schedule(event.clientX, event.clientY);
      return;
    }
    scheduleDragFrame(event.clientX, event.clientY);
  }

  function completeConnection(event: PointerEvent<HTMLDivElement>, drag: Extract<DragState, { kind: 'connect' }>) {
    const element = document.elementFromPoint(event.clientX, event.clientY);
    const slotTarget = referenceSlotTargetFromElement(element);
    const target = element?.closest<HTMLElement>('[data-connect-target]');
    const hoveredNode = slotTarget?.element.closest<HTMLElement>('.node-position') ?? element?.closest<HTMLElement>('.node-position');
    const targetNodeId = slotTarget?.nodeId ?? target?.dataset.connectTarget;
    const hoveredNodeId = hoveredNode?.dataset.nodeId;
    const fromNode = nodes.find((node) => node.id === drag.fromNodeId);
    if (!fromNode) {
      pushToast({ tone: 'error', title: '连接失败', detail: '起点节点不存在。' });
      return;
    }

    let toNode = nodes.find((node) => node.id === targetNodeId);
    if (slotTarget && toNode) {
      const canUseReferenceSlot = canConnectPorts(fromNode, drag.fromPortId, toNode, PORTS.generatorReferencesIn);
      if (!canUseReferenceSlot) {
        pushToast({ tone: 'error', title: '参考图连接失败', detail: '参考图槽只接受图片输出节点。' });
        return;
      }
    }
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

    const edge = connectCanvasNodes(fromNode, drag.fromHandle, drag.fromPortId, toNode, slotTarget?.handle);
    if (edge) {
      pushToast({ tone: 'success', title: '已创建节点连接' });
    } else {
      pushToast({ tone: 'error', title: '连接未创建', detail: '两个端口类型不匹配，或这两个节点之间已经有相同连接。' });
    }
  }

  function commitLiveInteraction(drag: DragState | null) {
    if (drag?.kind === 'node') {
      const positions = nodeDragController.commit();
      if (positions.length) {
        canvasCommands.commitMoveNodes(positions);
      } else {
        canvasCommands.commitTransaction();
      }
    }
    if (drag?.kind === 'resize') {
      const nextSize = previewSizesRef.current?.get(drag.nodeId);
      if (nextSize) {
        canvasCommands.commitPatchNode(drag.nodeId, { size: nextSize });
      } else {
        canvasCommands.commitTransaction();
      }
    }
    if (drag?.kind === 'pan') {
      const nextViewport = viewportRef.current;
      applyViewportDom(nextViewport, { syncGrid: true });
      setLiveViewport(nextViewport);
      syncCullingViewport(nextViewport);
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
    clearDraggingNodes();
    setNodeDraggingDomState(false);
    applyInteractionDomState(false);
    selectionBoxRef.current = null;
    dragRef.current = null;
    dragPointRef.current = null;
    nodeDragController.reset();
    setDeferredSelectedNodeIds((current) => (
      sameStringList(current, selectedCanvasNodeIdsRef.current) ? current : selectedCanvasNodeIdsRef.current
    ));
  }

  function finalizeInteraction(
    event?: PointerEvent<HTMLDivElement>,
    options: { completeConnection?: boolean; completeSelection?: boolean; releasePointer?: boolean; commitPreview?: boolean } = {},
  ) {
    let drag = dragRef.current;
    if (!drag || (event && drag.pointerId !== event.pointerId)) {
      return;
    }
    const nodeDragSession = drag.kind === 'node' ? nodeDragController.getSession() : undefined;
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
      if (drag.kind === 'pan') {
        const restoredViewport = normalizeCanvasViewport(viewport);
        applyViewport(restoredViewport, { persist: false });
        syncCullingViewport(restoredViewport);
      }
      if (drag.kind === 'node' || drag.kind === 'resize') {
        canvasCommands.cancelTransaction();
      }
      clearNodePreviewPositions({ resetDom: true });
      clearNodePreviewSizes({ resetDom: true });
    } else {
      commitLiveInteraction(drag);
    }
    if (options.commitPreview !== false && drag.kind === 'node' && nodeDragSession?.moved) {
      suppressNodeClickSelectionRef.current = nodeDragSession.sourceNodeId;
      window.setTimeout(() => {
        if (suppressNodeClickSelectionRef.current === nodeDragSession.sourceNodeId) {
          suppressNodeClickSelectionRef.current = null;
        }
      }, 0);
    }
    if (options.commitPreview !== false && drag.kind === 'node' && nodeDragSession?.pendingSelection) {
      const pendingSelection = nodeDragSession.pendingSelection;
      if (!nodeDragSession.moved) {
        suppressNodeClickSelectionRef.current = pendingSelection.id;
        window.setTimeout(() => {
          if (suppressNodeClickSelectionRef.current === pendingSelection.id) {
            suppressNodeClickSelectionRef.current = null;
          }
        }, 0);
      }
      selectCanvasNode(
        pendingSelection.id,
        nodeDragSession.moved ? pendingSelection.dragMode : pendingSelection.clickMode,
      );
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

  function openMenuOnCanvasDoubleClick(event: MouseEvent<HTMLDivElement>) {
    if (event.button !== 0 || isInteractiveTarget(event.target) || isCanvasDoubleClickBlockedTarget(event.target)) {
      return;
    }

  const target = event.target as HTMLElement;
  if (
    target.closest('.node-position') ||
    target.closest('[data-edge-id]') ||
    isPointInsideCanvasNode(canvasRef.current, event.clientX, event.clientY)
  ) {
    return;
  }

    event.preventDefault();
    event.stopPropagation();
    setMenu({
      x: event.clientX,
      y: event.clientY,
      world: toWorld(event.clientX, event.clientY),
    });
    setConnectionActionMenu(null);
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
    const previousNodeIds = selectedCanvasNodeIdsRef.current;
    const previousEdgeId = selectedCanvasEdgeIdRef.current;
    const previewNode = createAutoImagePreviewNode(node, nodesRef.current);
    if (previewNode) {
      restoreCanvasSelection(previousNodeIds, previousEdgeId);
    }
    return runCanvasNodeWithImagePreview(node, previewNode);
  }

  const copyCanvasSelection = useStableEvent(() => {
    const selectedIds = selectedCanvasNodeIdsRef.current;
    if (!selectedIds.length) {
      return false;
    }

    const selectedIdSet = new Set(selectedIds);
    const selectedNodes = selectedIds
      .map((id) => nodesRef.current.find((node) => node.id === id))
      .filter(Boolean) as CanvasNodeData[];
    if (!selectedNodes.length) {
      return false;
    }

    canvasClipboardRef.current = {
      nodes: selectedNodes.map(cloneCanvasNode),
      edges: canvasEdgesRef.current
        .filter((edge) => selectedIdSet.has(edge.fromNodeId) && selectedIdSet.has(edge.toNodeId))
        .map((edge) => ({ ...edge })),
      pasteCount: 0,
    };
    pushToast({
      tone: 'success',
      title: `已复制 ${selectedNodes.length} 个节点`,
      detail: '按 Ctrl+V 粘贴到画布。',
    });
    return true;
  });

  const pasteCanvasClipboard = useStableEvent(() => {
    const clipboard = canvasClipboardRef.current;
    if (!clipboard?.nodes.length) {
      return false;
    }

    const now = new Date().toISOString();
    const offset = 48 * (clipboard.pasteCount + 1);
    const idMap = new Map(clipboard.nodes.map((node) => [node.id, createWorkflowId(node.type)]));
    const pastedNodes = clipboard.nodes.map((node) => ({
      ...cloneCanvasNode(node),
      id: idMap.get(node.id)!,
      position: {
        x: node.position.x + offset,
        y: node.position.y + offset,
      },
      createdAt: now,
      updatedAt: now,
    }));
    const pastedEdges = clipboard.edges.flatMap((edge) => {
      const fromNodeId = idMap.get(edge.fromNodeId);
      const toNodeId = idMap.get(edge.toNodeId);
      if (!fromNodeId || !toNodeId) {
        return [];
      }
      return [{
        ...edge,
        id: createWorkflowId('edge'),
        fromNodeId,
        toNodeId,
      }];
    });

    setCanvasGraph(
      [...nodesRef.current, ...pastedNodes],
      [...canvasEdgesRef.current, ...pastedEdges],
    );
    selectCanvasNodes(pastedNodes.map((node) => node.id));
    canvasClipboardRef.current = {
      ...clipboard,
      pasteCount: clipboard.pasteCount + 1,
    };
    setMenu(null);
    setConnectionActionMenu(null);
    pushToast({
      tone: 'success',
      title: `已粘贴 ${pastedNodes.length} 个节点`,
    });
    return true;
  });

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
    copyCanvasSelection,
    deleteSelectedCanvasItems,
    pasteCanvasClipboard,
    pasteImageFromClipboard,
    undoCanvas,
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
  const stableRerunMetaInstructionBranches = useStableEvent((node: CanvasNodeData, branchIds?: string[]) => {
    void rerunMetaInstructionNodeBranches(node.id, branchIds);
  });
  const stableOpenImagePreview = useStableEvent((assetId: string, title: string) => {
    openImagePreview(assetId, title);
  });
  const stableOpenImageEdit = useStableEvent((node: CanvasNodeData) => {
    openImageEdit(node);
  });
  const stableHideSelectedImagePreviews = useStableEvent(() => {
    setSelectedImagePreviewMode('hidden');
  });
  const stableCollapseSelectedImagePreviews = useStableEvent(() => {
    setSelectedImagePreviewMode('collapsed');
  });
  const stableRestoreSelectedImagePreviews = useStableEvent(restoreSelectedImagePreviews);
  const stableNavigateImagePreview = useStableEvent(navigateImagePreview);
  const stableDownloadImage = useStableEvent((assetId: string, title: string) => {
    void downloadImageAsset(assetId, title);
  });
  const stableShowEdgeCutAction = useStableEvent(showEdgeCutAction);
  const stableScheduleHideEdgeCutAction = useStableEvent(scheduleHideEdgeCutAction);
  const stableClearEdgeCutHideTimer = useStableEvent(clearEdgeCutHideTimer);
  const stableCutCanvasEdge = useStableEvent(cutCanvasEdge);
  const stableClearReferenceInputs = useStableEvent(clearReferenceInputsForNode);
  const stableReorderReferenceInputSlots = useStableEvent(reorderReferenceInputSlots);
  const stableOpenContextMenu = useStableEvent(openContextMenu);
  const stableToggleApiSettings = useStableEvent(() => setApiSettingsOpen((value) => !value));
  const stableCloseApiSettings = useStableEvent(() => setApiSettingsOpen(false));
  const stableAddPromptNode = useStableEvent(() => addNode('prompt', toWorld(window.innerWidth / 2 - 240, 180)));
  const stableAddEcommercePosterNode = useStableEvent(() => addNode(ECOMMERCE_POSTER_NODE_TYPE, toWorld(window.innerWidth / 2 - 360, 180)));
  const stableRunSelectedNode = useStableEvent(() => {
    void runSelectedNode();
  });
  const stableRunSelectedGenerators = useStableEvent((nodeIds: string[]) => {
    void runSelectedGeneratorNodes(nodeIds);
  });
  const stableStopRunningNodes = useStableEvent(stopRunningNodes);
  const stableOpenCanvasImport = useStableEvent(() => {
    canvasImportRef.current?.click();
  });
  const stableOpenCleanupDialog = useStableEvent(openCleanupDialog);
  const stableClearCanvas = useStableEvent(clearCanvas);
  const stableToggleMinimap = useStableEvent(() => updateCanvasPrefs({ showMinimap: !canvasPrefs.showMinimap }));
  const stableToggleKnowledgePanel = useStableEvent(() => setKnowledgePanelOpen((value) => !value));
  const stableOpenSystemAnnouncement = useStableEvent(openSystemAnnouncement);
  const stableToggleThemeMode = useStableEvent(toggleThemeMode);
  const stableToggleLogs = useStableEvent(() => setLogsOpen((value) => !value));
  const stableToggleTopbarCompact = useStableEvent(() => updateCanvasPrefs({ compactTopbar: !canvasPrefs.compactTopbar }));
  const stableCloseKnowledgePanel = useStableEvent(() => setKnowledgePanelOpen(false));
  const stableCreateAssistantImageNode = useStableEvent((asset: ImageAssetRecord, screenPoint?: CanvasPoint) => (
    addAssistantImageAsset(
      asset,
      screenPoint ? toWorld(screenPoint.x, screenPoint.y) : undefined,
    )
  ));
  const stableCreateNodeFromGeneratedHistory = useStableEvent(createNodeFromGeneratedHistoryItem);
  const stableAppendPromptToSelectedNodes = useStableEvent(appendPromptToSelectedNodes);
  const stableCreateCodexImageWorkflow = useStableEvent(createCodexImageWorkflow);
  const stableStitchCodexImageWorkflow = useStableEvent(stitchCodexImageWorkflow);
  const stableWriteMetaInstructionNode = useStableEvent(writeToSelectedMetaInstructionNode);
  const stableZoomOut = useStableEvent(() => zoomViewportFromCenter(1 / BUTTON_ZOOM_FACTOR));
  const stableZoomIn = useStableEvent(() => zoomViewportFromCenter(BUTTON_ZOOM_FACTOR));
  const stableFitCanvasContent = useStableEvent(fitCanvasContent);
  const stableFocusMinimapPoint = useStableEvent(focusMinimapPoint);
  const stableDeleteSelected = useStableEvent(() => {
    void deleteSelectedCanvasItems();
  });
  const stableAlignSelectedNodes = useStableEvent(alignSelectedNodes);
  const stableRunNode = useStableEvent((id: string) => {
    void runCanvasNode(id);
  });
  const stableDeleteNode = useStableEvent((id: string) => {
    void deleteNodesWithAssets([id]);
  });
  const stableDeleteHistoryItem = useStableEvent((node: CanvasNodeData, item: CanvasGenerationHistoryItem) => {
    void deleteHistoryItem(node, item);
  });
  const stableToggleGenerationHistory = useStableEvent(toggleGenerationHistory);
  const stableSetHistoryOutput = useStableEvent(setHistoryItemAsOutput);
  const stableCreateNodeFromHistory = useStableEvent(createNodeFromHistoryItem);
  const stableCloseLogs = useStableEvent(() => setLogsOpen(false));
  const getNodeTypeLabel = useCallback((type: CanvasNodeType) => typeMeta[type]?.label ?? typeMeta['model-call'].label, []);
  const knowledgePanelInitialPosition = useMemo(() => ({
    x: Math.max(16, canvasSize.width - 876),
    y: 86,
  }), [canvasSize.width]);
  const minimapViewportOverlayStyle = useMemo(
    () => (canvasPrefs.showMinimap ? minimapViewportStyle(minimapBounds, liveViewport, canvasSize) : EMPTY_MINIMAP_STYLE),
    [canvasPrefs.showMinimap, canvasSize, liveViewport, minimapBounds],
  );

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
          logsOpen ? 'is-logs-open' : '',
          selectedCanvasNodeIds.length ? 'has-selection' : '',
          canvasPrefs.showMinimap ? 'has-minimap' : '',
          lowEffects ? 'is-low-effects' : '',
          canvasPrefs.reduceTransparency ? 'reduce-transparency' : '',
          aiAssistantCollapsed ? 'ai-assistant-collapsed' : 'ai-assistant-expanded',
          !aiAssistantCollapsed && agentEngine === 'codex-sidecar' ? 'codex-sidecar-expanded' : '',
          themeMode === 'light' ? 'theme-light' : 'theme-dark',
          canvasPanMode === 'space-left' ? 'pan-mode-space-left' : 'pan-mode-wheel',
          spacePanActive ? 'is-space-pan-ready' : '',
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
        onDoubleClick={openMenuOnCanvasDoubleClick}
        onWheel={zoomCanvas}
        onAuxClick={(event) => {
          if (event.button === 1) {
            event.preventDefault();
          }
        }}
        onContextMenu={openContextMenu}
        onDragOver={(event) => {
          event.preventDefault();
          event.dataTransfer.dropEffect = 'copy';
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={async (event) => {
          event.preventDefault();
          setDragOver(false);
          const dropPosition = toWorld(event.clientX, event.clientY);
          const assistantImagePayload = event.dataTransfer.getData(AI_ASSISTANT_IMAGE_DRAG_TYPE);
          const imageFiles = imageFilesFromDataTransfer(event.dataTransfer);
          const shouldTrySkillDrop = agentEngine === 'codex-sidecar' && isLikelyCodexSkillTransfer(event.dataTransfer);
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
                }, dropPosition);
                return;
              }
            } catch {
              pushToast({ tone: 'error', title: '无法读取 AI 助手图片' });
              return;
            }
          }
          if (imageFiles.length && !shouldTrySkillDrop) {
            await addImageFiles(imageFiles, dropPosition);
            return;
          }
          const skillDrop = shouldTrySkillDrop
            ? await collectCodexSkillImportFiles(event.dataTransfer)
            : { files: [] };
          if (skillDrop.error || skillDrop.archive || skillDrop.files.length) {
            dispatchCodexSkillDrop({ files: skillDrop.files, archive: skillDrop.archive, error: skillDrop.error, source: 'canvas' });
            return;
          }
          if (imageFiles.length) {
            await addImageFiles(imageFiles, dropPosition);
          }
        }}
      >
        <CanvasTopbar
          projectId={currentProjectId ?? 'default'}
          nodeCount={nodes.length}
          edgeCount={renderableCanvasEdges.length}
          showMinimap={canvasPrefs.showMinimap}
          knowledgePanelOpen={knowledgePanelOpen}
          hasUnreadAnnouncement={seenAnnouncementVersion !== systemAnnouncement.version}
          themeMode={themeMode}
          compactTopbar={canvasPrefs.compactTopbar}
          apiSettingsOpen={apiSettingsOpen}
          onToggleApiSettings={stableToggleApiSettings}
          onAddPrompt={stableAddPromptNode}
          onAddEcommercePoster={stableAddEcommercePosterNode}
          onRun={stableRunSelectedNode}
          onStop={stableStopRunningNodes}
          onImport={stableOpenCanvasImport}
          onCleanup={stableOpenCleanupDialog}
          onClear={stableClearCanvas}
          onToggleMinimap={stableToggleMinimap}
          onToggleKnowledge={stableToggleKnowledgePanel}
          onOpenAnnouncements={stableOpenSystemAnnouncement}
          onToggleTheme={stableToggleThemeMode}
          onToggleLogs={stableToggleLogs}
          onToggleTopbarCompact={stableToggleTopbarCompact}
        />

        {apiSettingsOpen ? (
          <div
            className="canvas-api-settings-popover-shell"
            ref={apiSettingsRef}
            onPointerDown={(event) => event.stopPropagation()}
            onWheel={(event) => event.stopPropagation()}
          >
            <GlassPanel className="canvas-api-settings-popover api-node">
              <ApiSettingsPanel onClose={stableCloseApiSettings} />
            </GlassPanel>
          </div>
        ) : null}

        <GeneratedHistoryPanel onCreateImageNode={stableCreateNodeFromGeneratedHistory} />

        {announcementOpen ? (
          <Suspense fallback={null}>
            <LazySystemAnnouncementModal announcement={systemAnnouncement} onDismiss={dismissSystemAnnouncement} />
          </Suspense>
        ) : null}

        {cleanupDialogOpen ? (
          <CanvasCleanupDialog
            running={cleanupRunning}
            onCancel={() => setCleanupDialogOpen(false)}
            onConfirm={() => void cleanupCanvas()}
          />
        ) : null}

        {codexAspectRatioDialog ? (
          <CodexAspectRatioDialog
            state={codexAspectRatioDialog}
            onCancel={() => resolveCodexAspectRatioChoice(undefined)}
            onSelect={resolveCodexAspectRatioChoice}
          />
        ) : null}

        <CanvasViewportLayer gridRef={canvasGridRef} worldRef={worldElementRef} viewport={liveViewport}>
          <EdgeLayer
            edgeIds={visibleEdgeIds}
            registerEdgeElement={registerEdgeElement}
            nodeHandlePoint={nodeHandlePointForEdge}
            edgePath={edgePath}
            onSelectEdge={selectCanvasEdge}
            onShowEdgeCutAction={stableShowEdgeCutAction}
            onScheduleHideEdgeCutAction={stableScheduleHideEdgeCutAction}
            onContextMenu={stableOpenContextMenu}
          />

          <InteractionLayer
            edgeCutAction={edgeCutAction}
            registerConnectionDraftElement={registerConnectionDraftElement}
            onClearEdgeCutHideTimer={stableClearEdgeCutHideTimer}
            onScheduleHideEdgeCutAction={stableScheduleHideEdgeCutAction}
            onCutEdge={stableCutCanvasEdge}
          />

          <NodeLayer
            nodeIds={visibleNodeIds}
            textProviders={textProviders}
            imageProviders={imageProviders}
            activeImageProviderId={activeImageProviderId}
            knowledgeRecordCount={knowledgeRecordCount}
            knowledgeVectorStatus={knowledgeVectorStatus}
            inputSummaryByNodeId={inputSummaryByNodeId}
            inputTextSourcesByNodeId={inputTextSourcesByNodeId}
            inputReferenceAssetIdsByNodeId={inputReferenceAssetIdsByNodeId}
            inputPreviewAssetIdsByNodeId={inputPreviewAssetIdsByNodeId}
            inputPreviewSourceStateByNodeId={inputPreviewSourceStateByNodeId}
            inputReferenceSlotsByNodeId={inputReferenceSlotsByNodeId}
            isModelCallNode={isModelCallNode}
            registerNodeElement={registerNodeElement}
            onPointerDown={stableStartNodeDrag}
            onSelect={stableHandleNodeSelect}
            onDelete={stableNodeDelete}
            onPatch={updateCanvasNode}
            onGenerate={stableNodeGenerate}
            onCreateCodexImageWorkflow={stableCreateCodexImageWorkflow}
            onRerunMetaInstructionBranches={stableRerunMetaInstructionBranches}
            onOpenImagePreview={stableOpenImagePreview}
            onDownloadImage={stableDownloadImage}
            onOpenImageEdit={stableOpenImageEdit}
            onConnectStart={stableStartConnect}
            onResizeStart={stableStartNodeResize}
            onClearReferenceInputs={stableClearReferenceInputs}
            onReorderReferenceInputSlots={stableReorderReferenceInputSlots}
          />

          <WorldSelectionLayer registerSnapGuideElement={registerSnapGuideElement} />
        </CanvasViewportLayer>

        {knowledgePanelOpen ? (
          <Suspense fallback={null}>
            <LazyKnowledgeBasePanel
              projectId={currentProjectId}
              nodes={knowledgeGraph.nodes}
              edges={knowledgeGraph.edges}
              selectedNode={deferredInspectorNode}
              initialPosition={knowledgePanelInitialPosition}              onClose={stableCloseKnowledgePanel}
            />
          </Suspense>
        ) : null}

        <AIAssistantSidebar
          projectId={currentProjectId ?? 'default'}
          selectedNodes={aiAssistantCollapsed ? EMPTY_CANVAS_NODES : deferredSelectedNodes}
          selectedCount={deferredSelectedNodeIds.length}
          activeTextProvider={activeTextProvider}
          imageProviders={imageProviders}
          selectedNodeContextText={assistantNodeContext.text}
          selectedNodeContextImages={assistantNodeContextImages}
          codexGeneratedImageAssetIds={codexGeneratedImageAssetIds}
          onCreateImageNodeFromAsset={stableCreateAssistantImageNode}
          onAppendPromptToSelectedNodes={stableAppendPromptToSelectedNodes}
          onCreateCodexImageWorkflow={stableCreateCodexImageWorkflow}
          onStitchCodexImageWorkflow={stableStitchCodexImageWorkflow}
          onWriteMetaInstructionNode={stableWriteMetaInstructionNode}
          onCollapsedChange={setAiAssistantCollapsed}
        />

        <SelectionLayer registerSelectionBoxElement={registerSelectionBoxElement} />

        <CanvasHud
          nodeCount={nodes.length}
          edgeCount={renderableCanvasEdges.length}
          zoom={liveViewport.zoom}
          canvasPrefs={canvasPrefs}
          canvasPanMode={canvasPanMode}
          spacePanActive={spacePanActive}
          selectedNodes={deferredSelectedNodeSummaries}
          selectedNodeIds={deferredSelectedNodeIds}
          selectedImageGeneratorCount={deferredSelectedImageGeneratorCount}
          selectedImageGeneratorRunningCount={deferredSelectedImageGeneratorRunningCount}
          selectedImagePreviewCount={selectedImagePreviewNodes.length}
          selectedHiddenImagePreviewCount={selectedHiddenImagePreviewCount}
          selectedCollapsedImagePreviewCount={selectedCollapsedImagePreviewCount}
          selectedEdgeId={selectedCanvasEdgeId}
          minimapNodes={minimapNodes}
          minimapViewportStyle={minimapViewportOverlayStyle}
          getNodeTypeLabel={getNodeTypeLabel}
          onZoomOut={stableZoomOut}
          onZoomIn={stableZoomIn}
          onResetViewport={stableFitCanvasContent}
          onFocusMinimapPoint={stableFocusMinimapPoint}
          onUpdateCanvasPrefs={updateCanvasPrefs}
          onCanvasPanModeChange={updateCanvasPanMode}
          onDeleteSelected={stableDeleteSelected}
          onRunSelectedGenerators={stableRunSelectedGenerators}
          onAlignSelectedNodes={stableAlignSelectedNodes}
          onHideSelectedImagePreviews={stableHideSelectedImagePreviews}
          onCollapseSelectedImagePreviews={stableCollapseSelectedImagePreviews}
          onRestoreSelectedImagePreviews={stableRestoreSelectedImagePreviews}
        />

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
            <MenuItem icon={<ShoppingBag size={16} />} onClick={() => addNode(ECOMMERCE_POSTER_NODE_TYPE)}>
              添加电商海报通用节点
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
            <MenuItem icon={<Maximize2 size={16} />} onClick={() => { stableFitCanvasContent(); setMenu(null); }}>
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
            onNavigate={stableNavigateImagePreview}
          />
        ) : null}

        {editingImageNode ? (
          <ImageEditWorkspace
            node={editingImageNode}
            imageProviders={imageProviders}
            activeImageProviderId={activeImageProviderId}
            onClose={() => setEditingImageNodeId(null)}
            onPatchNode={updateCanvasNode}
          />
        ) : null}

        {deferredInspectorNode ? (
          <CanvasInspector
            selectedNode={deferredInspectorNode}
            textProviders={textProviders}
            imageProviders={imageProviders}
            historyExpanded={expandedHistoryNodeIds.has(deferredInspectorNode.id)}
            getNodeTypeLabel={getNodeTypeLabel}
            getStatusClass={canvasStatusClass}
            getStatusLabel={canvasStatusLabel}
            onPatchNode={updateCanvasNode}
            onRunNode={stableRunNode}
            onDeleteNode={stableDeleteNode}
            onToggleHistory={stableToggleGenerationHistory}
            onSetHistoryOutput={stableSetHistoryOutput}
            onCreateNodeFromHistory={stableCreateNodeFromHistory}
            onDeleteHistoryItem={stableDeleteHistoryItem}
            onOpenImagePreview={stableOpenImagePreview}
          />
        ) : null}

        {logsOpen ? (
          <Suspense fallback={null}>
            <LazyCanvasLogDrawer
              open={logsOpen}
              hasMinimap={canvasPrefs.showMinimap}
              onClose={stableCloseLogs}
            />
          </Suspense>
        ) : null}
      </div>
    </section>
  );
}
