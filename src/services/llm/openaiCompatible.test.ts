import { describe, expect, it } from 'vitest';
import { extractOpenAICompatibleErrorMessage } from './openaiCompatible';

describe('extractOpenAICompatibleErrorMessage', () => {
  it('preserves string errors returned by the business server', () => {
    expect(extractOpenAICompatibleErrorMessage(
      { error: '平台 AI 服务当前未完成配置。' },
      'Request failed with 400',
    )).toBe('平台 AI 服务当前未完成配置。');
  });

  it('supports OpenAI-style nested error messages', () => {
    expect(extractOpenAICompatibleErrorMessage(
      { error: { message: 'Model is unavailable.' } },
      'Request failed with 400',
    )).toBe('Model is unavailable.');
  });

  it('falls back when the response does not include a useful message', () => {
    expect(extractOpenAICompatibleErrorMessage({}, 'Request failed with 400'))
      .toBe('Request failed with 400');
  });
});
