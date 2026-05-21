import { X } from 'lucide-react';
import type { DragEvent, ReactNode } from 'react';
import type { AssistantImageAttachment, AssistantImageDragPayload } from '../../assistant/assistantTypes';
import { AI_ASSISTANT_IMAGE_DRAG_TYPE } from '../../assistant/assistantComposerModel';

interface AssistantImagePoolProps {
  attachments: AssistantImageAttachment[];
  renderAttachment: (attachment: AssistantImageAttachment, compact?: boolean) => ReactNode;
  onRemoveAttachment: (id: string) => void;
}

export function dragAssistantAttachment(event: DragEvent<HTMLElement>, attachment: AssistantImageAttachment) {
  const payload: AssistantImageDragPayload = {
    id: attachment.id,
    name: attachment.name,
    mimeType: attachment.mimeType,
    dataUrl: attachment.dataUrl,
    assetId: attachment.assetId,
  };
  event.dataTransfer.effectAllowed = 'copy';
  event.dataTransfer.setData(AI_ASSISTANT_IMAGE_DRAG_TYPE, JSON.stringify(payload));
}

export function AssistantImagePool({
  attachments,
  renderAttachment,
  onRemoveAttachment,
}: AssistantImagePoolProps) {
  if (!attachments.length) {
    return null;
  }

  return (
    <div className="ai-assistant-attachment-strip">
      {attachments.map((attachment) => (
        <div key={attachment.id} className="ai-assistant-attachment-chip">
          {renderAttachment(attachment, true)}
          <button
            type="button"
            title="移除图片"
            onClick={(event) => {
              event.stopPropagation();
              onRemoveAttachment(attachment.id);
            }}
          >
            <X size={12} />
          </button>
        </div>
      ))}
    </div>
  );
}
