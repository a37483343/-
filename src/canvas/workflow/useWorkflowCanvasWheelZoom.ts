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
  applyViewport?: (
    viewport: CanvasViewport,
    options?: { persist?: boolean; syncRaster?: boolean; syncGrid?: boolean },
  ) => void;
  beginViewportZoomInteraction: () => void;
  beginViewportPanInteraction?: () => void;
  scheduleInteractionCommit: (delay?: number) => void;
}

export function useWorkflowCanvasWheelZoom({
  canvasRef,
  viewportRef,
  toCanvasScreen,
  zoomViewportAtScreenPoint,
  applyViewport,
  beginViewportZoomInteraction,
  beginViewportPanInteraction,
  scheduleInteractionCommit,
}: UseWorkflowCanvasWheelZoomOptions) {
  const zoomFrameRef = useRef<number | null>(null);
  const panFrameRef = useRef<number | null>(null);
  const pendingZoomRef = useRef<{ delta: number; screenPoint: CanvasPoint } | null>(null);
  const pendingPanRef = useRef<{ deltaX: number; deltaY: number } | null>(null);

  const flushWheelZoom = useStableEvent(() => {
    zoomFrameRef.current = null;
    const pending = pendingZoomRef.current;
    pendingZoomRef.current = null;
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

  const flushWheelPan = useStableEvent(() => {
    panFrameRef.current = null;
    const pending = pendingPanRef.current;
    pendingPanRef.current = null;
    if (!pending || !applyViewport) {
      return;
    }
    const current = viewportRef.current;
    const nextViewport: CanvasViewport = {
      ...current,
      x: Math.round(current.x - pending.deltaX),
      y: Math.round(current.y - pending.deltaY),
    };
    applyViewport(nextViewport, {
      persist: false,
      syncRaster: true,
      syncGrid: false,
    });
  });

  const handleWheel = useStableEvent((event: WheelEvent) => {
    if (event.target && isInteractiveCanvasTarget(event.target)) {
      return;
    }
    event.preventDefault();

    const isPinchOrCtrl = event.ctrlKey || event.metaKey;
    const screenPoint = toCanvasScreen(event.clientX, event.clientY);

    // Trackpad Pinch-to-zoom OR Ctrl + Wheel -> Zoom centered on cursor
    if (isPinchOrCtrl || !applyViewport) {
      const normalizedDelta = normalizeWheelDelta(event);
      pendingZoomRef.current = {
        delta: (pendingZoomRef.current?.delta ?? 0) + normalizedDelta,
        screenPoint,
      };
      if (zoomFrameRef.current === null) {
        zoomFrameRef.current = window.requestAnimationFrame(flushWheelZoom);
        beginViewportZoomInteraction();
        scheduleInteractionCommit(220);
      }
      return;
    }

    // Trackpad Two-Finger Pan OR Shift + Wheel Horizontal Pan OR Standard Scroll Pan
    const rawDeltaX = event.shiftKey ? event.deltaY : event.deltaX;
    const rawDeltaY = event.shiftKey ? 0 : event.deltaY;

    pendingPanRef.current = {
      deltaX: (pendingPanRef.current?.deltaX ?? 0) + rawDeltaX,
      deltaY: (pendingPanRef.current?.deltaY ?? 0) + rawDeltaY,
    };

    if (panFrameRef.current === null) {
      panFrameRef.current = window.requestAnimationFrame(flushWheelPan);
      beginViewportPanInteraction?.();
      scheduleInteractionCommit(180);
    }
  });

  useEffect(() => {
    const element = canvasRef.current;
    if (!element) {
      return undefined;
    }

    element.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      element.removeEventListener('wheel', handleWheel);
      if (zoomFrameRef.current !== null) {
        window.cancelAnimationFrame(zoomFrameRef.current);
        zoomFrameRef.current = null;
      }
      if (panFrameRef.current !== null) {
        window.cancelAnimationFrame(panFrameRef.current);
        panFrameRef.current = null;
      }
      pendingZoomRef.current = null;
      pendingPanRef.current = null;
    };
  }, [canvasRef, flushWheelPan, flushWheelZoom, handleWheel]);

  return handleWheel;
}
