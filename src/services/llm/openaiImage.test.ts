import { afterEach, describe, expect, it, vi } from 'vitest';
import { generateOpenAIChatImage, generateOpenAIImage } from './openaiImage';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('OpenAI image edit request diagnostics', () => {
  it('sends every managed Gemini reference through Chat Image and defers the result URL to the proxy', async () => {
    const remoteUrl = 'https://cdn.example.com/gemini/output.png?signature=temporary';
    const requestedUrls: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      requestedUrls.push(url);
      expect(url).toContain('/chat/completions');
      const body = JSON.parse(String(init?.body)) as {
        model: string;
        messages: Array<{ content: Array<{ type: string; image_url?: { url: string } }> }>;
      };
      expect(body.model).toBe('nanobanana2');
      expect(body.messages[0].content.slice(1).map((part) => part.image_url?.url)).toEqual([
        'data:image/png;base64,PRODUCT',
        'data:image/png;base64,STYLE',
      ]);
      return new Response(JSON.stringify({
        choices: [{ message: { content: [{ type: 'image_url', image_url: { url: remoteUrl } }] } }],
      }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }));

    const result = await generateOpenAIChatImage({
      baseUrl: '/api/managed/v1',
      apiKey: 'managed-by-platform',
      prompt: 'put the subject in a studio scene',
      model: 'nanobanana2',
      strictModel: true,
      referenceImages: [{
        name: 'source.png',
        mimeType: 'image/png',
        dataUrl: 'data:image/png;base64,PRODUCT',
      }, {
        name: 'style.png',
        mimeType: 'image/png',
        dataUrl: 'data:image/png;base64,STYLE',
      }],
    });

    expect(result.ok).toBe(true);
    expect(result.imageDataUrl).toBe(`/api/managed/image-proxy?url=${encodeURIComponent(remoteUrl)}`);
    expect(requestedUrls[0]).toContain('/chat/completions');
    expect(requestedUrls.some((url) => url.includes('/images/generations'))).toBe(false);
    expect(requestedUrls).toHaveLength(1);
  });

  it('downloads managed image URLs through the authenticated same-origin proxy', async () => {
    const remoteUrl = 'https://cdn.example.com/generated/output.png?signature=temporary';
    const requestedUrls: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      requestedUrls.push(url);
      if (url.includes('/images/generations')) {
        return new Response(JSON.stringify({ data: [{ url: remoteUrl }] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      expect(url).toBe(`/api/managed/image-proxy?url=${encodeURIComponent(remoteUrl)}`);
      return new Response(Uint8Array.from([137, 80, 78, 71]), {
        status: 200,
        headers: { 'Content-Type': 'image/png' },
      });
    }));

    const result = await generateOpenAIImage({
      baseUrl: '/api/managed/v1',
      apiKey: 'managed-by-platform',
      prompt: 'create a portrait',
      model: 'gpt-image-2',
      strictModel: true,
    });

    expect(result.ok).toBe(true);
    expect(result.imageDataUrl).toMatch(/^data:image\/png;base64,/);
    expect(requestedUrls).toHaveLength(2);
  });

  it('sends the provider 4K pixel size for a 3:4 GPT Image 2 request', async () => {
    const fetchMock = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      expect(body.model).toBe('gpt-image-2-4k');
      expect(body.size).toBe('2880x3840');
      return new Response(JSON.stringify({ error: { message: 'request inspected' } }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await generateOpenAIImage({
      baseUrl: 'https://example.com/v1',
      apiKey: 'test-key',
      prompt: 'create a portrait',
      model: 'gpt-image-2-4k',
      aspectRatio: '3:4',
      imageSize: '4K',
      strictModel: true,
    });

    expect(result.ok).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('aligns multipart filenames with MIME types and exposes the upstream 400 reason', async () => {
    const fetchMock = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const body = init?.body as FormData;
      const image = body.get('image') as File;
      const mask = body.get('mask') as File;

      expect(body.get('size')).toBe('auto');
      expect(image.type).toBe('image/webp');
      expect(image.name).toBe('source.webp');
      expect(mask.type).toBe('image/png');
      expect(mask.name).toBe('edit-mask.png');

      return new Response(JSON.stringify({ error: 'upstream edit route rejected the mask' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await generateOpenAIImage({
      baseUrl: 'https://example.com/v1',
      apiKey: 'test-key',
      prompt: 'repair the masked region',
      model: 'gpt-image-2',
      aspectRatio: 'auto',
      imageSize: '2K',
      referenceImages: [{
        name: 'source.png',
        mimeType: 'image/webp',
        dataUrl: 'data:image/webp;base64,AAAA',
      }],
      maskImage: {
        name: 'edit-mask.jpg',
        mimeType: 'image/png',
        dataUrl: 'data:image/png;base64,AAAA',
      },
    });

    expect(result.ok).toBe(false);
    expect(result.error).toContain('HTTP 400');
    expect(result.error).toContain('/images/edits');
    expect(result.error).toContain('upstream edit route rejected the mask');
  });

  it('keeps a non-JSON error body instead of collapsing it to a generic status', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>gateway route mismatch</html>', {
      status: 400,
      headers: { 'Content-Type': 'text/html' },
    })));

    const result = await generateOpenAIImage({
      baseUrl: 'https://example.com/v1',
      apiKey: 'test-key',
      prompt: 'repair',
      model: 'gpt-image-2',
      aspectRatio: 'auto',
      referenceImages: [{
        name: 'source.png',
        mimeType: 'image/png',
        dataUrl: 'data:image/png;base64,AAAA',
      }],
    });

    expect(result.error).toContain('gateway route mismatch');
  });

  it('retries the catalog base model when an edit gateway rejects a resolution alias with a bare 400', async () => {
    const requestedModels: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const body = init?.body as FormData;
      requestedModels.push(String(body.get('model')));
      if (requestedModels.length === 1) {
        return new Response('', { status: 400 });
      }
      return new Response(JSON.stringify({ data: [{ b64_json: 'AAAA' }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }));

    const result = await generateOpenAIImage({
      baseUrl: 'https://example.com/v1',
      apiKey: 'test-key',
      prompt: 'repair',
      model: 'gpt-image-2',
      imageSize: '2K',
      aspectRatio: 'auto',
      referenceImages: [{
        name: 'source.png',
        mimeType: 'image/png',
        dataUrl: 'data:image/png;base64,AAAA',
      }],
    });

    expect(result.ok).toBe(true);
    expect(requestedModels).toEqual(['gpt-image-2-2k', 'gpt-image-2']);
    expect(result.routedModel).toBe('gpt-image-2');
  });

  it('keeps one exact model id when strictModel is enabled', async () => {
    const requestedModels: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      requestedModels.push(String((init?.body as FormData).get('model')));
      return new Response(JSON.stringify({ error: { message: 'model unavailable' } }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }));

    const result = await generateOpenAIImage({
      baseUrl: 'https://example.com/v1',
      apiKey: 'test-key',
      prompt: 'repair',
      model: 'gpt-image-2',
      imageSize: '2K',
      aspectRatio: 'auto',
      strictModel: true,
      referenceImages: [{
        name: 'source.png',
        mimeType: 'image/png',
        dataUrl: 'data:image/png;base64,AAAA',
      }],
    });

    expect(result.ok).toBe(false);
    expect(requestedModels).toEqual(['gpt-image-2']);
    expect(result.routedModel).toBe('gpt-image-2');
  });
});
