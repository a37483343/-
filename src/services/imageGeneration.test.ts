import { describe, expect, it, vi } from 'vitest';
import type { ImageProviderConfig } from '../types';
import { generateImage, generateImagesByCount } from './imageGeneration';

describe('generateImage reference routing', () => {
  it('uses the configured relay capability and Chat Image route for Nano Banana', async () => {
    const provider: ImageProviderConfig = {
      id: 'relay-image-provider',
      label: 'Relay image provider',
      type: 'openai',
      baseUrl: 'https://relay.example/v1',
      apiKey: 'test-key',
      model: 'nanobanana2',
      modelList: ['nanobanana2'],
      resolutionProfileId: 'relay-size-table-v1',
      resolutionCapabilities: {
        models: {
          nanobanana2: { protocol: 'openai-chat' },
        },
      },
    };
    const fetchMock = vi.fn(async (
      _input: RequestInfo | URL,
      _init?: RequestInit,
    ) => new Response(JSON.stringify({
      error: { message: 'upstream unavailable' },
    }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    }));
    vi.stubGlobal('window', {
      setTimeout: globalThis.setTimeout,
      clearTimeout: globalThis.clearTimeout,
      location: {
        hostname: 'relay.example',
        origin: 'https://relay.example',
      },
      dispatchEvent: vi.fn(),
    });
    vi.stubGlobal('fetch', fetchMock);

    try {
      await generateImage(provider, {
        prompt: 'Generate a portrait product image.',
        model: provider.model,
        aspectRatio: '3:4',
        imageSize: '2K',
      });

      expect(fetchMock).toHaveBeenCalled();
      const [url, init] = fetchMock.mock.calls[0];
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      expect(String(url)).toContain('/chat/completions');
      expect(body.model).toBe('nanobanana2');
      expect(body.image_size ?? (body.extra_body as Record<string, unknown> | undefined)).toBeDefined();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('keeps the canonical model id for platform-managed image requests', async () => {
    const provider: ImageProviderConfig = {
      id: 'platform-managed-image',
      label: 'Platform managed image',
      type: 'openai',
      baseUrl: '/api/managed/v1',
      apiKey: 'managed-by-platform',
      model: 'gpt-image-2',
      modelList: ['gpt-image-2'],
    };
    const fetchMock = vi.fn(async (
      _input: RequestInfo | URL,
      _init?: RequestInit,
    ) => new Response(JSON.stringify({
      error: { message: 'upstream unavailable' },
    }), {
      status: 502,
      headers: { 'Content-Type': 'application/json' },
    }));
    vi.stubGlobal('window', {
      setTimeout: globalThis.setTimeout,
      clearTimeout: globalThis.clearTimeout,
      location: {
        hostname: '127.0.0.1',
        origin: 'http://127.0.0.1:5175',
      },
      dispatchEvent: vi.fn(),
    });
    vi.stubGlobal('fetch', fetchMock);

    try {
      await generateImage(provider, {
        prompt: 'Keep the referenced product unchanged.',
        model: 'gpt-image-2',
        aspectRatio: '3:4',
        imageSize: '4K',
        referenceImages: [{
          name: 'product.png',
          mimeType: 'image/png',
          dataUrl: 'data:image/png;base64,dGVzdA==',
        }],
      });

      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [url, init] = fetchMock.mock.calls[0];
      expect(String(url)).toContain('/images/edits');
      expect(init?.body).toBeInstanceOf(FormData);
      expect((init?.body as FormData).get('model')).toBe('gpt-image-2');
      expect((init?.body as FormData).get('size')).toBe('auto');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('never falls back to a text-only image endpoint after a reference-image chat route fails', async () => {
    const provider: ImageProviderConfig = {
      id: 'openai-compatible-image',
      label: 'OpenAI-compatible image gateway',
      type: 'openai',
      baseUrl: 'https://example.test/v1',
      apiKey: 'test-key',
      model: 'gemini-3-pro-image-preview',
      modelList: ['gemini-3-pro-image-preview'],
      resolutionCapabilities: {
        models: {
          'gemini-3-pro-image-preview': { protocol: 'openai-chat' },
        },
      },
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

  it('does not send a request when the planned reference count cannot be read', async () => {
    const provider: ImageProviderConfig = {
      id: 'reference-contract-provider',
      label: 'Reference contract provider',
      type: 'openai',
      baseUrl: 'https://example.test/v1',
      apiKey: 'test-key',
      model: 'gemini-3.1-flash-image',
      modelList: ['gemini-3.1-flash-image'],
      resolutionCapabilities: {
        models: {
          'gemini-3.1-flash-image': { protocol: 'openai-chat' },
        },
      },
    };
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    try {
      const result = await generateImage(provider, {
        prompt: 'Keep the product unchanged.',
        model: provider.model,
        plannedReferenceImageCount: 2,
        referenceImages: [{
          name: 'product.png',
          mimeType: 'image/png',
          dataUrl: 'data:image/png;base64,PRODUCT',
        }],
      });

      expect(result.ok).toBe(false);
      expect(result.error).toContain('planned 2, but only 1 could be read');
      expect(result.sentReferenceImageCount).toBe(0);
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('returns a managed Gemini proxy URL without waiting for image decoding', async () => {
    const provider: ImageProviderConfig = {
      id: 'platform-managed-image',
      label: 'Platform managed image',
      type: 'openai',
      baseUrl: '/api/managed/v1',
      apiKey: 'managed-by-platform',
      model: 'nanobanana2',
      modelList: ['nanobanana2'],
      resolutionCapabilities: {
        models: {
          nanobanana2: { protocol: 'openai-chat' },
        },
      },
    };
    const remoteUrl = 'https://cdn.example.test/generated.png';
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({
      choices: [{ message: { content: [{ type: 'image_url', image_url: { url: remoteUrl } }] } }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    class UnexpectedImageDecode {
      constructor() {
        throw new Error('Managed proxy pixels must not be decoded before task completion.');
      }
    }
    vi.stubGlobal('window', {
      setTimeout: globalThis.setTimeout,
      clearTimeout: globalThis.clearTimeout,
      Image: UnexpectedImageDecode,
      location: { hostname: '127.0.0.1', origin: 'http://127.0.0.1:5175' },
      dispatchEvent: vi.fn(),
    });
    vi.stubGlobal('fetch', fetchMock);

    try {
      const result = await generateImage(provider, {
        prompt: 'Keep the attached product unchanged.',
        model: provider.model,
        plannedReferenceImageCount: 1,
        referenceImages: [{
          name: 'product.png',
          mimeType: 'image/png',
          dataUrl: 'data:image/png;base64,PRODUCT',
        }],
      });

      expect(result.ok).toBe(true);
      expect(result.requestRoute).toBe('openai-compatible-chat');
      expect(result.sentReferenceImageCount).toBe(1);
      expect(result.imageDataUrl).toBe(`/api/managed/image-proxy?url=${encodeURIComponent(remoteUrl)}`);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('retries a transient Failed to fetch before marking the image generation failed', async () => {
    const provider: ImageProviderConfig = {
      id: 'openai-compatible-image',
      label: 'OpenAI-compatible image gateway',
      type: 'openai',
      baseUrl: 'https://example.test/v1',
      apiKey: 'test-key',
      model: 'nanobanana2',
      modelList: ['nanobanana2'],
      resolutionCapabilities: {
        models: {
          nanobanana2: { protocol: 'openai-chat' },
        },
      },
    };
    let attempts = 0;
    const imageDataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    const fetchMock = vi.fn(async (
      _input: RequestInfo | URL,
      _init?: RequestInit,
    ) => {
      attempts += 1;
      if (attempts === 1) {
        throw new TypeError('Failed to fetch');
      }
      return new Response(JSON.stringify({
        choices: [{ message: { content: imageDataUrl } }],
      }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    vi.stubGlobal('window', {
      setTimeout: globalThis.setTimeout,
      clearTimeout: globalThis.clearTimeout,
      location: {
        hostname: 'example.test',
        origin: 'https://example.test',
      },
      dispatchEvent: vi.fn(),
    });
    vi.stubGlobal('fetch', fetchMock);

    try {
      const result = await generateImagesByCount(provider, {
        prompt: 'Create a portrait product image.',
        model: provider.model,
        aspectRatio: 'auto',
        imageSize: '2K',
        count: 1,
      });

      expect(result.ok).toBe(true);
      expect(attempts).toBeGreaterThanOrEqual(2);
      expect(result.imageDataUrl).toBe(imageDataUrl);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('accepts provider-native pixels when the requested ratio is preserved', async () => {
    const provider: ImageProviderConfig = {
      id: 'adaptive-relay-image-provider',
      label: 'Adaptive relay image provider',
      type: 'openai',
      baseUrl: 'https://example.test/v1',
      apiKey: 'test-key',
      model: 'gpt-image-2',
      modelList: ['gpt-image-2'],
      resolutionProfileId: 'relay-size-table-v1',
    };
    const imageDataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    class FakeImage {
      naturalWidth = 2885;
      naturalHeight = 3840;
      width = 2885;
      height = 3840;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_value: string) {
        queueMicrotask(() => this.onload?.());
      }
    }
    const fetchMock = vi.fn(async (
      _input: RequestInfo | URL,
      _init?: RequestInit,
    ) => new Response(JSON.stringify({
      data: [{ b64_json: imageDataUrl.replace(/^data:image\/png;base64,/, '') }],
    }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }));
    vi.stubGlobal('window', {
      setTimeout: globalThis.setTimeout,
      clearTimeout: globalThis.clearTimeout,
      Image: FakeImage,
      location: { hostname: 'example.test', origin: 'https://example.test' },
    });
    vi.stubGlobal('fetch', fetchMock);

    try {
      const result = await generateImage(provider, {
        prompt: 'Create a portrait product image.',
        model: provider.model,
        aspectRatio: '3:4',
        imageSize: '4K',
      });

      expect(result.ok).toBe(true);
      expect(result.width).toBe(2885);
      expect(result.height).toBe(3840);
      expect(result.resolutionWarning).toBeUndefined();
      const body = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body)) as Record<string, unknown>;
      expect(body.size).toBe('auto');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('keeps a materially wrong ratio as a warning instead of deleting the image', async () => {
    const provider: ImageProviderConfig = {
      id: 'adaptive-warning-provider',
      label: 'Adaptive warning provider',
      type: 'openai',
      baseUrl: 'https://example.test/v1',
      apiKey: 'test-key',
      model: 'gpt-image-2',
      modelList: ['gpt-image-2'],
      resolutionProfileId: 'relay-size-table-v1',
    };
    class FakeImage {
      naturalWidth = 1000;
      naturalHeight = 1000;
      width = 1000;
      height = 1000;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_value: string) {
        queueMicrotask(() => this.onload?.());
      }
    }
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({
      data: [{ b64_json: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=' }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    vi.stubGlobal('window', {
      setTimeout: globalThis.setTimeout,
      clearTimeout: globalThis.clearTimeout,
      Image: FakeImage,
      location: { hostname: 'example.test', origin: 'https://example.test' },
    });
    vi.stubGlobal('fetch', fetchMock);

    try {
      const result = await generateImage(provider, {
        prompt: 'Create a square image.',
        model: provider.model,
        aspectRatio: '3:4',
        imageSize: '2K',
      });

      expect(result.ok).toBe(true);
      expect(result.resolutionWarning).toContain('3:4');
      expect(result.error).toBeUndefined();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('retries once without the size field when an adaptive relay rejects size:auto', async () => {
    const provider: ImageProviderConfig = {
      id: 'size-fallback-provider',
      label: 'Size fallback provider',
      type: 'openai',
      baseUrl: 'https://example.test/v1',
      apiKey: 'test-key',
      model: 'gpt-image-2',
      modelList: ['gpt-image-2'],
      resolutionProfileId: 'relay-size-table-v1',
    };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { message: 'invalid size parameter' } }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        data: [{ b64_json: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=' }],
      }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    vi.stubGlobal('window', {
      setTimeout: globalThis.setTimeout,
      clearTimeout: globalThis.clearTimeout,
      location: { hostname: 'example.test', origin: 'https://example.test' },
    });
    vi.stubGlobal('fetch', fetchMock);

    try {
      const result = await generateImage(provider, {
        prompt: 'Create an adaptive image.',
        model: provider.model,
        aspectRatio: '4:3',
        imageSize: '4K',
      });

      expect(result.ok).toBe(true);
      expect(fetchMock).toHaveBeenCalledTimes(2);
      const firstBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body)) as Record<string, unknown>;
      const secondBody = JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body)) as Record<string, unknown>;
      expect(firstBody.size).toBe('auto');
      expect(secondBody.size).toBeUndefined();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
