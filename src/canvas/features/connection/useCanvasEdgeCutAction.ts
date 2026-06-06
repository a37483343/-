import type { MouseEvent } from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CanvasPoint, CanvasViewport } from '../../../types';
import { screenToWorld } from '../viewport/viewportGeometry';

export interface CanvasEdgeCutAction {
  edgeId: string;
  world: CanvasPoint;
}

interface ElementRef<T extends HTMLElement> {
  current: T | null;
}

interface ValueRef<T> {
  current: T;
}

interface UseCanvasEdgeCutActionOptions {
  canvasRef: ElementRef<HTMLElement>;
  viewportRef: ValueRef<CanvasViewport>;
  selectedEdgeIdRef: ValueRef<string | undefined>;
  deleteCanvasEdge: (edgeId: string) => void;
  selectCanvasEdge: (edgeId?: string) => void;
  setHoveredEdgeId: (edgeId?: string) => void;
  hideDelayMs?: number;
}

export function useCanvasEdgeCutAction({
  canvasRef,
  viewportRef,
  selectedEdgeIdRef,
  deleteCanvasEdge,
  selectCanvasEdge,
  setHoveredEdgeId,
  hideDelayMs = 360,
}: UseCanvasEdgeCutActionOptions) {
  const [edgeCutAction, setEdgeCutAction] = useState<CanvasEdgeCutAction | null>(null);
  const edgeCutActionRef = useRef<CanvasEdgeCutAction | null>(null);
  const edgeCutHideTimerRef = useRef<number | null>(null);

  edgeCutActionRef.current = edgeCutAction;

  const clearEdgeCutHideTimer = useCallback(() => {
    if (edgeCutHideTimerRef.current !== null) {
      window.clearTimeout(edgeCutHideTimerRef.current);
      edgeCutHideTimerRef.current = null;
    }
  }, []);

  const hideEdgeCutAction = useCallback(() => {
    clearEdgeCutHideTimer();
    setHoveredEdgeId(undefined);
    setEdgeCutAction(null);
  }, [clearEdgeCutHideTimer, setHoveredEdgeId]);

  const showEdgeCutAction = useCallback((edgeId: string, event: MouseEvent<SVGPathElement>) => {
    clearEdgeCutHideTimer();
    setHoveredEdgeId(edgeId);
    if (edgeCutActionRef.current?.edgeId === edgeId) {
      return;
    }

    const rect = canvasRef.current?.getBoundingClientRect();
    setEdgeCutAction({
      edgeId,
      world: screenToWorld(
        {
          x: event.clientX - (rect?.left ?? 0),
          y: event.clientY - (rect?.top ?? 0),
        },
        viewportRef.current,
      ),
    });
  }, [canvasRef, clearEdgeCutHideTimer, setHoveredEdgeId, viewportRef]);

  const scheduleHideEdgeCutAction = useCallback(() => {
    clearEdgeCutHideTimer();
    edgeCutHideTimerRef.current = window.setTimeout(() => {
      edgeCutHideTimerRef.current = null;
      setHoveredEdgeId(undefined);
      setEdgeCutAction(null);
    }, hideDelayMs);
  }, [clearEdgeCutHideTimer, hideDelayMs, setHoveredEdgeId]);

  const cutCanvasEdge = useCallback((edgeId: string) => {
    clearEdgeCutHideTimer();
    deleteCanvasEdge(edgeId);
    if (selectedEdgeIdRef.current === edgeId) {
      selectCanvasEdge(undefined);
    }
    setHoveredEdgeId(undefined);
    setEdgeCutAction(null);
  }, [clearEdgeCutHideTimer, deleteCanvasEdge, selectCanvasEdge, selectedEdgeIdRef, setHoveredEdgeId]);

  useEffect(() => clearEdgeCutHideTimer, [clearEdgeCutHideTimer]);

  return {
    edgeCutAction,
    clearEdgeCutHideTimer,
    showEdgeCutAction,
    scheduleHideEdgeCutAction,
    cutCanvasEdge,
    hideEdgeCutAction,
  };
}
