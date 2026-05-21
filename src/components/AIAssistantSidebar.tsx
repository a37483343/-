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
  Wand2,
  X,
} from 'lucide-react';
import type { ChangeEvent, DragEvent, KeyboardEvent, PointerEvent } from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { callLLM } from '../services/llm';
import type { LLMMessage, ProviderConfig } from '../services/llm';
import type { CanvasNodeData } from '../types';
import { createAssetId, fileToDataUrl, type ImageAssetRecord } from '../utils/imageAssets';
import { readStorage, writeStorage } from '../utils/storage';
import { GlassButton } from './ui/GlassButton';
import { GlassPanel } from './ui/GlassPanel';

export const AI_ASSISTANT_IMAGE_DRAG_TYPE = 'application/x-dark-ai-assistant-image';
export const AI_ASSISTANT_COLLAPSED_KEY = 'dark-ai-assistant-sidebar-collapsed-v1';

const CHAT_KEY_PREFIX = 'dark-ai-assistant-sidebar-chat-v1';
const IMAGE_MODEL_PATTERN = /(image|gpt-image|imagen|dall-e|midjourney|seedream|gimage|flux)/i;

export type AssistantAction = 'chat' | 'optimize-prompt' | 'write-script' | 'unify-lighting';

export interface AssistantImageAttachment {
  id: string;
  name: string;
  mimeType: string;
  dataUrl: string;
  assetId?: string;
}

export interface AssistantImageMention {
  mentionId: string;
  attachmentId: string;
  label: string;
  name: string;
  mimeType: string;
  dataUrl: string;
  createdAt: string;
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

type ComposerPart =
  | { id: string; type: 'text'; text: string }
  | { id: string; type: 'mention'; mentionId: string; attachmentId: string; label: string; createdAt: string };

interface AIAssistantSidebarProps {
  projectId: string;
  selectedNodes: CanvasNodeData[];
  activeTextProvider?: ProviderConfig;
  onCreateImageNodeFromAsset: (asset: ImageAssetRecord, screenPoint?: { x: number; y: number }) => void | Promise<void>;
  onAppendPromptToSelectedNodes: (instruction: string) => void;
  onCollapsedChange?: (collapsed: boolean) => void;
}

function chatStorageKey(projectId: string) {
  return `${CHAT_KEY_PREFIX}:${projectId}`;
}

function createAssistantId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function attachmentLabel(attachment: AssistantImageAttachment) {
  return attachment.name.replace(/\.[^.]+$/, '') || '图片';
}

function mentionMarkerIndex(value: string) {
  const halfWidthIndex = value.lastIndexOf('@');
  const fullWidthIndex = value.lastIndexOf('＠');
  const markerIndex = Math.max(halfWidthIndex, fullWidthIndex);
  if (markerIndex < 0) {
    return -1;
  }
  const query = value.slice(markerIndex + 1);
  return /\s/.test(query) ? -1 : markerIndex;
}

function nodeSummary(nodes: CanvasNodeData[]) {
  if (!nodes.length) {
    return '当前未选中画布节点。';
  }

  return nodes.slice(0, 8).map((node, index) => {
    const body = node.prompt || node.textOutput || '';
    return `${index + 1}. ${node.title} (${node.type})${body ? `\n${body.slice(0, 420)}` : ''}`;
  }).join('\n\n');
}

function composerText(parts: ComposerPart[], draftText: string) {
  return `${parts.map((part) => (part.type === 'text' ? part.text : `@${part.label}`)).join('')}${draftText}`;
}

function mentionSnapshots(parts: ComposerPart[], attachments: AssistantImageAttachment[]) {
  return parts.flatMap((part) => {
    if (part.type !== 'mention') {
      return [];
    }
    const attachment = attachments.find((item) => item.id === part.attachmentId);
    if (!attachment) {
      return [];
    }
    return [{
      mentionId: part.mentionId,
      attachmentId: attachment.id,
      label: part.label,
      name: attachment.name,
      mimeType: attachment.mimeType,
      dataUrl: attachment.dataUrl,
      createdAt: part.createdAt,
    }];
  });
}

function attachmentSummary(attachments: AssistantImageAttachment[], mentions: AssistantImageMention[]) {
  const lines: string[] = [];
  if (mentions.length) {
    lines.push(`指定图片目标：${mentions.map((item, index) => `@${item.label}(第${index + 1}次引用，${item.name})`).join('、')}。`);
  }

  const mentionedIds = new Set(mentions.map((item) => item.attachmentId));
  const ordinaryAttachments = attachments.filter((item) => !mentionedIds.has(item.id));
  if (ordinaryAttachments.length) {
    lines.push(`普通上传图片：${ordinaryAttachments.map((item) => `${item.name} (${item.mimeType})`).join('、')}。`);
  }

  return lines.length ? `\n\n${lines.join('\n')}` : '';
}

function serializeMessages(messages: AssistantMessage[]) {
  return messages.slice(-24).map((message) => ({
    ...message,
    attachments: undefined,
    imageMentions: undefined,
  }));
}

function providerWarning(provider?: ProviderConfig) {
  if (!provider) {
    return '没有可用的文本模型配置。';
  }
  if (!provider.baseUrl.trim() || !provider.apiKey.trim() || !provider.model.trim()) {
    return '请先在 API 设置里填写文本模型的 Base URL、API Key 和 Model。';
  }
  if (IMAGE_MODEL_PATTERN.test(provider.model)) {
    return '当前选择的是图片生成模型，请切换为文本对话模型后再使用 AI 助手。';
  }
  return undefined;
}

function instructionForLighting(userInput: string) {
  const custom = userInput.trim();
  return [
    '统一光影要求：',
    custom ? `- 用户补充：${custom}` : '- 保持同一项目内画面的主光方向、色温、对比度和阴影软硬一致。',
    '- 光源方向、环境光、轮廓光和投影逻辑要连续，避免相邻画面出现突兀的明暗跳变。',
    '- 保留原有主体、构图、风格和剧情信息，只统一光影语言。',
  ].join('\n');
}

export function AIAssistantSidebar({
  projectId,
  selectedNodes,
  activeTextProvider,
  onCreateImageNodeFromAsset,
  onAppendPromptToSelectedNodes,
  onCollapsedChange,
}: AIAssistantSidebarProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const draftInputRef = useRef<HTMLInputElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const [collapsed, setCollapsedState] = useState(() => readStorage(AI_ASSISTANT_COLLAPSED_KEY, true));
  const [composerParts, setComposerParts] = useState<ComposerPart[]>([]);
  const [draftText, setDraftText] = useState('');
  const [mentionPickerOpen, setMentionPickerOpen] = useState(false);
  const [attachments, setAttachments] = useState<AssistantImageAttachment[]>([]);
  const [messages, setMessages] = useState<AssistantMessage[]>(() => readStorage<AssistantMessage[]>(chatStorageKey(projectId), []));
  const [loadingAction, setLoadingAction] = useState<AssistantAction | null>(null);

  const selectedCount = selectedNodes.length;
  const warning = providerWarning(activeTextProvider);
  const currentComposerText = useMemo(() => composerText(composerParts, draftText), [composerParts, draftText]);
  const currentMentions = useMemo(() => mentionSnapshots(composerParts, attachments), [attachments, composerParts]);
  const canSend = Boolean((currentComposerText.trim() || attachments.length) && !loadingAction);
  const canRunTextAction = Boolean(currentComposerText.trim() && !loadingAction);
  const mentionQuery = useMemo(() => {
    const atIndex = mentionMarkerIndex(draftText);
    return atIndex >= 0 ? draftText.slice(atIndex + 1).trim().toLowerCase() : '';
  }, [draftText]);
  const mentionOptions = useMemo(() => (
    mentionQuery
      ? attachments.filter((item) => item.name.toLowerCase().includes(mentionQuery) || attachmentLabel(item).toLowerCase().includes(mentionQuery))
      : attachments
  ), [attachments, mentionQuery]);

  const chatHistory = useMemo<LLMMessage[]>(
    () => messages
      .filter((message) => message.tone !== 'error')
      .slice(-10)
      .map((message) => ({ role: message.role, content: message.content })),
    [messages],
  );

  useEffect(() => {
    setMessages(readStorage<AssistantMessage[]>(chatStorageKey(projectId), []));
  }, [projectId]);

  useEffect(() => {
    writeStorage(chatStorageKey(projectId), serializeMessages(messages));
  }, [messages, projectId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ block: 'end' });
  }, [messages, collapsed]);

  useEffect(() => {
    onCollapsedChange?.(collapsed);
  }, [collapsed, onCollapsedChange]);

  function setCollapsed(next: boolean) {
    setCollapsedState(next);
    writeStorage(AI_ASSISTANT_COLLAPSED_KEY, next);
  }

  function stopCanvasEvent(event: PointerEvent<HTMLElement>) {
    event.stopPropagation();
  }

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
    const label = attachmentLabel(attachment);
    setComposerParts((items) => [
      ...items,
      ...(before ? [{ id: createAssistantId('composer-text'), type: 'text' as const, text: before }] : []),
      {
        id: createAssistantId('composer-mention'),
        type: 'mention',
        mentionId: createAssistantId('mention'),
        attachmentId: attachment.id,
        label,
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
      return;
    }

    const missing = providerWarning(activeTextProvider);
    if (missing) {
      appendMessage({ role: 'assistant', content: missing, tone: 'error' });
      return;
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
      temperature: action === 'optimize-prompt' ? 0.25 : 0.55,
      maxTokens: action === 'write-script' ? 1800 : 1000,
      timeoutMs: 60000,
    });
    setLoadingAction(null);

    if (!result.ok) {
      appendMessage({ role: 'assistant', content: result.error || 'AI 请求失败。', tone: 'error' });
      return;
    }

    const content = result.content?.trim() || '模型返回了空内容。';
    appendMessage({ role: 'assistant', content });
    if (options?.updateInput && content) {
      setComposerFromText(content);
    }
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
      [
        '你是无限画布工具里的 AI 助手，回答要直接、可执行，优先服务创作工作流。',
        '你可以结合当前选中的画布节点上下文，帮助用户写提示词、剧本、分镜、素材说明和节点操作建议。',
      ].join('\n'),
      `${content}${attachmentSummary(currentAttachments, mentions)}\n\n当前选中节点：\n${nodeSummary(selectedNodes)}`,
    );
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
      '你是提示词优化专家。请保留用户原意，输出一版更清晰、结构化、可用于图像/视频生成的中文提示词。只输出优化后的提示词。',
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
      '你是短视频与分镜剧本编剧。请输出包含标题、人物、场景、节奏、对白/旁白和镜头段落的中文剧本。',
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

  function dragAttachment(event: DragEvent<HTMLElement>, attachment: AssistantImageAttachment) {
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

  async function createNodeFromAttachment(attachment: AssistantImageAttachment) {
    await onCreateImageNodeFromAsset({
      id: attachment.assetId || attachment.id,
      name: attachment.name,
      mimeType: attachment.mimeType,
      dataUrl: attachment.dataUrl,
      createdAt: new Date().toISOString(),
    });
  }

  function renderAttachment(attachment: AssistantImageAttachment, compact = false) {
    return (
      <figure
        key={attachment.id}
        className={`ai-assistant-image-card ${compact ? 'is-compact' : ''}`}
        draggable
        title="拖到画布生成图片节点"
        onDragStart={(event) => dragAttachment(event, attachment)}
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
        <>
          <div className="ai-assistant-actions" aria-label="AI 助手功能">
            <GlassButton title="自动优化输入区里的提示词" disabled={!canRunTextAction} onClick={() => void optimizePrompt()}>
              <Wand2 size={15} /> 提示词优化
            </GlassButton>
            <GlassButton title="根据输入内容生成剧本文本" disabled={!canRunTextAction} onClick={() => void writeScript()}>
              <Clapperboard size={15} /> 写剧本
            </GlassButton>
            <GlassButton title="把统一光影说明追加到画布选中节点" disabled={Boolean(loadingAction)} onClick={unifyLighting}>
              <SunMedium size={15} /> 批量统一光影
            </GlassButton>
          </div>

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
            {loadingAction ? (
              <div className="ai-assistant-loading">
                <Loader2 size={16} /> AI 正在处理...
              </div>
            ) : null}
            <div ref={messagesEndRef} />
          </section>

          <footer className="ai-assistant-composer">
            {warning ? <p className="ai-assistant-warning">{warning}</p> : null}
            {attachments.length ? (
              <div className="ai-assistant-attachment-strip">
                {attachments.map((attachment) => (
                  <div key={attachment.id} className="ai-assistant-attachment-chip">
                    {renderAttachment(attachment, true)}
                    <button
                      type="button"
                      title="移除图片"
                      onClick={(event) => {
                        event.stopPropagation();
                        removeAttachment(attachment.id);
                      }}
                    >
                      <X size={12} />
                    </button>
                  </div>
                ))}
              </div>
            ) : null}
            <div className={`ai-assistant-composer-box ${mentionPickerOpen ? 'is-mentioning' : ''}`} onClick={focusDraftInput}>
              {composerParts.map((part) => {
                if (part.type === 'text') {
                  return <span key={part.id} className="ai-assistant-composer-text">{part.text}</span>;
                }
                const attachment = attachments.find((item) => item.id === part.attachmentId);
                return (
                  <span key={part.id} className="ai-assistant-mention-chip" title={`@${part.label}`}>
                    {attachment ? <img src={attachment.dataUrl} alt={attachment.name} /> : <ImageIcon size={13} />}
                    <span>@图</span>
                    <button type="button" title="移除 @ 图片" onClick={() => removeComposerMention(part.mentionId)}>
                      <X size={11} />
                    </button>
                  </span>
                );
              })}
              <input
                className="ai-assistant-composer-input"
                ref={draftInputRef}
                value={draftText}
                placeholder={composerParts.length ? '' : '输入任务，或输入 @ 选择已上传图片...'}
                onPointerDown={stopCanvasEvent}
                onKeyDown={handleDraftKeyDown}
                onChange={(event) => handleDraftChange(event.target.value)}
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
                        onClick={() => insertMention(attachment)}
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
              <GlassButton variant="primary" title="发送，Ctrl/⌘ + Enter" disabled={!canSend} onClick={() => void sendChat()}>
                {loadingAction === 'chat' ? <Loader2 size={15} /> : <Send size={15} />} 发送
              </GlassButton>
            </div>
            <div className="ai-assistant-drop-hint">
              <ImageIcon size={13} /> 输入 @ 选择已上传图片，图片卡片仍可拖放到无限画布
            </div>
          </footer>
        </>
      ) : null}
    </GlassPanel>
  );
}
