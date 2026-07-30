import {
  ChevronLeft,
  ChevronRight,
  ScanSearch,
} from 'lucide-react';
import {
  memo,
  useState,
  type PointerEvent,
} from 'react';
import {
  generationReviewReferenceAssetId,
} from '../../../../../canvas/features/generation-review/generationReviewState';
import type { GenerationReviewSelection } from '../../../../../canvas/features/generation-review/useGenerationReviewSelection';
import type { CanvasNodeData } from '../../../../../types';
import type { ImageAssetRecord } from '../../../../../utils/assetRepository';
import { CanvasAssetPreview } from '../../image-preview/CanvasAssetPreview';

function stopReviewPointer(event: PointerEvent<HTMLElement>) {
  event.stopPropagation();
}

export interface InlineGenerationResultReviewProps {
  node: CanvasNodeData;
  selected: boolean;
  isDragging: boolean;
  open: boolean;
  currentReferenceAssetIds?: string[];
  reviewSelection: GenerationReviewSelection;
  onOpenChange: (open: boolean) => void;
  onOpenImagePreview: (assetId: string, title: string) => void;
  onAssetReady?: (asset: ImageAssetRecord) => void;
}

export const InlineGenerationResultReview = memo(function InlineGenerationResultReview({
  node,
  selected,
  isDragging,
  open,
  currentReferenceAssetIds,
  reviewSelection,
  onOpenChange,
  onOpenImagePreview,
  onAssetReady,
}: InlineGenerationResultReviewProps) {
  const currentOutputAssetId = node.outputAssetIds?.[0];
  const [comparisonSplit, setComparisonSplit] = useState(50);
  const selectedItem = reviewSelection.selectedItem;
  const previewAssetId = selectedItem?.assetId ?? currentOutputAssetId;
  const closedPreviewAssetId = currentOutputAssetId ?? previewAssetId;
  const referenceAssetId = generationReviewReferenceAssetId(selectedItem, currentReferenceAssetIds);
  const reviewVisible = open && selected && !isDragging && Boolean(previewAssetId);
  const canCompare = Boolean(referenceAssetId && previewAssetId);

  if (!closedPreviewAssetId) {
    return null;
  }

  if (!reviewVisible) {
    return (
      <>
        <CanvasAssetPreview
          assetId={closedPreviewAssetId}
          alt={node.title}
          onOpen={onOpenImagePreview}
          onAssetReady={onAssetReady}
          preferRaster={false}
        />
        {selected && !isDragging ? (
          <button
            className="node-result-review-trigger"
            type="button"
            aria-label="在节点中查看生成结果详情"
            title="结果详情"
            onPointerDown={stopReviewPointer}
            onClick={(event) => {
              event.stopPropagation();
              onOpenChange(true);
            }}
          >
            <ScanSearch size={15} />
            <span>结果详情</span>
          </button>
        ) : null}
      </>
    );
  }

  return (
    <section
      className={`node-result-review ${canCompare ? 'can-compare' : 'is-result-only'}`}
      data-testid="node-result-review"
      aria-label="节点生成结果详情"
      onPointerDown={stopReviewPointer}
    >
      <div className="node-result-review__stage">
        {referenceAssetId ? (
          <div className="node-result-review__image is-reference">
            <CanvasAssetPreview
              assetId={referenceAssetId}
              alt={`${node.title} 参考图`}
              renderMode="preview"
              imageStyle={{ objectFit: 'cover' }}
              onOpen={onOpenImagePreview}
              preferRaster={false}
            />
          </div>
        ) : null}
        <div
          className="node-result-review__image is-result"
          style={canCompare ? { clipPath: `inset(0 0 0 ${comparisonSplit}%)` } : undefined}
        >
          <CanvasAssetPreview
            assetId={previewAssetId}
            alt={`${node.title} 生成结果`}
            renderMode="preview"
            imageStyle={{ objectFit: 'cover' }}
            onOpen={onOpenImagePreview}
            onAssetReady={onAssetReady}
            preferRaster={false}
          />
        </div>

        {canCompare ? (
          <>
            <div className="node-result-review__badges" aria-hidden="true">
              <span className="is-reference">参考图</span>
              <span className="is-result">生成结果</span>
            </div>
            <div className="node-result-review__divider" style={{ left: `${comparisonSplit}%` }}>
              <span><ChevronLeft size={12} /><ChevronRight size={12} /></span>
            </div>
            <input
              className="node-result-review__range"
              type="range"
              min="8"
              max="92"
              value={comparisonSplit}
              aria-label="拖动查看参考图与生成结果对比"
              onChange={(event) => setComparisonSplit(Number(event.target.value))}
            />
          </>
        ) : (
          <span className="node-result-review__no-reference">当前结果没有可用的参考图快照</span>
        )}
      </div>
    </section>
  );
});
