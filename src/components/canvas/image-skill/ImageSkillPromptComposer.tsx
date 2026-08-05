import {
  Bot,
  ChevronDown,
  Image as ImageIcon,
  Eraser,
  MessageCircle,
  Paperclip,
  RefreshCw,
  Ratio,
  Send,
  Sparkles,
} from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import type { ImageSkillDefinition } from '../../../canvas/imageSkills/imageSkillRegistry';
import type {
  CanvasImageSkillConversationMessage,
  CanvasImageSkillOutputSpec,
} from '../../../types';
import { ImageSkillRecognitionCard } from './ImageSkillRecognitionCard';

export type ImageSkillPlanMode = 'single' | 'batch';

interface ImageSkillPromptComposerProps {
  skill: ImageSkillDefinition;
  briefMigrationNotice?: string;
  promptStatus: 'idle' | 'running' | 'success' | 'error';
  promptError?: string;
  promptProviderLabel: string;
  references: ReactNode;
  conversationMessages: CanvasImageSkillConversationMessage[];
  desiredPromptCount: number;
  desiredPromptCountMode: 'auto' | 'manual';
  outputSpec: CanvasImageSkillOutputSpec;
  referenceCount: number;
  aspectRatio?: string;
  estimatedCredits: number;
  insufficientCredits?: boolean;
  assistantBusy: boolean;
  onSendAssistantMessage: (content: string) => void;
  onDesiredPromptCountChange: (value: 'auto' | number) => void;
  onOpenReferenceUpload: () => void;
  onOpenGenerationSettings?: () => void;
  onClearConversation: () => void;
}

function assistantStatusLabel(message: CanvasImageSkillConversationMessage) {
  if (message.status === 'needs-input') return '\u8fd8\u9700\u8981\u786e\u8ba4\u4fe1\u606f';
  if (message.status === 'ready') return '\u65b9\u6848\u5df2\u51c6\u5907';
  if (message.status === 'error') return '\u672c\u8f6e\u672a\u5b8c\u6210';
  if (message.status === 'analyzing') return '\u6b63\u5728\u8bc6\u522b\u56fe\u7247';
  return undefined;
}

export function ImageSkillPromptComposer({
  skill,
  briefMigrationNotice,
  promptStatus,
  promptError,
  promptProviderLabel,
  references,
  conversationMessages,
  desiredPromptCount,
  desiredPromptCountMode,
  outputSpec,
  referenceCount,
  aspectRatio,
  estimatedCredits,
  insufficientCredits = false,
  assistantBusy,
  onSendAssistantMessage,
  onDesiredPromptCountChange,
  onOpenReferenceUpload,
  onOpenGenerationSettings,
  onClearConversation,
}: ImageSkillPromptComposerProps) {
  const [assistantInput, setAssistantInput] = useState('');
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const lastMessage = conversationMessages[conversationMessages.length - 1];
  const activeAssistantMessageId = lastMessage?.role === 'assistant' ? lastMessage.id : undefined;
  const displayedAspectRatio = aspectRatio ?? skill.defaultAspectRatio ?? '1:1';

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ block: 'nearest' });
  }, [assistantBusy, conversationMessages.length]);

  function submitAssistantMessage() {
    const value = assistantInput.trim();
    if (!value || assistantBusy || insufficientCredits) return;
    onSendAssistantMessage(value);
    setAssistantInput('');
  }

  function handleAssistantKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      submitAssistantMessage();
    }
  }

  return (
    <aside className="image-skill-task-panel image-skill-prompt-flow image-skill-operations-task image-skill-conversation-panel" aria-label={'AI \u4efb\u52a1\u52a9\u624b'}>
      <header className="image-skill-conversation-panel__header">
        <div>
          <span><MessageCircle size={17} /></span>
          <div>
            <strong>{'AI \u4efb\u52a1\u52a9\u624b'}</strong>
            <small>{skill.title + ' \u00b7 \u5bf9\u8bdd\u5df2\u81ea\u52a8\u4fdd\u5b58'}</small>
          </div>
        </div>
        <button
          type="button"
          className="image-skill-conversation-panel__clear"
          aria-label={'\u6e05\u9664\u5f53\u524d\u5bf9\u8bdd'}
          title={'\u6e05\u9664\u5f53\u524d\u5bf9\u8bdd'}
          disabled={!conversationMessages.length || assistantBusy}
          onClick={onClearConversation}
        >
          <Eraser size={17} />
        </button>
        <label>
          <span>{outputSpec.mode === 'sequence' ? '\u9875\u9762\u6570' : '\u65b9\u6848\u6570'}</span>
          <select
            value={desiredPromptCountMode === 'auto' ? 'auto' : String(desiredPromptCount)}
            aria-label={outputSpec.mode === 'sequence' ? '\u9875\u9762\u65b9\u6848\u6570\u91cf' : '\u65b9\u6848\u6570\u91cf'}
            onChange={(event) => onDesiredPromptCountChange(
              event.target.value === 'auto' ? 'auto' : Number(event.target.value),
            )}
          >
            <option value="auto">{'\u81ea\u52a8 \u00b7 ' + outputSpec.count + outputSpec.unitLabel}</option>
            {Array.from(new Set([1, 3, 5, 10, 20, 30, desiredPromptCount]))
              .sort((a, b) => a - b)
              .map((count) => <option key={count} value={count}>{'\u624b\u52a8 ' + count}</option>)}
          </select>
        </label>
      </header>

      <div className="image-skill-conversation-panel__messages" aria-live="polite">
        {!conversationMessages.length ? (
          <article className="image-skill-conversation-message is-assistant">
            <span className="image-skill-conversation-message__avatar"><Bot size={18} /></span>
            <div>
              <small>{'Skill \u52a9\u624b'}</small>
              <p>{skill.referenceRecommended
                ? '\u4e0a\u4f20\u5546\u54c1\u56fe\u5e76\u544a\u8bc9\u6211\u7528\u9014\uff0c\u6211\u4f1a\u5148\u8bc6\u522b\u56fe\u7247\uff0c\u518d\u6309\u8fd9\u4e2a Skill \u8865\u5145\u8be2\u95ee\u3002'
                : '\u544a\u8bc9\u6211\u8fd9\u6b21\u8981\u5b8c\u6210\u7684\u4efb\u52a1\uff0c\u6211\u4f1a\u6309\u5f53\u524d Skill \u7406\u89e3\u9700\u6c42\u5e76\u6574\u7406\u65b9\u6848\u3002'}</p>
            </div>
          </article>
        ) : conversationMessages.map((message, messageIndex) => {
          const statusLabel = assistantStatusLabel(message);
          const isRecognitionMessage = message.role === 'assistant' && Boolean(message.findings?.length);
          const isActiveAssistantMessage = message.id === activeAssistantMessageId;
          const previewAssetId = isRecognitionMessage
            ? [...conversationMessages.slice(0, messageIndex)]
              .reverse()
              .find((item) => item.role === 'user' && item.assetIds?.length)
              ?.assetIds?.[0]
            : undefined;
          return (
            <article
              className={'image-skill-conversation-message is-' + message.role + (isRecognitionMessage ? ' has-recognition' : '')}
              key={message.id}
            >
              <span className="image-skill-conversation-message__avatar">
                {message.role === 'assistant' ? <Bot size={18} /> : '\u4f60'}
              </span>
              <div>
                <small>{message.role === 'assistant' ? 'Skill \u52a9\u624b' : '\u4f60'}</small>
                {message.assetIds?.length ? (
                  <div className="image-skill-conversation-message__assets">
                    <ImageIcon size={14} /> {message.assetIds.length + ' \u5f20\u53c2\u8003\u56fe'}
                  </div>
                ) : null}
                {statusLabel && !isRecognitionMessage ? (
                  <div className={'image-skill-conversation-message__status is-' + message.status}>
                    {message.status === 'analyzing' ? <RefreshCw className="is-spinning" size={13} /> : <Sparkles size={13} />}
                    {statusLabel}
                  </div>
                ) : null}
                {isRecognitionMessage ? (
                  <ImageSkillRecognitionCard
                    message={message}
                    previewAssetId={previewAssetId}
                    active={isActiveAssistantMessage}
                    disabled={assistantBusy || insufficientCredits}
                    onQuickReply={onSendAssistantMessage}
                  />
                ) : (
                  <>
                    <p>{message.content}</p>
                    {isActiveAssistantMessage && message.quickReplies?.length ? (
                      <div className="image-skill-conversation-message__inline-replies" role="group" aria-label={'\u5feb\u6377\u56de\u7b54'}>
                        {message.quickReplies.map((reply) => (
                          <button type="button" key={reply} disabled={assistantBusy || insufficientCredits} onClick={() => onSendAssistantMessage(reply)}>{reply}</button>
                        ))}
                      </div>
                    ) : null}
                  </>
                )}
              </div>
            </article>
          );
        })}

        {assistantBusy ? (
          <article className="image-skill-conversation-message is-assistant is-typing">
            <span className="image-skill-conversation-message__avatar">{assistantBusy ? <RefreshCw className="is-spinning" size={16} /> : <Bot size={18} />}</span>
            <div>
              <small>{'Skill \u52a9\u624b'}</small>
              <p>{referenceCount ? '\u6b63\u5728\u8bc6\u522b\u56fe\u7247\u5e76\u68c0\u67e5\u4efb\u52a1\u4fe1\u606f\u2026' : '\u6b63\u5728\u7406\u89e3\u9700\u6c42\u5e76\u6574\u7406\u65b9\u6848\u2026'}</p>
            </div>
          </article>
        ) : null}
        <div ref={messagesEndRef} />
      </div>

      <div className="image-skill-conversation-panel__input-shell">
        <section className="image-skill-conversation-panel__references">
          <header>
            <div><strong>{'\u672c\u8f6e\u53c2\u8003\u7d20\u6750'}</strong><span>{referenceCount + '/6'}</span></div>
            <button type="button" onClick={onOpenReferenceUpload}><Paperclip size={14} /> {'\u6dfb\u52a0\u56fe\u7247'}</button>
          </header>
          {references}
        </section>

        <div className="image-skill-conversation-panel__composer">
          {briefMigrationNotice ? <p role="status">{briefMigrationNotice}</p> : null}
          {promptError ? <p className="image-skill-prompt-error" role="status">{promptError}</p> : null}
          <div>
            <textarea
              value={assistantInput}
              placeholder={'\u7ee7\u7eed\u8865\u5145\u8981\u6c42\uff0c\u6216\u62d6\u5165\u66f4\u591a\u53c2\u8003\u56fe\u7247\u2026'}
              aria-label={'\u7ee7\u7eed\u4e0e Skill AI \u52a9\u624b\u5bf9\u8bdd'}
              onChange={(event) => setAssistantInput(event.target.value)}
              onKeyDown={handleAssistantKeyDown}
            />
            <div className="image-skill-conversation-panel__composer-tools">
              <button type="button" className="image-skill-conversation-panel__ratio" onClick={onOpenGenerationSettings}>
                <Ratio size={15} /> <span>{displayedAspectRatio}</span> <ChevronDown size={13} />
              </button>
              <button type="button" className="image-skill-conversation-panel__attach" aria-label={'\u4e0a\u4f20\u53c2\u8003\u56fe'} onClick={onOpenReferenceUpload}>
                <ImageIcon size={15} /> <span>{'\u53c2\u8003\u56fe'}</span>
              </button>
            </div>
            <span
              className={'image-skill-conversation-panel__cost' + (insufficientCredits ? ' is-insufficient' : '')}
              aria-live="polite"
            >
              {insufficientCredits ? '\u7b97\u529b\u4e0d\u8db3 \u00b7 \u672c\u6b21\u9700\u8981 ' : '\u672c\u6b21\u6d88\u8017 '}
              <strong>{estimatedCredits}</strong>
              {insufficientCredits ? null : ' \u7b97\u529b'}
            </span>
            <button
              type="button"
              className="image-skill-conversation-panel__send"
              aria-label={insufficientCredits ? '\u7b97\u529b\u4e0d\u8db3，\u65e0\u6cd5\u53d1\u9001' : '\u53d1\u9001\u6d88\u606f'}
              title={insufficientCredits ? '\u7b97\u529b\u4e0d\u8db3，\u672c\u6b21\u9700\u8981 ' + estimatedCredits + ' \u7b97\u529b' : undefined}
              disabled={!assistantInput.trim() || assistantBusy || insufficientCredits}
              onClick={submitAssistantMessage}
            >
              {assistantBusy ? <RefreshCw className="is-spinning" size={17} /> : <><span>{'\u53d1\u9001'}</span><Send size={16} /></>}
            </button>
          </div>
          <small>{promptProviderLabel + ' \u00b7 Enter \u53d1\u9001\uff0cShift + Enter \u6362\u884c'}</small>
        </div>
      </div>
    </aside>
  );
}
