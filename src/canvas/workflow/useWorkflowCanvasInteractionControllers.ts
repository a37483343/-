import { useStableEvent } from '../hooks/useStableCanvasValues';
import { useNodeDragController, type NodeDragSnapInput } from '../hooks/useNodeDragController';
import type { CanvasSnapGuide } from '../../hooks/useCanvasInteractionLayer';
import { useCanvasDataStore } from '../../stores/canvasDataStore';
import { updateSelectionBox, type CanvasInteractionDragState } from '../features/interaction/canvasInteractionSession';
import type { CanvasSpatialIndex } from '../canvasSpatialIndex';
import type { NodeDragSession } from '../hooks/useNodeDragController';
import type { SelectionBox } from '../features/selection/selectionBox';
import type { ProviderConfig } from '../../services/llm';
import type {
  CanvasEdgeData,
  CanvasEdgeHandle,
  CanvasNodeData,
  CanvasNodeType,
  CanvasPanMode,
  CanvasPoint,
  CanvasSize,
  CanvasViewport,
  ImageProviderConfig,
} from '../../types';
import type { ToastMessage } from '../../store/toastStore';
import type { ConnectionActionMenuState } from '../../components/canvas/CanvasContextMenus';
import { useWorkflowCanvasConnectNodes } from './useWorkflowCanvasConnectNodes';
import { useWorkflowCanvasConnectionController } from './useWorkflowCanvasConnectionController';
import { useWorkflowCanvasContextMenuCommands } from './useWorkflowCanvasContextMenuCommands';
import { useWorkflowCanvasDragFrameController } from './useWorkflowCanvasDragFrameController';
import { useWorkflowCanvasDragStartController } from './useWorkflowCanvasDragStartController';
import { useWorkflowCanvasInteractionFinalizer } from './useWorkflowCanvasInteractionFinalizer';
import { useWorkflowCanvasWheelZoom } from './useWorkflowCanvasWheelZoom';
import { useWorkflowCanvasWindowPointerEvents } from './useWorkflowCanvasWindowPointerEvents';
import { snapDragToNodes } from './workflowCanvasSnap';
import {
  ENABLE_NODE_ALIGNMENT_SNAP_DURING_DRAG,
  NODE_DRAG_EDGE_SYNC_INTERVAL,
  NODE_SNAP_MAX_IMAGES,
  NODE_SNAP_MAX_NODES,
} from './workflowCanvasConstants';
import type { MutableRefObject, RefObject, Dispatch, SetStateAction } from 'react';

type DragState = CanvasInteractionDragState;

interface CanvasCommandsLike {
  addEdge: (edge: {
    fromNodeId: string;
    fromHandle: CanvasEdgeHandle;
    fromPortId: string;
    toNodeId: string;
    toHandle: CanvasEdgeHandle;
    toPortId: string;
    type: CanvasEdgeData['type'];
  }) => CanvasEdgeData | undefined;
  beginTransaction: (kind: string, meta?: Record<string, unknown>) => void;
  commitMoveNodes: (positions: Array<{ id: string; position: CanvasPoint }>) => void;
  commitPatchNode: (id: string, patch: { size: CanvasSize }) => void;
  commitTransaction: () => void;
  cancelTransaction: () => void;
}

interface CanvasMenuState {
  x: number;
  y: number;
  world: CanvasPoint;
  nodeId?: string;
  edgeId?: string;
}

interface UseWorkflowCanvasInteractionControllersOptions {
  refs: {
    canvasRef: RefObject<HTMLDivElement | null>;
    dragRef: MutableRefObject<DragState | null>;
    selectionBoxRef: MutableRefObject<SelectionBox | null>;
    suppressNodeClickSelectionRef: MutableRefObject<string | null>;
    previewSizesRef: MutableRefObject<Map<string, CanvasSize> | null>;
    nodesRef: RefObject<CanvasNodeData[]>;
    viewportRef: RefObject<CanvasViewport>;
    spatialIndexRef: RefObject<CanvasSpatialIndex>;
    pendingReferenceRerunNodeIdsRef: RefObject<Set<string>>;
    imageNodeCountRef: MutableRefObject<number>;
  };
  graph: {
    nodes: CanvasNodeData[];
    canvasEdges: CanvasEdgeData[];
    selectedCanvasNodeIds: string[];
  };
  providers: {
    textProviders: ProviderConfig[];
    imageProviders: ImageProviderConfig[];
    activeImageProviderId?: string;
  };
  menus: {
    generatedHistoryPanelOpen: boolean;
    setGeneratedHistoryPanelOpen: (open: boolean) => void;
    setMenu: Dispatch<SetStateAction<CanvasMenuState | null>>;
    setConnectionActionMenu: Dispatch<SetStateAction<ConnectionActionMenuState | null>>;
  };
  panMode: {
    canvasPanModeRef: RefObject<CanvasPanMode>;
    spacePanActiveRef: RefObject<boolean>;
  };
  viewport: {
    current: CanvasViewport;
    normalizeCanvasViewport: (viewport: CanvasViewport) => CanvasViewport;
    applyViewport: (
      viewport: CanvasViewport,
      options?: { persist?: boolean; syncGrid?: boolean; syncRaster?: boolean },
    ) => void;
    syncCullingViewport: (viewport: CanvasViewport) => void;
    maybeSyncPanCullingViewport: (
      viewport: CanvasViewport,
      cullingEnabled: boolean,
      cullingOverscanScreen: number,
    ) => void;
    commitViewportInteraction: (viewport: CanvasViewport) => void;
    toWorld: (clientX: number, clientY: number) => CanvasPoint;
    toCanvasScreen: (clientX: number, clientY: number) => CanvasPoint;
    clientToWorld: (clientX: number, clientY: number, viewport?: CanvasViewport) => CanvasPoint;
    zoomViewportAtScreenPoint: (
      nextZoom: number,
      screenPoint: CanvasPoint,
      options?: { persist?: boolean; syncRaster?: boolean },
    ) => void;
  };
  culling: {
    enabled: boolean;
    overscanScreen: number;
  };
  interactionDom: {
    beginInteraction: () => void;
    scheduleInteractionCommit: () => void;
    applyInteractionDomState: (active: boolean, panning?: boolean) => void;
    capturePointer: (pointerId: number) => void;
    releasePointer: (pointerId: number) => void;
    focusCanvas: () => void;
    setNodeDraggingDomState: (active: boolean) => void;
    setSelectingDomState: (active: boolean) => void;
  };
  selection: {
    selectCanvasNode: (id?: string, mode?: 'replace' | 'toggle' | 'add') => void;
    selectCanvasNodes: (ids: string[]) => void;
    selectCanvasEdge: (id?: string) => void;
    scheduleDeferredSelectionSync: () => void;
  };
  previews: {
    applySelectionPreview: (start: CanvasPoint, current: CanvasPoint) => void;
    clearSelectionPreview: () => void;
    applyNodePreviewSizes: (previewSizes: Map<string, CanvasSize>) => void;
    clearNodePreviewPositions: (options?: { resetDom?: boolean }) => void;
    clearNodePreviewSizes: (options?: { resetDom?: boolean }) => void;
    applyConnectionDraftPreview: (startWorld: CanvasPoint, currentWorld: CanvasPoint) => void;
    clearConnectionDraftPreview: () => void;
    clearSnapGuidePreview: () => void;
    markDraggingNodes: (nodeIds: Iterable<string>) => void;
    clearDraggingNodes: () => void;
    syncConnectedEdgeDomPositions: (
      nodeIds: Set<string>,
      previewPositions?: Map<string, CanvasPoint>,
      previewSizes?: Map<string, CanvasSize> | null,
    ) => void;
  };
  dragNodes: {
    applyNodePreviewPositions: (
      previewPositions: Map<string, CanvasPoint>,
      changedIds?: Set<string>,
      options?: { syncEdges?: boolean },
    ) => void;
    applySnapGuidePreview: (guides: CanvasSnapGuide[]) => void;
    setDraggingNodeIds: (nodeIds: Iterable<string>) => void;
    clearDraggingNodeIds: () => void;
  };
  commands: {
    canvasCommands: CanvasCommandsLike;
    addCanvasNode: (
      type: CanvasNodeType,
      position: CanvasPoint,
      patch?: Partial<CanvasNodeData>,
    ) => CanvasNodeData;
    pushToast: (toast: Omit<ToastMessage, 'id'>) => void;
  };
}

export function useWorkflowCanvasInteractionControllers({
  refs,
  graph,
  providers,
  menus,
  panMode,
  viewport,
  culling,
  interactionDom,
  selection,
  previews,
  dragNodes,
  commands,
}: UseWorkflowCanvasInteractionControllersOptions) {
  const resolveNodeDragSnap = useStableEvent((input: NodeDragSnapInput) => snapDragToNodes(
    input.draggedIdSet,
    input.originBounds,
    input.nodes,
    input.dx,
    input.dy,
    input.zoom,
    input.enableNodeSnap,
    input.spatialIndex,
  ));
  const handleNodeDragFirstMove = useStableEvent((session: NodeDragSession) => {
    interactionDom.beginInteraction();
    interactionDom.setNodeDraggingDomState(true);
    previews.markDraggingNodes(session.draggedIdSet);
    dragNodes.setDraggingNodeIds(session.draggedIdSet);
  });
  const nodeDragController = useNodeDragController({
    nodesRef: refs.nodesRef,
    viewportRef: refs.viewportRef,
    spatialIndexRef: refs.spatialIndexRef,
    imageNodeCountRef: refs.imageNodeCountRef,
    enableAlignmentSnapDuringDrag: ENABLE_NODE_ALIGNMENT_SNAP_DURING_DRAG,
    nodeSnapMaxNodes: NODE_SNAP_MAX_NODES,
    nodeSnapMaxImages: NODE_SNAP_MAX_IMAGES,
    edgeSyncInterval: NODE_DRAG_EDGE_SYNC_INTERVAL,
    snapDrag: resolveNodeDragSnap,
    applyNodePreviewPositions: dragNodes.applyNodePreviewPositions,
    applySnapGuidePreview: dragNodes.applySnapGuidePreview,
    onFirstMove: handleNodeDragFirstMove,
  });

  const connectCanvasNodes = useWorkflowCanvasConnectNodes({
    canvasEdges: graph.canvasEdges,
    addCanvasEdge: commands.canvasCommands.addEdge,
  });
  const connection = useWorkflowCanvasConnectionController({
    dragRef: refs.dragRef,
    nodes: graph.nodes,
    nodesRef: refs.nodesRef,
    pendingReferenceRerunNodeIdsRef: refs.pendingReferenceRerunNodeIdsRef,
    beginInteraction: interactionDom.beginInteraction,
    setMenu: menus.setMenu,
    setConnectionActionMenu: menus.setConnectionActionMenu,
    toWorld: viewport.toWorld,
    clientToWorld: (clientX, clientY) => viewport.clientToWorld(clientX, clientY, refs.viewportRef.current),
    applyConnectionDraftPreview: previews.applyConnectionDraftPreview,
    selectCanvasNode: selection.selectCanvasNode,
    capturePointer: interactionDom.capturePointer,
    connectCanvasNodes,
    pushToast: commands.pushToast,
  });
  const dragFrame = useWorkflowCanvasDragFrameController({
    dragRef: refs.dragRef,
    selectionBoxRef: refs.selectionBoxRef,
    nodesRef: refs.nodesRef,
    viewportRef: refs.viewportRef,
    nodeDragController,
    cullingEnabled: culling.enabled,
    cullingOverscanScreen: culling.overscanScreen,
    beginInteraction: interactionDom.beginInteraction,
    applyInteractionDomState: interactionDom.applyInteractionDomState,
    capturePointer: interactionDom.capturePointer,
    normalizeCanvasViewport: viewport.normalizeCanvasViewport,
    applyViewport: viewport.applyViewport,
    maybeSyncPanCullingViewport: viewport.maybeSyncPanCullingViewport,
    toCanvasScreen: viewport.toCanvasScreen,
    clientToWorld: viewport.clientToWorld,
    applySelectionPreview: previews.applySelectionPreview,
    applyNodePreviewSizes: previews.applyNodePreviewSizes,
    clearSnapGuidePreview: previews.clearSnapGuidePreview,
    applyConnectionDraftAtClientPoint: connection.applyConnectionDraftAtClientPoint,
    updateConnectTargetPreview: connection.updateConnectTargetPreview,
  });
  const dragStart = useWorkflowCanvasDragStartController({
    dragRef: refs.dragRef,
    selectionBoxRef: refs.selectionBoxRef,
    nodes: graph.nodes,
    selectedCanvasNodeIds: graph.selectedCanvasNodeIds,
    canvasPanModeRef: panMode.canvasPanModeRef,
    spacePanActiveRef: panMode.spacePanActiveRef,
    generatedHistoryPanelOpen: menus.generatedHistoryPanelOpen,
    setGeneratedHistoryPanelOpen: menus.setGeneratedHistoryPanelOpen,
    setMenu: menus.setMenu,
    setConnectionActionMenu: menus.setConnectionActionMenu,
    nodeDragController,
    beginInteraction: interactionDom.beginInteraction,
    beginPanInteraction: dragFrame.beginPanInteraction,
    focusCanvas: interactionDom.focusCanvas,
    capturePointer: interactionDom.capturePointer,
    setSelectingDomState: interactionDom.setSelectingDomState,
    markDraggingNodes: previews.markDraggingNodes,
    setDraggingNodeIds: dragNodes.setDraggingNodeIds,
    selectCanvasNode: selection.selectCanvasNode,
    selectCanvasEdge: selection.selectCanvasEdge,
    beginCanvasTransaction: commands.canvasCommands.beginTransaction,
    toCanvasScreen: viewport.toCanvasScreen,
    toWorld: viewport.toWorld,
    applySelectionPreview: previews.applySelectionPreview,
  });
  const contextMenu = useWorkflowCanvasContextMenuCommands({
    canvasRef: refs.canvasRef,
    nodesRef: refs.nodesRef,
    textProviders: providers.textProviders,
    imageProviders: providers.imageProviders,
    activeImageProviderId: providers.activeImageProviderId,
    addCanvasNode: commands.addCanvasNode,
    connectCanvasNodes,
    selectCanvasNode: selection.selectCanvasNode,
    selectCanvasEdge: selection.selectCanvasEdge,
    setMenu: menus.setMenu,
    setConnectionActionMenu: menus.setConnectionActionMenu,
    toWorld: viewport.toWorld,
    pushToast: commands.pushToast,
  });
  const finalizer = useWorkflowCanvasInteractionFinalizer({
    dragRef: refs.dragRef,
    dragPointRef: dragFrame.dragPointRef,
    selectionBoxRef: refs.selectionBoxRef,
    suppressNodeClickSelectionRef: refs.suppressNodeClickSelectionRef,
    previewSizesRef: refs.previewSizesRef,
    viewportRef: refs.viewportRef,
    spatialIndexRef: refs.spatialIndexRef,
    viewport: viewport.current,
    selectedCanvasNodeIds: graph.selectedCanvasNodeIds,
    nodeDragController,
    canvasCommands: commands.canvasCommands,
    flushPendingDragFrame: dragFrame.flushPendingDragFrame,
    releasePointer: interactionDom.releasePointer,
    updateSelectionBox,
    toCanvasScreen: viewport.toCanvasScreen,
    clientToWorld: viewport.clientToWorld,
    selectCanvasNodes: selection.selectCanvasNodes,
    selectCanvasNode: selection.selectCanvasNode,
    completeConnection: connection.completeConnection,
    normalizeCanvasViewport: viewport.normalizeCanvasViewport,
    applyViewport: viewport.applyViewport,
    syncCullingViewport: viewport.syncCullingViewport,
    commitViewportInteraction: viewport.commitViewportInteraction,
    applyInteractionDomState: interactionDom.applyInteractionDomState,
    clearSnapGuidePreview: previews.clearSnapGuidePreview,
    clearSelectionPreview: previews.clearSelectionPreview,
    clearConnectionDraftPreview: previews.clearConnectionDraftPreview,
    clearConnectTargetPreview: connection.clearConnectTargetPreview,
    clearDraggingNodes: previews.clearDraggingNodes,
    clearDraggingNodeIds: dragNodes.clearDraggingNodeIds,
    setNodeDraggingDomState: interactionDom.setNodeDraggingDomState,
    setSelectingDomState: interactionDom.setSelectingDomState,
    scheduleDeferredSelectionSync: selection.scheduleDeferredSelectionSync,
    clearNodePreviewPositions: previews.clearNodePreviewPositions,
    clearNodePreviewSizes: previews.clearNodePreviewSizes,
    applyNodePositions: useCanvasDataStore.getState().applyNodePositions,
    syncConnectedEdgeDomPositions: previews.syncConnectedEdgeDomPositions,
  });
  const stableFinalizeCapturedPointerInteraction = useStableEvent(finalizer.finalizeCapturedPointerInteraction);
  const handleLostPointerCapture = useStableEvent(() => {
    finalizer.finalizeInteraction(undefined, {
      completeConnection: false,
      releasePointer: false,
      commitPreview: false,
    });
  });
  const zoomCanvas = useWorkflowCanvasWheelZoom({
    viewportRef: refs.viewportRef,
    toCanvasScreen: viewport.toCanvasScreen,
    zoomViewportAtScreenPoint: viewport.zoomViewportAtScreenPoint,
    beginInteraction: interactionDom.beginInteraction,
    scheduleInteractionCommit: interactionDom.scheduleInteractionCommit,
  });

  useWorkflowCanvasWindowPointerEvents({
    canvasRef: refs.canvasRef,
    dragRef: refs.dragRef,
    scheduleDragFrame: dragFrame.scheduleDragFrame,
    finalizeCapturedPointerInteraction: stableFinalizeCapturedPointerInteraction,
  });

  return {
    startConnect: connection.startConnect,
    startNodeDrag: dragStart.startNodeDrag,
    startNodeResize: dragStart.startNodeResize,
    startCanvasPointer: dragStart.startCanvasPointer,
    moveDrag: dragFrame.moveDrag,
    stopDrag: finalizer.stopDrag,
    cancelDrag: finalizer.cancelDrag,
    handleLostPointerCapture,
    createNodeFromConnectionAction: contextMenu.createNodeFromConnectionAction,
    openContextMenu: contextMenu.openContextMenu,
    openMenuOnCanvasDoubleClick: contextMenu.openMenuOnCanvasDoubleClick,
    zoomCanvas,
  };
}
