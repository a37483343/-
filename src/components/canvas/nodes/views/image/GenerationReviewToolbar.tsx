import {
  Check,
  ChevronLeft,
  ChevronRight,
  GitBranch,
  ImagePlus,
  X,
} from 'lucide-react';
import type { PointerEvent } from 'react';
import type { CanvasGenerationHistoryItem, CanvasNodeData } from '../../../../../types';
import { CanvasToolbar } from '../../../ui';

type HistoryAction = (node: CanvasNodeData, item: CanvasGenerationHistoryItem) => void | Promise<void>;

interface GenerationReviewToolbarProps {
  node: CanvasNodeData;
  itemCount: number;
  selectedIndex: number;
  selectedItem: CanvasGenerationHistoryItem;
  isCurrentOutput: boolean;
  onSelectRelativeItem: (direction: -1 | 1) => void;
  onClose: () => void;
  onUseAsReference: HistoryAction;
  onCreateBranch: HistoryAction;
  onSetOutput: HistoryAction;
}

function stopToolbarPointer(event: PointerEvent<HTMLElement>) {
  event.stopPropagation();
}

export function GenerationReviewToolbar({
  node,
  itemCount,
  selectedIndex,
  selectedItem,
  isCurrentOutput,
  onSelectRelativeItem,
  onClose,
  onUseAsReference,
  onCreateBranch,
  onSetOutput,
}: GenerationReviewToolbarProps) {
  return (
    <CanvasToolbar
      className="image-preview-future-toolbar generation-review-toolbar"
      data-testid="generation-review-toolbar"
      data-canvas-surface="generation-review-toolbar"
      aria-label="生成结果对比操作"
      onPointerDown={stopToolbarPointer}
      onClick={(event) => event.stopPropagation()}
    >
      <button
        className="image-preview-future-button generation-review-toolbar__close"
        data-review-action="close"
        type="button"
        title="退出结果对比"
        aria-label="退出结果对比"
        onClick={onClose}
      >
        <X size={14} />
        <span className="image-preview-future-label">退出对比</span>
      </button>

      <span className="generation-review-toolbar__separator" aria-hidden="true" />

      <div className="generation-review-toolbar__pager" aria-label="切换生成历史结果">
        <button
          className="image-preview-future-button image-preview-future-button--icon"
          type="button"
          title="上一个结果"
          aria-label="上一个结果"
          disabled={itemCount < 2}
          onClick={() => onSelectRelativeItem(-1)}
        >
          <ChevronLeft size={14} />
        </button>
        <span aria-live="polite">{selectedIndex + 1} / {itemCount}</span>
        <button
          className="image-preview-future-button image-preview-future-button--icon"
          type="button"
          title="下一个结果"
          aria-label="下一个结果"
          disabled={itemCount < 2}
          onClick={() => onSelectRelativeItem(1)}
        >
          <ChevronRight size={14} />
        </button>
      </div>

      <span className="generation-review-toolbar__separator" aria-hidden="true" />

      <button
        className="image-preview-future-button"
        data-review-action="reference"
        type="button"
        title="将所选结果创建为参考图片节点"
        aria-label="将所选结果作为参考"
        onClick={() => void onUseAsReference(node, selectedItem)}
      >
        <ImagePlus size={14} />
        <span className="image-preview-future-label">作为参考</span>
      </button>
      <button
        className="image-preview-future-button"
        data-review-action="branch"
        type="button"
        title="基于所选结果创建生成分支"
        aria-label="基于所选结果创建分支"
        onClick={() => void onCreateBranch(node, selectedItem)}
      >
        <GitBranch size={14} />
        <span className="image-preview-future-label">创建分支</span>
      </button>
      <button
        className="image-preview-future-button generation-review-toolbar__primary"
        data-review-action="output"
        type="button"
        disabled={isCurrentOutput}
        title={isCurrentOutput ? '所选结果已经是当前输出' : '将所选结果设为当前输出'}
        aria-label={isCurrentOutput ? '当前输出' : '将所选结果设为输出'}
        onClick={() => void onSetOutput(node, selectedItem)}
      >
        <Check size={14} />
        <span className="image-preview-future-label">{isCurrentOutput ? '当前输出' : '设为输出'}</span>
      </button>
    </CanvasToolbar>
  );
}
