import { describe, expect, it } from 'vitest';
import {
  hasCurrentImageSkillRecognition,
  hasSuccessfulImageSkillVisionExchange,
  humanizeImageSkillAssistantFailure,
  imageSkillPlanningActionLabel,
  imageSkillReferenceSignature,
  IMAGE_SKILL_REFRESH_ACTION,
  isImageSkillRefreshAction,
  isGenericImageSkillConfirmationField,
  isImageSkillPlanningStartRequest,
  isImageSkillRecognitionRetryRequest,
  protectImageSkillConversationPhase,
  resolveImageSkillConversationPhase,
  shouldAutoGenerateImageSkillPlan,
  shouldOfferImageSkillPlanningAction,
  shouldSendImageSkillReferenceImages,
  stripTransientImageSkillAssistantCommands,
} from './imageSkillConversationFlow';

describe('image Skill conversation flow', () => {
  it('does not expose a raw browser fetch error to operators', () => {
    expect(humanizeImageSkillAssistantFailure('Failed to fetch'))
      .toContain('当前语言模型服务暂时无法连接');
  });

  it('uses an order-independent reference signature', () => {
    expect(imageSkillReferenceSignature(['b', 'a', 'a'])).toBe('a|b');
  });

  it('recognizes planning actions without treating ordinary confirmations as planning', () => {
    expect(isImageSkillPlanningStartRequest('进入10屏策划')).toBe(true);
    expect(isImageSkillPlanningStartRequest('重新整理10屏方案')).toBe(true);
    expect(isImageSkillPlanningStartRequest('完整执行当前 Skill')).toBe(true);
    expect(isImageSkillPlanningStartRequest('完整执行当前 Skill，整理完整视觉方案并生图')).toBe(true);
    expect(isImageSkillPlanningStartRequest('美国 + Amazon US')).toBe(false);
    expect(isImageSkillPlanningStartRequest('按当前图片可见信息继续')).toBe(false);
  });

  it('recognizes only explicit re-recognition requests', () => {
    expect(isImageSkillRecognitionRetryRequest('重新识别图片')).toBe(true);
    expect(isImageSkillRecognitionRetryRequest('重新整理10屏方案')).toBe(false);
    expect(isImageSkillRecognitionRetryRequest('进入10屏策划')).toBe(false);
  });

  it('keeps the workbench refresh action explicit and separate from ordinary planning text', () => {
    expect(isImageSkillRefreshAction(IMAGE_SKILL_REFRESH_ACTION)).toBe(true);
    expect(isImageSkillRefreshAction('start-planning')).toBe(false);
  });

  it('removes the legacy refresh command from the persisted operator brief', () => {
    expect(stripTransientImageSkillAssistantCommands([
      '淘宝投放，保持包装标签完整。',
      '请基于当前素材和全部对话，重新整理一组差异明确的可执行方案。',
    ].join('\n'))).toBe('淘宝投放，保持包装标签完整。');
  });

  it('offers a click-to-plan action after recognition without real missing fields', () => {
    expect(isGenericImageSkillConfirmationField('请补充当前 Skill 明确要求的必要信息')).toBe(true);
    expect(isGenericImageSkillConfirmationField('目标平台')).toBe(false);
    expect(shouldOfferImageSkillPlanningAction({
      freeGeneration: false,
      stage: 'needs-input',
      planningRequested: false,
      recognitionReady: true,
      missingFields: ['图片识别结果已确认'],
    })).toBe(true);
    expect(imageSkillPlanningActionLabel(10, '屏')).toBe('开始10屏策划并生图');
  });

  it('does not replace a real business question with the planning action', () => {
    expect(shouldOfferImageSkillPlanningAction({
      freeGeneration: false,
      stage: 'needs-input',
      planningRequested: false,
      recognitionReady: true,
      missingFields: ['目标国家/地区和电商平台'],
    })).toBe(false);
  });

  it('never replaces a re-confirmation turn with a planning action', () => {
    expect(shouldOfferImageSkillPlanningAction({
      freeGeneration: false,
      stage: 'needs-input',
      planningRequested: false,
      reconfirmationRequested: true,
      recognitionReady: true,
      missingFields: ['图片识别结果已确认'],
    })).toBe(false);
  });

  it('starts image generation only after a complete planning response', () => {
    expect(shouldAutoGenerateImageSkillPlan({
      planningRequested: true,
      completeReadyPlan: true,
      countMismatch: false,
      outputEnabled: true,
    })).toBe(true);
    expect(shouldAutoGenerateImageSkillPlan({
      planningRequested: true,
      completeReadyPlan: false,
      countMismatch: false,
      outputEnabled: true,
    })).toBe(false);
    expect(shouldAutoGenerateImageSkillPlan({
      planningRequested: false,
      completeReadyPlan: true,
      countMismatch: false,
      outputEnabled: true,
    })).toBe(false);
    expect(shouldAutoGenerateImageSkillPlan({
      planningRequested: true,
      refreshRequested: true,
      completeReadyPlan: true,
      countMismatch: false,
      outputEnabled: true,
    })).toBe(false);
  });

  it('keeps post-recognition phases from falling back implicitly', () => {
    expect(protectImageSkillConversationPhase('planning', 'confirming')).toBe('planning');
    expect(protectImageSkillConversationPhase('ready', 'recognizing')).toBe('ready');
    expect(protectImageSkillConversationPhase('ready', 'recognizing', true)).toBe('recognizing');
  });

  it('restores legacy conversations and current recognition safely', () => {
    const conversation = {
      id: 'conversation-1',
      recognitionAssetSignature: 'asset-1',
      recognitionCompletedAt: '2026-08-11T00:00:00.000Z',
      messages: [{
        id: 'message-1',
        role: 'assistant' as const,
        content: '图片识别完成',
        createdAt: '2026-08-11T00:00:00.000Z',
        status: 'needs-input' as const,
        findings: ['蓝色杯子'],
      }],
      updatedAt: '2026-08-11T00:00:00.000Z',
    };
    expect(resolveImageSkillConversationPhase({ conversation })).toBe('confirming');
    expect(hasCurrentImageSkillRecognition(conversation, 'asset-1')).toBe(true);
    expect(hasCurrentImageSkillRecognition(conversation, 'asset-2')).toBe(false);
  });

  it('uploads references only when vision is actually needed', () => {
    const base = {
      hasReferenceAssets: true,
      freeGeneration: false,
      recognitionIsCurrent: true,
      recognitionRetryRequested: false,
      referenceContextChanged: false,
    };

    expect(shouldSendImageSkillReferenceImages(base)).toBe(false);
    expect(shouldSendImageSkillReferenceImages({ ...base, recognitionIsCurrent: false })).toBe(true);
    expect(shouldSendImageSkillReferenceImages({ ...base, recognitionRetryRequested: true })).toBe(true);
    expect(shouldSendImageSkillReferenceImages({ ...base, referenceContextChanged: true })).toBe(true);
    expect(shouldSendImageSkillReferenceImages({ ...base, freeGeneration: true })).toBe(true);
    expect(shouldSendImageSkillReferenceImages({ ...base, hasReferenceAssets: false })).toBe(false);
  });

  it('restores a successful legacy vision turn even without a structured recognition card', () => {
    const conversation = {
      id: 'conversation-legacy',
      messages: [
        {
          id: 'user-1',
          role: 'user' as const,
          content: '请识别这张图',
          createdAt: '2026-08-11T00:00:00.000Z',
          assetIds: ['asset-1'],
        },
        {
          id: 'assistant-1',
          role: 'assistant' as const,
          content: '已识别，请确认容量。',
          createdAt: '2026-08-11T00:00:01.000Z',
          status: 'needs-input' as const,
        },
      ],
      updatedAt: '2026-08-11T00:00:01.000Z',
    };

    expect(hasSuccessfulImageSkillVisionExchange(conversation, 'asset-1')).toBe(true);
    expect(hasSuccessfulImageSkillVisionExchange(conversation, 'asset-2')).toBe(false);
  });

  it('turns upstream file throttling into an operator-facing message', () => {
    expect(humanizeImageSkillAssistantFailure(
      '/backend-api/files failed: status=429, body={"detail":{"code":"throttled","message":"你已达到文件上传上限"}}',
    )).toContain('参考图上传服务已达到频率上限');
    expect(humanizeImageSkillAssistantFailure('connection failed')).toBe('connection failed');
  });
});
