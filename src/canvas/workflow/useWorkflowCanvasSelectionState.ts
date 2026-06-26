import { useMemo, type MutableRefObject } from 'react';
import { useCanvasInteractionStore } from '../../stores/canvasInteractionStore';
import { useLatestRef } from '../hooks/useStableCanvasValues';
import { useWorkflowCanvasDeferredSelection } from './useWorkflowCanvasDeferredSelection';

interface UseWorkflowCanvasSelectionStateOptions {
  interactionActiveRef: MutableRefObject<boolean>;
}

export function useWorkflowCanvasSelectionState({
  interactionActiveRef,
}: UseWorkflowCanvasSelectionStateOptions) {
  const selectedCanvasNodeIds = useCanvasInteractionStore((state) => state.selectedNodeIds);
  const selectedCanvasNodeIdSet = useMemo(() => new Set(selectedCanvasNodeIds), [selectedCanvasNodeIds]);
  const selectedCanvasEdgeId = useCanvasInteractionStore((state) => state.selectedEdgeId);
  const {
    deferredSelectedNodeIds,
    selectedNodeIdsRef: selectedCanvasNodeIdsRef,
    scheduleDeferredSelectionSync,
  } = useWorkflowCanvasDeferredSelection(selectedCanvasNodeIds, interactionActiveRef);
  const selectedCanvasEdgeIdRef = useLatestRef(selectedCanvasEdgeId);

  return {
    selectedCanvasNodeIds,
    selectedCanvasNodeIdSet,
    selectedCanvasEdgeId,
    selectedCanvasEdgeIdRef,
    deferredSelectedNodeIds,
    selectedCanvasNodeIdsRef,
    scheduleDeferredSelectionSync,
  };
}
