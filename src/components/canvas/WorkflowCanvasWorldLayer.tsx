import { memo } from 'react';
import { EdgeLayer } from '../../canvas/layers/EdgeLayer';
import { InteractionLayer } from '../../canvas/layers/InteractionLayer';
import { NodeLayer } from '../../canvas/layers/NodeLayer';
import { CanvasAnnotationLayer } from '../../canvas/layers/CanvasAnnotationLayer';
import { WorldSelectionLayer } from '../../canvas/layers/SelectionLayer';
import { CanvasWorldRasterLayer, CanvasWorldSurface } from '../../canvas/layers/CanvasWorldSurface';
import type { WorkflowCanvasWorldLayerProps } from '../../canvas/workflow/workflowCanvasLayerProps';

export const WorkflowCanvasWorldLayer = memo(function WorkflowCanvasWorldLayer({
  viewportLayer,
  edgeLayer,
  interactionLayer,
  nodeLayer,
  annotationLayer,
  selectionLayer,
}: WorkflowCanvasWorldLayerProps) {
  return (
    <CanvasWorldSurface
      rasterImageLayerEnabled={viewportLayer.rasterImageLayerEnabled}
      viewport={viewportLayer.viewport}
      gridRef={viewportLayer.canvasGridRef}
      worldRef={viewportLayer.worldElementRef}
    >
        <EdgeLayer
          edgeIds={edgeLayer.edgeIds}
          registerEdgeElement={edgeLayer.registerEdgeElement}
          nodeHandlePoint={edgeLayer.nodeHandlePoint}
          edgePath={edgeLayer.edgePath}
          onSelectEdge={edgeLayer.onSelectEdge}
          onShowEdgeCutAction={edgeLayer.onShowEdgeCutAction}
          onScheduleHideEdgeCutAction={edgeLayer.onScheduleHideEdgeCutAction}
          onContextMenu={edgeLayer.onContextMenu}
        />

        <InteractionLayer
          edgeCutAction={interactionLayer.edgeCutAction}
          registerConnectionDraftElement={interactionLayer.registerConnectionDraftElement}
          onClearEdgeCutHideTimer={interactionLayer.onClearEdgeCutHideTimer}
          onScheduleHideEdgeCutAction={interactionLayer.onScheduleHideEdgeCutAction}
          onCutEdge={interactionLayer.onCutEdge}
        />

        <CanvasWorldRasterLayer
          containerRef={viewportLayer.canvasRef}
          enabled={viewportLayer.rasterImageLayerEnabled}
          rendererKind={viewportLayer.rasterImageRenderer}
          viewport={viewportLayer.viewport}
          canvasSize={viewportLayer.canvasSize}
        />

        <NodeLayer
          nodeIds={nodeLayer.nodeIds}
          textProviders={nodeLayer.textProviders}
          imageProviders={nodeLayer.imageProviders}
          activeImageProviderId={nodeLayer.activeImageProviderId}
          videoProviders={nodeLayer.videoProviders}
          activeVideoProviderId={nodeLayer.activeVideoProviderId}
          annotationFocusNodeId={nodeLayer.annotationFocusNodeId}
          activeImageTool={nodeLayer.activeImageTool}
          knowledgeRecordCount={nodeLayer.knowledgeRecordCount}
          knowledgeVectorStatus={nodeLayer.knowledgeVectorStatus}
          inputSummaryByNodeId={nodeLayer.inputSummaryByNodeId}
          inputTextSourcesByNodeId={nodeLayer.inputTextSourcesByNodeId}
          inputReferenceAssetIdsByNodeId={nodeLayer.inputReferenceAssetIdsByNodeId}
          referenceMentionCandidates={nodeLayer.referenceMentionCandidates}
          inputPreviewAssetIdsByNodeId={nodeLayer.inputPreviewAssetIdsByNodeId}
          inputPreviewSourceStateByNodeId={nodeLayer.inputPreviewSourceStateByNodeId}
          inputReferenceSlotsByNodeId={nodeLayer.inputReferenceSlotsByNodeId}
          resultReviewNodeId={nodeLayer.resultReviewNodeId}
          isModelCallNode={nodeLayer.isModelCallNode}
          registerNodeElement={nodeLayer.registerNodeElement}
          onPointerDown={nodeLayer.onPointerDown}
          onSelect={nodeLayer.onSelect}
          onDelete={nodeLayer.onDelete}
          onPatch={nodeLayer.onPatch}
          onGenerate={nodeLayer.onGenerate}
          onFocusNode={nodeLayer.onFocusNode}
          onCreateCodexImageWorkflow={nodeLayer.onCreateCodexImageWorkflow}
          onRerunMetaInstructionBranches={nodeLayer.onRerunMetaInstructionBranches}
          onOpenImagePreview={nodeLayer.onOpenImagePreview}
          onDownloadImage={nodeLayer.onDownloadImage}
          onOpenImageEdit={nodeLayer.onOpenImageEdit}
          onOpenMultiAngle={nodeLayer.onOpenMultiAngle}
          onOpenSmartLayer={nodeLayer.onOpenSmartLayer}
          onSplitImageGrid={nodeLayer.onSplitImageGrid}
          onStartAnnotation={nodeLayer.onStartAnnotation}
          onStartMoveScale={nodeLayer.onStartMoveScale}
          onConnectStart={nodeLayer.onConnectStart}
          onResizeStart={nodeLayer.onResizeStart}
          onClearReferenceInputs={nodeLayer.onClearReferenceInputs}
          onReorderReferenceInputSlots={nodeLayer.onReorderReferenceInputSlots}
          onResultReviewOpenChange={nodeLayer.onResultReviewOpenChange}
          onUseHistoryAsReference={nodeLayer.onUseHistoryAsReference}
          onCreateBranchFromHistory={nodeLayer.onCreateBranchFromHistory}
          onSetHistoryOutput={nodeLayer.onSetHistoryOutput}
        />

        <CanvasAnnotationLayer
          nodes={annotationLayer.nodes}
          selectedNodeIds={annotationLayer.selectedNodeIds}
          registerAnnotationFrameElement={annotationLayer.registerAnnotationFrameElement}
          selectedAnnotationId={annotationLayer.selectedAnnotationId}
          draft={annotationLayer.draft}
          moveScaleMode={annotationLayer.moveScaleMode}
          moveScaleDraft={annotationLayer.moveScaleDraft}
          activeMoveScale={annotationLayer.activeMoveScale}
          imageRects={annotationLayer.imageRects}
          pendingAnnotation={annotationLayer.pendingAnnotation}
          onSelectAnnotation={annotationLayer.onSelectAnnotation}
          onMoveScaleOperationChange={annotationLayer.onMoveScaleOperationChange}
          onMoveScaleStrengthChange={annotationLayer.onMoveScaleStrengthChange}
          onClearMoveScale={annotationLayer.onClearMoveScale}
          onRunMoveScale={annotationLayer.onRunMoveScale}
        />

        <WorldSelectionLayer registerSnapGuideElement={selectionLayer.registerSnapGuideElement} />
    </CanvasWorldSurface>
  );
});
