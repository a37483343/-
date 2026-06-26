import { useCallback } from 'react';
import { PORTS } from '../nodeRegistry';
import {
  edgeTypeForInputPort,
  nextReferenceInputHandleForNode,
} from '../features/connection/connectionTargets';
import {
  isReferenceInputHandle,
} from '../referenceInputSlots';
import {
  compatibleInputPortForTarget,
} from './workflowCanvasGeometry';
import type { CanvasEdgeData, CanvasEdgeHandle, CanvasNodeData } from '../../types';

interface UseWorkflowCanvasConnectNodesOptions {
  canvasEdges: CanvasEdgeData[];
  addCanvasEdge: (edge: {
    fromNodeId: string;
    fromHandle: CanvasEdgeHandle;
    fromPortId: string;
    toNodeId: string;
    toHandle: CanvasEdgeHandle;
    toPortId: string;
    type: ReturnType<typeof edgeTypeForInputPort>;
  }) => CanvasEdgeData | undefined;
}

export function useWorkflowCanvasConnectNodes({
  canvasEdges,
  addCanvasEdge,
}: UseWorkflowCanvasConnectNodesOptions) {
  return useCallback((
    fromNode: CanvasNodeData,
    fromHandle: CanvasEdgeHandle,
    fromPortId: string,
    toNode: CanvasNodeData,
    requestedToHandle?: CanvasEdgeHandle,
  ) => {
    const toPortId = compatibleInputPortForTarget(fromNode, fromPortId, toNode);
    if (!toPortId) {
      return undefined;
    }
    const toHandle = toPortId === PORTS.generatorReferencesIn
      ? requestedToHandle && isReferenceInputHandle(requestedToHandle)
        ? requestedToHandle
        : nextReferenceInputHandleForNode(canvasEdges, toNode.id)
      : 'input';
    return addCanvasEdge({
      fromNodeId: fromNode.id,
      fromHandle,
      fromPortId,
      toNodeId: toNode.id,
      toHandle,
      toPortId,
      type: edgeTypeForInputPort(toPortId),
    });
  }, [addCanvasEdge, canvasEdges]);
}
