import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  callOpenAICompatible,
  extractOpenAICompatibleErrorMessage,
  normalizeOpenAICompatibleTransportError,
} from './openaiCompatible';

afterEach(() => {
  vi.unstubAllGlobals();
});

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

describe('normalizeOpenAICompatibleTransportError', () => {
  it('turns browser fetch failures into an actionable message', () => {
    expect(normalizeOpenAICompatibleTransportError(new TypeError('Failed to fetch')))
      .toContain('无法连接到当前语言模型服务');
  });
});

describe('callOpenAICompatible parameter negotiation', () => {
  it('retries with max_completion_tokens when the gateway rejects max_tokens', async () => {
    const requestBodies: Array<Record<string, unknown>> = [];
    const responses = [
      new Response(JSON.stringify({
        error: { message: "Unsupported parameter: 'max_tokens'. Use 'max_completion_tokens' instead." },
      }), { status: 400, headers: { 'content-type': 'application/json' } }),
      new Response(JSON.stringify({
        choices: [{ message: { content: 'ok' } }],
      }), { status: 200, headers: { 'content-type': 'application/json' } }),
    ];
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
      requestBodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      return responses.shift()!;
    }));

    const result = await callOpenAICompatible({
      provider: 'openai-compatible',
      baseUrl: 'https://vision.example/v1',
      apiKey: 'secret',
      model: 'vision-model',
      messages: [{ role: 'user', content: 'analyze' }],
      maxTokens: 3500,
    });

    expect(result).toMatchObject({ ok: true, content: 'ok' });
    expect(requestBodies[0]).toMatchObject({ max_tokens: 3500 });
    expect(requestBodies[1]).toMatchObject({ max_completion_tokens: 3500 });
    expect(requestBodies[1]).not.toHaveProperty('max_tokens');
  });
});
