import { useEffect, useRef, type RefObject } from 'react';
import { isInteractiveCanvasTarget } from '../features/interaction/canvasInteractionTargets';
import { normalizeWheelDelta } from '../features/viewport/viewportGeometry';
import { useStableEvent } from '../hooks/useStableCanvasValues';
import type { CanvasPoint, CanvasViewport } from '../../types';
import { WHEEL_ZOOM_INTENSITY } from './workflowCanvasConstants';

interface UseWorkflowCanvasWheelZoomOptions {
  canvasRef: RefObject<HTMLDivElement | null>;
  viewportRef: RefObject<CanvasViewport>;
  toCanvasScreen: (clientX: number, clientY: number) => CanvasPoint;
  zoomViewportAtScreenPoint: (
    nextZoom: number,
    screenPoint: CanvasPoint,
    options?: { persist?: boolean; syncRaster?: boolean; syncGrid?: boolean },
  ) => void;
  beginViewportZoomInteraction: () => void;
  scheduleInteractionCommit: (delay?: number) => void;
}

export function useWorkflowCanvasWheelZoom({
  canvasRef,
  viewportRef,
  toCanvasScreen,
  zoomViewportAtScreenPoint,
  beginViewportZoomInteraction,
  scheduleInteractionCommit,
}: UseWorkflowCanvasWheelZoomOptions) {
  const frameRef = useRef<number | null>(null);
  const pendingRef = useRef<{ delta: number; screenPoint: CanvasPoint } | null>(null);

  const flushWheelZoom = useStableEvent(() => {
    frameRef.current = null;
    const pending = pendingRef.current;
    pendingRef.current = null;
    if (!pending) {
      return;
    }
    const nextZoom = viewportRef.current.zoom * Math.exp(-pending.delta * WHEEL_ZOOM_INTENSITY);
    zoomViewportAtScreenPoint(nextZoom, pending.screenPoint, {
      persist: false,
      syncRaster: true,
      syncGrid: false,
    });
  });

  const handleWheelZoom = useStableEvent((event: WheelEvent) => {
    if (event.target && isInteractiveCanvasTarget(event.target)) {
      return;
    }
    event.preventDefault();
    const screenPoint = toCanvasScreen(event.clientX, event.clientY);
    const normalizedDelta = normalizeWheelDelta(event);
    pendingRef.current = {
      delta: (pendingRef.current?.delta ?? 0) + normalizedDelta,
      screenPoint,
    };
    if (frameRef.current === null) {
      frameRef.current = window.requestAnimationFrame(flushWheelZoom);
      beginViewportZoomInteraction();
      scheduleInteractionCommit(220);
    }
  });

  useEffect(() => {
    const element = canvasRef.current;
    if (!element) {
      return undefined;
    }

    element.addEventListener('wheel', handleWheelZoom, { passive: false });
    return () => {
      element.removeEventListener('wheel', handleWheelZoom);
      if (frameRef.current !== null) {
        window.cancelAnimationFrame(frameRef.current);
        frameRef.current = null;
      }
      pendingRef.current = null;
    };
  }, [canvasRef, flushWheelZoom, handleWheelZoom]);

  return handleWheelZoom;
}
