import { create } from 'zustand';
import type {
  CanvasGenerationConfig,
  CanvasNodeData,
  CanvasEdgeData,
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
import { inferEdgePorts } from '../canvas/nodeRegistry';
import { readStorage, writeStorage } from '../utils/storage';

const STORE_KEY = 'dark-ai-director-workflow-v2';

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

const defaultImageProviders: ImageProviderConfig[] = [
  {
    id: 'gemini-image',
    label: 'Gemini Image',
    type: 'gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    apiKey: '',
    model: 'gemini-3-pro-image-preview',
    modelList: ['gemini-3-pro-image-preview', 'gemini-2.5-flash-image'],
    status: 'idle',
  },
];

const defaultImageProvider = defaultImageProviders[0];
const defaultImageProviderIds = new Set(defaultImageProviders.map((provider) => provider.id));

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
  imageProviders: ImageProviderConfig[];
  activeImageProviderId: string;
}

interface WorkflowStore extends PersistedWorkflowState {
  selectNode: (id: WorkflowNodeType) => void;
  moveNode: (id: WorkflowNodeType, position: CanvasPoint) => void;
  setViewport: (viewport: CanvasViewport) => void;
  updateDirector: (patch: Partial<DirectorConfig>) => void;
  updateModelCall: (patch: Partial<ModelCallConfig>) => void;
  setNodeStatus: (id: WorkflowNodeType, status: NodeRunStatus) => void;
  setShots: (shots: ShotRecord[]) => void;
  updateShot: (id: string, patch: Partial<ShotRecord>) => void;
  toggleShotSelection: (id: string) => void;
  selectAllShots: () => void;
  clearShotSelection: () => void;
  clearResults: () => void;
  addLog: (log: RunLog) => void;
  clearLogs: () => void;
  resetViewport: () => void;
  resetNodeLayout: () => void;
  addCanvasNode: (type: CanvasNodeType, position: CanvasPoint, patch?: Partial<CanvasNodeData>) => CanvasNodeData;
  updateCanvasNode: (id: string, patch: Partial<CanvasNodeData>) => void;
  deleteCanvasNode: (id: string) => void;
  selectCanvasNode: (id?: string, mode?: 'replace' | 'toggle' | 'add') => void;
  selectCanvasNodes: (ids: string[]) => void;
  addCanvasEdge: (edge: Omit<CanvasEdgeData, 'id' | 'fromPortId' | 'toPortId'> & Partial<Pick<CanvasEdgeData, 'fromPortId' | 'toPortId'>>) => CanvasEdgeData | undefined;
  deleteCanvasEdge: (id: string) => void;
  selectCanvasEdge: (id?: string) => void;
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

function createDefaultDirector(): DirectorConfig {
  const projectId = createProjectId();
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
  return {
    mode: 'image',
    providerId,
    model: 'gemini-3-pro-image-preview',
    aspectRatio: '16:9',
    count: 1,
    strength: 85,
  };
}

function nodeDefaults(type: CanvasNodeType) {
  const defaults: Record<CanvasNodeType, Pick<CanvasNodeData, 'title' | 'size' | 'prompt' | 'generationConfig'>> = {
    api: {
      title: 'API 设置',
      size: { width: 580, height: 660 },
      prompt: '',
    },
    text: {
      title: '文本',
      size: { width: 340, height: 190 },
      prompt: '在这里输入文本内容...',
    },
    image: {
      title: '图片',
      size: { width: 560, height: 320 },
    },
    video: {
      title: '视频',
      size: { width: 420, height: 260 },
      prompt: '视频生成能力将在下一阶段接入。',
    },
    audio: {
      title: '音频',
      size: { width: 360, height: 180 },
      prompt: '音频生成能力将在下一阶段接入。',
    },
    agent: {
      title: 'Agent',
      size: { width: 360, height: 220 },
      prompt: 'Agent 节点用于后续自动化编排。',
    },
    generator: {
      title: '图片生成',
      size: { width: 560, height: 240 },
      prompt: '',
      generationConfig: createDefaultGenerationConfig(),
    },
  };

  return defaults[type];
}

export function createCanvasNode(type: CanvasNodeType, position: CanvasPoint, patch: Partial<CanvasNodeData> = {}) {
  const now = new Date().toISOString();
  const defaults = nodeDefaults(type);
  return {
    id: createWorkflowId(type),
    type,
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

function defaultState(): PersistedWorkflowState {
  return {
    nodes: defaultNodes,
    edges: defaultEdges,
    selectedNodeId: 'api',
    viewport: { x: 0, y: 0, zoom: 1 },
    director: createDefaultDirector(),
    modelCall: {
      concurrency: 1,
      retries: 1,
    },
    shots: [],
    selectedShotIds: [],
    logs: [],
    canvasNodes: [
      createCanvasNode('api', { x: 80, y: 70 }),
      createCanvasNode('image', { x: 760, y: 70 }),
      createCanvasNode('generator', { x: 760, y: 430 }, {
        prompt: '描述你想生成的画面...',
      }),
    ],
    selectedCanvasNodeId: undefined,
    selectedCanvasNodeIds: [],
    canvasEdges: [],
    selectedCanvasEdgeId: undefined,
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

function normalizeDirector(director?: Partial<DirectorConfig>): DirectorConfig {
  return {
    ...createDefaultDirector(),
    ...director,
    shotCount: Math.min(Math.max(Number(director?.shotCount ?? 6), 1), 12),
  };
}

function normalizeCanvasNodes(nodes?: CanvasNodeData[]) {
  const fallback = defaultState().canvasNodes;
  const canvasNodes = Array.isArray(nodes) && nodes.length ? nodes : fallback;
  const normalized = canvasNodes.map((node) => {
    const generationConfig = node.generationConfig && !defaultImageProviderIds.has(node.generationConfig.providerId)
      ? {
        ...node.generationConfig,
        providerId: defaultImageProvider.id,
        model: defaultImageProvider.model,
      }
      : node.generationConfig;

    return {
      ...node,
      generationConfig,
      title: node.title || nodeDefaults(node.type).title,
      size: node.size ?? nodeDefaults(node.type).size,
      status: node.status ?? 'idle',
    };
  });
  return normalized.some((node) => node.type === 'api')
    ? normalized
    : [createCanvasNode('api', { x: 80, y: 70 }), ...normalized];
}

function normalizeCanvasEdges(edges?: CanvasEdgeData[], nodes?: CanvasNodeData[]) {
  const nodeIds = new Set((nodes ?? []).map((node) => node.id));
  return (Array.isArray(edges) ? edges : [])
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
}

function normalizeImageProviders(providers?: ImageProviderConfig[]) {
  const byId = new Map((providers ?? []).map((provider) => [provider.id, provider]));
  return defaultImageProviders.map((provider) => ({
    ...provider,
    ...byId.get(provider.id),
    modelList: Array.from(new Set([...(byId.get(provider.id)?.modelList ?? []), ...provider.modelList])),
    status: byId.get(provider.id)?.status ?? provider.status ?? 'idle',
  }));
}

function loadState(): PersistedWorkflowState {
  const fallback = defaultState();
  const persisted = readStorage<Partial<PersistedWorkflowState>>(STORE_KEY, fallback);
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
    director: normalizeDirector(persisted.director),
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
    imageProviders,
    activeImageProviderId: imageProviders.some((provider) => provider.id === persisted.activeImageProviderId)
      ? persisted.activeImageProviderId!
      : imageProviders[0].id,
  };
}

function persist(state: PersistedWorkflowState) {
  writeStorage(STORE_KEY, {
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
    imageProviders: state.imageProviders,
    activeImageProviderId: state.activeImageProviderId,
  });
}

const initialState = loadState();

export const useWorkflowStore = create<WorkflowStore>((set) => ({
  ...initialState,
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
  setViewport: (viewport) => {
    set((state) => {
      const next = { ...state, viewport };
      persist(next);
      return next;
    });
  },
  updateDirector: (patch) => {
    set((state) => {
      const next = { ...state, director: normalizeDirector({ ...state.director, ...patch }) };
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
  addLog: (log) => {
    set((state) => {
      const next = { ...state, logs: [log, ...state.logs].slice(0, 200) };
      persist(next);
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
  addCanvasNode: (type, position, patch = {}) => {
    const node = createCanvasNode(type, position, patch);
    set((state) => {
      const next = {
        ...state,
        canvasNodes: [...state.canvasNodes, node],
        selectedCanvasNodeId: node.id,
        selectedCanvasNodeIds: [node.id],
        selectedCanvasEdgeId: undefined,
      };
      persist(next);
      return next;
    });
    return node;
  },
  updateCanvasNode: (id, patch) => {
    set((state) => {
      const canvasNodes = state.canvasNodes.map((node) =>
        node.id === id ? { ...node, ...patch, updatedAt: new Date().toISOString() } : node,
      );
      const next = { ...state, canvasNodes };
      persist(next);
      return next;
    });
  },
  deleteCanvasNode: (id) => {
    set((state) => {
      const canvasNodes = state.canvasNodes.filter((node) => node.id !== id);
      const canvasEdges = state.canvasEdges.filter((edge) => edge.fromNodeId !== id && edge.toNodeId !== id);
      const selectedCanvasNodeIds = state.selectedCanvasNodeIds.filter((nodeId) => nodeId !== id);
      const next = {
        ...state,
        canvasNodes,
        canvasEdges,
        selectedCanvasNodeIds,
        selectedCanvasNodeId: selectedCanvasNodeIds[0],
        selectedCanvasEdgeId: canvasEdges.some((edge) => edge.id === state.selectedCanvasEdgeId)
          ? state.selectedCanvasEdgeId
          : undefined,
      };
      persist(next);
      return next;
    });
  },
  selectCanvasNode: (id, mode = 'replace') => {
    set((state) => {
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

      const next = {
        ...state,
        selectedCanvasNodeIds,
        selectedCanvasNodeId: selectedCanvasNodeIds[0],
        selectedCanvasEdgeId: undefined,
      };
      persist(next);
      return next;
    });
  },
  selectCanvasNodes: (ids) => {
    set((state) => {
      const validIds = ids.filter((id) => state.canvasNodes.some((node) => node.id === id));
      const next = {
        ...state,
        selectedCanvasNodeIds: validIds,
        selectedCanvasNodeId: validIds[0],
        selectedCanvasEdgeId: undefined,
      };
      persist(next);
      return next;
    });
  },
  addCanvasEdge: (edge) => {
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
      };
      persist(next);
      return next;
    });
    return created;
  },
  deleteCanvasEdge: (id) => {
    set((state) => {
      const canvasEdges = state.canvasEdges.filter((edge) => edge.id !== id);
      const next = {
        ...state,
        canvasEdges,
        selectedCanvasEdgeId: state.selectedCanvasEdgeId === id ? undefined : state.selectedCanvasEdgeId,
      };
      persist(next);
      return next;
    });
  },
  selectCanvasEdge: (id) => {
    set((state) => {
      const next = {
        ...state,
        selectedCanvasEdgeId: id,
        selectedCanvasNodeIds: [],
        selectedCanvasNodeId: undefined,
      };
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
            return {
              ...provider,
              ...patch,
              modelList: Array.from(new Set([...(provider.modelList ?? []), ...(patch.modelList ?? []), patch.model ?? provider.model])),
              status: patch.status ?? (connectionChanged ? 'idle' : provider.status ?? 'idle'),
              error:
                'error' in patch
                  ? patch.error
                  : patch.status === 'success' || patch.status === 'loading'
                    ? undefined
                    : connectionChanged
                      ? undefined
                      : provider.error,
              lastCheckedAt: patch.lastCheckedAt ?? (connectionChanged ? undefined : provider.lastCheckedAt),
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
