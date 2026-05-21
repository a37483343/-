import { Loader2, Sparkles } from 'lucide-react';
import type { ReactNode, RefObject } from 'react';
import type { AssistantImageAttachment, AssistantMessage } from '../../assistant/assistantTypes';

interface AssistantMessageListProps {
  messages: AssistantMessage[];
  loading: boolean;
  messagesEndRef: RefObject<HTMLDivElement | null>;
  renderAttachment: (attachment: AssistantImageAttachment, compact?: boolean) => ReactNode;
}

export function AssistantMessageList({
  messages,
  loading,
  messagesEndRef,
  renderAttachment,
}: AssistantMessageListProps) {
  return (
    <section className="ai-assistant-messages" aria-live="polite">
      {messages.length ? messages.map((message) => (
        <article key={message.id} className={`ai-assistant-message ai-assistant-message--${message.role} ${message.tone ? `is-${message.tone}` : ''}`}>
          <div className="ai-assistant-message-meta">
            <span>{message.role === 'user' ? '你' : 'AI 助手'}</span>
            <time>{new Date(message.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>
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
        </article>
      )) : (
        <div className="ai-assistant-empty">
          <Sparkles size={24} />
          <strong>从一个创作任务开始</strong>
          <span>输入提示词、剧本需求，或上传图片后用 @ 指定目标图片。</span>
        </div>
      )}
      {loading ? (
        <div className="ai-assistant-loading">
          <Loader2 size={16} /> AI 正在处理...
        </div>
      ) : null}
      <div ref={messagesEndRef} />
    </section>
  );
}
