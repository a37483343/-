import type { GenerateImageInput, GenerateImageResult } from './types';

interface OpenAIImagePayload {
  data?: Array<{
    b64_json?: string;
    url?: string;
    revised_prompt?: string;
  }>;
  error?: {
    message?: string;
  };
  message?: string;
}

interface OpenAIChatImagePayload {
  choices?: Array<{
    message?: unknown;
  }>;
  error?: {
    message?: string;
  };
  message?: string;
}

type NormalizedImage = {
  dataUrl: string;
  mimeType: string;
};

function normalizeBaseUrl(baseUrl: string) {
  return baseUrl.trim().replace(/\/+$/, '');
}

function resolveImagesUrl(baseUrl: string) {
  const normalized = normalizeBaseUrl(baseUrl || 'https://api.openai.com/v1');
  if (normalized.endsWith('/images/generations')) {
    return normalized;
  }
  return `${normalized}/images/generations`;
}

function resolveChatCompletionsUrl(baseUrl: string) {
  const normalized = normalizeBaseUrl(baseUrl || 'https://api.openai.com/v1');
  if (normalized.endsWith('/chat/completions')) {
    return normalized;
  }
  return `${normalized}/chat/completions`;
}

function extractErrorMessage(payload: unknown, fallback: string) {
  if (payload && typeof payload === 'object') {
    const maybeError = 'error' in payload ? payload.error : undefined;
    if (maybeError && typeof maybeError === 'object' && 'message' in maybeError) {
      return String(maybeError.message);
    }
    if ('message' in payload) {
      return String(payload.message);
    }
  }
  return fallback;
}

function shouldRetryWithoutImageOptions(errorMessage?: string) {
  if (!errorMessage) {
    return false;
  }

  return /(unknown|unrecognized|unsupported|extra|invalid|image_config|imageConfig|aspect_ratio|image_size|modalities|response_modalities)/i.test(errorMessage);
}

function createTimeoutSignal(timeoutMs = 90000) {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);
  return { signal: controller.signal, timeoutId };
}

function sizeForAspectRatio(aspectRatio?: GenerateImageInput['aspectRatio']) {
  if (!aspectRatio) {
    return 'auto';
  }

  const [width = 1, height = 1] = aspectRatio.split(':').map((part) => Number(part) || 1);
  if (width === height) {
    return '1024x1024';
  }
  return width > height ? '1536x1024' : '1024x1536';
}

function normalizeCount(count?: number) {
  return Math.min(Math.max(Math.round(count ?? 1), 1), 4);
}

function createImageGenerationInstruction(input: GenerateImageInput) {
  const settings = [
    `Output resolution: ${input.imageSize ?? '2K'}.`,
    `Aspect ratio: ${input.aspectRatio ?? '16:9'}.`,
    'Return the generated image in the response.',
  ].join('\n');

  return `${input.prompt.trim()}\n\n[Image generation settings]\n${settings}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function dataUrlMimeType(dataUrl: string) {
  return dataUrl.match(/^data:([^;,]+);base64,/)?.[1] ?? 'image/png';
}

function normalizeImageUrl(value: string): NormalizedImage | undefined {
  const clean = value.trim();
  if (!clean) {
    return undefined;
  }

  const dataUrl = clean.match(/data:image\/[a-z0-9.+-]+;base64,[a-z0-9+/=_-]+/i)?.[0];
  if (dataUrl) {
    return { dataUrl, mimeType: dataUrlMimeType(dataUrl) };
  }

  const markdownUrl = clean.match(/!\[[^\]]*\]\(([^)]+)\)/)?.[1]?.trim();
  if (markdownUrl) {
    return normalizeImageUrl(markdownUrl);
  }

  if (/^https?:\/\//i.test(clean)) {
    return { dataUrl: clean, mimeType: 'image/png' };
  }

  return undefined;
}

function collectImages(value: unknown, images: NormalizedImage[] = [], depth = 0): NormalizedImage[] {
  if (depth > 6 || images.length >= 4) {
    return images;
  }

  if (typeof value === 'string') {
    const image = normalizeImageUrl(value);
    if (image) {
      images.push(image);
    }
    return images;
  }

  if (Array.isArray(value)) {
    value.forEach((item) => collectImages(item, images, depth + 1));
    return images;
  }

  if (!isRecord(value)) {
    return images;
  }

  const mimeType = typeof value.mimeType === 'string'
    ? value.mimeType
    : typeof value.mime_type === 'string'
      ? value.mime_type
      : 'image/png';
  if (typeof value.b64_json === 'string') {
    images.push({ dataUrl: `data:${mimeType};base64,${value.b64_json}`, mimeType });
  }
  if (typeof value.data === 'string' && /^image\//i.test(mimeType)) {
    const dataUrl = value.data.startsWith('data:')
      ? value.data
      : `data:${mimeType};base64,${value.data}`;
    images.push({ dataUrl, mimeType: dataUrlMimeType(dataUrl) });
  }
  if (typeof value.url === 'string') {
    collectImages(value.url, images, depth + 1);
  }
  if (typeof value.image_url === 'string') {
    collectImages(value.image_url, images, depth + 1);
  }

  ['content', 'message', 'image', 'image_url', 'images', 'data'].forEach((key) => {
    if (key in value) {
      collectImages(value[key], images, depth + 1);
    }
  });

  return images;
}

export async function generateOpenAIImage(input: GenerateImageInput): Promise<GenerateImageResult> {
  if (!input.baseUrl.trim()) {
    return { ok: false, error: 'OpenAI image Base URL is required.' };
  }

  if (!input.apiKey.trim()) {
    return { ok: false, error: 'OpenAI API Key is required.' };
  }

  if (!input.prompt.trim()) {
    return { ok: false, error: 'Image prompt is required.' };
  }

  if (input.referenceImages?.length) {
    return {
      ok: false,
      error: 'OpenAI-compatible image generation does not support reference images in this app yet.',
    };
  }

  const model = input.model?.trim() || 'gpt-image-2';

  try {
    const { signal, timeoutId } = createTimeoutSignal();
    const response = await fetch(resolveImagesUrl(input.baseUrl), {
      method: 'POST',
      signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${input.apiKey}`,
      },
      body: JSON.stringify({
        model,
        prompt: input.prompt,
        size: sizeForAspectRatio(input.aspectRatio),
        n: normalizeCount(input.count),
      }),
    });
    window.clearTimeout(timeoutId);

    const text = await response.text();
    const payload = (text ? JSON.parse(text) : {}) as OpenAIImagePayload;

    if (!response.ok) {
      return {
        ok: false,
        error: extractErrorMessage(payload, `Request failed with ${response.status}`),
        raw: payload,
      };
    }

    const images = (payload.data ?? [])
      .map((image) => {
        if (image.b64_json) {
          return {
            dataUrl: `data:image/png;base64,${image.b64_json}`,
            mimeType: 'image/png',
          };
        }
        if (image.url) {
          return {
            dataUrl: image.url,
            mimeType: 'image/png',
          };
        }
        return undefined;
      })
      .filter(Boolean) as Array<{ dataUrl: string; mimeType: string }>;

    if (!images.length) {
      return {
        ok: false,
        error: 'OpenAI image response did not include image data.',
        raw: payload,
      };
    }

    return {
      ok: true,
      imageDataUrl: images[0].dataUrl,
      images,
      mimeType: images[0].mimeType,
      text: payload.data?.map((image) => image.revised_prompt).filter(Boolean).join('\n\n'),
      raw: payload,
    };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error && error.name === 'AbortError'
        ? 'Request timed out. The OpenAI image API did not return an image in time.'
        : error instanceof Error ? error.message : 'Unknown image generation error.',
    };
  }
}

export async function generateOpenAIChatImage(input: GenerateImageInput): Promise<GenerateImageResult> {
  if (!input.baseUrl.trim()) {
    return { ok: false, error: 'OpenAI-compatible Base URL is required.' };
  }

  if (!input.apiKey.trim()) {
    return { ok: false, error: 'OpenAI-compatible API Key is required.' };
  }

  if (!input.prompt.trim()) {
    return { ok: false, error: 'Image prompt is required.' };
  }

  const model = input.model?.trim() || 'gemini-3-pro-image-preview';
  const prompt = createImageGenerationInstruction(input);
  const content = input.referenceImages?.length
    ? [
        { type: 'text', text: prompt },
        ...input.referenceImages.map((image) => ({
          type: 'image_url',
          image_url: { url: image.dataUrl },
        })),
      ]
    : prompt;
  const aspectRatio = input.aspectRatio ?? '16:9';
  const imageSize = input.imageSize ?? '2K';

  try {
    const { signal, timeoutId } = createTimeoutSignal(input.imageSize === '4K' ? 180000 : 90000);
    const url = resolveChatCompletionsUrl(input.baseUrl);
    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${input.apiKey}`,
    };
    const baseBody = {
      model,
      messages: [{ role: 'user', content }],
      stream: false,
    };
    const bodyWithImageOptions = {
      ...baseBody,
      modalities: ['text', 'image'],
      response_modalities: ['text', 'image'],
      image_config: {
        aspect_ratio: aspectRatio,
        image_size: imageSize,
      },
      imageConfig: {
        aspectRatio,
        imageSize,
      },
      aspect_ratio: aspectRatio,
      image_size: imageSize,
    };
    let response = await fetch(url, {
      method: 'POST',
      signal,
      headers,
      body: JSON.stringify(bodyWithImageOptions),
    });
    let text = await response.text();
    let payload: OpenAIChatImagePayload | Record<string, never> = {};
    try {
      payload = text ? JSON.parse(text) as OpenAIChatImagePayload : {};
    } catch {
      payload = {};
    }

    if (!response.ok && shouldRetryWithoutImageOptions(extractErrorMessage(payload, ''))) {
      response = await fetch(url, {
        method: 'POST',
        signal,
        headers,
        body: JSON.stringify({
          ...baseBody,
          messages: [{ role: 'user', content }],
        }),
      });
      text = await response.text();
      try {
        payload = text ? JSON.parse(text) as OpenAIChatImagePayload : {};
      } catch {
        payload = {};
      }
    }
    window.clearTimeout(timeoutId);

    if (!response.ok) {
      return {
        ok: false,
        error: extractErrorMessage(payload, `Request failed with ${response.status}`),
        raw: payload,
      };
    }

    const message = payload.choices?.[0]?.message;
    const messageImages = collectImages(message);
    const images = messageImages.length ? messageImages : collectImages(payload);
    if (!images.length) {
      return {
        ok: false,
        error: 'OpenAI-compatible chat response did not include image data.',
        raw: payload,
      };
    }

    return {
      ok: true,
      imageDataUrl: images[0].dataUrl,
      images,
      mimeType: images[0].mimeType,
      raw: payload,
    };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error && error.name === 'AbortError'
        ? 'Request timed out. The OpenAI-compatible chat image API did not return an image in time.'
        : error instanceof Error ? error.message : 'Unknown image generation error.',
    };
  }
}
