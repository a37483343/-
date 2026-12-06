import { useEffect, useMemo, useState, type RefObject } from 'react';
import { useWorkflowCanvasRootViewProps } from '../../components/canvas/useWorkflowCanvasRootViewProps';
import { effectiveImageAssetIdsForNode } from '../features/image-preview/imagePreviewState';
import { detectLayoutIssues } from '../layout/canvasAutoLayout';
import { useAnnotationToolbarPlacement } from './useAnnotationToolbarPlacement';
import { useWorkflowCanvasAnnotationCommands } from './useWorkflowCanvasAnnotationCommands';
import { useWorkflowCanvasAnnotationEventBridge } from './useWorkflowCanvasAnnotationEventBridge';
import type { useWorkflowCanvasExecutionController } from './useWorkflowCanvasExecutionController';
import type { useWorkflowCanvasInteractionController } from './useWorkflowCanvasInteractionController';
import { useWorkflowCanvasKnowledgeBridge } from './useWorkflowCanvasKnowledgeBridge';
import type { useWorkflowCanvasModelController } from './useWorkflowCanvasModelController';
import { useWorkflowCanvasStableActions } from './useWorkflowCanvasStableActions';
import type { useWorkflowCanvasViewportDomainController } from './useWorkflowCanvasViewportDomainController';
import { useWorkflowCanvasWorldLayerProps } from './useWorkflowCanvasWorldLayerProps';
import type { useWorkflowCanvasWorkspaceController } from './useWorkflowCanvasWorkspaceController';

type ExecutionController = ReturnType<typeof useWorkflowCanvasExecutionController>;
type InteractionController = ReturnType<typeof useWorkflowCanvasInteractionController>;
type ModelController = ReturnType<typeof useWorkflowCanvasModelController>;
type ViewportController = ReturnType<typeof useWorkflowCanvasViewportDomainController>;
type WorkspaceController = ReturnType<typeof useWorkflowCanvasWorkspaceController>;

export interface WorkflowCanvasNavigationProps {
  projectName?: string;
  canvasName?: string;
  onOpenProjects: () => void;
  onOpenCanvas: () => void;
  onOpenCanvasWorkspace?: () => void;
  onOpenCanvasSwitcher?: () => void;
  onOpenImageStudio: () => void;
  onOpenVideoStudio: () => void;
  onOpenAssetLibrary: () => void;
  onOpenKnowledge: () => void;
  onOpenSettings: () => void;
}

interface WorkflowCanvasPresentationControllerOptions {
  refs: {
    canvasRef: RefObject<HTMLDivElement | null>;
    canvasGridRef: RefObject<HTMLDivElement | null>;
    worldElementRef: RefObject<HTMLDivElement | null>;
  };
  navigation: WorkflowCanvasNavigationProps;
  execution: ExecutionController;
  interaction: InteractionController;
  model: ModelController;
  viewport: ViewportController;
  workspace: WorkspaceController;
}

export function useWorkflowCanvasPresentationController({
  refs,
  navigation,
  execution,
  interaction,
  model,
  viewport,
  workspace,
}: WorkflowCanvasPresentationControllerOptions) {
  const {
    graph,
    selection,
    providers,
    stores,
    mutations,
    imageEdit,
    multiAngle,
    multiAngleCommands,
    inputs,
    imagePreview,
    imageGrid,
    derived,
    assistant: assistantContext,
    selectedImages,
  } = model;
  const { floating, assistant: assistantWorkspace, announcements, preferences, project } = workspace;
  const annotationCommands = useWorkflowCanvasAnnotationCommands({
    canvasRef: refs.canvasRef,
    nodes: graph.nodes,
    selectedNodeIds: selection.selectedCanvasNodeIds,
    inputPreviewAssetIdsByNodeId: inputs.inputPreviewAssetIdsByNodeId,
    imageProviders: providers.imageProviders,
    activeImageProviderId: providers.activeImageProviderId,
    toWorld: viewport.toWorld,
    addNode: mutations.addCanvasNode,
    updateNode: mutations.updateCanvasNode,
    selectNodes: selection.selectCanvasNodes,
    pushToast: stores.pushToast,
  });
  const selectedImagePreviewToolbarNode = derived.selectedNodes.length === 1 &&
    Boolean(derived.selectedNodes[0]) &&
    (derived.selectedNodes[0]?.type === 'image' || derived.selectedNodes[0]?.type === 'result') &&
    effectiveImageAssetIdsForNode(
      derived.selectedNodes[0],
      inputs.inputPreviewAssetIdsByNodeId.get(derived.selectedNodes[0].id),
    ).length > 0;
  const annotationToolbarVisible = Boolean(
    annotationCommands.annotationMode ||
      annotationCommands.toolbarExpanded ||
      (annotationCommands.canAnnotateSelectedNode && !selectedImagePreviewToolbarNode),
  );
  const annotationToolbarPlacement = useAnnotationToolbarPlacement({
    canvasRef: refs.canvasRef,
    targetNode: annotationCommands.selectedNode,
    viewport: viewport.liveViewport,
    canvasSize: viewport.canvasSize,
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
  const stableActions = useWorkflowCanvasStableActions({
    canvasRef: refs.canvasRef,
    selectedCanvasNodeIdsRef: selection.selectedCanvasNodeIdsRef,
    selectedCanvasEdgeIdRef: selection.selectedCanvasEdgeIdRef,
    canvasPrefs: stores.canvasPrefs,
    startNodeDrag: interaction.startNodeDrag,
    startNodeResize: interaction.startNodeResize,
    handleNodeSelect: interaction.handleNodeSelect,
    startConnect: interaction.startConnect,
    generateForNode: execution.generateForNode,
    openImagePreview: imagePreview.openImagePreview,
    openImageEdit: imagePreview.openImageEdit,
    openMultiAngle: imagePreview.openMultiAngle,
    setSelectedImagePreviewMode: selectedImages.setSelectedImagePreviewMode,
    restoreSelectedImagePreviews: selectedImages.restoreSelectedImagePreviews,
    navigateImagePreview: imagePreview.navigateImagePreview,
    downloadImageAsset: imagePreview.downloadImageAsset,
    splitImagePreviewGrid: imageGrid.splitImagePreviewGrid,
    openSelectedImagePreviewEdit: selectedImages.openSelectedImagePreviewEdit,
    downloadSelectedImagePreview: selectedImages.downloadSelectedImagePreview,
    showEdgeCutAction: viewport.showEdgeCutAction,
    scheduleHideEdgeCutAction: viewport.scheduleHideEdgeCutAction,
    clearEdgeCutHideTimer: viewport.clearEdgeCutHideTimer,
    cutCanvasEdge: viewport.cutCanvasEdge,
    clearReferenceInputsForNode: execution.clearReferenceInputsForNode,
    reorderReferenceInputSlots: execution.reorderReferenceInputSlots,
    openContextMenu: interaction.openContextMenu,
    clearNodeSelection: selection.clearCanvasNodeSelection,
    apiSettingsOpen: floating.apiSettingsOpen,
    setApiSettingsOpen: floating.setApiSettingsOpen,
    addNode: execution.addNode,
    addImageGenerationNode: execution.addImageGenerationNode,
    addVideoReferenceTemplate: execution.addVideoReferenceTemplate,
    toWorld: viewport.toWorld,
    runSelectedNode: execution.runSelectedNode,
    runSelectedGeneratorNodes: execution.runSelectedGeneratorNodes,
    stopRunningNodes: execution.stopRunningNodes,
    openCanvasImportPicker: execution.openCanvasImportPicker,
    openCleanupDialog: execution.openCleanupDialog,
    clearCanvas: execution.clearCanvas,
    updateCanvasPrefs: mutations.updateCanvasPrefs,
    knowledgePanelOpen: preferences.knowledgePanelOpen,
    setKnowledgePanelOpen: preferences.setKnowledgePanelOpen,
    openSystemAnnouncement: announcements.openSystemAnnouncement,
    setLogsOpen: floating.setLogsOpen,
    addAssistantImageAsset: execution.addAssistantImageAsset,
    createNodeFromGeneratedHistoryItem: execution.createNodeFromGeneratedHistoryItem,
    appendPromptToSelectedNodes: execution.appendPromptToSelectedNodes,
    createCodexImageWorkflow: execution.createCodexImageWorkflow,
    stitchCodexImageWorkflow: execution.stitchCodexImageWorkflow,
    writeToSelectedMetaInstructionNode: execution.writeToSelectedMetaInstructionNode,
    zoomViewportFromCenter: viewport.zoomViewportFromCenter,
    fitCanvasContent: viewport.fitCanvasContent,
    focusMinimapPoint: viewport.focusMinimapPoint,
    alignSelectedNodes: execution.alignSelectedNodes,
    deleteHistoryItem: execution.deleteHistoryItem,
    toggleGenerationHistory: execution.toggleGenerationHistory,
    setHistoryItemAsOutput: execution.setHistoryItemAsOutput,
    createNodeFromHistoryItem: execution.createNodeFromHistoryItem,
    createBranchFromHistoryItem: execution.createBranchFromHistoryItem,
    copyCanvasSelection: execution.copyCanvasSelection,
    pasteCanvasClipboard: execution.pasteCanvasClipboard,
    pasteImageFromClipboard: execution.pasteImageFromClipboard,
    undoCanvas: stores.undoCanvas,
    redoCanvas: stores.redoCanvas,
    selectAllNodes: () => selection.selectCanvasNodes(graph.nodes.map((node) => node.id)),
    duplicateSelection: () => {
      if (execution.copyCanvasSelection()) {
        execution.pasteCanvasClipboard();
      }
    },
    zoomIn: () => viewport.zoomViewportFromCenter(1.2),
    zoomOut: () => viewport.zoomViewportFromCenter(1 / 1.2),
    resetZoom: () => viewport.fitCanvasContent(),
    deleteCanvasEdge: mutations.deleteCanvasEdge,
    deleteNodesWithAssets: execution.deleteNodesWithAssets,
  });
  useEffect(() => {
    const reviewNodeId = floating.resultReviewNodeId;
    if (!reviewNodeId) {
      return;
    }
    const reviewNodeExists = graph.nodes.some((node) => node.id === reviewNodeId);
    if (!reviewNodeExists || !selection.selectedCanvasNodeIds.includes(reviewNodeId)) {
      floating.closeResultReview();
    }
  }, [
    floating.closeResultReview,
    floating.resultReviewNodeId,
    graph.nodes,
    selection.selectedCanvasNodeIds,
  ]);
  const knowledge = useWorkflowCanvasKnowledgeBridge({
    nodesRef: graph.nodesRef,
    canvasEdgesRef: graph.canvasEdgesRef,
    canvasSize: viewport.canvasSize,
  });
  const annotationEvents = useWorkflowCanvasAnnotationEventBridge({
    annotationCommands,
    startCreateMenuGesture: interaction.startCreateMenuGesture,
    startCanvasPointer: interaction.startCanvasPointer,
    moveDrag: interaction.moveDrag,
    stopDrag: interaction.stopDrag,
    cancelDrag: interaction.cancelDrag,
    startNodeDrag: stableActions.stableStartNodeDrag,
  });
  const worldLayerProps = useWorkflowCanvasWorldLayerProps({
    stableActions,
    rasterImageLayerEnabled: viewport.rasterImageLayerEnabled,
    canvasRef: refs.canvasRef,
    canvasGridRef: refs.canvasGridRef,
    worldElementRef: refs.worldElementRef,
    liveViewport: viewport.liveViewport,
    canvasSize: viewport.canvasSize,
    visibleEdgeIds: viewport.visibleEdgeIds,
    registerEdgeElement: interaction.registerEdgeElement,
    nodeHandlePointForEdge: viewport.nodeHandlePointForEdge,
    selectCanvasEdge: selection.selectCanvasEdge,
    edgeCutAction: viewport.edgeCutAction,
    registerConnectionDraftElement: interaction.registerConnectionDraftElement,
    visibleNodeIds: viewport.visibleNodeIds,
    textProviders: providers.textProviders,
    imageProviders: providers.imageProviders,
    activeImageProviderId: providers.activeImageProviderId,
    videoProviders: providers.videoProviders,
    activeVideoProviderId: providers.activeVideoProviderId,
    annotationFocusNodeId,
    activeImageTool,
    knowledgeRecordCount: project.knowledgeRecordCount,
    knowledgeVectorStatus: project.knowledgeVectorStatus,
    inputSummaryByNodeId: inputs.inputSummaryByNodeId,
    inputTextSourcesByNodeId: inputs.inputTextSourcesByNodeId,
    inputReferenceAssetIdsByNodeId: inputs.inputReferenceAssetIdsByNodeId,
    referenceMentionCandidates: inputs.referenceMentionCandidates,
    inputPreviewAssetIdsByNodeId: inputs.inputPreviewAssetIdsByNodeId,
    inputPreviewSourceStateByNodeId: inputs.inputPreviewSourceStateByNodeId,
    inputReferenceSlotsByNodeId: inputs.inputReferenceSlotsByNodeId,
    resultReviewNodeId: floating.resultReviewNodeId,
    onResultReviewOpenChange: floating.setResultReviewOpen,
    registerNodeElement: interaction.registerNodeElement,
    registerAnnotationFrameElement: interaction.registerAnnotationFrameElement,
    handleCanvasNodePointerDown: annotationEvents.handleCanvasNodePointerDown,
    updateCanvasNode: mutations.updateCanvasNode,
    handleStartAnnotation: annotationEvents.handleStartAnnotation,
    handleStartMoveScale: annotationEvents.handleStartMoveScale,
    nodes: graph.nodes,
    selectedCanvasNodeIds: selection.selectedCanvasNodeIds,
    annotationCommands,
    annotationActiveMoveScale: annotationEvents.annotationActiveMoveScale,
    handleRunSelectedMoveScaleEdit: annotationEvents.handleRunSelectedMoveScaleEdit,
    registerSnapGuideElement: interaction.registerSnapGuideElement,
    focusViewportAtWorldPoint: viewport.focusViewportAtWorldPoint,
  });

  const [layoutInspectorOpen, setLayoutInspectorOpen] = useState(false);
  const layoutReport = useMemo(
    () => detectLayoutIssues(graph.nodes, graph.canvasEdges),
    [graph.canvasEdges, graph.nodes],
  );

  return useWorkflowCanvasRootViewProps({
    stableActions,
    fileInputRef: execution.fileInputRef,
    canvasImportRef: execution.canvasImportRef,
    onImageFileChange: execution.handleImageFileChange,
    onCanvasImportChange: execution.handleCanvasImportChange,
    canvasRef: refs.canvasRef,
    onPointerDown: annotationEvents.handleCanvasPointerDown,
    onPointerMove: annotationEvents.handleCanvasPointerMove,
    onPointerUp: annotationEvents.handleCanvasPointerUp,
    onPointerCancel: annotationEvents.handleCanvasPointerCancel,
    onLostPointerCapture: interaction.handleLostPointerCapture,
    onDoubleClick: interaction.openMenuOnCanvasDoubleClick,
    onWheel: undefined,
    onContextMenu: interaction.openContextMenu,
    onDragOver: execution.handleDragOver,
    onDragLeave: execution.handleDragLeave,
    onDrop: execution.handleDrop,
    worldLayerProps,
    shell: {
      dragOver: execution.dragOver,
      logsOpen: floating.logsOpen,
      selectedCanvasNodeIds: selection.selectedCanvasNodeIds,
      imageHeavyCullingEnabled: viewport.imageHeavyCullingEnabled,
      lowEffects: derived.lowEffects,
      rasterImageLayerEnabled: viewport.rasterImageLayerEnabled,
      aiAssistantCollapsed: assistantWorkspace.aiAssistantCollapsed,
      agentEngine: providers.agentEngine,
      canvasPanMode: preferences.canvasPanMode,
      spacePanActive: preferences.spacePanActive,
      annotationCommands,
      canvasPrefs: stores.canvasPrefs,
    },
    workspace: {
      projectName: navigation.projectName,
      canvasName: navigation.canvasName,
      apiSettingsOpen: floating.apiSettingsOpen,
      knowledgePanelOpen: preferences.knowledgePanelOpen,
      openImageFilePicker: execution.openImageFilePicker,
      onOpenProjects: navigation.onOpenProjects,
      onOpenCanvas: navigation.onOpenCanvas,
      onOpenCanvasSwitcher: navigation.onOpenCanvasSwitcher,
      onOpenImageStudio: navigation.onOpenImageStudio,
      onOpenVideoStudio: navigation.onOpenVideoStudio,
      onOpenAssetLibrary: navigation.onOpenAssetLibrary,
      onOpenKnowledge: navigation.onOpenKnowledge,
      onOpenSettings: navigation.onOpenSettings,
      clearNodeSelection: selection.clearCanvasNodeSelection,
      setAiAssistantCollapsed: assistantWorkspace.setAiAssistantCollapsed,
    },
    topbar: {
      projectName: navigation.projectName,
      canvasName: navigation.canvasName,
      onOpenCanvasWorkspace: navigation.onOpenCanvasWorkspace,
      nodes: graph.nodes,
      renderableCanvasEdges: viewport.renderableCanvasEdges,
      knowledgePanelOpen: preferences.knowledgePanelOpen,
      seenAnnouncementVersion: announcements.seenAnnouncementVersion,
      systemAnnouncement: announcements.systemAnnouncement,
      apiSettingsOpen: floating.apiSettingsOpen,
      canvasPrefs: stores.canvasPrefs,
      setAiAssistantCollapsed: assistantWorkspace.setAiAssistantCollapsed,
      aiAssistantCollapsed: assistantWorkspace.aiAssistantCollapsed,
      layoutInspectorOpen,
      layoutIssueCount: layoutReport.totalIssues,
      onAutoLayout: execution.autoLayoutCanvas,
      onToggleLayoutInspector: () => setLayoutInspectorOpen((prev) => !prev),
    },
    dialog: {
      apiSettingsRef: workspace.apiSettingsRef,
      apiSettingsOpen: floating.apiSettingsOpen,
      announcementOpen: announcements.announcementOpen,
      systemAnnouncement: announcements.systemAnnouncement,
      dismissSystemAnnouncement: announcements.dismissSystemAnnouncement,
      cleanupDialogOpen: floating.cleanupDialogOpen,
      cleanupRunning: floating.cleanupRunning,
      setCleanupDialogOpen: floating.setCleanupDialogOpen,
      cleanupCanvas: execution.cleanupCanvas,
      codexAspectRatioDialog: execution.codexAspectRatioDialog,
      resolveCodexAspectRatioChoice: execution.resolveCodexAspectRatioChoice,
      previewImage: floating.previewImage,
      setPreviewImage: floating.setPreviewImage,
      editingImageNode: imageEdit.editingImageNode,
      multiAngleImageNode: multiAngle.multiAngleNode,
      imageProviders: providers.imageProviders,
      activeImageProviderId: providers.activeImageProviderId,
      closeImageEditWorkspace: imageEdit.closeImageEditWorkspace,
      closeMultiAngleWorkspace: multiAngle.closeMultiAngleWorkspace,
      generateMultiAngleImages: multiAngleCommands.generateMultiAngleImages,
      updateCanvasNode: mutations.updateCanvasNode,
      logsOpen: floating.logsOpen,
      canvasPrefs: stores.canvasPrefs,
    },
    assistant: {
      currentProjectId: project.currentProjectId,
      knowledgePanelOpen: preferences.knowledgePanelOpen,
      nodes: graph.nodes,
      getKnowledgeCanvasSnapshot: knowledge.getKnowledgeCanvasSnapshot,
      deferredInspectorNode: derived.deferredInspectorNode,
      knowledgePanelInitialPosition: knowledge.knowledgePanelInitialPosition,
      deferredSelectedNodes: derived.deferredSelectedNodes,
      deferredSelectedNodeIds: selection.deferredSelectedNodeIds,
      activeTextProvider: derived.activeTextProvider,
      imageProviders: providers.imageProviders,
      selectedNodeContextText: assistantContext.selectedNodeContextText,
      selectedNodeContextImages: assistantContext.selectedNodeContextImages,
      codexGeneratedImageAssetIds: assistantContext.codexGeneratedImageAssetIds,
      aiAssistantCollapsed: assistantWorkspace.aiAssistantCollapsed,
      setAiAssistantCollapsed: assistantWorkspace.setAiAssistantCollapsed,
    },
    overlay: {
      registerSelectionBoxElement: interaction.registerSelectionBoxElement,
      minimapNodes: viewport.minimapNodes,
      minimapEdges: viewport.minimapEdges,
      selectedCanvasNodeIdSet: selection.selectedCanvasNodeIdSet,
      minimapViewportOverlayStyle: viewport.minimapViewportOverlayStyle,
      liveViewport: viewport.liveViewport,
      nodes: graph.nodes,
      canvasEdges: graph.canvasEdges,
      selectedBounds: derived.selectedBounds,
      selectedCanvasNodeIds: selection.selectedCanvasNodeIds,
      renderableCanvasEdges: viewport.renderableCanvasEdges,
      deferredSelectedNodeSummaries: derived.deferredSelectedNodeSummaries,
      deferredSelectedNodeIds: selection.deferredSelectedNodeIds,
      deferredSelectedImageGeneratorCount: derived.deferredSelectedImageGeneratorCount,
      deferredSelectedImageGeneratorRunningCount: derived.deferredSelectedImageGeneratorRunningCount,
      selectedImagePreviewNodes: selectedImages.selectedImagePreviewNodes,
      selectedImagePreviewEditNode: selectedImages.selectedImagePreviewEditNode,
      selectedImagePreviewDownloadTarget: selectedImages.selectedImagePreviewDownloadTarget,
      selectedImagePreviewDownloadTargets: selectedImages.selectedImagePreviewDownloadTargets,
      selectedHiddenImagePreviewCount: selectedImages.selectedHiddenImagePreviewCount,
      selectedCollapsedImagePreviewCount: selectedImages.selectedCollapsedImagePreviewCount,
      inputSummaryByNodeId: inputs.inputSummaryByNodeId,
      inputReferenceAssetIdsByNodeId: inputs.inputReferenceAssetIdsByNodeId,
      inputPreviewAssetIdsByNodeId: inputs.inputPreviewAssetIdsByNodeId,
      inputPreviewSourceStateByNodeId: inputs.inputPreviewSourceStateByNodeId,
      selectedCanvasEdgeId: selection.selectedCanvasEdgeId,
      updateCanvasPrefs: mutations.updateCanvasPrefs,
      updateCanvasPanMode: preferences.updateCanvasPanMode,
      canvasPrefs: stores.canvasPrefs,
      canvasPanMode: preferences.canvasPanMode,
      spacePanActive: preferences.spacePanActive,
      connectionActionMenu: floating.connectionActionMenu,
      createNodeFromConnectionAction: interaction.createNodeFromConnectionAction,
      closeConnectionActionMenu: floating.closeConnectionActionMenu,
      menu: floating.menu,
      openImageFilePicker: execution.openImageFilePicker,
      addNode: execution.addNode,
      addImagePreviewNode: execution.addImagePreviewNode,
      addImageGenerationNode: execution.addImageGenerationNode,
      addVideoReferenceTemplate: execution.addVideoReferenceTemplate,
      closeCreateMenu: floating.closeCreateMenu,
      pasteImageAt: execution.pasteImageAt,
      textProviders: providers.textProviders,
      imageProviders: providers.imageProviders,
      videoProviders: providers.videoProviders,
      deferredInspectorNode: derived.deferredInspectorNode,
      clearNodeSelection: selection.clearCanvasNodeSelection,
      expandedHistoryNodeIds: floating.expandedHistoryNodeIds,
      resultReviewNodeId: floating.resultReviewNodeId,
      setResultReviewOpen: floating.setResultReviewOpen,
      updateCanvasNode: mutations.updateCanvasNode,
      onFocusWorkflowTemplateNode: interaction.focusWorkflowTemplateNode,
      startMultiSelectionConnect: interaction.startMultiSelectionConnect,
      connectMultiSelectionToTarget: interaction.connectMultiSelectionToTarget,
      layoutInspectorOpen,
      layoutReport,
      onAutoLayout: execution.autoLayoutCanvas,
      onCloseLayoutInspector: () => setLayoutInspectorOpen(false),
    },
    annotationToolbar: {
      annotationToolbarVisible,
      annotationToolbarPlacement,
    },
  });
}
