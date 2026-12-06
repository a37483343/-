import type {
  CanvasEdgeData,
  CanvasGenerationHistoryItem,
  CanvasNodeData,
  CanvasNodeType,
  CanvasPoint,
  CanvasPrefs,
  CanvasViewport,
  ImageProviderConfig,
  RunLog,
  VideoProviderConfig,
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
  schemaVersion: number;
  viewport: CanvasViewport;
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
  currentCanvasId?: string;
  canvasUndoStack: CanvasUndoSnapshot[];
  canvasRedoStack: CanvasUndoSnapshot[];
  loadProject: (projectId: string) => void;
  loadCanvas: (projectId: string, canvasId: string) => void;
  resetForProject: (projectId: string) => void;
  resetForCanvas: (projectId: string, canvasId: string) => void;
  clearProject: () => void;
  setViewport: (viewport: CanvasViewport, options?: { persist?: boolean }) => void;
  commitViewport: (viewport: CanvasViewport) => void;
  addLog: (log: RunLog, options?: CanvasLogMutationOptions) => void;
  clearLogs: () => void;
  resetViewport: () => void;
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
  redoCanvas: () => boolean;
  updateCanvasPrefs: (patch: Partial<CanvasPrefs>) => void;
  updateImageProvider: (id: string, patch: Partial<ImageProviderConfig>) => void;
  setActiveImageProvider: (id: string) => void;
  addImageProvider: (type?: ImageProviderConfig['type']) => string;
  deleteImageProvider: (id: string) => boolean;
  updateVideoProvider: (id: string, patch: Partial<VideoProviderConfig>) => void;
  setActiveVideoProvider: (id: string) => void;
  addVideoProvider: (protocol?: VideoProviderConfig['protocol']) => string;
  deleteVideoProvider: (id: string) => boolean;
}

export type PersistableWorkflowState = PersistedWorkflowState & {
  currentProjectId?: string;
  currentCanvasId?: string;
};

export interface PersistOptions {
  immediate?: boolean;
}

export type PersistedCanvasSnapshotSource = Pick<
  PersistedWorkflowState,
  'canvasNodes' | 'canvasEdges' | 'selectedCanvasNodeId' | 'selectedCanvasNodeIds' | 'selectedCanvasEdgeId'
>;

export type CanvasHistoryItem = CanvasGenerationHistoryItem;
