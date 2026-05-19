import { generateGeminiImage } from './llm';
import type { GenerateImageInput, GenerateImageResult } from './llm';
import type { ImageProviderConfig } from '../types';

function normalizeBaseUrl(baseUrl: string) {
  return baseUrl.trim().replace(/\/+$/, '');
}

function sizeForAspectRatio(aspectRatio = '16:9') {
  if (aspectRatio === '1:1') {
    return '1024x1024';
  }
  if (aspectRatio === '9:16') {
    return '1024x1792';
  }
  return '1792x1024';
}

async function generateCustomImage(input: GenerateImageInput): Promise<GenerateImageResult> {
  if (!input.apiKey.trim()) {
    return { ok: false, error: 'Custom image API Key is required.' };
  }

  if (!input.baseUrl.trim()) {
    return { ok: false, error: 'Custom image Base URL is required.' };
  }

  if (!input.prompt.trim()) {
    return { ok: false, error: 'Image prompt is required.' };
  }

  if (input.referenceImages?.length) {
    return {
      ok: false,
      error: '当前自定义图片接口按 OpenAI-compatible /images/generations 处理，未声明图生图能力。请移除参考图连线，或改用支持参考图输入的 Gemini 图片模型。',
    };
  }

  try {
    const response = await fetch(`${normalizeBaseUrl(input.baseUrl)}/images/generations`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${input.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: input.model || 'gpt-image-1',
        prompt: input.prompt,
        n: input.count ?? 1,
        size: sizeForAspectRatio(input.aspectRatio),
      }),
    });
    const payload = await response.json();

    if (!response.ok) {
      return {
        ok: false,
        error: payload?.error?.message ?? `Request failed with ${response.status}`,
        raw: payload,
      };
    }

    const images = (Array.isArray(payload?.data) ? payload.data : [])
      .map((item: { b64_json?: string; url?: string }) => {
        if (item.b64_json) {
          return { dataUrl: `data:image/png;base64,${item.b64_json}`, mimeType: 'image/png' };
        }
        if (item.url) {
          return { dataUrl: item.url, mimeType: 'image/png' };
        }
        return undefined;
      })
      .filter(Boolean) as Array<{ dataUrl: string; mimeType: string }>;

    if (!images.length) {
      return { ok: false, error: 'Custom image response did not include image data.', raw: payload };
    }

    return {
      ok: true,
      imageDataUrl: images[0].dataUrl,
      mimeType: images[0].mimeType,
      images,
      raw: payload,
    };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Unknown custom image request error.',
    };
  }
}

export async function generateImage(provider: ImageProviderConfig, input: Omit<GenerateImageInput, 'baseUrl' | 'apiKey'>) {
  const request = {
    ...input,
    baseUrl: provider.baseUrl,
    apiKey: provider.apiKey,
    model: input.model || provider.model,
  };

  if (provider.type === 'gemini') {
    return generateGeminiImage(request);
  }

  return generateCustomImage(request);
}
