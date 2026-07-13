import { useEffect, type RefObject } from 'react';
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
    options?: { persist?: boolean; syncRaster?: boolean },
  ) => void;
  beginInteraction: () => void;
  scheduleInteractionCommit: () => void;
}

export function useWorkflowCanvasWheelZoom({
  canvasRef,
  viewportRef,
  toCanvasScreen,
  zoomViewportAtScreenPoint,
  beginInteraction,
  scheduleInteractionCommit,
}: UseWorkflowCanvasWheelZoomOptions) {
  const handleWheelZoom = useStableEvent((event: WheelEvent) => {
    if (event.target && isInteractiveCanvasTarget(event.target)) {
      return;
    }
    event.preventDefault();
    const screenPoint = toCanvasScreen(event.clientX, event.clientY);
    const nextZoom = viewportRef.current.zoom * Math.exp(-normalizeWheelDelta(event) * WHEEL_ZOOM_INTENSITY);
    zoomViewportAtScreenPoint(nextZoom, screenPoint, { persist: false, syncRaster: true });
    beginInteraction();
    scheduleInteractionCommit();
  });

  useEffect(() => {
    const element = canvasRef.current;
    if (!element) {
      return undefined;
    }

    element.addEventListener('wheel', handleWheelZoom, { passive: false });
    return () => {
      element.removeEventListener('wheel', handleWheelZoom);
    };
  }, [canvasRef, handleWheelZoom]);

  return handleWheelZoom;
}
