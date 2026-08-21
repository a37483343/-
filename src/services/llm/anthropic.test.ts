import { afterEach, describe, expect, it, vi } from 'vitest';
import { callAnthropic } from './anthropic';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('callAnthropic vision messages', () => {
  it('sends image attachments as Anthropic base64 content blocks', async () => {
    let requestBody: Record<string, unknown> | undefined;
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
      requestBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return new Response(JSON.stringify({
        content: [{ type: 'text', text: '{"texts":[]}' }],
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }));

    const result = await callAnthropic({
      provider: 'anthropic',
      baseUrl: 'https://api.anthropic.com/v1',
      apiKey: 'secret',
      model: 'claude-vision',
      messages: [{
        role: 'user',
        content: 'Analyze this image.',
        images: [{
          name: 'source.png',
          mimeType: 'image/png',
          dataUrl: 'data:image/png;base64,AQID',
        }],
      }],
    });

    expect(result).toMatchObject({ ok: true, content: '{"texts":[]}' });
    expect(requestBody).toMatchObject({
      messages: [{
        role: 'user',
        content: [
          { type: 'text', text: 'Analyze this image.' },
          {
            type: 'image',
            source: { type: 'base64', media_type: 'image/png', data: 'AQID' },
          },
        ],
      }],
    });
  });
});
