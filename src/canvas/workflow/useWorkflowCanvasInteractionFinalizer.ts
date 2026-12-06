import type { PointerEvent, MutableRefObject } from 'react';
import type { CanvasSpatialIndex } from '../canvasSpatialIndex';
import type { SelectionBox } from '../features/selection/selectionBox';
import type {
  CanvasInteractionDragState,
  updateSelectionBox as updateSelectionBoxFn,
} from '../features/interaction/canvasInteractionSession';
import {
  selectedNodeIdsForSelectionBox,
  selectionWorldRect,
} from '../features/interaction/canvasInteractionSession';
import type { CanvasPoint, CanvasViewport } from '../../types';
import type { NodeDragSession } from '../hooks/useNodeDragController';
import { globalCameraPhysics } from '../interaction/canvasCameraPhysics';

type DragState = CanvasInteractionDragState;

interface FinalizeInteractionOptions {
  completeConnection?: boolean;
  completeSelection?: boolean;
  releasePointer?: boolean;
  commitPreview?: boolean;
}

interface NodeDragControllerLike {
  commit: () => Array<{ id: string; position: CanvasPoint }>;
  reset: () => void;
  getSession: () => NodeDragSession | null;
}

interface CanvasCommandsLike {
  commitMoveNodes: (positions: Array<{ id: string; position: CanvasPoint }>) => void;
  commitPatchNode: (id: string, patch: { size: { width: number; height: number } }) => void;
  commitTransaction: () => void;
  cancelTransaction: () => void;
}

interface UseWorkflowCanvasInteractionFinalizerOptions {
  dragRef: MutableRefObject<DragState | null>;
  dragPointRef: MutableRefObject<{ clientX: number; clientY: number } | null>;
  selectionBoxRef: MutableRefObject<SelectionBox | null>;
  suppressNodeClickSelectionRef: MutableRefObject<string | null>;
  previewSizesRef: MutableRefObject<Map<string, { width: number; height: number }> | null>;
  viewportRef: MutableRefObject<CanvasViewport>;
  spatialIndexRef: MutableRefObject<CanvasSpatialIndex>;
  viewport: CanvasViewport;
  selectedCanvasNodeIds: string[];
  nodeDragController: NodeDragControllerLike;
  canvasCommands: CanvasCommandsLike;
  flushPendingDragFrame: () => void;
  releasePointer: (pointerId: number) => void;
  updateSelectionBox: typeof updateSelectionBoxFn;
  toCanvasScreen: (clientX: number, clientY: number) => CanvasPoint;
  clientToWorld: (clientX: number, clientY: number) => CanvasPoint;
  selectCanvasNodes: (ids: string[]) => void;
  selectCanvasNode: (id: string, mode: 'replace' | 'toggle' | 'add') => void;
  onMarqueeSelectionComplete?: (ids: string[]) => void;
  completeConnection: (event: PointerEvent<HTMLDivElement>, drag: Extract<DragState, { kind: 'connect' }>) => void;
  normalizeCanvasViewport: (viewport: CanvasViewport) => CanvasViewport;
  applyViewport: (viewport: CanvasViewport, options?: { persist?: boolean }) => void;
  syncCullingViewport: (viewport: CanvasViewport) => void;
  commitViewportInteraction: (viewport: CanvasViewport) => void;
  applyInteractionDomState: (active: boolean, panning?: boolean) => void;
  clearSnapGuidePreview: () => void;
  clearSelectionPreview: () => void;
  clearConnectionDraftPreview: () => void;
  clearConnectTargetPreview: () => void;
  clearDraggingNodes: () => void;
  clearDraggingNodeIds: () => void;
  setNodeDraggingDomState: (active: boolean) => void;
  setSelectingDomState: (active: boolean) => void;
  scheduleDeferredSelectionSync: () => void;
  clearNodePreviewPositions: (options?: { resetDom?: boolean }) => void;
  clearNodePreviewSizes: (options?: { resetDom?: boolean }) => void;
  syncConnectedEdgeDomPositions: (
    nodeIds: Set<string>,
    previewPositions?: Map<string, CanvasPoint>,
    previewSizes?: Map<string, { width: number; height: number }> | null,
  ) => void;
}

export function useWorkflowCanvasInteractionFinalizer({
  dragRef,
  dragPointRef,
  selectionBoxRef,
  suppressNodeClickSelectionRef,
  previewSizesRef,
  viewportRef,
  spatialIndexRef,
  viewport,
  selectedCanvasNodeIds,
  nodeDragController,
  canvasCommands,
  flushPendingDragFrame,
  releasePointer,
  updateSelectionBox,
  toCanvasScreen,
  clientToWorld,
  selectCanvasNodes,
  selectCanvasNode,
  onMarqueeSelectionComplete,
  completeConnection,
  normalizeCanvasViewport,
  applyViewport,
  syncCullingViewport,
  commitViewportInteraction,
  applyInteractionDomState,
  clearSnapGuidePreview,
  clearSelectionPreview,
  clearConnectionDraftPreview,
  clearConnectTargetPreview,
  clearDraggingNodes,
  clearDraggingNodeIds,
  setNodeDraggingDomState,
  setSelectingDomState,
  scheduleDeferredSelectionSync,
  clearNodePreviewPositions,
  clearNodePreviewSizes,
  syncConnectedEdgeDomPositions,
}: UseWorkflowCanvasInteractionFinalizerOptions) {
  function commitLiveInteraction(drag: DragState | null) {
    if (drag?.kind === 'node') {
      const positions = nodeDragController.commit();
      if (positions.length) {
        const previewPositions = new Map(positions.map((item) => [item.id, item.position]));
        const changedNodeIds = new Set(previewPositions.keys());
        canvasCommands.commitMoveNodes(positions);
        const syncCommittedEdges = () => {
          syncConnectedEdgeDomPositions(changedNodeIds, previewPositions, previewSizesRef.current);
        };
        syncCommittedEdges();
        window.requestAnimationFrame(syncCommittedEdges);
      } else {
        canvasCommands.commitTransaction();
      }
    }
    if (drag?.kind === 'resize') {
      const nextSize = previewSizesRef.current?.get(drag.nodeId);
      if (nextSize) {
        canvasCommands.commitPatchNode(drag.nodeId, { size: nextSize });
      } else {
        canvasCommands.commitTransaction();
      }
    }
    if (drag?.kind === 'pan') {
      const velocity = globalCameraPhysics.computeVelocity();
      const speed = Math.hypot(velocity.vx, velocity.vy);
      if (speed > 0.08) {
        globalCameraPhysics.startMomentumPan(velocity, {
          viewport: viewportRef.current,
          applyViewportDom: (vp, opts) => applyViewport(vp, { persist: false, ...opts }),
          commitViewport: commitViewportInteraction,
        });
      } else {
        commitViewportInteraction(viewportRef.current);
      }
    }
    clearNodePreviewPositions();
    clearNodePreviewSizes();
  }

  function cleanupInteractionState() {
    clearSnapGuidePreview();
    clearSelectionPreview();
    clearConnectionDraftPreview();
    clearConnectTargetPreview();
    clearDraggingNodes();
    clearDraggingNodeIds();
    setNodeDraggingDomState(false);
    setSelectingDomState(false);
    applyInteractionDomState(false);
    selectionBoxRef.current = null;
    dragRef.current = null;
    dragPointRef.current = null;
    nodeDragController.reset();
    scheduleDeferredSelectionSync();
  }

  function finalizeInteraction(
    event?: PointerEvent<HTMLDivElement>,
    options: FinalizeInteractionOptions = {},
  ) {
    let drag = dragRef.current;
    if (!drag || (event && drag.pointerId !== event.pointerId)) {
      return;
    }
    const nodeDragSession = drag.kind === 'node' ? nodeDragController.getSession() : undefined;
    flushPendingDragFrame();
    drag = dragRef.current ?? drag;
    if (event && options.releasePointer) {
      releasePointer(event.pointerId);
    }

    const currentSelectionBox = selectionBoxRef.current;
    const finalSelectionBox = drag.kind === 'select' && currentSelectionBox && dragPointRef.current
      ? updateSelectionBox(
          currentSelectionBox,
          toCanvasScreen(dragPointRef.current.clientX, dragPointRef.current.clientY),
          clientToWorld(dragPointRef.current.clientX, dragPointRef.current.clientY),
        )
      : currentSelectionBox;

    if (drag.kind === 'select' && finalSelectionBox && options.completeSelection) {
      const selected = selectedNodeIdsForSelectionBox(
        finalSelectionBox,
        spatialIndexRef.current.queryRect(selectionWorldRect(finalSelectionBox)),
      );
      const nextSelected = finalSelectionBox.additive
        ? Array.from(new Set([...selectedCanvasNodeIds, ...selected]))
        : selected;
      selectCanvasNodes(nextSelected);
      onMarqueeSelectionComplete?.(selected);
    }

    if (drag.kind === 'connect' && options.completeConnection && event) {
      completeConnection(event, drag);
    }

    if (options.commitPreview === false) {
      if (drag.kind === 'pan') {
        const restoredViewport = normalizeCanvasViewport(viewport);
        applyViewport(restoredViewport, { persist: false });
        syncCullingViewport(restoredViewport);
      }
      if (drag.kind === 'node' || drag.kind === 'resize') {
        canvasCommands.cancelTransaction();
      }
      clearNodePreviewPositions({ resetDom: true });
      clearNodePreviewSizes({ resetDom: true });
    } else {
      commitLiveInteraction(drag);
    }
    if (options.commitPreview !== false && drag.kind === 'node' && nodeDragSession?.moved) {
      suppressNodeClickSelectionRef.current = nodeDragSession.sourceNodeId;
      window.setTimeout(() => {
        if (suppressNodeClickSelectionRef.current === nodeDragSession.sourceNodeId) {
          suppressNodeClickSelectionRef.current = null;
        }
      }, 0);
    }
    if (
      options.commitPreview !== false &&
      drag.kind === 'node' &&
      nodeDragSession?.pendingSelection &&
      !nodeDragSession.moved
    ) {
      const pendingSelection = nodeDragSession.pendingSelection;
      suppressNodeClickSelectionRef.current = pendingSelection.id;
      window.setTimeout(() => {
        if (suppressNodeClickSelectionRef.current === pendingSelection.id) {
          suppressNodeClickSelectionRef.current = null;
        }
      }, 0);
      selectCanvasNode(
        pendingSelection.id,
        pendingSelection.clickMode,
      );
    }
    cleanupInteractionState();
  }

  function finalizeCapturedPointerInteraction(
    pointerId: number,
    options: FinalizeInteractionOptions = {},
  ) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== pointerId) {
      return;
    }
    finalizeInteraction(undefined, options);
    if (options.releasePointer) {
      releasePointer(pointerId);
    }
  }

  function stopDrag(event: PointerEvent<HTMLDivElement>) {
    finalizeInteraction(event, { completeConnection: true, completeSelection: true, releasePointer: true });
  }

  function cancelDrag(event: PointerEvent<HTMLDivElement>) {
    finalizeInteraction(event, { completeConnection: false, completeSelection: false, releasePointer: true, commitPreview: false });
  }

  return {
    finalizeInteraction,
    finalizeCapturedPointerInteraction,
    stopDrag,
    cancelDrag,
  };
}
