import { create } from 'zustand';
import type {
  CanvasGenerationConfig,
  CanvasNodeData,
  CanvasEdgeData,
  CanvasMetaInstructionState,
  CanvasPrefs,
  CanvasGenerationHistoryItem,
  CanvasNodeType,
  CanvasPoint,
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
import { inferEdgePorts, PORTS } from '../canvas/nodeRegistry';
import { normalizeReferenceInputHandles } from '../canvas/referenceInputSlots';
import {
  DEFAULT_PROMPT_OPTIMIZATION_TYPE,
  normalizePromptOptimizationHistory,
  normalizePromptOptimizationType,
} from '../canvas/promptOptimizer';
import {
  ECOMMERCE_POSTER_NODE_TYPE,
  ECOMMERCE_POSTER_PROMPT,
  isMetaInstructionNodeType,
} from '../canvas/metaInstructionKinds';
import { readStorage, writeStorage } from '../utils/storage';
import {
  LEGACY_WORKFLOW_KEY,
  projectWorkflowStorageKey,
  readCurrentProjectId,
  touchProjectUpdatedAt,
} from '../utils/projectRepository';
import { timeCanvasPerf } from '../utils/canvasPerf';
const STORE_KEY = LEGACY_WORKFLOW_KEY;
const PERSIST_DEBOUNCE_MS = 420;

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

const openAIImageModels = ['gpt-image-2'];
const geminiImageModels = ['nanobanana2', 'nano-banana-pro'];
function normalizeImageModel(model?: string) {
  return (model ?? '').trim();
}

function isTransientImageGenerationError(error?: string) {
  return Boolean(error && /(cpu.+overload|overload|server.+busy|temporarily unavailable|try again|too many requests|rate limit|request timed out|timed out|timeout|request failed with (429|500|502|503|504))/i.test(error));
}

const defaultImageProviders: ImageProviderConfig[] = [
  {
    id: 'openai-image',
    label: 'OpenAI Image',
    type: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    apiKey: '',
    model: 'gpt-image-2',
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

function lockedDefaultImageModels(providerId: string) {
  if (providerId === 'openai-image') {
    return openAIImageModels;
  }
  if (providerId === 'gemini-image') {
    return geminiImageModels;
  }
  return undefined;
}

const defaultCanvasPrefs: CanvasPrefs = {
  reduceTransparency: false,
  showMinimap: true,
};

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

function normalizeCanvasNodeType(type: CanvasNodeType): CanvasNodeType {
  if (type === 'generator') {
    return 'model-call';
  }
  return type;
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
    'meta-instruction': {
      title: '\u901a\u7528\u5143\u6307\u4ee4\u8282\u70b9',
      size: { width: 560, height: 360 },
      prompt: '\u4f8b\uff1a\u6211\u7684\u4ea7\u54c1\u662f\u5316\u5986\u54c1\uff0c\u4ea7\u54c1\u540d\u662f...\uff0c\u529f\u6548\u662f...\uff0c\u8bf7\u751f\u6210 5 \u4e2a\u4e0d\u540c\u573a\u666f\u7684\u56fe\u50cf\u63d0\u793a\u8bcd\u5206\u652f\u3002',
      generationConfig: {
        ...createDefaultTextGenerationConfig(),
        count: 5,
      },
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
    'prompt-optimizer': {
      title: 'Prompt Optimizer \u63d0\u793a\u8bcd\u4f18\u5316',
      size: { width: 520, height: 220 },
      prompt: '',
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
      title: '\u56fe\u7247\u9884\u89c8',
      size: { width: 560, height: 315 },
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
      size: { width: 520, height: 292 },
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
  const persisted = new Map((nodes ?? []).map((node) => [node.id, node]));
  return defaultNodes.map((node) => {
    const existing = persisted.get(node.id);
    return {
      ...node,
      position: existing?.position ?? node.position,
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
  const normalized = Array.from(new Set((assetIds ?? [])
    .map((assetId) => typeof assetId === 'string' ? assetId.trim() : '')
    .filter(Boolean)));
  return normalized.length ? normalized : undefined;
}

function normalizeCanvasNodes(nodes?: CanvasNodeData[]) {
  const fallback = defaultState().canvasNodes;
  const canvasNodes = Array.isArray(nodes) ? nodes : fallback;
  const normalized = canvasNodes.map((node) => {
    const type = normalizeCanvasNodeType(node.type);
    const generationConfig = node.generationConfig
      ? {
        ...node.generationConfig,
        model: node.generationConfig.mode === 'image'
          ? normalizeImageModel(node.generationConfig.model)
          : node.generationConfig.model,
        imageSize: node.generationConfig.imageSize ?? '2K',
        ...(node.generationConfig.mode === 'image' && !defaultImageProviderIds.has(node.generationConfig.providerId)
          ? {
            providerId: defaultImageProvider.id,
            model: defaultImageProvider.model,
          }
          : {}),
      }
      : node.generationConfig;

    return {
      ...node,
      type,
      generationConfig,
      title: node.title || nodeDefaults(type).title,
      size: node.size ?? nodeDefaults(type).size,
      generationHistory: normalizeGenerationHistory(node.generationHistory),
      promptOptimizationType: type === 'prompt-optimizer'
        ? normalizePromptOptimizationType(node.promptOptimizationType ?? DEFAULT_PROMPT_OPTIMIZATION_TYPE)
        : node.promptOptimizationType,
      promptOptimizationHistory: type === 'prompt-optimizer'
        ? normalizePromptOptimizationHistory(node.promptOptimizationHistory)
        : node.promptOptimizationHistory,
      metaInstructionState: isMetaInstructionNodeType(type)
        ? normalizeMetaInstructionState(node.metaInstructionState)
        : node.metaInstructionState,
      referencedAssetIds: normalizeNodeReferenceAssetIds(node.referencedAssetIds),
      status: normalizeCanvasNodeStatus(node.status),
    };
  });
  if (!normalized.length) {
    return [];
  }
  return normalized.some((node) => node.type === 'model-call')
    ? normalized
    : [createCanvasNode('model-call', { x: 620, y: 110 }), ...normalized];
}

function normalizeCanvasEdges(edges?: CanvasEdgeData[], nodes?: CanvasNodeData[]) {
  const nodeIds = new Set((nodes ?? []).map((node) => node.id));
  const normalized = (Array.isArray(edges) ? edges : [])
    .filter((edge) => nodeIds.has(edge.fromNodeId) && nodeIds.has(edge.toNodeId))
    .map((edge) => {
      const fromNode = nodes?.find((node) => node.id === edge.fromNodeId);
      const toNode = nodes?.find((node) => node.id === edge.toNodeId);
      const inferred = inferEdgePorts(edge, fromNode, toNode);
      return {
        ...edge,
        fromPortId: edge.fromPortId || inferred.fromPortId,
        toPortId: edge.toPortId || inferred.toPortId,
      };
    })
    .filter((edge) => edge.fromPortId && edge.toPortId);
  return normalizeReferenceInputHandles(normalized, PORTS.generatorReferencesIn);
}

function normalizeImageProviders(providers?: ImageProviderConfig[]) {
  const supportedProviders = (providers ?? []).filter((provider) => supportedImageProviderTypes.has(provider.type));
  const byId = new Map(supportedProviders.map((provider) => [provider.id, provider]));
  const normalizedDefaults = defaultImageProviders.map((provider) => {
    const persisted = byId.get(provider.id);
    const lockedModels = lockedDefaultImageModels(provider.id) ?? provider.modelList ?? [];
    const persistedModel = normalizeImageModel(persisted?.model ?? provider.model);
    const model = lockedModels.length
      ? lockedModels.includes(persistedModel) ? persistedModel : lockedModels[0]
      : persistedModel || provider.model;
    const modelWasMigrated = Boolean(persisted && persistedModel && model !== persistedModel);
    const modelList = lockedModels.length ? lockedModels : Array.from(new Set([
      ...(provider.modelList ?? []),
      ...(persisted?.modelList ?? []),
      model,
    ]
      .map(normalizeImageModel)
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
      const model = normalizeImageModel(provider.model);
      const modelList = Array.from(new Set([...(provider.modelList ?? []), model]
        .map(normalizeImageModel)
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
    edges: persisted.edges?.length ? persisted.edges : fallback.edges,
    selectedNodeId: persisted.selectedNodeId ?? fallback.selectedNodeId,
    viewport: persisted.viewport ?? fallback.viewport,
    director: normalizeDirector(persisted.director, projectId),
    modelCall: { ...fallback.modelCall, ...persisted.modelCall },
    shots,
    selectedShotIds: (persisted.selectedShotIds ?? []).filter((id) => shotIds.has(id)),
    logs: Array.isArray(persisted.logs) ? persisted.logs : [],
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
    imageProviders: state.imageProviders,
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
    const id = createWorkflowId('edge');
    let created: CanvasEdgeData | undefined;
    set((state) => {
      const fromNode = state.canvasNodes.find((node) => node.id === edge.fromNodeId);
      const toNode = state.canvasNodes.find((node) => node.id === edge.toNodeId);
      if (!fromNode || !toNode) {
        return state;
      }
      const inferred = inferEdgePorts(edge, fromNode, toNode);
      const nextEdge: CanvasEdgeData = {
        id,
        ...edge,
        fromPortId: edge.fromPortId || inferred.fromPortId,
        toPortId: edge.toPortId || inferred.toPortId,
      };
      if (!nextEdge.fromPortId || !nextEdge.toPortId) {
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
        const inferred = inferEdgePorts(edge, fromNode, toNode);
        const nextEdge: CanvasEdgeData = {
          id: createWorkflowId('edge'),
          ...edge,
          fromPortId: edge.fromPortId || inferred.fromPortId,
          toPortId: edge.toPortId || inferred.toPortId,
        };
        if (!nextEdge.fromPortId || !nextEdge.toPortId) {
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
    set((state) => {
      const imageProviders = state.imageProviders.map((provider) => (
        provider.id === id
          ? (() => {
            const connectionChanged =
              patch.baseUrl !== undefined ||
              patch.apiKey !== undefined ||
              patch.model !== undefined;
            const lockedModels = lockedDefaultImageModels(provider.id);
            const requestedModel = normalizeImageModel(patch.model ?? provider.model);
            const model = lockedModels
              ? lockedModels.includes(requestedModel) ? requestedModel : lockedModels[0]
              : requestedModel;
            const modelWasNormalized = model !== requestedModel;
            const modelList = lockedModels ?? Array.from(new Set([
              ...(provider.modelList ?? []),
              ...(patch.modelList ?? []),
              model,
            ]
              .map(normalizeImageModel)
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
