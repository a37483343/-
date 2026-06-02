import { create } from 'zustand';
import type {
  CanvasAgentConfig,
  CanvasGenerationConfig,
  CanvasImageEditLayerBlendMode,
  CanvasImageEditMaskSnapshot,
  CanvasImageEditState,
  CanvasNodeData,
  CanvasEdgeData,
  CanvasEdgeHandle,
  CanvasMetaInstructionState,
  CanvasPrefs,
  CanvasGenerationHistoryItem,
  CanvasNodeType,
  CanvasPoint,
  CanvasSize,
  CanvasViewport,
  DirectorConfig,
  ImageProviderConfig,
  ModelCallConfig,
  NodeRunStatus,
  RunLog,
  ShotRecord,
  WorkflowEdge,
  WorkflowNodeData,
  WorkflowNodeType,
} from '../types';
import {
  normalizeAgentKnowledgeLimit,
  normalizeAgentKnowledgeScope,
} from '../canvas/agent/agentKnowledgeConfig';
import { getPortDefinition, inferEdgePorts, PORTS } from '../canvas/nodeRegistry';
import { isReferenceInputHandle, normalizeReferenceInputHandles, referenceInputHandleForIndex } from '../canvas/referenceInputSlots';
import {
  OPENAI_IMAGE_DEFAULT_MODEL,
  OPENAI_IMAGE_MODEL_2K,
  OPENAI_IMAGE_MODEL_4K,
  OPENAI_IMAGE_MODEL_LEGACY,
  OPENAI_IMAGE_MODELS,
} from '../services/llm/openaiImageModels';
import {
  ECOMMERCE_POSTER_NODE_TYPE,
  ECOMMERCE_POSTER_PROMPT,
  isMetaInstructionNodeType,
} from '../canvas/metaInstructionKinds';
import { serializeImageLayerTransform } from '../canvas/imageEditing/layerTransform';
import { readStorage, writeStorage } from '../utils/storage';
import {
  applyProviderSecrets,
  migrateProviderSecrets,
  setProviderSecret,
  stripProviderSecrets,
} from '../utils/localProviderSecrets';
import {
  LEGACY_WORKFLOW_KEY,
  projectWorkflowStorageKey,
  readCurrentProjectId,
  touchProjectUpdatedAt,
} from '../utils/projectRepository';
import { timeCanvasPerf } from '../utils/canvasPerf';
const STORE_KEY = LEGACY_WORKFLOW_KEY;
const PERSIST_DEBOUNCE_MS = 420;
const MAX_PERSISTED_CANVAS_COORDINATE = 200_000;
const MIN_PERSISTED_CANVAS_ZOOM = 0.08;
const MAX_PERSISTED_CANVAS_ZOOM = 1.8;
const MAX_PERSISTED_NODE_SIZE: CanvasSize = { width: 1400, height: 1200 };
const COLLAPSED_IMAGE_PREVIEW_SIZE: CanvasSize = { width: 360, height: 96 };
const RECOVERY_VIEWPORT_SIZE: CanvasSize = { width: 1440, height: 900 };
const RECOVERY_VIEWPORT_PADDING = 180;

const defaultNodes: WorkflowNodeData[] = [
  {
    id: 'api',
    type: 'api',
    title: 'API 设置',
    description: '配置 Provider、Base URL、Model 和 API Key。',
    position: { x: 80, y: 160 },
    status: 'idle',
  },
  {
    id: 'script',
    type: 'script',
    title: '脚本输入',
    description: '输入项目说明、角色设定、风格和分镜目标。',
    position: { x: 395, y: 80 },
    status: 'idle',
  },
  {
    id: 'split',
    type: 'split',
    title: '镜头拆分',
    description: '调用 LLM 将脚本拆成可执行镜头列表。',
    position: { x: 730, y: 80 },
    status: 'idle',
  },
  {
    id: 'polish',
    type: 'polish',
    title: '提示词润色',
    description: '把每个镜头改写为视频生成提示词。',
    position: { x: 730, y: 355 },
    status: 'idle',
  },
  {
    id: 'output',
    type: 'output',
    title: '结果输出',
    description: '展示、复制和导出镜头提示词结果。',
    position: { x: 1080, y: 220 },
    status: 'idle',
  },
];

const defaultEdges: WorkflowEdge[] = [
  { id: 'api-script', from: 'api', to: 'script' },
  { id: 'script-split', from: 'script', to: 'split' },
  { id: 'split-polish', from: 'split', to: 'polish' },
  { id: 'polish-output', from: 'polish', to: 'output' },
];

const openAIImageModels = [...OPENAI_IMAGE_MODELS];
const geminiImageModels = ['nanobanana2', 'nano-banana-pro'];
function normalizeImageModel(model?: string, imageSize?: string) {
  const cleanModel = (model ?? '').trim();
  if (cleanModel === OPENAI_IMAGE_MODEL_LEGACY) {
    return imageSize === '4K' ? OPENAI_IMAGE_MODEL_4K : OPENAI_IMAGE_MODEL_2K;
  }
  return cleanModel;
}

function normalizeGeminiImageModel(model?: string) {
  const cleanModel = (model ?? '').trim();
  const compactModel = cleanModel.toLowerCase().replace(/[\s_-]+/g, '');
  if (
    compactModel === 'nanobanana2' ||
    compactModel === 'gemini3.1flashimagepreview' ||
    compactModel === 'gemini31flashimagepreview' ||
    compactModel === 'gemini2.5flashimage' ||
    compactModel === 'gemini25flashimage'
  ) {
    return 'nanobanana2';
  }
  if (compactModel === 'nanobananapro' || compactModel === 'gemini3proimagepreview') {
    return 'nano-banana-pro';
  }
  return '';
}

function normalizeProviderImageModel(
  provider: Pick<ImageProviderConfig, 'type'>,
  model?: string,
  fallbackModel?: string,
) {
  if (provider.type === 'gemini') {
    return normalizeGeminiImageModel(model) || normalizeGeminiImageModel(fallbackModel) || geminiImageModels[0];
  }
  if (provider.type === 'openai') {
    const normalized = normalizeImageModel(model);
    if (openAIImageModels.includes(normalized as (typeof openAIImageModels)[number])) {
      return normalized;
    }
    const fallback = normalizeImageModel(fallbackModel);
    if (openAIImageModels.includes(fallback as (typeof openAIImageModels)[number])) {
      return fallback;
    }
    return openAIImageModels[0];
  }
  return normalizeImageModel(model) || normalizeImageModel(fallbackModel);
}

function isTransientImageGenerationError(error?: string) {
  return Boolean(error && /(cpu.+overload|overload|server.+busy|temporarily unavailable|try again|too many requests|rate limit|request timed out|timed out|timeout|request failed with (429|500|502|503|504)|gpt-image-2 base model is disabled|please use gpt-image-2-(2k|4k)|auth_unavailable.+providers=codex|size 4096x4096 is not allowed for gpt-image-2-4k)/i.test(error));
}

function isStaleOpenAIImageRoutingLog(log: RunLog) {
  const error = log.error ?? '';
  return log.nodeId === 'api' &&
    /(?:gpt-image-2 base model is disabled|auth_unavailable.+providers=codex.+model=gpt-image-2\b)/i.test(error) &&
    !/model=gpt-image-2-(?:2k|4k)\b/i.test(error);
}

function normalizeRunLogs(logs?: RunLog[]) {
  return (Array.isArray(logs) ? logs : []).filter((log) => !isStaleOpenAIImageRoutingLog(log));
}

const defaultImageProviders: ImageProviderConfig[] = [
  {
    id: 'openai-image',
    label: 'OpenAI Image',
    type: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    apiKey: '',
    model: OPENAI_IMAGE_DEFAULT_MODEL,
    modelList: openAIImageModels,
    status: 'idle',
  },
  {
    id: 'gemini-image',
    label: 'Gemini Image',
    type: 'gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    apiKey: '',
    model: 'nanobanana2',
    modelList: geminiImageModels,
    status: 'idle',
  },
];

const defaultImageProvider = defaultImageProviders[0];
const defaultImageProviderIds = new Set(defaultImageProviders.map((provider) => provider.id));
const supportedImageProviderTypes = new Set<ImageProviderConfig['type']>(['openai', 'gemini']);

function defaultImageModelList(providerId: string) {
  if (providerId === 'openai-image') {
    return openAIImageModels;
  }
  if (providerId === 'gemini-image') {
    return geminiImageModels;
  }
  return undefined;
}

function recommendedImageModelList(provider: Pick<ImageProviderConfig, 'id' | 'type'>) {
  return defaultImageModelList(provider.id) ??
    (provider.type === 'gemini'
      ? geminiImageModels
      : provider.type === 'openai'
        ? openAIImageModels
        : []);
}

const defaultCanvasPrefs: CanvasPrefs = {
  compactTopbar: false,
  reduceTransparency: false,
  showMinimap: true,
};

const canvasNodeTypes = new Set<string>([
  'prompt',
  ECOMMERCE_POSTER_NODE_TYPE,
  'model-call',
  'result',
  'text-organize',
  'media-prompt',
  'api',
  'text',
  'image',
  'video',
  'audio',
  'agent',
  'generator',
]);

const MAX_CANVAS_UNDO_HISTORY = 80;

interface CanvasUndoSnapshot {
  canvasNodes: CanvasNodeData[];
  canvasEdges: CanvasEdgeData[];
  selectedCanvasNodeId?: string;
  selectedCanvasNodeIds: string[];
  selectedCanvasEdgeId?: string;
}

interface CanvasMutationOptions {
  persist?: boolean;
  undo?: boolean;
}

interface CanvasLogMutationOptions {
  persist?: boolean;
}

interface CanvasNodeCreateInput {
  type: CanvasNodeType;
  position: CanvasPoint;
  patch?: Partial<CanvasNodeData>;
}

type CanvasEdgeInput =
  Omit<CanvasEdgeData, 'id' | 'fromPortId' | 'toPortId'> &
  Partial<Pick<CanvasEdgeData, 'fromPortId' | 'toPortId'>>;

function normalizeCanvasEdgeHandle(handle: unknown, fallback: CanvasEdgeHandle): CanvasEdgeHandle {
  return handle === 'left' ||
    handle === 'right' ||
    handle === 'input' ||
    handle === 'output' ||
    isReferenceInputHandle(typeof handle === 'string' ? handle : undefined)
    ? handle as CanvasEdgeHandle
    : fallback;
}

function normalizeCanvasEdgeType(type: unknown, toPortId: string): CanvasEdgeData['type'] {
  if (type === 'reference' || type === 'prompt' || type === 'result' || type === 'text-result') {
    return type;
  }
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

function buildCanvasEdge(
  edge: Partial<CanvasEdgeData>,
  fromNode: CanvasNodeData,
  toNode: CanvasNodeData,
  id = typeof edge.id === 'string' && edge.id.trim() ? edge.id : createWorkflowId('edge'),
) {
  const inferenceType = normalizeCanvasEdgeType(edge.type, '');
  const inferred = inferEdgePorts({ type: inferenceType }, fromNode, toNode);
  const fromPortId = typeof edge.fromPortId === 'string' && edge.fromPortId.trim()
    ? edge.fromPortId
    : inferred.fromPortId;
  const toPortId = typeof edge.toPortId === 'string' && edge.toPortId.trim()
    ? edge.toPortId
    : inferred.toPortId;
  const fromPort = getPortDefinition(fromNode, fromPortId, 'output');
  const toPort = getPortDefinition(toNode, toPortId, 'input');
  if (!fromPort || !toPort || fromPort.type !== toPort.type) {
    return undefined;
  }

  return {
    id,
    fromNodeId: fromNode.id,
    fromHandle: normalizeCanvasEdgeHandle(edge.fromHandle, 'right'),
    fromPortId,
    toNodeId: toNode.id,
    toHandle: normalizeCanvasEdgeHandle(
      edge.toHandle,
      toPortId === PORTS.generatorReferencesIn ? referenceInputHandleForIndex(1) : 'input',
    ),
    toPortId,
    type: normalizeCanvasEdgeType(edge.type, toPortId),
  } satisfies CanvasEdgeData;
}

interface PersistedWorkflowState {
  nodes: WorkflowNodeData[];
  edges: WorkflowEdge[];
  selectedNodeId: WorkflowNodeType;
  viewport: CanvasViewport;
  director: DirectorConfig;
  modelCall: ModelCallConfig;
  shots: ShotRecord[];
  selectedShotIds: string[];
  logs: RunLog[];
  canvasNodes: CanvasNodeData[];
  selectedCanvasNodeId?: string;
  selectedCanvasNodeIds: string[];
  canvasEdges: CanvasEdgeData[];
  selectedCanvasEdgeId?: string;
  canvasPrefs: CanvasPrefs;
  imageProviders: ImageProviderConfig[];
  activeImageProviderId: string;
}

interface WorkflowStore extends PersistedWorkflowState {
  currentProjectId?: string;
  canvasUndoStack: CanvasUndoSnapshot[];
  loadProject: (projectId: string) => void;
  resetForProject: (projectId: string) => void;
  clearProject: () => void;
  selectNode: (id: WorkflowNodeType) => void;
  moveNode: (id: WorkflowNodeType, position: CanvasPoint) => void;
  setViewport: (viewport: CanvasViewport, options?: { persist?: boolean }) => void;
  commitViewport: (viewport: CanvasViewport) => void;
  updateDirector: (patch: Partial<DirectorConfig>) => void;
  updateModelCall: (patch: Partial<ModelCallConfig>) => void;
  setNodeStatus: (id: WorkflowNodeType, status: NodeRunStatus) => void;
  setShots: (shots: ShotRecord[]) => void;
  updateShot: (id: string, patch: Partial<ShotRecord>) => void;
  toggleShotSelection: (id: string) => void;
  selectAllShots: () => void;
  clearShotSelection: () => void;
  clearResults: () => void;
  addLog: (log: RunLog, options?: CanvasLogMutationOptions) => void;
  clearLogs: () => void;
  resetViewport: () => void;
  resetNodeLayout: () => void;
  addCanvasNode: (type: CanvasNodeType, position: CanvasPoint, patch?: Partial<CanvasNodeData>, options?: CanvasMutationOptions) => CanvasNodeData;
  addCanvasNodesBatch: (nodes: CanvasNodeCreateInput[], options?: CanvasMutationOptions) => CanvasNodeData[];
  updateCanvasNode: (id: string, patch: Partial<CanvasNodeData>, options?: CanvasMutationOptions) => void;
  moveCanvasNodes: (positions: Array<{ id: string; position: CanvasPoint }>, options?: CanvasMutationOptions) => void;
  moveCanvasNodesBatch: (positions: Array<{ id: string; position: CanvasPoint }>, options?: CanvasMutationOptions) => void;
  updateCanvasNodesBatch: (patches: Array<{ id: string; patch: Partial<CanvasNodeData> }>, options?: CanvasMutationOptions) => void;
  persistCanvasState: () => void;
  deleteCanvasNode: (id: string, options?: CanvasMutationOptions) => void;
  deleteCanvasNodes: (ids: string[], options?: CanvasMutationOptions) => void;
  selectCanvasNode: (id?: string, mode?: 'replace' | 'toggle' | 'add') => void;
  selectCanvasNodes: (ids: string[]) => void;
  addCanvasEdge: (edge: CanvasEdgeInput, options?: CanvasMutationOptions) => CanvasEdgeData | undefined;
  addCanvasEdgesBatch: (edges: CanvasEdgeInput[], options?: CanvasMutationOptions) => CanvasEdgeData[];
  deleteCanvasEdge: (id: string, options?: CanvasMutationOptions) => void;
  selectCanvasEdge: (id?: string) => void;
  setCanvasGraph: (nodes: CanvasNodeData[], edges: CanvasEdgeData[], options?: CanvasMutationOptions) => void;
  clearCanvasGraph: (options?: CanvasMutationOptions) => void;
  undoCanvas: () => boolean;
  updateCanvasPrefs: (patch: Partial<CanvasPrefs>) => void;
  updateImageProvider: (id: string, patch: Partial<ImageProviderConfig>) => void;
  setActiveImageProvider: (id: string) => void;
}

function createProjectId() {
  const now = new Date();
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
    '-',
    String(now.getHours()).padStart(2, '0'),
    String(now.getMinutes()).padStart(2, '0'),
    String(now.getSeconds()).padStart(2, '0'),
  ].join('');
}

function createDefaultDirector(projectId = createProjectId()): DirectorConfig {
  return {
    projectId,
    taskId: `${projectId}-director`,
    projectBrief: '一个暗色科技风的 AI 工作流项目，展示从脚本到画面生成的节点式流程。',
    characterProfile: '主角是一名冷静专业的 AI 产品导演，使用节点画布规划视觉内容。',
    visualGoal: '生成连贯镜头，强调暗色界面、节点连接、数据流和产品级工作台质感。',
    styleGuide: '暗色、真实 UI、绿色微光、紧凑专业、节点化操作。',
    shotCount: 6,
    language: '中文',
  };
}

function createDefaultGenerationConfig(providerId = defaultImageProviders[0].id): CanvasGenerationConfig {
  const provider = defaultImageProviders.find((item) => item.id === providerId) ?? defaultImageProvider;
  return {
    mode: 'image',
    providerId,
    model: provider.model,
    aspectRatio: '16:9',
    imageSize: '2K',
    count: 1,
    strength: 85,
  };
}

function createDefaultTextGenerationConfig(providerId = 'openai-main'): CanvasGenerationConfig {
  return {
    mode: 'text',
    providerId,
    model: 'gpt-5.5',
    aspectRatio: '16:9',
    imageSize: '2K',
    count: 1,
    strength: 85,
  };
}

function finiteNumber(value: unknown, fallback: number) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function clampNumber(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function finiteClampedNumber(value: unknown, fallback: number, min: number, max: number) {
  return clampNumber(finiteNumber(value, fallback), min, max);
}

function isCanvasNodeType(type: unknown): type is CanvasNodeType {
  return typeof type === 'string' && canvasNodeTypes.has(type);
}

function fallbackCanvasNodeType(node: Partial<CanvasNodeData>): CanvasNodeType {
  if (node.assetId || node.outputAssetIds?.length) {
    return 'image';
  }
  if (node.textOutput || node.prompt) {
    return 'text';
  }
  return 'model-call';
}

function normalizeCanvasNodeType(type: unknown, node?: Partial<CanvasNodeData>): CanvasNodeType {
  if (type === 'generator' || type === 'codex-image') {
    return 'model-call';
  }
  if (!isCanvasNodeType(type)) {
    return node ? fallbackCanvasNodeType(node) : 'model-call';
  }
  return type;
}

function normalizeCanvasPoint(point: Partial<CanvasPoint> | undefined, fallback: CanvasPoint): CanvasPoint {
  const source = isRecord(point) ? point : {};
  return {
    x: finiteClampedNumber(source.x, fallback.x, -MAX_PERSISTED_CANVAS_COORDINATE, MAX_PERSISTED_CANVAS_COORDINATE),
    y: finiteClampedNumber(source.y, fallback.y, -MAX_PERSISTED_CANVAS_COORDINATE, MAX_PERSISTED_CANVAS_COORDINATE),
  };
}

function normalizeCanvasSize(size: Partial<CanvasSize> | undefined, fallback: CanvasSize): CanvasSize {
  const source = isRecord(size) ? size : {};
  return {
    width: finiteClampedNumber(source.width, fallback.width, 120, MAX_PERSISTED_NODE_SIZE.width),
    height: finiteClampedNumber(source.height, fallback.height, 80, MAX_PERSISTED_NODE_SIZE.height),
  };
}

function normalizeViewportState(viewport: Partial<CanvasViewport> | undefined, fallback: CanvasViewport): CanvasViewport {
  const source = isRecord(viewport) ? viewport : {};
  const zoom = finiteNumber(source.zoom, fallback.zoom);
  return {
    x: finiteClampedNumber(source.x, fallback.x, -MAX_PERSISTED_CANVAS_COORDINATE, MAX_PERSISTED_CANVAS_COORDINATE),
    y: finiteClampedNumber(source.y, fallback.y, -MAX_PERSISTED_CANVAS_COORDINATE, MAX_PERSISTED_CANVAS_COORDINATE),
    zoom: Math.min(MAX_PERSISTED_CANVAS_ZOOM, Math.max(MIN_PERSISTED_CANVAS_ZOOM, zoom)),
  };
}

function nodeRect(node: CanvasNodeData) {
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
    width,
    height,
    centerX: left + width / 2,
    centerY: top + height / 2,
  };
}

function boundsForCanvasNodes(nodes: CanvasNodeData[]) {
  if (!nodes.length) {
    return undefined;
  }

  const rects = nodes.map(nodeRect);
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
    width,
    height,
    centerX: left + width / 2,
    centerY: top + height / 2,
  };
}

function rectsIntersect(
  left: { left: number; right: number; top: number; bottom: number },
  right: { left: number; right: number; top: number; bottom: number },
) {
  return left.left <= right.right &&
    left.right >= right.left &&
    left.top <= right.bottom &&
    left.bottom >= right.top;
}

function viewportRect(viewport: CanvasViewport, padding = 0) {
  const zoom = Math.max(viewport.zoom, MIN_PERSISTED_CANVAS_ZOOM);
  const width = RECOVERY_VIEWPORT_SIZE.width / zoom;
  const height = RECOVERY_VIEWPORT_SIZE.height / zoom;
  const left = -viewport.x / zoom - padding;
  const top = -viewport.y / zoom - padding;

  return {
    left,
    top,
    right: left + width + padding * 2,
    bottom: top + height + padding * 2,
  };
}

function viewportForCanvasNodes(nodes: CanvasNodeData[], fallback: CanvasViewport): CanvasViewport {
  const bounds = boundsForCanvasNodes(nodes);
  if (!bounds) {
    return fallback;
  }

  const availableWidth = Math.max(320, RECOVERY_VIEWPORT_SIZE.width - RECOVERY_VIEWPORT_PADDING * 2);
  const availableHeight = Math.max(240, RECOVERY_VIEWPORT_SIZE.height - RECOVERY_VIEWPORT_PADDING * 2);
  const zoom = clampNumber(
    Math.min(1, availableWidth / Math.max(bounds.width, 1), availableHeight / Math.max(bounds.height, 1)),
    MIN_PERSISTED_CANVAS_ZOOM,
    1,
  );

  return normalizeViewportState({
    x: Math.round(RECOVERY_VIEWPORT_SIZE.width / 2 - bounds.centerX * zoom),
    y: Math.round(RECOVERY_VIEWPORT_SIZE.height / 2 - bounds.centerY * zoom),
    zoom,
  }, fallback);
}

function normalizeViewportForCanvas(
  viewport: Partial<CanvasViewport> | undefined,
  fallback: CanvasViewport,
  nodes: CanvasNodeData[],
) {
  const normalized = normalizeViewportState(viewport, fallback);
  const bounds = boundsForCanvasNodes(nodes);
  if (!bounds) {
    return normalized;
  }

  if (rectsIntersect(viewportRect(normalized, RECOVERY_VIEWPORT_PADDING * 2), bounds)) {
    return normalized;
  }

  return viewportForCanvasNodes(nodes, fallback);
}

function normalizeCanvasNodeStatus(status?: CanvasNodeData['status']): CanvasNodeData['status'] {
  if (status === 'generating') {
    return 'running';
  }
  if (status === 'failed') {
    return 'error';
  }
  return status ?? 'idle';
}

function normalizeCanvasImagePreviewMode(mode?: CanvasNodeData['imagePreviewMode']) {
  return mode === 'thumbnail' || mode === 'hidden' || mode === 'collapsed' ? mode : undefined;
}

function normalizeExpandedImagePreviewMode(
  mode?: CanvasNodeData['expandedImagePreviewMode'],
): CanvasNodeData['expandedImagePreviewMode'] {
  return mode === 'hidden' ? 'hidden' : 'thumbnail';
}

function normalizeGenerationHistory(history?: CanvasGenerationHistoryItem[]) {
  if (!Array.isArray(history)) {
    return undefined;
  }

  return history
    .filter((item) => item && item.id && item.assetId)
    .map((item) => ({
      ...item,
      status: item.status === 'error' ? 'error' as const : 'success' as const,
    }))
    .slice(0, 30);
}

const IMAGE_EDIT_BLEND_MODES = new Set<CanvasImageEditLayerBlendMode>([
  'normal',
  'multiply',
  'screen',
  'overlay',
  'soft-light',
  'darken',
  'lighten',
]);

function normalizeImageEditBlendMode(value: unknown) {
  return typeof value === 'string' && IMAGE_EDIT_BLEND_MODES.has(value as CanvasImageEditLayerBlendMode)
    ? value as CanvasImageEditLayerBlendMode
    : undefined;
}

function normalizeImageEditMaskSnapshot(
  snapshot: unknown,
  fallbackName: string,
): CanvasImageEditMaskSnapshot | undefined {
  if (!isRecord(snapshot) || typeof snapshot.id !== 'string' || typeof snapshot.dataUrl !== 'string') {
    return undefined;
  }

  return {
    id: snapshot.id.trim() || createWorkflowId('image-edit-mask'),
    name: typeof snapshot.name === 'string' && snapshot.name.trim()
      ? snapshot.name.trim()
      : fallbackName,
    dataUrl: snapshot.dataUrl,
    width: finiteClampedNumber(snapshot.width, 1024, 1, 20000),
    height: finiteClampedNumber(snapshot.height, 1024, 1, 20000),
    createdAt: typeof snapshot.createdAt === 'string' ? snapshot.createdAt : new Date().toISOString(),
  };
}

function isImageEditMaskSnapshot(
  snapshot: CanvasImageEditMaskSnapshot | undefined,
): snapshot is CanvasImageEditMaskSnapshot {
  return Boolean(snapshot);
}

function normalizeCanvasImageEditState(state?: CanvasImageEditState) {
  if (!state || typeof state !== 'object') {
    return undefined;
  }

  const layers = Array.isArray(state.layers)
    ? state.layers
        .filter((layer) => layer && typeof layer.id === 'string' && typeof layer.assetId === 'string')
        .map((layer, index) => ({
          id: layer.id.trim() || createWorkflowId('image-edit-layer'),
          assetId: layer.assetId.trim(),
          name: typeof layer.name === 'string' && layer.name.trim()
            ? layer.name.trim()
            : `Layer ${index + 1}`,
          visible: typeof layer.visible === 'boolean' ? layer.visible : true,
          opacity: finiteClampedNumber(layer.opacity, 1, 0, 1),
          blendMode: normalizeImageEditBlendMode(layer.blendMode),
          transform: serializeImageLayerTransform(layer.transform),
          locked: layer.locked === true ? true : undefined,
          createdAt: typeof layer.createdAt === 'string' ? layer.createdAt : new Date().toISOString(),
        }))
        .filter((layer) => layer.assetId)
    : [];

  const activeLayerId = typeof state.activeLayerId === 'string' &&
    layers.some((layer) => layer.id === state.activeLayerId)
    ? state.activeLayerId
    : layers.at(-1)?.id;
  const resultAssetIds = normalizeNodeReferenceAssetIds(state.resultAssetIds);
  const draftMask = normalizeImageEditMaskSnapshot(state.draftMask, '蒙版草稿');
  const maskSnapshots = Array.isArray(state.maskSnapshots)
    ? state.maskSnapshots
        .map((snapshot, index) => normalizeImageEditMaskSnapshot(snapshot, `Mask ${index + 1}`))
        .filter(isImageEditMaskSnapshot)
    : undefined;
  const activeMaskSnapshotId = typeof state.activeMaskSnapshotId === 'string' &&
    maskSnapshots?.some((snapshot) => snapshot.id === state.activeMaskSnapshotId)
    ? state.activeMaskSnapshotId
    : undefined;
  const revisions = Array.isArray(state.revisions)
    ? state.revisions
        .filter((revision) => revision &&
          typeof revision.id === 'string' &&
          typeof revision.beforeAssetId === 'string' &&
          typeof revision.afterAssetId === 'string')
        .map((revision) => ({
          id: revision.id.trim() || createWorkflowId('image-edit-revision'),
          beforeAssetId: revision.beforeAssetId.trim(),
          afterAssetId: revision.afterAssetId.trim(),
          prompt: typeof revision.prompt === 'string' ? revision.prompt : '',
          editMode: revision.editMode === 'region' || revision.editMode === 'brush' ? revision.editMode : 'whole' as const,
          providerLabel: typeof revision.providerLabel === 'string' ? revision.providerLabel : undefined,
          model: typeof revision.model === 'string' ? revision.model : undefined,
          maskSnapshotId: typeof revision.maskSnapshotId === 'string' ? revision.maskSnapshotId : undefined,
          createdAt: typeof revision.createdAt === 'string' ? revision.createdAt : new Date().toISOString(),
        }))
    : undefined;
  const activeRevisionId = typeof state.activeRevisionId === 'string' &&
    revisions?.some((revision) => revision.id === state.activeRevisionId)
    ? state.activeRevisionId
    : undefined;

  if (!layers.length && !resultAssetIds?.length && !draftMask && !maskSnapshots?.length && !revisions?.length) {
    return undefined;
  }

  return {
    layers,
    activeLayerId,
    resultAssetIds,
    draftMask,
    maskSnapshots,
    activeMaskSnapshotId,
    revisions,
    activeRevisionId,
  } satisfies CanvasImageEditState;
}

function normalizeMetaInstructionState(state?: CanvasMetaInstructionState) {
  if (!state || typeof state !== 'object') {
    return undefined;
  }

  const branches = Array.isArray(state.branches)
    ? state.branches
        .filter((branch) => branch && branch.id && branch.prompt)
        .map((branch) => ({
          ...branch,
          title: branch.title || 'Prompt branch',
          status: branch.status ?? 'idle',
          assetIds: Array.isArray(branch.assetIds) ? branch.assetIds.filter(Boolean) : [],
        }))
    : [];

  return {
    ...state,
    status: state.status ?? 'idle',
    branchCount: Math.max(1, Math.round(state.branchCount || branches.length || 5)),
    concurrency: Math.max(1, Math.round(state.concurrency || 1)),
    branches,
  } satisfies CanvasMetaInstructionState;
}

function nodeDefaults(type: CanvasNodeType) {
  const defaults: Record<CanvasNodeType, Pick<CanvasNodeData, 'title' | 'size' | 'prompt' | 'generationConfig'>> = {
    prompt: {
      title: 'Prompt \u8282\u70b9',
      size: { width: 560, height: 315 },
      prompt: '\u5728\u8fd9\u91cc\u8f93\u5165 Prompt...',
      generationConfig: createDefaultTextGenerationConfig(),
    },
    [ECOMMERCE_POSTER_NODE_TYPE]: {
      title: '电商海报通用节点',
      size: { width: 600, height: 420 },
      prompt: ECOMMERCE_POSTER_PROMPT,
      generationConfig: {
        ...createDefaultTextGenerationConfig(),
        aspectRatio: '9:16',
        count: 5,
      },
    },
    'model-call': {
      title: '\u6a21\u578b\u8c03\u7528\u8282\u70b9',
      size: { width: 560, height: 315 },
      prompt: '',
      generationConfig: createDefaultGenerationConfig(),
    },
    result: {
      title: '\u7ed3\u679c\u8282\u70b9',
      size: { width: 560, height: 315 },
      prompt: '',
    },
    'text-organize': {
      title: '\u6587\u672c\u6574\u7406\u8282\u70b9',
      size: { width: 520, height: 292 },
      prompt: '\u6574\u7406\u3001\u6539\u5199\u6216\u7ed3\u6784\u5316\u4e0a\u6e38\u6587\u672c...',
    },
    'media-prompt': {
      title: '\u56fe\u7247/\u89c6\u9891\u63d0\u793a\u8bcd\u8282\u70b9',
      size: { width: 520, height: 292 },
      prompt: '\u5360\u4f4d\u8282\u70b9\uff1a\u7528\u4e8e\u6c89\u6dc0\u56fe\u7247\u6216\u89c6\u9891\u751f\u6210\u63d0\u793a\u8bcd...',
    },
    api: {
      title: 'API \u8bbe\u7f6e',
      size: { width: 580, height: 660 },
      prompt: '',
    },
    text: {
      generationConfig: createDefaultTextGenerationConfig(),
      title: '\u6587\u672c',
      size: { width: 560, height: 315 },
      prompt: '\u5728\u8fd9\u91cc\u8f93\u5165\u6587\u672c\u5185\u5bb9...',
    },
    image: {
      title: '\u56fe\u7247\u9884\u89c8\u8282\u70b9',
      size: { width: 640, height: 420 },
    },
    video: {
      title: '\u89c6\u9891',
      size: { width: 520, height: 292 },
      prompt: '\u89c6\u9891\u751f\u6210\u80fd\u529b\u5c06\u5728\u4e0b\u4e00\u9636\u6bb5\u63a5\u5165\u3002',
    },
    audio: {
      title: '\u97f3\u9891',
      size: { width: 460, height: 260 },
      prompt: '\u97f3\u9891\u751f\u6210\u80fd\u529b\u5c06\u5728\u4e0b\u4e00\u9636\u6bb5\u63a5\u5165\u3002',
    },
    agent: {
      title: 'Agent',
      size: { width: 430, height: 236 },
      generationConfig: {
        ...createDefaultTextGenerationConfig(),
        mode: 'agent',
      },
      prompt: 'Agent \u8282\u70b9\u7528\u4e8e\u540e\u7eed\u81ea\u52a8\u5316\u7f16\u6392\u3002',
    },
    generator: {
      title: '\u56fe\u7247\u751f\u6210',
      size: { width: 560, height: 315 },
      prompt: '',
      generationConfig: createDefaultGenerationConfig(),
    },
  };

  return defaults[type];
}
export function createCanvasNode(type: CanvasNodeType, position: CanvasPoint, patch: Partial<CanvasNodeData> = {}) {
  const now = new Date().toISOString();
  const normalizedType = normalizeCanvasNodeType(type);
  const defaults = nodeDefaults(normalizedType);
  return {
    id: createWorkflowId(normalizedType),
    type: normalizedType,
    title: defaults.title,
    position,
    size: defaults.size,
    prompt: defaults.prompt,
    generationConfig: defaults.generationConfig,
    outputAssetIds: [],
    status: 'idle',
    createdAt: now,
    updatedAt: now,
    ...patch,
  } satisfies CanvasNodeData;
}

function defaultState(projectId?: string): PersistedWorkflowState {
  return {
    nodes: defaultNodes,
    edges: defaultEdges,
    selectedNodeId: 'api',
    viewport: { x: 0, y: 0, zoom: 1 },
    director: createDefaultDirector(projectId),
    modelCall: {
      concurrency: 1,
      retries: 1,
    },
    shots: [],
    selectedShotIds: [],
    logs: [],
    canvasNodes: [
      createCanvasNode('api', { x: -620, y: 220 }),
      createCanvasNode('prompt', { x: 120, y: 220 }),
      createCanvasNode('model-call', { x: 760, y: 210 }, {
        prompt: '\u63cf\u8ff0\u4f60\u60f3\u751f\u6210\u7684\u753b\u9762...',
      }),
      createCanvasNode('result', { x: 1400, y: 220 }),
    ],
    selectedCanvasNodeId: undefined,
    selectedCanvasNodeIds: [],
    canvasEdges: [],
    selectedCanvasEdgeId: undefined,
    canvasPrefs: defaultCanvasPrefs,
    imageProviders: defaultImageProviders,
    activeImageProviderId: defaultImageProviders[0].id,
  };
}

function mergeNodes(nodes?: WorkflowNodeData[]) {
  const persisted = new Map(
    (Array.isArray(nodes) ? nodes : [])
      .filter((node): node is WorkflowNodeData => isRecord(node) && typeof node.id === 'string')
      .map((node) => [node.id, node]),
  );
  return defaultNodes.map((node) => {
    const existing = persisted.get(node.id);
    return {
      ...node,
      position: normalizeCanvasPoint(existing?.position, node.position),
      status: existing?.status ?? node.status,
    };
  });
}

function normalizeDirector(director?: Partial<DirectorConfig>, projectId?: string): DirectorConfig {
  const fallback = createDefaultDirector(projectId);
  return {
    ...fallback,
    ...director,
    projectId: projectId ?? director?.projectId ?? fallback.projectId,
    shotCount: Math.min(Math.max(Number(director?.shotCount ?? 6), 1), 12),
  };
}

function normalizeNodeReferenceAssetIds(assetIds?: string[]) {
  const normalized = Array.from(new Set((Array.isArray(assetIds) ? assetIds : [])
    .map((assetId) => typeof assetId === 'string' ? assetId.trim() : '')
    .filter(Boolean)));
  return normalized.length ? normalized : undefined;
}

function normalizeGenerationConfig(
  config: Partial<CanvasGenerationConfig> | undefined,
  nodeType: CanvasNodeType,
  defaultConfig?: CanvasGenerationConfig,
) {
  const nodeFallback = nodeType === 'agent'
    ? { ...createDefaultTextGenerationConfig(), mode: 'agent' as const }
    : config?.mode === 'text' || config?.mode === 'agent'
      ? createDefaultTextGenerationConfig()
      : createDefaultGenerationConfig();
  const fallback = defaultConfig ?? nodeFallback;

  if (!config || typeof config !== 'object') {
    return defaultConfig ? { ...defaultConfig } : undefined;
  }

  const mode = ['image', 'video', 'audio', 'text', 'agent'].includes(config.mode ?? '')
    ? config.mode as CanvasGenerationConfig['mode']
    : fallback.mode;
  const providerId = typeof config.providerId === 'string' && config.providerId.trim()
    ? config.providerId
    : fallback.providerId;
  const rawModel = typeof config.model === 'string' ? config.model : fallback.model;
  const aspectRatio = ['1:1', '2:3', '3:2', '3:4', '4:3', '4:5', '5:4', '9:16', '16:9', '21:9', '2:1', '1:2', '3:1', '1:3'].includes(config.aspectRatio ?? '')
    ? config.aspectRatio as CanvasGenerationConfig['aspectRatio']
    : fallback.aspectRatio;
  const imageSize = config.imageSize === '1K' || config.imageSize === '2K' || config.imageSize === '4K'
    ? config.imageSize
    : fallback.imageSize;
  const codexImageBackend = config.codexImageBackend === 'codex-native' || config.codexImageBackend === 'openai-image-api'
    ? config.codexImageBackend
    : undefined;
  const openAIImageProviderId = typeof config.openAIImageProviderId === 'string' && config.openAIImageProviderId.trim()
    ? config.openAIImageProviderId.trim()
    : undefined;
  const rawTargetDimensions = isRecord(config.targetDimensions) ? config.targetDimensions : undefined;
  const targetWidth = rawTargetDimensions ? finiteNumber(rawTargetDimensions.width, 0) : 0;
  const targetHeight = rawTargetDimensions ? finiteNumber(rawTargetDimensions.height, 0) : 0;

  const normalized: CanvasGenerationConfig = {
    mode,
    providerId,
    model: mode === 'image'
      ? normalizeGeminiImageModel(rawModel) || normalizeImageModel(rawModel, imageSize)
      : rawModel,
    aspectRatio,
    imageSize,
    count: Math.max(1, Math.min(16, Math.round(finiteNumber(config.count, fallback.count)))),
    strength: Math.max(0, Math.min(100, Math.round(finiteNumber(config.strength, fallback.strength)))),
  };

  if (codexImageBackend) {
    normalized.codexImageBackend = codexImageBackend;
  }

  if (openAIImageProviderId) {
    normalized.openAIImageProviderId = openAIImageProviderId;
  }

  if (targetWidth > 0 && targetHeight > 0) {
    normalized.targetDimensions = {
      width: Math.round(targetWidth),
      height: Math.round(targetHeight),
    };
  }

  if (Array.isArray(config.referenceAssetOrder)) {
    const referenceAssetOrder = Array.from(new Set(config.referenceAssetOrder.filter((assetId) => (
      typeof assetId === 'string' && assetId.trim()
    ))));
    if (referenceAssetOrder.length) {
      normalized.referenceAssetOrder = referenceAssetOrder;
    }
  }

  if (normalized.mode === 'image' && normalized.providerId !== 'codex-sidecar' && !defaultImageProviderIds.has(normalized.providerId)) {
    normalized.providerId = defaultImageProvider.id;
    normalized.model = defaultImageProvider.model;
  }

  return normalized;
}

function normalizeAgentConfig(config: Partial<CanvasAgentConfig> | undefined) {
  if (!config || typeof config !== 'object') {
    return undefined;
  }

  const engine = config.engine === 'codex-sidecar' || config.engine === 'native'
    ? config.engine
    : undefined;
  const codexAuthMode = config.codexAuthMode === 'independent' || config.codexAuthMode === 'default'
    ? config.codexAuthMode
    : undefined;
  const codexBaseUrl = typeof config.codexBaseUrl === 'string' && config.codexBaseUrl.trim()
    ? config.codexBaseUrl.trim()
    : undefined;
  const codexApiKey = typeof config.codexApiKey === 'string' && config.codexApiKey.trim()
    ? config.codexApiKey.trim()
    : undefined;
  const codexQuotaLabel = typeof config.codexQuotaLabel === 'string' && config.codexQuotaLabel.trim()
    ? config.codexQuotaLabel.trim()
    : undefined;
  const reasoningEffort = ['low', 'medium', 'high', 'xhigh'].includes(config.reasoningEffort ?? '')
    ? config.reasoningEffort as CanvasAgentConfig['reasoningEffort']
    : undefined;
  const speed = ['balanced', 'fast', 'thorough'].includes(config.speed ?? '')
    ? config.speed as CanvasAgentConfig['speed']
    : undefined;
  const model = typeof config.model === 'string' && config.model.trim()
    ? config.model.trim()
    : undefined;
  const codexSessionId = typeof config.codexSessionId === 'string' && config.codexSessionId.trim()
    ? config.codexSessionId.trim()
    : undefined;
  const knowledgeEnabled = typeof config.knowledgeEnabled === 'boolean'
    ? config.knowledgeEnabled
    : undefined;
  const knowledgeScope = config.knowledgeScope
    ? normalizeAgentKnowledgeScope(config.knowledgeScope)
    : undefined;
  const knowledgeLimit = typeof config.knowledgeLimit === 'number'
    ? normalizeAgentKnowledgeLimit(config.knowledgeLimit)
    : undefined;
  const knowledgeShowSources = typeof config.knowledgeShowSources === 'boolean'
    ? config.knowledgeShowSources
    : undefined;

  if (
    !engine &&
    !codexAuthMode &&
    !codexBaseUrl &&
    !codexApiKey &&
    !codexQuotaLabel &&
    !reasoningEffort &&
    !speed &&
    !model &&
    !codexSessionId &&
    knowledgeEnabled === undefined &&
    !knowledgeScope &&
    knowledgeLimit === undefined &&
    knowledgeShowSources === undefined
  ) {
    return undefined;
  }

  return {
    engine,
    codexAuthMode,
    codexBaseUrl,
    codexApiKey,
    codexQuotaLabel,
    reasoningEffort,
    speed,
    model,
    codexSessionId,
    knowledgeEnabled,
    knowledgeScope,
    knowledgeLimit,
    knowledgeShowSources,
  } satisfies CanvasAgentConfig;
}

function normalizeCanvasNodes(nodes?: CanvasNodeData[]) {
  const fallback = defaultState().canvasNodes;
  const sourceNodes = Array.isArray(nodes) ? nodes : fallback;
  const normalized = sourceNodes.flatMap((sourceNode) => {
    if (!isRecord(sourceNode)) {
      return [];
    }

    const rawTypeValue = (sourceNode as { type?: unknown }).type;
    const rawType = typeof rawTypeValue === 'string' ? rawTypeValue : undefined;
    if (rawType === 'prompt-optimizer' || rawType === 'meta-instruction') {
      return [];
    }

    const node = sourceNode as Partial<CanvasNodeData>;
    const type = normalizeCanvasNodeType(node.type, node);
    const defaults = nodeDefaults(type);
    const generationConfig = normalizeGenerationConfig(node.generationConfig, type, defaults.generationConfig);

    const imagePreviewMode = normalizeCanvasImagePreviewMode(node.imagePreviewMode);
    const normalizedSize = normalizeCanvasSize(node.size, defaults.size);
    const expandedImagePreviewSize = imagePreviewMode === 'collapsed'
      ? normalizeCanvasSize(node.expandedImagePreviewSize, normalizedSize)
      : undefined;

    return [{
      ...node,
      id: typeof node.id === 'string' && node.id.trim() ? node.id : createWorkflowId(type),
      type,
      generationConfig,
      agentConfig: normalizeAgentConfig(node.agentConfig),
      title: node.title || defaults.title,
      position: normalizeCanvasPoint(node.position, { x: 0, y: 0 }),
      size: imagePreviewMode === 'collapsed' ? COLLAPSED_IMAGE_PREVIEW_SIZE : normalizedSize,
      imagePreviewMode,
      expandedImagePreviewMode: imagePreviewMode === 'collapsed'
        ? normalizeExpandedImagePreviewMode(node.expandedImagePreviewMode)
        : undefined,
      expandedImagePreviewSize,
      generationHistory: normalizeGenerationHistory(node.generationHistory),
      imageEditState: normalizeCanvasImageEditState(node.imageEditState),
      metaInstructionState: isMetaInstructionNodeType(type)
        ? normalizeMetaInstructionState(node.metaInstructionState)
        : node.metaInstructionState,
      referencedAssetIds: normalizeNodeReferenceAssetIds(node.referencedAssetIds),
      status: normalizeCanvasNodeStatus(node.status),
      createdAt: typeof node.createdAt === 'string' ? node.createdAt : new Date().toISOString(),
      updatedAt: typeof node.updatedAt === 'string' ? node.updatedAt : new Date().toISOString(),
    }];
  });
  if (!normalized.length) {
    return sourceNodes.length ? fallback : [];
  }
  return normalized.some((node) => node.type === 'model-call')
    ? normalized
    : [createCanvasNode('model-call', { x: 620, y: 110 }), ...normalized];
}

function normalizeCanvasEdges(edges?: CanvasEdgeData[], nodes?: CanvasNodeData[]) {
  const nodeIds = new Set((nodes ?? []).map((node) => node.id));
  const normalized = (Array.isArray(edges) ? edges : [])
    .filter((edge): edge is CanvasEdgeData => (
      isRecord(edge) &&
      typeof edge.fromNodeId === 'string' &&
      typeof edge.toNodeId === 'string' &&
      nodeIds.has(edge.fromNodeId) &&
      nodeIds.has(edge.toNodeId)
    ))
    .flatMap((edge) => {
      const fromNode = nodes?.find((node) => node.id === edge.fromNodeId);
      const toNode = nodes?.find((node) => node.id === edge.toNodeId);
      const normalizedEdge = fromNode && toNode ? buildCanvasEdge(edge, fromNode, toNode) : undefined;
      return normalizedEdge ? [normalizedEdge] : [];
    });
  return normalizeReferenceInputHandles(normalized, PORTS.generatorReferencesIn);
}

function normalizeImageProviders(providers?: ImageProviderConfig[]) {
  const supportedProviders = (Array.isArray(providers) ? providers : [])
    .filter((provider): provider is ImageProviderConfig => (
      isRecord(provider) &&
      typeof provider.id === 'string' &&
      typeof provider.type === 'string' &&
      supportedImageProviderTypes.has(provider.type as ImageProviderConfig['type'])
    ));
  migrateProviderSecrets('image', supportedProviders);
  const providersWithSecrets = applyProviderSecrets('image', supportedProviders);
  const byId = new Map(providersWithSecrets.map((provider) => [provider.id, provider]));
  const defaultProvidersWithSecrets = applyProviderSecrets('image', defaultImageProviders);
  const normalizedDefaults = defaultProvidersWithSecrets.map((provider) => {
    const persisted = byId.get(provider.id);
    const recommendedModels = recommendedImageModelList(provider);
    const rawPersistedModel = typeof persisted?.model === 'string' ? persisted.model : undefined;
    const persistedModel = normalizeProviderImageModel(provider, rawPersistedModel ?? provider.model, provider.model);
    const model = persistedModel || provider.model;
    const modelWasMigrated = Boolean(rawPersistedModel && model !== rawPersistedModel.trim());
    const modelList = provider.type === 'gemini'
      ? geminiImageModels
      : Array.from(new Set([
        ...(provider.modelList ?? []),
        ...recommendedModels,
        ...(persisted?.modelList ?? []),
        model,
      ]
        .map((item) => normalizeProviderImageModel(provider, item, model))
        .filter(Boolean)));

    const shouldClearStatus = modelWasMigrated || isTransientImageGenerationError(persisted?.error);

    return {
      ...provider,
      ...persisted,
      model,
      modelList,
      status: shouldClearStatus ? 'idle' : persisted?.status ?? provider.status ?? 'idle',
      error: shouldClearStatus ? undefined : persisted?.error,
      lastCheckedAt: shouldClearStatus ? undefined : persisted?.lastCheckedAt,
    };
  });
  const customProviders = supportedProviders
    .filter((provider) => !defaultImageProviderIds.has(provider.id))
    .map((provider) => {
      const model = normalizeProviderImageModel(provider, provider.model);
      const modelList = provider.type === 'gemini'
        ? geminiImageModels
        : Array.from(new Set([...(provider.modelList ?? []), model]
          .concat(recommendedImageModelList(provider))
          .map((item) => normalizeProviderImageModel(provider, item, model))
          .filter(Boolean)));
      const shouldClearStatus = isTransientImageGenerationError(provider.error);
      return {
        ...provider,
        model,
        modelList,
        status: shouldClearStatus ? 'idle' : provider.status,
        error: shouldClearStatus ? undefined : provider.error,
        lastCheckedAt: shouldClearStatus ? undefined : provider.lastCheckedAt,
      };
    });

  return [...normalizedDefaults, ...customProviders];
}

function normalizeCanvasPrefs(prefs?: Partial<CanvasPrefs>): CanvasPrefs {
  return {
    compactTopbar: prefs?.compactTopbar ?? defaultCanvasPrefs.compactTopbar,
    reduceTransparency: prefs?.reduceTransparency ?? defaultCanvasPrefs.reduceTransparency,
    showMinimap: prefs?.showMinimap ?? defaultCanvasPrefs.showMinimap,
  };
}

function loadState(projectId?: string): PersistedWorkflowState {
  const fallback = defaultState(projectId);
  const storageKey = projectId ? projectWorkflowStorageKey(projectId) : STORE_KEY;
  const persisted = projectId
    ? readStorage<Partial<PersistedWorkflowState>>(storageKey, fallback)
    : fallback;
  const shots = Array.isArray(persisted.shots) ? persisted.shots : [];
  const shotIds = new Set(shots.map((shot) => shot.id));
  const imageProviders = normalizeImageProviders(persisted.imageProviders);
  const canvasNodes = normalizeCanvasNodes(persisted.canvasNodes);
  const selectedCanvasNodeIds = Array.isArray(persisted.selectedCanvasNodeIds)
    ? persisted.selectedCanvasNodeIds.filter((id) => canvasNodes.some((node) => node.id === id))
    : persisted.selectedCanvasNodeId && canvasNodes.some((node) => node.id === persisted.selectedCanvasNodeId)
      ? [persisted.selectedCanvasNodeId]
      : [];
  const canvasEdges = normalizeCanvasEdges(persisted.canvasEdges, canvasNodes);

  return {
    nodes: mergeNodes(persisted.nodes),
    edges: Array.isArray(persisted.edges) && persisted.edges.length ? persisted.edges : fallback.edges,
    selectedNodeId: persisted.selectedNodeId ?? fallback.selectedNodeId,
    viewport: normalizeViewportForCanvas(persisted.viewport, fallback.viewport, canvasNodes),
    director: normalizeDirector(persisted.director, projectId),
    modelCall: { ...fallback.modelCall, ...persisted.modelCall },
    shots,
    selectedShotIds: (Array.isArray(persisted.selectedShotIds) ? persisted.selectedShotIds : []).filter((id) => shotIds.has(id)),
    logs: normalizeRunLogs(persisted.logs),
    canvasNodes,
    selectedCanvasNodeId: selectedCanvasNodeIds[0],
    selectedCanvasNodeIds,
    canvasEdges,
    selectedCanvasEdgeId: canvasEdges.some((edge) => edge.id === persisted.selectedCanvasEdgeId)
      ? persisted.selectedCanvasEdgeId
      : undefined,
    canvasPrefs: normalizeCanvasPrefs(persisted.canvasPrefs),
    imageProviders,
    activeImageProviderId: imageProviders.some((provider) => provider.id === persisted.activeImageProviderId)
      ? persisted.activeImageProviderId!
      : imageProviders[0].id,
  };
}

type PersistableWorkflowState = PersistedWorkflowState & { currentProjectId?: string };

interface PersistOptions {
  immediate?: boolean;
}

let pendingPersist:
  | {
      projectId: string;
      payload: PersistedWorkflowState;
    }
  | undefined;
let pendingPersistTimer: ReturnType<typeof setTimeout> | undefined;
let persistenceSuspendDepth = 0;

function persistPayload(state: PersistableWorkflowState): PersistedWorkflowState {
  return {
    nodes: state.nodes,
    edges: state.edges,
    selectedNodeId: state.selectedNodeId,
    viewport: state.viewport,
    director: state.director,
    modelCall: state.modelCall,
    shots: state.shots,
    selectedShotIds: state.selectedShotIds,
    logs: state.logs.slice(0, 200),
    canvasNodes: state.canvasNodes,
    selectedCanvasNodeId: state.selectedCanvasNodeId,
    selectedCanvasNodeIds: state.selectedCanvasNodeIds,
    canvasEdges: state.canvasEdges,
    selectedCanvasEdgeId: state.selectedCanvasEdgeId,
    canvasPrefs: state.canvasPrefs,
    imageProviders: stripProviderSecrets(state.imageProviders),
    activeImageProviderId: state.activeImageProviderId,
  };
}

function captureCanvasUndoSnapshot(state: Pick<
  PersistedWorkflowState,
  'canvasNodes' | 'canvasEdges' | 'selectedCanvasNodeId' | 'selectedCanvasNodeIds' | 'selectedCanvasEdgeId'
>): CanvasUndoSnapshot {
  return {
    canvasNodes: [...state.canvasNodes],
    canvasEdges: [...state.canvasEdges],
    selectedCanvasNodeId: state.selectedCanvasNodeId,
    selectedCanvasNodeIds: [...state.selectedCanvasNodeIds],
    selectedCanvasEdgeId: state.selectedCanvasEdgeId,
  };
}

function pushCanvasUndoSnapshot(state: Pick<
  WorkflowStore,
  | 'canvasNodes'
  | 'canvasEdges'
  | 'selectedCanvasNodeId'
  | 'selectedCanvasNodeIds'
  | 'selectedCanvasEdgeId'
  | 'canvasUndoStack'
>) {
  return [
    ...state.canvasUndoStack,
    captureCanvasUndoSnapshot(state),
  ].slice(-MAX_CANVAS_UNDO_HISTORY);
}

function canvasEdgeKey(edge: Pick<CanvasEdgeData, 'fromNodeId' | 'toNodeId' | 'fromPortId' | 'toPortId' | 'type'>) {
  return [
    edge.fromNodeId,
    edge.toNodeId,
    edge.fromPortId,
    edge.toPortId,
    edge.type,
  ].join('::');
}

function sameStringList(left: string[], right: string[]) {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

function writePersistedProjectState(projectId: string, payload: PersistedWorkflowState) {
  writeStorage(projectWorkflowStorageKey(projectId), payload);
  touchProjectUpdatedAt(projectId);
}

function flushPendingPersistence() {
  if (pendingPersistTimer) {
    clearTimeout(pendingPersistTimer);
    pendingPersistTimer = undefined;
  }
  const pending = pendingPersist;
  pendingPersist = undefined;
  if (pending) {
    writePersistedProjectState(pending.projectId, pending.payload);
  }
}

function schedulePersistenceFlush() {
  if (persistenceSuspendDepth > 0) {
    return;
  }
  if (pendingPersistTimer) {
    clearTimeout(pendingPersistTimer);
  }
  pendingPersistTimer = setTimeout(flushPendingPersistence, PERSIST_DEBOUNCE_MS);
}

function persist(state: PersistableWorkflowState, options?: PersistOptions) {
  if (!state.currentProjectId) {
    return;
  }

  pendingPersist = {
    projectId: state.currentProjectId,
    payload: persistPayload(state),
  };
  if (options?.immediate) {
    flushPendingPersistence();
    return;
  }
  schedulePersistenceFlush();
}

export function flushWorkflowPersistence() {
  flushPendingPersistence();
}

export function deferWorkflowPersistence(delayMs = PERSIST_DEBOUNCE_MS) {
  if (!pendingPersist) {
    return;
  }
  if (persistenceSuspendDepth > 0) {
    return;
  }
  if (pendingPersistTimer) {
    clearTimeout(pendingPersistTimer);
  }
  pendingPersistTimer = setTimeout(flushPendingPersistence, delayMs);
}

export function suspendWorkflowPersistence() {
  persistenceSuspendDepth += 1;
  if (pendingPersistTimer) {
    clearTimeout(pendingPersistTimer);
    pendingPersistTimer = undefined;
  }
}

export function resumeWorkflowPersistence(delayMs = PERSIST_DEBOUNCE_MS) {
  persistenceSuspendDepth = Math.max(0, persistenceSuspendDepth - 1);
  if (persistenceSuspendDepth > 0 || !pendingPersist) {
    return;
  }
  if (pendingPersistTimer) {
    clearTimeout(pendingPersistTimer);
  }
  pendingPersistTimer = setTimeout(flushPendingPersistence, delayMs);
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', flushPendingPersistence);
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      flushPendingPersistence();
    }
  });
}

const initialProjectId = readCurrentProjectId();
const initialState = loadState(initialProjectId);

export const useWorkflowStore = create<WorkflowStore>((set) => ({
  ...initialState,
  currentProjectId: initialProjectId,
  canvasUndoStack: [],
  loadProject: (projectId) => {
    flushPendingPersistence();
    set({
      ...loadState(projectId),
      currentProjectId: projectId,
      canvasUndoStack: [],
    });
  },
  resetForProject: (projectId) => {
    flushPendingPersistence();
    const next = {
      ...defaultState(projectId),
      currentProjectId: projectId,
      canvasUndoStack: [],
    };
    persist(next, { immediate: true });
    set(next);
  },
  clearProject: () => {
    flushPendingPersistence();
    set({
      ...defaultState(),
      currentProjectId: undefined,
      canvasUndoStack: [],
    });
  },
  selectNode: (id) => {
    set((state) => {
      const next = { ...state, selectedNodeId: id };
      persist(next);
      return next;
    });
  },
  moveNode: (id, position) => {
    set((state) => {
      const nodes = state.nodes.map((node) => (node.id === id ? { ...node, position } : node));
      const next = { ...state, nodes };
      persist(next);
      return next;
    });
  },
  setViewport: (viewport, options) => {
    set((state) => {
      const next = { ...state, viewport };
      if (options?.persist !== false) {
        persist(next);
      }
      return next;
    });
  },
  commitViewport: (viewport) => {
    set((state) => {
      const next = { ...state, viewport };
      persist(next);
      return next;
    });
  },
  updateDirector: (patch) => {
    set((state) => {
      const next = { ...state, director: normalizeDirector({ ...state.director, ...patch }, state.currentProjectId) };
      persist(next);
      return next;
    });
  },
  updateModelCall: (patch) => {
    set((state) => {
      const next = { ...state, modelCall: { ...state.modelCall, ...patch } };
      persist(next);
      return next;
    });
  },
  setNodeStatus: (id, status) => {
    set((state) => {
      const nodes = state.nodes.map((node) => (node.id === id ? { ...node, status } : node));
      const next = { ...state, nodes };
      persist(next);
      return next;
    });
  },
  setShots: (shots) => {
    set((state) => {
      const selected = new Set(state.selectedShotIds);
      const next = {
        ...state,
        shots,
        selectedShotIds: shots.filter((shot) => selected.has(shot.id)).map((shot) => shot.id),
      };
      persist(next);
      return next;
    });
  },
  updateShot: (id, patch) => {
    set((state) => {
      const shots = state.shots.map((shot) =>
        shot.id === id ? { ...shot, ...patch, updatedAt: new Date().toISOString() } : shot,
      );
      const next = { ...state, shots };
      persist(next);
      return next;
    });
  },
  toggleShotSelection: (id) => {
    set((state) => {
      const selected = new Set(state.selectedShotIds);
      if (selected.has(id)) {
        selected.delete(id);
      } else {
        selected.add(id);
      }
      const next = { ...state, selectedShotIds: Array.from(selected) };
      persist(next);
      return next;
    });
  },
  selectAllShots: () => {
    set((state) => {
      const next = { ...state, selectedShotIds: state.shots.map((shot) => shot.id) };
      persist(next);
      return next;
    });
  },
  clearShotSelection: () => {
    set((state) => {
      const next = { ...state, selectedShotIds: [] };
      persist(next);
      return next;
    });
  },
  clearResults: () => {
    set((state) => {
      const nodes = state.nodes.map((node) => ({ ...node, status: 'idle' as const }));
      const next = { ...state, shots: [], selectedShotIds: [], nodes };
      persist(next);
      return next;
    });
  },
  addLog: (log, options) => {
    set((state) => {
      const next = { ...state, logs: [log, ...state.logs].slice(0, 200) };
      if (options?.persist !== false) {
        persist(next);
      }
      return next;
    });
  },
  clearLogs: () => {
    set((state) => {
      const next = { ...state, logs: [] };
      persist(next);
      return next;
    });
  },
  resetViewport: () => {
    set((state) => {
      const next = { ...state, viewport: { x: 0, y: 0, zoom: 1 } };
      persist(next);
      return next;
    });
  },
  resetNodeLayout: () => {
    set((state) => {
      const next = { ...state, nodes: defaultNodes };
      persist(next);
      return next;
    });
  },
  addCanvasNode: (type, position, patch = {}, options) => {
    const node = createCanvasNode(type, position, patch);
    set((state) => {
      const next = {
        ...state,
        canvasNodes: [...state.canvasNodes, node],
        selectedCanvasNodeId: node.id,
        selectedCanvasNodeIds: [node.id],
        selectedCanvasEdgeId: undefined,
        canvasUndoStack: options?.undo === false || options?.persist === false
          ? state.canvasUndoStack
          : pushCanvasUndoSnapshot(state),
      };
      if (options?.persist !== false) {
        persist(next);
      }
      return next;
    });
    return node;
  },
  addCanvasNodesBatch: (nodeInputs, options) => {
    if (!nodeInputs.length) {
      return [];
    }
    const createdNodes = nodeInputs.map((input) => createCanvasNode(input.type, input.position, input.patch ?? {}));
    set((state) => {
      const next = {
        ...state,
        canvasNodes: [...state.canvasNodes, ...createdNodes],
        selectedCanvasNodeId: createdNodes[0]?.id,
        selectedCanvasNodeIds: createdNodes.map((node) => node.id),
        selectedCanvasEdgeId: undefined,
        canvasUndoStack: options?.undo === false || options?.persist === false
          ? state.canvasUndoStack
          : pushCanvasUndoSnapshot(state),
      };
      if (options?.persist !== false) {
        persist(next);
      }
      return next;
    });
    return createdNodes;
  },
  updateCanvasNode: (id, patch, options) => {
    set((state) => {
      let changed = false;
      const canvasNodes = state.canvasNodes.map((node) =>
        node.id === id
          ? (() => {
            const nodeChanged = Object.entries(patch).some(([key, value]) => (
              node[key as keyof CanvasNodeData] !== value
            ));
            if (!nodeChanged) {
              return node;
            }
            changed = true;
            return { ...node, ...patch, updatedAt: new Date().toISOString() };
          })()
          : node,
      );
      if (!changed) {
        return state;
      }
      const next = { ...state, canvasNodes };
      if (options?.undo !== false && options?.persist !== false) {
        next.canvasUndoStack = pushCanvasUndoSnapshot(state);
      }
      if (options?.persist !== false) {
        persist(next);
      }
      return next;
    });
  },
  moveCanvasNodes: (positions, options) => {
    set((state) => {
      const positionById = new Map(positions.map((item) => [item.id, item.position]));
      const updatedAt = new Date().toISOString();
      let changed = false;
      const canvasNodes = state.canvasNodes.map((node) => {
        const position = positionById.get(node.id);
        if (!position || (position.x === node.position.x && position.y === node.position.y)) {
          return node;
        }
        changed = true;
        return { ...node, position, updatedAt };
      });
      if (!changed) {
        return state;
      }
      const next = { ...state, canvasNodes };
      if (options?.undo !== false && options?.persist !== false) {
        next.canvasUndoStack = pushCanvasUndoSnapshot(state);
      }
      if (options?.persist !== false) {
        persist(next);
      }
      return next;
    });
  },
  moveCanvasNodesBatch: (positions, options) => {
    useWorkflowStore.getState().moveCanvasNodes(positions, options);
  },
  updateCanvasNodesBatch: (patches, options) => {
    set((state) => {
      const patchById = new Map(patches.map((item) => [item.id, item.patch]));
      const updatedAt = new Date().toISOString();
      let changed = false;
      const canvasNodes = state.canvasNodes.map((node) => {
        const patch = patchById.get(node.id);
        if (!patch) {
          return node;
        }
        const nodeChanged = Object.entries(patch).some(([key, value]) => (
          node[key as keyof CanvasNodeData] !== value
        ));
        if (!nodeChanged) {
          return node;
        }
        changed = true;
        return { ...node, ...patch, updatedAt };
      });
      if (!changed) {
        return state;
      }
      const next = { ...state, canvasNodes };
      if (options?.undo !== false && options?.persist !== false) {
        next.canvasUndoStack = pushCanvasUndoSnapshot(state);
      }
      if (options?.persist !== false) {
        persist(next);
      }
      return next;
    });
  },
  persistCanvasState: () => {
    persist(useWorkflowStore.getState(), { immediate: true });
  },
  deleteCanvasNode: (id, options) => {
    useWorkflowStore.getState().deleteCanvasNodes([id], options);
  },
  deleteCanvasNodes: (ids, options) => {
    set((state) => {
      const idSet = new Set(ids);
      if (!idSet.size) {
        return state;
      }
      const canvasNodes = state.canvasNodes.filter((node) => !idSet.has(node.id));
      const canvasEdges = state.canvasEdges.filter((edge) => !idSet.has(edge.fromNodeId) && !idSet.has(edge.toNodeId));
      if (canvasNodes.length === state.canvasNodes.length && canvasEdges.length === state.canvasEdges.length) {
        return state;
      }
      const selectedCanvasNodeIds = state.selectedCanvasNodeIds.filter((nodeId) => !idSet.has(nodeId));
      const next = {
        ...state,
        canvasNodes,
        canvasEdges,
        selectedCanvasNodeIds,
        selectedCanvasNodeId: selectedCanvasNodeIds[0],
        selectedCanvasEdgeId: canvasEdges.some((edge) => edge.id === state.selectedCanvasEdgeId)
          ? state.selectedCanvasEdgeId
          : undefined,
        canvasUndoStack: options?.undo === false || options?.persist === false
          ? state.canvasUndoStack
          : pushCanvasUndoSnapshot(state),
      };
      if (options?.persist !== false) {
        persist(next);
      }
      return next;
    });
  },
  selectCanvasNode: (id, mode = 'replace') => {
    timeCanvasPerf('workflowStore.selectCanvasNode', () => set((state) => {
      let selectedCanvasNodeIds: string[];
      if (!id) {
        selectedCanvasNodeIds = [];
      } else if (mode === 'toggle') {
        selectedCanvasNodeIds = state.selectedCanvasNodeIds.includes(id)
          ? state.selectedCanvasNodeIds.filter((nodeId) => nodeId !== id)
          : [...state.selectedCanvasNodeIds, id];
      } else if (mode === 'add') {
        selectedCanvasNodeIds = state.selectedCanvasNodeIds.includes(id)
          ? state.selectedCanvasNodeIds
          : [...state.selectedCanvasNodeIds, id];
      } else {
        selectedCanvasNodeIds = [id];
      }

      if (
        sameStringList(selectedCanvasNodeIds, state.selectedCanvasNodeIds) &&
        state.selectedCanvasNodeId === selectedCanvasNodeIds[0] &&
        state.selectedCanvasEdgeId === undefined
      ) {
        return state;
      }

      const next = {
        ...state,
        selectedCanvasNodeIds,
        selectedCanvasNodeId: selectedCanvasNodeIds[0],
        selectedCanvasEdgeId: undefined,
      };
      return next;
    }));
  },
  selectCanvasNodes: (ids) => {
    timeCanvasPerf('workflowStore.selectCanvasNodes', () => set((state) => {
      const validIds = ids.filter((id) => state.canvasNodes.some((node) => node.id === id));
      if (
        sameStringList(validIds, state.selectedCanvasNodeIds) &&
        state.selectedCanvasNodeId === validIds[0] &&
        state.selectedCanvasEdgeId === undefined
      ) {
        return state;
      }

      const next = {
        ...state,
        selectedCanvasNodeIds: validIds,
        selectedCanvasNodeId: validIds[0],
        selectedCanvasEdgeId: undefined,
      };
      return next;
    }));
  },
  addCanvasEdge: (edge, options) => {
    let created: CanvasEdgeData | undefined;
    set((state) => {
      const fromNode = state.canvasNodes.find((node) => node.id === edge.fromNodeId);
      const toNode = state.canvasNodes.find((node) => node.id === edge.toNodeId);
      if (!fromNode || !toNode) {
        return state;
      }
      const nextEdge = buildCanvasEdge(edge, fromNode, toNode);
      if (!nextEdge) {
        return state;
      }
      const exists = state.canvasEdges.some(
        (item) =>
          item.fromNodeId === nextEdge.fromNodeId &&
          item.toNodeId === nextEdge.toNodeId &&
          item.fromPortId === nextEdge.fromPortId &&
          item.toPortId === nextEdge.toPortId &&
          item.type === nextEdge.type,
      );
      if (exists) {
        return state;
      }
      created = nextEdge;
      const next = {
        ...state,
        canvasEdges: [...state.canvasEdges, nextEdge],
        selectedCanvasEdgeId: nextEdge.id,
        selectedCanvasNodeIds: [],
        selectedCanvasNodeId: undefined,
        canvasUndoStack: options?.undo === false || options?.persist === false
          ? state.canvasUndoStack
          : pushCanvasUndoSnapshot(state),
      };
      if (options?.persist !== false) {
        persist(next);
      }
      return next;
    });
    return created;
  },
  addCanvasEdgesBatch: (edges, options) => {
    if (!edges.length) {
      return [];
    }
    let created: CanvasEdgeData[] = [];
    set((state) => {
      const nodeById = new Map(state.canvasNodes.map((node) => [node.id, node]));
      const existing = new Set(state.canvasEdges.map(canvasEdgeKey));
      const nextEdges: CanvasEdgeData[] = [];

      edges.forEach((edge) => {
        const fromNode = nodeById.get(edge.fromNodeId);
        const toNode = nodeById.get(edge.toNodeId);
        if (!fromNode || !toNode) {
          return;
        }
        const nextEdge = buildCanvasEdge(edge, fromNode, toNode, createWorkflowId('edge'));
        if (!nextEdge) {
          return;
        }
        const key = canvasEdgeKey(nextEdge);
        if (existing.has(key)) {
          return;
        }
        existing.add(key);
        nextEdges.push(nextEdge);
      });

      if (!nextEdges.length) {
        return state;
      }

      created = nextEdges;
      const next = {
        ...state,
        canvasEdges: [...state.canvasEdges, ...nextEdges],
        selectedCanvasEdgeId: nextEdges[nextEdges.length - 1]?.id,
        selectedCanvasNodeIds: [],
        selectedCanvasNodeId: undefined,
        canvasUndoStack: options?.undo === false || options?.persist === false
          ? state.canvasUndoStack
          : pushCanvasUndoSnapshot(state),
      };
      if (options?.persist !== false) {
        persist(next);
      }
      return next;
    });
    return created;
  },
  deleteCanvasEdge: (id, options) => {
    set((state) => {
      const canvasEdges = normalizeReferenceInputHandles(
        state.canvasEdges.filter((edge) => edge.id !== id),
        PORTS.generatorReferencesIn,
      );
      if (canvasEdges.length === state.canvasEdges.length) {
        return state;
      }
      const next = {
        ...state,
        canvasEdges,
        selectedCanvasEdgeId: state.selectedCanvasEdgeId === id ? undefined : state.selectedCanvasEdgeId,
        canvasUndoStack: options?.undo === false || options?.persist === false
          ? state.canvasUndoStack
          : pushCanvasUndoSnapshot(state),
      };
      if (options?.persist !== false) {
        persist(next);
      }
      return next;
    });
  },
  selectCanvasEdge: (id) => {
    set((state) => {
      if (state.selectedCanvasEdgeId === id && !state.selectedCanvasNodeIds.length && !state.selectedCanvasNodeId) {
        return state;
      }

      const next = {
        ...state,
        selectedCanvasEdgeId: id,
        selectedCanvasNodeIds: [],
        selectedCanvasNodeId: undefined,
      };
      return next;
    });
  },
  setCanvasGraph: (nodes, edges, options) => {
    set((state) => {
      const canvasNodes = normalizeCanvasNodes(nodes);
      const canvasEdges = normalizeCanvasEdges(edges, canvasNodes);
      const next = {
        ...state,
        canvasNodes,
        canvasEdges,
        selectedCanvasNodeId: undefined,
        selectedCanvasNodeIds: [],
        selectedCanvasEdgeId: undefined,
        canvasUndoStack: options?.undo === false || options?.persist === false
          ? state.canvasUndoStack
          : pushCanvasUndoSnapshot(state),
      };
      if (options?.persist !== false) {
        persist(next, { immediate: true });
      }
      return next;
    });
  },
  clearCanvasGraph: (options) => {
    set((state) => {
      if (!state.canvasNodes.length && !state.canvasEdges.length) {
        return state;
      }
      const next = {
        ...state,
        canvasNodes: [],
        canvasEdges: [],
        selectedCanvasNodeId: undefined,
        selectedCanvasNodeIds: [],
        selectedCanvasEdgeId: undefined,
        canvasUndoStack: options?.undo === false || options?.persist === false
          ? state.canvasUndoStack
          : pushCanvasUndoSnapshot(state),
      };
      if (options?.persist !== false) {
        persist(next, { immediate: true });
      }
      return next;
    });
  },
  undoCanvas: () => {
    let restored = false;
    set((state) => {
      const snapshot = state.canvasUndoStack.at(-1);
      if (!snapshot) {
        return state;
      }
      const next = {
        ...state,
        canvasNodes: snapshot.canvasNodes,
        canvasEdges: snapshot.canvasEdges,
        selectedCanvasNodeId: snapshot.selectedCanvasNodeId,
        selectedCanvasNodeIds: snapshot.selectedCanvasNodeIds,
        selectedCanvasEdgeId: snapshot.selectedCanvasEdgeId,
        canvasUndoStack: state.canvasUndoStack.slice(0, -1),
      };
      persist(next, { immediate: true });
      restored = true;
      return next;
    });
    return restored;
  },
  updateCanvasPrefs: (patch) => {
    set((state) => {
      const next = { ...state, canvasPrefs: { ...state.canvasPrefs, ...patch } };
      persist(next);
      return next;
    });
  },
  updateImageProvider: (id, patch) => {
    if ('apiKey' in patch) {
      setProviderSecret('image', id, patch.apiKey);
    }
    set((state) => {
      const imageProviders = state.imageProviders.map((provider) => (
        provider.id === id
          ? (() => {
            const connectionChanged =
              patch.baseUrl !== undefined ||
              patch.apiKey !== undefined ||
              patch.model !== undefined;
            const recommendedModels = recommendedImageModelList(provider);
            const rawRequestedModel = patch.model ?? provider.model;
            const requestedModel = normalizeProviderImageModel(provider, rawRequestedModel, provider.model);
            const model = requestedModel || provider.model;
            const modelWasNormalized = typeof rawRequestedModel === 'string' && model !== rawRequestedModel.trim();
            const modelList = provider.type === 'gemini'
              ? geminiImageModels
              : Array.from(new Set([
                ...recommendedModels,
                ...(provider.modelList ?? []),
                ...(patch.modelList ?? []),
                model,
              ]
                .map((item) => normalizeProviderImageModel(provider, item, model))
                .filter(Boolean)));
            const shouldClearStatus = patch.status === 'error' && isTransientImageGenerationError(patch.error);
            return {
              ...provider,
              ...patch,
              model,
              modelList,
              status: shouldClearStatus
                ? 'idle'
                : patch.status ?? (connectionChanged || modelWasNormalized ? 'idle' : provider.status ?? 'idle'),
              error:
                shouldClearStatus
                  ? undefined
                  : 'error' in patch
                    ? patch.error
                    : patch.status === 'success' || patch.status === 'loading'
                      ? undefined
                      : connectionChanged || modelWasNormalized
                        ? undefined
                        : provider.error,
              lastCheckedAt: shouldClearStatus
                ? undefined
                : patch.lastCheckedAt ?? (connectionChanged || modelWasNormalized ? undefined : provider.lastCheckedAt),
            };
          })()
          : provider
      ));
      const next = { ...state, imageProviders };
      persist(next);
      return next;
    });
  },
  setActiveImageProvider: (id) => {
    set((state) => {
      const next = { ...state, activeImageProviderId: id };
      persist(next);
      return next;
    });
  },
}));

export function createWorkflowId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}
