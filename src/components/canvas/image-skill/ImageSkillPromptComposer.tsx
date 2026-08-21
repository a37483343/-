import {
  Bot,
  Check,
  ChevronDown,
  Copy,
  Image as ImageIcon,
  Eraser,
  Maximize2,
  MessageCircle,
  Paperclip,
  RefreshCw,
  Ratio,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import type { ImageSkillDefinition } from '../../../canvas/imageSkills/imageSkillRegistry';
import { parseNaturalNeedsInputMetadata } from '../../../canvas/imageSkills/imageSkillPromptVariants';
import { isImageSkillPlanningStartRequest } from '../../../canvas/imageSkills/imageSkillConversationFlow';
import type {
  CanvasImageSkillConversationMessage,
} from '../../../types';
import {
  ImageSkillRecognitionCard,
} from './ImageSkillRecognitionCard';
import { ImageSkillQuickReplyOptions } from './ImageSkillQuickReplyOptions';

export type ImageSkillPlanMode = 'single' | 'batch';
export type FreeTaskSubmissionMode = 'replace' | 'append';

interface ImageSkillPromptComposerProps {
  skill: ImageSkillDefinition;
  freeGeneration?: boolean;
  briefMigrationNotice?: string;
  promptStatus: 'idle' | 'running' | 'success' | 'error';
  promptError?: string;
  promptProviderLabel: string;
  references: ReactNode;
  conversationMessages: CanvasImageSkillConversationMessage[];
  referenceCount: number;
  referenceLimit?: number;
  referenceUploadDisabled?: boolean;
  aspectRatio?: string;
  generationParameterSummary?: string;
  estimatedCredits: number;
  usageUnit?: string;
  insufficientCredits?: boolean;
  assistantBusy: boolean;
  assistantActivityLabel?: string;
  existingFreeTaskCount?: number;
  freeTaskConfirmation?: { taskCount: number; replaceExisting: boolean };
  onSendAssistantMessage: (content: string, options?: { replaceFreeTasks?: boolean }) => boolean | void;
  onConfirmFreeTasks?: () => void;
  onCancelFreeTasks?: () => void;
  onOpenReferenceUpload: () => void;
  onOpenGenerationSettings?: (trigger?: HTMLElement) => void;
  onClearConversation: () => void;
  canClearConversation?: boolean;
}

function assistantStatusLabel(message: CanvasImageSkillConversationMessage) {
  if (message.status === 'needs-input') {
    const quickReplies = [
      ...(message.quickReplies ?? []),
      ...(message.quickReplyGroups ?? []).flatMap((group) => (
        group.choices.map((choice) => choice.reply)
      )),
    ];
    return quickReplies.some(isImageSkillPlanningStartRequest)
      ? '\u53ef\u4ee5\u8fdb\u5165\u7b56\u5212'
      : '\u8fd8\u9700\u8981\u786e\u8ba4\u4fe1\u606f';
  }
  if (message.status === 'ready') return '\u65b9\u6848\u5df2\u51c6\u5907';
  if (message.status === 'error') return '\u672c\u8f6e\u672a\u5b8c\u6210';
  if (message.status === 'analyzing') return '\u6b63\u5728\u8bc6\u522b\u56fe\u7247';
  return undefined;
}

export function ImageSkillPromptComposer({
  skill,
  freeGeneration = false,
  briefMigrationNotice,
  promptStatus,
  promptError,
  promptProviderLabel,
  references,
  conversationMessages,
  referenceCount,
  referenceLimit = 6,
  referenceUploadDisabled = false,
  aspectRatio,
  generationParameterSummary,
  estimatedCredits,
  usageUnit = '积分',
  insufficientCredits = false,
  assistantBusy,
  assistantActivityLabel,
  existingFreeTaskCount = 0,
  freeTaskConfirmation,
  onSendAssistantMessage,
  onConfirmFreeTasks,
  onCancelFreeTasks,
  onOpenReferenceUpload,
  onOpenGenerationSettings,
  onClearConversation,
  canClearConversation,
}: ImageSkillPromptComposerProps) {
  const [assistantInput, setAssistantInput] = useState('');
  const [expandedEditorOpen, setExpandedEditorOpen] = useState(false);
  const [freeTaskSubmissionMode, setFreeTaskSubmissionMode] = useState<FreeTaskSubmissionMode>('replace');
  const [copiedMessageId, setCopiedMessageId] = useState<string>();
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const assistantInputRef = useRef<HTMLTextAreaElement | null>(null);
  const expandedEditorRef = useRef<HTMLElement | null>(null);
  const expandedTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const expandedEditorReturnFocusRef = useRef<HTMLButtonElement | null>(null);
  const copyFeedbackTimerRef = useRef<number | undefined>(undefined);
  const lastMessage = conversationMessages[conversationMessages.length - 1];
  const activeAssistantMessageId = lastMessage?.role === 'assistant' ? lastMessage.id : undefined;
  const activeAssistantHasAnswerForm = lastMessage?.role === 'assistant'
    && lastMessage.status === 'needs-input'
    && Boolean(lastMessage.quickReplyGroups?.length || lastMessage.quickReplies?.length);
  const displayedAspectRatio = aspectRatio ?? skill.defaultAspectRatio ?? '1:1';
  const displayedAspectRatioLabel = displayedAspectRatio === 'auto' ? '自动' : displayedAspectRatio;
  const displayedGenerationParameterSummary = generationParameterSummary ?? displayedAspectRatioLabel;

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ block: 'nearest' });
  }, [assistantBusy, conversationMessages.length]);

  useEffect(() => () => {
    if (copyFeedbackTimerRef.current) window.clearTimeout(copyFeedbackTimerRef.current);
  }, []);

  useEffect(() => {
    const textarea = assistantInputRef.current;
    if (!textarea) return;
    textarea.style.height = 'auto';
    const nextHeight = Math.min(160, Math.max(72, textarea.scrollHeight));
    textarea.style.height = `${nextHeight}px`;
    textarea.style.overflowY = textarea.scrollHeight > 160 ? 'auto' : 'hidden';
  }, [assistantInput]);

  useEffect(() => {
    if (!expandedEditorOpen) return;
    const previousBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const focusFrame = window.requestAnimationFrame(() => {
      const textarea = expandedTextareaRef.current;
      textarea?.focus();
      textarea?.setSelectionRange(textarea.value.length, textarea.value.length);
    });
    const handleDialogKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setExpandedEditorOpen(false);
        return;
      }
      if (event.key !== 'Tab') return;
      const dialog = expandedEditorRef.current;
      if (!dialog) return;
      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(
        'button:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
      ));
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', handleDialogKeyDown);
    return () => {
      window.cancelAnimationFrame(focusFrame);
      document.removeEventListener('keydown', handleDialogKeyDown);
      document.body.style.overflow = previousBodyOverflow;
      window.requestAnimationFrame(() => expandedEditorReturnFocusRef.current?.focus());
    };
  }, [expandedEditorOpen]);

  async function copyMessageContent(content: string, messageId: string) {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(content);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = content;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.left = '-9999px';
        document.body.appendChild(textarea);
        textarea.select();
        const copied = document.execCommand('copy');
        document.body.removeChild(textarea);
        if (!copied) throw new Error('Copy command was rejected.');
      }

      setCopiedMessageId(messageId);
      if (copyFeedbackTimerRef.current) window.clearTimeout(copyFeedbackTimerRef.current);
      copyFeedbackTimerRef.current = window.setTimeout(() => {
        setCopiedMessageId((current) => (current === messageId ? undefined : current));
      }, 1600);
    } catch {
      setCopiedMessageId(undefined);
    }
  }

  function submitAssistantMessage() {
    const value = assistantInput.trim();
    if (!value || assistantBusy || insufficientCredits || freeTaskConfirmation) return false;
    const accepted = onSendAssistantMessage(value, freeGeneration
      ? { replaceFreeTasks: freeTaskSubmissionMode === 'replace' }
      : undefined);
    if (accepted === false) return false;
    setAssistantInput('');
    return true;
  }

  function handleAssistantKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      submitAssistantMessage();
    }
  }

  function handleExpandedEditorKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      if (submitAssistantMessage()) setExpandedEditorOpen(false);
    }
  }

  function openExpandedEditor(button: HTMLButtonElement) {
    expandedEditorReturnFocusRef.current = button;
    setExpandedEditorOpen(true);
  }

  function startCurrentSkillExecution() {
    if (assistantBusy || insufficientCredits || freeTaskConfirmation) return;
    onSendAssistantMessage('完整执行当前 Skill，整理完整视觉方案并生图');
  }

  return (
    <>
    <aside className="image-skill-task-panel image-skill-prompt-flow image-skill-operations-task image-skill-conversation-panel" aria-label={'AI \u4efb\u52a1\u52a9\u624b'}>
      <header className="image-skill-conversation-panel__header">
        <div>
          <span><MessageCircle size={17} /></span>
          <div>
            <strong>{'AI \u4efb\u52a1\u52a9\u624b'}</strong>
            <small>{(freeGeneration ? '\u65e0 \u00b7 \u81ea\u7531\u751f\u56fe' : skill.title) + ' \u00b7 \u5bf9\u8bdd\u5df2\u81ea\u52a8\u4fdd\u5b58'}</small>
          </div>
        </div>
        <button
          type="button"
          className="image-skill-conversation-panel__clear"
          aria-label={'\u6e05\u9664\u5f53\u524d\u5bf9\u8bdd'}
          title={'\u6e05\u9664\u5f53\u524d\u5bf9\u8bdd'}
          disabled={!(canClearConversation ?? Boolean(conversationMessages.length)) || assistantBusy}
          onClick={onClearConversation}
        >
          <Eraser size={17} />
        </button>
        {freeGeneration ? (
          <span className="image-skill-conversation-panel__free-hint">{'\u53d1\u9001\u524d\u9009\u62e9\u65b9\u6848\u5904\u7406\u65b9\u5f0f'}</span>
        ) : (
          <button
            type="button"
            className="image-skill-conversation-panel__free-hint"
            disabled={assistantBusy || insufficientCredits || Boolean(freeTaskConfirmation)}
            onClick={startCurrentSkillExecution}
          >
            {'\u5b8c\u6574\u6267\u884c\u5f53\u524d Skill'}
          </button>
        )}
      </header>

      <div className="image-skill-conversation-panel__messages" aria-live="polite">
        {!conversationMessages.length ? (
          <article className="image-skill-conversation-message is-assistant">
            <span className="image-skill-conversation-message__avatar"><Bot size={18} /></span>
            <div>
              <small>{freeGeneration ? '\u81ea\u7531\u751f\u56fe\u52a9\u624b' : 'Skill \u52a9\u624b'}</small>
              <p>{freeGeneration
                ? '\u4e0a\u4f20\u53c2\u8003\u56fe\u540e\uff0c\u6bcf\u6b21\u53d1\u9001\u4e00\u7ec4\u63d0\u793a\u8bcd\u5373\u4f1a\u65b0\u589e\u4e00\u4e2a\u81ea\u7531\u4efb\u52a1\uff0c\u53ef\u4ee5\u540c\u65f6\u751f\u6210\u3002'
                : skill.referenceRecommended
                ? '\u4e0a\u4f20\u5546\u54c1\u56fe\u5e76\u544a\u8bc9\u6211\u7528\u9014\uff0c\u6211\u4f1a\u5148\u8bc6\u522b\u56fe\u7247\uff0c\u518d\u6309\u8fd9\u4e2a Skill \u8865\u5145\u8be2\u95ee\u3002'
                : '\u544a\u8bc9\u6211\u8fd9\u6b21\u8981\u5b8c\u6210\u7684\u4efb\u52a1\uff0c\u6211\u4f1a\u6309\u5f53\u524d Skill \u7406\u89e3\u9700\u6c42\u5e76\u6574\u7406\u65b9\u6848\u3002'}</p>
            </div>
          </article>
        ) : conversationMessages.map((message, messageIndex) => {
          const legacyNeedsInputMetadata = message.role === 'assistant' && message.status === 'needs-input'
            ? parseNaturalNeedsInputMetadata(message.content)
            : undefined;
          const contentHasLabeledQuickReplies = legacyNeedsInputMetadata?.quickReplies.some(
            (reply) => /^[A-Z]\s*·\s*/i.test(reply),
          );
          const displayMessage: CanvasImageSkillConversationMessage = legacyNeedsInputMetadata ? {
            ...message,
            findings: message.findings?.length
              ? message.findings
              : legacyNeedsInputMetadata.imageFindings,
            missingFields: message.missingFields?.length
              ? message.missingFields
              : legacyNeedsInputMetadata.missingFields,
            quickReplies: contentHasLabeledQuickReplies
              ? legacyNeedsInputMetadata.quickReplies
              : message.quickReplies?.length
                ? message.quickReplies
                : legacyNeedsInputMetadata.quickReplies,
            quickReplyGroups: message.quickReplyGroups?.length
              ? message.quickReplyGroups
              : legacyNeedsInputMetadata.quickReplyGroups,
            imageSummary: message.imageSummary ?? legacyNeedsInputMetadata.imageSummary,
          } : message;
          const statusLabel = assistantStatusLabel(displayMessage);
          const isActiveAssistantMessage = message.id === activeAssistantMessageId;
          const precedingAssetId = [...conversationMessages.slice(0, messageIndex)]
            .reverse()
            .find((item) => item.role === 'user' && item.assetIds?.length)
            ?.assetIds?.[0];
          const isRecognitionMessage = displayMessage.role === 'assistant' && Boolean(
            displayMessage.findings?.length || displayMessage.imageSummary,
          );
          const previewAssetId = isRecognitionMessage ? precedingAssetId : undefined;
          return (
            <article
              className={'image-skill-conversation-message is-' + message.role + (isRecognitionMessage ? ' has-recognition' : '')}
              key={message.id}
            >
              <span className="image-skill-conversation-message__avatar">
                {message.role === 'assistant' ? <Bot size={18} /> : '\u4f60'}
              </span>
              <div>
                <small>{message.role === 'assistant' ? (freeGeneration ? '\u81ea\u7531\u751f\u56fe\u52a9\u624b' : 'Skill \u52a9\u624b') : '\u4f60'}</small>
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
                    message={displayMessage}
                    skill={skill}
                    previewAssetId={previewAssetId}
                    active={isActiveAssistantMessage}
                    disabled={assistantBusy || insufficientCredits}
                    onQuickReply={onSendAssistantMessage}
                  />
                ) : (
                  <>
                    {message.role === 'user' ? (
                      <div className="image-skill-conversation-message__copyable">
                        <p>{message.content}</p>
                        <button
                          type="button"
                          className={'image-skill-conversation-message__copy' + (copiedMessageId === message.id ? ' is-copied' : '')}
                          title={copiedMessageId === message.id ? '\u5df2\u590d\u5236' : '\u590d\u5236\u8fd9\u6761\u6d88\u606f'}
                          aria-label={copiedMessageId === message.id ? '\u5df2\u590d\u5236' : '\u590d\u5236\u8fd9\u6761\u6d88\u606f'}
                          onClick={() => void copyMessageContent(message.content, message.id)}
                        >
                          {copiedMessageId === message.id ? <Check size={13} /> : <Copy size={13} />}
                          <span>{copiedMessageId === message.id ? '\u5df2\u590d\u5236' : '\u590d\u5236'}</span>
                        </button>
                      </div>
                    ) : <p>{message.content}</p>}
                    {isActiveAssistantMessage && (
                      <ImageSkillQuickReplyOptions
                        groups={displayMessage.quickReplyGroups}
                        replies={displayMessage.quickReplies}
                        disabled={assistantBusy || insufficientCredits}
                        onQuickReply={onSendAssistantMessage}
                        variant="inline"
                      />
                    )}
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
              <small>{freeGeneration ? '\u81ea\u7531\u751f\u56fe\u52a9\u624b' : 'Skill \u52a9\u624b'}</small>
              <p>{assistantActivityLabel
                ?? (referenceCount ? '\u6b63\u5728\u7ed3\u5408\u53c2\u8003\u7d20\u6750\u6267\u884c\u5f53\u524d Skill\u2026' : '\u6b63\u5728\u7406\u89e3\u9700\u6c42\u5e76\u6574\u7406\u65b9\u6848\u2026')}</p>
            </div>
          </article>
        ) : null}
        <div ref={messagesEndRef} />
      </div>

      <div className={'image-skill-conversation-panel__input-shell' + (freeGeneration ? ' has-free-task-mode' : '') + (freeTaskConfirmation ? ' has-free-task-confirmation' : '')}>
        <section className="image-skill-conversation-panel__references">
          <header>
            <div><strong>{'\u672c\u8f6e\u53c2\u8003\u7d20\u6750'}</strong><span>{referenceCount + '/' + referenceLimit}</span></div>
            <button
              type="button"
              disabled={referenceUploadDisabled}
              title={referenceUploadDisabled ? '\u5df2\u8fbe\u5230\u672c\u8f6e\u53c2\u8003\u56fe\u4e0a\u9650' : '\u4e00\u6b21\u9009\u62e9\u591a\u5f20\u56fe\u7247'}
              onClick={onOpenReferenceUpload}
            >
              <Paperclip size={14} /> {'\u6279\u91cf\u6dfb\u52a0'}
            </button>
          </header>
          {references}
        </section>

        <div className="image-skill-conversation-panel__composer">
          {briefMigrationNotice ? <p role="status">{briefMigrationNotice}</p> : null}
          {promptError ? <p className="image-skill-prompt-error" role="status">{promptError}</p> : null}
          {freeGeneration && freeTaskConfirmation ? (
            <section className="image-skill-conversation-panel__task-confirmation" aria-live="polite">
              <strong>{`AI 已整理 ${freeTaskConfirmation.taskCount} 组任务`}</strong>
              <p>{freeTaskConfirmation.replaceExisting
                ? `确认后将替换右侧当前 ${existingFreeTaskCount} 组方案，不会自动开始生图。`
                : `确认后会保留右侧当前 ${existingFreeTaskCount} 组方案，再加入本次 ${freeTaskConfirmation.taskCount} 组。`}</p>
              <div>
                <button type="button" onClick={onCancelFreeTasks}>{'返回修改'}</button>
                <button type="button" onClick={onConfirmFreeTasks}>{'确认写入右侧'}</button>
              </div>
            </section>
          ) : null}
          <div className={freeGeneration ? 'has-free-task-mode' : undefined}>
            <textarea
              ref={assistantInputRef}
              rows={3}
              value={assistantInput}
              placeholder={freeGeneration
                ? '\u8f93\u5165\u4e00\u7ec4\u63d0\u793a\u8bcd\uff0c\u7ee7\u7eed\u53d1\u9001\u53ef\u65b0\u589e\u4e0b\u4e00\u7ec4\u2026'
                : activeAssistantHasAnswerForm
                  ? '\u8865\u5145\u5176\u4ed6\u8981\u6c42\uff08\u53ef\u9009\uff09\uff0c\u4f8b\u5982\u98ce\u683c\u3001\u8bed\u6c14\u6216\u7981\u7528\u5143\u7d20\u2026'
                  : '\u7ee7\u7eed\u8865\u5145\u8981\u6c42\uff0c\u6216\u62d6\u5165\u66f4\u591a\u53c2\u8003\u56fe\u7247\u2026'}
              aria-label={freeGeneration ? '\u8f93\u5165\u81ea\u7531\u751f\u56fe\u63d0\u793a\u8bcd' : '\u7ee7\u7eed\u4e0e Skill AI \u52a9\u624b\u5bf9\u8bdd'}
              disabled={Boolean(freeTaskConfirmation)}
              onChange={(event) => setAssistantInput(event.target.value)}
              onKeyDown={handleAssistantKeyDown}
            />
            <button
              type="button"
              className="image-skill-conversation-panel__expand-editor"
              aria-label={'\u5c55\u5f00\u5927\u7f16\u8f91\u5668'}
              aria-haspopup="dialog"
              aria-expanded={expandedEditorOpen}
              title={'\u5c55\u5f00\u5927\u7f16\u8f91\u5668'}
              disabled={Boolean(freeTaskConfirmation)}
              onClick={(event) => openExpandedEditor(event.currentTarget)}
            >
              <Maximize2 size={15} />
            </button>
            {freeGeneration ? (
              <fieldset className="image-skill-conversation-panel__task-mode" disabled={assistantBusy || insufficientCredits}>
                <legend>{'\u672c\u6b21\u4efb\u52a1\u5904\u7406'}</legend>
                <div role="radiogroup" aria-label={'\u81ea\u7531\u4efb\u52a1\u5904\u7406\u65b9\u5f0f'}>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={freeTaskSubmissionMode === 'replace'}
                    aria-label={'\u6e05\u7a7a\u65e7\u4efb\u52a1\uff0c\u4ec5\u751f\u6210\u672c\u6b21\u8f93\u5165'}
                    className={freeTaskSubmissionMode === 'replace' ? 'is-active' : ''}
                    onClick={() => setFreeTaskSubmissionMode('replace')}
                  >
                    <span>{'\u6e05\u7a7a\u65e7\u4efb\u52a1'}</span>
                    <small>{'\u4ec5\u751f\u6210\u672c\u6b21'}</small>
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={freeTaskSubmissionMode === 'append'}
                    aria-label={'\u4fdd\u7559\u65e7\u4efb\u52a1\uff0c\u5728\u5176\u540e\u8ffd\u52a0\u672c\u6b21\u8f93\u5165'}
                    className={freeTaskSubmissionMode === 'append' ? 'is-active' : ''}
                    onClick={() => setFreeTaskSubmissionMode('append')}
                  >
                    <span>{'\u4fdd\u7559\u65e7\u4efb\u52a1'}</span>
                    <small>{'\u8ffd\u52a0\u672c\u6b21'}</small>
                  </button>
                </div>
                <p>
                  {freeTaskSubmissionMode === 'replace'
                    ? existingFreeTaskCount
                      ? `\u5c06\u6e05\u7a7a\u5f53\u524d ${existingFreeTaskCount} \u7ec4\u65b9\u6848\uff0c\u53ea\u4fdd\u7559\u672c\u6b21\u8f93\u5165\u3002`
                      : '\u5c06\u53ea\u6309\u672c\u6b21\u8f93\u5165\u521b\u5efa\u4efb\u52a1\u3002'
                    : existingFreeTaskCount
                      ? `\u5c06\u4fdd\u7559\u5f53\u524d ${existingFreeTaskCount} \u7ec4\u4efb\u52a1\uff0c\u518d\u6dfb\u52a0\u672c\u6b21\u8f93\u5165\u3002`
                      : '\u5f53\u524d\u6ca1\u6709\u65e7\u4efb\u52a1\uff0c\u5c06\u6309\u672c\u6b21\u8f93\u5165\u521b\u5efa\u4efb\u52a1\u3002'}
                </p>
              </fieldset>
            ) : null}
            <div className="image-skill-conversation-panel__composer-footer">
              <div className="image-skill-conversation-panel__composer-tools">
                <button
                  type="button"
                  className="image-skill-conversation-panel__ratio"
                  aria-label={`生成参数，当前 ${displayedGenerationParameterSummary}`}
                  onClick={(event) => onOpenGenerationSettings?.(event.currentTarget)}
                >
                  <Ratio size={15} /> <span>{displayedGenerationParameterSummary}</span> <ChevronDown size={13} />
                </button>
                <button
                  type="button"
                  className="image-skill-conversation-panel__attach"
                  aria-label={'\u4e0a\u4f20\u53c2\u8003\u56fe'}
                  disabled={referenceUploadDisabled}
                  onClick={onOpenReferenceUpload}
                >
                  <ImageIcon size={15} /> <span>{'\u53c2\u8003\u56fe'}</span>
                </button>
              </div>
              <span
                className={'image-skill-conversation-panel__cost' + (insufficientCredits ? ' is-insufficient' : '')}
                aria-live="polite"
              >
                {insufficientCredits ? `${usageUnit}\u4e0d\u8db3 \u00b7 \u672c\u6b21\u9700\u8981 ` : '\u9884\u8ba1\u6d88\u8017 '}
                <strong>{estimatedCredits}</strong>
                {` ${usageUnit}`}
              </span>
            </div>
            <button
              type="button"
              className="image-skill-conversation-panel__send"
              aria-label={insufficientCredits ? '\u7b97\u529b\u4e0d\u8db3，\u65e0\u6cd5\u53d1\u9001' : freeGeneration && freeTaskSubmissionMode === 'replace' ? '\u53d1\u9001\u5e76\u8986\u76d6\u5f53\u524d\u65b9\u6848' : '\u53d1\u9001\u6d88\u606f'}
              title={insufficientCredits ? '\u7b97\u529b\u4e0d\u8db3，\u672c\u6b21\u9700\u8981 ' + estimatedCredits + ' \u7b97\u529b' : undefined}
              disabled={!assistantInput.trim() || assistantBusy || insufficientCredits || Boolean(freeTaskConfirmation)}
              onClick={submitAssistantMessage}
            >
              {assistantBusy ? <RefreshCw className="is-spinning" size={17} /> : <><span>{freeGeneration && freeTaskSubmissionMode === 'replace' ? '\u8986\u76d6\u53d1\u9001' : '\u53d1\u9001'}</span><Send size={16} /></>}
            </button>
          </div>
          <small>{promptProviderLabel + ' \u00b7 Enter \u53d1\u9001\uff0cShift + Enter \u6362\u884c'}</small>
        </div>
      </div>
    </aside>
    {expandedEditorOpen && typeof document !== 'undefined' ? createPortal(
      <div
        className="image-skill-expanded-editor__backdrop"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) setExpandedEditorOpen(false);
        }}
      >
        <section
          ref={expandedEditorRef}
          className="image-skill-expanded-editor"
          role="dialog"
          aria-modal="true"
          aria-labelledby="image-skill-expanded-editor-title"
        >
          <header>
            <div>
              <strong id="image-skill-expanded-editor-title">{'\u7f16\u8f91\u6d88\u606f'}</strong>
              <small>{freeGeneration ? '\u81ea\u7531\u751f\u56fe\u63d0\u793a\u8bcd' : skill.title}</small>
            </div>
            <button type="button" aria-label={'\u5173\u95ed\u5927\u7f16\u8f91\u5668'} onClick={() => setExpandedEditorOpen(false)}>
              <X size={19} />
            </button>
          </header>
          <div className="image-skill-expanded-editor__body">
            <textarea
              ref={expandedTextareaRef}
              value={assistantInput}
              placeholder={freeGeneration
                ? '\u8f93\u5165\u5b8c\u6574\u63d0\u793a\u8bcd\u2026'
                : '\u8f93\u5165\u9700\u8981\u8865\u5145\u6216\u4fee\u6539\u7684\u4fe1\u606f\u2026'}
              aria-label={'\u5927\u7f16\u8f91\u5668\u6d88\u606f\u5185\u5bb9'}
              disabled={Boolean(freeTaskConfirmation)}
              onChange={(event) => setAssistantInput(event.target.value)}
              onKeyDown={handleExpandedEditorKeyDown}
            />
          </div>
          <footer>
            {freeGeneration ? (
              <fieldset className="image-skill-expanded-editor__task-mode" disabled={assistantBusy || insufficientCredits}>
                <legend>{'\u672c\u6b21\u4efb\u52a1\u5904\u7406'}</legend>
                <button
                  type="button"
                  className={freeTaskSubmissionMode === 'replace' ? 'is-active' : ''}
                  aria-pressed={freeTaskSubmissionMode === 'replace'}
                  onClick={() => setFreeTaskSubmissionMode('replace')}
                >
                  {'\u6e05\u7a7a\u65e7\u4efb\u52a1'}
                </button>
                <button
                  type="button"
                  className={freeTaskSubmissionMode === 'append' ? 'is-active' : ''}
                  aria-pressed={freeTaskSubmissionMode === 'append'}
                  onClick={() => setFreeTaskSubmissionMode('append')}
                >
                  {'\u4fdd\u7559\u65e7\u4efb\u52a1'}
                </button>
              </fieldset>
            ) : <span />}
            <div className="image-skill-expanded-editor__actions">
              <small>{'Enter \u6362\u884c \u00b7 Ctrl/\u2318 + Enter \u53d1\u9001 \u00b7 Esc \u5173\u95ed'}</small>
              <button type="button" onClick={() => setExpandedEditorOpen(false)}>{'\u6536\u8d77'}</button>
              <button
                type="button"
                className="is-primary"
                disabled={!assistantInput.trim() || assistantBusy || insufficientCredits || Boolean(freeTaskConfirmation)}
                onClick={() => {
                  if (submitAssistantMessage()) setExpandedEditorOpen(false);
                }}
              >
                {assistantBusy ? <RefreshCw className="is-spinning" size={16} /> : <Send size={16} />}
                {'\u53d1\u9001'}
              </button>
            </div>
          </footer>
        </section>
      </div>,
      document.body,
    ) : null}
    </>
  );
}
