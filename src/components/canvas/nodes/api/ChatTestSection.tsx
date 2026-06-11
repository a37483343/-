import { MessageSquare, Send } from 'lucide-react';
import type { PointerEvent } from 'react';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  tone?: 'normal' | 'error';
}

interface ChatTestSectionProps {
  messages: ChatMessage[];
  input: string;
  loading: boolean;
  canSend: boolean;
  placeholder: string;
  onInputChange: (value: string) => void;
  onSend: () => void;
  onClear: () => void;
  onStopPointerDown: (event: PointerEvent<HTMLElement>) => void;
}

export function ChatTestSection({
  messages,
  input,
  loading,
  canSend,
  placeholder,
  onInputChange,
  onSend,
  onClear,
  onStopPointerDown,
}: ChatTestSectionProps) {
  return (
    <div className="api-node-section">
      <div className="api-node-title">
        <MessageSquare size={15} />
        <span>临时对话测试</span>
      </div>
      <div className="node-chat-list">
        {messages.length === 0 ? <p>发送一句话，验证当前文本模型能否真实回复。</p> : null}
        {messages.map((message) => (
          <article className={`node-chat-message node-chat-message--${message.role} ${message.tone === 'error' ? 'is-error' : ''}`} key={message.id}>
            <strong>{message.role === 'user' ? '你' : '模型'}</strong>
            <span>{message.content}</span>
          </article>
        ))}
        {loading ? (
          <article className="node-chat-message node-chat-message--assistant">
            <strong>模型</strong>
            <span>正在请求...</span>
          </article>
        ) : null}
      </div>
      <textarea
        className="node-chat-input"
        value={input}
        placeholder={placeholder}
        onPointerDown={onStopPointerDown}
        onChange={(event) => onInputChange(event.target.value)}
      />
      <div className="api-mini-actions">
        <button
          className="primary-button compact-button"
          type="button"
          disabled={!canSend}
          onPointerDown={onStopPointerDown}
          onClick={onSend}
        >
          <Send size={15} /> 发送
        </button>
        <button
          className="ghost-button compact-button"
          type="button"
          disabled={loading}
          onPointerDown={onStopPointerDown}
          onClick={onClear}
        >
          清空
        </button>
      </div>
    </div>
  );
}
