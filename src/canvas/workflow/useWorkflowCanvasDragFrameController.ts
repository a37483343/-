import { useEffect, useRef, type MutableRefObject, type PointerEvent, type RefObject } from 'react';
import {
  createPanDragState,
  resizedNodeSizeForDrag,
  updateSelectionBox,
  viewportForPanDrag,
  type CanvasClientPoint,
  type CanvasInteractionDragState,
} from '../features/interaction/canvasInteractionSession';
import { latestPointerClientPoint } from '../features/interaction/canvasInteractionTargets';
import type { SelectionBox } from '../features/selection/selectionBox';
import { useStableEvent } from '../hooks/useStableCanvasValues';
import type { CanvasNodeData, CanvasPoint, CanvasSize, CanvasViewport } from '../../types';
import { globalCameraPhysics } from '../interaction/canvasCameraPhysics';

interface NodeDragFrameController {
  flushPendingFrame: () => void;
  schedule: (clientX: number, clientY: number) => void;
}

interface UseWorkflowCanvasDragFrameControllerOptions<TConnectionDraft> {
  dragRef: MutableRefObject<CanvasInteractionDragState | null>;
  selectionBoxRef: MutableRefObject<SelectionBox | null>;
  nodesRef: RefObject<CanvasNodeData[]>;
  viewportRef: RefObject<CanvasViewport>;
  nodeDragController: NodeDragFrameController;
  cullingEnabled: boolean;
  cullingOverscanScreen: number;
  beginViewportPanInteraction: () => void;
  capturePointer: (pointerId: number) => void;
  normalizeCanvasViewport: (viewport: CanvasViewport) => CanvasViewport;
  applyViewport: (
    viewport: CanvasViewport,
    options?: { persist?: boolean; syncGrid?: boolean; syncRaster?: boolean },
  ) => void;
  maybeSyncPanCullingViewport: (
    viewport: CanvasViewport,
    cullingEnabled: boolean,
    cullingOverscanScreen: number,
  ) => void;
  toCanvasScreen: (clientX: number, clientY: number) => CanvasPoint;
  clientToWorld: (clientX: number, clientY: number, viewport?: CanvasViewport) => CanvasPoint;
  applySelectionPreview: (start: CanvasPoint, current: CanvasPoint) => void;
  applyNodePreviewSizes: (previewSizes: Map<string, CanvasSize>) => void;
  clearSnapGuidePreview: () => void;
  applyConnectionDraftAtClientPoint: (clientX: number, clientY: number) => TConnectionDraft | undefined;
  updateConnectTargetPreview: (clientX: number, clientY: number, draft: TConnectionDraft) => void;
}

export function useWorkflowCanvasDragFrameController<TConnectionDraft>({
  dragRef,
  selectionBoxRef,
  nodesRef,
  viewportRef,
  nodeDragController,
  cullingEnabled,
  cullingOverscanScreen,
  beginViewportPanInteraction,
  capturePointer,
  normalizeCanvasViewport,
  applyViewport,
  maybeSyncPanCullingViewport,
  toCanvasScreen,
  clientToWorld,
  applySelectionPreview,
  applyNodePreviewSizes,
  clearSnapGuidePreview,
  applyConnectionDraftAtClientPoint,
  updateConnectTargetPreview,
}: UseWorkflowCanvasDragFrameControllerOptions<TConnectionDraft>) {
  const dragFrameRef = useRef<number | null>(null);
  const dragPointRef = useRef<CanvasClientPoint | null>(null);

  const beginPanInteraction = useStableEvent((clientX: number, clientY: number, pointerId: number) => {
    globalCameraPhysics.stopGlide();
    globalCameraPhysics.resetSamples();
    globalCameraPhysics.recordSample({ x: clientX, y: clientY });
    beginViewportPanInteraction();
    dragRef.current = createPanDragState({
      pointerId,
      clientX,
      clientY,
      viewport: viewportRef.current,
    });
    capturePointer(pointerId);
  });

  const flushDragFrame = useStableEvent(() => {
    dragFrameRef.current = null;
    const point = dragPointRef.current;
    const drag = dragRef.current;
    if (!point || !drag) {
      return;
    }

    const activeViewport = viewportRef.current;
    const activeNodes = nodesRef.current;

    if (drag.kind === 'pan') {
      globalCameraPhysics.recordSample({ x: point.clientX, y: point.clientY });
      const nextViewport = viewportForPanDrag(drag, point, activeViewport, normalizeCanvasViewport);
      applyViewport(nextViewport, { persist: false, syncGrid: false, syncRaster: true });
      maybeSyncPanCullingViewport(nextViewport, cullingEnabled, cullingOverscanScreen);
      return;
    }

    if (drag.kind === 'select') {
      const screen = toCanvasScreen(point.clientX, point.clientY);
      const world = clientToWorld(point.clientX, point.clientY, activeViewport);
      if (selectionBoxRef.current) {
        selectionBoxRef.current = updateSelectionBox(selectionBoxRef.current, screen, world);
        applySelectionPreview(selectionBoxRef.current.start, screen);
      }
      return;
    }

    if (drag.kind === 'resize') {
      const node = activeNodes.find((item) => item.id === drag.nodeId);
      if (!node) {
        return;
      }
      applyNodePreviewSizes(new Map([[
        drag.nodeId,
        resizedNodeSizeForDrag({
          drag,
          nodeType: node.type,
          point,
          zoom: activeViewport.zoom,
        }),
      ]]));
      clearSnapGuidePreview();
      return;
    }

    if (drag.kind !== 'connect') {
      return;
    }
    const nextDraft = applyConnectionDraftAtClientPoint(point.clientX, point.clientY);
    if (nextDraft) {
      updateConnectTargetPreview(point.clientX, point.clientY, nextDraft);
    }
  });

  const scheduleDragFrame = useStableEvent((clientX: number, clientY: number) => {
    dragPointRef.current = { clientX, clientY };
    if (dragFrameRef.current === null) {
      dragFrameRef.current = window.requestAnimationFrame(flushDragFrame);
    }
  });

  const moveDrag = useStableEvent((event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const point = latestPointerClientPoint(event);
    if (drag.kind === 'node') {
      nodeDragController.schedule(point.clientX, point.clientY);
      return;
    }
    if (drag.kind === 'connect') {
      applyConnectionDraftAtClientPoint(point.clientX, point.clientY);
    }
    scheduleDragFrame(point.clientX, point.clientY);
  });

  const flushPendingDragFrame = useStableEvent(() => {
    if (dragRef.current?.kind === 'node') {
      nodeDragController.flushPendingFrame();
      return;
    }
    if (dragFrameRef.current !== null) {
      window.cancelAnimationFrame(dragFrameRef.current);
      flushDragFrame();
    }
  });

  useEffect(() => () => {
    if (dragFrameRef.current !== null) {
      window.cancelAnimationFrame(dragFrameRef.current);
    }
  }, []);

  return {
    dragPointRef,
    beginPanInteraction,
    scheduleDragFrame,
    moveDrag,
    flushPendingDragFrame,
  };
}
