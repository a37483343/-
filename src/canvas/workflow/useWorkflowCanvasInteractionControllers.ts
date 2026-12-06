import { useStableEvent } from '../hooks/useStableCanvasValues';
import { useNodeDragController, type NodeDragSnapInput } from '../hooks/useNodeDragController';
import type { CanvasSnapFeedback, CanvasSnapGuide } from '../../hooks/useCanvasInteractionLayer';
import { updateSelectionBox, type CanvasInteractionDragState } from '../features/interaction/canvasInteractionSession';
import type { CanvasSpatialIndex } from '../canvasSpatialIndex';
import type { NodeDragSession } from '../hooks/useNodeDragController';
import type { SelectionBox } from '../features/selection/selectionBox';
import type { ProviderConfig } from '../../services/llm';
import type {
  CanvasEdgeData,
  CanvasNodeData,
  CanvasNodeType,
  CanvasPanMode,
  CanvasPoint,
  CanvasSize,
  CanvasViewport,
  ImageProviderConfig,
} from '../../types';
import type { ToastMessage } from '../../store/toastStore';
import type { CanvasEdgeInput } from '../commands/graphCommands';
import type { ConnectionActionMenuState } from '../../components/canvas/CanvasContextMenus';
import { useWorkflowCanvasConnectNodes } from './useWorkflowCanvasConnectNodes';
import { useWorkflowCanvasBatchConnectNodes } from './useWorkflowCanvasBatchConnectNodes';
import { useWorkflowCanvasConnectionController } from './useWorkflowCanvasConnectionController';
import { useWorkflowCanvasContextMenuCommands } from './useWorkflowCanvasContextMenuCommands';
import { useWorkflowCanvasDragFrameController } from './useWorkflowCanvasDragFrameController';
import { useWorkflowCanvasDragStartController } from './useWorkflowCanvasDragStartController';
import { useWorkflowCanvasInteractionFinalizer } from './useWorkflowCanvasInteractionFinalizer';
import { useWorkflowCanvasWheelZoom } from './useWorkflowCanvasWheelZoom';
import { useWorkflowCanvasWindowPointerEvents } from './useWorkflowCanvasWindowPointerEvents';
import { boundsForDraggedNodes, snapDragToNodes } from './workflowCanvasSnap';
import {
  ENABLE_NODE_ALIGNMENT_SNAP_DURING_DRAG,
  MULTI_NODE_DRAG_EDGE_SYNC_INTERVAL,
  NODE_DRAG_EDGE_SYNC_INTERVAL,
  NODE_SNAP_MAX_IMAGES,
  NODE_SNAP_MAX_NODES,
} from './workflowCanvasConstants';
import { useEffect, type MutableRefObject, type RefObject, type Dispatch, type SetStateAction } from 'react';
import { CANVAS_PERF_ENABLED, markCanvasPerf } from '../../utils/canvasPerf';
import { deferWorkflowPersistence } from '../../store/workflowStore';
import type { CanvasNodePieMenuState } from '../features/create-menu/canvasNodePieMenu';

type DragState = CanvasInteractionDragState;

interface CanvasCommandsLike {
  addEdge: (edge: CanvasEdgeInput) => CanvasEdgeData | undefined;
  addEdges: (edges: CanvasEdgeInput[]) => CanvasEdgeData[];
  beginTransaction: (kind: string, meta?: Record<string, unknown>) => void;
  commitMoveNodes: (positions: Array<{ id: string; position: CanvasPoint }>) => void;
  commitPatchNode: (id: string, patch: { size: CanvasSize }) => void;
  commitTransaction: () => void;
  cancelTransaction: () => void;
}

interface CanvasPerfBenchmarkApi {
  selectNodes: (nodeIds: string[]) => Promise<{ ok: boolean; selectedNodeIds?: string[]; reason?: string }>;
  dragNode: (options: {
    nodeId: string;
    deltaX?: number;
    deltaY?: number;
    frames?: number;
  }) => Promise<{ ok: boolean; reason?: string }>;
}

declare global {
  interface Window {
    __canvasPerfBenchmark?: CanvasPerfBenchmarkApi;
    __canvasPerfInteractionProbe?: {
      markPhase?: (name: string) => void;
    };
  }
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
    setMenu: Dispatch<SetStateAction<CanvasNodePieMenuState | null>>;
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
    beginNodeDragInteraction: () => void;
    beginViewportPanInteraction: () => void;
    beginViewportZoomInteraction: () => void;
    beginSelectionInteraction: () => void;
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
    onMarqueeSelectionComplete?: (ids: string[]) => void;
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
    markMovingNodes: (nodeIds: Iterable<string>) => void;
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
      options?: { syncEdges?: boolean; syncRaster?: boolean; syncEdgeHitPath?: boolean },
    ) => void;
    applySnapGuidePreview: (guides: CanvasSnapGuide[], feedback?: CanvasSnapFeedback) => void;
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
    interactionDom.beginNodeDragInteraction();
    previews.markMovingNodes(session.draggedIdSet);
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
    multiNodeEdgeSyncInterval: MULTI_NODE_DRAG_EDGE_SYNC_INTERVAL,
    snapDrag: resolveNodeDragSnap,
    applyNodePreviewPositions: dragNodes.applyNodePreviewPositions,
    applySnapGuidePreview: dragNodes.applySnapGuidePreview,
    onFirstMove: handleNodeDragFirstMove,
  });

  const connectCanvasNodes = useWorkflowCanvasConnectNodes({
    canvasEdges: graph.canvasEdges,
    addCanvasEdge: commands.canvasCommands.addEdge,
  });
  const connectCanvasNodeBatch = useWorkflowCanvasBatchConnectNodes({
    nodesRef: refs.nodesRef,
    canvasEdges: graph.canvasEdges,
    addCanvasEdges: commands.canvasCommands.addEdges,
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
    connectCanvasNodeBatch,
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
    beginViewportPanInteraction: interactionDom.beginViewportPanInteraction,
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
    beginSelectionInteraction: interactionDom.beginSelectionInteraction,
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
    onMarqueeSelectionComplete: selection.onMarqueeSelectionComplete,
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
    canvasRef: refs.canvasRef,
    viewportRef: refs.viewportRef,
    toCanvasScreen: viewport.toCanvasScreen,
    zoomViewportAtScreenPoint: viewport.zoomViewportAtScreenPoint,
    applyViewport: viewport.applyViewport,
    beginViewportZoomInteraction: interactionDom.beginViewportZoomInteraction,
    beginViewportPanInteraction: interactionDom.beginViewportPanInteraction,
    scheduleInteractionCommit: interactionDom.scheduleInteractionCommit,
  });

  useWorkflowCanvasWindowPointerEvents({
    canvasRef: refs.canvasRef,
    dragRef: refs.dragRef,
    scheduleDragFrame: dragFrame.scheduleDragFrame,
    finalizeCapturedPointerInteraction: stableFinalizeCapturedPointerInteraction,
  });

  const runBenchmarkNodeDrag = useStableEvent(async ({
    nodeId,
    deltaX = 260,
    deltaY = 140,
    frames = 12,
  }: {
    nodeId: string;
    deltaX?: number;
    deltaY?: number;
    frames?: number;
  }) => {
    if (refs.dragRef.current) {
      return { ok: false, reason: 'interaction-active' };
    }
    const node = refs.nodesRef.current.find((item) => item.id === nodeId);
    if (!node) {
      return { ok: false, reason: 'node-not-found' };
    }
    const frameCount = Math.max(1, Math.round(frames));
    const pointerId = 700001;
    const dragIds = graph.selectedCanvasNodeIds.includes(nodeId) ? graph.selectedCanvasNodeIds : [nodeId];
    const dragIdSet = new Set(dragIds);
    const nodeOrigins = refs.nodesRef.current
      .filter((item) => dragIdSet.has(item.id))
      .map((item) => ({
        id: item.id,
        x: item.position.x,
        y: item.position.y,
        width: item.size.width,
        height: item.size.height,
      }));

    window.__canvasPerfInteractionProbe?.markPhase?.('activeStart');
    markCanvasPerf('nodeDrag.pointerdown');
    deferWorkflowPersistence();
    nodeDragController.start({
      pointerId,
      sourceNodeId: nodeId,
      startX: 0,
      startY: 0,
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
      pendingSelection: undefined,
    });
    commands.canvasCommands.beginTransaction('benchmark-drag-nodes', { nodeIds: dragIds });
    refs.dragRef.current = { kind: 'node', pointerId };

    for (let step = 1; step <= frameCount; step += 1) {
      nodeDragController.scheduleDelta((deltaX * step) / frameCount, (deltaY * step) / frameCount);
      await new Promise((resolve) => window.requestAnimationFrame(resolve));
    }

    window.__canvasPerfInteractionProbe?.markPhase?.('activeEnd');
    finalizer.finalizeCapturedPointerInteraction(pointerId, {
      completeConnection: false,
      releasePointer: false,
    });
    await new Promise((resolve) => window.requestAnimationFrame(resolve));
    return { ok: true };
  });
  const selectBenchmarkNodes = useStableEvent(async (nodeIds: string[]) => {
    const existingIds = new Set(refs.nodesRef.current.map((node) => node.id));
    const selectedNodeIds = nodeIds.filter((nodeId) => existingIds.has(nodeId));
    if (selectedNodeIds.length !== nodeIds.length) {
      return { ok: false, selectedNodeIds, reason: 'missing-node' };
    }
    selection.selectCanvasNodes(selectedNodeIds);
    await new Promise((resolve) => window.requestAnimationFrame(resolve));
    await new Promise((resolve) => window.requestAnimationFrame(resolve));
    return { ok: true, selectedNodeIds };
  });

  useEffect(() => {
    if (!CANVAS_PERF_ENABLED || typeof window === 'undefined') {
      return undefined;
    }
    const api: CanvasPerfBenchmarkApi = {
      selectNodes: selectBenchmarkNodes,
      dragNode: runBenchmarkNodeDrag,
    };
    window.__canvasPerfBenchmark = api;
    return () => {
      if (window.__canvasPerfBenchmark === api) {
        delete window.__canvasPerfBenchmark;
      }
    };
  }, [runBenchmarkNodeDrag, selectBenchmarkNodes]);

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
    connectMultiSelectionToTarget: connection.connectMultiSelectionToTarget,
    openContextMenu: contextMenu.openContextMenu,
    openMenuOnCanvasDoubleClick: contextMenu.openMenuOnCanvasDoubleClick,
    startCreateMenuGesture: contextMenu.startCreateMenuGesture,
    startMultiSelectionConnect: connection.startMultiSelectionConnect,
    zoomCanvas,
  };
}
