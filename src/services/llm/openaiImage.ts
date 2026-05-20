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
      error: 'GPT Image 2 text-to-image generation does not support reference images in this app yet.',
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
