import type { LLMMessage } from '../services/llm';
import type { CanvasNodeData } from '../types';
import type { AssistantImageAttachment, AssistantImageMention, AssistantMessage } from './assistantTypes';
import { attachmentSummary, nodeSummary } from './assistantComposerModel';

export function assistantChatHistory(messages: AssistantMessage[]): LLMMessage[] {
  return messages
    .filter((message) => message.tone !== 'error')
    .slice(-10)
    .map((message) => ({ role: message.role, content: message.content }));
}

export function buildAssistantUserContent({
  content,
  attachments,
  mentions,
  selectedNodes,
}: {
  content: string;
  attachments: AssistantImageAttachment[];
  mentions: AssistantImageMention[];
  selectedNodes: CanvasNodeData[];
}) {
  return `${content}${attachmentSummary(attachments, mentions)}\n\n当前选中节点：\n${nodeSummary(selectedNodes)}`;
}

export const assistantSystemPrompt = [
  '你是无限画布工具里的 AI 助手，回答要直接、可执行，优先服务创作工作流。',
  '你可以结合当前选中的画布节点上下文，帮助用户写提示词、剧本、分镜、素材说明和节点操作建议。',
].join('\n');

export const optimizePromptSystemPrompt =
  '你是提示词优化专家。请保留用户原意，输出一版更清晰、结构化、可用于图像/视频生成的中文提示词。只输出优化后的提示词。';

export const writeScriptSystemPrompt =
  '你是短视频与分镜剧本编剧。请输出包含标题、人物、场景、节奏、对白/旁白和镜头段落的中文剧本。';
