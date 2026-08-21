import type { GenerateImageInput, ImageGenerationSize } from './types';
import { resolveImageGenerationDimensions } from '../imageDimensions';
import {
  defaultGptImageApiTargetDimensions,
  normalizeGptImageApiAspectRatio,
  normalizeGptImageApiTargetDimensions,
} from '../imageResolutionPresets';

export const OPENAI_IMAGE_MODEL_LEGACY = 'gpt-image-2';
export const OPENAI_IMAGE_MODEL_2K = 'gpt-image-2-2k';
export const OPENAI_IMAGE_MODEL_4K = 'gpt-image-2-4k';
export const OPENAI_IMAGE_DEFAULT_MODEL = OPENAI_IMAGE_MODEL_LEGACY;
export const OPENAI_IMAGE_MODELS = [OPENAI_IMAGE_MODEL_LEGACY] as const;

type OpenAIImageInputAspectRatio = NonNullable<GenerateImageInput['aspectRatio']>;
type OpenAIImageAspectRatio = Exclude<OpenAIImageInputAspectRatio, 'auto'>;
type OpenAIImageInternalModel =
  | typeof OPENAI_IMAGE_MODEL_LEGACY
  | typeof OPENAI_IMAGE_MODEL_2K
  | typeof OPENAI_IMAGE_MODEL_4K;

export interface OpenAIImageGenerationDimensions {
  width: number;
  height: number;
  size: `${number}x${number}`;
  aspectRatio?: OpenAIImageInputAspectRatio;
  imageSize: ImageGenerationSize;
}

const OPENAI_IMAGE_INTERNAL_MODELS = [OPENAI_IMAGE_MODEL_LEGACY, OPENAI_IMAGE_MODEL_2K, OPENAI_IMAGE_MODEL_4K] as const;
const OPENAI_IMAGE_DIMENSIONS: Record<
  ImageGenerationSize,
  Partial<Record<OpenAIImageAspectRatio, Pick<OpenAIImageGenerationDimensions, 'width' | 'height'>>>
> = {
  '1K': {
    '1:1': { width: 1024, height: 1024 },
    '2:3': { width: 1024, height: 1536 },
    '3:2': { width: 1536, height: 1024 },
    '3:4': { width: 768, height: 1024 },
    '4:3': { width: 1024, height: 768 },
    '4:5': { width: 768, height: 1024 },
    '5:4': { width: 1024, height: 768 },
    '9:16': { width: 720, height: 1280 },
    '16:9': { width: 1280, height: 720 },
    '21:9': { width: 1280, height: 640 },
    '2:1': { width: 1280, height: 640 },
    '1:2': { width: 640, height: 1280 },
    '3:1': { width: 1536, height: 512 },
    '1:3': { width: 512, height: 1536 },
  },
  '2K': {
    '1:1': { width: 2048, height: 2048 },
    '2:3': { width: 1536, height: 2304 },
    '3:2': { width: 2304, height: 1536 },
    '3:4': { width: 1536, height: 2048 },
    '4:3': { width: 2048, height: 1536 },
    '4:5': { width: 1536, height: 2048 },
    '5:4': { width: 2048, height: 1536 },
    '9:16': { width: 1440, height: 2560 },
    '16:9': { width: 2560, height: 1440 },
    '21:9': { width: 2560, height: 1280 },
    '2:1': { width: 2560, height: 1280 },
    '1:2': { width: 1280, height: 2560 },
    '3:1': { width: 3456, height: 1152 },
    '1:3': { width: 1152, height: 3456 },
  },
  '4K': {
    '1:1': { width: 2880, height: 2880 },
    '2:3': { width: 2048, height: 3072 },
    '3:2': { width: 3072, height: 2048 },
    '3:4': { width: 2048, height: 3072 },
    '4:3': { width: 3072, height: 2048 },
    '4:5': { width: 2048, height: 3072 },
    '5:4': { width: 3072, height: 2048 },
    '9:16': { width: 2160, height: 3840 },
    '16:9': { width: 3840, height: 2160 },
    '21:9': { width: 3840, height: 2160 },
    '2:1': { width: 3840, height: 1920 },
    '1:2': { width: 1920, height: 3840 },
    '3:1': { width: 3840, height: 1280 },
    '1:3': { width: 1280, height: 3840 },
  },
};

function imageDimensionSize(width: number, height: number): `${number}x${number}` {
  return `${width}x${height}`;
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
  return cleanModel && isOpenAIImageModel(cleanModel) ? OPENAI_IMAGE_MODEL_LEGACY : cleanModel;
}

export function resolveOpenAIImageGenerationDimensions(
  model?: string,
  aspectRatio?: OpenAIImageInputAspectRatio,
  imageSize?: ImageGenerationSize,
): OpenAIImageGenerationDimensions | undefined {
  if (!aspectRatio || aspectRatio === 'auto') {
    return undefined;
  }

  const normalizedModel = normalizeOpenAIImageModel(model, imageSize);
  if (!isOpenAIImageModel(normalizedModel)) {
    return undefined;
  }

  const normalizedSize = openAIImageSizeForModel(normalizedModel, imageSize);
  const normalizedAspectRatio = normalizeGptImageApiAspectRatio(aspectRatio, normalizedSize);
  const apiDimensions = defaultGptImageApiTargetDimensions(normalizedAspectRatio, normalizedSize);
  const dimensions = apiDimensions ??
    OPENAI_IMAGE_DIMENSIONS[normalizedSize]?.[normalizedAspectRatio] ??
    resolveImageGenerationDimensions(aspectRatio, normalizedSize);
  if (!dimensions) {
    return undefined;
  }

  return {
    ...dimensions,
    size: imageDimensionSize(dimensions.width, dimensions.height),
    aspectRatio: normalizedAspectRatio,
    imageSize: normalizedSize,
  };
}

export function resolveOpenAIImageGenerationInputDimensions(
  model: string | undefined,
  input: Pick<GenerateImageInput, 'aspectRatio' | 'imageSize' | 'targetDimensions'>,
): OpenAIImageGenerationDimensions | undefined {
  const normalizedModel = normalizeOpenAIImageModel(model, input.imageSize);
  if (!isOpenAIImageModel(normalizedModel)) {
    return undefined;
  }

  const normalizedSize = openAIImageSizeForModel(normalizedModel, input.imageSize);
  if (input.aspectRatio === 'auto' && input.targetDimensions?.width && input.targetDimensions.height) {
    const width = Math.max(1, Math.round(input.targetDimensions.width));
    const height = Math.max(1, Math.round(input.targetDimensions.height));
    return {
      width,
      height,
      size: imageDimensionSize(width, height),
      aspectRatio: input.aspectRatio,
      imageSize: normalizedSize,
    };
  }

  const normalizedAspectRatio = input.aspectRatio && input.aspectRatio !== 'auto'
    ? normalizeGptImageApiAspectRatio(input.aspectRatio, normalizedSize)
    : undefined;
  const apiDimensions = normalizedAspectRatio
    ? normalizeGptImageApiTargetDimensions(normalizedAspectRatio, normalizedSize, input.targetDimensions)
    : undefined;

  if (apiDimensions) {
    const width = Math.max(1, Math.round(apiDimensions.width));
    const height = Math.max(1, Math.round(apiDimensions.height));
    return {
      width,
      height,
      size: imageDimensionSize(width, height),
      aspectRatio: normalizedAspectRatio,
      imageSize: normalizedSize,
    };
  }

  return resolveOpenAIImageGenerationDimensions(normalizedModel, input.aspectRatio, input.imageSize);
}

export function openAIImageGenerationSizeParam(
  model: string | undefined,
  input: Pick<GenerateImageInput, 'aspectRatio' | 'imageSize' | 'targetDimensions'>,
) {
  return resolveOpenAIImageGenerationInputDimensions(model, input)?.size ?? 'auto';
}

export function openAIImageModelLabel(model: string) {
  if (isOpenAIImageModel(model)) {
    return 'GPT Image 2';
  }
  return model;
}
