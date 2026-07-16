import { useWorkflowStore } from '../store/workflowStore';
import type { WorkflowStore } from '../store/workflow/workflowStoreTypes';
import { useCanvasDataStore } from './canvasDataStore';
import { useCanvasInteractionStore } from './canvasInteractionStore';

function sameStringList(left: string[], right: string[]) {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

function projectGraph(state: WorkflowStore) {
  useCanvasDataStore.getState().setGraph({
    projectId: state.currentProjectId,
    nodes: state.canvasNodes,
    edges: state.canvasEdges,
  });
}

function projectSelection(state: WorkflowStore) {
  useCanvasInteractionStore.setState((current) => {
    if (
      sameStringList(current.selectedNodeIds, state.selectedCanvasNodeIds) &&
      current.selectedEdgeId === state.selectedCanvasEdgeId
    ) {
      return current;
    }
    return {
      selectedNodeIds: state.selectedCanvasNodeIds,
      selectedNodeIdSet: new Set(state.selectedCanvasNodeIds),
      selectedEdgeId: state.selectedCanvasEdgeId,
    };
  });
}

export function projectWorkflowStateToCanvasStores(state = useWorkflowStore.getState()) {
  projectGraph(state);
  projectSelection(state);
}

let stopProjection: (() => void) | undefined;

export function initializeCanvasStoreProjection() {
  if (stopProjection) return stopProjection;

  projectWorkflowStateToCanvasStores();
  const unsubscribe = useWorkflowStore.subscribe((state, previous) => {
    if (
      state.currentProjectId !== previous.currentProjectId ||
      state.canvasNodes !== previous.canvasNodes ||
      state.canvasEdges !== previous.canvasEdges
    ) {
      projectGraph(state);
    }
    if (
      state.selectedCanvasNodeIds !== previous.selectedCanvasNodeIds ||
      state.selectedCanvasEdgeId !== previous.selectedCanvasEdgeId
    ) {
      projectSelection(state);
    }
  });

  stopProjection = () => {
    unsubscribe();
    stopProjection = undefined;
  };
  return stopProjection;
}

initializeCanvasStoreProjection();

if (import.meta.hot) {
  import.meta.hot.dispose(() => stopProjection?.());
}
