import { getProviderRuntimeSnapshot, type ProviderRuntimeScope } from '../../providers';
import { useToastStore } from '../../store/toastStore';
import { useWorkflowStore } from '../../store/workflowStore';
import type { CanvasExecutionContext, CanvasRunCancellation } from '../runtime';

export function createStoreBackedCanvasRunContext(
  cancellation?: CanvasRunCancellation,
  providerScope: ProviderRuntimeScope = 'canvas',
): CanvasExecutionContext {
  const workflow = useWorkflowStore.getState();
  const providers = getProviderRuntimeSnapshot(providerScope);
  const toast = useToastStore.getState();

  return {
    projectId: workflow.currentProjectId,
    runId: cancellation?.runId,
    signal: cancellation?.signal,
    nodes: workflow.canvasNodes,
    edges: workflow.canvasEdges,
    textProviders: providers.textProviders,
    imageProviders: providers.imageProviders,
    videoProviders: providers.videoProviders,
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
