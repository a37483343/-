import { useMemo, type RefObject, type PointerEvent as ReactPointerEvent } from 'react';
import type { ProviderConfig } from '../../services/llm';
import type { KnowledgeVectorIndexStatus } from '../../knowledge/retrieval/knowledgeRetrieval';
import { isModelCallNode } from '../features/execution/nodeRunState';
import { edgePath } from './workflowCanvasGeometry';
import { CANVAS_RASTER_IMAGE_RENDERER } from './workflowCanvasConstants';
import type { CanvasEdgeCutAction } from '../features/connection/useCanvasEdgeCutAction';
import type {
  GeneratorTextInputSource,
} from '../generatorInputSources';
import type {
  ReferenceInputSlot,
} from '../referenceInputSlots';
import type { CanvasReferenceMentionCandidate } from '../referenceMentions';
import type {
  WorkflowCanvasWorldLayerProps,
  WorkflowCanvasResizeHandle,
  WorkflowCanvasImageToolMode,
} from './workflowCanvasLayerProps';
import type {
  CanvasEdgeHandle,
  CanvasImagePreviewSourceState,
  CanvasNodeData,
  CanvasPoint,
  CanvasSize,
  CanvasViewport,
  ImageProviderConfig,
  VideoProviderConfig,
} from '../../types';
import type { WorkflowCanvasAnnotationCommands } from './useWorkflowCanvasAnnotationCommands';
import type { WorkflowCanvasStableActions } from './useWorkflowCanvasStableActions';
import { useStableEvent } from '../hooks/useStableCanvasValues';

interface UseWorkflowCanvasWorldLayerPropsParams {
  stableActions: WorkflowCanvasStableActions;
  rasterImageLayerEnabled: boolean;
  canvasRef: RefObject<HTMLDivElement | null>;
  canvasGridRef: RefObject<HTMLDivElement | null>;
  worldElementRef: RefObject<HTMLDivElement | null>;
  liveViewport: CanvasViewport;
  canvasSize: CanvasSize;
  visibleEdgeIds: string[];
  registerEdgeElement: (edgeId: string, kind: 'visible' | 'hit', element: SVGPathElement | null) => void;
  nodeHandlePointForEdge: (node: CanvasNodeData, handle: CanvasEdgeHandle) => CanvasPoint;
  selectCanvasEdge: (edgeId: string) => void;
  edgeCutAction: CanvasEdgeCutAction | null;
  registerConnectionDraftElement: (element: SVGPathElement | null) => void;
  visibleNodeIds: string[];
  textProviders: ProviderConfig[];
  imageProviders: ImageProviderConfig[];
  activeImageProviderId?: string;
  videoProviders?: VideoProviderConfig[];
  activeVideoProviderId?: string;
  annotationFocusNodeId?: string;
  activeImageTool?: { nodeId: string; mode: WorkflowCanvasImageToolMode };
  knowledgeRecordCount: number;
  knowledgeVectorStatus?: KnowledgeVectorIndexStatus;
  inputSummaryByNodeId: Map<string, { images: number; texts: number }>;
  inputTextSourcesByNodeId: Map<string, GeneratorTextInputSource[]>;
  inputReferenceAssetIdsByNodeId: Map<string, string[]>;
  referenceMentionCandidates: CanvasReferenceMentionCandidate[];
  inputPreviewAssetIdsByNodeId: Map<string, string[]>;
  inputPreviewSourceStateByNodeId: Map<string, CanvasImagePreviewSourceState>;
  inputReferenceSlotsByNodeId: Map<string, ReferenceInputSlot[]>;
  resultReviewNodeId?: string;
  onResultReviewOpenChange: (nodeId: string, open: boolean) => void;
  registerNodeElement: (nodeId: string, element: HTMLDivElement | null) => void;
  registerAnnotationFrameElement: WorkflowCanvasWorldLayerProps['annotationLayer']['registerAnnotationFrameElement'];
  handleCanvasNodePointerDown: (event: ReactPointerEvent<HTMLDivElement>, nodeId: string) => void;
  updateCanvasNode: (id: string, patch: Partial<CanvasNodeData>, options?: { persist?: boolean; undo?: boolean }) => void;
  handleStartAnnotation: (node: CanvasNodeData) => void;
  handleStartMoveScale: (node: CanvasNodeData) => void;
  nodes: CanvasNodeData[];
  selectedCanvasNodeIds: string[];
  annotationCommands: WorkflowCanvasAnnotationCommands;
  annotationActiveMoveScale?: WorkflowCanvasWorldLayerProps['annotationLayer']['activeMoveScale'];
  handleRunSelectedMoveScaleEdit: () => void;
  registerSnapGuideElement: WorkflowCanvasWorldLayerProps['selectionLayer']['registerSnapGuideElement'];
  focusViewportAtWorldPoint: (worldX: number, worldY: number, options?: { minZoom?: number; zoom?: number }) => void;
}

export function useWorkflowCanvasWorldLayerProps({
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
  resultReviewNodeId,
  onResultReviewOpenChange,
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
}: UseWorkflowCanvasWorldLayerPropsParams): WorkflowCanvasWorldLayerProps {
  const focusNode = useStableEvent((node: CanvasNodeData) => {
    focusViewportAtWorldPoint(
      node.position.x + node.size.width / 2,
      node.position.y + node.size.height / 2,
      node.workflowTemplate ? { minZoom: 0.92 } : undefined,
    );
  });

  const viewportLayer = useMemo(() => ({
    rasterImageLayerEnabled,
    rasterImageRenderer: CANVAS_RASTER_IMAGE_RENDERER,
    canvasRef,
    canvasGridRef,
    worldElementRef,
    viewport: liveViewport,
    canvasSize,
  }), [canvasGridRef, canvasRef, canvasSize, liveViewport, rasterImageLayerEnabled, worldElementRef]);

  const edgeLayer = useMemo(() => ({
    edgeIds: visibleEdgeIds,
    registerEdgeElement,
    nodeHandlePoint: nodeHandlePointForEdge,
    edgePath,
    onSelectEdge: selectCanvasEdge,
    onShowEdgeCutAction: stableActions.stableShowEdgeCutAction,
    onScheduleHideEdgeCutAction: stableActions.stableScheduleHideEdgeCutAction,
    onContextMenu: stableActions.stableOpenContextMenu,
  }), [
    nodeHandlePointForEdge,
    registerEdgeElement,
    selectCanvasEdge,
    stableActions,
    visibleEdgeIds,
  ]);

  const interactionLayer = useMemo(() => ({
    edgeCutAction,
    registerConnectionDraftElement,
    onClearEdgeCutHideTimer: stableActions.stableClearEdgeCutHideTimer,
    onScheduleHideEdgeCutAction: stableActions.stableScheduleHideEdgeCutAction,
    onCutEdge: stableActions.stableCutCanvasEdge,
  }), [
    edgeCutAction,
    registerConnectionDraftElement,
    stableActions,
  ]);

  const nodeLayer = useMemo(() => ({
    nodeIds: visibleNodeIds,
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
    resultReviewNodeId,
    isModelCallNode,
    registerNodeElement,
    onPointerDown: handleCanvasNodePointerDown,
    onSelect: stableActions.stableHandleNodeSelect,
    onDelete: stableActions.stableNodeDelete,
    onPatch: updateCanvasNode,
    onGenerate: stableActions.stableNodeGenerate,
    onFocusNode: focusNode,
    onCreateCodexImageWorkflow: stableActions.stableCreateCodexImageWorkflow,
    onRerunMetaInstructionBranches: stableActions.stableRerunMetaInstructionBranches,
    onOpenImagePreview: stableActions.stableOpenImagePreview,
    onDownloadImage: stableActions.stableDownloadImage,
    onOpenImageEdit: stableActions.stableOpenImageEdit,
    onOpenMultiAngle: stableActions.stableOpenMultiAngle,
    onOpenSmartLayer: stableActions.stableOpenSmartLayer,
    onSplitImageGrid: stableActions.stableSplitImageGrid,
    onStartAnnotation: handleStartAnnotation,
    onStartMoveScale: handleStartMoveScale,
    onConnectStart: stableActions.stableStartConnect,
    onResizeStart: stableActions.stableStartNodeResize,
    onClearReferenceInputs: stableActions.stableClearReferenceInputs,
    onReorderReferenceInputSlots: stableActions.stableReorderReferenceInputSlots,
    onResultReviewOpenChange,
    onUseHistoryAsReference: stableActions.stableCreateNodeFromHistory,
    onCreateBranchFromHistory: stableActions.stableCreateBranchFromHistory,
    onSetHistoryOutput: stableActions.stableSetHistoryOutput,
  }), [
    activeImageProviderId,
    activeImageTool,
    activeVideoProviderId,
    annotationFocusNodeId,
    focusNode,
    handleCanvasNodePointerDown,
    handleStartAnnotation,
    handleStartMoveScale,
    imageProviders,
    inputPreviewAssetIdsByNodeId,
    inputPreviewSourceStateByNodeId,
    inputReferenceAssetIdsByNodeId,
    referenceMentionCandidates,
    inputReferenceSlotsByNodeId,
    onResultReviewOpenChange,
    inputSummaryByNodeId,
    inputTextSourcesByNodeId,
    knowledgeRecordCount,
    knowledgeVectorStatus,
    registerNodeElement,
    resultReviewNodeId,
    stableActions,
    textProviders,
    updateCanvasNode,
    videoProviders,
    visibleNodeIds,
  ]);

  const annotationLayer = useMemo(() => ({
    nodes,
    selectedNodeIds: selectedCanvasNodeIds,
    registerAnnotationFrameElement,
    selectedAnnotationId: annotationCommands.selectedAnnotationId,
    draft: annotationCommands.draft,
    moveScaleMode: annotationCommands.moveScaleMode,
    moveScaleDraft: annotationCommands.moveScaleDraftPreview,
    activeMoveScale: annotationActiveMoveScale,
    imageRects: annotationCommands.imageRects,
    pendingAnnotation: annotationCommands.pendingAnnotationPreview,
    onSelectAnnotation: annotationCommands.selectAnnotation,
    onMoveScaleOperationChange: annotationCommands.setMoveScaleOperation,
    onMoveScaleStrengthChange: annotationCommands.setMoveScaleStrength,
    onClearMoveScale: annotationCommands.clearSelectedMoveScale,
    onRunMoveScale: handleRunSelectedMoveScaleEdit,
  }), [
    annotationActiveMoveScale,
    annotationCommands.clearSelectedMoveScale,
    annotationCommands.draft,
    annotationCommands.imageRects,
    annotationCommands.moveScaleDraftPreview,
    annotationCommands.moveScaleMode,
    annotationCommands.pendingAnnotationPreview,
    annotationCommands.selectAnnotation,
    annotationCommands.selectedAnnotationId,
    annotationCommands.setMoveScaleOperation,
    annotationCommands.setMoveScaleStrength,
    handleRunSelectedMoveScaleEdit,
    nodes,
    registerAnnotationFrameElement,
    selectedCanvasNodeIds,
  ]);

  const selectionLayer = useMemo(() => ({
    registerSnapGuideElement,
  }), [registerSnapGuideElement]);

  return useMemo(() => ({
    viewportLayer,
    edgeLayer,
    interactionLayer,
    nodeLayer,
    annotationLayer,
    selectionLayer,
  }), [
    annotationLayer,
    edgeLayer,
    interactionLayer,
    nodeLayer,
    selectionLayer,
    viewportLayer,
  ]);
}
