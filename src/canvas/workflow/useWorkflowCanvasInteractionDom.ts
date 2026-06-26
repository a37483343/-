import { useEffect, useLayoutEffect, useRef, type MutableRefObject, type RefObject } from 'react';
import { deferWorkflowPersistence } from '../../store/workflowStore';
import type { CanvasViewport } from '../../types';
import { setCanvasInteractionMode } from '../../stores/canvasInteractionModeStore';

interface UseWorkflowCanvasInteractionDomOptions {
  canvasRef: RefObject<HTMLDivElement | null>;
  viewportRef: RefObject<CanvasViewport>;
  interactionActiveRef: MutableRefObject<boolean>;
  panningActiveRef: MutableRefObject<boolean>;
  beginPanViewportSync: () => void;
  endPanViewportSync: () => void;
  commitViewportInteraction: (viewport: CanvasViewport) => void;
}

export function useWorkflowCanvasInteractionDom({
  canvasRef,
  viewportRef,
  interactionActiveRef,
  panningActiveRef,
  beginPanViewportSync,
  endPanViewportSync,
  commitViewportInteraction,
}: UseWorkflowCanvasInteractionDomOptions) {
  const interactionCommitTimerRef = useRef<number | null>(null);
  const capturedPointerIdRef = useRef<number | null>(null);

  useLayoutEffect(() => {
    canvasRef.current?.classList.toggle('is-interacting', interactionActiveRef.current);
    canvasRef.current?.classList.toggle('is-panning', panningActiveRef.current);
  });

  useEffect(() => () => {
    if (interactionCommitTimerRef.current !== null) {
      window.clearTimeout(interactionCommitTimerRef.current);
    }
  }, []);

  function applyInteractionDomState(active: boolean, panning = false) {
    interactionActiveRef.current = active;
    panningActiveRef.current = panning;
    canvasRef.current?.classList.toggle('is-interacting', active);
    canvasRef.current?.classList.toggle('is-panning', panning);
    setCanvasInteractionMode(panning ? 'pan' : active ? 'interacting' : 'idle');
    if (panning) {
      beginPanViewportSync();
    } else if (!active) {
      endPanViewportSync();
    }
  }

  function beginInteraction() {
    deferWorkflowPersistence();
    if (interactionCommitTimerRef.current !== null) {
      window.clearTimeout(interactionCommitTimerRef.current);
      interactionCommitTimerRef.current = null;
    }
    applyInteractionDomState(true, panningActiveRef.current);
  }

  function scheduleInteractionCommit(delay = 140) {
    if (interactionCommitTimerRef.current !== null) {
      window.clearTimeout(interactionCommitTimerRef.current);
    }
    interactionCommitTimerRef.current = window.setTimeout(() => {
      interactionCommitTimerRef.current = null;
      const nextViewport = viewportRef.current;
      applyInteractionDomState(false);
      commitViewportInteraction(nextViewport);
    }, delay);
  }

  function capturePointer(pointerId: number) {
    try {
      if (!canvasRef.current?.hasPointerCapture(pointerId)) {
        canvasRef.current?.setPointerCapture(pointerId);
      }
      capturedPointerIdRef.current = pointerId;
    } catch {
      capturedPointerIdRef.current = pointerId;
    }
  }

  function releasePointer(pointerId: number) {
    try {
      if (canvasRef.current?.hasPointerCapture(pointerId)) {
        canvasRef.current.releasePointerCapture(pointerId);
      }
    } catch {
      // Pointer capture may already be released after a browser-level cancel.
    }
    if (capturedPointerIdRef.current === pointerId) {
      capturedPointerIdRef.current = null;
    }
  }

  function focusCanvas() {
    canvasRef.current?.focus({ preventScroll: true });
  }

  function setNodeDraggingDomState(active: boolean) {
    canvasRef.current?.classList.toggle('is-node-dragging', active);
  }

  function setSelectingDomState(active: boolean) {
    canvasRef.current?.classList.toggle('is-selecting', active);
  }

  return {
    applyInteractionDomState,
    beginInteraction,
    scheduleInteractionCommit,
    capturePointer,
    releasePointer,
    focusCanvas,
    setNodeDraggingDomState,
    setSelectingDomState,
  };
}
