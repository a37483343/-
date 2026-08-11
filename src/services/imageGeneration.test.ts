import { describe, expect, it, vi } from 'vitest';
import type { ImageProviderConfig } from '../types';
import { generateImage } from './imageGeneration';

describe('generateImage reference routing', () => {
  it('never falls back to a text-only image endpoint after a reference-image chat route fails', async () => {
    const provider: ImageProviderConfig = {
      id: 'openai-compatible-image',
      label: 'OpenAI-compatible image gateway',
      type: 'openai',
      baseUrl: 'https://example.test/v1',
      apiKey: 'test-key',
      model: 'gemini-3-pro-image-preview',
      modelList: ['gemini-3-pro-image-preview'],
    };
    const fetchMock = vi.fn(async (
      _input: RequestInfo | URL,
      _init?: RequestInit,
    ) => new Response(JSON.stringify({
      error: { message: 'model not found' },
    }), {
      status: 404,
      headers: { 'Content-Type': 'application/json' },
    }));
    vi.stubGlobal('window', {
      setTimeout: globalThis.setTimeout,
      clearTimeout: globalThis.clearTimeout,
      location: {
        hostname: 'example.test',
        origin: 'https://example.test',
      },
    });
    vi.stubGlobal('fetch', fetchMock);

    try {
      const result = await generateImage(provider, {
        prompt: 'Create a product cover from the attached cup.',
        model: provider.model,
        aspectRatio: '3:4',
        imageSize: '1K',
        referenceImages: [{
          name: 'cup.png',
          mimeType: 'image/png',
          dataUrl: 'data:image/png;base64,dGVzdA==',
        }],
      });

      expect(result.ok).toBe(false);
      expect(result.error).toContain('refused to retry without the reference images');
      expect(fetchMock).toHaveBeenCalled();
      expect(fetchMock.mock.calls.every(([url]) => String(url).includes('/chat/completions'))).toBe(true);
      expect(fetchMock.mock.calls.every(([, init]) => String(init?.body).includes('data:image/png;base64,dGVzdA=='))).toBe(true);
      expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/images/generations'))).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
