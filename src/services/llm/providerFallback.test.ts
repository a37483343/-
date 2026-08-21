import { describe, expect, it, vi } from 'vitest';
import type { CallLLMInput, ProviderConfig } from './types';
import { callLLMWithProviderFallback, isRetryableTextTransportFailure } from './providerFallback';

const input: CallLLMInput = {
  provider: 'custom',
  baseUrl: 'https://custom.example/v1',
  apiKey: 'custom-key',
  model: 'custom-model',
  messages: [{ role: 'user', content: 'hello' }],
};

const managedProvider: ProviderConfig = {
  id: 'platform-managed-text',
  profileName: '平台托管语言模型',
  providerType: 'openai-compatible',
  baseUrl: '/api/managed/v1',
  apiKey: 'managed-by-platform',
  model: 'gpt-5.6',
  modelList: ['gpt-5.6'],
  status: 'success',
  officialUrl: '',
};

describe('text provider fallback', () => {
  it('recognizes browser transport failures', () => {
    expect(isRetryableTextTransportFailure({
      ok: false,
      error: '无法连接到语言模型服务。',
      raw: { kind: 'transport' },
    })).toBe(true);
  });

  it('falls back to the managed provider after a transport failure', async () => {
    const execute = vi.fn()
      .mockResolvedValueOnce({ ok: false, error: 'Failed to fetch', raw: { kind: 'transport' } })
      .mockResolvedValueOnce({ ok: true, content: '方案已生成' });

    const result = await callLLMWithProviderFallback(input, managedProvider, execute);

    expect(result).toEqual({ ok: true, content: '方案已生成' });
    expect(execute).toHaveBeenCalledTimes(2);
    expect(execute.mock.calls[1][0]).toMatchObject({
      provider: 'openai-compatible',
      baseUrl: '/api/managed/v1',
      model: 'gpt-5.6',
    });
  });

  it('does not hide API validation or authentication errors', async () => {
    const execute = vi.fn().mockResolvedValue({ ok: false, error: 'Invalid API key.' });

    const result = await callLLMWithProviderFallback(input, managedProvider, execute);

    expect(result).toEqual({ ok: false, error: 'Invalid API key.' });
    expect(execute).toHaveBeenCalledTimes(1);
  });
});
