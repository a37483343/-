import { Eye, EyeOff, RotateCcw, Save, Trash2 } from 'lucide-react';
import type { CanvasImageEditMaskSnapshot } from '../../../types';

interface ImageEditMaskManagerProps {
  maskMode: boolean;
  maskVisible: boolean;
  maskHasPaint: boolean;
  hasDraftMask: boolean;
  snapshots: CanvasImageEditMaskSnapshot[];
  activeSnapshotId?: string;
  formatDate: (value?: string) => string;
  onToggleVisible: () => void;
  onSaveSnapshot: () => void;
  onInvertMask: () => void;
  onClearMask: () => void;
  onRestoreSnapshot: (snapshotId: string) => void;
  onDeleteSnapshot: (snapshotId: string) => void;
}

const TITLE = '\u8499\u7248\u7ba1\u7406';
const HIDE_MASK_TITLE = '\u9690\u85cf\u8499\u7248\u663e\u793a';
const SHOW_MASK_TITLE = '\u663e\u793a\u8499\u7248';
const VISIBLE_LABEL = '\u663e\u793a\u4e2d';
const HIDDEN_LABEL = '\u5df2\u9690\u85cf';
const SAVE_LABEL = '\u4fdd\u5b58';
const INVERT_LABEL = '\u53cd\u9009';
const CLEAR_LABEL = '\u6e05\u7a7a';
const DRAFT_NOTE = '\u5f53\u524d\u8499\u7248\u8349\u7a3f\u5df2\u81ea\u52a8\u4fdd\u5b58\uff0c\u5237\u65b0\u540e\u4f1a\u4f18\u5148\u6062\u590d\u3002';
const RESTORE_TITLE = '\u6062\u590d\u8be5\u8499\u7248';
const DELETE_TITLE = '\u5220\u9664\u8499\u7248';
const EMPTY_NOTE = '\u4fdd\u5b58\u540e\u53ef\u5728\u8fd9\u91cc\u5feb\u901f\u6062\u590d\u8499\u7248\u3002';

export function ImageEditMaskManager({
  maskMode,
  maskVisible,
  maskHasPaint,
  hasDraftMask,
  snapshots,
  activeSnapshotId,
  formatDate,
  onToggleVisible,
  onSaveSnapshot,
  onInvertMask,
  onClearMask,
  onRestoreSnapshot,
  onDeleteSnapshot,
}: ImageEditMaskManagerProps) {
  return (
    <div className="image-edit-mask-manager" data-testid="image-edit-mask-manager">
      <dt>{TITLE}</dt>
      <dd>
        <div className="image-edit-inline-actions">
          <button
            type="button"
            className={maskVisible ? 'is-active' : ''}
            data-testid="image-edit-mask-toggle"
            disabled={!maskMode}
            title={maskVisible ? HIDE_MASK_TITLE : SHOW_MASK_TITLE}
            onClick={onToggleVisible}
          >
            {maskVisible ? <Eye size={13} /> : <EyeOff size={13} />}
            <span>{maskVisible ? VISIBLE_LABEL : HIDDEN_LABEL}</span>
          </button>
          <button type="button" data-testid="image-edit-mask-save" disabled={!maskHasPaint} onClick={onSaveSnapshot}>
            <Save size={13} />
            <span>{SAVE_LABEL}</span>
          </button>
          <button type="button" data-testid="image-edit-mask-invert" disabled={!maskHasPaint} onClick={onInvertMask}>
            <RotateCcw size={13} />
            <span>{INVERT_LABEL}</span>
          </button>
          <button type="button" data-testid="image-edit-mask-clear" disabled={!maskHasPaint} onClick={onClearMask}>
            <Trash2 size={13} />
            <span>{CLEAR_LABEL}</span>
          </button>
        </div>
        {hasDraftMask ? <small>{DRAFT_NOTE}</small> : null}
        <div className="image-edit-mask-list">
          {snapshots.length ? (
            snapshots.slice(-5).reverse().map((snapshot) => (
              <div
                className={`image-edit-mask-item ${snapshot.id === activeSnapshotId ? 'is-active' : ''}`.trim()}
                key={snapshot.id}
              >
                <button type="button" title={RESTORE_TITLE} onClick={() => onRestoreSnapshot(snapshot.id)}>
                  <span>{snapshot.name}</span>
                  <small>{formatDate(snapshot.createdAt)}</small>
                </button>
                <button type="button" title={DELETE_TITLE} onClick={() => onDeleteSnapshot(snapshot.id)}>
                  <Trash2 size={12} />
                </button>
              </div>
            ))
          ) : (
            <small>{EMPTY_NOTE}</small>
          )}
        </div>
      </dd>
    </div>
  );
}
