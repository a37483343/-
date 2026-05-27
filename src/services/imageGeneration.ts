import { generateGeminiImage, generateOpenAIChatImage, generateOpenAIImage } from './llm';
import { resolveImageGenerationInputDimensions } from './imageDimensions';
import type { GenerateImageInput, GenerateImageResult } from './llm';
import type { ImageProviderConfig } from '../types';

type NormalizedImage = { dataUrl: string; mimeType: string; width?: number; height?: number };
type ImageOutputFit = NonNullable<GenerateImageInput['outputFit']>;
const IMAGE_PROVIDER_TEST_PROMPT = 'Connectivity test image: a simple green check mark on a plain light background. No text.';
const IMAGE_OUTPUT_DECODE_TIMEOUT_MS = 30000;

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
  image: { dataUrl: string; mimeType?: string },
  target: { width: number; height: number },
  outputFit: ImageOutputFit,
): Promise<NormalizedImage> {
  const fallbackMimeType = image.mimeType ?? dataUrlMimeType(image.dataUrl);
  if (!image.dataUrl.startsWith('data:image/')) {
    return { ...image, mimeType: fallbackMimeType };
  }

  const source = await loadImage(image.dataUrl);
  const sourceWidth = source.naturalWidth || source.width;
  const sourceHeight = source.naturalHeight || source.height;
  if (!sourceWidth || !sourceHeight) {
    throw new Error('Generated image decoded without readable pixel dimensions.');
  }

  if (sourceWidth === target.width && sourceHeight === target.height) {
    return {
      ...image,
      mimeType: fallbackMimeType,
      width: sourceWidth,
      height: sourceHeight,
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
    dataUrl: await canvasToDataUrl(canvas, fallbackMimeType),
    mimeType: fallbackMimeType === 'image/jpeg' || fallbackMimeType === 'image/webp' ? fallbackMimeType : 'image/png',
    width: target.width,
    height: target.height,
  };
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
      ? [{ dataUrl: result.imageDataUrl, mimeType: result.mimeType ?? dataUrlMimeType(result.imageDataUrl) }]
      : [];
  if (!images.length) {
    return result;
  }

  const normalizedImages = await Promise.all(images.map((image) => enforceImageDimensions(image, target, input.outputFit ?? 'cover')));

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

function normalizeModelKey(model: string) {
  return model.trim().toLowerCase().replace(/^models\//, '');
}

function compactModelKey(model: string) {
  return normalizeModelKey(model).replace(/[\s_-]+/g, '');
}

function modelChannelUnavailable(error?: string) {
  return Boolean(error && /no available channel|under group|model.+(not found|not available|does not exist|unsupported)|unsupported.+model|invalid.+model|channel.+model/i.test(error));
}

function openAICompatibleGeminiAliasRetryable(error?: string) {
  return Boolean(error && /(authentication fails|api key.+invalid|invalid.+api key|unauthorized|permission denied|forbidden|request failed with (401|403))/i.test(error));
}

function transientImageGenerationUnavailable(error?: string) {
  return Boolean(error && /(cpu.+overload|overload|server.+busy|temporarily unavailable|try again|too many requests|rate limit|request failed with (429|500|502|503|504))/i.test(error));
}

function waitForTransientImageRetry(attempt: number) {
  const delayMs = 1200 + attempt * 1800;
  return new Promise<void>((resolve) => {
    window.setTimeout(resolve, delayMs);
  });
}

async function generateImageWithTransientRetry(
  provider: ImageProviderConfig,
  input: Omit<GenerateImageInput, 'baseUrl' | 'apiKey' | 'providerType'>,
) {
  const maxRetries = 2;
  let lastResult: GenerateImageResult | undefined;

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    const result = await generateImage(provider, input);
    lastResult = result;

    if (result.ok || !transientImageGenerationUnavailable(result.error) || attempt === maxRetries) {
      return result;
    }

    await waitForTransientImageRetry(attempt);
  }

  return lastResult ?? { ok: false, model: input.model, error: 'Image generation failed.' };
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
        'nanobananapro',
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

function removeReferenceImagesForTextOnlyFallback(
  request: GenerateImageInput,
): GenerateImageInput {
  const { referenceImages: _referenceImages, ...textOnlyRequest } = request;
  return textOnlyRequest;
}

export async function generateImage(provider: ImageProviderConfig, input: Omit<GenerateImageInput, 'baseUrl' | 'apiKey' | 'providerType'>) {
  const request = {
    ...input,
    targetDimensions: input.targetDimensions ?? resolveImageGenerationInputDimensions(input),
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
        return enforceImageOutputSpec({ ...result, model }, candidateRequest);
      }
      lastResult = { ...result, model };
      if (!shouldTryNextOpenAICompatibleGeminiAlias(result.error)) {
        break;
      }
    }

    if (!request.referenceImages?.length) {
      for (const model of candidates) {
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
    } else if (lastResult && shouldTryNextOpenAICompatibleGeminiAlias(lastResult.error)) {
      const textOnlyRequest = removeReferenceImagesForTextOnlyFallback(request);
      for (const model of candidates) {
        const candidateRequest = { ...textOnlyRequest, providerType: 'openai' as const, model };
        const result = await generateOpenAIImage(candidateRequest);
        if (result.ok) {
          return enforceImageOutputSpec({ ...result, model }, candidateRequest);
        }
        lastResult = { ...result, model };
        if (!shouldTryNextOpenAICompatibleGeminiAlias(result.error)) {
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
    return enforceImageOutputSpec({ ...result, model: request.model }, request);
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

  if (count === 1) {
    return generateImageWithTransientRetry(provider, singleImageInput);
  }

  const images: NormalizedImage[] = [];
  const rawResults: unknown[] = [];
  const textParts: string[] = [];
  let completedModel = input.model || provider.model;

  for (let index = 0; index < count; index += 1) {
    const result = await generateImageWithTransientRetry(provider, { ...singleImageInput, model: completedModel });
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
