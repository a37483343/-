import type {
  CanvasImageSkillConfig,
  CanvasImageSkillConversation,
  CanvasImageSkillConversationPhase,
} from '../../types';

const POST_RECOGNITION_PHASES = new Set<CanvasImageSkillConversationPhase>([
  'planning',
  'ready',
  'generating',
]);

export function imageSkillReferenceSignature(assetIds: string[]) {
  return Array.from(new Set(assetIds.filter(Boolean))).sort().join('|');
}

export function resolveImageSkillConversationPhase(
  config: Pick<CanvasImageSkillConfig, 'conversation' | 'promptVariants'>,
): CanvasImageSkillConversationPhase {
  if (config.conversation?.phase) return config.conversation.phase;
  if (config.promptVariants?.length) return 'ready';
  const messages = config.conversation?.messages ?? [];
  const latestAssistant = [...messages].reverse().find((message) => message.role === 'assistant');
  if (latestAssistant?.status === 'analyzing') return 'recognizing';
  if (latestAssistant?.findings?.length || latestAssistant?.imageSummary?.title) return 'confirming';
  return 'idle';
}

export function isImageSkillPlanningStartRequest(content: string) {
  const normalized = content.replace(/\s+/g, '').trim();
  if (!normalized) return false;
  const action = /进入|开始|继续|生成|整理|策划|规划|重新整理|start|plan|create|generate/i;
  const deliverable = /\d+屏|多屏|全屏|页面|页方案|视觉方案|生图方案|策划|规划|prompt|screen|page/i;
  return action.test(normalized) && deliverable.test(normalized);
}

export function isImageSkillRecognitionRetryRequest(content: string) {
  const normalized = content.replace(/\s+/g, '').trim();
  return /重新识别|重新分析图片|再次识别|重看图片|re-?analy[sz]e|recognizeagain/i.test(normalized);
}

export function isGenericImageSkillConfirmationField(value: string) {
  const normalized = value.trim();
  if (!normalized) return true;
  return /图片识别|识别结果|当前素材|本次生成要求|必要信息|确认.*图片|确认.*素材/i.test(normalized);
}

export function shouldOfferImageSkillPlanningAction(options: {
  freeGeneration: boolean;
  stage: 'needs-input' | 'ready';
  planningRequested: boolean;
  recognitionReady: boolean;
  missingFields: string[];
}) {
  return !options.freeGeneration
    && options.stage === 'needs-input'
    && !options.planningRequested
    && options.recognitionReady
    && options.missingFields.every(isGenericImageSkillConfirmationField);
}

export function imageSkillPlanningActionLabel(count: number, unitLabel: string) {
  return `开始${Math.max(1, Math.round(count))}${unitLabel.trim() || '屏'}策划并生图`;
}

export function shouldAutoGenerateImageSkillPlan(options: {
  planningRequested: boolean;
  completeReadyPlan: boolean;
  countMismatch: boolean;
  outputEnabled: boolean;
}) {
  return options.planningRequested
    && options.completeReadyPlan
    && !options.countMismatch
    && options.outputEnabled;
}

export function hasCurrentImageSkillRecognition(
  conversation: CanvasImageSkillConversation | undefined,
  assetSignature: string,
) {
  return Boolean(
    assetSignature
    && conversation?.recognitionCompletedAt
    && conversation.recognitionAssetSignature === assetSignature,
  );
}

export function hasSuccessfulImageSkillVisionExchange(
  conversation: CanvasImageSkillConversation | undefined,
  assetSignature: string,
) {
  if (!assetSignature) return false;
  const messages = conversation?.messages ?? [];
  return messages.some((message, index) => {
    if (message.role !== 'user'
      || imageSkillReferenceSignature(message.assetIds ?? []) !== assetSignature) {
      return false;
    }
    const nextAssistant = messages.slice(index + 1).find((item) => item.role === 'assistant');
    return nextAssistant?.status === 'needs-input' || nextAssistant?.status === 'ready';
  });
}

export function shouldSendImageSkillReferenceImages(options: {
  hasReferenceAssets: boolean;
  freeGeneration: boolean;
  recognitionIsCurrent: boolean;
  recognitionRetryRequested: boolean;
  referenceContextChanged: boolean;
}) {
  if (!options.hasReferenceAssets) return false;
  if (options.freeGeneration) return true;
  return !options.recognitionIsCurrent
    || options.recognitionRetryRequested
    || options.referenceContextChanged;
}

export function humanizeImageSkillAssistantFailure(error: string) {
  const normalized = error.trim();
  if (/backend-api\/files|file.*upload|throttled|文件上传上限/i.test(normalized)
    && /429|throttled|上限/i.test(normalized)) {
    return '参考图上传服务已达到频率上限。当前对话、识别结果和素材均已保留；如果图片已识别，可直接重试当前步骤，否则请稍后再试或切换其他支持图片的语言模型。';
  }
  return normalized || '多模态 Skill 助手执行失败。';
}

/** Keeps planning/generation from silently falling back to recognition or confirmation. */
export function protectImageSkillConversationPhase(
  current: CanvasImageSkillConversationPhase,
  proposed: CanvasImageSkillConversationPhase,
  allowRecognitionReset = false,
) {
  if (allowRecognitionReset) return proposed;
  if (POST_RECOGNITION_PHASES.has(current) && (proposed === 'idle'
    || proposed === 'recognizing'
    || proposed === 'confirming')) {
    return current;
  }
  return proposed;
}
