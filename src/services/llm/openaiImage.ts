import { resolveImageGenerationInputDimensions } from '../imageDimensions';
import type { GenerateImageInput, GenerateImageResult } from './types';
import {
  isOpenAIImageModel,
  openAIImageApiModel,
  normalizeOpenAIImageModel,
  openAIImageGenerationSizeParam,
  openAIImageSizeForModel,
  resolveOpenAIImageGenerationInputDimensions,
} from './openaiImageModels';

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
  width?: number;
  height?: number;
};

const GENERATED_IMAGE_DIMENSION_TIMEOUT_MS = 30000;
const GENERATED_IMAGE_DOWNLOAD_TIMEOUT_MS = 60000;

function normalizeBaseUrl(baseUrl: string) {
  return baseUrl.trim().replace(/\/+$/, '');
}

function normalizeBearerToken(apiKey: string) {
  return apiKey
    .trim()
    .replace(/^['"]|['"]$/g, '')
    .trim()
    .replace(/^authorization\s*:\s*/i, '')
    .replace(/^bearer\s+/i, '')
    .trim()
    .replace(/^['"]|['"]$/g, '');
}

function resolveImagesUrl(baseUrl: string) {
  const normalized = normalizeBaseUrl(baseUrl || 'https://api.openai.com/v1');
  if (normalized.endsWith('/images/edits')) {
    return normalized.replace(/\/images\/edits$/i, '/images/generations');
  }
  if (normalized.endsWith('/images/generations')) {
    return normalized;
  }
  return `${normalized}/images/generations`;
}

function resolveImageEditsUrl(baseUrl: string) {
  const normalized = normalizeBaseUrl(baseUrl || 'https://api.openai.com/v1');
  if (normalized.endsWith('/images/generations')) {
    return normalized.replace(/\/images\/generations$/i, '/images/edits');
  }
  if (normalized.endsWith('/images/edits')) {
    return normalized;
  }
  return `${normalized}/images/edits`;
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
      return normalizeOpenAIImageGatewayError(String(maybeError.message));
    }
    if ('message' in payload) {
      return normalizeOpenAIImageGatewayError(String(payload.message));
    }
  }
  return normalizeOpenAIImageGatewayError(fallback);
}

function normalizeOpenAIImageGatewayError(message: string) {
  if (/auth_unavailable/i.test(message) && /providers=codex/i.test(message)) {
      return [
        '图片 API 网关没有可用的 Codex/GPT Image 授权，当前 API Key 无法调用该图像模型。',
      '请在网关后台为 GPT Image/Codex 提供商配置授权，或换用支持 gpt-image-2-2k / gpt-image-2-4k 的 OpenAI 兼容 /v1 端点和 API Key。',
      `原始错误：${message}`,
    ].join(' ');
  }

  return message;
}

function shouldRetryWithoutImageOptions(errorMessage?: string) {
  if (!errorMessage) {
    return false;
  }

  return /(unknown|unrecognized|unsupported|not\s+supported|not\s+support|extra|invalid|image_config|imageConfig|aspect_ratio|image_size|modalities|response_modalities|only\s+imagen\s+models)/i.test(errorMessage);
}

function createTimeoutSignal(timeoutMs = 180000) {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);
  return { signal: controller.signal, timeoutId };
}

function normalizeOpenAIImageError(error: unknown, timeoutMessage: string, fallbackMessage: string) {
  if (error instanceof Error && error.name === 'AbortError') {
    return timeoutMessage;
  }
  if (error instanceof Error) {
    if (/failed to fetch|networkerror|load failed/i.test(error.message)) {
      return '图片 API 请求失败：浏览器没有拿到响应。请检查 Base URL 是否正确、该接口是否允许浏览器跨域调用，以及网络/代理是否可访问。';
    }
    return error.message;
  }
  return fallbackMessage;
}

function timeoutForImageRequest(input: GenerateImageInput) {
  if (input.imageSize === '4K') {
    return 300000;
  }
  return input.referenceImages?.length || input.maskImage ? 240000 : 180000;
}

function openAIImageRequestSizeParam(
  input: Pick<GenerateImageInput, 'aspectRatio' | 'imageSize' | 'targetDimensions'>,
  model: string,
) {
  const openAIImageSize = openAIImageGenerationSizeParam(model, input);
  if (openAIImageSize !== 'auto') {
    return openAIImageSize;
  }
  return resolveImageGenerationInputDimensions(input)?.size ?? 'auto';
}

function normalizedOpenAIImageRequestInput(input: GenerateImageInput, model: string): GenerateImageInput {
  const imageSize = openAIImageSizeForModel(model, input.imageSize);
  const targetDimensions = isOpenAIImageModel(model)
    ? resolveOpenAIImageGenerationInputDimensions(model, {
      aspectRatio: input.aspectRatio,
      imageSize,
      targetDimensions: input.targetDimensions,
    })
    : input.targetDimensions;

  return {
    ...input,
    imageSize,
    targetDimensions,
  };
}

function normalizeCount(count?: number) {
  return Math.min(Math.max(Math.round(count ?? 1), 1), 10);
}

function extensionForMimeType(mimeType: string) {
  if (mimeType === 'image/jpeg') {
    return 'jpg';
  }
  if (mimeType === 'image/webp') {
    return 'webp';
  }
  return 'png';
}

function dataUrlToBlob(dataUrl: string, fallbackMimeType: string) {
  const match = dataUrl.match(/^data:([^;,]+);base64,(.+)$/);
  if (!match) {
    throw new Error('OpenAI image edits require inline image data. Please reconnect a locally saved image.');
  }

  const mimeType = match[1] || fallbackMimeType || 'image/png';
  const binary = window.atob(match[2]);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return new Blob([bytes], { type: mimeType });
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('Could not read returned image data.'));
    reader.readAsDataURL(blob);
  });
}

async function downloadGeneratedImageUrl(url: string, fallbackMimeType: string): Promise<NormalizedImage> {
  const { signal, timeoutId } = createTimeoutSignal(GENERATED_IMAGE_DOWNLOAD_TIMEOUT_MS);
  try {
    const response = await fetch(url, { signal });
    if (!response.ok) {
      throw new Error(`Returned image URL could not be downloaded: ${response.status}`);
    }
    const blob = await response.blob();
    const mimeType = blob.type || fallbackMimeType || 'image/png';
    return {
      dataUrl: await blobToDataUrl(blob),
      mimeType,
    };
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('Returned image URL download timed out.');
    }
    return {
      dataUrl: url,
      mimeType: fallbackMimeType || 'image/png',
    };
  } finally {
    window.clearTimeout(timeoutId);
  }
}

async function inlineGeneratedImageUrls(images: NormalizedImage[]): Promise<NormalizedImage[]> {
  return Promise.all(images.map((image) => {
    if (/^https?:\/\//i.test(image.dataUrl)) {
      return downloadGeneratedImageUrl(image.dataUrl, image.mimeType);
    }
    return Promise.resolve(image);
  }));
}

async function imageToBlob(image: NonNullable<GenerateImageInput['referenceImages']>[number] | NonNullable<GenerateImageInput['maskImage']>) {
  const fallbackMimeType = image.mimeType || dataUrlMimeType(image.dataUrl);
  if (/^https?:\/\//i.test(image.dataUrl)) {
    const response = await fetch(image.dataUrl);
    if (!response.ok) {
      throw new Error(`Could not load reference image for OpenAI edit: ${response.status}`);
    }
    const blob = await response.blob();
    return blob.type ? blob : blob.slice(0, blob.size, fallbackMimeType);
  }
  return dataUrlToBlob(image.dataUrl, fallbackMimeType);
}

function createImageGenerationInstruction(input: GenerateImageInput) {
  const target = resolveImageGenerationInputDimensions(input);
  const prompt = input.maskImage
    ? [
        input.prompt.trim(),
        '',
        '[Local edit mask]',
        'A PNG edit mask is attached. The transparent area marks the region to change. Keep opaque/unmasked areas visually unchanged unless the prompt explicitly requires a natural transition.',
      ].join('\n')
    : input.prompt.trim();
  const settings = [
    'The app-selected output settings below override any conflicting resolution wording in the prompt.',
    `Output resolution: ${input.imageSize ?? '2K'}${target ? ` (${target.size})` : ''}.`,
    `Aspect ratio: ${input.aspectRatio ?? '16:9'}.`,
    target ? `Target pixel dimensions: ${target.size}.` : '',
    'Return the generated image in the response.',
  ].filter(Boolean).join('\n');

  return `${prompt}\n\n[Image generation settings]\n${settings}`;
}

function imageInputsForChatImage(input: GenerateImageInput) {
  return [
    ...(input.referenceImages ?? []),
    ...(input.maskImage ? [{
      name: input.maskImage.name ?? 'edit-mask.png',
      mimeType: input.maskImage.mimeType,
      dataUrl: input.maskImage.dataUrl,
    }] : []),
  ];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function dataUrlMimeType(dataUrl: string) {
  return dataUrl.match(/^data:([^;,]+);base64,/)?.[1] ?? 'image/png';
}

function readGeneratedImageDimensions(dataUrl: string): Promise<{ width: number; height: number } | undefined> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || typeof window.Image === 'undefined') {
      resolve(undefined);
      return;
    }
    const image = new window.Image();
    let settled = false;
    let timeoutId: ReturnType<typeof window.setTimeout> | undefined;
    const finish = (dimensions?: { width: number; height: number }) => {
      if (settled) {
        return;
      }
      settled = true;
      if (timeoutId) {
        window.clearTimeout(timeoutId);
      }
      image.onload = null;
      image.onerror = null;
      resolve(dimensions);
    };
    timeoutId = window.setTimeout(() => finish(undefined), GENERATED_IMAGE_DIMENSION_TIMEOUT_MS);
    image.onload = () => {
      const width = image.naturalWidth || image.width;
      const height = image.naturalHeight || image.height;
      finish(width && height ? { width, height } : undefined);
    };
    image.onerror = () => finish(undefined);
    image.src = dataUrl;
  });
}

async function normalizeGeneratedImageDimensions(images: NormalizedImage[]) {
  return Promise.all(images.map(async (image) => {
    if (image.width && image.height) {
      return image;
    }
    const dimensions = await readGeneratedImageDimensions(image.dataUrl);
    return dimensions ? { ...image, ...dimensions } : image;
  }));
}

async function normalizeOpenAIImageResultDimensions(result: GenerateImageResult): Promise<GenerateImageResult> {
  if (!result.ok) {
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

  const normalizedImages = await normalizeGeneratedImageDimensions(images);

  return {
    ...result,
    imageDataUrl: normalizedImages[0].dataUrl,
    images: normalizedImages,
    mimeType: normalizedImages[0].mimeType,
    width: normalizedImages[0].width,
    height: normalizedImages[0].height,
  };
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

function parseOpenAIImagePayload(text: string) {
  try {
    return (text ? JSON.parse(text) : {}) as OpenAIImagePayload;
  } catch {
    return {} as OpenAIImagePayload;
  }
}

function imagesFromOpenAIPayload(payload: OpenAIImagePayload) {
  return (payload.data ?? [])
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
}

async function generateOpenAIImageEdit(input: GenerateImageInput, model: string): Promise<GenerateImageResult> {
  const formData = new FormData();
  formData.append('model', openAIImageApiModel(model));
  formData.append('prompt', createImageGenerationInstruction(input));
  formData.append('size', openAIImageRequestSizeParam(input, model));
  formData.append('n', String(normalizeCount(input.count)));

  const imageParts = await Promise.all((input.referenceImages ?? []).slice(0, 16).map(async (image, index) => {
    const blob = await imageToBlob(image);
    const mimeType = blob.type || image.mimeType || dataUrlMimeType(image.dataUrl);
    const filename = image.name || `reference-${index + 1}.${extensionForMimeType(mimeType)}`;
    return { blob, filename };
  }));
  imageParts.forEach(({ blob, filename }) => {
    formData.append('image', blob, filename);
  });
  if (input.maskImage) {
    const maskBlob = await imageToBlob(input.maskImage);
    formData.append('mask', maskBlob, input.maskImage.name || 'mask.png');
  }

  const { signal, timeoutId } = createTimeoutSignal(timeoutForImageRequest(input));
  try {
    const apiKey = normalizeBearerToken(input.apiKey);
    const response = await fetch(resolveImageEditsUrl(input.baseUrl), {
      method: 'POST',
      signal,
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
      body: formData,
    });
    const payload = parseOpenAIImagePayload(await response.text());

    if (!response.ok) {
      return {
        ok: false,
        error: extractErrorMessage(payload, `Request failed with ${response.status}`),
        raw: payload,
      };
    }

    const images = await inlineGeneratedImageUrls(imagesFromOpenAIPayload(payload));
    if (!images.length) {
      return {
        ok: false,
        error: 'OpenAI image edit response did not include image data.',
        raw: payload,
      };
    }

    return normalizeOpenAIImageResultDimensions({
      ok: true,
      imageDataUrl: images[0].dataUrl,
      images,
      mimeType: images[0].mimeType,
      text: payload.data?.map((image) => image.revised_prompt).filter(Boolean).join('\n\n'),
      raw: payload,
    });
  } catch (error) {
    return {
      ok: false,
      error: normalizeOpenAIImageError(
        error,
        'Request timed out. The OpenAI image edit API did not return an image in time.',
        'Unknown image edit error.',
      ),
    };
  } finally {
    window.clearTimeout(timeoutId);
  }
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

  const model = normalizeOpenAIImageModel(input.model, input.imageSize);
  const requestInput = normalizedOpenAIImageRequestInput(input, model);
  const requestModel = openAIImageApiModel(model);
  if (requestInput.referenceImages?.length || requestInput.maskImage) {
    return generateOpenAIImageEdit(requestInput, model);
  }

  const { signal, timeoutId } = createTimeoutSignal(timeoutForImageRequest(requestInput));
  try {
    const apiKey = normalizeBearerToken(input.apiKey);
    const response = await fetch(resolveImagesUrl(input.baseUrl), {
      method: 'POST',
      signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: requestModel,
        prompt: createImageGenerationInstruction(requestInput),
        size: openAIImageRequestSizeParam(requestInput, model),
        n: normalizeCount(requestInput.count),
      }),
    });
    const text = await response.text();
    const payload = parseOpenAIImagePayload(text);

    if (!response.ok) {
      return {
        ok: false,
        error: extractErrorMessage(payload, `Request failed with ${response.status}`),
        raw: payload,
      };
    }

    const images = await inlineGeneratedImageUrls(imagesFromOpenAIPayload(payload));

    if (!images.length) {
      return {
        ok: false,
        error: 'OpenAI image response did not include image data.',
        raw: payload,
      };
    }

    return normalizeOpenAIImageResultDimensions({
      ok: true,
      imageDataUrl: images[0].dataUrl,
      images,
      mimeType: images[0].mimeType,
      text: payload.data?.map((image) => image.revised_prompt).filter(Boolean).join('\n\n'),
      raw: payload,
    });
  } catch (error) {
    return {
      ok: false,
      error: normalizeOpenAIImageError(
        error,
        'Request timed out. The OpenAI image API did not return an image in time.',
        'Unknown image generation error.',
      ),
    };
  } finally {
    window.clearTimeout(timeoutId);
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
  const imageInputs = imageInputsForChatImage(input);
  const content = imageInputs.length
    ? [
        { type: 'text', text: prompt },
        ...imageInputs.map((image) => ({
          type: 'image_url',
          image_url: { url: image.dataUrl },
        })),
      ]
    : prompt;
  const aspectRatio = input.aspectRatio ?? '16:9';
  const imageSize = input.imageSize ?? '2K';
  const target = resolveImageGenerationInputDimensions(input);

  try {
    const { signal, timeoutId } = createTimeoutSignal(input.imageSize === '4K' ? 300000 : 180000);
    const url = resolveChatCompletionsUrl(input.baseUrl);
    const apiKey = normalizeBearerToken(input.apiKey);
    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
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
        size: target?.size,
        width: target?.width,
        height: target?.height,
      },
      imageConfig: {
        aspectRatio,
        imageSize,
        size: target?.size,
        width: target?.width,
        height: target?.height,
      },
      aspect_ratio: aspectRatio,
      image_size: imageSize,
      size: target?.size,
      width: target?.width,
      height: target?.height,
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
      error: normalizeOpenAIImageError(
        error,
        'Request timed out. The OpenAI-compatible chat image API did not return an image in time.',
        'Unknown image generation error.',
      ),
    };
  }
}
