import { Image as ImageIcon, X } from 'lucide-react';
import { useEffect } from 'react';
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
}: AssistantComposerProps) {
  const plainInput = parts.length === 0;

  useEffect(() => {
    const input = inputRef.current;
    if (!input) {
      return;
    }
    input.style.height = '0px';
    input.style.height = `${input.scrollHeight}px`;
  }, [draftText, inputRef, parts.length]);

  return (
    <div
      className={`ai-assistant-composer-box ${plainInput ? 'is-plain-input' : ''} ${mentionPickerOpen ? 'is-mentioning' : ''} ${dragActive ? 'is-image-dragging' : ''}`.trim()}
      onClick={onFocusInput}
      onDragEnter={onDragEnterImages}
      onDragOver={onDragOverImages}
      onDragLeave={onDragLeaveImages}
      onDrop={onDropImages}
    >
      {parts.map((part) => {
        if (part.type === 'text') {
          return <span key={part.id} className="ai-assistant-composer-text">{part.text}</span>;
        }
        const attachment = attachments.find((item) => item.id === part.attachmentId);
        return (
          <span key={part.id} className="ai-assistant-mention-chip" title={`@${part.label}`}>
            {attachment ? <img src={attachment.dataUrl} alt={attachment.name} /> : <ImageIcon size={13} />}
            <span>@图</span>
            <button type="button" title="移除 @ 图片" onClick={() => onRemoveMention(part.mentionId)}>
              <X size={11} />
            </button>
          </span>
        );
      })}
      <textarea
        className="ai-assistant-composer-input"
        ref={inputRef}
        value={draftText}
        placeholder={parts.length ? '' : '输入任务，或输入 @ 选择已上传图片...'}
        onPointerDown={onPointerDownInput}
        onKeyDown={onDraftKeyDown}
        onPaste={onDraftPaste}
        onChange={(event) => onDraftChange(event.target.value)}
      />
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
