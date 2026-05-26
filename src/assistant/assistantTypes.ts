export type AssistantAction =
  | 'chat'
  | 'co-create-brief'
  | 'finalize-requirement'
  | 'optimize-prompt'
  | 'write-script'
  | 'unify-lighting'
  | 'write-meta-instruction'
  | 'write-run-meta-instruction';

export interface AssistantImageAttachment {
  id: string;
  name: string;
  mimeType: string;
  dataUrl: string;
  assetId?: string;
  previewDataUrl?: string;
  previewMimeType?: string;
}

export interface AssistantImageMention {
  mentionId: string;
  attachmentId: string;
  label: string;
  name: string;
  mimeType: string;
  dataUrl: string;
  createdAt: string;
  previewDataUrl?: string;
  previewMimeType?: string;
}

export interface AssistantMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  attachments?: AssistantImageAttachment[];
  imageMentions?: AssistantImageMention[];
  tone?: 'default' | 'error' | 'success';
  createdAt: string;
}

export interface AssistantImageDragPayload {
  id: string;
  name: string;
  mimeType: string;
  dataUrl: string;
  assetId?: string;
}

export type AssistantComposerPart =
  | { id: string; type: 'text'; text: string }
  | { id: string; type: 'mention'; mentionId: string; attachmentId: string; label: string; createdAt: string };
