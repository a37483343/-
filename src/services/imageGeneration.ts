import {
  generateGeminiImage,
  generateOpenAIChatImage,
  generateOpenAIImage,
  isOpenAIImageModel,
  normalizeOpenAIImageModel,
  openAIImageSizeForModel,
  resolveOpenAIImageGenerationInputDimensions,
} from './llm';
import { resolveImageGenerationInputDimensions } from './imageDimensions';
import type { GenerateImageInput, GenerateImageResult } from './llm';
import type { ImageProviderConfig } from '../types';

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
type ImageOutputFit = NonNullable<GenerateImageInput['outputFit']>;
type DimensionEnforcementOptions = {
  preventPostProcess?: boolean;
  preventUpscale?: boolean;
};
const IMAGE_PROVIDER_TEST_PROMPT = 'Connectivity test image: a simple green check mark on a plain light background. No text.';
const IMAGE_OUTPUT_DECODE_TIMEOUT_MS = 30000;
export const MAX_IMAGE_GENERATION_COUNT = 20;
const IMAGE_GENERATION_BATCH_CONCURRENCY = 2;
const IMAGE_PROVIDER_REFERENCE_TEST_PROMPT = [
  'Connectivity test with reference image.',
  'Use the uploaded reference as visual guidance and generate a clean square verification image.',
  'No text, no watermark.',
].join(' ');

function dataUrlMimeType(dataUrl: string, fallback = 'image/png') {
  return dataUrl.match(/^data:([^;,]+);base64,/)?.[1] ?? fallback;
}

function normalizeGenerationCount(count?: number) {
  return Math.min(Math.max(Math.round(count ?? 1), 1), MAX_IMAGE_GENERATION_COUNT);
}

function imageRequestAbortMessage(signal?: AbortSignal) {
  const reason = signal && 'reason' in signal ? (signal as AbortSignal & { reason?: unknown }).reason : undefined;
  if (reason instanceof Error && reason.message.trim()) {
    return reason.message.trim();
  }
  if (typeof reason === 'string' && reason.trim()) {
    return reason.trim();
  }
  return '请求已取消。';
}

function imageRequestAbortResult(input: Pick<GenerateImageInput, 'model' | 'signal'>): GenerateImageResult | undefined {
  return input.signal?.aborted
    ? { ok: false, model: input.model, error: imageRequestAbortMessage(input.signal) }
    : undefined;
}

function imagesFromGenerationResult(result: GenerateImageResult): NormalizedImage[] {
  if (result.images?.length) {
    return result.images.map((image) => ({
      dataUrl: image.dataUrl,
      mimeType: image.mimeType ?? dataUrlMimeType(image.dataUrl),
      width: image.width,
      height: image.height,
      sourceWidth: image.sourceWidth,
      sourceHeight: image.sourceHeight,
      finalWidth: image.finalWidth,
      finalHeight: image.finalHeight,
      postProcessed: image.postProcessed,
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
    sourceWidth: result.sourceWidth,
    sourceHeight: result.sourceHeight,
    finalWidth: result.finalWidth,
    finalHeight: result.finalHeight,
    postProcessed: result.postProcessed,
  }];
}

function loadImage(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new window.Image();
    let settled = false;
    const timeoutId = window.setTimeout(() => {
      if (settled) {
        return;
      }
      settled = true;
      image.onload = null;
      image.onerror = null;
      reject(new Error('Generated image could not be decoded before the output-size timeout.'));
    }, IMAGE_OUTPUT_DECODE_TIMEOUT_MS);
    image.onload = () => {
      if (settled) {
        return;
      }
      settled = true;
      window.clearTimeout(timeoutId);
      resolve(image);
    };
    image.onerror = () => {
      if (settled) {
        return;
      }
      settled = true;
      window.clearTimeout(timeoutId);
      reject(new Error('Generated image could not be decoded for size validation.'));
    };
    image.src = dataUrl;
  });
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('Could not read generated image data.'));
    reader.readAsDataURL(blob);
  });
}

async function imageSourceForDimensionEnforcement(
  image: NormalizedImage,
  fallbackMimeType: string,
  signal?: AbortSignal,
) {
  if (image.dataUrl.startsWith('data:image/')) {
    return {
      dataUrl: image.dataUrl,
      mimeType: fallbackMimeType,
    };
  }

  if (!/^https?:\/\//i.test(image.dataUrl)) {
    return undefined;
  }

  const response = await fetch(image.dataUrl, { signal });
  if (!response.ok) {
    throw new Error(`Generated image URL could not be downloaded for output-size validation: ${response.status}`);
  }

  const blob = await response.blob();
  const mimeType = blob.type || fallbackMimeType;
  return {
    dataUrl: await blobToDataUrl(blob),
    mimeType,
  };
}

function canvasToDataUrl(canvas: HTMLCanvasElement, mimeType: string): Promise<string> {
  if (mimeType === 'image/jpeg' || mimeType === 'image/webp') {
    return Promise.resolve(canvas.toDataURL(mimeType, 0.95));
  }
  return Promise.resolve(canvas.toDataURL('image/png'));
}

function averageCornerColor(source: HTMLImageElement) {
  const sourceWidth = source.naturalWidth || source.width;
  const sourceHeight = source.naturalHeight || source.height;
  const sampleSize = Math.max(2, Math.min(24, Math.floor(Math.min(sourceWidth, sourceHeight) / 8)));
  const sampleCanvas = document.createElement('canvas');
  sampleCanvas.width = sampleSize * 4;
  sampleCanvas.height = sampleSize;
  const sampleContext = sampleCanvas.getContext('2d', { willReadFrequently: true });
  if (!sampleContext) {
    return '#111111';
  }

  try {
    sampleContext.drawImage(source, 0, 0, sampleSize, sampleSize, 0, 0, sampleSize, sampleSize);
    sampleContext.drawImage(source, sourceWidth - sampleSize, 0, sampleSize, sampleSize, sampleSize, 0, sampleSize, sampleSize);
    sampleContext.drawImage(source, 0, sourceHeight - sampleSize, sampleSize, sampleSize, sampleSize * 2, 0, sampleSize, sampleSize);
    sampleContext.drawImage(source, sourceWidth - sampleSize, sourceHeight - sampleSize, sampleSize, sampleSize, sampleSize * 3, 0, sampleSize, sampleSize);
    const pixels = sampleContext.getImageData(0, 0, sampleCanvas.width, sampleCanvas.height).data;
    let red = 0;
    let green = 0;
    let blue = 0;
    let count = 0;
    for (let index = 0; index < pixels.length; index += 4) {
      red += pixels[index];
      green += pixels[index + 1];
      blue += pixels[index + 2];
      count += 1;
    }
    return `rgb(${Math.round(red / count)}, ${Math.round(green / count)}, ${Math.round(blue / count)})`;
  } catch {
    return '#111111';
  }
}

async function enforceImageDimensions(
  image: NormalizedImage,
  target: { width: number; height: number },
  outputFit: ImageOutputFit,
  signal?: AbortSignal,
  options?: DimensionEnforcementOptions,
): Promise<NormalizedImage> {
  const fallbackMimeType = image.mimeType ?? dataUrlMimeType(image.dataUrl);
  const sourceImage = await imageSourceForDimensionEnforcement(image, fallbackMimeType, signal);
  if (!sourceImage) {
    return {
      ...image,
      mimeType: fallbackMimeType,
      finalWidth: image.finalWidth ?? image.width,
      finalHeight: image.finalHeight ?? image.height,
      postProcessed: image.postProcessed ?? false,
    };
  }

  const source = await loadImage(sourceImage.dataUrl);
  const sourceWidth = source.naturalWidth || source.width;
  const sourceHeight = source.naturalHeight || source.height;
  if (!sourceWidth || !sourceHeight) {
    throw new Error('Generated image decoded without readable pixel dimensions.');
  }

  if (sourceWidth === target.width && sourceHeight === target.height) {
    return {
      ...image,
      dataUrl: sourceImage.dataUrl,
      mimeType: sourceImage.mimeType,
      width: sourceWidth,
      height: sourceHeight,
      sourceWidth,
      sourceHeight,
      finalWidth: sourceWidth,
      finalHeight: sourceHeight,
      postProcessed: false,
    };
  }

  if (options?.preventPostProcess || (options?.preventUpscale && (target.width > sourceWidth || target.height > sourceHeight))) {
    return {
      ...image,
      dataUrl: sourceImage.dataUrl,
      mimeType: sourceImage.mimeType,
      width: sourceWidth,
      height: sourceHeight,
      sourceWidth,
      sourceHeight,
      finalWidth: sourceWidth,
      finalHeight: sourceHeight,
      postProcessed: false,
    };
  }

  const targetRatio = target.width / target.height;
  const sourceRatio = sourceWidth / sourceHeight;
  const canvas = document.createElement('canvas');
  canvas.width = target.width;
  canvas.height = target.height;
  const context = canvas.getContext('2d');
  if (!context) {
    return {
      ...image,
      mimeType: fallbackMimeType,
      width: sourceWidth,
      height: sourceHeight,
      sourceWidth,
      sourceHeight,
      finalWidth: sourceWidth,
      finalHeight: sourceHeight,
      postProcessed: false,
    };
  }

  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';

  if (outputFit === 'contain') {
    const scale = Math.min(target.width / sourceWidth, target.height / sourceHeight);
    const drawWidth = Math.round(sourceWidth * scale);
    const drawHeight = Math.round(sourceHeight * scale);
    const drawX = Math.round((target.width - drawWidth) / 2);
    const drawY = Math.round((target.height - drawHeight) / 2);
    context.fillStyle = averageCornerColor(source);
    context.fillRect(0, 0, target.width, target.height);
    context.drawImage(source, 0, 0, sourceWidth, sourceHeight, drawX, drawY, drawWidth, drawHeight);
  } else {
    let cropWidth = sourceWidth;
    let cropHeight = sourceHeight;
    if (sourceRatio > targetRatio) {
      cropWidth = Math.round(sourceHeight * targetRatio);
    } else if (sourceRatio < targetRatio) {
      cropHeight = Math.round(sourceWidth / targetRatio);
    }

    const cropX = Math.max(0, Math.round((sourceWidth - cropWidth) / 2));
    const cropY = Math.max(0, Math.round((sourceHeight - cropHeight) / 2));
    context.drawImage(source, cropX, cropY, cropWidth, cropHeight, 0, 0, target.width, target.height);
  }

  return {
    dataUrl: await canvasToDataUrl(canvas, sourceImage.mimeType),
    mimeType: sourceImage.mimeType === 'image/jpeg' || sourceImage.mimeType === 'image/webp' ? sourceImage.mimeType : 'image/png',
    width: target.width,
    height: target.height,
    sourceWidth,
    sourceHeight,
    finalWidth: target.width,
    finalHeight: target.height,
    postProcessed: true,
  };
}

function stripModelDisplaySuffix(model: string) {
  return model
    .replace(/\s*(?:\[[^\]]+\]|\([^)]*\)|（[^）]*）)\s*$/g, '')
    .trim();
}

function isGeminiLikeImageModel(model?: string) {
  const compact = stripModelDisplaySuffix(model ?? '').toLowerCase().replace(/[\s_-]+/g, '');
  return compact.includes('gemini') || compact.includes('nanobanana');
}

function shouldPreventGeminiOutputUpscale(input: GenerateImageInput) {
  return input.providerType === 'gemini' || isGeminiLikeImageModel(input.model);
}

function geminiUpscalePreventionWarning(
  images: NormalizedImage[],
  target: { width: number; height: number; imageSize?: string },
) {
  const image = images.find((item) => (
    item.sourceWidth &&
    item.sourceHeight &&
    !item.postProcessed &&
    (target.width > item.sourceWidth || target.height > item.sourceHeight)
  ));
  if (!image?.sourceWidth || !image.sourceHeight) {
    return undefined;
  }

  return [
    `Gemini 通道返回 ${image.sourceWidth} x ${image.sourceHeight}，低于请求的 ${target.imageSize ?? '目标尺寸'} ${target.width} x ${target.height}。`,
    '已保留原始像素，避免本地拉伸成伪 4K；请检查该通道是否真正转发 Gemini imageSize=4K / responseFormat.image.imageSize 参数。',
  ].join('');
}

function geminiOutputSpecError(
  images: NormalizedImage[],
  target: { width: number; height: number; imageSize?: string; aspectRatio?: string },
) {
  const image = images.find((item) => item.sourceWidth !== target.width || item.sourceHeight !== target.height);
  if (!image?.sourceWidth || !image.sourceHeight) {
    return undefined;
  }

  return [
    `Gemini 通道返回 ${image.sourceWidth} x ${image.sourceHeight}，不符合请求的 ${target.aspectRatio ?? '目标比例'} / ${target.imageSize ?? '目标尺寸'} ${target.width} x ${target.height}。`,
    '已拒绝保存这张图，避免把 1:1 或低分辨率结果当成真 4K。请检查该通道是否真正转发 generationConfig.responseFormat.image.aspectRatio/imageSize 或 extra_body.google.image_config.aspect_ratio/image_size。',
  ].join('');
}

async function enforceImageOutputSpec(result: GenerateImageResult, input: GenerateImageInput): Promise<GenerateImageResult> {
  if (!result.ok) {
    return result;
  }

  const target = resolveImageGenerationInputDimensions(input);
  if (!target) {
    return result;
  }

  const images = result.images?.length
    ? result.images
    : result.imageDataUrl
      ? [{
        dataUrl: result.imageDataUrl,
        mimeType: result.mimeType ?? dataUrlMimeType(result.imageDataUrl),
        width: result.width,
        height: result.height,
        sourceWidth: result.sourceWidth,
        sourceHeight: result.sourceHeight,
        finalWidth: result.finalWidth,
        finalHeight: result.finalHeight,
        postProcessed: result.postProcessed,
      }]
      : [];
  if (!images.length) {
    return result;
  }

  const preventGeminiPostProcess = shouldPreventGeminiOutputUpscale(input);
  const normalizedImages = await Promise.all(images.map((image) => enforceImageDimensions(
    image,
    target,
    input.outputFit ?? 'cover',
    input.signal,
    { preventPostProcess: preventGeminiPostProcess },
  )));
  const specError = preventGeminiPostProcess ? geminiOutputSpecError(normalizedImages, target) : undefined;
  if (specError) {
    return {
      ...result,
      ok: false,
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
      error: [result.error, specError].filter(Boolean).join('\n'),
    };
  }
  const error = result.error;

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
    error,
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

function isOpenAICompatibleChatImageModel(model?: string) {
  const cleanModel = (model ?? '').trim().toLowerCase();
  const compactModel = cleanModel.replace(/[\s_-]+/g, '');
  return compactModel.includes('gemini') || compactModel.includes('nanobanana');
}

function shouldUseOpenAICompatibleChatImage(provider: ImageProviderConfig, model?: string) {
  return isOpenAICompatibleImageGateway(provider) && isOpenAICompatibleChatImageModel(model || provider.model);
}

function normalizeImageModelForRequest(model?: string) {
  return (model ?? '').trim();
}

function normalizeModelKey(model: string) {
  return model.trim().toLowerCase().replace(/^models\//, '');
}

function compactModelKey(model: string) {
  return normalizeModelKey(stripModelDisplaySuffix(model)).replace(/[\s_-]+/g, '');
}

function modelChannelUnavailable(error?: string) {
  return Boolean(error && /(\u65e0\u53ef\u7528\u6e20\u9053|\u6ca1\u6709\u53ef\u7528\u6e20\u9053|\u6682\u65e0\u53ef\u7528\u6e20\u9053|\u672a\u627e\u5230\u53ef\u7528\u6e20\u9053|\u4e0d\u53ef\u7528\u6e20\u9053|\u6e20\u9053.+\u4e0d\u53ef\u7528|\u6a21\u578b.+\u4e0d\u53ef\u7528|no available channel|under group|model.+(not found|not available|does not exist|unsupported|not\s+supported|not\s+support)|(?:unsupported|not\s+supported|not\s+support).+model|only\s+imagen\s+models|invalid.+model|channel.+model)/i.test(error));
}

function openAICompatibleGeminiAliasRetryable(error?: string) {
  return Boolean(error && /(authentication fails|api key.+invalid|invalid.+api key|unauthorized|permission denied|forbidden|request failed with (401|403))/i.test(error));
}

function transientImageGenerationUnavailable(error?: string) {
  return Boolean(error && /(cpu.+overload|overload|server.+busy|temporarily unavailable|try again|too many requests|rate limit|request failed with (429|500|502|503|504)|responseStreamDisconnected|stream\s+(?:error:\s*)?(?:disconnected|closed)|disconnected before completion|stream closed before response)/i.test(error));
}

function waitForTransientImageRetry(attempt: number, signal?: AbortSignal) {
  const delayMs = 1200 + attempt * 1800;
  return new Promise<void>((resolve) => {
    if (signal?.aborted) {
      resolve();
      return;
    }
    let timeoutId: number | undefined;
    const abort = () => {
      if (timeoutId !== undefined) {
        window.clearTimeout(timeoutId);
      }
      resolve();
    };
    timeoutId = window.setTimeout(() => {
      signal?.removeEventListener('abort', abort);
      resolve();
    }, delayMs);
    signal?.addEventListener('abort', abort, { once: true });
  });
}

async function generateImageWithTransientRetry(
  provider: ImageProviderConfig,
  input: Omit<GenerateImageInput, 'baseUrl' | 'apiKey' | 'providerType'>,
) {
  const maxRetries = 2;
  let lastResult: GenerateImageResult | undefined;

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    const aborted = imageRequestAbortResult(input);
    if (aborted) {
      return aborted;
    }
    const result = await generateImage(provider, input);
    lastResult = result;

    if (result.ok || !transientImageGenerationUnavailable(result.error) || attempt === maxRetries) {
      return result;
    }

    await waitForTransientImageRetry(attempt, input.signal);
  }

  return lastResult ?? { ok: false, model: input.model, error: 'Image generation failed.' };
}

function modelRetryCandidates(provider: ImageProviderConfig, requestedModel: string) {
  function aliasesFor(model: string) {
    const compact = compactModelKey(model);
    const trimmed = model.trim();
    const hasDisplaySuffix = stripModelDisplaySuffix(trimmed) !== trimmed;
    if (compact === 'nanobanana2' || compact === 'gemini3.1flashimage' || compact === 'gemini3.1flashimagepreview') {
      const aliases = [
        'nanobanana2',
        'nano-banana-2',
        'gemini-3.1-flash-image',
        'gemini-3.1-flash-image-preview',
        'gemini-2.5-flash-image',
      ];
      return hasDisplaySuffix ? ['gemini-3.1-flash-image', ...aliases, model] : [model, ...aliases];
    }
    if (compact === 'nanobananapro' || compact === 'gemini3proimage' || compact === 'gemini3proimagepreview') {
      const aliases = [
        'nanobananapro',
        'nano-banana-pro',
        'gemini-3-pro-image',
        'gemini-3-pro-image-preview',
      ];
      return hasDisplaySuffix ? ['gemini-3-pro-image', ...aliases, model] : [model, ...aliases];
    }
    if (compact === 'nanobanana' || compact === 'gemini2.5flashimage') {
      const aliases = [
        'nano-banana',
        'gemini-2.5-flash-image',
      ];
      return hasDisplaySuffix ? ['gemini-2.5-flash-image', ...aliases, model] : [model, ...aliases];
    }
    return [model];
  }

  const requested = normalizeImageModelForRequest(requestedModel);
  const providerDefault = normalizeImageModelForRequest(provider.model);
  const models = [
    requested,
    providerDefault && normalizeModelKey(providerDefault) !== normalizeModelKey(requested) ? providerDefault : '',
  ]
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

function shouldTryNextOpenAICompatibleGeminiAlias(error?: string) {
  return modelChannelUnavailable(error) || openAICompatibleGeminiAliasRetryable(error);
}

function canFallbackToOpenAICompatibleImageEndpoint(request: GenerateImageInput) {
  return !request.referenceImages?.length && !request.maskImage;
}

function appendModelRouteDiagnostic(result: GenerateImageResult, models: string[]) {
  if (!modelChannelUnavailable(result.error) && !openAICompatibleGeminiAliasRetryable(result.error)) {
    return result;
  }

  return {
    ...result,
    error: [
      result.error,
      `Tried model aliases: ${models.join(', ')}.`,
      'The image gateway rejected the requested model route or alias. The API key may still be valid for other configured image models; use a model id shown by this API website, or enable the image model channel for this key/group.',
    ].filter(Boolean).join(' '),
  };
}

function appendRouteFallbackDiagnostic(
  result: GenerateImageResult,
  routes: Array<{ route: string; error?: string }>,
) {
  if (result.ok) {
    return result;
  }

  const routeErrors = routes
    .filter((route) => route.error?.trim())
    .reduce<Array<{ route: string; error: string }>>((unique, route) => {
      const error = route.error!.trim();
      const errorKey = error.replace(/\s*\(request id:[^)]+\)/gi, '').toLowerCase();
      if (!unique.some((item) => item.error.replace(/\s*\(request id:[^)]+\)/gi, '').toLowerCase() === errorKey)) {
        unique.push({ route: route.route, error });
      }
      return unique;
    }, [])
    .map((route) => `${route.route}: ${route.error}`);

  if (routeErrors.length <= 1) {
    return result;
  }

  return {
    ...result,
    error: [
      result.error,
      `Route diagnostics: ${routeErrors.join(' | ')}`,
    ].filter(Boolean).join(' '),
  };
}

function removeReferenceImagesForTextOnlyFallback(
  request: GenerateImageInput,
): GenerateImageInput {
  const { referenceImages: _referenceImages, maskImage: _maskImage, editMode: _editMode, ...textOnlyRequest } = request;
  return textOnlyRequest;
}

async function generateOpenAICompatibleImageEndpointWithAliases(
  request: GenerateImageInput,
  models: string[],
) {
  let lastResult: GenerateImageResult | undefined;

  for (const model of models) {
    const candidateRequest = { ...request, providerType: 'openai' as const, model };
    const result = await generateOpenAIImage(candidateRequest);
    if (result.ok) {
      return enforceImageOutputSpec({ ...result, model }, candidateRequest);
    }

    lastResult = { ...result, model };
    if (!shouldTryNextOpenAICompatibleGeminiAlias(result.error)) {
      break;
    }
  }

  return lastResult;
}

function imageProviderTestSize(provider: ImageProviderConfig): NonNullable<GenerateImageInput['imageSize']> {
  const model = normalizeOpenAIImageModel(provider.model);
  if (isOpenAICompatibleImageGateway(provider) && isOpenAIImageModel(model)) {
    return openAIImageSizeForModel(model, '2K');
  }

  return '1K';
}

function normalizeOpenAIImageGatewayRequest(provider: ImageProviderConfig, request: GenerateImageInput): GenerateImageInput {
  if (!isOpenAICompatibleImageGateway(provider) || !isOpenAIImageModel(request.model)) {
    return request;
  }

  const model = normalizeOpenAIImageModel(request.model, request.imageSize);
  const imageSize = openAIImageSizeForModel(model, request.imageSize);
  const resolvedDimensions = resolveOpenAIImageGenerationInputDimensions(model, {
    aspectRatio: request.aspectRatio,
    imageSize,
    targetDimensions: request.targetDimensions,
  });
  const targetDimensions = resolvedDimensions ?? request.targetDimensions;

  return {
    ...request,
    model,
    aspectRatio: resolvedDimensions?.aspectRatio ?? request.aspectRatio,
    imageSize,
    targetDimensions,
  };
}

export async function generateImage(provider: ImageProviderConfig, input: Omit<GenerateImageInput, 'baseUrl' | 'apiKey' | 'providerType'>) {
  const aborted = imageRequestAbortResult(input);
  if (aborted) {
    return aborted;
  }

  const model = normalizeImageModelForRequest(input.model || provider.model);
  const useOpenAIImageDimensions = isOpenAICompatibleImageGateway(provider) && isOpenAIImageModel(model);
  const request = {
    ...input,
    targetDimensions: input.targetDimensions ?? (useOpenAIImageDimensions ? undefined : resolveImageGenerationInputDimensions(input)),
    providerType: provider.type,
    baseUrl: provider.baseUrl.trim(),
    apiKey: provider.apiKey.trim(),
    model,
  };
  const openAIImageRequest = normalizeOpenAIImageGatewayRequest(provider, request);

  if (shouldUseOpenAICompatibleChatImage(provider, request.model)) {
    let lastResult: GenerateImageResult | undefined;
    let chatRouteError: string | undefined;
    let imageRouteError: string | undefined;
    const candidates = modelRetryCandidates(provider, request.model);
    for (const model of candidates) {
      const candidateRequest = { ...request, model };
      const result = await generateOpenAIChatImage({ ...candidateRequest, providerType: 'openai' });
      if (result.ok) {
        const enforcedResult = await enforceImageOutputSpec({ ...result, model }, candidateRequest);
        if (enforcedResult.ok) {
          return enforcedResult;
        }
        lastResult = enforcedResult;
        break;
      }
      lastResult = { ...result, model };
      if (!shouldTryNextOpenAICompatibleGeminiAlias(result.error)) {
        break;
      }
    }

    chatRouteError = lastResult?.error;

    if (canFallbackToOpenAICompatibleImageEndpoint(request)) {
      const imageEndpointResult = await generateOpenAICompatibleImageEndpointWithAliases(request, candidates);
      if (imageEndpointResult?.ok) {
        return imageEndpointResult;
      }
      imageRouteError = imageEndpointResult?.error;
      lastResult = imageEndpointResult ?? lastResult;
    } else if (lastResult && shouldTryNextOpenAICompatibleGeminiAlias(lastResult.error)) {
      const textOnlyRequest = removeReferenceImagesForTextOnlyFallback(request);
      const imageEndpointResult = await generateOpenAICompatibleImageEndpointWithAliases(textOnlyRequest, candidates);
      if (imageEndpointResult?.ok) {
        return imageEndpointResult;
      }
      imageRouteError = imageEndpointResult?.error;
      lastResult = imageEndpointResult ?? lastResult;
    }

    return lastResult
      ? appendRouteFallbackDiagnostic(
        appendModelRouteDiagnostic(lastResult, candidates),
        [
          { route: '/chat/completions', error: chatRouteError },
          { route: '/images/generations', error: imageRouteError },
        ],
      )
      : { ok: false, model: request.model, error: 'Image generation failed.' };
  }

  if (isOpenAICompatibleImageGateway(provider)) {
    const result = await generateOpenAIImage({ ...openAIImageRequest, providerType: 'openai' });
    return enforceImageOutputSpec({ ...result, model: result.model ?? openAIImageRequest.model }, openAIImageRequest);
  }

  const result = await generateGeminiImage(request);
  return enforceImageOutputSpec({ ...result, model: request.model }, request);
}

export async function generateImagesByCount(
  provider: ImageProviderConfig,
  input: Omit<GenerateImageInput, 'baseUrl' | 'apiKey' | 'providerType'>,
): Promise<GenerateImageResult> {
  const count = normalizeGenerationCount(input.count);
  const singleImageInput = { ...input, count: 1 };

  const aborted = imageRequestAbortResult(input);
  if (aborted) {
    return aborted;
  }

  if (count === 1) {
    return generateImageWithTransientRetry(provider, singleImageInput);
  }

  const concurrency = Math.min(IMAGE_GENERATION_BATCH_CONCURRENCY, count);
  const results: Array<{ index: number; result: GenerateImageResult }> = [];
  let nextIndex = 0;

  async function runNext() {
    while (nextIndex < count) {
      const aborted = imageRequestAbortResult(singleImageInput);
      if (aborted) {
        results.push({ index: nextIndex, result: aborted });
        nextIndex += 1;
        return;
      }
      const index = nextIndex;
      nextIndex += 1;
      let result: GenerateImageResult;
      try {
        result = await generateImageWithTransientRetry(provider, singleImageInput);
      } catch (error) {
        result = {
          ok: false,
          model: singleImageInput.model,
          error: error instanceof Error ? error.message : 'Image generation failed.',
        };
      }
      results.push({ index, result });
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => runNext()));
  results.sort((a, b) => a.index - b.index);

  const images: NormalizedImage[] = [];
  const rawResults: unknown[] = [];
  const textParts: string[] = [];
  const errors: string[] = [];
  let completedModel = input.model || provider.model;
  let completedRequestedModel = input.model || provider.model;
  let completedRoutedModel: string | undefined;

  results.forEach(({ index, result }) => {
    completedModel = result.model ?? completedModel;
    completedRequestedModel = result.requestedModel ?? completedRequestedModel;
    completedRoutedModel = result.routedModel ?? result.model ?? completedRoutedModel;
    if (result.raw !== undefined) {
      rawResults.push(result.raw);
    }
    if (result.text?.trim()) {
      textParts.push(result.text.trim());
    }

    if (!result.ok) {
      errors.push(`Image generation ${index + 1}/${count} failed: ${result.error ?? 'Unknown image generation error.'}`);
      return;
    }

    const generatedImages = imagesFromGenerationResult(result);
    if (!generatedImages.length) {
      errors.push(`Image generation ${index + 1}/${count} did not return image data.`);
      return;
    }

    images.push(generatedImages[0]);
  });

  if (!images.length) {
    return {
      ok: false,
      model: completedModel,
      error: errors[0] ?? 'Image generation failed.',
      raw: rawResults.length ? rawResults : undefined,
    };
  }

  return {
    ok: true,
    model: completedModel,
    requestedModel: completedRequestedModel,
    routedModel: completedRoutedModel,
    imageDataUrl: images[0]?.dataUrl,
    images,
    mimeType: images[0]?.mimeType,
    width: images[0]?.width,
    height: images[0]?.height,
    sourceWidth: images[0]?.sourceWidth,
    sourceHeight: images[0]?.sourceHeight,
    finalWidth: images[0]?.finalWidth,
    finalHeight: images[0]?.finalHeight,
    postProcessed: images[0]?.postProcessed,
    text: textParts.length ? textParts.join('\n\n') : undefined,
    error: errors.length ? errors.join('\n') : undefined,
    raw: rawResults.length ? rawResults : undefined,
  };
}

export async function testImageProvider(
  provider: ImageProviderConfig,
  options?: { referenceImages?: GenerateImageInput['referenceImages'] },
): Promise<GenerateImageResult> {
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
    prompt: options?.referenceImages?.length ? IMAGE_PROVIDER_REFERENCE_TEST_PROMPT : IMAGE_PROVIDER_TEST_PROMPT,
    model: provider.model,
    aspectRatio: '1:1',
    imageSize: imageProviderTestSize(provider),
    count: 1,
    referenceImages: options?.referenceImages,
  });

  if (!result.ok) {
    return result;
  }

  return {
    ok: true,
    model: result.model ?? provider.model,
    text: options?.referenceImages?.length
      ? `Image generation probe succeeded with ${options.referenceImages.length} reference image(s). The test image was generated and discarded.`
      : 'Image generation probe succeeded. The test image was generated and discarded.',
  };
}
