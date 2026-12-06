import { useCallback, useEffect, useRef } from 'react';
import type { CanvasSpatialIndex } from '../canvas/canvasSpatialIndex';
import type { CanvasSnapFeedback, CanvasSnapGuide } from './useCanvasInteractionLayer';
import type { CanvasNodeData, CanvasPoint, CanvasViewport } from '../types';
import { markCanvasPerf, measureCanvasPerf, recordCanvasDiagnosticEvent } from '../utils/canvasPerf';
import { playNodeDrop, playNodeLift, playSnap } from '../canvas/interaction/canvasAudio';

export interface NodeDragBounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
  centerX: number;
  centerY: number;
  width: number;
  height: number;
}

export interface NodeDragOrigin {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PendingNodeSelection {
  id: string;
  clickMode: 'replace' | 'toggle';
}

export interface NodeDragSession {
  pointerId: number;
  sourceNodeId: string;
  startX: number;
  startY: number;
  nodeOrigins: NodeDragOrigin[];
  draggedIdSet: Set<string>;
  originBounds: NodeDragBounds;
  previewPositions: Map<string, CanvasPoint>;
  moved: boolean;
  firstFrameMeasured?: boolean;
  pendingSelection?: PendingNodeSelection;
}

export interface NodeDragSnapInput {
  nodeOrigins: NodeDragOrigin[];
  draggedIdSet: Set<string>;
  originBounds: NodeDragBounds;
  nodes: CanvasNodeData[];
  dx: number;
  dy: number;
  zoom: number;
  enableNodeSnap: boolean;
  spatialIndex?: CanvasSpatialIndex;
}

export interface NodeDragSnapResult {
  dx: number;
  dy: number;
  guides: CanvasSnapGuide[];
  feedback?: CanvasSnapFeedback;
}

interface UseNodeDragControllerOptions {
  nodesRef: { current: CanvasNodeData[] };
  viewportRef: { current: CanvasViewport };
  spatialIndexRef: { current: CanvasSpatialIndex };
  imageNodeCountRef: { current: number };
  enableAlignmentSnapDuringDrag: boolean;
  nodeSnapMaxNodes: number;
  nodeSnapMaxImages: number;
  edgeSyncInterval: number;
  multiNodeEdgeSyncInterval: number;
  snapDrag: (input: NodeDragSnapInput) => NodeDragSnapResult;
  applyNodePreviewPositions: (
    previewPositions: Map<string, CanvasPoint>,
    changedIds?: Set<string>,
    options?: { syncEdges?: boolean; syncRaster?: boolean; syncEdgeHitPath?: boolean },
  ) => void;
  applySnapGuidePreview: (guides: CanvasSnapGuide[], feedback?: CanvasSnapFeedback) => void;
  onFirstMove: (session: NodeDragSession) => void;
}

export function useNodeDragController({
  nodesRef,
  viewportRef,
  spatialIndexRef,
  imageNodeCountRef,
  enableAlignmentSnapDuringDrag,
  nodeSnapMaxNodes,
  nodeSnapMaxImages,
  edgeSyncInterval,
  multiNodeEdgeSyncInterval,
  snapDrag,
  applyNodePreviewPositions,
  applySnapGuidePreview,
  onFirstMove,
}: UseNodeDragControllerOptions) {
  const sessionRef = useRef<NodeDragSession | null>(null);
  const frameRef = useRef<number | null>(null);
  const pointRef = useRef<{ clientX: number; clientY: number } | null>(null);
  const deltaRef = useRef<{ x: number; y: number } | null>(null);
  const frameTickRef = useRef(0);
  const lastSnapGuideCountRef = useRef(0);

  const flushFrame = useCallback(() => {
    frameRef.current = null;
    const point = pointRef.current;
    const delta = deltaRef.current;
    const session = sessionRef.current;
    if ((!point && !delta) || !session) {
      return;
    }

    const screenDx = delta?.x ?? (point ? point.clientX - session.startX : 0);
    const screenDy = delta?.y ?? (point ? point.clientY - session.startY : 0);
    const movedDistance = Math.hypot(screenDx, screenDy);
    if (movedDistance < 3 && !session.moved) {
      return;
    }

    markCanvasPerf('nodeDrag.frame.start');

    if (!session.moved) {
      if (!session.firstFrameMeasured) {
        measureCanvasPerf('nodeDrag.pointerdownToFirstFrame', 'nodeDrag.pointerdown');
      }
      session.moved = true;
      session.firstFrameMeasured = true;
      playNodeLift();
      onFirstMove(session);
    }

    const viewport = viewportRef.current;
    const activeNodes = nodesRef.current;
    const dx = Math.round(screenDx / viewport.zoom);
    const dy = Math.round(screenDy / viewport.zoom);
    const enableNodeSnap = enableAlignmentSnapDuringDrag &&
      activeNodes.length <= nodeSnapMaxNodes &&
      imageNodeCountRef.current <= nodeSnapMaxImages;
    const snapped = snapDrag({
      nodeOrigins: session.nodeOrigins,
      draggedIdSet: session.draggedIdSet,
      originBounds: session.originBounds,
      nodes: activeNodes,
      dx,
      dy,
      zoom: viewport.zoom,
      enableNodeSnap,
      spatialIndex: spatialIndexRef.current,
    });

    session.nodeOrigins.forEach((origin) => {
      const position = session.previewPositions.get(origin.id) ?? { x: origin.x, y: origin.y };
      position.x = origin.x + snapped.dx;
      position.y = origin.y + snapped.dy;
      session.previewPositions.set(origin.id, position);
    });

    frameTickRef.current += 1;
    const activeEdgeSyncInterval = session.nodeOrigins.length > 1
      ? multiNodeEdgeSyncInterval
      : edgeSyncInterval;
    const shouldSyncEdges = activeEdgeSyncInterval > 0 &&
      (frameTickRef.current === 1 || frameTickRef.current % activeEdgeSyncInterval === 0);
    recordCanvasDiagnosticEvent('nodeDrag.frame', {
      frameTick: frameTickRef.current,
      draggedNodes: session.nodeOrigins.length,
      syncEdges: shouldSyncEdges,
      snapGuides: snapped.guides.length,
    });
    applyNodePreviewPositions(session.previewPositions, session.draggedIdSet, {
      syncEdges: shouldSyncEdges,
      syncRaster: false,
      syncEdgeHitPath: false,
    });
    if (snapped.guides.length > 0 && lastSnapGuideCountRef.current === 0) {
      playSnap();
    }
    lastSnapGuideCountRef.current = snapped.guides.length;

    applySnapGuidePreview(snapped.guides, snapped.feedback);
    measureCanvasPerf('nodeDrag.frame', 'nodeDrag.frame.start');
  }, [
    applyNodePreviewPositions,
    applySnapGuidePreview,
    edgeSyncInterval,
    enableAlignmentSnapDuringDrag,
    imageNodeCountRef,
    nodeSnapMaxImages,
    nodeSnapMaxNodes,
    multiNodeEdgeSyncInterval,
    nodesRef,
    onFirstMove,
    snapDrag,
    spatialIndexRef,
    viewportRef,
  ]);

  const flushPendingFrame = useCallback(() => {
    if (frameRef.current !== null) {
      window.cancelAnimationFrame(frameRef.current);
      flushFrame();
    }
  }, [flushFrame]);

  const start = useCallback((session: NodeDragSession) => {
    if (frameRef.current !== null) {
      window.cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    }
    sessionRef.current = session;
    pointRef.current = null;
    deltaRef.current = null;
    frameTickRef.current = 0;
  }, []);

  const schedule = useCallback((clientX: number, clientY: number) => {
    pointRef.current = { clientX, clientY };
    deltaRef.current = null;
    if (frameRef.current === null) {
      frameRef.current = window.requestAnimationFrame(flushFrame);
    }
  }, [flushFrame]);

  const scheduleDelta = useCallback((deltaX: number, deltaY: number) => {
    deltaRef.current = { x: deltaX, y: deltaY };
    pointRef.current = null;
    if (frameRef.current === null) {
      frameRef.current = window.requestAnimationFrame(flushFrame);
    }
  }, [flushFrame]);

  const commit = useCallback(() => {
    flushPendingFrame();
    const session = sessionRef.current;
    if (!session?.previewPositions.size) {
      return [];
    }
    if (session.moved) {
      playNodeDrop();
    }
    applyNodePreviewPositions(session.previewPositions, session.draggedIdSet, { syncEdges: true });
    return Array.from(session.previewPositions, ([id, position]) => ({
      id,
      position: { ...position },
    }));
  }, [applyNodePreviewPositions, flushPendingFrame]);

  const reset = useCallback(() => {
    if (frameRef.current !== null) {
      window.cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    }
    sessionRef.current = null;
    pointRef.current = null;
    deltaRef.current = null;
    frameTickRef.current = 0;
  }, []);

  const getSession = useCallback(() => sessionRef.current, []);

  const isPointerActive = useCallback((pointerId: number) => (
    sessionRef.current?.pointerId === pointerId
  ), []);

  useEffect(() => reset, [reset]);

  return {
    start,
    schedule,
    scheduleDelta,
    flushPendingFrame,
    commit,
    reset,
    getSession,
    isPointerActive,
  };
}
