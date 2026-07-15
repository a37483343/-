import { useShallow } from 'zustand/react/shallow';
import type { PointerEvent } from 'react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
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
  useLatestRef,
  useStableEvent,
} from '../canvas/hooks/useStableCanvasValues';
import {
  boundsForRects,
  nodeRect,
} from '../canvas/features/viewport/viewportGeometry';
import {
  type CanvasClipboard,
} from '../canvas/features/clipboard/canvasClipboard';
import { useCanvasEdgeCutAction } from '../canvas/features/connection/useCanvasEdgeCutAction';
import {
  type CanvasInteractionDragState,
  type ResizeHandle,
} from '../canvas/features/interaction/canvasInteractionSession';
import type { SelectionBox } from '../canvas/features/selection/selectionBox';
import {
  effectiveImageAssetIdsForNode,
  previewAssetIdsForNode,
} from '../canvas/features/image-preview/imagePreviewState';
import { useSelectedImagePreviewActions } from '../canvas/features/image-preview/useSelectedImagePreviewActions';
import {
  isNodeError,
} from '../canvas/features/execution/nodeRunState';
import { uniqueAssetIds } from '../canvas/features/assets/nodeAssetIds';
import { useApiStore } from '../store/apiStore';
import {
  useAgentEngineStore,
} from '../store/agentEngineStore';
import { useGeneratedHistoryStore } from '../store/generatedHistoryStore';
import { createWorkflowId, useWorkflowStore } from '../store/workflowStore';
import {
  selectWorkflowActiveImageProviderId,
  selectWorkflowActiveVideoProviderId,
  selectWorkflowCanvasPrefs,
  selectWorkflowImageProviders,
  selectWorkflowUndoCanvas,
  selectWorkflowVideoProviders,
  selectWorkflowViewport,
} from '../store/workflow/workflowSelectors';
import { useCanvasDragStore } from '../stores/canvasDragStore';
import { useCanvasInteractionStore } from '../stores/canvasInteractionStore';
import { useToastStore } from '../store/toastStore';
import type {
  CanvasEdgeHandle,
  CanvasNodeData,
  CanvasPoint,
  CanvasViewport,
} from '../types';
import { readStorage } from '../utils/storage';
import {
  AI_ASSISTANT_COLLAPSED_KEY,
} from './AIAssistantSidebar';
import { WorkflowCanvasRootView } from './canvas/WorkflowCanvasRootView';
import { useWorkflowCanvasRootViewProps } from './canvas/useWorkflowCanvasRootViewProps';
import { useWorkflowCanvasAssistantContext } from '../canvas/workflow/useWorkflowCanvasAssistantContext';
import { useWorkflowCanvasProjectContext } from '../canvas/workflow/useWorkflowCanvasProjectContext';
import { useWorkflowCanvasSystemAnnouncements } from '../canvas/workflow/useWorkflowCanvasSystemAnnouncements';
import { useWorkflowCanvasApiSettingsDismiss } from '../canvas/workflow/useWorkflowCanvasApiSettingsDismiss';
import { useWorkflowCanvasFloatingState } from '../canvas/workflow/useWorkflowCanvasFloatingState';
import { useWorkflowCanvasGraphData } from '../canvas/workflow/useWorkflowCanvasGraphData';
import { useWorkflowCanvasInteractionDom } from '../canvas/workflow/useWorkflowCanvasInteractionDom';
import { useWorkflowCanvasKnowledgeBridge } from '../canvas/workflow/useWorkflowCanvasKnowledgeBridge';
import { useWorkflowCanvasSelectionState } from '../canvas/workflow/useWorkflowCanvasSelectionState';
import { useWorkflowCanvasDropHandlers } from '../canvas/workflow/useWorkflowCanvasDropHandlers';
import { useWorkflowCanvasPreferences } from '../canvas/workflow/useWorkflowCanvasPreferences';
import { useWorkflowCanvasNodeInputState } from '../canvas/workflow/useWorkflowCanvasNodeInputState';
import { useWorkflowCanvasImagePreviewNodeCommands } from '../canvas/workflow/useWorkflowCanvasImagePreviewNodeCommands';
import { useWorkflowCanvasImagePreviewCommands } from '../canvas/workflow/useWorkflowCanvasImagePreviewCommands';
import { useWorkflowCanvasImageGridSplitCommands } from '../canvas/workflow/useWorkflowCanvasImageGridSplitCommands';
import { useWorkflowCanvasImageEditSession } from '../canvas/workflow/useWorkflowCanvasImageEditSession';
import { useWorkflowCanvasNodeCommands } from '../canvas/workflow/useWorkflowCanvasNodeCommands';
import { useWorkflowCanvasFileCommands } from '../canvas/workflow/useWorkflowCanvasFileCommands';
import { useWorkflowCanvasClipboardCommands } from '../canvas/workflow/useWorkflowCanvasClipboardCommands';
import { useWorkflowCanvasCleanupCommands } from '../canvas/workflow/useWorkflowCanvasCleanupCommands';
import { useWorkflowCanvasExecutionCommands } from '../canvas/workflow/useWorkflowCanvasExecutionCommands';
import { useWorkflowCanvasHistoryCommands } from '../canvas/workflow/useWorkflowCanvasHistoryCommands';
import { useWorkflowCanvasReferenceInputCommands } from '../canvas/workflow/useWorkflowCanvasReferenceInputCommands';
import { useWorkflowCanvasMetaInstructionCommands } from '../canvas/workflow/useWorkflowCanvasMetaInstructionCommands';
import { useWorkflowCanvasViewportController } from '../canvas/workflow/useWorkflowCanvasViewportController';
import { useWorkflowCanvasCodexImageWorkflow } from '../canvas/workflow/useWorkflowCanvasCodexImageWorkflow';
import { useWorkflowCanvasAnnotationCommands } from '../canvas/workflow/useWorkflowCanvasAnnotationCommands';
import { useAnnotationToolbarPlacement } from '../canvas/workflow/useAnnotationToolbarPlacement';
import { useWorkflowCanvasWorldLayerProps } from '../canvas/workflow/useWorkflowCanvasWorldLayerProps';
import { useWorkflowCanvasDerivedState } from '../canvas/workflow/useWorkflowCanvasDerivedState';
import { useWorkflowCanvasViewportRenderState } from '../canvas/workflow/useWorkflowCanvasViewportRenderState';
import { useWorkflowCanvasStableActions } from '../canvas/workflow/useWorkflowCanvasStableActions';
import { useWorkflowCanvasAnnotationEventBridge } from '../canvas/workflow/useWorkflowCanvasAnnotationEventBridge';
import { useWorkflowCanvasInteractionControllers } from '../canvas/workflow/useWorkflowCanvasInteractionControllers';
import {
  META_INSTRUCTION_DEFAULT_IMAGE_CONCURRENCY,
} from '../canvas/workflow/workflowCanvasGenerationConfig';
import { sizeForDisplayAspectRatio } from '../canvas/render/canvasNodeGeometry';
import {
  edgePath,
  visibleConnectionHandleCenterPoint,
} from '../canvas/workflow/workflowCanvasGeometry';
import {
  GENERATOR_INPUT_PORTS,
} from '../canvas/workflow/workflowCanvasConstants';

type DragState = CanvasInteractionDragState;

interface WorkflowCanvasProps {
  projectName?: string;
  onOpenProjects: () => void;
  onOpenCanvas: () => void;
  onOpenImageStudio: () => void;
  onOpenVideoStudio: () => void;
  onOpenAssetLibrary: () => void;
  onOpenKnowledge: () => void;
  onOpenSettings: () => void;
  panelRequest?: { kind: 'knowledge' | 'settings'; nonce: number };
}

export function WorkflowCanvas({
  projectName,
  onOpenProjects,
  onOpenCanvas,
  onOpenImageStudio,
  onOpenVideoStudio,
  onOpenAssetLibrary,
  onOpenKnowledge,
  onOpenSettings,
  panelRequest,
}: WorkflowCanvasProps) {
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const canvasGridRef = useRef<HTMLDivElement | null>(null);
  const worldElementRef = useRef<HTMLDivElement | null>(null);
  const apiSettingsRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const suppressNodeClickSelectionRef = useRef<string | null>(null);
  const canvasClipboardRef = useRef<CanvasClipboard | null>(null);
  const selectionBoxRef = useRef<SelectionBox | null>(null);
  const pendingReferenceRerunNodeIdsRef = useRef<Set<string>>(new Set());
  const interactionActiveRef = useRef(false);
  const panningActiveRef = useRef(false);
  const {
    menu,
    setMenu,
    closeCreateMenu,
    connectionActionMenu,
    setConnectionActionMenu,
    closeConnectionActionMenu,
    logsOpen,
    setLogsOpen,
    expandedHistoryNodeIds,
    setExpandedHistoryNodeIds,
    previewImage,
    setPreviewImage,
    closePreviewImage,
    apiSettingsOpen,
    setApiSettingsOpen,
    cleanupDialogOpen,
    setCleanupDialogOpen,
    cleanupRunning,
    setCleanupRunning,
  } = useWorkflowCanvasFloatingState();
  const [aiAssistantCollapsed, setAiAssistantCollapsed] = useState(() => readStorage(AI_ASSISTANT_COLLAPSED_KEY, true));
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
  useEffect(() => {
    if (!panelRequest) {
      return;
    }
    if (panelRequest.kind === 'knowledge') {
      setApiSettingsOpen(false);
      setKnowledgePanelOpen(true);
      return;
    }
    setKnowledgePanelOpen(false);
    setApiSettingsOpen(true);
  }, [panelRequest?.kind, panelRequest?.nonce, setApiSettingsOpen, setKnowledgePanelOpen]);
  const {
    nodes,
    canvasEdges,
    nodeById,
    spatialIndex,
    nodesRef,
    canvasEdgesRef,
    spatialIndexRef,
  } = useWorkflowCanvasGraphData();
  const {
    currentProjectId,
    knowledgeRecordCount,
    knowledgeVectorStatus,
    codexMessages,
    updateCodexMessage,
  } = useWorkflowCanvasProjectContext({
    canvasClipboardRef,
    pendingReferenceRerunNodeIdsRef,
  });
  const {
    selectedCanvasNodeIds,
    selectedCanvasNodeIdSet,
    selectedCanvasEdgeId,
    selectedCanvasEdgeIdRef,
    deferredSelectedNodeIds,
    selectedCanvasNodeIdsRef,
    scheduleDeferredSelectionSync,
  } = useWorkflowCanvasSelectionState({ interactionActiveRef });
  const viewport = useWorkflowStore(selectWorkflowViewport);
  const canvasPrefs = useWorkflowStore(selectWorkflowCanvasPrefs);
  const textProviders = useApiStore((state) => state.providers);
  const activeTextProviderId = useApiStore((state) => state.activeProviderId);
  const agentEngine = useAgentEngineStore((state) => state.engine);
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
  const clearCanvasNodeSelection = useCallback(() => selectCanvasNodes([]), [selectCanvasNodes]);
  const selectCanvasEdge = useCanvasInteractionStore((state) => state.selectEdge);
  const setHoveredEdgeId = useCanvasInteractionStore((state) => state.setHoveredEdgeId);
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
  useCanvasRenderDiagnostics('WorkflowCanvas', {
    nodes: nodes.length,
    edges: canvasEdges.length,
    selectedNodes: selectedCanvasNodeIds.length,
    selectedEdge: Boolean(selectedCanvasEdgeId),
    logsOpen,
    knowledgePanelOpen,
  });

  useWorkflowCanvasApiSettingsDismiss({
    open: apiSettingsOpen,
    panelRef: apiSettingsRef,
    onClose: () => setApiSettingsOpen(false),
  });

  const {
    editingImageNode,
    openImageEditWorkspace,
    closeImageEditWorkspace,
  } = useWorkflowCanvasImageEditSession({
    currentProjectId,
    nodeById,
    selectCanvasNode,
    closeImagePreview: closePreviewImage,
  });
  const {
    inputReferenceAssetIdsByNodeId,
    inputPreviewAssetIdsByNodeId,
    inputPreviewSourceStateByNodeId,
    inputReferenceSlotsByNodeId,
    inputSummaryByNodeId,
    inputTextSourcesByNodeId,
    referenceMentionCandidates,
  } = useWorkflowCanvasNodeInputState({
    nodes,
    canvasEdges,
    nodeById,
  });
  const {
    openImagePreview,
    openImageEdit,
    navigateImagePreview,
    downloadImageAsset,
  } = useWorkflowCanvasImagePreviewCommands({
    nodes,
    inputPreviewAssetIdsByNodeId,
    setPreviewImage,
    openImageEditWorkspace,
    updateCanvasNode,
    pushToast,
  });
  const {
    splitImagePreviewGrid,
  } = useWorkflowCanvasImageGridSplitCommands({
    nodesRef,
    inputPreviewAssetIdsByNodeId,
    addCanvasNode,
    selectCanvasNodes,
    pushToast,
  });

  const {
    selectedNodes,
    selectedNode,
    deferredSelectedNodes,
    deferredInspectorNode,
    deferredSelectedNodeSummaries,
    deferredSelectedImageGeneratorCount,
    deferredSelectedImageGeneratorRunningCount,
    imageNodeCount,
    activeTextProvider,
    selectedBounds,
    lowEffects,
  } = useWorkflowCanvasDerivedState({
    nodes,
    nodeById,
    selectedCanvasNodeIds,
    deferredSelectedNodeIds,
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
    selectedImagePreviewDownloadTargets,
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
  useEffect(() => {
    const inspectorNode = deferredInspectorNode;
    if (!inspectorNode) {
      return undefined;
    }
    const nodeId = inspectorNode.id;
    let timer = 0;
    const ensureSelectedNodeVisible = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const canvasElement = canvasRef.current;
        const inspectorElement = canvasElement?.querySelector<HTMLElement>('.canvas-inspector');
        const nodeElement = Array.from(canvasElement?.querySelectorAll<HTMLElement>('[data-node-id]') ?? [])
          .find((element) => element.dataset.nodeId === nodeId && element.classList.contains('canvas-node'));
        const canvasRect = canvasElement?.getBoundingClientRect();
        if (!canvasElement || !canvasRect || !inspectorElement || !nodeElement || canvasRect.width <= 760) {
          return;
        }

        const inspectorRect = inspectorElement.getBoundingClientRect();
        const selectedNodeRect = nodeElement.getBoundingClientRect();
        const overlapsInspector = selectedNodeRect.right > inspectorRect.left - 24
          && selectedNodeRect.left < inspectorRect.right
          && selectedNodeRect.bottom > inspectorRect.top
          && selectedNodeRect.top < inspectorRect.bottom;
        if (!overlapsInspector) {
          return;
        }

        focusViewportAtWorldPoint(
          inspectorNode.position.x + inspectorNode.size.width / 2,
          inspectorNode.position.y + inspectorNode.size.height / 2,
        );
      }, 80);
    };

    ensureSelectedNodeVisible();
    window.addEventListener('resize', ensureSelectedNodeVisible);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('resize', ensureSelectedNodeVisible);
    };
  }, [
    deferredInspectorNode?.id,
    deferredInspectorNode?.position.x,
    deferredInspectorNode?.position.y,
    deferredInspectorNode?.size.height,
    deferredInspectorNode?.size.width,
    focusViewportAtWorldPoint,
  ]);
  const {
    applyInteractionDomState,
    beginInteraction,
    beginSelectionInteraction,
    scheduleInteractionCommit,
    capturePointer,
    releasePointer,
    focusCanvas,
    setNodeDraggingDomState,
    setSelectingDomState,
    setMarqueeSelectionDomState,
  } = useWorkflowCanvasInteractionDom({
    canvasRef,
    viewportRef,
    interactionActiveRef,
    panningActiveRef,
    beginPanViewportSync,
    endPanViewportSync,
    commitViewportInteraction,
  });

  useEffect(() => {
    if (selectedCanvasNodeIds.length <= 1) {
      setMarqueeSelectionDomState(false);
    }
  }, [selectedCanvasNodeIds.length, setMarqueeSelectionDomState]);

  const handleMarqueeSelectionComplete = useCallback((ids: string[]) => {
    setMarqueeSelectionDomState(ids.length > 1);
  }, [setMarqueeSelectionDomState]);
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
    rasterImageLayerEnabled,
    minimapNodes,
    minimapViewportOverlayStyle,
    focusMinimapPoint,
    imageHeavyCullingEnabled,
    cullingEnabled,
    cullingOverscanScreen,
    cullingRect,
    visibleCanvasNodeIds,
    visibleNodeIds,
    nodeHandlePointForEdge,
    renderableCanvasEdges,
    visibleEdgeIds,
  } = useWorkflowCanvasViewportRenderState({
    canvasPrefsShowMinimap: canvasPrefs.showMinimap,
    nodes,
    canvasEdges,
    nodeById,
    inputReferenceSlotsByNodeId,
    spatialIndex,
    canvasSize,
    liveViewport,
    cullingViewport,
    selectedCanvasNodeIds,
    selectedCanvasEdgeId,
    edgeCutActionEdgeId: edgeCutAction?.edgeId,
    menuNodeId: menu?.nodeId,
    connectionActionFromNodeId: connectionActionMenu?.fromNodeId,
    imageNodeCount,
    focusViewportAtWorldPoint,
  });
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
    registerAnnotationFrameElement,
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

  useLayoutEffect(() => {
    const drag = dragRef.current;
    if (!drag) {
      return;
    }
    applyViewportDom(viewportRef.current, { syncGrid: drag.kind !== 'pan', syncRaster: true });
  });

  useEffect(() => {
    nodesRef.current = nodes;
  }, [nodes]);

  async function deleteNodesWithAssets(ids: string[]) {
    const uniqueIds = Array.from(new Set(ids));
    deleteCanvasNodes(uniqueIds);
  }

  const {
    addNode,
    addImageFile,
    addImageFiles,
    addAssistantImageAsset,
    addImageGenerationNode,
    addImagePreviewNode,
    addVideoReferenceTemplate,
    createNodeFromGeneratedHistoryItem,
    importCanvasFile,
    clearCanvas,
    alignSelectedNodes,
  } = useWorkflowCanvasNodeCommands({
    addCanvasNode,
    addCanvasEdge,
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
    closeImagePreview: closePreviewImage,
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
  const selectedImagePreviewToolbarNode = selectedNodes.length === 1 &&
    Boolean(selectedNodes[0]) &&
    (selectedNodes[0]?.type === 'image' || selectedNodes[0]?.type === 'result') &&
    effectiveImageAssetIdsForNode(
      selectedNodes[0],
      inputPreviewAssetIdsByNodeId.get(selectedNodes[0].id),
    ).length > 0;
  const annotationToolbarVisible = Boolean(
    annotationCommands.annotationMode ||
      annotationCommands.toolbarExpanded ||
      (annotationCommands.canAnnotateSelectedNode && !selectedImagePreviewToolbarNode),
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

  const {
    startConnect,
    moveDrag,
    startNodeDrag,
    startNodeResize,
    startCanvasPointer,
    stopDrag,
    cancelDrag,
    handleLostPointerCapture,
    createNodeFromConnectionAction,
    openContextMenu,
    openMenuOnCanvasDoubleClick,
  } = useWorkflowCanvasInteractionControllers({
    refs: {
      canvasRef,
      dragRef,
      selectionBoxRef,
      suppressNodeClickSelectionRef,
      previewSizesRef,
      nodesRef,
      viewportRef,
      spatialIndexRef,
      pendingReferenceRerunNodeIdsRef,
      imageNodeCountRef,
    },
    graph: {
      nodes,
      canvasEdges,
      selectedCanvasNodeIds,
    },
    providers: {
      textProviders,
      imageProviders,
      activeImageProviderId,
    },
    menus: {
      generatedHistoryPanelOpen,
      setGeneratedHistoryPanelOpen,
      setMenu,
      setConnectionActionMenu,
    },
    panMode: {
      canvasPanModeRef,
      spacePanActiveRef,
    },
    viewport: {
      current: viewport,
      normalizeCanvasViewport,
      applyViewport,
      syncCullingViewport,
      maybeSyncPanCullingViewport,
      commitViewportInteraction,
      toWorld,
      toCanvasScreen,
      clientToWorld,
      zoomViewportAtScreenPoint,
    },
    culling: {
      enabled: cullingEnabled,
      overscanScreen: cullingOverscanScreen,
    },
    interactionDom: {
      beginInteraction,
      beginSelectionInteraction,
      scheduleInteractionCommit,
      applyInteractionDomState,
      capturePointer,
      releasePointer,
      focusCanvas,
      setNodeDraggingDomState,
      setSelectingDomState,
    },
    selection: {
      selectCanvasNode,
      selectCanvasNodes,
      selectCanvasEdge,
      scheduleDeferredSelectionSync,
      onMarqueeSelectionComplete: handleMarqueeSelectionComplete,
    },
    previews: {
      applySelectionPreview,
      clearSelectionPreview,
      applyNodePreviewSizes,
      clearNodePreviewPositions,
      clearNodePreviewSizes,
      applyConnectionDraftPreview,
      clearConnectionDraftPreview,
      clearSnapGuidePreview,
      markDraggingNodes,
      clearDraggingNodes,
      syncConnectedEdgeDomPositions,
    },
    dragNodes: {
      applyNodePreviewPositions,
      applySnapGuidePreview,
      setDraggingNodeIds,
      clearDraggingNodeIds,
    },
    commands: {
      canvasCommands,
      addCanvasNode,
      pushToast,
    },
  });

  function handleNodeSelect(id: string, additive: boolean) {
    if (suppressNodeClickSelectionRef.current === id) {
      suppressNodeClickSelectionRef.current = null;
      return;
    }
    setMarqueeSelectionDomState(false);
    selectCanvasNode(id, additive ? 'toggle' : 'replace');
  }

  const focusWorkflowTemplateNode = useCallback((nodeId: string) => {
    const targetNode = nodesRef.current.find((node) => node.id === nodeId);
    if (!targetNode) {
      return;
    }
    const template = targetNode.workflowTemplate;
    const pairedPreviewNode = template?.kind === 'video-reference' && template.stepIndex === 3
      ? nodesRef.current.find((node) => (
        node.workflowTemplate?.kind === 'video-reference' &&
        node.workflowTemplate.id === template.id &&
        node.workflowTemplate.stepIndex === 4
      ))
      : undefined;
    const focusBounds = pairedPreviewNode
      ? {
        left: Math.min(targetNode.position.x, pairedPreviewNode.position.x),
        top: Math.min(targetNode.position.y, pairedPreviewNode.position.y),
        right: Math.max(
          targetNode.position.x + targetNode.size.width,
          pairedPreviewNode.position.x + pairedPreviewNode.size.width,
        ),
        bottom: Math.max(
          targetNode.position.y + targetNode.size.height,
          pairedPreviewNode.position.y + pairedPreviewNode.size.height,
        ),
      }
      : undefined;
    setMarqueeSelectionDomState(false);
    selectCanvasNode(targetNode.id, 'replace');
    focusViewportAtWorldPoint(
      focusBounds
        ? (focusBounds.left + focusBounds.right) / 2
        : targetNode.position.x + targetNode.size.width / 2,
      focusBounds
        ? (focusBounds.top + focusBounds.bottom) / 2
        : targetNode.position.y + targetNode.size.height / 2,
      { minZoom: 0.92 },
    );
  }, [focusViewportAtWorldPoint, nodesRef, selectCanvasNode, setMarqueeSelectionDomState]);

  const stableActions = useWorkflowCanvasStableActions({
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
    splitImagePreviewGrid,
    openSelectedImagePreviewEdit,
    downloadSelectedImagePreview,
    showEdgeCutAction,
    scheduleHideEdgeCutAction,
    clearEdgeCutHideTimer,
    cutCanvasEdge,
    clearReferenceInputsForNode,
    reorderReferenceInputSlots,
    openContextMenu,
    clearNodeSelection: clearCanvasNodeSelection,
    apiSettingsOpen,
    setApiSettingsOpen,
    addNode,
    addImageGenerationNode,
    addVideoReferenceTemplate,
    toWorld,
    runSelectedNode,
    runSelectedGeneratorNodes,
    stopRunningNodes,
    openCanvasImportPicker,
    openCleanupDialog,
    clearCanvas,
    updateCanvasPrefs,
    knowledgePanelOpen,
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

  const {
    getKnowledgeCanvasSnapshot,
    knowledgePanelInitialPosition,
  } = useWorkflowCanvasKnowledgeBridge({
    nodesRef,
    canvasEdgesRef,
    canvasSize,
  });
  const {
    handleCanvasPointerDown,
    handleCanvasPointerMove,
    handleCanvasPointerUp,
    handleCanvasPointerCancel,
    handleCanvasNodePointerDown,
    handleStartAnnotation,
    handleStartMoveScale,
    handleRunSelectedMoveScaleEdit,
    annotationActiveMoveScale,
  } = useWorkflowCanvasAnnotationEventBridge({
    annotationCommands,
    startCanvasPointer,
    moveDrag,
    stopDrag,
    cancelDrag,
    startNodeDrag: stableActions.stableStartNodeDrag,
  });
  const worldLayerProps = useWorkflowCanvasWorldLayerProps({
    stableActions,
    rasterImageLayerEnabled,
    canvasRef,
    canvasGridRef,
    worldElementRef,
    liveViewport,
    canvasSize,
    visibleEdgeIds,
    registerEdgeElement,
    nodeHandlePointForEdge,
    selectCanvasEdge,
    edgeCutAction,
    registerConnectionDraftElement,
    visibleNodeIds,
    textProviders,
    imageProviders,
    activeImageProviderId,
    videoProviders,
    activeVideoProviderId,
    annotationFocusNodeId,
    activeImageTool,
    knowledgeRecordCount,
    knowledgeVectorStatus,
    inputSummaryByNodeId,
    inputTextSourcesByNodeId,
    inputReferenceAssetIdsByNodeId,
    referenceMentionCandidates,
    inputPreviewAssetIdsByNodeId,
    inputPreviewSourceStateByNodeId,
    inputReferenceSlotsByNodeId,
    registerNodeElement,
    registerAnnotationFrameElement,
    handleCanvasNodePointerDown,
    updateCanvasNode,
    handleStartAnnotation,
    handleStartMoveScale,
    nodes,
    selectedCanvasNodeIds,
    annotationCommands,
    annotationActiveMoveScale,
    handleRunSelectedMoveScaleEdit,
    registerSnapGuideElement,
    focusViewportAtWorldPoint,
  });
  const rootViewProps = useWorkflowCanvasRootViewProps({
    stableActions,
    fileInputRef,
    canvasImportRef,
    onImageFileChange: handleImageFileChange,
    onCanvasImportChange: handleCanvasImportChange,
    canvasRef,
    onPointerDown: handleCanvasPointerDown,
    onPointerMove: handleCanvasPointerMove,
    onPointerUp: handleCanvasPointerUp,
    onPointerCancel: handleCanvasPointerCancel,
    onLostPointerCapture: handleLostPointerCapture,
    onDoubleClick: openMenuOnCanvasDoubleClick,
    onWheel: undefined,
    onContextMenu: openContextMenu,
    onDragOver: handleDragOver,
    onDragLeave: handleDragLeave,
    onDrop: handleDrop,
    worldLayerProps,
    shell: {
      dragOver,
      logsOpen,
      selectedCanvasNodeIds,
      imageHeavyCullingEnabled,
      lowEffects,
      rasterImageLayerEnabled,
      aiAssistantCollapsed,
      agentEngine,
      themeMode,
      canvasPanMode,
      spacePanActive,
      annotationCommands,
      canvasPrefs,
    },
    workspace: {
      projectName,
      apiSettingsOpen,
      knowledgePanelOpen,
      openImageFilePicker,
      onOpenProjects,
      onOpenCanvas,
      onOpenImageStudio,
      onOpenVideoStudio,
      onOpenAssetLibrary,
      onOpenKnowledge,
      onOpenSettings,
      clearNodeSelection: clearCanvasNodeSelection,
      setAiAssistantCollapsed,
    },
    topbar: {
      projectName,
      nodes,
      renderableCanvasEdges,
      knowledgePanelOpen,
      seenAnnouncementVersion,
      systemAnnouncement,
      apiSettingsOpen,
      themeMode,
      canvasPrefs,
    },
    dialog: {
      apiSettingsRef,
      apiSettingsOpen,
      announcementOpen,
      systemAnnouncement,
      dismissSystemAnnouncement,
      cleanupDialogOpen,
      cleanupRunning,
      setCleanupDialogOpen,
      cleanupCanvas,
      codexAspectRatioDialog,
      resolveCodexAspectRatioChoice,
      previewImage,
      setPreviewImage,
      editingImageNode,
      imageProviders,
      activeImageProviderId,
      closeImageEditWorkspace,
      updateCanvasNode,
      logsOpen,
      canvasPrefs,
    },
    assistant: {
      currentProjectId,
      knowledgePanelOpen,
      nodes,
      getKnowledgeCanvasSnapshot,
      deferredInspectorNode,
      knowledgePanelInitialPosition,
      deferredSelectedNodes,
      deferredSelectedNodeIds,
      activeTextProvider,
      imageProviders,
      selectedNodeContextText,
      selectedNodeContextImages,
      codexGeneratedImageAssetIds,
      aiAssistantCollapsed,
      setAiAssistantCollapsed,
    },
    overlay: {
      registerSelectionBoxElement,
      minimapNodes,
      selectedCanvasNodeIdSet,
      minimapViewportOverlayStyle,
      liveViewport,
      nodes,
      renderableCanvasEdges,
      deferredSelectedNodeSummaries,
      deferredSelectedNodeIds,
      deferredSelectedImageGeneratorCount,
      deferredSelectedImageGeneratorRunningCount,
      selectedImagePreviewNodes,
      selectedImagePreviewEditNode,
      selectedImagePreviewDownloadTarget,
      selectedImagePreviewDownloadTargets,
      selectedHiddenImagePreviewCount,
      selectedCollapsedImagePreviewCount,
      inputSummaryByNodeId,
      inputReferenceAssetIdsByNodeId,
      inputPreviewAssetIdsByNodeId,
      inputPreviewSourceStateByNodeId,
      selectedCanvasEdgeId,
      updateCanvasPrefs,
      updateCanvasPanMode,
      canvasPrefs,
      canvasPanMode,
      spacePanActive,
      connectionActionMenu,
      createNodeFromConnectionAction,
      closeConnectionActionMenu,
      menu,
      openImageFilePicker,
      addNode,
      addImagePreviewNode,
      addImageGenerationNode,
      addVideoReferenceTemplate,
      closeCreateMenu,
      pasteImageAt,
      textProviders,
      imageProviders,
      videoProviders,
      deferredInspectorNode,
      clearNodeSelection: clearCanvasNodeSelection,
      expandedHistoryNodeIds,
      updateCanvasNode,
      onFocusWorkflowTemplateNode: focusWorkflowTemplateNode,
    },
    annotationToolbar: {
      annotationToolbarVisible,
      annotationToolbarPlacement,
    },
  });
  return (
    <WorkflowCanvasRootView {...rootViewProps} />
  );
}
