import type { CanvasEdgeData } from '../../types';
import { MAX_CANVAS_UNDO_HISTORY } from './workflowDefaults';
import type {
  CanvasUndoSnapshot,
  PersistedCanvasSnapshotSource,
  WorkflowStore,
} from './workflowStoreTypes';

export function captureCanvasUndoSnapshot(state: PersistedCanvasSnapshotSource): CanvasUndoSnapshot {
  return {
    canvasNodes: [...state.canvasNodes],
    canvasEdges: [...state.canvasEdges],
    selectedCanvasNodeId: state.selectedCanvasNodeId,
    selectedCanvasNodeIds: [...state.selectedCanvasNodeIds],
    selectedCanvasEdgeId: state.selectedCanvasEdgeId,
  };
}

export function pushCanvasUndoSnapshot(state: Pick<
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

export function canvasEdgeKey(edge: Pick<CanvasEdgeData, 'fromNodeId' | 'toNodeId' | 'fromPortId' | 'toPortId' | 'type'>) {
  return [
    edge.fromNodeId,
    edge.toNodeId,
    edge.fromPortId,
    edge.toPortId,
    edge.type,
  ].join('::');
}

export function sameStringList(left: string[], right: string[]) {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}
