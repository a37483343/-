import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import { sameStringList, useLatestRef } from '../hooks/useStableCanvasValues';

export function useWorkflowCanvasDeferredSelection(
  selectedNodeIds: string[],
  interactionActiveRef: MutableRefObject<boolean>,
) {
  const [deferredSelectedNodeIds, setDeferredSelectedNodeIds] = useState(() => selectedNodeIds);
  const selectedNodeIdsRef = useLatestRef(selectedNodeIds);
  const deferredSelectionFrameRef = useRef<number | null>(null);

  function flushDeferredSelectionToLatest() {
    setDeferredSelectedNodeIds((current) => (
      sameStringList(current, selectedNodeIdsRef.current) ? current : selectedNodeIdsRef.current
    ));
  }

  function scheduleDeferredSelectionSync() {
    if (typeof window === 'undefined') {
      flushDeferredSelectionToLatest();
      return;
    }
    if (deferredSelectionFrameRef.current !== null) {
      window.cancelAnimationFrame(deferredSelectionFrameRef.current);
      deferredSelectionFrameRef.current = null;
    }
    deferredSelectionFrameRef.current = window.requestAnimationFrame(() => {
      deferredSelectionFrameRef.current = null;
      flushDeferredSelectionToLatest();
    });
  }

  useEffect(() => {
    if (deferredSelectionFrameRef.current !== null) {
      window.cancelAnimationFrame(deferredSelectionFrameRef.current);
      deferredSelectionFrameRef.current = null;
    }

    if (interactionActiveRef.current) {
      return undefined;
    }

    scheduleDeferredSelectionSync();

    return () => {
      if (deferredSelectionFrameRef.current !== null) {
        window.cancelAnimationFrame(deferredSelectionFrameRef.current);
        deferredSelectionFrameRef.current = null;
      }
    };
  }, [selectedNodeIds]);

  return {
    deferredSelectedNodeIds,
    selectedNodeIdsRef,
    scheduleDeferredSelectionSync,
  };
}
