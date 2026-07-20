import { useCallback, type RefObject } from 'react';
import type { CanvasEdgeInput } from '../commands/graphCommands';
import {
  planMultiSelectionReferenceEdges,
  resolveMultiSelectionImageSources,
} from '../features/connection/multiSelectionConnection';
import type { CanvasEdgeData, CanvasNodeData } from '../../types';

interface UseWorkflowCanvasBatchConnectNodesOptions {
  nodesRef: RefObject<CanvasNodeData[]>;
  canvasEdges: CanvasEdgeData[];
  addCanvasEdges: (edges: CanvasEdgeInput[]) => CanvasEdgeData[];
}

export function useWorkflowCanvasBatchConnectNodes({
  nodesRef,
  canvasEdges,
  addCanvasEdges,
}: UseWorkflowCanvasBatchConnectNodesOptions) {
  return useCallback((sourceNodeIds: string[], targetOrId: CanvasNodeData | string) => {
    const target = typeof targetOrId === 'string'
      ? nodesRef.current.find((node) => node.id === targetOrId)
      : targetOrId;
    if (!target) {
      return {
        target: undefined,
        created: [] as CanvasEdgeData[],
        compatibleCount: 0,
        duplicateCount: 0,
        incompatibleCount: sourceNodeIds.length,
      };
    }

    const sources = resolveMultiSelectionImageSources(nodesRef.current, sourceNodeIds);
    const plan = planMultiSelectionReferenceEdges({
      sources,
      target,
      existingEdges: canvasEdges,
    });
    const created = plan.edges.length ? addCanvasEdges(plan.edges) : [];
    return {
      target,
      created,
      compatibleCount: plan.compatibleCount,
      duplicateCount: plan.duplicateCount,
      incompatibleCount: plan.incompatibleCount + Math.max(0, sourceNodeIds.length - sources.length),
    };
  }, [addCanvasEdges, canvasEdges, nodesRef]);
}
