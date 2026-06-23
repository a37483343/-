import { useShallow } from 'zustand/react/shallow';
import type { PointerEvent, WheelEvent } from 'react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { PORTS } from '../canvas/nodeRegistry';
import {
  ECOMMERCE_POSTER_NODE_TYPE,
} from '../canvas/metaInstructionKinds';
import { buildCanvasSpatialIndex } from '../canvas/canvasSpatialIndex';
import {
  canvasStatusClass,
  canvasStatusTokenLabel as canvasStatusLabel,
} from '../canvas/render/canvasNodeStatus';
import {
  isReferenceInputHandle,
  referenceInputSlotLabel,
} from '../canvas/referenceInputSlots';
import {
  collectGeneratorReferenceAssetIds,
  previewAssetIdsForGeneratorSource,
} from '../canvas/generatorInputSources';
import { useCanvasInteractionLayer } from '../hooks/useCanvasInteractionLayer';
import { useCanvasCommands } from '../canvas/hooks/useCanvasCommands';
import { useCanvasRenderDiagnostics } from '../canvas/hooks/useCanvasRenderDiagnostics';
import {
  sameStringList,
  useLatestRef,
  useStableEvent,
} from '../canvas/hooks/useStableCanvasValues';
import { useNodeDragController, type NodeDragSession, type NodeDragSnapInput } from '../canvas/hooks/useNodeDragController';
import {
  boundsForRects,
  nodeRect,
  normalizeWheelDelta,
} from '../canvas/features/viewport/viewportGeometry';
import {
  type CanvasClipboard,
} from '../canvas/features/clipboard/canvasClipboard';
import {
  edgeTypeForInputPort,
  nextReferenceInputHandleForNode,
} from '../canvas/features/connection/connectionTargets';
import { useCanvasEdgeCutAction } from '../canvas/features/connection/useCanvasEdgeCutAction';
import {
  isInteractiveCanvasTarget,
  latestPointerClientPoint,
} from '../canvas/features/interaction/canvasInteractionTargets';
import {
  createPanDragState,
  resizedNodeSizeForDrag,
  selectedNodeIdsForSelectionBox,
  selectionWorldRect,
  updateSelectionBox,
  viewportForPanDrag,
  type CanvasInteractionDragState,
  type ResizeHandle,
} from '../canvas/features/interaction/canvasInteractionSession';
import type { SelectionBox } from '../canvas/features/selection/selectionBox';
import {
  previewAssetIdsForNode,
} from '../canvas/features/image-preview/imagePreviewState';
import { useSelectedImagePreviewActions } from '../canvas/features/image-preview/useSelectedImagePreviewActions';
import {
  isModelCallNode,
  isNodeError,
} from '../canvas/features/execution/nodeRunState';
import { uniqueAssetIds } from '../canvas/features/assets/nodeAssetIds';
import { useApiStore } from '../store/apiStore';
import {
  useAgentEngineStore,
  type CodexPanelMessage,
} from '../store/agentEngineStore';
import { useGeneratedHistoryStore } from '../store/generatedHistoryStore';
import { createWorkflowId, deferWorkflowPersistence, useWorkflowStore } from '../store/workflowStore';
import {
  selectWorkflowActiveImageProviderId,
  selectWorkflowActiveVideoProviderId,
  selectWorkflowCanvasPrefs,
  selectWorkflowCurrentProjectId,
  selectWorkflowImageProviders,
  selectWorkflowUndoCanvas,
  selectWorkflowVideoProviders,
  selectWorkflowViewport,
} from '../store/workflow/workflowSelectors';
import { selectCanvasEdges as selectCanvasDataEdges, selectCanvasNodes as selectCanvasDataNodes, useCanvasDataStore } from '../stores/canvasDataStore';
import { useCanvasDragStore } from '../stores/canvasDragStore';
import { useCanvasInteractionStore } from '../stores/canvasInteractionStore';
import { setCanvasInteractionMode } from '../stores/canvasInteractionModeStore';
import { releaseCanvasAssetPreviewUrls } from '../stores/canvasAssetStore';
import { useToastStore } from '../store/toastStore';
import type {
  CanvasEdgeHandle,
  CanvasNodeData,
  CanvasNodeType,
  CanvasPoint,
  CanvasViewport,
} from '../types';
import { readStorage } from '../utils/storage';
import {
  AI_ASSISTANT_COLLAPSED_KEY,
} from './AIAssistantSidebar';
import { CanvasTopbar } from './canvas/CanvasTopbar';
import {
  type ConnectionActionMenuState,
} from './canvas/CanvasContextMenus';
import { WorkflowCanvasDialogLayer } from './canvas/WorkflowCanvasDialogLayer';
import { WorkflowCanvasAssistantLayer } from './canvas/WorkflowCanvasAssistantLayer';
import { WorkflowCanvasOverlayLayer } from './canvas/WorkflowCanvasOverlayLayer';
import { AnnotationToolbar } from './canvas/AnnotationToolbar';
import { useWorkflowCanvasAssistantContext } from '../canvas/workflow/useWorkflowCanvasAssistantContext';
import { useWorkflowCanvasKnowledgeStatus } from '../canvas/workflow/useWorkflowCanvasKnowledgeStatus';
import { useWorkflowCanvasSystemAnnouncements } from '../canvas/workflow/useWorkflowCanvasSystemAnnouncements';
import { useWorkflowCanvasDropHandlers } from '../canvas/workflow/useWorkflowCanvasDropHandlers';
import { useWorkflowCanvasPreferences } from '../canvas/workflow/useWorkflowCanvasPreferences';
import { useWorkflowCanvasNodeInputState } from '../canvas/workflow/useWorkflowCanvasNodeInputState';
import { useWorkflowCanvasImagePreviewNodeCommands } from '../canvas/workflow/useWorkflowCanvasImagePreviewNodeCommands';
import { useWorkflowCanvasImagePreviewCommands } from '../canvas/workflow/useWorkflowCanvasImagePreviewCommands';
import { useWorkflowCanvasImageEditSession } from '../canvas/workflow/useWorkflowCanvasImageEditSession';
import { useWorkflowCanvasNodeCommands } from '../canvas/workflow/useWorkflowCanvasNodeCommands';
import { useWorkflowCanvasFileCommands } from '../canvas/workflow/useWorkflowCanvasFileCommands';
import { useWorkflowCanvasClipboardCommands } from '../canvas/workflow/useWorkflowCanvasClipboardCommands';
import { useWorkflowCanvasCleanupCommands } from '../canvas/workflow/useWorkflowCanvasCleanupCommands';
import { useWorkflowCanvasExecutionCommands } from '../canvas/workflow/useWorkflowCanvasExecutionCommands';
import { useWorkflowCanvasContextMenuCommands } from '../canvas/workflow/useWorkflowCanvasContextMenuCommands';
import { useWorkflowCanvasHistoryCommands } from '../canvas/workflow/useWorkflowCanvasHistoryCommands';
import { useWorkflowCanvasReferenceInputCommands } from '../canvas/workflow/useWorkflowCanvasReferenceInputCommands';
import { useWorkflowCanvasMetaInstructionCommands } from '../canvas/workflow/useWorkflowCanvasMetaInstructionCommands';
import { useWorkflowCanvasViewportController } from '../canvas/workflow/useWorkflowCanvasViewportController';
import { useWorkflowCanvasCodexImageWorkflow } from '../canvas/workflow/useWorkflowCanvasCodexImageWorkflow';
import { useWorkflowCanvasAnnotationCommands } from '../canvas/workflow/useWorkflowCanvasAnnotationCommands';
import { useAnnotationToolbarPlacement } from '../canvas/workflow/useAnnotationToolbarPlacement';
import { useWorkflowCanvasConnectionController } from '../canvas/workflow/useWorkflowCanvasConnectionController';
import { useWorkflowCanvasDragStartController } from '../canvas/workflow/useWorkflowCanvasDragStartController';
import { useWorkflowCanvasDerivedState } from '../canvas/workflow/useWorkflowCanvasDerivedState';
import { useWorkflowCanvasMinimap } from '../canvas/workflow/useWorkflowCanvasMinimap';
import { useWorkflowCanvasRenderState } from '../canvas/workflow/useWorkflowCanvasRenderState';
import { useWorkflowCanvasStableActions } from '../canvas/workflow/useWorkflowCanvasStableActions';
import { getWorkflowCanvasNodeTypeLabel } from '../canvas/workflow/workflowCanvasNodeLabels';
import {
  META_INSTRUCTION_DEFAULT_IMAGE_CONCURRENCY,
} from '../canvas/workflow/workflowCanvasGenerationConfig';
import { snapDragToNodes } from '../canvas/workflow/workflowCanvasSnap';
import { sizeForDisplayAspectRatio } from '../canvas/render/canvasNodeGeometry';
import {
  compatibleInputPortForTarget,
  edgePath,
  visibleConnectionHandleCenterPoint,
} from '../canvas/workflow/workflowCanvasGeometry';
import {
  CANVAS_IMAGE_CULLING_NODE_THRESHOLD,
  CANVAS_RASTER_IMAGE_CULLING_NODE_THRESHOLD,
  CANVAS_RASTER_IMAGE_LAYER_ENABLED,
  CANVAS_RASTER_IMAGE_LAYER_MIN_IMAGES,
  CANVAS_RASTER_IMAGE_RENDERER,
  ENABLE_NODE_ALIGNMENT_SNAP_DURING_DRAG,
  GENERATOR_INPUT_PORTS,
  NODE_DRAG_EDGE_SYNC_INTERVAL,
  NODE_SNAP_MAX_IMAGES,
  NODE_SNAP_MAX_NODES,
  WHEEL_ZOOM_INTENSITY,
} from '../canvas/workflow/workflowCanvasConstants';
import { CanvasViewport as CanvasViewportLayer } from '../canvas/layers/CanvasViewport';
import { EdgeLayer } from '../canvas/layers/EdgeLayer';
import { CanvasImageRasterLayer } from '../canvas/layers/CanvasImageRasterLayer';
import { InteractionLayer } from '../canvas/layers/InteractionLayer';
import { NodeLayer } from '../canvas/layers/NodeLayer';
import { CanvasAnnotationLayer } from '../canvas/layers/CanvasAnnotationLayer';
import { CanvasRasterImageLayerProvider } from '../canvas/image-layer/rasterImageLayerContext';
import type { ImagePreviewSelection } from './canvas/nodes/image-preview/ImagePreviewModal';
import { WorldSelectionLayer } from '../canvas/layers/SelectionLayer';

const EMPTY_CODEX_MESSAGES: CodexPanelMessage[] = [];
type DragState = CanvasInteractionDragState;

export function WorkflowCanvas() {
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const canvasGridRef = useRef<HTMLDivElement | null>(null);
  const worldElementRef = useRef<HTMLDivElement | null>(null);
  const apiSettingsRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const dragFrameRef = useRef<number | null>(null);
  const dragPointRef = useRef<{ clientX: number; clientY: number } | null>(null);
  const suppressNodeClickSelectionRef = useRef<string | null>(null);
  const canvasClipboardRef = useRef<CanvasClipboard | null>(null);
  const interactionCommitTimerRef = useRef<number | null>(null);
  const selectionBoxRef = useRef<SelectionBox | null>(null);
  const pendingReferenceRerunNodeIdsRef = useRef<Set<string>>(new Set());
  const deferredSelectionFrameRef = useRef<number | null>(null);
  const interactionActiveRef = useRef(false);
  const panningActiveRef = useRef(false);
  const capturedPointerIdRef = useRef<number | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; world: CanvasPoint; nodeId?: string; edgeId?: string } | null>(null);
  const [connectionActionMenu, setConnectionActionMenu] = useState<ConnectionActionMenuState | null>(null);
  const [logsOpen, setLogsOpen] = useState(false);
  const [aiAssistantCollapsed, setAiAssistantCollapsed] = useState(() => readStorage(AI_ASSISTANT_COLLAPSED_KEY, false));
  const {
    systemAnnouncement,
    seenAnnouncementVersion,
    announcementOpen,
    dismissSystemAnnouncement,
    openSystemAnnouncement,
  } = useWorkflowCanvasSystemAnnouncements();
  const {
    knowledgePanelOpen,
    setKnowledgePanelOpen,
    themeMode,
    toggleThemeMode,
    canvasPanMode,
    canvasPanModeRef,
    updateCanvasPanMode,
    spacePanActive,
    spacePanActiveRef,
  } = useWorkflowCanvasPreferences();
  const [expandedHistoryNodeIds, setExpandedHistoryNodeIds] = useState<Set<string>>(() => new Set());
  const [previewImage, setPreviewImage] = useState<ImagePreviewSelection | null>(null);
  const [apiSettingsOpen, setApiSettingsOpen] = useState(false);
  const [cleanupDialogOpen, setCleanupDialogOpen] = useState(false);
  const [cleanupRunning, setCleanupRunning] = useState(false);
  const storedNodes = useCanvasDataStore(selectCanvasDataNodes);
  const nodes = useMemo(() => storedNodes.filter((node) => node.type !== 'api'), [storedNodes]);
  const canvasEdges = useCanvasDataStore(selectCanvasDataEdges);
  const currentProjectId = useWorkflowStore(selectWorkflowCurrentProjectId);
  const {
    knowledgeRecordCount,
    knowledgeVectorStatus,
  } = useWorkflowCanvasKnowledgeStatus(currentProjectId);
  const selectedCanvasNodeIds = useCanvasInteractionStore((state) => state.selectedNodeIds);
  const selectedCanvasNodeIdSet = useMemo(() => new Set(selectedCanvasNodeIds), [selectedCanvasNodeIds]);
  const [deferredSelectedNodeIds, setDeferredSelectedNodeIds] = useState(() => selectedCanvasNodeIds);
  const selectedCanvasEdgeId = useCanvasInteractionStore((state) => state.selectedEdgeId);
  const viewport = useWorkflowStore(selectWorkflowViewport);
  const canvasPrefs = useWorkflowStore(selectWorkflowCanvasPrefs);
  const textProviders = useApiStore((state) => state.providers);
  const activeTextProviderId = useApiStore((state) => state.activeProviderId);
  const agentEngine = useAgentEngineStore((state) => state.engine);
  const codexMessages = useAgentEngineStore((state) => (
    currentProjectId ? state.messagesByProject[currentProjectId] ?? EMPTY_CODEX_MESSAGES : EMPTY_CODEX_MESSAGES
  ));
  const updateCodexMessage = useAgentEngineStore((state) => state.updateCodexMessage);
  const {
    imageProviders,
    activeImageProviderId,
    videoProviders,
    activeVideoProviderId,
  } = useWorkflowStore(useShallow((state) => ({
    imageProviders: selectWorkflowImageProviders(state),
    activeImageProviderId: selectWorkflowActiveImageProviderId(state),
    videoProviders: selectWorkflowVideoProviders(state),
    activeVideoProviderId: selectWorkflowActiveVideoProviderId(state),
  })));
  const selectCanvasNode = useCanvasInteractionStore((state) => state.selectNode);
  const selectCanvasNodes = useCanvasInteractionStore((state) => state.selectNodes);
  const selectCanvasEdge = useCanvasInteractionStore((state) => state.selectEdge);
  const setHoveredEdgeId = useCanvasInteractionStore((state) => state.setHoveredEdgeId);
  const draggingCanvasNodeIds = useCanvasDragStore((state) => state.draggingNodeIds);
  const setDraggingNodeIds = useCanvasDragStore((state) => state.setDraggingNodeIds);
  const clearDraggingNodeIds = useCanvasDragStore((state) => state.clearDraggingNodeIds);
  const undoCanvas = useWorkflowStore(selectWorkflowUndoCanvas);
  const pushToast = useToastStore((state) => state.pushToast);
  const generatedHistoryPanelOpen = useGeneratedHistoryStore((state) => state.panelOpen);
  const setGeneratedHistoryPanelOpen = useGeneratedHistoryStore((state) => state.setPanelOpen);
  const canvasCommands = useCanvasCommands();
  const addCanvasNode = canvasCommands.addNode;
  const updateCanvasNode = canvasCommands.patchNode;
  const updateCanvasNodesBatch = canvasCommands.patchNodes;
  const deleteCanvasNodes = canvasCommands.deleteNodes;
  const addCanvasEdge = canvasCommands.addEdge;
  const deleteCanvasEdge = canvasCommands.deleteEdge;
  const setCanvasGraph = canvasCommands.setGraph;
  const clearCanvasGraph = canvasCommands.clearGraph;
  const updateCanvasPrefs = canvasCommands.updatePrefs;
  const setViewport = canvasCommands.setViewport;
  const commitViewport = canvasCommands.commitViewport;
  const resetViewport = canvasCommands.resetViewport;
  const selectedCanvasNodeIdsRef = useLatestRef(selectedCanvasNodeIds);
  const selectedCanvasEdgeIdRef = useLatestRef(selectedCanvasEdgeId);
  const canvasEdgesRef = useLatestRef(canvasEdges);
  useCanvasRenderDiagnostics('WorkflowCanvas', {
    nodes: nodes.length,
    edges: canvasEdges.length,
    selectedNodes: selectedCanvasNodeIds.length,
    selectedEdge: Boolean(selectedCanvasEdgeId),
    logsOpen,
    knowledgePanelOpen,
  });

  function flushDeferredSelectionToLatest() {
    setDeferredSelectedNodeIds((current) => (
      sameStringList(current, selectedCanvasNodeIdsRef.current) ? current : selectedCanvasNodeIdsRef.current
    ));
  }

  function scheduleDeferredSelectionSync() {
    if (typeof window === 'undefined') {
      flushDeferredSelectionToLatest();
      return;
    }
    if (deferredSelectionFrameRef.current !== null) {
      window.cancelAnimationFrame(deferredSelectionFrameRef.current);
      deferredSelectionFrameRef.current = null;
    }
    deferredSelectionFrameRef.current = window.requestAnimationFrame(() => {
      deferredSelectionFrameRef.current = null;
      flushDeferredSelectionToLatest();
    });
  }

  useEffect(() => {
    if (!apiSettingsOpen) {
      return undefined;
    }

    function closeOnOutsidePointer(event: globalThis.PointerEvent) {
      if (event.target instanceof Node && apiSettingsRef.current?.contains(event.target)) {
        return;
      }
      if (event.target instanceof Element && event.target.closest('.canvas-api-settings-toggle')) {
        return;
      }
      setApiSettingsOpen(false);
    }

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setApiSettingsOpen(false);
      }
    }

    window.addEventListener('pointerdown', closeOnOutsidePointer);
    window.addEventListener('keydown', closeOnEscape);
    return () => {
      window.removeEventListener('pointerdown', closeOnOutsidePointer);
      window.removeEventListener('keydown', closeOnEscape);
    };
  }, [apiSettingsOpen]);

  useEffect(() => {
    pendingReferenceRerunNodeIdsRef.current.clear();
  }, [currentProjectId]);

  const nodeById = useMemo(
    () => new Map(nodes.map((node) => [node.id, node])),
    [nodes],
  );
  const {
    editingImageNode,
    openImageEditWorkspace,
    closeImageEditWorkspace,
  } = useWorkflowCanvasImageEditSession({
    currentProjectId,
    nodeById,
    selectCanvasNode,
    closeImagePreview: () => setPreviewImage(null),
  });
  const {
    openImagePreview,
    openImageEdit,
    navigateImagePreview,
    downloadImageAsset,
  } = useWorkflowCanvasImagePreviewCommands({
    nodes,
    setPreviewImage,
    openImageEditWorkspace,
    pushToast,
  });

  const spatialIndex = useMemo(() => buildCanvasSpatialIndex(nodes), [nodes]);

  const {
    inputReferenceAssetIdsByNodeId,
    inputPreviewAssetIdsByNodeId,
    inputPreviewSourceStateByNodeId,
    inputReferenceSlotsByNodeId,
    inputSummaryByNodeId,
    inputTextSourcesByNodeId,
  } = useWorkflowCanvasNodeInputState({
    nodes,
    canvasEdges,
    nodeById,
  });

  const {
    selectedNodes,
    selectedNode,
    deferredSelectedNodes,
    deferredInspectorNode,
    deferredSelectedNodeSummaries,
    deferredSelectedImageGeneratorCount,
    deferredSelectedImageGeneratorRunningCount,
    knowledgeGraph,
    imageNodeCount,
    activeTextProvider,
    selectedBounds,
    lowEffects,
  } = useWorkflowCanvasDerivedState({
    nodes,
    canvasEdges,
    nodeById,
    selectedCanvasNodeIds,
    deferredSelectedNodeIds,
    knowledgePanelOpen,
    textProviders,
    activeTextProviderId,
  });
  const {
    selectedNodeContextText,
    selectedNodeContextImages,
    codexGeneratedImageAssetIds,
  } = useWorkflowCanvasAssistantContext({
    selectedNodes: deferredSelectedNodes,
    nodes,
    canvasEdges,
  });
  const {
    selectedImagePreviewNodes,
    selectedImagePreviewEditNode,
    selectedImagePreviewDownloadTarget,
    selectedHiddenImagePreviewCount,
    selectedCollapsedImagePreviewCount,
    setSelectedImagePreviewMode,
    restoreSelectedImagePreviews,
    openSelectedImagePreviewEdit,
    downloadSelectedImagePreview,
  } = useSelectedImagePreviewActions({
    selectedNodes: deferredSelectedNodes,
    inputPreviewAssetIdsByNodeId,
    patchNodes: updateCanvasNodesBatch,
    pushToast,
    onOpenImageEdit: openImageEdit,
    onDownloadImage: downloadImageAsset,
  });
  const rasterImageLayerEnabled =
    CANVAS_RASTER_IMAGE_LAYER_ENABLED && imageNodeCount >= CANVAS_RASTER_IMAGE_LAYER_MIN_IMAGES;
  const imageCullingNodeThreshold = rasterImageLayerEnabled
    ? CANVAS_RASTER_IMAGE_CULLING_NODE_THRESHOLD
    : CANVAS_IMAGE_CULLING_NODE_THRESHOLD;
  const {
    canvasSize,
    liveViewport,
    cullingViewport,
    viewportRef,
    applyViewportDom,
    applyViewport,
    commitViewportInteraction,
    beginPanViewportSync,
    endPanViewportSync,
    normalizeCanvasViewport,
    syncCullingViewport,
    maybeSyncPanCullingViewport,
    toWorld,
    toCanvasScreen,
    clientToWorld,
    zoomViewportAtScreenPoint,
    zoomViewportFromCenter,
    fitCanvasContent,
    focusViewportAtWorldPoint,
  } = useWorkflowCanvasViewportController({
    canvasRef,
    worldRef: worldElementRef,
    gridRef: canvasGridRef,
    viewport,
    nodes,
    currentProjectId,
    setViewport,
    commitViewport,
    resetViewport,
    dragRef,
    panningActiveRef,
    syncViewportDeps: [
      aiAssistantCollapsed,
      agentEngine,
      canvasPrefs.showMinimap,
      logsOpen,
      nodes,
    ],
  });
  const {
    edgeCutAction,
    clearEdgeCutHideTimer,
    showEdgeCutAction,
    scheduleHideEdgeCutAction,
    cutCanvasEdge,
    hideEdgeCutAction,
  } = useCanvasEdgeCutAction({
    canvasRef,
    viewportRef,
    selectedEdgeIdRef: selectedCanvasEdgeIdRef,
    deleteCanvasEdge,
    selectCanvasEdge,
    setHoveredEdgeId,
  });

  const {
    minimapNodes,
    minimapViewportOverlayStyle,
    focusMinimapPoint,
  } = useWorkflowCanvasMinimap({
    showMinimap: canvasPrefs.showMinimap,
    nodes,
    canvasSize,
    viewport: liveViewport,
    focusViewportAtWorldPoint,
  });

  const {
    imageHeavyCullingEnabled,
    cullingEnabled,
    cullingOverscanScreen,
    cullingRect,
    visibleCanvasNodeIds,
    visibleNodeIds,
    nodeHandlePointForEdge,
    renderableCanvasEdges,
    visibleEdgeIds,
  } = useWorkflowCanvasRenderState({
    nodes,
    canvasEdges,
    nodeById,
    inputReferenceSlotsByNodeId,
    spatialIndex,
    canvasSize,
    cullingViewport,
    selectedCanvasNodeIds,
    selectedCanvasEdgeId,
    edgeCutActionEdgeId: edgeCutAction?.edgeId,
    menuNodeId: menu?.nodeId,
    connectionActionFromNodeId: connectionActionMenu?.fromNodeId,
    draggingCanvasNodeIds,
    imageNodeCount,
    imageCullingNodeThreshold,
  });
  const nodesRef = useRef(nodes);
  const spatialIndexRef = useLatestRef(spatialIndex);
  const imageNodeCountRef = useLatestRef(imageNodeCount);
  const {
    createAutoImagePreviewNode,
    finalizeAutoImagePreviewNode,
  } = useWorkflowCanvasImagePreviewNodeCommands({
    nodesRef,
    canvasEdgesRef,
    addCanvasNode,
    addCanvasEdge,
    updateCanvasNode,
    getLatestCanvasNodes: () => useWorkflowStore.getState().canvasNodes,
  });
  const {
    generateForNode,
    runCanvasNodeWithImagePreview,
    runSelectedGeneratorNodes,
    runSelectedNode,
    stopRunningNodes,
  } = useWorkflowCanvasExecutionCommands({
    nodes,
    selectedNode,
    nodesRef,
    selectedCanvasNodeIdsRef,
    selectedCanvasEdgeIdRef,
    selectCanvasNode,
    selectCanvasNodes,
    selectCanvasEdge,
    updateCanvasNode,
    createAutoImagePreviewNode,
    finalizeAutoImagePreviewNode,
    metaInstructionDefaultImageConcurrency: META_INSTRUCTION_DEFAULT_IMAGE_CONCURRENCY,
    pushToast,
  });
  const {
    previewSizesRef,
    applyNodePreviewPositions,
    applyNodePreviewSizes,
    applySelectionPreview,
    clearSelectionPreview,
    applyConnectionDraftPreview,
    clearConnectionDraftPreview,
    applySnapGuidePreview,
    clearSnapGuidePreview,
    clearNodePreviewPositions,
    clearNodePreviewSizes,
    markDraggingNodes,
    clearDraggingNodes,
    registerNodeElement,
    registerEdgeElement,
    syncConnectedEdgeDomPositions,
    registerSelectionBoxElement,
    registerConnectionDraftElement,
    registerSnapGuideElement,
  } = useCanvasInteractionLayer({
    worldRef: worldElementRef,
    gridRef: canvasGridRef,
    nodes,
    edges: canvasEdges,
    nodeHandlePoint: nodeHandlePointForEdge,
    edgePath,
  });

  useLayoutEffect(() => {
    if (!selectedCanvasNodeIds.length) {
      return;
    }
    syncConnectedEdgeDomPositions(new Set(selectedCanvasNodeIds));
  }, [liveViewport, selectedCanvasNodeIds, syncConnectedEdgeDomPositions]);

  useLayoutEffect(() => {
    if (!nodes.length || !canvasEdges.length) {
      return;
    }
    syncConnectedEdgeDomPositions(new Set(nodes.map((node) => node.id)));
  }, [canvasEdges, nodeHandlePointForEdge, nodes, syncConnectedEdgeDomPositions]);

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
    beginInteraction();
    setNodeDraggingDomState(true);
    markDraggingNodes(session.draggedIdSet);
    setDraggingNodeIds(session.draggedIdSet);
  });
  const nodeDragController = useNodeDragController({
    nodesRef,
    viewportRef,
    spatialIndexRef,
    imageNodeCountRef,
    enableAlignmentSnapDuringDrag: ENABLE_NODE_ALIGNMENT_SNAP_DURING_DRAG,
    nodeSnapMaxNodes: NODE_SNAP_MAX_NODES,
    nodeSnapMaxImages: NODE_SNAP_MAX_IMAGES,
    edgeSyncInterval: NODE_DRAG_EDGE_SYNC_INTERVAL,
    snapDrag: resolveNodeDragSnap,
    applyNodePreviewPositions,
    applySnapGuidePreview,
    onFirstMove: handleNodeDragFirstMove,
  });

  useLayoutEffect(() => {
    const drag = dragRef.current;
    if (!drag) {
      return;
    }
    applyViewportDom(viewportRef.current, { syncGrid: drag.kind !== 'pan', syncRaster: true });
  });

  useLayoutEffect(() => {
    canvasRef.current?.classList.toggle('is-interacting', interactionActiveRef.current);
    canvasRef.current?.classList.toggle('is-panning', panningActiveRef.current);
  });

  useEffect(() => {
    nodesRef.current = nodes;
  }, [nodes]);

  useEffect(() => {
    if (deferredSelectionFrameRef.current !== null) {
      window.cancelAnimationFrame(deferredSelectionFrameRef.current);
      deferredSelectionFrameRef.current = null;
    }

    if (interactionActiveRef.current) {
      return undefined;
    }

    scheduleDeferredSelectionSync();

    return () => {
      if (deferredSelectionFrameRef.current !== null) {
        window.cancelAnimationFrame(deferredSelectionFrameRef.current);
        deferredSelectionFrameRef.current = null;
      }
    };
  }, [selectedCanvasNodeIds]);

  useEffect(() => {
    canvasClipboardRef.current = null;
    return () => {
      releaseCanvasAssetPreviewUrls();
    };
  }, [currentProjectId]);

  useEffect(() => () => {
    if (dragFrameRef.current !== null) {
      window.cancelAnimationFrame(dragFrameRef.current);
    }
    if (interactionCommitTimerRef.current !== null) {
      window.clearTimeout(interactionCommitTimerRef.current);
    }
  }, []);

  function applyInteractionDomState(active: boolean, panning = false) {
    interactionActiveRef.current = active;
    panningActiveRef.current = panning;
    canvasRef.current?.classList.toggle('is-interacting', active);
    canvasRef.current?.classList.toggle('is-panning', panning);
    setCanvasInteractionMode(panning ? 'pan' : active ? 'interacting' : 'idle');
    if (panning) {
      beginPanViewportSync();
    } else if (!active) {
      endPanViewportSync();
    }
  }

  function beginPanInteraction(clientX: number, clientY: number, pointerId: number) {
    beginInteraction();
    applyInteractionDomState(true, true);
    dragRef.current = createPanDragState({
      pointerId,
      clientX,
      clientY,
      viewport: viewportRef.current,
    });
    capturePointer(pointerId);
  }

  function setNodeDraggingDomState(active: boolean) {
    canvasRef.current?.classList.toggle('is-node-dragging', active);
  }

  function setSelectingDomState(active: boolean) {
    canvasRef.current?.classList.toggle('is-selecting', active);
  }

  function beginInteraction() {
    deferWorkflowPersistence();
    if (interactionCommitTimerRef.current !== null) {
      window.clearTimeout(interactionCommitTimerRef.current);
      interactionCommitTimerRef.current = null;
    }
    applyInteractionDomState(true, panningActiveRef.current);
  }

  function scheduleInteractionCommit(delay = 140) {
    if (interactionCommitTimerRef.current !== null) {
      window.clearTimeout(interactionCommitTimerRef.current);
    }
    interactionCommitTimerRef.current = window.setTimeout(() => {
      interactionCommitTimerRef.current = null;
      const nextViewport = viewportRef.current;
      applyInteractionDomState(false);
      commitViewportInteraction(nextViewport);
    }, delay);
  }

  function flushDragFrame() {
    dragFrameRef.current = null;
    const point = dragPointRef.current;
    const drag = dragRef.current;
    if (!point || !drag) {
      return;
    }

    const activeViewport = viewportRef.current;
    const activeNodes = nodesRef.current;

    if (drag.kind === 'pan') {
      const nextViewport = viewportForPanDrag(drag, point, activeViewport, normalizeCanvasViewport);
      applyViewport(nextViewport, { persist: false, syncGrid: true, syncRaster: true });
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
      const nextSize = resizedNodeSizeForDrag({
        drag,
        nodeType: node.type,
        point,
        zoom: activeViewport.zoom,
      });
      applyNodePreviewSizes(new Map([[drag.nodeId, nextSize]]));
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
  }

  function scheduleDragFrame(clientX: number, clientY: number) {
    dragPointRef.current = { clientX, clientY };
    if (dragFrameRef.current === null) {
      dragFrameRef.current = window.requestAnimationFrame(flushDragFrame);
    }
  }

  function flushPendingDragFrame() {
    if (dragRef.current?.kind === 'node') {
      nodeDragController.flushPendingFrame();
      return;
    }
    if (dragFrameRef.current !== null) {
      window.cancelAnimationFrame(dragFrameRef.current);
      flushDragFrame();
    }
  }

  async function deleteNodesWithAssets(ids: string[]) {
    const uniqueIds = Array.from(new Set(ids));
    deleteCanvasNodes(uniqueIds);
  }

  const closeCreateMenu = useCallback(() => setMenu(null), []);
  const closeConnectionActionMenu = useCallback(() => setConnectionActionMenu(null), []);
  const {
    addNode,
    addImageFile,
    addImageFiles,
    addAssistantImageAsset,
    addImageGenerationNode,
    addImagePreviewNode,
    createNodeFromGeneratedHistoryItem,
    importCanvasFile,
    clearCanvas,
    alignSelectedNodes,
  } = useWorkflowCanvasNodeCommands({
    addCanvasNode,
    updateCanvasNodesBatch,
    setCanvasGraph,
    clearCanvasGraph,
    applyViewport,
    selectCanvasNodes,
    imageProviders,
    activeImageProviderId,
    selectedNodes,
    selectedBounds,
    defaultMenuPosition: menu?.world,
    toWorld,
    closeCreateMenu,
    closeConnectionActionMenu,
    pushToast,
  });
  const {
    fileInputRef,
    canvasImportRef,
    openImageFilePicker,
    openCanvasImportPicker,
    handleImageFileChange,
    handleCanvasImportChange,
  } = useWorkflowCanvasFileCommands({
    addImageFiles,
    importCanvasFile,
    uploadPosition: menu?.world ?? { x: 140, y: 140 },
  });
  const {
    copyCanvasSelection,
    pasteCanvasClipboard,
    pasteImageAt,
    pasteImageFromClipboard,
  } = useWorkflowCanvasClipboardCommands({
    canvasClipboardRef,
    nodesRef,
    canvasEdgesRef,
    selectedCanvasNodeIdsRef,
    addImageFile,
    setCanvasGraph,
    selectCanvasNodes,
    createId: createWorkflowId,
    defaultMenuPosition: menu?.world,
    closeCreateMenu,
    closeConnectionActionMenu,
    pushToast,
  });

  const {
    dragOver,
    setDragOver,
    handleDragOver,
    handleDragLeave,
    handleDrop,
  } = useWorkflowCanvasDropHandlers({
    agentEngine,
    toWorld,
    addAssistantImageAsset,
    addImageFiles,
    pushToast,
  });
  const {
    openCleanupDialog,
    cleanupCanvas,
  } = useWorkflowCanvasCleanupCommands({
    currentProjectId,
    cleanupRunning,
    setCleanupRunning,
    setCleanupDialogOpen,
    updateCanvasNodesBatch,
    closeCreateMenu,
    closeConnectionActionMenu,
    closeImagePreview: () => setPreviewImage(null),
    hideEdgeCutAction,
    setDragOver,
    setLogsOpen,
    setExpandedHistoryNodeIds,
    clearSelectionPreview,
    clearConnectionDraftPreview,
    clearSnapGuidePreview,
    clearNodePreviewPositions,
    clearNodePreviewSizes,
    pushToast,
  });
  const {
    clearReferenceInputsForNode,
    reorderReferenceInputSlots,
  } = useWorkflowCanvasReferenceInputCommands({
    deleteCanvasEdge,
    setCanvasGraph,
    selectCanvasNode,
    pushToast,
  });
  const {
    toggleGenerationHistory,
    setHistoryItemAsOutput,
    createNodeFromHistoryItem,
    deleteHistoryItem,
  } = useWorkflowCanvasHistoryCommands({
    nodes,
    addCanvasNode,
    addCanvasEdge,
    updateCanvasNode,
    setExpandedHistoryNodeIds,
    pushToast,
  });

  const {
    appendPromptToSelectedNodes,
    writeToSelectedMetaInstructionNode,
  } = useWorkflowCanvasMetaInstructionCommands({
    nodes,
    nodesRef,
    selectedCanvasNodeIdsRef,
    textProviders,
    activeTextProviderId,
    imageProviders,
    updateCanvasNode,
    selectCanvasNodes,
    createAutoImagePreviewNode,
    runCanvasNodeWithImagePreview,
    pushToast,
  });

  const {
    codexAspectRatioDialog,
    resolveCodexAspectRatioChoice,
    createCodexImageWorkflow,
    stitchCodexImageWorkflow,
  } = useWorkflowCanvasCodexImageWorkflow({
    nodesRef,
    selectedCanvasNodeIdsRef,
    currentProjectId,
    codexMessages,
    aiAssistantCollapsed,
    addCanvasNode,
    addCanvasEdge,
    updateCanvasNode,
    selectCanvasNodes,
    runCanvasNodeWithImagePreview,
    toWorld,
    updateCodexMessage,
    pushToast,
  });

  const annotationCommands = useWorkflowCanvasAnnotationCommands({
    canvasRef,
    nodes,
    selectedNodeIds: selectedCanvasNodeIds,
    inputPreviewAssetIdsByNodeId,
    imageProviders,
    activeImageProviderId,
    toWorld,
    addNode: addCanvasNode,
    updateNode: updateCanvasNode,
    selectNodes: selectCanvasNodes,
    pushToast,
  });
  const annotationToolbarVisible = Boolean(
    annotationCommands.canAnnotateSelectedNode ||
      annotationCommands.annotationMode ||
      annotationCommands.toolbarExpanded,
  );
  const annotationToolbarPlacement = useAnnotationToolbarPlacement({
    canvasRef,
    targetNode: annotationCommands.selectedNode,
    viewport: liveViewport,
    canvasSize,
    visible: annotationToolbarVisible,
    expanded: annotationCommands.toolbarExpanded,
  });
  const annotationFocusNodeId = annotationCommands.annotationMode || annotationCommands.moveScaleMode
    ? annotationCommands.selectedNode?.id
    : undefined;
  const activeImageTool = annotationCommands.selectedNode
    ? annotationCommands.moveScaleMode
      ? { nodeId: annotationCommands.selectedNode.id, mode: 'move-scale' as const }
      : annotationCommands.annotationMode
        ? { nodeId: annotationCommands.selectedNode.id, mode: 'annotate' as const }
        : undefined
    : undefined;

  function connectCanvasNodes(
    fromNode: CanvasNodeData,
    fromHandle: CanvasEdgeHandle,
    fromPortId: string,
    toNode: CanvasNodeData,
    requestedToHandle?: CanvasEdgeHandle,
  ) {
    const toPortId = compatibleInputPortForTarget(fromNode, fromPortId, toNode);
    if (!toPortId) {
      return undefined;
    }
    const toHandle = toPortId === PORTS.generatorReferencesIn
      ? requestedToHandle && isReferenceInputHandle(requestedToHandle)
        ? requestedToHandle
        : nextReferenceInputHandleForNode(canvasEdges, toNode.id)
      : 'input';
    return addCanvasEdge({
      fromNodeId: fromNode.id,
      fromHandle,
      fromPortId,
      toNodeId: toNode.id,
      toHandle,
      toPortId,
      type: edgeTypeForInputPort(toPortId),
    });
  }

  const {
    applyConnectionDraftAtClientPoint,
    clearConnectTargetPreview,
    completeConnection,
    startConnect,
    updateConnectTargetPreview,
  } = useWorkflowCanvasConnectionController({
    dragRef,
    nodes,
    nodesRef,
    pendingReferenceRerunNodeIdsRef,
    beginInteraction,
    setMenu,
    setConnectionActionMenu,
    toWorld,
    clientToWorld: (clientX, clientY) => clientToWorld(clientX, clientY, viewportRef.current),
    applyConnectionDraftPreview,
    selectCanvasNode,
    capturePointer,
    connectCanvasNodes,
    pushToast,
  });

  const {
    startNodeDrag,
    startNodeResize,
    startCanvasPointer,
  } = useWorkflowCanvasDragStartController({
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
    beginPanInteraction,
    focusCanvas,
    capturePointer,
    setSelectingDomState,
    markDraggingNodes,
    setDraggingNodeIds,
    selectCanvasNode,
    selectCanvasEdge,
    beginCanvasTransaction: canvasCommands.beginTransaction,
    toCanvasScreen,
    toWorld,
    applySelectionPreview,
  });
  const {
    createNodeFromConnectionAction,
    openContextMenu,
    openMenuOnCanvasDoubleClick,
  } = useWorkflowCanvasContextMenuCommands({
    canvasRef,
    nodesRef,
    textProviders,
    imageProviders,
    activeImageProviderId,
    addCanvasNode,
    connectCanvasNodes,
    selectCanvasNode,
    selectCanvasEdge,
    setMenu,
    setConnectionActionMenu,
    toWorld,
    pushToast,
  });

  function capturePointer(pointerId: number) {
    try {
      if (!canvasRef.current?.hasPointerCapture(pointerId)) {
        canvasRef.current?.setPointerCapture(pointerId);
      }
      capturedPointerIdRef.current = pointerId;
    } catch {
      capturedPointerIdRef.current = pointerId;
    }
  }

  function releasePointer(pointerId: number) {
    try {
      if (canvasRef.current?.hasPointerCapture(pointerId)) {
        canvasRef.current.releasePointerCapture(pointerId);
      }
    } catch {
      // Pointer capture may already be released after a browser-level cancel.
    }
    if (capturedPointerIdRef.current === pointerId) {
      capturedPointerIdRef.current = null;
    }
  }

  function focusCanvas() {
    canvasRef.current?.focus({ preventScroll: true });
  }

  function handleNodeSelect(id: string, additive: boolean) {
    if (suppressNodeClickSelectionRef.current === id) {
      suppressNodeClickSelectionRef.current = null;
      return;
    }
    selectCanvasNode(id, additive ? 'toggle' : 'replace');
  }

  function moveDrag(event: PointerEvent<HTMLDivElement>) {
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
  }

  function commitLiveInteraction(drag: DragState | null) {
    if (drag?.kind === 'node') {
      const positions = nodeDragController.commit();
      if (positions.length) {
        useCanvasDataStore.getState().applyNodePositions(positions);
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
      commitViewportInteraction(viewportRef.current);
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
    options: { completeConnection?: boolean; completeSelection?: boolean; releasePointer?: boolean; commitPreview?: boolean } = {},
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
      selectCanvasNodes(finalSelectionBox.additive ? Array.from(new Set([...selectedCanvasNodeIds, ...selected])) : selected);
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
    if (options.commitPreview !== false && drag.kind === 'node' && nodeDragSession?.pendingSelection) {
      const pendingSelection = nodeDragSession.pendingSelection;
      if (!nodeDragSession.moved) {
        suppressNodeClickSelectionRef.current = pendingSelection.id;
        window.setTimeout(() => {
          if (suppressNodeClickSelectionRef.current === pendingSelection.id) {
            suppressNodeClickSelectionRef.current = null;
          }
        }, 0);
      }
      selectCanvasNode(
        pendingSelection.id,
        nodeDragSession.moved ? pendingSelection.dragMode : pendingSelection.clickMode,
      );
    }
    cleanupInteractionState();
  }

  function finalizeCapturedPointerInteraction(
    pointerId: number,
    options: { completeConnection?: boolean; completeSelection?: boolean; releasePointer?: boolean; commitPreview?: boolean } = {},
  ) {
    const drag = dragRef.current;
    if (!drag || drag.kind !== 'pan' || drag.pointerId !== pointerId) {
      return;
    }
    finalizeInteraction(undefined, options);
    if (options.releasePointer) {
      releasePointer(pointerId);
    }
  }

  useEffect(() => {
    if (typeof window === 'undefined') {
      return undefined;
    }

    function handleWindowPointerMove(event: globalThis.PointerEvent) {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== event.pointerId) {
        return;
      }
      if (drag.kind === 'pan') {
        event.preventDefault();
        scheduleDragFrame(event.clientX, event.clientY);
      }
    }

    function handleWindowPointerUp(event: globalThis.PointerEvent) {
      finalizeCapturedPointerInteraction(event.pointerId, {
        completeConnection: true,
        completeSelection: true,
        releasePointer: true,
      });
    }

    function handleWindowPointerCancel(event: globalThis.PointerEvent) {
      finalizeCapturedPointerInteraction(event.pointerId, {
        completeConnection: false,
        completeSelection: false,
        releasePointer: true,
        commitPreview: false,
      });
    }

    function handleWindowMouseDown(event: globalThis.MouseEvent) {
      if (event.button === 1 && canvasRef.current?.contains(event.target as Node | null)) {
        event.preventDefault();
      }
    }

    function handleWindowAuxClick(event: globalThis.MouseEvent) {
      if (event.button === 1) {
        event.preventDefault();
      }
    }

    window.addEventListener('pointermove', handleWindowPointerMove, { passive: false });
    window.addEventListener('pointerup', handleWindowPointerUp);
    window.addEventListener('pointercancel', handleWindowPointerCancel);
    window.addEventListener('mousedown', handleWindowMouseDown, { capture: true, passive: false });
    window.addEventListener('auxclick', handleWindowAuxClick, { capture: true });

    return () => {
      window.removeEventListener('pointermove', handleWindowPointerMove);
      window.removeEventListener('pointerup', handleWindowPointerUp);
      window.removeEventListener('pointercancel', handleWindowPointerCancel);
      window.removeEventListener('mousedown', handleWindowMouseDown, { capture: true });
      window.removeEventListener('auxclick', handleWindowAuxClick, { capture: true });
    };
  }, []);

  function stopDrag(event: PointerEvent<HTMLDivElement>) {
    finalizeInteraction(event, { completeConnection: true, completeSelection: true, releasePointer: true });
  }

  function cancelDrag(event: PointerEvent<HTMLDivElement>) {
    finalizeInteraction(event, { completeConnection: false, completeSelection: false, releasePointer: true, commitPreview: false });
  }

  function zoomCanvas(event: WheelEvent<HTMLDivElement>) {
    if (isInteractiveCanvasTarget(event.target)) {
      return;
    }
    event.preventDefault();
    const screenPoint = toCanvasScreen(event.clientX, event.clientY);
    const nextZoom = viewportRef.current.zoom * Math.exp(-normalizeWheelDelta(event) * WHEEL_ZOOM_INTENSITY);
    zoomViewportAtScreenPoint(nextZoom, screenPoint, { persist: false, syncRaster: true });
    beginInteraction();
    scheduleInteractionCommit();
  }

  const {
    stableStartNodeDrag,
    stableStartNodeResize,
    stableHandleNodeSelect,
    stableStartConnect,
    stableNodeDelete,
    stableNodeGenerate,
    stableRerunMetaInstructionBranches,
    stableOpenImagePreview,
    stableOpenImageEdit,
    stableHideSelectedImagePreviews,
    stableCollapseSelectedImagePreviews,
    stableRestoreSelectedImagePreviews,
    stableNavigateImagePreview,
    stableDownloadImage,
    stableOpenSelectedImagePreviewEdit,
    stableDownloadSelectedImagePreview,
    stableShowEdgeCutAction,
    stableScheduleHideEdgeCutAction,
    stableClearEdgeCutHideTimer,
    stableCutCanvasEdge,
    stableClearReferenceInputs,
    stableReorderReferenceInputSlots,
    stableOpenContextMenu,
    stableToggleApiSettings,
    stableCloseApiSettings,
    stableAddPromptNode,
    stableAddEcommercePosterNode,
    stableRunSelectedNode,
    stableRunSelectedGenerators,
    stableStopRunningNodes,
    stableOpenCanvasImport,
    stableOpenCleanupDialog,
    stableClearCanvas,
    stableToggleMinimap,
    stableToggleKnowledgePanel,
    stableOpenSystemAnnouncement,
    stableToggleThemeMode,
    stableToggleLogs,
    stableToggleTopbarCompact,
    stableCloseKnowledgePanel,
    stableCreateAssistantImageNode,
    stableCreateNodeFromGeneratedHistory,
    stableAppendPromptToSelectedNodes,
    stableCreateCodexImageWorkflow,
    stableStitchCodexImageWorkflow,
    stableWriteMetaInstructionNode,
    stableZoomOut,
    stableZoomIn,
    stableFitCanvasContent,
    stableFocusMinimapPoint,
    stableDeleteSelected,
    stableAlignSelectedNodes,
    stableRunNode,
    stableDeleteNode,
    stableDeleteHistoryItem,
    stableToggleGenerationHistory,
    stableSetHistoryOutput,
    stableCreateNodeFromHistory,
    stableCloseLogs,
  } = useWorkflowCanvasStableActions({
    canvasRef,
    selectedCanvasNodeIdsRef,
    selectedCanvasEdgeIdRef,
    canvasPrefs,
    startNodeDrag,
    startNodeResize,
    handleNodeSelect,
    startConnect,
    generateForNode,
    openImagePreview,
    openImageEdit,
    setSelectedImagePreviewMode,
    restoreSelectedImagePreviews,
    navigateImagePreview,
    downloadImageAsset,
    openSelectedImagePreviewEdit,
    downloadSelectedImagePreview,
    showEdgeCutAction,
    scheduleHideEdgeCutAction,
    clearEdgeCutHideTimer,
    cutCanvasEdge,
    clearReferenceInputsForNode,
    reorderReferenceInputSlots,
    openContextMenu,
    setApiSettingsOpen,
    addNode,
    toWorld,
    runSelectedNode,
    runSelectedGeneratorNodes,
    stopRunningNodes,
    openCanvasImportPicker,
    openCleanupDialog,
    clearCanvas,
    updateCanvasPrefs,
    setKnowledgePanelOpen,
    openSystemAnnouncement,
    toggleThemeMode,
    setLogsOpen,
    addAssistantImageAsset,
    createNodeFromGeneratedHistoryItem,
    appendPromptToSelectedNodes,
    createCodexImageWorkflow,
    stitchCodexImageWorkflow,
    writeToSelectedMetaInstructionNode,
    zoomViewportFromCenter,
    fitCanvasContent,
    focusMinimapPoint,
    alignSelectedNodes,
    deleteHistoryItem,
    toggleGenerationHistory,
    setHistoryItemAsOutput,
    createNodeFromHistoryItem,
    copyCanvasSelection,
    pasteCanvasClipboard,
    pasteImageFromClipboard,
    undoCanvas,
    deleteCanvasEdge,
    deleteNodesWithAssets,
  });

  const getNodeTypeLabel = useCallback((type: CanvasNodeType) => getWorkflowCanvasNodeTypeLabel(type), []);
  const knowledgePanelInitialPosition = useMemo(() => ({
    x: Math.max(16, canvasSize.width - 876),
    y: 86,
  }), [canvasSize.width]);
  const handleCanvasPointerDown = useStableEvent((event: PointerEvent<HTMLDivElement>) => {
    if (annotationCommands.handleCanvasPointerDown(event)) {
      return;
    }
    startCanvasPointer(event);
  });
  const handleCanvasPointerMove = useStableEvent((event: PointerEvent<HTMLDivElement>) => {
    if (annotationCommands.handlePointerMove(event)) {
      return;
    }
    moveDrag(event);
  });
  const handleCanvasPointerUp = useStableEvent((event: PointerEvent<HTMLDivElement>) => {
    if (annotationCommands.handlePointerUp(event)) {
      return;
    }
    stopDrag(event);
  });
  const handleCanvasPointerCancel = useStableEvent((event: PointerEvent<HTMLDivElement>) => {
    if (annotationCommands.handlePointerCancel(event)) {
      return;
    }
    cancelDrag(event);
  });
  const handleCanvasNodePointerDown = useStableEvent((event: PointerEvent<HTMLDivElement>, nodeId: string) => {
    if (annotationCommands.handleNodePointerDown(event, nodeId)) {
      return;
    }
    stableStartNodeDrag(event, nodeId);
  });
  const handleStartAnnotation = useStableEvent((node: CanvasNodeData) => {
    annotationCommands.enterAnnotationMode(node.id);
  });
  const handleStartMoveScale = useStableEvent((node: CanvasNodeData) => {
    annotationCommands.enterMoveScaleMode(node.id);
  });
  return (
    <section className="canvas-stage">
      <input ref={fileInputRef} type="file" accept="image/png,image/jpeg,image/webp" multiple hidden onChange={handleImageFileChange} />
      <input ref={canvasImportRef} type="file" accept="application/json,.json" hidden onChange={handleCanvasImportChange} />
      <div
        className={[
          'workflow-canvas',
          'free-canvas',
          'canvas-root',
          dragOver ? 'is-drag-over' : '',
          logsOpen ? 'is-logs-open' : '',
          selectedCanvasNodeIds.length ? 'has-selection' : '',
          canvasPrefs.showMinimap ? 'has-minimap' : '',
          imageHeavyCullingEnabled ? 'is-image-heavy' : '',
          lowEffects ? 'is-low-effects' : '',
          rasterImageLayerEnabled ? 'has-raster-image-layer' : '',
          canvasPrefs.reduceTransparency ? 'reduce-transparency' : '',
          aiAssistantCollapsed ? 'ai-assistant-collapsed' : 'ai-assistant-expanded',
          !aiAssistantCollapsed && agentEngine === 'codex-sidecar' ? 'codex-sidecar-expanded' : '',
          themeMode === 'light' ? 'theme-light' : 'theme-dark',
          canvasPanMode === 'space-left' ? 'pan-mode-space-left' : 'pan-mode-wheel',
          spacePanActive ? 'is-space-pan-ready' : '',
          annotationCommands.annotationMode ? 'is-annotation-mode' : '',
          annotationCommands.moveScaleMode ? 'is-move-scale-mode' : '',
          annotationCommands.toolbarExpanded ? 'is-annotation-toolbar-expanded' : '',
          'reduce-motion',
        ].filter(Boolean).join(' ')}
        ref={canvasRef}
        tabIndex={0}
        onPointerDown={handleCanvasPointerDown}
        onPointerMove={handleCanvasPointerMove}
        onPointerUp={handleCanvasPointerUp}
        onPointerCancel={handleCanvasPointerCancel}
        onLostPointerCapture={() => {
          finalizeInteraction(undefined, { completeConnection: false, releasePointer: false, commitPreview: false });
        }}
        onDoubleClick={openMenuOnCanvasDoubleClick}
        onWheel={zoomCanvas}
        onAuxClick={(event) => {
          if (event.button === 1) {
            event.preventDefault();
          }
        }}
        onContextMenu={openContextMenu}
        data-testid="workflow-canvas"
        data-canvas-surface="canvas-root"
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        <CanvasTopbar
          projectId={currentProjectId ?? 'default'}
          nodeCount={nodes.length}
          edgeCount={renderableCanvasEdges.length}
          showMinimap={canvasPrefs.showMinimap}
          knowledgePanelOpen={knowledgePanelOpen}
          hasUnreadAnnouncement={seenAnnouncementVersion !== systemAnnouncement.version}
          themeMode={themeMode}
          compactTopbar={canvasPrefs.compactTopbar}
          apiSettingsOpen={apiSettingsOpen}
          onToggleApiSettings={stableToggleApiSettings}
          onAddPrompt={stableAddPromptNode}
          onAddEcommercePoster={stableAddEcommercePosterNode}
          onRun={stableRunSelectedNode}
          onStop={stableStopRunningNodes}
          onImport={stableOpenCanvasImport}
          onCleanup={stableOpenCleanupDialog}
          onClear={stableClearCanvas}
          onToggleMinimap={stableToggleMinimap}
          onToggleKnowledge={stableToggleKnowledgePanel}
          onOpenAnnouncements={stableOpenSystemAnnouncement}
          onToggleTheme={stableToggleThemeMode}
          onToggleLogs={stableToggleLogs}
          onToggleTopbarCompact={stableToggleTopbarCompact}
        />

        <WorkflowCanvasDialogLayer
          apiSettingsOpen={apiSettingsOpen}
          apiSettingsRef={apiSettingsRef}
          onCloseApiSettings={stableCloseApiSettings}
          onCreateGeneratedHistoryImageNode={stableCreateNodeFromGeneratedHistory}
          announcementOpen={announcementOpen}
          systemAnnouncement={systemAnnouncement}
          onDismissAnnouncement={dismissSystemAnnouncement}
          cleanupDialogOpen={cleanupDialogOpen}
          cleanupRunning={cleanupRunning}
          onCancelCleanup={() => setCleanupDialogOpen(false)}
          onConfirmCleanup={() => void cleanupCanvas()}
          codexAspectRatioDialog={codexAspectRatioDialog}
          onCancelCodexAspectRatio={() => resolveCodexAspectRatioChoice(undefined)}
          onSelectCodexAspectRatio={resolveCodexAspectRatioChoice}
          previewImage={previewImage}
          onCloseImagePreview={() => setPreviewImage(null)}
          onDownloadImage={stableDownloadImage}
          onNavigateImagePreview={stableNavigateImagePreview}
          editingImageNode={editingImageNode}
          imageProviders={imageProviders}
          activeImageProviderId={activeImageProviderId}
          onCloseImageEdit={closeImageEditWorkspace}
          onPatchImageEditNode={updateCanvasNode}
          logsOpen={logsOpen}
          hasMinimap={canvasPrefs.showMinimap}
          onCloseLogs={stableCloseLogs}
        />

        <CanvasRasterImageLayerProvider enabled={rasterImageLayerEnabled}>
          <CanvasViewportLayer gridRef={canvasGridRef} worldRef={worldElementRef} viewport={liveViewport}>
            <EdgeLayer
              edgeIds={visibleEdgeIds}
              registerEdgeElement={registerEdgeElement}
              nodeHandlePoint={nodeHandlePointForEdge}
              edgePath={edgePath}
              onSelectEdge={selectCanvasEdge}
              onShowEdgeCutAction={stableShowEdgeCutAction}
              onScheduleHideEdgeCutAction={stableScheduleHideEdgeCutAction}
              onContextMenu={stableOpenContextMenu}
            />

            <InteractionLayer
              edgeCutAction={edgeCutAction}
              registerConnectionDraftElement={registerConnectionDraftElement}
              onClearEdgeCutHideTimer={stableClearEdgeCutHideTimer}
              onScheduleHideEdgeCutAction={stableScheduleHideEdgeCutAction}
              onCutEdge={stableCutCanvasEdge}
            />

            <CanvasImageRasterLayer
              containerRef={canvasRef}
              enabled={rasterImageLayerEnabled}
              rendererKind={CANVAS_RASTER_IMAGE_RENDERER}
              viewport={liveViewport}
              canvasSize={canvasSize}
            />

            <NodeLayer
              nodeIds={visibleNodeIds}
              textProviders={textProviders}
              imageProviders={imageProviders}
              activeImageProviderId={activeImageProviderId}
              videoProviders={videoProviders}
              activeVideoProviderId={activeVideoProviderId}
              annotationFocusNodeId={annotationFocusNodeId}
              activeImageTool={activeImageTool}
              knowledgeRecordCount={knowledgeRecordCount}
              knowledgeVectorStatus={knowledgeVectorStatus}
              inputSummaryByNodeId={inputSummaryByNodeId}
              inputTextSourcesByNodeId={inputTextSourcesByNodeId}
              inputReferenceAssetIdsByNodeId={inputReferenceAssetIdsByNodeId}
              inputPreviewAssetIdsByNodeId={inputPreviewAssetIdsByNodeId}
              inputPreviewSourceStateByNodeId={inputPreviewSourceStateByNodeId}
              inputReferenceSlotsByNodeId={inputReferenceSlotsByNodeId}
              isModelCallNode={isModelCallNode}
              registerNodeElement={registerNodeElement}
              onPointerDown={handleCanvasNodePointerDown}
              onSelect={stableHandleNodeSelect}
              onDelete={stableNodeDelete}
              onPatch={updateCanvasNode}
              onGenerate={stableNodeGenerate}
              onCreateCodexImageWorkflow={stableCreateCodexImageWorkflow}
              onRerunMetaInstructionBranches={stableRerunMetaInstructionBranches}
              onOpenImagePreview={stableOpenImagePreview}
              onDownloadImage={stableDownloadImage}
              onOpenImageEdit={stableOpenImageEdit}
              onStartAnnotation={handleStartAnnotation}
              onStartMoveScale={handleStartMoveScale}
              onConnectStart={stableStartConnect}
              onResizeStart={stableStartNodeResize}
              onClearReferenceInputs={stableClearReferenceInputs}
              onReorderReferenceInputSlots={stableReorderReferenceInputSlots}
            />

            <CanvasAnnotationLayer
              nodes={nodes}
              selectedNodeIds={selectedCanvasNodeIds}
              selectedAnnotationId={annotationCommands.selectedAnnotationId}
              draft={annotationCommands.draft}
              moveScaleMode={annotationCommands.moveScaleMode}
              moveScaleDraft={annotationCommands.moveScaleDraftPreview}
              activeMoveScale={annotationCommands.selectedNode ? {
                nodeId: annotationCommands.selectedNode.id,
                edit: annotationCommands.selectedMoveScale,
                running: annotationCommands.running,
              } : undefined}
              imageRects={annotationCommands.imageRects}
              pendingAnnotation={annotationCommands.pendingAnnotationPreview}
              onSelectAnnotation={annotationCommands.selectAnnotation}
              onMoveScaleOperationChange={annotationCommands.setMoveScaleOperation}
              onMoveScaleStrengthChange={annotationCommands.setMoveScaleStrength}
              onClearMoveScale={annotationCommands.clearSelectedMoveScale}
              onRunMoveScale={() => void annotationCommands.runSelectedMoveScaleEdit()}
            />

            <WorldSelectionLayer registerSnapGuideElement={registerSnapGuideElement} />
          </CanvasViewportLayer>
        </CanvasRasterImageLayerProvider>

        <WorkflowCanvasAssistantLayer
          projectId={currentProjectId}
          knowledgePanelOpen={knowledgePanelOpen}
          knowledgeGraph={knowledgeGraph}
          selectedNode={deferredInspectorNode}
          knowledgePanelInitialPosition={knowledgePanelInitialPosition}
          onCloseKnowledgePanel={stableCloseKnowledgePanel}
          aiAssistantCollapsed={aiAssistantCollapsed}
          selectedNodes={deferredSelectedNodes}
          selectedCount={deferredSelectedNodeIds.length}
          activeTextProvider={activeTextProvider}
          imageProviders={imageProviders}
          selectedNodeContextText={selectedNodeContextText}
          selectedNodeContextImages={selectedNodeContextImages}
          codexGeneratedImageAssetIds={codexGeneratedImageAssetIds}
          onCreateImageNodeFromAsset={stableCreateAssistantImageNode}
          onAppendPromptToSelectedNodes={stableAppendPromptToSelectedNodes}
          onCreateCodexImageWorkflow={stableCreateCodexImageWorkflow}
          onStitchCodexImageWorkflow={stableStitchCodexImageWorkflow}
          onWriteMetaInstructionNode={stableWriteMetaInstructionNode}
          onAssistantCollapsedChange={setAiAssistantCollapsed}
        />

        <WorkflowCanvasOverlayLayer
          registerSelectionBoxElement={registerSelectionBoxElement}
          showMinimap={canvasPrefs.showMinimap}
          minimapProps={{
            minimapNodes,
            selectedNodeIdSet: selectedCanvasNodeIdSet,
            minimapViewportStyle: minimapViewportOverlayStyle,
            onFocusMinimapPoint: stableFocusMinimapPoint,
          }}
          hudProps={{
            nodeCount: nodes.length,
            edgeCount: renderableCanvasEdges.length,
            zoom: liveViewport.zoom,
            canvasPrefs,
            canvasPanMode,
            spacePanActive,
            selectedNodes: deferredSelectedNodeSummaries,
            selectedNodeIds: deferredSelectedNodeIds,
            selectedImageGeneratorCount: deferredSelectedImageGeneratorCount,
            selectedImageGeneratorRunningCount: deferredSelectedImageGeneratorRunningCount,
            selectedImagePreviewCount: selectedImagePreviewNodes.length,
            selectedImagePreviewCanRetouch: Boolean(selectedImagePreviewEditNode),
            selectedImagePreviewCanDownload: Boolean(selectedImagePreviewDownloadTarget),
            selectedHiddenImagePreviewCount,
            selectedCollapsedImagePreviewCount,
            selectedEdgeId: selectedCanvasEdgeId,
            getNodeTypeLabel,
            onZoomOut: stableZoomOut,
            onZoomIn: stableZoomIn,
            onResetViewport: stableFitCanvasContent,
            onUpdateCanvasPrefs: updateCanvasPrefs,
            onCanvasPanModeChange: updateCanvasPanMode,
            onDeleteSelected: stableDeleteSelected,
            onRunSelectedGenerators: stableRunSelectedGenerators,
            onAlignSelectedNodes: stableAlignSelectedNodes,
            onOpenSelectedImagePreviewEdit: stableOpenSelectedImagePreviewEdit,
            onDownloadSelectedImagePreview: stableDownloadSelectedImagePreview,
            onHideSelectedImagePreviews: stableHideSelectedImagePreviews,
            onCollapseSelectedImagePreviews: stableCollapseSelectedImagePreviews,
            onRestoreSelectedImagePreviews: stableRestoreSelectedImagePreviews,
          }}
          connectionActionMenu={connectionActionMenu}
          onCreateConnectionAction={createNodeFromConnectionAction}
          onCloseConnectionActionMenu={() => setConnectionActionMenu(null)}
          createMenuProps={menu ? {
            state: menu,
            onUpload: openImageFilePicker,
            onAddText: () => addNode('text'),
            onAddEcommercePoster: () => addNode(ECOMMERCE_POSTER_NODE_TYPE),
            onAddImagePreview: () => addImagePreviewNode(),
            onAddImageGeneration: () => addImageGenerationNode(),
            onAddVideo: () => addNode('video'),
            onAddAgent: () => addNode('agent'),
            onFitScreen: () => {
              stableFitCanvasContent();
              setMenu(null);
            },
            onPaste: () => void pasteImageAt(),
          } : null}
          inspectorProps={deferredInspectorNode ? {
            selectedNode: deferredInspectorNode,
            textProviders,
            imageProviders,
            historyExpanded: expandedHistoryNodeIds.has(deferredInspectorNode.id),
            getNodeTypeLabel,
            getStatusClass: canvasStatusClass,
            getStatusLabel: canvasStatusLabel,
            onPatchNode: updateCanvasNode,
            onRunNode: stableRunNode,
            onDeleteNode: stableDeleteNode,
            onToggleHistory: stableToggleGenerationHistory,
            onSetHistoryOutput: stableSetHistoryOutput,
            onCreateNodeFromHistory: stableCreateNodeFromHistory,
            onDeleteHistoryItem: stableDeleteHistoryItem,
            onOpenImagePreview: stableOpenImagePreview,
          } : null}
        />

        <AnnotationToolbar
          visible={annotationToolbarVisible && !annotationCommands.moveScaleMode}
          expanded={annotationCommands.toolbarExpanded}
          annotationMode={annotationCommands.annotationMode}
          canAnnotate={annotationCommands.canAnnotateSelectedNode}
          annotationCount={annotationCommands.selectedAnnotations.length}
          running={annotationCommands.running}
          annotationTool={annotationCommands.annotationTool}
          color={annotationCommands.annotationColor}
          strokeWidth={annotationCommands.annotationStrokeWidth}
          selectedAnnotationId={annotationCommands.selectedAnnotationId}
          placementStyle={annotationToolbarPlacement?.style}
          placement={annotationToolbarPlacement?.placement}
          pendingLabel={annotationCommands.pendingAnnotation ? {
            x: annotationCommands.pendingAnnotation.screen.x,
            y: annotationCommands.pendingAnnotation.screen.y,
            value: annotationCommands.labelDraft,
          } : null}
          onEnterAnnotationMode={annotationCommands.enterAnnotationMode}
          onExitAnnotationMode={annotationCommands.exitAnnotationMode}
          onAnnotationToolChange={annotationCommands.setAnnotationTool}
          onColorChange={annotationCommands.setAnnotationColor}
          onStrokeWidthChange={annotationCommands.setAnnotationStrokeWidth}
          onDeleteSelected={annotationCommands.deleteSelectedAnnotation}
          onUndo={annotationCommands.undoLastAnnotation}
          onClear={annotationCommands.clearSelectedNodeAnnotations}
          onRun={() => void annotationCommands.runSelectedAnnotatedEdit()}
          onLabelChange={annotationCommands.setLabelDraft}
          onConfirmLabel={annotationCommands.commitPendingAnnotation}
          onCancelLabel={annotationCommands.cancelPendingAnnotation}
        />

      </div>
    </section>
  );
}
