import {
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  Image as ImageIcon,
  Loader2,
  Paperclip,
  Send,
  Sparkles,
  SunMedium,
  Trash2,
  Wand2,
} from 'lucide-react';
import type { ChangeEvent, DragEvent, KeyboardEvent, PointerEvent } from 'react';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  assistantChatHistory,
  assistantSystemPrompt,
  buildAssistantUserContent,
  coCreateMetaInstructionSystemPrompt,
  finalizeMetaInstructionSystemPrompt,
  optimizePromptSystemPrompt,
  writeScriptSystemPrompt,
} from '../assistant/assistantContext';
import {
  AI_ASSISTANT_COLLAPSED_KEY,
  AI_ASSISTANT_IMAGE_DRAG_TYPE,
  assistantChatStorageKey,
  attachmentLabel,
  attachmentSummary,
  composerText,
  createAssistantId,
  extractMetaInstructionInput,
  instructionForLighting,
  mentionMarkerIndex,
  mentionSnapshots,
  nodeSummary,
  providerWarning,
  serializeMessages,
} from '../assistant/assistantComposerModel';
import type {
  AssistantAction,
  AssistantComposerPart,
  AssistantImageAttachment,
  AssistantImageDragPayload,
  AssistantMessage,
} from '../assistant/assistantTypes';
import { callLLM } from '../services/llm';
import type { ProviderConfig } from '../services/llm';
import type { CanvasNodeData } from '../types';
import { createAssetId, fileToDataUrl, type ImageAssetRecord } from '../utils/assetRepository';
import { readStorage, removeStorage, writeStorage } from '../utils/storage';
import { AssistantComposer } from './ai-assistant/AssistantComposer';
import { AssistantImagePool, dragAssistantAttachment } from './ai-assistant/AssistantImagePool';
import { AssistantMessageList } from './ai-assistant/AssistantMessageList';
import { GlassButton } from './ui/GlassButton';
import { GlassPanel } from './ui/GlassPanel';

export { AI_ASSISTANT_COLLAPSED_KEY, AI_ASSISTANT_IMAGE_DRAG_TYPE };
export type { AssistantImageDragPayload };

interface AIAssistantSidebarProps {
  projectId: string;
  selectedNodes: CanvasNodeData[];
  selectedCount?: number;
  activeTextProvider?: ProviderConfig;
  onCreateImageNodeFromAsset: (asset: ImageAssetRecord, screenPoint?: { x: number; y: number }) => void | Promise<void>;
  onAppendPromptToSelectedNodes: (instruction: string) => void;
  onWriteMetaInstructionNode: (instruction: string, options?: { run?: boolean }) => { ok: boolean; message: string } | Promise<{ ok: boolean; message: string }>;
  onCollapsedChange?: (collapsed: boolean) => void;
}

function stopCanvasEvent(event: PointerEvent<HTMLElement>) {
  event.stopPropagation();
}

export const AIAssistantSidebar = memo(function AIAssistantSidebar({
  selectedNodes,
  selectedCount: selectedCountProp,
  onCollapsedChange,
  ...expandedProps
}: AIAssistantSidebarProps) {
  const [collapsed, setCollapsedState] = useState(() => readStorage(AI_ASSISTANT_COLLAPSED_KEY, false));
  const selectedCount = selectedCountProp ?? selectedNodes.length;

  useEffect(() => {
    onCollapsedChange?.(collapsed);
  }, [collapsed, onCollapsedChange]);

  function setCollapsed(next: boolean) {
    setCollapsedState(next);
    writeStorage(AI_ASSISTANT_COLLAPSED_KEY, next);
    onCollapsedChange?.(next);
  }

  return (
    <GlassPanel
      className={`canvas-float ai-assistant-sidebar ${collapsed ? 'is-collapsed' : ''}`}
      onPointerDown={stopCanvasEvent}
    >
      <header className="ai-assistant-header">
        <div>
          <p className="eyebrow">AI COPILOT</p>
          <strong>AI 助手</strong>
          {!collapsed ? <span>{selectedCount ? `${selectedCount} 个选中节点` : '未选中节点'}</span> : null}
        </div>
        <GlassButton
          className="icon-button"
          title={collapsed ? '展开 AI 助手' : '折叠 AI 助手'}
          onClick={() => setCollapsed(!collapsed)}
        >
          {collapsed ? <ChevronLeft size={17} /> : <ChevronRight size={17} />}
        </GlassButton>
      </header>

      {!collapsed ? (
        <AIAssistantExpandedPanel
          {...expandedProps}
          selectedNodes={selectedNodes}
        />
      ) : null}
    </GlassPanel>
  );
});

const AIAssistantExpandedPanel = memo(function AIAssistantExpandedPanel({
  projectId,
  selectedNodes,
  activeTextProvider,
  onCreateImageNodeFromAsset,
  onAppendPromptToSelectedNodes,
  onWriteMetaInstructionNode,
}: Omit<AIAssistantSidebarProps, 'onCollapsedChange' | 'selectedCount'>) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const draftInputRef = useRef<HTMLInputElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const [composerParts, setComposerParts] = useState<AssistantComposerPart[]>([]);
  const [draftText, setDraftText] = useState('');
  const [mentionPickerOpen, setMentionPickerOpen] = useState(false);
  const [attachments, setAttachments] = useState<AssistantImageAttachment[]>([]);
  const [messages, setMessages] = useState<AssistantMessage[]>(() => readStorage<AssistantMessage[]>(assistantChatStorageKey(projectId), []));
  const [loadingAction, setLoadingAction] = useState<AssistantAction | null>(null);
  const [hoverPreview, setHoverPreview] = useState<{
    attachment: AssistantImageAttachment;
    x: number;
    y: number;
  } | null>(null);

  const warning = providerWarning(activeTextProvider);
  const currentComposerText = useMemo(() => composerText(composerParts, draftText), [composerParts, draftText]);
  const currentMentions = useMemo(() => mentionSnapshots(composerParts, attachments), [attachments, composerParts]);
  const canSend = Boolean((currentComposerText.trim() || attachments.length) && !loadingAction);
  const canRunTextAction = Boolean(currentComposerText.trim() && !loadingAction);
  const canCoCreateBrief = Boolean(selectedNodes.length && !loadingAction);
  const canFinalizeRequirement = Boolean((messages.length || currentComposerText.trim() || attachments.length || selectedNodes.length) && !loadingAction);
  const selectedMetaInstructionCount = selectedNodes.filter((node) => node.type === 'meta-instruction').length;
  const mentionQuery = useMemo(() => {
    const atIndex = mentionMarkerIndex(draftText);
    return atIndex >= 0 ? draftText.slice(atIndex + 1).trim().toLowerCase() : '';
  }, [draftText]);
  const mentionOptions = useMemo(() => (
    mentionQuery
      ? attachments.filter((item) => item.name.toLowerCase().includes(mentionQuery) || attachmentLabel(item).toLowerCase().includes(mentionQuery))
      : attachments
  ), [attachments, mentionQuery]);
  const chatHistory = useMemo(() => assistantChatHistory(messages), [messages]);

  useEffect(() => {
    setMessages(readStorage<AssistantMessage[]>(assistantChatStorageKey(projectId), []));
  }, [projectId]);

  useEffect(() => {
    writeStorage(assistantChatStorageKey(projectId), serializeMessages(messages));
  }, [messages, projectId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ block: 'end' });
  }, [messages]);

  useEffect(() => {
    if (!hoverPreview) {
      return;
    }
    if (!attachments.some((item) => item.id === hoverPreview.attachment.id)) {
      setHoverPreview(null);
    }
  }, [attachments, hoverPreview]);

  function focusDraftInput() {
    window.setTimeout(() => draftInputRef.current?.focus(), 0);
  }

  function appendMessage(message: Omit<AssistantMessage, 'id' | 'createdAt'>) {
    setMessages((items) => [
      ...items,
      {
        id: createAssistantId('assistant-message'),
        createdAt: new Date().toISOString(),
        ...message,
      },
    ].slice(-40));
  }

  function clearChatHistory() {
    if (loadingAction) {
      return;
    }
    setMessages([]);
    removeStorage(assistantChatStorageKey(projectId));
  }

  async function addFiles(files: FileList | File[]) {
    const imageFiles = Array.from(files).filter((file) => file.type.startsWith('image/'));
    const next = await Promise.all(imageFiles.map(async (file) => ({
      id: createAssetId('assistant-image'),
      name: file.name || 'assistant-image.png',
      mimeType: file.type || 'image/png',
      dataUrl: await fileToDataUrl(file),
    })));
    setAttachments((items) => [...items, ...next].slice(-16));
  }

  function removeAttachment(id: string) {
    setAttachments((items) => items.filter((item) => item.id !== id));
    setComposerParts((items) => items.filter((item) => item.type !== 'mention' || item.attachmentId !== id));
  }

  function setComposerFromText(text: string) {
    setComposerParts([]);
    setDraftText(text);
    setMentionPickerOpen(false);
    focusDraftInput();
  }

  function insertMention(attachment: AssistantImageAttachment) {
    const markerIndex = mentionMarkerIndex(draftText);
    const before = markerIndex >= 0 ? draftText.slice(0, markerIndex) : draftText;
    setComposerParts((items) => [
      ...items,
      ...(before ? [{ id: createAssistantId('composer-text'), type: 'text' as const, text: before }] : []),
      {
        id: createAssistantId('composer-mention'),
        type: 'mention',
        mentionId: createAssistantId('mention'),
        attachmentId: attachment.id,
        label: attachmentLabel(attachment),
        createdAt: new Date().toISOString(),
      },
    ]);
    setDraftText('');
    setMentionPickerOpen(false);
    focusDraftInput();
  }

  function removeComposerMention(mentionId: string) {
    setComposerParts((items) => items.filter((item) => item.type !== 'mention' || item.mentionId !== mentionId));
    focusDraftInput();
  }

  function handleDraftChange(value: string) {
    setDraftText(value);
    setMentionPickerOpen(mentionMarkerIndex(value) >= 0);
  }

  function handleDraftKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault();
      void sendChat();
      return;
    }
    if (event.key === 'Escape') {
      setMentionPickerOpen(false);
      return;
    }
    if (event.key === 'Backspace' && !draftText && composerParts.length) {
      event.preventDefault();
      const lastPart = composerParts[composerParts.length - 1];
      setComposerParts((items) => items.slice(0, -1));
      if (lastPart.type === 'text') {
        setDraftText(lastPart.text);
      }
    }
  }

  async function callAssistant(action: AssistantAction, system: string, userContent: string, options?: { updateInput?: boolean }) {
    if (loadingAction) {
      return undefined;
    }

    const missing = providerWarning(activeTextProvider);
    if (missing) {
      appendMessage({ role: 'assistant', content: missing, tone: 'error' });
      return undefined;
    }

    setLoadingAction(action);
    const result = await callLLM({
      provider: activeTextProvider!.providerType,
      baseUrl: activeTextProvider!.baseUrl,
      apiKey: activeTextProvider!.apiKey,
      model: activeTextProvider!.model,
      messages: [
        { role: 'system', content: system },
        ...chatHistory,
        { role: 'user', content: userContent },
      ],
      temperature: action === 'optimize-prompt'
        ? 0.25
        : action === 'finalize-requirement'
          ? 0.42
          : action === 'co-create-brief'
            ? 0.42
            : 0.55,
      maxTokens: action === 'write-script'
        ? 1800
        : action === 'finalize-requirement' || action === 'co-create-brief'
          ? 2400
          : 1000,
      timeoutMs: 60000,
    });
    setLoadingAction(null);

    if (!result.ok) {
      appendMessage({ role: 'assistant', content: result.error || 'AI 请求失败。', tone: 'error' });
      return undefined;
    }

    const content = result.content?.trim() || '模型返回了空内容。';
    appendMessage({ role: 'assistant', content });
    if (options?.updateInput && content) {
      setComposerFromText(content);
    }
    return content;
  }

  async function sendChat() {
    if (!canSend) {
      return;
    }

    const currentAttachments = attachments;
    const mentions = currentMentions;
    const content = currentComposerText.trim() || (mentions.length ? '请根据我 @ 的图片执行任务。' : '请分析我上传的图片。');
    appendMessage({ role: 'user', content, attachments: currentAttachments, imageMentions: mentions });
    setComposerParts([]);
    setDraftText('');
    setMentionPickerOpen(false);

    await callAssistant(
      'chat',
      assistantSystemPrompt,
      buildAssistantUserContent({ content, attachments: currentAttachments, mentions, selectedNodes }),
    );
  }

  async function coCreateMetaInstructionBrief() {
    if (!canCoCreateBrief) {
      return;
    }

    const currentAttachments = attachments;
    const mentions = currentMentions;
    const content = currentComposerText.trim() ||
      (mentions.length || currentAttachments.length
        ? '请根据我上传或 @ 的图片和当前画布上下文，先帮我澄清需求。'
        : '请基于当前选中节点，先帮我澄清需求。');
    appendMessage({ role: 'user', content: `需求共创：\n${content}`, attachments: currentAttachments, imageMentions: mentions });
    setComposerParts([]);
    setDraftText('');
    setMentionPickerOpen(false);
    await callAssistant(
      'co-create-brief',
      coCreateMetaInstructionSystemPrompt,
      buildAssistantUserContent({ content, attachments: currentAttachments, mentions, selectedNodes }),
    );
  }

  async function finalizeMetaInstructionRequirement() {
    if (!canFinalizeRequirement) {
      return;
    }

    const currentAttachments = attachments;
    const mentions = currentMentions;
    const latestInput = currentComposerText.trim();
    const content = [
      '请基于我们到目前为止的完整对话，整理一份可以直接写入通用元指令节点的最终需求。',
      latestInput ? `用户最新补充：\n${latestInput}` : '用户没有在输入区追加新内容，请以聊天记录中的最新共识为准。',
    ].join('\n\n');

    appendMessage({
      role: 'user',
      content: `整理最终需求：\n${latestInput || '请根据以上对话整理。'}`,
      attachments: currentAttachments,
      imageMentions: mentions,
    });
    setComposerParts([]);
    setDraftText('');
    setMentionPickerOpen(false);

    await callAssistant(
      'finalize-requirement',
      finalizeMetaInstructionSystemPrompt,
      buildAssistantUserContent({ content, attachments: currentAttachments, mentions, selectedNodes }),
    );
  }

  async function writeMetaInstructionDraft(rawContent: string, run: boolean) {
    const content = (extractMetaInstructionInput(rawContent) || rawContent).trim();
    if (!content) {
      return;
    }
    if (!selectedMetaInstructionCount) {
      appendMessage({ role: 'assistant', content: '请先在画布中选择一个通用元指令节点。', tone: 'error' });
      return;
    }

    const action: AssistantAction = run ? 'write-run-meta-instruction' : 'write-meta-instruction';
    setLoadingAction(action);
    try {
      const result = await onWriteMetaInstructionNode(content, { run });
      appendMessage({
        role: 'assistant',
        content: result.message,
        tone: result.ok ? 'success' : 'error',
      });
    } finally {
      setLoadingAction(null);
    }
  }

  async function optimizePrompt() {
    const content = currentComposerText.trim();
    if (!content) {
      return;
    }
    const mentions = currentMentions;
    appendMessage({ role: 'user', content: `优化提示词：\n${content}`, imageMentions: mentions });
    await callAssistant(
      'optimize-prompt',
      optimizePromptSystemPrompt,
      `原始提示词：\n${content}${attachmentSummary(attachments, mentions)}\n\n当前选中节点：\n${nodeSummary(selectedNodes)}`,
      { updateInput: true },
    );
  }

  async function writeScript() {
    const content = currentComposerText.trim();
    if (!content) {
      return;
    }
    const mentions = currentMentions;
    appendMessage({ role: 'user', content: `写剧本：\n${content}`, imageMentions: mentions });
    await callAssistant(
      'write-script',
      writeScriptSystemPrompt,
      `创作要求：\n${content}${attachmentSummary(attachments, mentions)}\n\n当前选中节点：\n${nodeSummary(selectedNodes)}`,
    );
  }

  function unifyLighting() {
    if (loadingAction) {
      return;
    }
    if (!selectedNodes.length) {
      appendMessage({ role: 'assistant', content: '请先在画布中选择需要统一光影的节点。', tone: 'error' });
      return;
    }
    const instruction = instructionForLighting(currentComposerText);
    onAppendPromptToSelectedNodes(instruction);
    appendMessage({
      role: 'assistant',
      content: `已把统一光影要求追加到 ${selectedNodes.length} 个选中节点。`,
      tone: 'success',
    });
  }

  async function createNodeFromAttachment(attachment: AssistantImageAttachment) {
    await onCreateImageNodeFromAsset({
      id: attachment.assetId || attachment.id,
      name: attachment.name,
      mimeType: attachment.mimeType,
      dataUrl: attachment.dataUrl,
      createdAt: new Date().toISOString(),
    });
  }

  function showAttachmentPreview(attachment: AssistantImageAttachment, event: { currentTarget: HTMLElement }) {
    const target = event.currentTarget.getBoundingClientRect();
    const previewWidth = Math.min(280, window.innerWidth - 24);
    const previewHeight = 252;
    const gap = 12;
    const canPlaceRight = target.right + gap + previewWidth <= window.innerWidth - 12;
    const x = canPlaceRight
      ? target.right + gap
      : Math.max(12, target.left - gap - previewWidth);
    const y = Math.min(
      Math.max(12, target.top + target.height / 2 - previewHeight / 2),
      Math.max(12, window.innerHeight - previewHeight - 12),
    );
    setHoverPreview({ attachment, x, y });
  }

  function hideAttachmentPreview() {
    setHoverPreview(null);
  }

  function renderAttachment(attachment: AssistantImageAttachment, compact = false) {
    return (
      <figure
        key={attachment.id}
        className={`ai-assistant-image-card ${compact ? 'is-compact' : ''}`}
        draggable
        title="拖到画布生成图片节点"
        onMouseEnter={(event) => showAttachmentPreview(attachment, event)}
        onMouseLeave={hideAttachmentPreview}
        onFocus={(event) => showAttachmentPreview(attachment, event)}
        onBlur={hideAttachmentPreview}
        onDragStart={(event: DragEvent<HTMLElement>) => {
          hideAttachmentPreview();
          dragAssistantAttachment(event, attachment);
        }}
      >
        <img src={attachment.dataUrl} alt={attachment.name} />
        <figcaption>
          <span>{attachment.name}</span>
          {!compact ? (
            <button type="button" onClick={() => void createNodeFromAttachment(attachment)}>
              加入画布
            </button>
          ) : null}
        </figcaption>
      </figure>
    );
  }

  return (
    <>
          <div className="ai-assistant-controls">
          <div className="ai-assistant-toolbar">
            <GlassButton title="清空当前项目的 AI 助手聊天记录" disabled={!messages.length || Boolean(loadingAction)} onClick={clearChatHistory}>
              <Trash2 size={15} /> 清空记录
            </GlassButton>
          </div>

          <div className="ai-assistant-actions" aria-label="AI 助手功能">
            <GlassButton title="基于聊天记录整理最终需求，并生成可写入元指令节点的草稿卡片" disabled={!canFinalizeRequirement} onClick={() => void finalizeMetaInstructionRequirement()}>
              {loadingAction === 'finalize-requirement' ? <Loader2 className="is-spinning" size={15} /> : <Sparkles size={15} />} 整理最终需求
            </GlassButton>
            <GlassButton title="自动优化输入区里的提示词" disabled={!canRunTextAction} onClick={() => void optimizePrompt()}>
              {loadingAction === 'optimize-prompt' ? <Loader2 className="is-spinning" size={15} /> : <Wand2 size={15} />} 提示词优化
            </GlassButton>
            <GlassButton title="根据输入内容生成剧本文本" disabled={!canRunTextAction} onClick={() => void writeScript()}>
              {loadingAction === 'write-script' ? <Loader2 className="is-spinning" size={15} /> : <Clapperboard size={15} />} 写剧本
            </GlassButton>
            <GlassButton title="把统一光影说明追加到画布选中节点" disabled={Boolean(loadingAction)} onClick={unifyLighting}>
              <SunMedium size={15} /> 批量统一光影
            </GlassButton>
          </div>

          </div>

          <AssistantMessageList
            messages={messages}
            loading={Boolean(loadingAction && loadingAction !== 'write-meta-instruction' && loadingAction !== 'write-run-meta-instruction')}
            messagesEndRef={messagesEndRef}
            renderAttachment={renderAttachment}
            selectedMetaInstructionCount={selectedMetaInstructionCount}
            writingAction={loadingAction}
            onWriteMetaInstructionDraft={(content, options) => {
              void writeMetaInstructionDraft(content, Boolean(options?.run));
            }}
          />

          <footer className="ai-assistant-composer">
            {warning ? <p className="ai-assistant-warning">{warning}</p> : null}
            <AssistantImagePool
              attachments={attachments}
              renderAttachment={renderAttachment}
              onRemoveAttachment={removeAttachment}
            />
            <AssistantComposer
              parts={composerParts}
              draftText={draftText}
              attachments={attachments}
              mentionPickerOpen={mentionPickerOpen}
              mentionOptions={mentionOptions}
              inputRef={draftInputRef}
              onFocusInput={focusDraftInput}
              onDraftChange={handleDraftChange}
              onDraftKeyDown={handleDraftKeyDown}
              onInsertMention={insertMention}
              onRemoveMention={removeComposerMention}
              onPointerDownInput={stopCanvasEvent}
            />
            <div className="ai-assistant-composer-actions">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                hidden
                onChange={(event: ChangeEvent<HTMLInputElement>) => {
                  if (event.target.files) {
                    void addFiles(event.target.files);
                  }
                  event.target.value = '';
                }}
              />
              <GlassButton title="上传图片，可拖到画布生成节点，也可用 @ 引用" onClick={() => fileInputRef.current?.click()}>
                <Paperclip size={15} /> 图片
              </GlassButton>
              <GlassButton title={selectedNodes.length ? '把当前输入、图片和选中节点上下文交给 AI 做需求共创' : '请先在画布中选中一个节点'} disabled={!canCoCreateBrief} onClick={() => void coCreateMetaInstructionBrief()}>
                {loadingAction === 'co-create-brief' ? <Loader2 className="is-spinning" size={15} /> : <Sparkles size={15} />} 需求共创
              </GlassButton>
              <GlassButton variant="primary" title="发送，Ctrl/Cmd + Enter" disabled={!canSend} onClick={() => void sendChat()}>
                {loadingAction === 'chat' ? <Loader2 className="is-spinning" size={15} /> : <Send size={15} />} 发送
              </GlassButton>
            </div>
            <div className="ai-assistant-drop-hint">
              <ImageIcon size={13} /> 输入 @ 选择已上传图片，图片卡片仍可拖放到无限画布
            </div>
          </footer>
      {hoverPreview ? createPortal(
      <aside
        className="ai-assistant-image-hover-preview"
        style={{ left: hoverPreview.x, top: hoverPreview.y }}
        aria-hidden="true"
      >
        <img src={hoverPreview.attachment.dataUrl} alt="" />
        <span>{hoverPreview.attachment.name}</span>
      </aside>,
      document.body,
    ) : null}
    </>
  );
});
