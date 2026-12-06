import { Check, Clipboard, Loader2, Send, Sparkles } from 'lucide-react';
import type { ReactNode, RefObject } from 'react';
import { useState } from 'react';
import { extractMetaInstructionInput } from '../../assistant/assistantComposerModel';
import type { AssistantAction, AssistantImageAttachment, AssistantMessage } from '../../assistant/assistantTypes';
import { AssistantMascot } from './AssistantMascot';

interface AssistantMessageListProps {
  messages: AssistantMessage[];
  loading: boolean;
  messagesEndRef: RefObject<HTMLDivElement | null>;
  renderAttachment: (attachment: AssistantImageAttachment, compact?: boolean) => ReactNode;
  selectedMetaInstructionCount: number;
  writingAction: AssistantAction | null;
  loadingStatus?: {
    elapsed: number;
    timeout: number;
    detail: string;
  };
  onWriteMetaInstructionDraft: (content: string, options?: { run?: boolean }) => void;
}

export function AssistantMessageList({
  messages,
  loading,
  messagesEndRef,
  renderAttachment,
  selectedMetaInstructionCount,
  writingAction,
  loadingStatus,
  onWriteMetaInstructionDraft,
}: AssistantMessageListProps) {
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);

  async function copyTextToClipboard(content: string) {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(content);
      return;
    }

    const textarea = document.createElement('textarea');
    textarea.value = content;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand('copy');
    document.body.removeChild(textarea);
  }

  async function copyMessage(content: string, messageId: string) {
    try {
      await copyTextToClipboard(content);
      setCopiedMessageId(messageId);
      window.setTimeout(() => {
        setCopiedMessageId((current) => (current === messageId ? null : current));
      }, 1400);
    } catch {
      setCopiedMessageId(null);
    }
  }

  return (
    <section className="ai-assistant-messages" aria-live="polite">
      {messages.length ? messages.map((message) => {
        const metaInstructionDraft = message.role === 'assistant' ? extractMetaInstructionInput(message.content) : undefined;
        const draftActionDisabled = !selectedMetaInstructionCount || Boolean(writingAction);
        const isWriteLoading = writingAction === 'write-ecommerce-poster';
        const isRunLoading = writingAction === 'write-run-ecommerce-poster';
        const draftActionTitle = selectedMetaInstructionCount
          ? '把这条 AI 回复里的最终需求草稿写入选中的电商海报通用节点'
          : '先在画布中选择电商海报通用节点';
        const isCopied = copiedMessageId === message.id;

        return (
          <article key={message.id} className={`ai-assistant-message ai-assistant-message--${message.role} ${message.tone ? `is-${message.tone}` : ''}`}>
            <div className="ai-assistant-message-meta">
              <span>{message.role === 'user' ? '你' : 'AI 助手'}</span>
              <div className="ai-assistant-message-tools">
                <time>{new Date(message.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>
                <button
                  type="button"
                  className={`ai-assistant-message-copy-btn ${isCopied ? 'is-copied' : ''}`}
                  title={isCopied ? '已复制' : '复制这条消息'}
                  aria-label={isCopied ? '已复制' : '复制这条消息'}
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={() => void copyMessage(message.content, message.id)}
                >
                  {isCopied ? <Check size={12} /> : <Clipboard size={12} />}
                </button>
              </div>
            </div>
            <p>{message.content}</p>
            {message.imageMentions?.length ? (
              <div className="ai-assistant-mention-targets">
                {message.imageMentions.map((mention, index) => (
                  <span key={mention.mentionId} className="ai-assistant-mention-target">
                    <img src={mention.dataUrl} alt={mention.name} />
                    @{mention.label} #{index + 1}
                  </span>
                ))}
              </div>
            ) : null}
            {message.attachments?.length ? (
              <div className="ai-assistant-image-grid">
                {message.attachments.map((attachment) => renderAttachment(attachment))}
              </div>
            ) : null}
            {metaInstructionDraft ? (
              <div className="ai-assistant-draft-card">
                <div className="ai-assistant-draft-card__header">
                  <Sparkles size={14} />
                  <strong>最终需求草稿</strong>
                  <span>{selectedMetaInstructionCount ? `${selectedMetaInstructionCount} 个目标节点` : '先选择电商海报通用节点'}</span>
                </div>
                <pre className="ai-assistant-draft-card__preview">{metaInstructionDraft}</pre>
                <div className="ai-assistant-draft-card__actions">
                  <button
                    type="button"
                    title={draftActionTitle}
                    disabled={draftActionDisabled}
                    onClick={() => onWriteMetaInstructionDraft(metaInstructionDraft)}
                  >
                    {isWriteLoading ? <Loader2 className="is-spinning ai-assistant-action-spinner" size={14} /> : <Sparkles size={14} />}
                    写入节点
                  </button>
                  <button
                    type="button"
                    className="is-primary"
                    title={selectedMetaInstructionCount ? `${draftActionTitle}，并立即开始生成` : draftActionTitle}
                    disabled={draftActionDisabled}
                    onClick={() => onWriteMetaInstructionDraft(metaInstructionDraft, { run: true })}
                  >
                    {isRunLoading ? <Loader2 className="is-spinning ai-assistant-action-spinner" size={14} /> : <Send size={14} />}
                    写入并生成
                  </button>
                </div>
              </div>
            ) : null}
          </article>
        );
      }) : (
        <div className="ai-assistant-empty">
          <AssistantMascot className="ai-assistant-empty__mascot" expression="idle" size={52} />
          <strong>从一个创作任务开始</strong>
          <span>输入提示词、剧本需求，或上传图片后用 @ 指定目标图片。</span>
        </div>
      )}
      {loading ? (
        <div className="ai-assistant-loading">
          <AssistantMascot className="ai-assistant-loading__mascot" active expression="thinking" size={34} />
          <span>AI 正在处理...</span>
          {loadingStatus ? <small>{loadingStatus.detail}</small> : null}
        </div>
      ) : null}
      <div ref={messagesEndRef} />
    </section>
  );
}
