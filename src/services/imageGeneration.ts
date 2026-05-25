import { generateGeminiImage, generateOpenAIChatImage, generateOpenAIImage } from './llm';
import type { GenerateImageInput, GenerateImageResult } from './llm';
import type { ImageProviderConfig } from '../types';

type AspectRatio = NonNullable<GenerateImageInput['aspectRatio']>;
type NormalizedImage = { dataUrl: string; mimeType: string; width?: number; height?: number };
const IMAGE_PROVIDER_TEST_PROMPT = 'Connectivity test image: a simple green check mark on a plain light background. No text.';

const GEMINI_IMAGE_DIMENSIONS: Record<AspectRatio, Record<NonNullable<GenerateImageInput['imageSize']>, { width: number; height: number }>> = {
  '1:1': {
    '1K': { width: 1024, height: 1024 },
    '2K': { width: 2048, height: 2048 },
    '4K': { width: 4096, height: 4096 },
  },
  '2:3': {
    '1K': { width: 832, height: 1248 },
    '2K': { width: 1664, height: 2496 },
    '4K': { width: 3328, height: 4992 },
  },
  '3:2': {
    '1K': { width: 1248, height: 832 },
    '2K': { width: 2496, height: 1664 },
    '4K': { width: 4992, height: 3328 },
  },
  '3:4': {
    '1K': { width: 896, height: 1184 },
    '2K': { width: 1792, height: 2368 },
    '4K': { width: 3584, height: 4736 },
  },
  '4:3': {
    '1K': { width: 1184, height: 896 },
    '2K': { width: 2368, height: 1792 },
    '4K': { width: 4736, height: 3584 },
  },
  '4:5': {
    '1K': { width: 896, height: 1152 },
    '2K': { width: 1792, height: 2304 },
    '4K': { width: 3584, height: 4608 },
  },
  '5:4': {
    '1K': { width: 1152, height: 896 },
    '2K': { width: 2304, height: 1792 },
    '4K': { width: 4608, height: 3584 },
  },
  '9:16': {
    '1K': { width: 768, height: 1376 },
    '2K': { width: 1536, height: 2752 },
    '4K': { width: 3072, height: 5504 },
  },
  '16:9': {
    '1K': { width: 1376, height: 768 },
    '2K': { width: 2752, height: 1536 },
    '4K': { width: 5504, height: 3072 },
  },
  '21:9': {
    '1K': { width: 1536, height: 640 },
    '2K': { width: 3072, height: 1280 },
    '4K': { width: 6144, height: 2560 },
  },
};

function dataUrlMimeType(dataUrl: string, fallback = 'image/png') {
  return dataUrl.match(/^data:([^;,]+);base64,/)?.[1] ?? fallback;
}

function normalizeGenerationCount(count?: number) {
  return Math.min(Math.max(Math.round(count ?? 1), 1), 4);
}

function imagesFromGenerationResult(result: GenerateImageResult): NormalizedImage[] {
  if (result.images?.length) {
    return result.images.map((image) => ({
      dataUrl: image.dataUrl,
      mimeType: image.mimeType ?? dataUrlMimeType(image.dataUrl),
      width: image.width,
      height: image.height,
    }));
  }

  if (!result.imageDataUrl) {
    return [];
  }

  return [{
    dataUrl: result.imageDataUrl,
    mimeType: result.mimeType ?? dataUrlMimeType(result.imageDataUrl),
    width: result.width,
    height: result.height,
  }];
}

function loadImage(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new window.Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Generated image could not be decoded for size validation.'));
    image.src = dataUrl;
  });
}

function canvasToDataUrl(canvas: HTMLCanvasElement, mimeType: string): Promise<string> {
  if (mimeType === 'image/jpeg' || mimeType === 'image/webp') {
    return Promise.resolve(canvas.toDataURL(mimeType, 0.95));
  }
  return Promise.resolve(canvas.toDataURL('image/png'));
}

async function enforceImageDimensions(
  image: { dataUrl: string; mimeType?: string },
  target: { width: number; height: number },
): Promise<NormalizedImage> {
  const fallbackMimeType = image.mimeType ?? dataUrlMimeType(image.dataUrl);
  if (!image.dataUrl.startsWith('data:image/')) {
    return { ...image, mimeType: fallbackMimeType };
  }

  const source = await loadImage(image.dataUrl);
  if (source.naturalWidth === target.width && source.naturalHeight === target.height) {
    return {
      ...image,
      mimeType: fallbackMimeType,
      width: source.naturalWidth,
      height: source.naturalHeight,
    };
  }

  const targetRatio = target.width / target.height;
  const sourceRatio = source.naturalWidth / source.naturalHeight;
  let cropWidth = source.naturalWidth;
  let cropHeight = source.naturalHeight;
  if (sourceRatio > targetRatio) {
    cropWidth = Math.round(source.naturalHeight * targetRatio);
  } else if (sourceRatio < targetRatio) {
    cropHeight = Math.round(source.naturalWidth / targetRatio);
  }

  const cropX = Math.max(0, Math.round((source.naturalWidth - cropWidth) / 2));
  const cropY = Math.max(0, Math.round((source.naturalHeight - cropHeight) / 2));
  const canvas = document.createElement('canvas');
  canvas.width = target.width;
  canvas.height = target.height;
  const context = canvas.getContext('2d');
  if (!context) {
    return {
      ...image,
      mimeType: fallbackMimeType,
      width: source.naturalWidth,
      height: source.naturalHeight,
    };
  }

  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(source, cropX, cropY, cropWidth, cropHeight, 0, 0, target.width, target.height);
  return {
    dataUrl: await canvasToDataUrl(canvas, fallbackMimeType),
    mimeType: fallbackMimeType === 'image/jpeg' || fallbackMimeType === 'image/webp' ? fallbackMimeType : 'image/png',
    width: target.width,
    height: target.height,
  };
}

async function enforceGeminiOutputSpec(result: GenerateImageResult, input: GenerateImageInput): Promise<GenerateImageResult> {
  if (!result.ok) {
    return result;
  }

  const aspectRatio = input.aspectRatio ?? '16:9';
  const imageSize = input.imageSize ?? '2K';
  const target = GEMINI_IMAGE_DIMENSIONS[aspectRatio]?.[imageSize];
  if (!target) {
    return result;
  }

  const images = result.images?.length
    ? result.images
    : result.imageDataUrl
      ? [{ dataUrl: result.imageDataUrl, mimeType: result.mimeType ?? dataUrlMimeType(result.imageDataUrl) }]
      : [];
  if (!images.length) {
    return result;
  }

  const normalizedImages = await Promise.all(images.map((image) => enforceImageDimensions(image, target)));

  return {
    ...result,
    imageDataUrl: normalizedImages[0].dataUrl,
    images: normalizedImages,
    mimeType: normalizedImages[0].mimeType,
    width: normalizedImages[0].width,
    height: normalizedImages[0].height,
  };
}

function isOpenAICompatibleImageGateway(provider: ImageProviderConfig) {
  if (provider.type === 'openai') {
    return true;
  }

  const baseUrl = provider.baseUrl.trim();
  if (!baseUrl) {
    return false;
  }

  try {
    const url = new URL(baseUrl);
    const pathname = url.pathname.replace(/\/+$/, '').toLowerCase();
    if (url.hostname === 'generativelanguage.googleapis.com') {
      return false;
    }

    return pathname.endsWith('/v1') || pathname.endsWith('/images/generations');
  } catch {
    const normalized = baseUrl.replace(/\/+$/, '').toLowerCase();
    return normalized.endsWith('/v1') || normalized.endsWith('/images/generations');
  }
}

function shouldUseOpenAICompatibleChatImage(provider: ImageProviderConfig, model?: string) {
  if (!isOpenAICompatibleImageGateway(provider)) {
    return false;
  }

  const cleanModel = (model || provider.model).trim().toLowerCase();
  const compactModel = cleanModel.replace(/[\s_-]+/g, '');
  return compactModel.includes('gemini') || compactModel.includes('nanobanana');
}

function normalizeImageModelForRequest(model?: string) {
  return (model ?? '').trim();
}

function createTimeoutSignal(timeoutMs = 15000) {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);
  return { signal: controller.signal, timeoutId };
}

function extractConnectionError(payload: unknown, fallback: string) {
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

function collectModelIds(payload: unknown, ids = new Set<string>(), depth = 0) {
  if (depth > 6 || !payload) {
    return ids;
  }

  if (Array.isArray(payload)) {
    payload.forEach((item) => collectModelIds(item, ids, depth + 1));
    return ids;
  }

  if (typeof payload !== 'object') {
    return ids;
  }

  const record = payload as Record<string, unknown>;
  ['id', 'model', 'name'].forEach((key) => {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) {
      ids.add(value.trim());
    }
  });
  ['data', 'models', 'items'].forEach((key) => {
    if (key in record) {
      collectModelIds(record[key], ids, depth + 1);
    }
  });

  return ids;
}

function normalizeModelKey(model: string) {
  return model.trim().toLowerCase().replace(/^models\//, '');
}

function compactModelKey(model: string) {
  return normalizeModelKey(model).replace(/[\s_-]+/g, '');
}

function modelIdsContain(modelIds: Iterable<string>, model: string) {
  const key = normalizeModelKey(model);
  for (const candidate of modelIds) {
    if (normalizeModelKey(candidate) === key) {
      return true;
    }
  }
  return false;
}

function modelChannelUnavailable(error?: string) {
  return Boolean(error && /no available channel|under group|model.+(not found|not available|does not exist|unsupported)|unsupported.+model|invalid.+model|channel.+model/i.test(error));
}

function modelRetryCandidates(provider: ImageProviderConfig, requestedModel: string) {
  function aliasesFor(model: string) {
    const compact = compactModelKey(model);
    if (compact === 'nanobanana2' || compact === 'gemini3.1flashimagepreview') {
      return [
        model,
        'nanobanana2',
        'nano-banana-2',
        'gemini-3.1-flash-image-preview',
        'gemini-2.5-flash-image',
      ];
    }
    if (compact === 'nanobananapro' || compact === 'gemini3proimagepreview') {
      return [
        model,
        'nano-banana-pro',
        'gemini-3-pro-image-preview',
      ];
    }
    if (compact === 'nanobanana' || compact === 'gemini2.5flashimage') {
      return [
        model,
        'nano-banana',
        'gemini-2.5-flash-image',
      ];
    }
    return [model];
  }

  const models = [requestedModel, provider.model, ...(provider.modelList ?? [])]
    .map((model) => normalizeImageModelForRequest(model))
    .filter(Boolean)
    .flatMap(aliasesFor);
  const seen = new Set<string>();
  return models.filter((model) => {
    const key = normalizeModelKey(model);
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}

function appendModelRouteDiagnostic(result: GenerateImageResult, models: string[]) {
  if (!modelChannelUnavailable(result.error)) {
    return result;
  }

  return {
    ...result,
    error: [
      result.error,
      `Tried model aliases: ${models.join(', ')}.`,
      'The API key is accepted by the gateway, but the current account group has no available image channel for these models. Use a model id shown by this API website, or enable the image model channel for this key/group.',
    ].filter(Boolean).join(' '),
  };
}

function normalizeApiBaseUrl(baseUrl: string) {
  return baseUrl.trim().replace(/\/+$/, '');
}

function resolveOpenAIModelProbeUrls(baseUrl: string, model: string) {
  let normalized = normalizeApiBaseUrl(baseUrl);
  normalized = normalized
    .replace(/\/images\/generations$/i, '')
    .replace(/\/chat\/completions$/i, '')
    .replace(/\/models\/[^/]+$/i, '')
    .replace(/\/models$/i, '');

  const cleanModel = model.trim();
  return [
    `${normalized}/models/${encodeURIComponent(cleanModel)}`,
    `${normalized}/models`,
  ];
}

function resolveGeminiModelProbeUrl(baseUrl: string, model: string) {
  const normalized = normalizeApiBaseUrl(baseUrl || 'https://generativelanguage.googleapis.com/v1beta');
  const cleanModel = model.trim().replace(/^models\//, '');
  let base = normalized;

  if (typeof window !== 'undefined') {
    const isLocalApp = window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost';
    if (isLocalApp) {
      try {
        const url = new URL(normalized);
        if (url.hostname === 'generativelanguage.googleapis.com') {
          const basePath = url.pathname.replace(/^\/+|\/+$/g, '');
          base = `/__gemini${basePath ? `/${basePath}` : ''}`;
        }
      } catch {
        base = normalized;
      }
    }
  }

  return `${base}/models/${encodeURIComponent(cleanModel)}`;
}

async function readJsonResponse(response: Response) {
  const text = await response.text();
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    return {};
  }
}

async function probeOpenAICompatibleConnection(provider: ImageProviderConfig): Promise<GenerateImageResult> {
  const urls = resolveOpenAIModelProbeUrls(provider.baseUrl, provider.model);
  let lastError = 'Image API connection probe failed.';

  for (const url of urls) {
    const { signal, timeoutId } = createTimeoutSignal();
    try {
      const response = await fetch(url, {
        method: 'GET',
        signal,
        headers: {
          Authorization: `Bearer ${provider.apiKey}`,
        },
      });
      const payload = await readJsonResponse(response);
      window.clearTimeout(timeoutId);

      if (response.ok) {
        const modelIds = collectModelIds(payload);
        if (modelIds.size && !modelIdsContain(modelIds, provider.model)) {
          const available = Array.from(modelIds).slice(0, 8).join(', ');
          return {
            ok: false,
            error: `Image API is reachable, but model "${provider.model}" was not found in the model list. Available models include: ${available}.`,
            raw: payload,
          };
        }
        return {
          ok: true,
          model: provider.model,
          text: 'Connection and model lookup verified without generating an image.',
          raw: payload,
        };
      }

      lastError = extractConnectionError(payload, `Request failed with ${response.status}`);
      if (response.status !== 404 && response.status !== 405) {
        break;
      }
    } catch (error) {
      window.clearTimeout(timeoutId);
      lastError = error instanceof Error && error.name === 'AbortError'
        ? 'Request timed out. The image API connection probe did not return in time.'
        : error instanceof Error ? error.message : 'Unknown image API connection error.';
      break;
    }
  }

  return { ok: false, error: lastError };
}

async function probeGeminiConnection(provider: ImageProviderConfig): Promise<GenerateImageResult> {
  const { signal, timeoutId } = createTimeoutSignal();
  try {
    const response = await fetch(resolveGeminiModelProbeUrl(provider.baseUrl, provider.model), {
      method: 'GET',
      signal,
      headers: {
        'x-goog-api-key': provider.apiKey,
      },
    });
    const payload = await readJsonResponse(response);
    window.clearTimeout(timeoutId);

    if (!response.ok) {
      return {
        ok: false,
        error: extractConnectionError(payload, `Request failed with ${response.status}`),
        raw: payload,
      };
    }

    return {
      ok: true,
      model: provider.model,
      text: 'Connection verified without generating an image.',
      raw: payload,
    };
  } catch (error) {
    window.clearTimeout(timeoutId);
    return {
      ok: false,
      error: error instanceof Error && error.name === 'AbortError'
        ? 'Request timed out. The Gemini image API connection probe did not return in time.'
        : error instanceof Error ? error.message : 'Unknown Gemini image API connection error.',
    };
  }
}

export async function generateImage(provider: ImageProviderConfig, input: Omit<GenerateImageInput, 'baseUrl' | 'apiKey' | 'providerType'>) {
  const request = {
    ...input,
    providerType: provider.type,
    baseUrl: provider.baseUrl,
    apiKey: provider.apiKey,
    model: normalizeImageModelForRequest(input.model || provider.model),
  };

  if (shouldUseOpenAICompatibleChatImage(provider, request.model)) {
    let lastResult: GenerateImageResult | undefined;
    const candidates = modelRetryCandidates(provider, request.model);
    for (const model of candidates) {
      const candidateRequest = { ...request, model };
      const result = await generateOpenAIChatImage({ ...candidateRequest, providerType: 'openai' });
      if (result.ok) {
        return enforceGeminiOutputSpec({ ...result, model }, candidateRequest);
      }
      lastResult = { ...result, model };
      if (!modelChannelUnavailable(result.error)) {
        break;
      }
    }

    if (!request.referenceImages?.length) {
      for (const model of candidates) {
        const result = await generateOpenAIImage({ ...request, providerType: 'openai', model });
        if (result.ok) {
          return { ...result, model };
        }
        lastResult = { ...result, model };
        if (!modelChannelUnavailable(result.error)) {
          break;
        }
      }
    }

    return lastResult
      ? appendModelRouteDiagnostic(lastResult, candidates)
      : { ok: false, model: request.model, error: 'Image generation failed.' };
  }

  if (isOpenAICompatibleImageGateway(provider)) {
    const result = await generateOpenAIImage({ ...request, providerType: 'openai' });
    return { ...result, model: request.model };
  }

  const result = await generateGeminiImage(request);
  return enforceGeminiOutputSpec({ ...result, model: request.model }, request);
}

export async function generateImagesByCount(
  provider: ImageProviderConfig,
  input: Omit<GenerateImageInput, 'baseUrl' | 'apiKey' | 'providerType'>,
): Promise<GenerateImageResult> {
  const count = normalizeGenerationCount(input.count);
  const singleImageInput = { ...input, count: 1 };

  if (count === 1) {
    return generateImage(provider, singleImageInput);
  }

  const images: NormalizedImage[] = [];
  const rawResults: unknown[] = [];
  const textParts: string[] = [];
  let completedModel = input.model || provider.model;

  for (let index = 0; index < count; index += 1) {
    const result = await generateImage(provider, { ...singleImageInput, model: completedModel });
    completedModel = result.model ?? completedModel;
    if (result.raw !== undefined) {
      rawResults.push(result.raw);
    }
    if (result.text?.trim()) {
      textParts.push(result.text.trim());
    }

    if (!result.ok) {
      const error = `Image generation ${index + 1}/${count} failed: ${result.error ?? 'Unknown image generation error.'}`;
      if (images.length) {
        return {
          ok: true,
          model: completedModel,
          imageDataUrl: images[0]?.dataUrl,
          images,
          mimeType: images[0]?.mimeType,
          width: images[0]?.width,
          height: images[0]?.height,
          text: textParts.length ? textParts.join('\n\n') : undefined,
          error,
          raw: rawResults.length ? rawResults : result.raw,
        };
      }
      return {
        ok: false,
        model: completedModel,
        error,
        raw: result.raw,
      };
    }

    const generatedImages = imagesFromGenerationResult(result);
    if (!generatedImages.length) {
      const error = `Image generation ${index + 1}/${count} did not return image data.`;
      if (images.length) {
        return {
          ok: true,
          model: completedModel,
          imageDataUrl: images[0]?.dataUrl,
          images,
          mimeType: images[0]?.mimeType,
          width: images[0]?.width,
          height: images[0]?.height,
          text: textParts.length ? textParts.join('\n\n') : undefined,
          error,
          raw: rawResults.length ? rawResults : result.raw,
        };
      }
      return {
        ok: false,
        model: completedModel,
        error,
        raw: result.raw,
      };
    }

    images.push(generatedImages[0]);
  }

  return {
    ok: true,
    model: completedModel,
    imageDataUrl: images[0]?.dataUrl,
    images,
    mimeType: images[0]?.mimeType,
    width: images[0]?.width,
    height: images[0]?.height,
    text: textParts.length ? textParts.join('\n\n') : undefined,
    raw: rawResults.length ? rawResults : undefined,
  };
}

export async function testImageProvider(provider: ImageProviderConfig): Promise<GenerateImageResult> {
  if (!provider.baseUrl.trim()) {
    return { ok: false, error: 'Image API Base URL is required.' };
  }

  if (!provider.apiKey.trim()) {
    return { ok: false, error: 'Image API Key is required.' };
  }

  if (!provider.model.trim()) {
    return { ok: false, error: 'Image model is required.' };
  }

  const result = await generateImage(provider, {
    prompt: IMAGE_PROVIDER_TEST_PROMPT,
    model: provider.model,
    aspectRatio: '1:1',
    imageSize: '1K',
    count: 1,
  });

  if (!result.ok) {
    return result;
  }

  return {
    ok: true,
    model: result.model ?? provider.model,
    text: 'Image generation probe succeeded. The test image was generated and discarded.',
  };
}
