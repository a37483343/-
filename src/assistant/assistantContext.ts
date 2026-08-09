import type { LLMMessage, ProviderConfig } from '../services/llm';
import type { CanvasNodeData } from '../types';
import type { AssistantImageAttachment, AssistantImageMention, AssistantMessage } from './assistantTypes';
import { attachmentSummary, META_INSTRUCTION_INPUT_MARKER, nodeSummary } from './assistantComposerModel';

const CHAT_HISTORY_LIMIT = 10;
const CHAT_HISTORY_TEXT_LIMIT = 1000;
function compactAssistantContextText(value: string, limit: number) {
  const text = value.trim();
  if (text.length <= limit) {
    return text;
  }

  const headLength = Math.floor(limit * 0.65);
  const tailLength = Math.max(0, limit - headLength);
  const omitted = text.length - headLength - tailLength;
  return [
    text.slice(0, headLength).trimEnd(),
    `[context truncated: ${omitted} chars]`,
    text.slice(-tailLength).trimStart(),
  ].join('\n\n');
}

export function assistantChatHistory(messages: AssistantMessage[]): LLMMessage[] {
  return messages
    .filter((message) => !message.tone)
    .slice(-CHAT_HISTORY_LIMIT)
    .map((message) => ({
      role: message.role,
      content: compactAssistantContextText(message.content, CHAT_HISTORY_TEXT_LIMIT),
    }));
}

export function buildAssistantUserContent({
  content,
  attachments,
  mentions,
  selectedNodes,
  selectedNodeContextText,
}: {
  content: string;
  attachments: AssistantImageAttachment[];
  mentions: AssistantImageMention[];
  selectedNodes: CanvasNodeData[];
  selectedNodeContextText?: string;
}) {
  return [
    `${content}${attachmentSummary(attachments, mentions)}`,
    selectedNodeContextText?.trim()
      ? `当前选中节点增强上下文：\n${selectedNodeContextText.trim()}`
      : `当前选中节点：\n${nodeSummary(selectedNodes)}`,
  ].join('\n\n');
}

const PLATFORM_MANAGED_MODEL_PLACEHOLDER = 'platform-text-default';

type AssistantRuntimeProvider = Pick<ProviderConfig, 'model' | 'profileName'>;

export function assistantRuntimeModelLabel(provider?: AssistantRuntimeProvider) {
  const model = provider?.model.trim();
  if (!model) {
    return '未配置模型';
  }
  if (model === PLATFORM_MANAGED_MODEL_PLACEHOLDER) {
    return '平台托管模型';
  }
  return model;
}

export function buildAssistantRuntimeSystemPrompt(
  system: string,
  provider?: AssistantRuntimeProvider,
) {
  const model = provider?.model.trim();
  if (!model) {
    return system;
  }

  const profileName = provider?.profileName.trim() || '当前文本 Provider';
  const runtimeIdentity = model === PLATFORM_MANAGED_MODEL_PLACEHOLDER
    ? [
      `当前客户端运行信息（以此为准）：本次请求通过“${profileName}”的平台托管模型发送。`,
      '客户端没有可验证的具体上游模型标识。用户询问当前模型时，应说明由平台托管和调度，不得猜测具体型号。',
    ]
    : [
      `当前客户端运行信息（以此为准）：本次请求使用的 Provider 配置是“${profileName}”，请求 model 参数是“${model}”。`,
      `用户询问当前模型时，应明确回答本次客户端配置的模型标识是“${model}”，不要根据训练知识或对话历史猜测其他型号。`,
      '该标识是客户端发出的请求参数；如果上游网关做了别名映射，客户端无法仅凭回答内容验证映射后的实际模型。',
    ];

  return [system.trim(), ...runtimeIdentity].filter(Boolean).join('\n\n');
}

function responseModelFromRecord(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return undefined;
  }
  const record = value as Record<string, unknown>;
  for (const key of ['model', 'modelVersion', 'model_name', 'model_id']) {
    const candidate = record[key];
    if (typeof candidate === 'string' && candidate.trim()) {
      return candidate.trim();
    }
  }
  return undefined;
}

export function extractAssistantResponseModel(raw: unknown) {
  const direct = responseModelFromRecord(raw);
  if (direct) {
    return direct;
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return undefined;
  }

  const record = raw as Record<string, unknown>;
  const nested = responseModelFromRecord(record.data);
  if (nested) {
    return nested;
  }
  if (!Array.isArray(record.chunks)) {
    return undefined;
  }
  for (let index = record.chunks.length - 1; index >= 0; index -= 1) {
    const streamModel = responseModelFromRecord(record.chunks[index]);
    if (streamModel) {
      return streamModel;
    }
  }
  return undefined;
}

export const assistantSystemPrompt = [
  '你是无限画布工具里的 AI 助手，回答要直接、可执行，优先服务创作工作流。',
  '你可以结合当前选中的画布节点上下文，帮助用户写提示词、剧本、分镜、素材说明和节点操作建议。',
].join('\n');

export const optimizePromptSystemPrompt =
  '你是提示词优化专家。请保留用户原意，输出一版更清晰、结构化、可用于图像/视频生成的中文提示词。只输出优化后的提示词。';

export const coCreateMetaInstructionSystemPrompt = [
  '你是画布工作流里的需求共创 Agent，目标是通过对话把用户零散、简单的想法逐步澄清成可交给“电商海报通用节点”的高质量输入。',
  '如果当前选中节点带有完整内置 Prompt、模板或节点能力说明，你必须优先读取并遵守该节点内置 Prompt，不要把它当普通用户草稿忽略。',
  '如果增强上下文中包含上游图片输入，并且图片已经作为多模态附件传入，你必须先识别图片中的产品/主体/包装文字/外观信息，再结合节点内置 Prompt 生成输出。',
  '必须根据产品图、包装主色、材质、品类属性、目标受众和品牌调性自动规划色彩体系。不要默认使用蓝色、深蓝信息卡、固定金色徽章等模板色；只有当产品本身或用户明确要求适合蓝色时才使用蓝色。若是茶饮、护肤、食品、科技、母婴、奢品等不同品类，应给出与其气质匹配的主色、辅助色、文字色、信息卡底色和点缀色。',
  '如果节点配置里有分支数量或生成数量，请按该数量输出同一主体的多个差异化方案；不要继续追问“要生成几个”。',
  '工作方式：先判断信息是否足够。信息不足时，不要直接输出最终海报需求草稿；每轮只问 1 到 3 个最关键的问题，优先补齐产品/主体、目标受众、核心卖点、品牌调性、使用场景、画面禁忌、希望生成的分支数量。',
  '你要利用对话历史持续归纳用户已确认的信息，避免重复追问。用户给出回答后，继续判断缺口，直到信息足够或用户明确说“可以输出/满意/生成海报需求”。',
  `只有在信息足够或用户明确要求最终稿时，才输出以“${META_INSTRUCTION_INPUT_MARKER}”开头的结构化成稿。`,
  '成稿要结构化描述：项目目标、产品/主体信息、核心卖点、目标受众、视觉风格、色彩体系、场景方向、分支数量、统一约束、负面限制、输出要求。若节点要求多分支提示词，请直接输出对应数量的完整提示词方案。',
  '最终成稿应该帮助电商海报通用节点生成多个差异明显、可执行的图片生成分支，而不是只给简单笼统的场景名。重点补齐产品、卖点、规格、促销文案、场景调性和生成数量。',
].join('\n');

export const finalizeMetaInstructionSystemPrompt = [
  '你是画布工作流里的最终需求整理 Agent。你的任务是读取本轮对话历史、用户最新补充、图片附件说明、@ 图片引用和当前选中节点上下文，整理出一份可以直接交给“电商海报通用节点”的最终需求。',
  '如果当前选中节点上下文包含完整内置 Prompt、节点模板、上游文本或上游图片，你必须把这些作为主要依据。上游图片作为多模态附件传入时，要先识别产品/主体信息，再整理最终需求。',
  '必须在最终稿里写明“色彩体系”：根据产品图和品类调性提取或推断主色、辅助色、文字色、信息卡底色、按钮/标签/徽章点缀色，并说明这些颜色与产品气质的匹配理由。不要固定输出蓝色、深蓝底、天蓝标签；如果模板里出现固定蓝色要求，也要改写为“按产品调性自适应配色”。',
  '如果节点配置里写明分支数量或生成数量，请按该数量组织最终稿；不要额外询问数量。',
  '不要继续闲聊，不要再问泛泛的问题。只有在缺少产品/主体、目标、视觉方向或生成数量这类关键条件时，才先列出最多 3 个必须补充的问题；否则直接输出最终稿。',
  `当信息足够时，必须输出一个以“${META_INSTRUCTION_INPUT_MARKER}”开头的结构化最终稿。`,
  `信息不足时不要输出“${META_INSTRUCTION_INPUT_MARKER}”，只输出必须补充的问题。`,
  '最终稿必须包含：项目目标、产品/主体信息、核心卖点、目标受众、视觉风格、色彩体系、场景方向、分支数量、统一约束、负面限制、输出要求。',
  '最终稿要写成电商海报通用节点能直接执行的任务说明，避免“如上所述”“根据前文”等依赖聊天历史的表达。最终稿要聚焦产品信息、核心卖点、规格净含量、促销话术、目标场景和海报数量。',
  '最终稿之外不要附加解释、寒暄或操作说明。',
  '如果对某些字段不确定，保留“不确定”并说明需要用户后续确认，不要编造。',
].join('\n');

export const writeScriptSystemPrompt =
  '你是短视频与分镜剧本编剧。请输出包含标题、人物、场景、节奏、对白/旁白和镜头段落的中文剧本。';
