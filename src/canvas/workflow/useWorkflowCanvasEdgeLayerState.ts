import { useCallback, useMemo } from 'react';
import type { CanvasRect } from '../features/viewport/viewportGeometry';
import { edgeWorldRect, rectsIntersect } from '../features/viewport/viewportGeometry';
import type { ReferenceInputSlot } from '../referenceInputSlots';
import type {
  CanvasEdgeData,
  CanvasEdgeHandle,
  CanvasNodeData,
  CanvasViewport,
} from '../../types';
import { CANVAS_EDGE_CULLING_PADDING } from './workflowCanvasConstants';
import { isCompactGeneratorConfigPresentation } from '../render/canvasNodeGeometry';
import { nodeHandlePoint } from './workflowCanvasGeometry';

interface UseWorkflowCanvasEdgeLayerStateOptions {
  canvasEdges: CanvasEdgeData[];
  nodeById: Map<string, CanvasNodeData>;
  inputReferenceSlotsByNodeId: Map<string, ReferenceInputSlot[]>;
  cullingEnabled: boolean;
  cullingRect: CanvasRect;
  cullingViewport: CanvasViewport;
  visibleCanvasNodeIds: Set<string>;
  selectedCanvasNodeIds: string[];
  selectedCanvasEdgeId?: string;
  edgeCutActionEdgeId?: string;
}

export function useWorkflowCanvasEdgeLayerState({
  canvasEdges,
  nodeById,
  inputReferenceSlotsByNodeId,
  cullingEnabled,
  cullingRect,
  cullingViewport,
  visibleCanvasNodeIds,
  selectedCanvasNodeIds,
  selectedCanvasEdgeId,
  edgeCutActionEdgeId,
}: UseWorkflowCanvasEdgeLayerStateOptions) {
  const referenceInputSlotCountByNodeId = useMemo(() => {
    const counts = new Map<string, number>();
    inputReferenceSlotsByNodeId.forEach((slots, nodeId) => {
      counts.set(nodeId, slots.length);
    });
    return counts;
  }, [inputReferenceSlotsByNodeId]);

  const selectedCanvasNodeIdSet = useMemo(
    () => new Set(selectedCanvasNodeIds),
    [selectedCanvasNodeIds],
  );

  const nodeHandlePointForEdge = useCallback((node: CanvasNodeData, handle: CanvasEdgeHandle) => (
    nodeHandlePoint(node, handle, referenceInputSlotCountByNodeId.get(node.id), {
      compactGeneratorConfig: isCompactGeneratorConfigPresentation(
        node,
        selectedCanvasNodeIdSet.has(node.id),
      ),
    })
  ), [referenceInputSlotCountByNodeId, selectedCanvasNodeIdSet]);

  const renderableCanvasEdges = useMemo(
    () => canvasEdges.filter((edge) => nodeById.has(edge.fromNodeId) && nodeById.has(edge.toNodeId)),
    [canvasEdges, nodeById],
  );

  const visibleCanvasEdges = useMemo(() => {
    if (!cullingEnabled) {
      return renderableCanvasEdges;
    }
    return renderableCanvasEdges.filter((edge) => {
      if (edge.id === selectedCanvasEdgeId || edge.id === edgeCutActionEdgeId) {
        return true;
      }
      if (visibleCanvasNodeIds.has(edge.fromNodeId) || visibleCanvasNodeIds.has(edge.toNodeId)) {
        return true;
      }
      const from = nodeById.get(edge.fromNodeId);
      const to = nodeById.get(edge.toNodeId);
      if (!from || !to) {
        return false;
      }
      return rectsIntersect(
        edgeWorldRect(
          nodeHandlePointForEdge(from, edge.fromHandle),
          nodeHandlePointForEdge(to, edge.toHandle),
          CANVAS_EDGE_CULLING_PADDING / cullingViewport.zoom,
        ),
        cullingRect,
      );
    });
  }, [
    cullingEnabled,
    cullingRect,
    cullingViewport.zoom,
    edgeCutActionEdgeId,
    nodeById,
    nodeHandlePointForEdge,
    renderableCanvasEdges,
    selectedCanvasEdgeId,
    visibleCanvasNodeIds,
  ]);

  const visibleEdgeIds = useMemo(
    () => visibleCanvasEdges.map((edge) => edge.id),
    [visibleCanvasEdges],
  );

  return {
    nodeHandlePointForEdge,
    renderableCanvasEdges,
    visibleCanvasEdges,
    visibleEdgeIds,
  };
}
