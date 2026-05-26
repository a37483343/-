import type { ProviderConfig } from '../services/llm';
import type { CanvasNodeData } from '../types';
import type {
  AssistantComposerPart,
  AssistantImageAttachment,
  AssistantImageMention,
  AssistantMessage,
} from './assistantTypes';

export const AI_ASSISTANT_IMAGE_DRAG_TYPE = 'application/x-dark-ai-assistant-image';
export const AI_ASSISTANT_COLLAPSED_KEY = 'dark-ai-assistant-sidebar-collapsed-v2';
export const META_INSTRUCTION_INPUT_MARKER = '\u3010\u5143\u6307\u4ee4\u8f93\u5165\u3011';

const CHAT_KEY_PREFIX = 'dark-ai-assistant-sidebar-chat-v1';
const IMAGE_MODEL_PATTERN = /(image|gpt-image|imagen|dall-e|midjourney|seedream|gimage|flux)/i;

export function assistantChatStorageKey(projectId: string) {
  return `${CHAT_KEY_PREFIX}:${projectId}`;
}

export function createAssistantId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function extractMetaInstructionInput(content: string) {
  const markerIndex = content.indexOf(META_INSTRUCTION_INPUT_MARKER);
  if (markerIndex < 0) {
    return undefined;
  }

  return content.slice(markerIndex).trim();
}

export function attachmentLabel(attachment: AssistantImageAttachment) {
  return attachment.name.replace(/\.[^.]+$/, '') || '图片';
}

export function mentionMarkerIndex(value: string) {
  const halfWidthIndex = value.lastIndexOf('@');
  const fullWidthIndex = value.lastIndexOf('\uff20');
  const markerIndex = Math.max(halfWidthIndex, fullWidthIndex);
  if (markerIndex < 0) {
    return -1;
  }
  const query = value.slice(markerIndex + 1);
  return /\s/.test(query) ? -1 : markerIndex;
}

export function nodeSummary(nodes: CanvasNodeData[]) {
  if (!nodes.length) {
    return '当前未选中画布节点。';
  }

  return nodes.slice(0, 8).map((node, index) => {
    const body = node.prompt || node.textOutput || '';
    return `${index + 1}. ${node.title} (${node.type})${body ? `\n${body.slice(0, 420)}` : ''}`;
  }).join('\n\n');
}

export function composerText(parts: AssistantComposerPart[], draftText: string) {
  return `${parts.map((part) => (part.type === 'text' ? part.text : `@${part.label}`)).join('')}${draftText}`;
}

export function mentionSnapshots(parts: AssistantComposerPart[], attachments: AssistantImageAttachment[]) {
  return parts.flatMap((part): AssistantImageMention[] => {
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
      previewDataUrl: attachment.previewDataUrl,
      previewMimeType: attachment.previewMimeType,
    }];
  });
}

export function attachmentSummary(attachments: AssistantImageAttachment[], mentions: AssistantImageMention[]) {
  const lines: string[] = [];
  if (mentions.length) {
    lines.push(`指定图片目标：${mentions.map((item, index) => `@${item.label}(第 ${index + 1} 次引用，${item.name})`).join('、')}。`);
  }

  const mentionedIds = new Set(mentions.map((item) => item.attachmentId));
  const ordinaryAttachments = attachments.filter((item) => !mentionedIds.has(item.id));
  if (ordinaryAttachments.length) {
    lines.push(`普通上传图片：${ordinaryAttachments.map((item) => `${item.name} (${item.mimeType})`).join('、')}。`);
  }

  return lines.length ? `\n\n${lines.join('\n')}` : '';
}

export function serializeMessages(messages: AssistantMessage[]) {
  return messages.slice(-24).map((message) => ({
    ...message,
    attachments: undefined,
    imageMentions: undefined,
  }));
}

export function providerWarning(provider?: ProviderConfig) {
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

export function instructionForLighting(userInput: string) {
  const custom = userInput.trim();
  return [
    '统一光影要求：',
    custom ? `- 用户补充：${custom}` : '- 保持同一项目内画面的主光方向、色温、对比度和阴影软硬一致。',
    '- 光源方向、环境光、轮廓光和投影逻辑要连续，避免相邻画面出现突兀的明暗跳变。',
    '- 保留原有主体、构图、风格和剧情信息，只统一光影语言。',
  ].join('\n');
}
