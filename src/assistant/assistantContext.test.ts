import { describe, expect, it } from 'vitest';
import {
  assistantRuntimeModelLabel,
  buildAssistantRuntimeSystemPrompt,
  extractAssistantResponseModel,
} from './assistantContext';

describe('assistant runtime model context', () => {
  it('uses the latest configured model as the identity source of truth', () => {
    const prompt = buildAssistantRuntimeSystemPrompt('基础助手规则', {
      profileName: '主语言模型',
      model: 'gpt-5.6',
    });

    expect(assistantRuntimeModelLabel({ profileName: '主语言模型', model: 'gpt-5.6' }))
      .toBe('gpt-5.6');
    expect(prompt).toContain('请求 model 参数是“gpt-5.6”');
    expect(prompt).toContain('不要根据训练知识或对话历史猜测其他型号');
  });

  it('does not expose the platform-managed placeholder as a real model name', () => {
    const provider = {
      profileName: '平台托管语言模型',
      model: 'platform-text-default',
    };
    const prompt = buildAssistantRuntimeSystemPrompt('基础助手规则', provider);

    expect(assistantRuntimeModelLabel(provider)).toBe('平台托管模型');
    expect(prompt).toContain('由平台托管和调度');
    expect(prompt).not.toContain('platform-text-default');
  });

  it('keeps the original prompt when no provider is configured', () => {
    expect(buildAssistantRuntimeSystemPrompt('基础助手规则')).toBe('基础助手规则');
    expect(assistantRuntimeModelLabel()).toBe('未配置模型');
  });

  it('reads the upstream model identifier from regular and streaming responses', () => {
    expect(extractAssistantResponseModel({ model: 'gpt-5.6-2026-08-01' }))
      .toBe('gpt-5.6-2026-08-01');
    expect(extractAssistantResponseModel({
      stream: true,
      chunks: [{ model: 'gpt-5.6' }, { choices: [] }],
    })).toBe('gpt-5.6');
    expect(extractAssistantResponseModel({ candidates: [] })).toBeUndefined();
  });
});
