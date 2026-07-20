import { useCallback, useEffect, useLayoutEffect, useRef, type MutableRefObject, type RefObject } from 'react';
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
  const marqueeSelectionActiveRef = useRef(false);
  const selectionInteractionActiveRef = useRef(false);
  const viewportZoomInteractionActiveRef = useRef(false);
  const nodeDraggingActiveRef = useRef(false);
  const nodeDragSettleFrameRef = useRef<number | null>(null);
  const nodeDragSettleReleaseFrameRef = useRef<number | null>(null);
  const pausedVideoElementsRef = useRef(new Set<HTMLVideoElement>());

  useLayoutEffect(() => {
    canvasRef.current?.classList.toggle(
      'is-interacting',
      interactionActiveRef.current &&
        !selectionInteractionActiveRef.current &&
        !viewportZoomInteractionActiveRef.current &&
        !panningActiveRef.current &&
        !nodeDraggingActiveRef.current,
    );
    canvasRef.current?.classList.remove('is-panning');
    canvasRef.current?.classList.toggle('is-viewport-panning', panningActiveRef.current);
    canvasRef.current?.classList.toggle('is-selecting', selectionInteractionActiveRef.current);
    canvasRef.current?.classList.toggle('has-marquee-selection', marqueeSelectionActiveRef.current);
  });

  useEffect(() => () => {
    if (interactionCommitTimerRef.current !== null) {
      window.clearTimeout(interactionCommitTimerRef.current);
    }
    if (nodeDragSettleFrameRef.current !== null) {
      window.cancelAnimationFrame(nodeDragSettleFrameRef.current);
    }
    if (nodeDragSettleReleaseFrameRef.current !== null) {
      window.cancelAnimationFrame(nodeDragSettleReleaseFrameRef.current);
    }
    canvasRef.current
      ?.querySelector('.canvas-multi-selection-connector')
      ?.classList.remove('is-node-drag-settling');
    pausedVideoElementsRef.current.clear();
  }, []);

  function setNodeDragLayerState(active: boolean) {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    canvas.querySelector('.canvas-multi-selection-connector')?.classList.toggle('is-node-dragging', active);
  }

  function cancelNodeDragSettling() {
    if (nodeDragSettleFrameRef.current !== null) {
      window.cancelAnimationFrame(nodeDragSettleFrameRef.current);
      nodeDragSettleFrameRef.current = null;
    }
    if (nodeDragSettleReleaseFrameRef.current !== null) {
      window.cancelAnimationFrame(nodeDragSettleReleaseFrameRef.current);
      nodeDragSettleReleaseFrameRef.current = null;
    }
    canvasRef.current
      ?.querySelector('.canvas-multi-selection-connector')
      ?.classList.remove('is-node-drag-settling');
  }

  function pauseCanvasMedia() {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    canvas.querySelectorAll<HTMLVideoElement>('video.free-video-preview').forEach((video) => {
      if (!video.paused && !video.ended) {
        pausedVideoElementsRef.current.add(video);
        video.pause();
      }
    });
  }

  function resumeCanvasMedia() {
    const pausedVideos = Array.from(pausedVideoElementsRef.current);
    pausedVideoElementsRef.current.clear();
    pausedVideos.forEach((video) => {
      if (video.isConnected && video.paused && !video.ended) {
        void video.play().catch(() => undefined);
      }
    });
  }

  function applyInteractionDomState(active: boolean, panning = false) {
    const wasActive = interactionActiveRef.current;
    selectionInteractionActiveRef.current = false;
    viewportZoomInteractionActiveRef.current = false;
    interactionActiveRef.current = active;
    panningActiveRef.current = panning;
    canvasRef.current?.classList.remove('is-selecting');
    canvasRef.current?.classList.remove('is-viewport-zooming', 'is-viewport-panning', 'is-panning');
    canvasRef.current?.classList.toggle('is-interacting', active && !panning);
    canvasRef.current?.classList.toggle('is-viewport-panning', panning);
    setCanvasInteractionMode(panning ? 'pan' : active ? 'interacting' : 'idle');
    if (active && !wasActive) {
      pauseCanvasMedia();
    } else if (!active && wasActive) {
      resumeCanvasMedia();
    }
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

  function beginNodeDragInteraction() {
    cancelNodeDragSettling();
    deferWorkflowPersistence();
    if (interactionCommitTimerRef.current !== null) {
      window.clearTimeout(interactionCommitTimerRef.current);
      interactionCommitTimerRef.current = null;
    }
    const wasActive = interactionActiveRef.current;
    const wasPanning = panningActiveRef.current;
    selectionInteractionActiveRef.current = false;
    viewportZoomInteractionActiveRef.current = false;
    nodeDraggingActiveRef.current = true;
    interactionActiveRef.current = true;
    panningActiveRef.current = false;
    canvasRef.current?.classList.remove(
      'is-interacting',
      'is-panning',
      'is-viewport-panning',
      'is-viewport-zooming',
      'is-selecting',
    );
    setNodeDragLayerState(true);
    setCanvasInteractionMode('interacting');
    if (!wasActive) {
      pauseCanvasMedia();
    }
    if (wasPanning) {
      endPanViewportSync();
    }
  }

  function beginViewportPanInteraction() {
    deferWorkflowPersistence();
    if (interactionCommitTimerRef.current !== null) {
      window.clearTimeout(interactionCommitTimerRef.current);
      interactionCommitTimerRef.current = null;
    }
    const wasActive = interactionActiveRef.current;
    selectionInteractionActiveRef.current = false;
    viewportZoomInteractionActiveRef.current = false;
    nodeDraggingActiveRef.current = false;
    interactionActiveRef.current = true;
    panningActiveRef.current = true;
    canvasRef.current?.classList.remove(
      'is-interacting',
      'is-panning',
      'is-viewport-zooming',
      'is-selecting',
    );
    canvasRef.current?.classList.add('is-viewport-panning');
    setCanvasInteractionMode('pan');
    if (!wasActive) {
      pauseCanvasMedia();
    }
    beginPanViewportSync();
  }

  function beginViewportZoomInteraction() {
    if (viewportZoomInteractionActiveRef.current) {
      if (interactionCommitTimerRef.current !== null) {
        window.clearTimeout(interactionCommitTimerRef.current);
        interactionCommitTimerRef.current = null;
      }
      return;
    }
    deferWorkflowPersistence();
    if (interactionCommitTimerRef.current !== null) {
      window.clearTimeout(interactionCommitTimerRef.current);
      interactionCommitTimerRef.current = null;
    }
    const wasActive = interactionActiveRef.current;
    const wasPanning = panningActiveRef.current;
    selectionInteractionActiveRef.current = false;
    viewportZoomInteractionActiveRef.current = true;
    interactionActiveRef.current = true;
    panningActiveRef.current = false;
    canvasRef.current?.classList.remove('is-interacting', 'is-panning', 'is-viewport-panning', 'is-selecting');
    canvasRef.current?.classList.add('is-viewport-zooming');
    setCanvasInteractionMode('interacting');
    if (!wasActive) {
      pauseCanvasMedia();
    }
    if (wasPanning) {
      endPanViewportSync();
    }
  }

  function beginSelectionInteraction() {
    deferWorkflowPersistence();
    if (interactionCommitTimerRef.current !== null) {
      window.clearTimeout(interactionCommitTimerRef.current);
      interactionCommitTimerRef.current = null;
    }
    if (!interactionActiveRef.current) {
      pauseCanvasMedia();
    }
    selectionInteractionActiveRef.current = true;
    viewportZoomInteractionActiveRef.current = false;
    interactionActiveRef.current = true;
    panningActiveRef.current = false;
    canvasRef.current?.classList.remove(
      'is-interacting',
      'is-panning',
      'is-viewport-panning',
      'is-viewport-zooming',
    );
    canvasRef.current?.classList.add('is-selecting');
    endPanViewportSync();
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
    const wasActive = nodeDraggingActiveRef.current;
    nodeDraggingActiveRef.current = active;
    if (active) {
      cancelNodeDragSettling();
      setNodeDragLayerState(true);
      canvasRef.current?.classList.remove('is-interacting');
      return;
    }
    setNodeDragLayerState(false);
    if (!wasActive) {
      return;
    }
    canvasRef.current
      ?.querySelector('.canvas-multi-selection-connector')
      ?.classList.add('is-node-drag-settling');
    nodeDragSettleFrameRef.current = window.requestAnimationFrame(() => {
      nodeDragSettleFrameRef.current = null;
      nodeDragSettleReleaseFrameRef.current = window.requestAnimationFrame(() => {
        nodeDragSettleReleaseFrameRef.current = null;
        canvasRef.current
          ?.querySelector('.canvas-multi-selection-connector')
          ?.classList.remove('is-node-drag-settling');
      });
    });
  }

  function setSelectingDomState(active: boolean) {
    selectionInteractionActiveRef.current = active;
    canvasRef.current?.classList.toggle('is-selecting', active);
  }

  const setMarqueeSelectionDomState = useCallback((active: boolean) => {
    marqueeSelectionActiveRef.current = active;
    canvasRef.current?.classList.toggle('has-marquee-selection', active);
  }, [canvasRef]);

  return {
    applyInteractionDomState,
    beginInteraction,
    beginNodeDragInteraction,
    beginViewportPanInteraction,
    beginViewportZoomInteraction,
    beginSelectionInteraction,
    scheduleInteractionCommit,
    capturePointer,
    releasePointer,
    focusCanvas,
    setNodeDraggingDomState,
    setSelectingDomState,
    setMarqueeSelectionDomState,
  };
}
