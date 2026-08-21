import { resolveImageGenerationInputDimensions } from '../imageDimensions';
import { notifyManagedAiResponse } from '../managedAiPoints';
import type { GenerateImageInput, GenerateImageResult } from './types';
import {
  OPENAI_IMAGE_MODEL_2K,
  OPENAI_IMAGE_MODEL_4K,
  OPENAI_IMAGE_MODEL_LEGACY,
  isOpenAIImageModel,
  openAIImageApiModel,
  normalizeOpenAIImageModel,
  openAIImageGenerationSizeParam,
  openAIImageSizeForModel,
  resolveOpenAIImageGenerationInputDimensions,
} from './openaiImageModels';
import {
  normalizeZhcnAokeImageModelForRequest,
  resolveZhcnAokeProxyUrl,
} from './zhcnAokeGateway';

interface OpenAIImagePayload {
  data?: Array<{
    b64_json?: string;
    url?: string;
    revised_prompt?: string;
  }>;
  error?: string | {
    message?: string;
    detail?: string;
    code?: string;
  };
  detail?: string;
  message?: string;
}

interface OpenAIChatImagePayload {
  choices?: Array<{
    message?: unknown;
  }>;
  error?: string | {
    message?: string;
    detail?: string;
    code?: string;
  };
  detail?: string;
  message?: string;
}

type NormalizedImage = {
  dataUrl: string;
  mimeType: string;
  width?: number;
  height?: number;
  sourceWidth?: number;
  sourceHeight?: number;
  finalWidth?: number;
  finalHeight?: number;
  postProcessed?: boolean;
};

const GENERATED_IMAGE_DIMENSION_TIMEOUT_MS = 30000;
const GENERATED_IMAGE_DOWNLOAD_TIMEOUT_MS = 180000;
const MANAGED_IMAGE_REQUEST_TIMEOUT_MS = 660000;

function normalizeBaseUrl(baseUrl: string) {
  const trimmed = baseUrl.trim().replace(/\/+$/, '');
  if (!trimmed) {
    return '';
  }
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const url = new URL(trimmed);
      url.pathname = url.pathname.replace(/\/{2,}/g, '/').replace(/\/+$/, '');
      return url.toString().replace(/\/+$/, '');
    } catch {
      // Fall through to string normalization for partially typed URLs.
    }
  }
  return trimmed.replace(/([^:]\/)\/+/g, '$1').replace(/\/+$/, '');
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
    return resolveZhcnAokeProxyUrl(normalized.replace(/\/images\/edits$/i, '/images/generations'));
  }
  if (normalized.endsWith('/images/generations')) {
    return resolveZhcnAokeProxyUrl(normalized);
  }
  return resolveZhcnAokeProxyUrl(`${normalized}/images/generations`);
}

function resolveImageEditsUrl(baseUrl: string) {
  const normalized = normalizeBaseUrl(baseUrl || 'https://api.openai.com/v1');
  if (normalized.endsWith('/images/generations')) {
    return resolveZhcnAokeProxyUrl(normalized.replace(/\/images\/generations$/i, '/images/edits'));
  }
  if (normalized.endsWith('/images/edits')) {
    return resolveZhcnAokeProxyUrl(normalized);
  }
  return resolveZhcnAokeProxyUrl(`${normalized}/images/edits`);
}

function resolveChatCompletionsUrl(baseUrl: string) {
  const normalized = normalizeBaseUrl(baseUrl || 'https://api.openai.com/v1');
  if (normalized.endsWith('/chat/completions')) {
    return resolveZhcnAokeProxyUrl(normalized);
  }
  return resolveZhcnAokeProxyUrl(`${normalized}/chat/completions`);
}

function extractErrorMessage(payload: unknown, fallback: string) {
  if (payload && typeof payload === 'object') {
    const record = payload as Record<string, unknown>;
    const maybeError = record.error;
    if (typeof maybeError === 'string' && maybeError.trim()) {
      return normalizeOpenAIImageGatewayError(maybeError.trim());
    }
    if (maybeError && typeof maybeError === 'object') {
      const nestedMessage = 'message' in maybeError ? maybeError.message : undefined;
      const nestedDetail = 'detail' in maybeError ? maybeError.detail : undefined;
      const nestedCode = 'code' in maybeError ? maybeError.code : undefined;
      const message = [nestedMessage, nestedDetail, nestedCode]
        .find((value) => typeof value === 'string' && value.trim());
      if (typeof message === 'string') {
        return normalizeOpenAIImageGatewayError(message.trim());
      }
    }
    for (const key of ['message', 'detail'] as const) {
      if (typeof record[key] === 'string' && record[key].trim()) {
        return normalizeOpenAIImageGatewayError(record[key].trim());
      }
    }
  }
  return normalizeOpenAIImageGatewayError(fallback);
}

function isManagedRelayBaseUrl(baseUrl: string) {
  const normalized = normalizeBaseUrl(baseUrl);
  if (!normalized) return false;
  try {
    const url = new URL(normalized, typeof window !== 'undefined' ? window.location.origin : 'http://localhost');
    return /\/api\/managed(?:\/v1)?$/i.test(url.pathname.replace(/\/+$/, ''));
  } catch {
    return /\/api\/managed(?:\/v1)?$/i.test(normalized.replace(/\/+$/, ''));
  }
}

function isGeminiCompatibleImageModel(model: string) {
  return /(?:nano[-_ ]?banana|gemini[-_. ]?(?:2\.5|3(?:\.1)?)?[-_. ]?(?:flash|pro)[-_. ]?image)/i.test(model);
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

  return /(unknown|unrecognized|unsupported|not\s+supported|not\s+support|extra|invalid|extra_body|extraBody|google|image_config|imageConfig|image_size|imageSize|output_resolution|outputResolution|response_format|responseFormat|generation_config|generationConfig|aspect_ratio|aspectRatio|modalities|response_modalities|responseModalities|only\s+imagen\s+models)/i.test(errorMessage);
}

function shouldTryNextOpenAIImageModel(errorMessage?: string) {
  if (!errorMessage) {
    return false;
  }

  return /(\u65e0\u53ef\u7528\u6e20\u9053|\u6ca1\u6709\u53ef\u7528\u6e20\u9053|\u6682\u65e0\u53ef\u7528\u6e20\u9053|\u672a\u627e\u5230\u53ef\u7528\u6e20\u9053|\u4e0d\u53ef\u7528\u6e20\u9053|\u6e20\u9053.+\u4e0d\u53ef\u7528|\u6a21\u578b.+\u4e0d\u53ef\u7528|no available channel|under group|model.+(not found|not available|does not exist|unsupported|not\s+supported|not\s+support)|(?:unsupported|not\s+supported|not\s+support).+model|invalid.+model|channel.+model|responseStreamDisconnected|stream\s+(?:error:\s*)?(?:disconnected|closed)|disconnected before completion|stream closed before response)/i.test(errorMessage);
}

function shouldRetryWithoutImageSize(errorMessage?: string) {
  if (!errorMessage) {
    return false;
  }

  return /(\bsize\b|image[_-]?size|resolution|dimension|aspect.?ratio|invalid parameter|invalid request|参数无效|尺寸|分辨率|宽高比)/i.test(errorMessage);
}

function shouldTryLegacyModelAfterGenericEdit400(errorMessage?: string) {
  return Boolean(errorMessage &&
    /图片编辑请求失败（HTTP 400/.test(errorMessage) &&
    /Request failed with 400/i.test(errorMessage) &&
    /模型 gpt-image-2-(?:2k|4k)/i.test(errorMessage));
}

function openAIImageRequestModelCandidates(model: string) {
  const candidates = [model];
  if (model === OPENAI_IMAGE_MODEL_4K) {
    candidates.push(OPENAI_IMAGE_MODEL_2K);
  }
  if (isOpenAIImageModel(model) && model !== OPENAI_IMAGE_MODEL_LEGACY) {
    candidates.push(OPENAI_IMAGE_MODEL_LEGACY);
  }
  return Array.from(new Set(candidates));
}

function appendOpenAIImageModelRouteDiagnostic(
  result: GenerateImageResult,
  routes: Array<{ model: string; error?: string }>,
) {
  if (result.ok || routes.length <= 1) {
    return result;
  }

  const routeErrors = routes
    .filter((route) => route.error?.trim())
    .map((route) => `${route.model}: ${route.error}`);
  if (routeErrors.length <= 1) {
    return result;
  }

  return {
    ...result,
    error: [
      result.error,
      `Model route diagnostics: ${routeErrors.join(' | ')}`,
    ].filter(Boolean).join(' '),
  };
}

function createTimeoutSignal(timeoutMs = 180000, externalSignal?: AbortSignal) {
  const controller = new AbortController();
  const abort = () => {
    const reason = externalSignal && 'reason' in externalSignal
      ? (externalSignal as AbortSignal & { reason?: unknown }).reason
      : undefined;
    controller.abort(reason);
  };
  if (externalSignal?.aborted) {
    abort();
  } else {
    externalSignal?.addEventListener('abort', abort, { once: true });
  }
  const timeoutId = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  return {
    signal: controller.signal,
    cleanup: () => {
      globalThis.clearTimeout(timeoutId);
      externalSignal?.removeEventListener('abort', abort);
    },
  };
}

function openAIImageAbortMessage(signal?: AbortSignal) {
  const reason = signal && 'reason' in signal ? (signal as AbortSignal & { reason?: unknown }).reason : undefined;
  if (reason instanceof Error && reason.message.trim()) {
    return reason.message.trim();
  }
  if (typeof reason === 'string' && reason.trim()) {
    return reason.trim();
  }
  return '请求已取消。';
}

function normalizeOpenAIImageError(error: unknown, timeoutMessage: string, fallbackMessage: string, signal?: AbortSignal) {
  if (error instanceof Error && error.name === 'AbortError') {
    return signal?.aborted ? openAIImageAbortMessage(signal) : timeoutMessage;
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
  if (/^\/api\/managed(?:\/v1)?(?:\/|$)/i.test(input.baseUrl.trim())) {
    return MANAGED_IMAGE_REQUEST_TIMEOUT_MS;
  }
  if (input.imageSize === '4K') {
    return 300000;
  }
  return input.referenceImages?.length || input.maskImage ? 240000 : 180000;
}

function openAIImageRequestSizeParam(
  input: Pick<GenerateImageInput, 'aspectRatio' | 'imageSize' | 'targetDimensions' | 'requestSize' | 'requestSizeMode'>,
  model: string,
) {
  if (input.requestSizeMode === 'omit') {
    return undefined;
  }
  const requestSize = input.requestSize?.trim();
  if (requestSize) {
    return requestSize;
  }
  if (input.requestSizeMode === 'auto') {
    return 'auto';
  }
  const openAIImageSize = openAIImageGenerationSizeParam(model, input);
  if (openAIImageSize !== 'auto') {
    return openAIImageSize;
  }
  return resolveImageGenerationInputDimensions(input)?.size ?? 'auto';
}

function openAIImageRequestModel(input: GenerateImageInput, model: string) {
  return normalizeZhcnAokeImageModelForRequest(input.baseUrl, model) ?? openAIImageApiModel(model);
}

function normalizedOpenAIImageRequestInput(input: GenerateImageInput, model: string): GenerateImageInput {
  const imageSize = openAIImageSizeForModel(model, input.imageSize);
  const targetDimensions = isOpenAIImageModel(model) &&
    (input.requestSizeMode === undefined || input.requestSizeMode === 'explicit')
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

function filenameForMimeType(name: string | undefined, mimeType: string, fallbackStem: string) {
  const stem = name?.trim().replace(/\.[a-z0-9]+$/i, '') || fallbackStem;
  return `${stem}.${extensionForMimeType(mimeType)}`;
}

function dataUrlToBlob(dataUrl: string, fallbackMimeType: string) {
  const match = dataUrl.match(/^data:([^;,]+);base64,(.+)$/);
  if (!match) {
    throw new Error('OpenAI image edits require inline image data. Please reconnect a locally saved image.');
  }

  const mimeType = match[1] || fallbackMimeType || 'image/png';
  const binary = globalThis.atob(match[2]);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return new Blob([bytes], { type: mimeType });
}

function blobToDataUrl(blob: Blob): Promise<string> {
  if (typeof FileReader === 'undefined') {
    return blob.arrayBuffer().then((buffer) => {
      const bytes = new Uint8Array(buffer);
      let binary = '';
      const chunkSize = 0x8000;
      for (let offset = 0; offset < bytes.length; offset += chunkSize) {
        binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
      }
      return `data:${blob.type || 'application/octet-stream'};base64,${globalThis.btoa(binary)}`;
    });
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('Could not read returned image data.'));
    reader.readAsDataURL(blob);
  });
}

async function downloadGeneratedImageUrl(url: string, fallbackMimeType: string, externalSignal?: AbortSignal): Promise<NormalizedImage> {
  const { signal, cleanup } = createTimeoutSignal(GENERATED_IMAGE_DOWNLOAD_TIMEOUT_MS, externalSignal);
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
      if (externalSignal?.aborted) throw new Error(openAIImageAbortMessage(externalSignal));
    }
    return {
      dataUrl: url,
      mimeType: fallbackMimeType || 'image/png',
    };
  } finally {
    cleanup();
  }
}

function managedImageProxyUrl(url: string) {
  return `/api/managed/image-proxy?url=${encodeURIComponent(url)}`;
}

async function inlineGeneratedImageUrls(
  images: NormalizedImage[],
  signal?: AbortSignal,
  useManagedProxy = false,
  deferManagedProxyDownload = false,
): Promise<NormalizedImage[]> {
  return Promise.all(images.map((image) => {
    if (/^https?:\/\//i.test(image.dataUrl)) {
      if (useManagedProxy && deferManagedProxyDownload) {
        // Gemini-compatible relay endpoints return a short-lived remote URL.
        // Keep the same-origin proxy URL as the asset source so the workbench
        // can finish immediately; the browser loads the pixels when it paints.
        return Promise.resolve({
          ...image,
          dataUrl: managedImageProxyUrl(image.dataUrl),
        });
      }
      return downloadGeneratedImageUrl(
        useManagedProxy ? managedImageProxyUrl(image.dataUrl) : image.dataUrl,
        image.mimeType,
        signal,
      ).then((downloaded) => downloaded.dataUrl === managedImageProxyUrl(image.dataUrl)
        ? { ...downloaded, dataUrl: image.dataUrl }
        : downloaded);
    }
    return Promise.resolve(image);
  }));
}

async function imageToBlob(
  image: NonNullable<GenerateImageInput['referenceImages']>[number] | NonNullable<GenerateImageInput['maskImage']>,
  signal?: AbortSignal,
) {
  const fallbackMimeType = image.mimeType || dataUrlMimeType(image.dataUrl);
  if (/^https?:\/\//i.test(image.dataUrl)) {
    const response = await fetch(image.dataUrl, { signal });
    if (!response.ok) {
      throw new Error(`Could not load reference image for OpenAI edit: ${response.status}`);
    }
    const blob = await response.blob();
    return blob.type ? blob : blob.slice(0, blob.size, fallbackMimeType);
  }
  return dataUrlToBlob(image.dataUrl, fallbackMimeType);
}

function createImageGenerationInstruction(input: GenerateImageInput) {
  const target = input.targetDimensions?.width && input.targetDimensions.height
    ? `${Math.max(1, Math.round(input.targetDimensions.width))}x${Math.max(1, Math.round(input.targetDimensions.height))}`
    : undefined;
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
    `Output quality tier: ${input.imageSize ?? '2K'}.`,
    `Aspect ratio: ${input.aspectRatio ?? '16:9'}.`,
    target ? `Target pixel dimensions: ${target}.` : 'Use the provider-supported dimensions for this aspect ratio and quality tier.',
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

function createGeminiChatImageOptions(
  aspectRatio: NonNullable<GenerateImageInput['aspectRatio']>,
  imageSize: NonNullable<GenerateImageInput['imageSize']>,
) {
  const fixedAspectRatio = aspectRatio === 'auto' ? undefined : aspectRatio;
  const imageOptions = {
    ...(fixedAspectRatio ? { aspectRatio: fixedAspectRatio } : {}),
    imageSize,
  };
  const snakeImageOptions = {
    ...(fixedAspectRatio ? { aspect_ratio: fixedAspectRatio } : {}),
    image_size: imageSize,
  };

  return {
    generationConfig: {
      responseModalities: ['TEXT', 'IMAGE'],
      responseFormat: { image: imageOptions },
      imageConfig: imageOptions,
    },
    extra_body: {
      google: {
        image_config: snakeImageOptions,
      },
    },
  };
}

function createGeminiChatImageOptionBodies(
  baseBody: { model: string; messages: Array<{ role: string; content: unknown }>; stream: boolean },
  aspectRatio: NonNullable<GenerateImageInput['aspectRatio']>,
  imageSize: NonNullable<GenerateImageInput['imageSize']>,
) {
  const options = createGeminiChatImageOptions(aspectRatio, imageSize);
  return [
    {
      label: 'extra_body.google.image_config + generationConfig.responseFormat.image',
      body: {
        ...baseBody,
        ...options,
      },
    },
    {
      label: 'extra_body.google.image_config',
      body: {
        ...baseBody,
        extra_body: options.extra_body,
      },
    },
    {
      label: 'generationConfig.responseFormat.image',
      body: {
        ...baseBody,
        generationConfig: options.generationConfig,
      },
    },
    {
      label: 'no Gemini image options',
      body: baseBody,
    },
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
    let timeoutId: number | undefined;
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
    // A managed proxy URL is intentionally deferred. Decoding it here would
    // reintroduce the slow network wait before the workbench can show it.
    if (!/^data:image\//i.test(image.dataUrl)) {
      return image;
    }
    const dimensions = await readGeneratedImageDimensions(image.dataUrl);
    return dimensions
      ? {
          ...image,
          ...dimensions,
          sourceWidth: image.sourceWidth ?? dimensions.width,
          sourceHeight: image.sourceHeight ?? dimensions.height,
          finalWidth: image.finalWidth ?? dimensions.width,
          finalHeight: image.finalHeight ?? dimensions.height,
          postProcessed: image.postProcessed ?? false,
        }
      : image;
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
    sourceWidth: normalizedImages[0].sourceWidth,
    sourceHeight: normalizedImages[0].sourceHeight,
    finalWidth: normalizedImages[0].finalWidth,
    finalHeight: normalizedImages[0].finalHeight,
    postProcessed: normalizedImages[0].postProcessed,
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

  [
    'content',
    'message',
    'image',
    'image_url',
    'images',
    'data',
    'candidates',
    'parts',
    'inline_data',
    'inlineData',
    'output',
    'result',
    'response',
    'artifacts',
    'generated_images',
  ].forEach((key) => {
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
    const responsePreview = text.replace(/\s+/g, ' ').trim().slice(0, 600);
    return (responsePreview ? { error: responsePreview } : {}) as OpenAIImagePayload;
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
  const requestModel = openAIImageRequestModel(input, model);
  formData.append('model', requestModel);
  formData.append('prompt', createImageGenerationInstruction(input));
  const requestSize = openAIImageRequestSizeParam(input, model);
  if (requestSize) {
    formData.append(input.requestSizeField ?? 'size', requestSize);
  }
  formData.append('n', String(normalizeCount(input.count)));

  const imageParts = await Promise.all((input.referenceImages ?? []).slice(0, 16).map(async (image, index) => {
    const blob = await imageToBlob(image, input.signal);
    const mimeType = blob.type || image.mimeType || dataUrlMimeType(image.dataUrl);
    const filename = filenameForMimeType(image.name, mimeType, `reference-${index + 1}`);
    return { blob, filename };
  }));
  imageParts.forEach(({ blob, filename }) => {
    formData.append('image', blob, filename);
  });
  if (input.maskImage) {
    const maskBlob = await imageToBlob(input.maskImage, input.signal);
    const maskMimeType = maskBlob.type || input.maskImage.mimeType || 'image/png';
    formData.append('mask', maskBlob, filenameForMimeType(input.maskImage.name, maskMimeType, 'mask'));
  }

  const { signal, cleanup } = createTimeoutSignal(timeoutForImageRequest(input), input.signal);
  try {
    const apiKey = normalizeBearerToken(input.apiKey);
    const response = await fetch(resolveImageEditsUrl(input.baseUrl), {
      method: 'POST',
      signal,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        ...(input.requestId ? { 'X-Canvas-Request-Id': input.requestId } : {}),
      },
      body: formData,
    });
    notifyManagedAiResponse(response);
    const responseText = await response.text();
    const payload = parseOpenAIImagePayload(responseText);

    if (!response.ok) {
      const upstreamMessage = extractErrorMessage(payload, `Request failed with ${response.status}`);
      return {
        ok: false,
        error: `图片编辑请求失败（HTTP ${response.status}，接口 /images/edits，模型 ${requestModel}）：${upstreamMessage}`,
        raw: {
          payload,
          httpStatus: response.status,
          contentType: response.headers.get('content-type') ?? undefined,
          route: '/images/edits',
          model: requestModel,
        },
      };
    }

    const images = await inlineGeneratedImageUrls(
      imagesFromOpenAIPayload(payload),
      input.signal,
      /^\/api\/managed(?:\/v1)?(?:\/|$)/i.test(input.baseUrl.trim()),
    );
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
        input.signal,
      ),
    };
  } finally {
    cleanup();
  }
}

async function generateOpenAIImageGeneration(
  input: GenerateImageInput,
  model: string,
): Promise<GenerateImageResult> {
  const requestModel = openAIImageRequestModel(input, model);
  const managedRelay = isManagedRelayBaseUrl(input.baseUrl);
  const deferManagedProxyDownload = managedRelay && isGeminiCompatibleImageModel(requestModel);
  const requestSize = openAIImageRequestSizeParam(input, model);
  const requestSizeField = input.requestSizeField ?? 'size';
  const { signal, cleanup } = createTimeoutSignal(timeoutForImageRequest(input), input.signal);
  try {
    const apiKey = normalizeBearerToken(input.apiKey);
    const response = await fetch(resolveImagesUrl(input.baseUrl), {
      method: 'POST',
      signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        ...(input.requestId ? { 'X-Canvas-Request-Id': input.requestId } : {}),
      },
      body: JSON.stringify({
        model: requestModel,
        prompt: createImageGenerationInstruction(input),
        ...(requestSize ? { [requestSizeField]: requestSize } : {}),
        n: normalizeCount(input.count),
      }),
    });
    notifyManagedAiResponse(response);
    const text = await response.text();
    const payload = parseOpenAIImagePayload(text);

    if (!response.ok) {
      return {
        ok: false,
        error: extractErrorMessage(payload, `Request failed with ${response.status}`),
        raw: payload,
      };
    }

    const images = await inlineGeneratedImageUrls(
      imagesFromOpenAIPayload(payload),
      input.signal,
      managedRelay,
      deferManagedProxyDownload,
    );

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
        input.signal,
      ),
    };
  } finally {
    cleanup();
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

  if (input.signal?.aborted) {
    return { ok: false, model: input.model, error: openAIImageAbortMessage(input.signal) };
  }

  const primaryModel = input.strictModel
    ? input.model?.trim() || OPENAI_IMAGE_MODEL_LEGACY
    : normalizeOpenAIImageModel(input.model, input.imageSize);
  const modelCandidates = input.strictModel ? [primaryModel] : openAIImageRequestModelCandidates(primaryModel);
  const routes: Array<{ model: string; error?: string }> = [];
  let lastResult: GenerateImageResult | undefined;

  for (const model of modelCandidates) {
    const requestInput = normalizedOpenAIImageRequestInput(input, model);
    let result = requestInput.referenceImages?.length || requestInput.maskImage
      ? await generateOpenAIImageEdit(requestInput, model)
      : await generateOpenAIImageGeneration(requestInput, model);
    if (!result.ok && requestInput.requestSizeMode === 'auto' && shouldRetryWithoutImageSize(result.error)) {
      const fallbackInput: GenerateImageInput = {
        ...requestInput,
        requestSize: undefined,
        requestSizeMode: 'omit',
      };
      const fallbackResult = fallbackInput.referenceImages?.length || fallbackInput.maskImage
        ? await generateOpenAIImageEdit(fallbackInput, model)
        : await generateOpenAIImageGeneration(fallbackInput, model);
      result = fallbackResult.ok
        ? fallbackResult
        : {
            ...fallbackResult,
            error: [
              result.error,
              'The provider rejected the automatic size parameter; an additional request without the size field also failed.',
              fallbackResult.error,
            ].filter(Boolean).join(' '),
          };
    }
    const completedResult = {
      ...result,
      model,
      requestedModel: primaryModel,
      routedModel: model,
    };
    if (completedResult.ok) {
      return completedResult;
    }

    lastResult = completedResult;
    routes.push({ model, error: completedResult.error });
    if (!shouldTryNextOpenAIImageModel(completedResult.error) &&
      !shouldTryLegacyModelAfterGenericEdit400(completedResult.error)) {
      break;
    }
  }

  return lastResult
    ? appendOpenAIImageModelRouteDiagnostic(lastResult, routes)
    : { ok: false, model: primaryModel, error: 'OpenAI image generation failed.' };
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

  if (input.signal?.aborted) {
    return { ok: false, model: input.model, error: openAIImageAbortMessage(input.signal) };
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
  const { signal, cleanup } = createTimeoutSignal(timeoutForImageRequest(input), input.signal);

  try {
    const url = resolveChatCompletionsUrl(input.baseUrl);
    const apiKey = normalizeBearerToken(input.apiKey);
    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
      ...(input.requestId ? { 'X-Canvas-Request-Id': input.requestId } : {}),
    };
    const baseBody = {
      model,
      messages: [{ role: 'user', content }],
      stream: false,
    };
    const optionBodies = createGeminiChatImageOptionBodies(baseBody, aspectRatio, imageSize);
    let response: Response | undefined;
    let payload: OpenAIChatImagePayload | Record<string, never> = {};
    const routeErrors: string[] = [];

    for (const requestBody of optionBodies) {
      response = await fetch(url, {
        method: 'POST',
        signal,
        headers,
        body: JSON.stringify(requestBody.body),
      });
      notifyManagedAiResponse(response);
      const text = await response.text();
      try {
        payload = text ? JSON.parse(text) as OpenAIChatImagePayload : {};
      } catch {
        payload = {};
      }

      if (response.ok) {
        break;
      }

      const error = extractErrorMessage(payload, `Request failed with ${response.status}`);
      routeErrors.push(`${requestBody.label}: ${error}`);
      if (!shouldRetryWithoutImageOptions(error)) {
        break;
      }
    }

    if (!response?.ok) {
      return {
        ok: false,
        error: [
          extractErrorMessage(payload, response ? `Request failed with ${response.status}` : 'Request failed.'),
          routeErrors.length > 1 ? `Gemini option route diagnostics: ${routeErrors.join(' | ')}` : undefined,
        ].filter(Boolean).join(' '),
        raw: payload,
      };
    }

    const message = payload.choices?.[0]?.message;
    const messageImages = collectImages(message);
    const returnedImages = messageImages.length ? messageImages : collectImages(payload);
    const managedRelay = isManagedRelayBaseUrl(input.baseUrl);
    const images = await inlineGeneratedImageUrls(
      returnedImages,
      input.signal,
      managedRelay,
      managedRelay && isGeminiCompatibleImageModel(model),
    );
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
        input.signal,
      ),
    };
  } finally {
    cleanup();
  }
}
