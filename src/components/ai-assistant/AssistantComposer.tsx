import {
  Image as ImageIcon,
  Maximize2,
  Minimize2,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ClipboardEvent, DragEvent, KeyboardEvent, PointerEvent, RefObject } from 'react';
import type { AssistantComposerPart, AssistantImageAttachment } from '../../assistant/assistantTypes';
import { attachmentLabel } from '../../assistant/assistantComposerModel';

interface AssistantComposerProps {
  parts: AssistantComposerPart[];
  draftText: string;
  attachments: AssistantImageAttachment[];
  dragActive?: boolean;
  mentionPickerOpen: boolean;
  mentionOptions: AssistantImageAttachment[];
  inputRef: RefObject<HTMLTextAreaElement | null>;
  onFocusInput: () => void;
  onDraftChange: (value: string) => void;
  onDraftKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
  onDraftPaste?: (event: ClipboardEvent<HTMLTextAreaElement>) => void;
  onDragEnterImages?: (event: DragEvent<HTMLElement>) => void;
  onDragOverImages?: (event: DragEvent<HTMLElement>) => void;
  onDragLeaveImages?: (event: DragEvent<HTMLElement>) => void;
  onDropImages?: (event: DragEvent<HTMLElement>) => void;
  onInsertMention: (attachment: AssistantImageAttachment) => void;
  onRemoveMention: (mentionId: string) => void;
  onPointerDownInput: (event: PointerEvent<HTMLElement>) => void;
  onClearDraft?: () => void;
}

export function AssistantComposer({
  parts,
  draftText,
  attachments,
  dragActive = false,
  mentionPickerOpen,
  mentionOptions,
  inputRef,
  onFocusInput,
  onDraftChange,
  onDraftKeyDown,
  onDraftPaste,
  onDragEnterImages,
  onDragOverImages,
  onDragLeaveImages,
  onDropImages,
  onInsertMention,
  onRemoveMention,
  onPointerDownInput,
  onClearDraft,
}: AssistantComposerProps) {
  const plainInput = parts.length === 0;
  const [isExpanded, setIsExpanded] = useState(false);
  const totalLength = draftText.length + parts.reduce((acc, p) => acc + (p.type === 'text' ? p.text.length : 0), 0);

  useEffect(() => {
    const input = inputRef.current;
    if (!input) {
      return;
    }
    if (isExpanded) {
      input.style.height = '100%';
    } else {
      input.style.height = '0px';
      const scrollH = input.scrollHeight;
      input.style.height = `${Math.min(Math.max(scrollH, 54), 260)}px`;
    }
  }, [draftText, inputRef, parts.length, isExpanded]);

  return (
    <div
      className={[
        'ai-assistant-composer-box',
        plainInput ? 'is-plain-input' : '',
        mentionPickerOpen ? 'is-mentioning' : '',
        dragActive ? 'is-image-dragging' : '',
        isExpanded ? 'is-expanded' : '',
      ].filter(Boolean).join(' ')}
      onClick={onFocusInput}
      onDragEnter={onDragEnterImages}
      onDragOver={onDragOverImages}
      onDragLeave={onDragLeaveImages}
      onDrop={onDropImages}
    >
      <div className="ai-assistant-composer-topbar">
        <div className="ai-assistant-composer-tags">
          {parts.map((part) => {
            if (part.type === 'text') {
              return <span key={part.id} className="ai-assistant-composer-text">{part.text}</span>;
            }
            const attachment = attachments.find((item) => item.id === part.attachmentId);
            return (
              <span key={part.id} className="ai-assistant-mention-chip" title={`@${part.label}`}>
                {attachment ? <img src={attachment.dataUrl} alt={attachment.name} /> : <ImageIcon size={13} />}
                <span>@{part.label || '图片'}</span>
                <button type="button" title="移除 @ 引用" onClick={() => onRemoveMention(part.mentionId)}>
                  <X size={11} />
                </button>
              </span>
            );
          })}
        </div>

        <div className="ai-assistant-composer-tools">
          {totalLength > 0 ? (
            <span className="ai-assistant-composer-count" title={`当前已输入 ${totalLength} 个字符`}>
              {totalLength} 字
            </span>
          ) : null}
          {totalLength > 0 && onClearDraft ? (
            <button
              type="button"
              className="ai-assistant-composer-tool-btn"
              title="清空当前输入文本"
              onClick={(e) => {
                e.stopPropagation();
                onClearDraft();
              }}
            >
              <Trash2 size={12} />
            </button>
          ) : null}
          <button
            type="button"
            className={`ai-assistant-composer-tool-btn ${isExpanded ? 'is-active' : ''}`}
            title={isExpanded ? '收起大编辑框' : '展开为多行大编辑框，便于编辑长文本与剧本'}
            onClick={(e) => {
              e.stopPropagation();
              setIsExpanded(!isExpanded);
            }}
          >
            {isExpanded ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
          </button>
        </div>
      </div>

      <div className="ai-assistant-composer-body">
        <textarea
          className="ai-assistant-composer-input"
          ref={inputRef}
          value={draftText}
          placeholder={parts.length ? '' : '输入创作需求、提示词或剧本脚本；支持多行长文本，可点击右上角放大编辑...'}
          onPointerDown={onPointerDownInput}
          onKeyDown={onDraftKeyDown}
          onPaste={onDraftPaste}
          onChange={(event) => onDraftChange(event.target.value)}
        />
      </div>

      {mentionPickerOpen ? (
        <div className="ai-assistant-mention-picker">
          {attachments.length ? (
            mentionOptions.length ? mentionOptions.map((attachment) => (
              <button
                key={attachment.id}
                type="button"
                title={`选择 ${attachmentLabel(attachment)}`}
                aria-label={`选择图片 ${attachmentLabel(attachment)}`}
                onClick={() => onInsertMention(attachment)}
              >
                <img src={attachment.dataUrl} alt={attachment.name} />
                <span>{attachmentLabel(attachment)}</span>
              </button>
            )) : <p>没有匹配的图片</p>
          ) : (
            <p>先上传图片，再用 @ 指定目标。</p>
          )}
        </div>
      ) : null}
    </div>
  );
}
