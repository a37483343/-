import { Check, PanelRight, RotateCcw } from 'lucide-react';
import type { CanvasImageEditRevision } from '../../../types';

interface ImageEditRevisionManagerProps {
  revisions: CanvasImageEditRevision[];
  activeRevisionId?: string;
  formatEditMode: (editMode: CanvasImageEditRevision['editMode']) => string;
  formatDate: (value?: string) => string;
  onCompareRevision: (revisionId: string) => void;
  onRollbackRevision: (revisionId: string) => void;
  onUseRevisionResult: (revisionId: string) => void;
}

const TITLE = '\u5c40\u90e8\u4fee\u6539\u8bb0\u5f55';
const EMPTY_PROMPT = '\u672a\u8bb0\u5f55\u63d0\u793a\u8bcd';
const COMPARE_LABEL = '\u5bf9\u6bd4';
const ROLLBACK_LABEL = '\u56de\u6eda';
const USE_LABEL = '\u4f7f\u7528';
const EMPTY_NOTE = '\u751f\u6210\u540e\u4f1a\u8bb0\u5f55\u4fee\u6539\u524d\u540e\uff0c\u7528\u4e8e\u5bf9\u6bd4\u548c\u56de\u6eda\u3002';

export function ImageEditRevisionManager({
  revisions,
  activeRevisionId,
  formatEditMode,
  formatDate,
  onCompareRevision,
  onRollbackRevision,
  onUseRevisionResult,
}: ImageEditRevisionManagerProps) {
  return (
    <div className="image-edit-revision-manager" data-testid="image-edit-revision-manager">
      <dt>{TITLE}</dt>
      <dd>
        {revisions.length ? (
          <div className="image-edit-revision-list">
            {revisions.slice(-5).reverse().map((revision) => (
              <article
                className={`image-edit-revision-item ${revision.id === activeRevisionId ? 'is-active' : ''}`.trim()}
                key={revision.id}
              >
                <header>
                  <span>{formatEditMode(revision.editMode)}</span>
                  <small>{formatDate(revision.createdAt)}</small>
                </header>
                <p title={revision.prompt}>{revision.prompt || EMPTY_PROMPT}</p>
                <div className="image-edit-inline-actions">
                  <button type="button" onClick={() => onCompareRevision(revision.id)}>
                    <PanelRight size={13} />
                    <span>{COMPARE_LABEL}</span>
                  </button>
                  <button type="button" onClick={() => onRollbackRevision(revision.id)}>
                    <RotateCcw size={13} />
                    <span>{ROLLBACK_LABEL}</span>
                  </button>
                  <button type="button" onClick={() => onUseRevisionResult(revision.id)}>
                    <Check size={13} />
                    <span>{USE_LABEL}</span>
                  </button>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <small>{EMPTY_NOTE}</small>
        )}
      </dd>
    </div>
  );
}
