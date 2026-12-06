import { useMemo, type RefObject } from 'react';
import { rerunMetaInstructionNodeBranches, runCanvasNode } from '../execution/canvasRunner';
import { useStableEvent } from '../hooks/useStableCanvasValues';
import { useCanvasKeyboardShortcuts } from '../features/keyboard/useCanvasKeyboardShortcuts';
import { ECOMMERCE_POSTER_NODE_TYPE } from '../metaInstructionKinds';
import type {
  CanvasGenerationHistoryItem,
  CanvasNodeData,
  CanvasPoint,
  CanvasPrefs,
  CanvasViewMode,
} from '../../types';
import type { ImageAssetRecord } from '../../utils/assetRepository';
import type { ImageGridSplitSpec } from '../features/image-preview/imageGridSplit';
import { BUTTON_ZOOM_FACTOR } from './workflowCanvasConstants';

type SetState<T> = (value: T | ((current: T) => T)) => void;

interface UseWorkflowCanvasStableActionsOptions {
  canvasRef: RefObject<HTMLDivElement | null>;
  selectedCanvasNodeIdsRef: RefObject<string[]>;
  selectedCanvasEdgeIdRef: RefObject<string | null | undefined>;
  canvasPrefs: CanvasPrefs;
  startNodeDrag: (...args: any[]) => any;
  startNodeResize: (...args: any[]) => any;
  handleNodeSelect: (...args: any[]) => any;
  startConnect: (...args: any[]) => any;
  generateForNode: (node: CanvasNodeData) => any;
  openImagePreview: (assetId: string, title: string) => void;
  openImageEdit: (node: CanvasNodeData) => void;
  openMultiAngle: (node: CanvasNodeData) => void;
  setSelectedImagePreviewMode: (mode: 'hidden' | 'collapsed') => void;
  restoreSelectedImagePreviews: () => void;
  navigateImagePreview: (...args: any[]) => any;
  downloadImageAsset: (assetId: string, title: string) => any;
  splitImagePreviewGrid: (node: CanvasNodeData, spec: ImageGridSplitSpec) => any;
  openSelectedImagePreviewEdit: () => void;
  downloadSelectedImagePreview: () => void;
  showEdgeCutAction: (...args: any[]) => any;
  scheduleHideEdgeCutAction: (...args: any[]) => any;
  clearEdgeCutHideTimer: (...args: any[]) => any;
  cutCanvasEdge: (...args: any[]) => any;
  clearReferenceInputsForNode: (...args: any[]) => any;
  reorderReferenceInputSlots: (...args: any[]) => any;
  openContextMenu: (...args: any[]) => any;
  clearNodeSelection: () => void;
  apiSettingsOpen: boolean;
  setApiSettingsOpen: SetState<boolean>;
  addNode: (...args: any[]) => any;
  addImageGenerationNode: (position?: CanvasPoint) => void;
  addVideoReferenceTemplate: (position?: CanvasPoint) => void;
  toWorld: (x: number, y: number) => CanvasPoint;
  runSelectedNode: () => any;
  runSelectedGeneratorNodes: (nodeIds: string[]) => any;
  stopRunningNodes: () => void;
  openCanvasImportPicker: () => void;
  openCleanupDialog: () => void;
  clearCanvas: () => void;
  updateCanvasPrefs: (patch: Partial<CanvasPrefs>) => void;
  knowledgePanelOpen: boolean;
  setKnowledgePanelOpen: SetState<boolean>;
  openSystemAnnouncement: () => void;
  setLogsOpen: SetState<boolean>;
  addAssistantImageAsset: (asset: ImageAssetRecord, position?: CanvasPoint) => any;
  createNodeFromGeneratedHistoryItem: (...args: any[]) => any;
  appendPromptToSelectedNodes: (...args: any[]) => any;
  createCodexImageWorkflow: (...args: any[]) => any;
  stitchCodexImageWorkflow: (...args: any[]) => any;
  writeToSelectedMetaInstructionNode: (...args: any[]) => any;
  zoomViewportFromCenter: (zoomFactor: number) => void;
  fitCanvasContent: () => void;
  focusMinimapPoint: (...args: any[]) => any;
  alignSelectedNodes: (...args: any[]) => any;
  deleteHistoryItem: (node: CanvasNodeData, item: CanvasGenerationHistoryItem) => any;
  toggleGenerationHistory: (...args: any[]) => any;
  setHistoryItemAsOutput: (...args: any[]) => any;
  createNodeFromHistoryItem: (...args: any[]) => any;
  createBranchFromHistoryItem: (...args: any[]) => any;
  copyCanvasSelection: () => boolean;
  pasteCanvasClipboard: () => boolean;
  pasteImageFromClipboard: (event: ClipboardEvent) => void;
  undoCanvas: () => boolean;
  redoCanvas?: () => boolean;
  selectAllNodes?: () => void;
  duplicateSelection?: () => void;
  zoomIn?: () => void;
  zoomOut?: () => void;
  resetZoom?: () => void;
  deleteCanvasEdge: (id: string) => void;
  deleteNodesWithAssets: (ids: string[]) => any;
}

export function useWorkflowCanvasStableActions({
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
  openMultiAngle,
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
  clearNodeSelection,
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
  createBranchFromHistoryItem,
  copyCanvasSelection,
  pasteCanvasClipboard,
  pasteImageFromClipboard,
  undoCanvas,
  redoCanvas,
  selectAllNodes,
  duplicateSelection,
  zoomIn,
  zoomOut,
  resetZoom,
  deleteCanvasEdge,
  deleteNodesWithAssets,
}: UseWorkflowCanvasStableActionsOptions) {
  const deleteSelectedCanvasItems = useStableEvent(async () => {
    const selectedNodeIds = selectedCanvasNodeIdsRef.current;
    if (selectedNodeIds.length) {
      await deleteNodesWithAssets(selectedNodeIds);
      return;
    }
    const selectedEdgeId = selectedCanvasEdgeIdRef.current;
    if (selectedEdgeId) {
      deleteCanvasEdge(selectedEdgeId);
    }
  });

  useCanvasKeyboardShortcuts({
    canvasRef,
    copyCanvasSelection,
    deleteSelectedCanvasItems,
    pasteCanvasClipboard,
    pasteImageFromClipboard,
    undoCanvas,
    redoCanvas,
    selectAllNodes,
    duplicateSelection,
    zoomIn,
    zoomOut,
    resetZoom,
  });

  const stableStartNodeDrag = useStableEvent(startNodeDrag);
  const stableStartNodeResize = useStableEvent(startNodeResize);
  const stableHandleNodeSelect = useStableEvent(handleNodeSelect);
  const stableStartConnect = useStableEvent(startConnect);
  const stableNodeDelete = useStableEvent((id: string) => {
    void deleteNodesWithAssets([id]);
  });
  const stableNodeGenerate = useStableEvent((node: CanvasNodeData) => {
    void generateForNode(node);
  });
  const stableRerunMetaInstructionBranches = useStableEvent((node: CanvasNodeData, branchIds?: string[]) => {
    void rerunMetaInstructionNodeBranches(node.id, branchIds);
  });
  const stableOpenImagePreview = useStableEvent((assetId: string, title: string) => {
    openImagePreview(assetId, title);
  });
  const stableOpenImageEdit = useStableEvent((node: CanvasNodeData) => {
    openImageEdit(node);
  });
  const stableOpenMultiAngle = useStableEvent((node: CanvasNodeData) => {
    openMultiAngle(node);
  });
  const stableHideSelectedImagePreviews = useStableEvent(() => {
    setSelectedImagePreviewMode('hidden');
  });
  const stableCollapseSelectedImagePreviews = useStableEvent(() => {
    setSelectedImagePreviewMode('collapsed');
  });
  const stableRestoreSelectedImagePreviews = useStableEvent(restoreSelectedImagePreviews);
  const stableNavigateImagePreview = useStableEvent(navigateImagePreview);
  const stableDownloadImage = useStableEvent((assetId: string, title: string) => {
    void downloadImageAsset(assetId, title);
  });
  const stableSplitImageGrid = useStableEvent((node: CanvasNodeData, spec: ImageGridSplitSpec) => {
    void splitImagePreviewGrid(node, spec);
  });
  const stableOpenSelectedImagePreviewEdit = useStableEvent(openSelectedImagePreviewEdit);
  const stableDownloadSelectedImagePreview = useStableEvent(downloadSelectedImagePreview);
  const stableShowEdgeCutAction = useStableEvent(showEdgeCutAction);
  const stableScheduleHideEdgeCutAction = useStableEvent(scheduleHideEdgeCutAction);
  const stableClearEdgeCutHideTimer = useStableEvent(clearEdgeCutHideTimer);
  const stableCutCanvasEdge = useStableEvent(cutCanvasEdge);
  const stableClearReferenceInputs = useStableEvent(clearReferenceInputsForNode);
  const stableReorderReferenceInputSlots = useStableEvent(reorderReferenceInputSlots);
  const stableOpenContextMenu = useStableEvent(openContextMenu);
  const stableToggleApiSettings = useStableEvent(() => {
    const nextOpen = !apiSettingsOpen;
    if (nextOpen) {
      setKnowledgePanelOpen(false);
      clearNodeSelection();
    }
    setApiSettingsOpen(nextOpen);
  });
  const stableCloseApiSettings = useStableEvent(() => setApiSettingsOpen(false));
  const stableAddPromptNode = useStableEvent(() => addNode('prompt', toWorld(window.innerWidth / 2 - 240, 180)));
  const stableAddEcommercePosterNode = useStableEvent(() => addNode(ECOMMERCE_POSTER_NODE_TYPE, toWorld(window.innerWidth / 2 - 360, 180)));
  const stableAddImageGenerationNode = useStableEvent(() => addImageGenerationNode(toWorld(window.innerWidth / 2 - 280, 180)));
  const stableAddVideoNode = useStableEvent(() => addNode('video', toWorld(window.innerWidth / 2 - 260, 180)));
  const stableAddLoopNode = useStableEvent(() => addNode('loop', toWorld(window.innerWidth / 2 - 240, 180)));
  const stableAddVideoReferenceTemplate = useStableEvent(() => addVideoReferenceTemplate(toWorld(window.innerWidth / 2 - 780, 180)));
  const stableRunSelectedNode = useStableEvent(() => {
    void runSelectedNode();
  });
  const stableRunSelectedGenerators = useStableEvent((nodeIds: string[]) => {
    void runSelectedGeneratorNodes(nodeIds);
  });
  const stableStopRunningNodes = useStableEvent(stopRunningNodes);
  const stableOpenCanvasImport = useStableEvent(openCanvasImportPicker);
  const stableOpenCleanupDialog = useStableEvent(openCleanupDialog);
  const stableClearCanvas = useStableEvent(clearCanvas);
  const stableSetViewMode = useStableEvent((viewMode: CanvasViewMode) => updateCanvasPrefs({ viewMode }));
  const stableToggleMinimap = useStableEvent(() => updateCanvasPrefs({ showMinimap: !canvasPrefs.showMinimap }));
  const stableToggleKnowledgePanel = useStableEvent(() => {
    const nextOpen = !knowledgePanelOpen;
    if (nextOpen) {
      setApiSettingsOpen(false);
      clearNodeSelection();
    }
    setKnowledgePanelOpen(nextOpen);
  });
  const stableOpenSystemAnnouncement = useStableEvent(openSystemAnnouncement);
  const stableToggleLogs = useStableEvent(() => setLogsOpen((value) => !value));
  const stableToggleTopbarCompact = useStableEvent(() => updateCanvasPrefs({ compactTopbar: !canvasPrefs.compactTopbar }));
  const stableCloseKnowledgePanel = useStableEvent(() => setKnowledgePanelOpen(false));
  const stableCreateAssistantImageNode = useStableEvent((asset: ImageAssetRecord, screenPoint?: CanvasPoint) => (
    addAssistantImageAsset(
      asset,
      screenPoint ? toWorld(screenPoint.x, screenPoint.y) : undefined,
    )
  ));
  const stableCreateNodeFromGeneratedHistory = useStableEvent(createNodeFromGeneratedHistoryItem);
  const stableAppendPromptToSelectedNodes = useStableEvent(appendPromptToSelectedNodes);
  const stableCreateCodexImageWorkflow = useStableEvent(createCodexImageWorkflow);
  const stableStitchCodexImageWorkflow = useStableEvent(stitchCodexImageWorkflow);
  const stableWriteMetaInstructionNode = useStableEvent(writeToSelectedMetaInstructionNode);
  const stableZoomOut = useStableEvent(() => zoomViewportFromCenter(1 / BUTTON_ZOOM_FACTOR));
  const stableZoomIn = useStableEvent(() => zoomViewportFromCenter(BUTTON_ZOOM_FACTOR));
  const stableFitCanvasContent = useStableEvent(fitCanvasContent);
  const stableFocusMinimapPoint = useStableEvent(focusMinimapPoint);
  const stableDeleteSelected = useStableEvent(() => {
    void deleteSelectedCanvasItems();
  });
  const stableUndoCanvas = useStableEvent(() => {
    undoCanvas();
  });
  const stableCopyCanvasSelection = useStableEvent(() => {
    copyCanvasSelection();
  });
  const stableAlignSelectedNodes = useStableEvent(alignSelectedNodes);
  const stableRunNode = useStableEvent((id: string) => {
    void runCanvasNode(id);
  });
  const stableDeleteNode = useStableEvent((id: string) => {
    void deleteNodesWithAssets([id]);
  });
  const stableDeleteHistoryItem = useStableEvent((node: CanvasNodeData, item: CanvasGenerationHistoryItem) => {
    void deleteHistoryItem(node, item);
  });
  const stableToggleGenerationHistory = useStableEvent(toggleGenerationHistory);
  const stableSetHistoryOutput = useStableEvent(setHistoryItemAsOutput);
  const stableCreateNodeFromHistory = useStableEvent(createNodeFromHistoryItem);
  const stableCreateBranchFromHistory = useStableEvent(createBranchFromHistoryItem);
  const stableCloseLogs = useStableEvent(() => setLogsOpen(false));

  return useMemo(() => ({
    stableStartNodeDrag,
    stableStartNodeResize,
    stableHandleNodeSelect,
    stableStartConnect,
    stableNodeDelete,
    stableNodeGenerate,
    stableRerunMetaInstructionBranches,
    stableOpenImagePreview,
    stableOpenImageEdit,
    stableOpenMultiAngle,
    stableHideSelectedImagePreviews,
    stableCollapseSelectedImagePreviews,
    stableRestoreSelectedImagePreviews,
    stableNavigateImagePreview,
    stableDownloadImage,
    stableSplitImageGrid,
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
    stableAddImageGenerationNode,
    stableAddVideoNode,
    stableAddLoopNode,
    stableAddVideoReferenceTemplate,
    stableRunSelectedNode,
    stableRunSelectedGenerators,
    stableStopRunningNodes,
    stableOpenCanvasImport,
    stableOpenCleanupDialog,
    stableClearCanvas,
    stableSetViewMode,
    stableToggleMinimap,
    stableToggleKnowledgePanel,
    stableOpenSystemAnnouncement,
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
    stableUndoCanvas,
    stableCopyCanvasSelection,
    stableAlignSelectedNodes,
    stableRunNode,
    stableDeleteNode,
    stableDeleteHistoryItem,
    stableToggleGenerationHistory,
    stableSetHistoryOutput,
    stableCreateNodeFromHistory,
    stableCreateBranchFromHistory,
    stableCloseLogs,
  }), []);
}

export type WorkflowCanvasStableActions = ReturnType<typeof useWorkflowCanvasStableActions>;
