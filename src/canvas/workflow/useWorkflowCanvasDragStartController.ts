import { useCallback, type Dispatch, type PointerEvent, type RefObject, type SetStateAction } from 'react';
import { createResizeDragState, createSelectionBox, createSelectionDragState, type CanvasInteractionDragState, type ResizeHandle } from '../features/interaction/canvasInteractionSession';
import { isInteractiveCanvasTarget } from '../features/interaction/canvasInteractionTargets';
import type { NodeDragSession } from '../hooks/useNodeDragController';
import type { SelectionBox } from '../features/selection/selectionBox';
import type { CanvasNodeData, CanvasPanMode, CanvasPoint } from '../../types';
import { markCanvasPerf } from '../../utils/canvasPerf';
import { deferWorkflowPersistence } from '../../store/workflowStore';
import { boundsForDraggedNodes } from './workflowCanvasSnap';

interface NodeDragStarter {
  start: (session: NodeDragSession) => void;
}

interface CanvasMenuState {
  x: number;
  y: number;
  world: CanvasPoint;
  nodeId?: string;
  edgeId?: string;
}

interface UseWorkflowCanvasDragStartControllerOptions {
  dragRef: RefObject<CanvasInteractionDragState | null>;
  selectionBoxRef: RefObject<SelectionBox | null>;
  nodes: CanvasNodeData[];
  selectedCanvasNodeIds: string[];
  canvasPanModeRef: RefObject<CanvasPanMode>;
  spacePanActiveRef: RefObject<boolean>;
  generatedHistoryPanelOpen: boolean;
  setGeneratedHistoryPanelOpen: (open: boolean) => void;
  setMenu: Dispatch<SetStateAction<CanvasMenuState | null>>;
  setConnectionActionMenu: (value: null) => void;
  nodeDragController: NodeDragStarter;
  beginInteraction: () => void;
  beginSelectionInteraction: () => void;
  beginPanInteraction: (clientX: number, clientY: number, pointerId: number) => void;
  focusCanvas: () => void;
  capturePointer: (pointerId: number) => void;
  setSelectingDomState: (active: boolean) => void;
  markDraggingNodes: (nodeIds: Iterable<string>) => void;
  setDraggingNodeIds: (nodeIds: Iterable<string>) => void;
  selectCanvasNode: (id?: string, mode?: 'replace' | 'toggle' | 'add') => void;
  selectCanvasEdge: (id?: string) => void;
  beginCanvasTransaction: (kind: string, meta?: Record<string, unknown>) => void;
  toCanvasScreen: (clientX: number, clientY: number) => CanvasPoint;
  toWorld: (clientX: number, clientY: number) => CanvasPoint;
  applySelectionPreview: (start: CanvasPoint, current: CanvasPoint) => void;
}

export function useWorkflowCanvasDragStartController({
  dragRef,
  selectionBoxRef,
  nodes,
  selectedCanvasNodeIds,
  canvasPanModeRef,
  spacePanActiveRef,
  generatedHistoryPanelOpen,
  setGeneratedHistoryPanelOpen,
  setMenu,
  setConnectionActionMenu,
  nodeDragController,
  beginInteraction,
  beginSelectionInteraction,
  beginPanInteraction,
  focusCanvas,
  capturePointer,
  setSelectingDomState,
  markDraggingNodes,
  setDraggingNodeIds,
  selectCanvasNode,
  selectCanvasEdge,
  beginCanvasTransaction,
  toCanvasScreen,
  toWorld,
  applySelectionPreview,
}: UseWorkflowCanvasDragStartControllerOptions) {
  const startNodeDrag = useCallback((event: PointerEvent<HTMLDivElement>, nodeId: string) => {
    markCanvasPerf('nodeDrag.pointerdown');
    if ((event.target as HTMLElement).closest('button, input, select, textarea, .connection-handle, .node-resize-handle')) {
      return;
    }
    if (event.button !== 0) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    focusCanvas();
    if (canvasPanModeRef.current === 'space-left' && spacePanActiveRef.current) {
      if (generatedHistoryPanelOpen) {
        setGeneratedHistoryPanelOpen(false);
      }
      setMenu(null);
      setConnectionActionMenu(null);
      beginPanInteraction(event.clientX, event.clientY, event.pointerId);
      return;
    }
    deferWorkflowPersistence();
    const additive = event.shiftKey || event.ctrlKey || event.metaKey;
    const node = nodes.find((item) => item.id === nodeId);
    if (!node) {
      return;
    }
    const isAlreadySelected = selectedCanvasNodeIds.includes(nodeId);
    const dragIds = isAlreadySelected ? selectedCanvasNodeIds : [nodeId];
    const dragIdSet = new Set(dragIds);
    const nodeOrigins = nodes
      .filter((item) => dragIdSet.has(item.id))
      .map((item) => ({
        id: item.id,
        x: item.position.x,
        y: item.position.y,
        width: item.size.width,
        height: item.size.height,
      }));
    nodeDragController.start({
      pointerId: event.pointerId,
      sourceNodeId: nodeId,
      startX: event.clientX,
      startY: event.clientY,
      nodeOrigins,
      draggedIdSet: dragIdSet,
      originBounds: boundsForDraggedNodes(nodeOrigins) ?? {
        left: node.position.x,
        top: node.position.y,
        right: node.position.x + node.size.width,
        bottom: node.position.y + node.size.height,
        centerX: node.position.x + node.size.width / 2,
        centerY: node.position.y + node.size.height / 2,
        width: node.size.width,
        height: node.size.height,
      },
      previewPositions: new Map(),
      moved: false,
      pendingSelection: isAlreadySelected
        ? undefined
        : {
            id: nodeId,
            clickMode: additive ? 'toggle' : 'replace',
            dragMode: additive ? 'add' : 'replace',
          },
    });
    beginCanvasTransaction('drag-nodes', { nodeIds: dragIds });
    dragRef.current = { kind: 'node', pointerId: event.pointerId };
    capturePointer(event.pointerId);
  }, [
    beginCanvasTransaction,
    beginPanInteraction,
    canvasPanModeRef,
    capturePointer,
    dragRef,
    focusCanvas,
    generatedHistoryPanelOpen,
    nodeDragController,
    nodes,
    selectedCanvasNodeIds,
    setConnectionActionMenu,
    setGeneratedHistoryPanelOpen,
    setMenu,
    spacePanActiveRef,
  ]);

  const startNodeResize = useCallback((event: PointerEvent<HTMLButtonElement>, node: CanvasNodeData, handle: ResizeHandle) => {
    if (event.button !== 0) {
      return;
    }
    if (node.type !== 'text' && node.type !== 'image') {
      return;
    }
    if (node.type === 'image' && handle !== 'corner') {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    focusCanvas();
    beginInteraction();
    markDraggingNodes([node.id]);
    setDraggingNodeIds([node.id]);
    selectCanvasNode(node.id, 'replace');
    beginCanvasTransaction('resize-node', { nodeId: node.id, handle });
    dragRef.current = createResizeDragState({
      pointerId: event.pointerId,
      nodeId: node.id,
      handle,
      clientX: event.clientX,
      clientY: event.clientY,
      originSize: node.size,
    });
    capturePointer(event.pointerId);
  }, [
    beginCanvasTransaction,
    beginInteraction,
    capturePointer,
    dragRef,
    focusCanvas,
    markDraggingNodes,
    selectCanvasNode,
    setDraggingNodeIds,
  ]);

  const startCanvasPointer = useCallback((event: PointerEvent<HTMLDivElement>) => {
    if (isInteractiveCanvasTarget(event.target)) {
      return;
    }
    if (event.button === 2) {
      return;
    }
    event.preventDefault();
    focusCanvas();
    if (generatedHistoryPanelOpen) {
      setGeneratedHistoryPanelOpen(false);
    }
    setMenu(null);
    setConnectionActionMenu(null);

    const shouldStartSpacePan = event.button === 0 &&
      canvasPanModeRef.current === 'space-left' &&
      spacePanActiveRef.current;

    if (event.button === 1 || shouldStartSpacePan) {
      beginPanInteraction(event.clientX, event.clientY, event.pointerId);
      return;
    }

    if (event.button !== 0) {
      return;
    }

    selectCanvasEdge(undefined);
    beginSelectionInteraction();
    const screen = toCanvasScreen(event.clientX, event.clientY);
    const world = toWorld(event.clientX, event.clientY);
    const additive = event.shiftKey || event.ctrlKey || event.metaKey;
    selectionBoxRef.current = createSelectionBox(screen, world, additive);
    applySelectionPreview(screen, screen);
    dragRef.current = createSelectionDragState(event.pointerId, additive);
    setSelectingDomState(true);
    capturePointer(event.pointerId);
  }, [
    applySelectionPreview,
    beginInteraction,
    beginSelectionInteraction,
    beginPanInteraction,
    canvasPanModeRef,
    capturePointer,
    dragRef,
    focusCanvas,
    generatedHistoryPanelOpen,
    selectCanvasEdge,
    setSelectingDomState,
    selectionBoxRef,
    setConnectionActionMenu,
    setGeneratedHistoryPanelOpen,
    setMenu,
    spacePanActiveRef,
    toCanvasScreen,
    toWorld,
  ]);

  return {
    startNodeDrag,
    startNodeResize,
    startCanvasPointer,
  };
}
