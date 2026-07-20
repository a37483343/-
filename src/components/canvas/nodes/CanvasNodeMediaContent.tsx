import type { PointerEvent, ReactNode, RefObject } from 'react';
import type { GenerationReviewSelection } from '../../../canvas/features/generation-review/useGenerationReviewSelection';
import type {
  CanvasEdgeHandle,
  CanvasImagePreviewSourceState,
  CanvasNodeData,
} from '../../../types';
import type { ReferenceInputSlot } from '../../../canvas/referenceInputSlots';
import { NodeConnectionHandles } from './shared';
import { DraggableReferenceInputRail } from './shared/DraggableReferenceInputRail';
import { NodePreviewStage } from './shared/NodePreviewStage';

interface CanvasNodeMediaContentProps {
  node: CanvasNodeData;
  meta: { label: string; icon: ReactNode };
  isResult: boolean;
  isGenerator: boolean;
  isImagePreview: boolean;
  selected: boolean;
  annotationFocus: boolean;
  compactImageSurface: boolean;
  showReferenceInputRail: boolean;
  lightweightImageDragRendering: boolean;
  inputPreviewAssetIds?: string[];
  referenceAssetIds?: string[];
  inputPreviewSourceState?: CanvasImagePreviewSourceState;
  textEditorRef: RefObject<HTMLTextAreaElement | null>;
  referenceInputSlots?: ReferenceInputSlot[];
  metaInstructionImageConcurrency: number;
  onOpenImagePreview: (assetId: string, title: string) => void;
  onDownloadImage: (assetId: string, title: string) => void;
  onRerunImagePreviewSource?: () => void;
  onEditImagePreview?: () => void;
  onSelectWorkflowStep?: (stepIndex: number) => void;
  resultReviewOpen?: boolean;
  resultReviewSelection?: GenerationReviewSelection;
  onResultReviewOpenChange?: (open: boolean) => void;
  onPatch: (id: string, patch: Partial<CanvasNodeData>, options?: { persist?: boolean; undo?: boolean }) => void;
  onConnectStart: (event: PointerEvent<HTMLButtonElement>, node: CanvasNodeData, handle: CanvasEdgeHandle) => void;
  onReorderReferenceInputSlots?: (nodeId: string, edgeIds: string[]) => void;
}

export function CanvasNodeMediaContent({
  node,
  meta,
  isResult,
  isGenerator,
  isImagePreview,
  selected,
  annotationFocus,
  compactImageSurface,
  showReferenceInputRail,
  lightweightImageDragRendering,
  inputPreviewAssetIds,
  referenceAssetIds,
  inputPreviewSourceState,
  textEditorRef,
  referenceInputSlots,
  metaInstructionImageConcurrency,
  onOpenImagePreview,
  onDownloadImage,
  onRerunImagePreviewSource,
  onEditImagePreview,
  onSelectWorkflowStep,
  resultReviewOpen,
  resultReviewSelection,
  onResultReviewOpenChange,
  onPatch,
  onConnectStart,
  onReorderReferenceInputSlots,
}: CanvasNodeMediaContentProps) {
  const connectionHandles = annotationFocus
    ? null
    : (
      <NodeConnectionHandles
        node={node}
        selected={selected}
        onConnectStart={onConnectStart}
        hideLeftHandle={showReferenceInputRail}
      />
    );
  const renderConnectionHandlesInsideCard = !annotationFocus && !isImagePreview && !isResult;

  return (
    <>
      <NodePreviewStage
        node={node}
        meta={meta}
        isResult={isResult}
        isGenerator={isGenerator}
        inputPreviewAssetIds={inputPreviewAssetIds}
        referenceAssetIds={referenceAssetIds}
        inputPreviewSourceState={inputPreviewSourceState}
        onOpenImagePreview={onOpenImagePreview}
        onDownloadImage={onDownloadImage}
        onRerunImagePreviewSource={onRerunImagePreviewSource}
        onEditImagePreview={onEditImagePreview}
        onSelectWorkflowStep={onSelectWorkflowStep}
        resultReviewOpen={resultReviewOpen}
        resultReviewSelection={resultReviewSelection}
        onResultReviewOpenChange={onResultReviewOpenChange}
        onPatch={onPatch}
        selected={selected}
        isDragging={lightweightImageDragRendering}
        textEditorRef={textEditorRef}
        metaInstructionImageConcurrency={metaInstructionImageConcurrency}
      />
      {showReferenceInputRail && !compactImageSurface ? (
        <DraggableReferenceInputRail
          node={node}
          slots={referenceInputSlots}
          onConnectStart={onConnectStart}
          onReorderSlots={onReorderReferenceInputSlots}
        />
      ) : null}
      {renderConnectionHandlesInsideCard ? connectionHandles : null}
    </>
  );
}
