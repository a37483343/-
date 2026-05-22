import { generateGeminiImage, generateOpenAIImage } from './llm';
import type { GenerateImageInput, GenerateImageResult } from './llm';
import type { ImageProviderConfig } from '../types';

const IMAGE_TEST_PROMPT = 'API connection test image: one simple green check mark on a plain white background, no text.';

type AspectRatio = NonNullable<GenerateImageInput['aspectRatio']>;
type NormalizedImage = { dataUrl: string; mimeType: string; width?: number; height?: number };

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
};

function dataUrlMimeType(dataUrl: string, fallback = 'image/png') {
  return dataUrl.match(/^data:([^;,]+);base64,/)?.[1] ?? fallback;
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

function createStableGeminiRequest(input: GenerateImageInput): GenerateImageInput {
  if (input.imageSize !== '4K') {
    return input;
  }

  // Direct 4K Gemini calls often fail in browser-based flows because the long request
  // can be terminated by the browser, proxy, or gateway before a readable response exists.
  return {
    ...input,
    imageSize: '2K',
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

export async function generateImage(provider: ImageProviderConfig, input: Omit<GenerateImageInput, 'baseUrl' | 'apiKey' | 'providerType'>) {
  const request = {
    ...input,
    providerType: provider.type,
    baseUrl: provider.baseUrl,
    apiKey: provider.apiKey,
    model: input.model || provider.model,
  };

  if (isOpenAICompatibleImageGateway(provider)) {
    return generateOpenAIImage({ ...request, providerType: 'openai' });
  }

  const result = await generateGeminiImage(createStableGeminiRequest(request));
  return enforceGeminiOutputSpec(result, request);
}

export async function testImageProvider(provider: ImageProviderConfig): Promise<GenerateImageResult> {
  return generateImage(provider, {
    prompt: IMAGE_TEST_PROMPT,
    model: provider.model,
    aspectRatio: '1:1',
    imageSize: '1K',
    count: 1,
  });
}
