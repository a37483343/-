import { useApiStore } from '../../store/apiStore';
import { useToastStore } from '../../store/toastStore';
import { useWorkflowStore } from '../../store/workflowStore';
import type { CanvasExecutionContext, CanvasRunCancellation } from '../runtime';

export function createStoreBackedCanvasRunContext(
  cancellation?: CanvasRunCancellation,
): CanvasExecutionContext {
  const workflow = useWorkflowStore.getState();
  const api = useApiStore.getState();
  const toast = useToastStore.getState();

  return {
    projectId: workflow.currentProjectId,
    runId: cancellation?.runId,
    signal: cancellation?.signal,
    nodes: workflow.canvasNodes,
    edges: workflow.canvasEdges,
    textProviders: api.providers,
    imageProviders: workflow.imageProviders,
    videoProviders: workflow.videoProviders,
    isCancelled: cancellation?.isCancelled,
    throwIfCancelled: cancellation?.throwIfCancelled,
    updateNode: (id, patch) => workflow.updateCanvasNode(id, patch, {
      undo: false,
      persist: patch.status === 'running' ? false : undefined,
    }),
    addNode: (type, position, patch) => workflow.addCanvasNode(type, position, patch, { undo: false, persist: false }),
    addNodes: (nodes) => workflow.addCanvasNodesBatch(nodes, { undo: false, persist: false }),
    addEdge: (edge) => workflow.addCanvasEdge(edge, { undo: false, persist: false }),
    addEdges: (edges) => workflow.addCanvasEdgesBatch(edges, { undo: false, persist: false }),
    addLog: (log) => workflow.addLog(log, { persist: false }),
    pushToast: toast.pushToast,
  };
}
