import type { GenerateImageInput, ImageGenerationSize } from './types';
import { resolveImageGenerationDimensions } from '../imageDimensions';

export const OPENAI_IMAGE_MODEL_LEGACY = 'gpt-image-2';
export const OPENAI_IMAGE_MODEL_2K = 'gpt-image-2-2k';
export const OPENAI_IMAGE_MODEL_4K = 'gpt-image-2-4k';
export const OPENAI_IMAGE_DEFAULT_MODEL = OPENAI_IMAGE_MODEL_2K;
export const OPENAI_IMAGE_MODELS = [OPENAI_IMAGE_MODEL_2K, OPENAI_IMAGE_MODEL_4K] as const;

type OpenAIImageAspectRatio = NonNullable<GenerateImageInput['aspectRatio']>;
type OpenAIImageInternalModel = typeof OPENAI_IMAGE_MODEL_2K | typeof OPENAI_IMAGE_MODEL_4K;

export interface OpenAIImageGenerationDimensions {
  width: number;
  height: number;
  size: `${number}x${number}`;
  aspectRatio?: OpenAIImageAspectRatio;
  imageSize: ImageGenerationSize;
}

const OPENAI_IMAGE_INTERNAL_MODELS = [OPENAI_IMAGE_MODEL_2K, OPENAI_IMAGE_MODEL_4K] as const;
const OPENAI_IMAGE_DIMENSIONS: Record<
  ImageGenerationSize,
  Record<'square' | 'portrait' | 'tallPortrait' | 'landscape' | 'wideLandscape', Pick<OpenAIImageGenerationDimensions, 'width' | 'height'>>
> = {
  '1K': {
    square: { width: 1024, height: 1024 },
    portrait: { width: 1024, height: 1536 },
    tallPortrait: { width: 1080, height: 1920 },
    landscape: { width: 1536, height: 1024 },
    wideLandscape: { width: 1920, height: 1080 },
  },
  '2K': {
    square: { width: 1440, height: 1440 },
    portrait: { width: 1024, height: 1536 },
    tallPortrait: { width: 1080, height: 1920 },
    landscape: { width: 1536, height: 1024 },
    wideLandscape: { width: 1920, height: 1080 },
  },
  '4K': {
    square: { width: 2880, height: 2880 },
    portrait: { width: 2048, height: 3072 },
    tallPortrait: { width: 2160, height: 3840 },
    landscape: { width: 3072, height: 2048 },
    wideLandscape: { width: 3840, height: 2160 },
  },
};

function imageDimensionSize(width: number, height: number): `${number}x${number}` {
  return `${width}x${height}`;
}

function openAIImageDimensionKey(aspectRatio: OpenAIImageAspectRatio) {
  if (aspectRatio === '1:1') {
    return 'square';
  }
  if (aspectRatio === '9:16') {
    return 'tallPortrait';
  }
  if (aspectRatio === '16:9' || aspectRatio === '21:9') {
    return 'wideLandscape';
  }
  if (aspectRatio === '2:3' || aspectRatio === '3:4' || aspectRatio === '4:5') {
    return 'portrait';
  }
  return 'landscape';
}

export function openAIImageModelForSize(imageSize?: ImageGenerationSize) {
  return imageSize === '4K' ? OPENAI_IMAGE_MODEL_4K : OPENAI_IMAGE_MODEL_2K;
}

export function normalizeOpenAIImageModel(model?: string, imageSize?: ImageGenerationSize) {
  const cleanModel = model?.trim();
  if (!cleanModel || cleanModel === OPENAI_IMAGE_MODEL_LEGACY) {
    return openAIImageModelForSize(imageSize);
  }
  return cleanModel;
}

export function openAIImageApiModel(model: string) {
  return model;
}

export function openAIImageSizeForModel(model: string, imageSize?: ImageGenerationSize): ImageGenerationSize {
  if (model === OPENAI_IMAGE_MODEL_4K) {
    return '4K';
  }
  if (model === OPENAI_IMAGE_MODEL_2K) {
    return '2K';
  }
  return imageSize ?? '2K';
}

export function isOpenAIImageModel(model?: string) {
  const cleanModel = model?.trim();
  return cleanModel === OPENAI_IMAGE_MODEL_LEGACY ||
    OPENAI_IMAGE_INTERNAL_MODELS.includes(cleanModel as OpenAIImageInternalModel);
}

export function canonicalOpenAIImageModel(model?: string) {
  const cleanModel = model?.trim() ?? '';
  return cleanModel && isOpenAIImageModel(cleanModel) ? normalizeOpenAIImageModel(cleanModel) : cleanModel;
}

export function resolveOpenAIImageGenerationDimensions(
  model?: string,
  aspectRatio?: OpenAIImageAspectRatio,
  imageSize?: ImageGenerationSize,
): OpenAIImageGenerationDimensions | undefined {
  if (!aspectRatio) {
    return undefined;
  }

  const normalizedModel = normalizeOpenAIImageModel(model, imageSize);
  if (!isOpenAIImageModel(normalizedModel)) {
    return undefined;
  }

  const normalizedSize = openAIImageSizeForModel(normalizedModel, imageSize);
  const dimensions = OPENAI_IMAGE_DIMENSIONS[normalizedSize]?.[openAIImageDimensionKey(aspectRatio)] ??
    resolveImageGenerationDimensions(aspectRatio, normalizedSize);
  if (!dimensions) {
    return undefined;
  }

  return {
    ...dimensions,
    size: imageDimensionSize(dimensions.width, dimensions.height),
    aspectRatio,
    imageSize: normalizedSize,
  };
}

export function resolveOpenAIImageGenerationInputDimensions(
  model: string | undefined,
  input: Pick<GenerateImageInput, 'aspectRatio' | 'imageSize' | 'targetDimensions'>,
): OpenAIImageGenerationDimensions | undefined {
  return resolveOpenAIImageGenerationDimensions(model, input.aspectRatio, input.imageSize);
}

export function openAIImageGenerationSizeParam(
  model: string | undefined,
  input: Pick<GenerateImageInput, 'aspectRatio' | 'imageSize' | 'targetDimensions'>,
) {
  return resolveOpenAIImageGenerationInputDimensions(model, input)?.size ?? 'auto';
}

export function openAIImageModelLabel(model: string) {
  if (model === OPENAI_IMAGE_MODEL_2K || model === OPENAI_IMAGE_MODEL_LEGACY) {
    return 'GPT Image 2 (2K)';
  }
  if (model === OPENAI_IMAGE_MODEL_4K) {
    return 'GPT Image 2 (4K)';
  }
  if (isOpenAIImageModel(model)) {
    return 'GPT Image 2';
  }
  return model;
}
