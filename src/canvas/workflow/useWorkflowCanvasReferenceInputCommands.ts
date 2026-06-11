import { useCallback } from 'react';
import { PORTS } from '../nodeRegistry';
import {
  compareReferenceInputEdges,
  referenceInputHandleForIndex,
} from '../referenceInputSlots';
import type { ToastMessage } from '../../store/toastStore';
import { useWorkflowStore } from '../../store/workflowStore';
import type {
  CanvasEdgeData,
  CanvasNodeData,
} from '../../types';

type PushToast = (toast: Omit<ToastMessage, 'id'>) => void;

interface UseWorkflowCanvasReferenceInputCommandsOptions {
  deleteCanvasEdge: (id: string) => void;
  setCanvasGraph: (nodes: CanvasNodeData[], edges: CanvasEdgeData[]) => void;
  selectCanvasNode: (id: string, mode?: 'replace' | 'toggle' | 'add') => void;
  pushToast: PushToast;
}

export function useWorkflowCanvasReferenceInputCommands({
  deleteCanvasEdge,
  setCanvasGraph,
  selectCanvasNode,
  pushToast,
}: UseWorkflowCanvasReferenceInputCommandsOptions) {
  const clearReferenceInputsForNode = useCallback((nodeId: string) => {
    const referenceEdges = useWorkflowStore.getState().canvasEdges.filter((edge) => (
      edge.toNodeId === nodeId && edge.toPortId === PORTS.generatorReferencesIn
    ));
    referenceEdges.forEach((edge) => deleteCanvasEdge(edge.id));
    return referenceEdges.length;
  }, [deleteCanvasEdge]);

  const reorderReferenceInputSlots = useCallback((nodeId: string, edgeIds: string[]) => {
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
  }, [pushToast, selectCanvasNode, setCanvasGraph]);

  return {
    clearReferenceInputsForNode,
    reorderReferenceInputSlots,
  };
}
