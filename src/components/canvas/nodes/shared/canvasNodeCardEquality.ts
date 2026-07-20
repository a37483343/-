import type { KnowledgeVectorIndexStatus } from '../../../../knowledge/retrieval/knowledgeRetrieval';
import {
  sameGeneratorTextInputSources,
  sameImagePreviewSourceState,
  sameInputSummary,
  sameStringList,
} from '../../../../canvas/render/canvasNodePropComparisons';
import type { CanvasNodeProps } from '../../CanvasNodeCard';

function sameKnowledgeVectorStatus(left?: KnowledgeVectorIndexStatus, right?: KnowledgeVectorIndexStatus) {
  return left?.enabled === right?.enabled &&
    left?.indexedRecords === right?.indexedRecords &&
    left?.indexedChunks === right?.indexedChunks &&
    left?.model === right?.model &&
    left?.error === right?.error;
}

export function areCanvasNodePropsEqual(previous: CanvasNodeProps, next: CanvasNodeProps) {
  return previous.node === next.node &&
    previous.textProviders === next.textProviders &&
    previous.imageProviders === next.imageProviders &&
    previous.activeImageProviderId === next.activeImageProviderId &&
    previous.videoProviders === next.videoProviders &&
    previous.activeVideoProviderId === next.activeVideoProviderId &&
    previous.knowledgeRecordCount === next.knowledgeRecordCount &&
    sameKnowledgeVectorStatus(previous.knowledgeVectorStatus, next.knowledgeVectorStatus) &&
    previous.selected === next.selected &&
    previous.isDragging === next.isDragging &&
    previous.annotationFocus === next.annotationFocus &&
    previous.imageToolMode === next.imageToolMode &&
    previous.onPointerDown === next.onPointerDown &&
    previous.onSelect === next.onSelect &&
    previous.onDelete === next.onDelete &&
    previous.onPatch === next.onPatch &&
    previous.onGenerate === next.onGenerate &&
    previous.onCreateCodexImageWorkflow === next.onCreateCodexImageWorkflow &&
    previous.onRerunMetaInstructionBranches === next.onRerunMetaInstructionBranches &&
    previous.onOpenImagePreview === next.onOpenImagePreview &&
    previous.onDownloadImage === next.onDownloadImage &&
    previous.onOpenImageEdit === next.onOpenImageEdit &&
    previous.onOpenMultiAngle === next.onOpenMultiAngle &&
    previous.onOpenSmartLayer === next.onOpenSmartLayer &&
    previous.onSplitImageGrid === next.onSplitImageGrid &&
    previous.onStartAnnotation === next.onStartAnnotation &&
    previous.onStartMoveScale === next.onStartMoveScale &&
    previous.onConnectStart === next.onConnectStart &&
    previous.onResizeStart === next.onResizeStart &&
    previous.onClearReferenceInputs === next.onClearReferenceInputs &&
    previous.onReorderReferenceInputSlots === next.onReorderReferenceInputSlots &&
    previous.isConnectTarget === next.isConnectTarget &&
    sameInputSummary(previous.inputSummary, next.inputSummary) &&
    sameGeneratorTextInputSources(previous.inputTextSources, next.inputTextSources) &&
    sameStringList(previous.referenceAssetIds, next.referenceAssetIds) &&
    previous.resultReviewOpen === next.resultReviewOpen &&
    previous.onResultReviewOpenChange === next.onResultReviewOpenChange &&
    previous.onUseHistoryAsReference === next.onUseHistoryAsReference &&
    previous.onCreateBranchFromHistory === next.onCreateBranchFromHistory &&
    previous.onSetHistoryOutput === next.onSetHistoryOutput &&
    previous.referenceMentionCandidates === next.referenceMentionCandidates &&
    sameStringList(previous.inputPreviewAssetIds, next.inputPreviewAssetIds) &&
    sameImagePreviewSourceState(previous.inputPreviewSourceState, next.inputPreviewSourceState) &&
    previous.referenceInputSlots === next.referenceInputSlots;
}
