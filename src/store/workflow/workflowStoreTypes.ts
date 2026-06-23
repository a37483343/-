import type {
  CanvasEdgeData,
  CanvasEdgeHandle,
  CanvasGenerationHistoryItem,
  CanvasNodeData,
  CanvasNodeType,
  CanvasPoint,
  CanvasPrefs,
  CanvasViewport,
  DirectorConfig,
  ImageProviderConfig,
  ModelCallConfig,
  NodeRunStatus,
  RunLog,
  ShotRecord,
  VideoProviderConfig,
  WorkflowEdge,
  WorkflowNodeData,
  WorkflowNodeType,
} from '../../types';

export interface CanvasUndoSnapshot {
  canvasNodes: CanvasNodeData[];
  canvasEdges: CanvasEdgeData[];
  selectedCanvasNodeId?: string;
  selectedCanvasNodeIds: string[];
  selectedCanvasEdgeId?: string;
}

export interface CanvasMutationOptions {
  persist?: boolean;
  undo?: boolean;
}

export interface CanvasLogMutationOptions {
  persist?: boolean;
}

export interface CanvasNodeCreateInput {
  type: CanvasNodeType;
  position: CanvasPoint;
  patch?: Partial<CanvasNodeData>;
}

export type CanvasEdgeInput =
  Omit<CanvasEdgeData, 'id' | 'fromPortId' | 'toPortId'> &
  Partial<Pick<CanvasEdgeData, 'fromPortId' | 'toPortId'>>;

export interface PersistedWorkflowState {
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
  videoProviders: VideoProviderConfig[];
  activeVideoProviderId: string;
}

export interface WorkflowStore extends PersistedWorkflowState {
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
  updateVideoProvider: (id: string, patch: Partial<VideoProviderConfig>) => void;
  setActiveVideoProvider: (id: string) => void;
  addVideoProvider: (protocol?: VideoProviderConfig['protocol']) => string;
  deleteVideoProvider: (id: string) => boolean;
}

export type PersistableWorkflowState = PersistedWorkflowState & { currentProjectId?: string };

export interface PersistOptions {
  immediate?: boolean;
}

export type PersistedCanvasSnapshotSource = Pick<
  PersistedWorkflowState,
  'canvasNodes' | 'canvasEdges' | 'selectedCanvasNodeId' | 'selectedCanvasNodeIds' | 'selectedCanvasEdgeId'
>;

export type CanvasHistoryItem = CanvasGenerationHistoryItem;
