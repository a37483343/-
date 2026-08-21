import type { GenerateImageInput, ImageGenerationSize } from './llm/types';

export type ImageAspectRatio = NonNullable<GenerateImageInput['aspectRatio']>;
type FixedImageAspectRatio = Exclude<ImageAspectRatio, 'auto'>;

export interface ImageGenerationDimensions {
  width: number;
  height: number;
  size: `${number}x${number}`;
  aspectRatio?: ImageAspectRatio;
  imageSize: ImageGenerationSize;
}

const IMAGE_GENERATION_DIMENSIONS: Partial<Record<
  FixedImageAspectRatio,
  Record<ImageGenerationSize, Pick<ImageGenerationDimensions, 'width' | 'height'>>
>> = {
  '1:1': {
    '1K': { width: 1024, height: 1024 },
    '2K': { width: 2048, height: 2048 },
    '4K': { width: 4096, height: 4096 },
  },
  '2:3': {
    '1K': { width: 800, height: 1200 },
    '2K': { width: 1600, height: 2400 },
    '4K': { width: 2400, height: 3600 },
  },
  '3:2': {
    '1K': { width: 1200, height: 800 },
    '2K': { width: 2400, height: 1600 },
    '4K': { width: 3600, height: 2400 },
  },
  '3:4': {
    '1K': { width: 768, height: 1024 },
    '2K': { width: 1536, height: 2048 },
    '4K': { width: 3072, height: 4096 },
  },
  '4:3': {
    '1K': { width: 1024, height: 768 },
    '2K': { width: 2048, height: 1536 },
    '4K': { width: 4096, height: 3072 },
  },
  '4:5': {
    '1K': { width: 1024, height: 1280 },
    '2K': { width: 2048, height: 2560 },
    '4K': { width: 3072, height: 3840 },
  },
  '5:4': {
    '1K': { width: 1280, height: 1024 },
    '2K': { width: 2560, height: 2048 },
    '4K': { width: 3840, height: 3072 },
  },
  '9:16': {
    '1K': { width: 720, height: 1280 },
    '2K': { width: 1152, height: 2048 },
    '4K': { width: 2304, height: 4096 },
  },
  '16:9': {
    '1K': { width: 1280, height: 720 },
    '2K': { width: 2048, height: 1152 },
    '4K': { width: 4096, height: 2304 },
  },
  '21:9': {
    '1K': { width: 1680, height: 720 },
    '2K': { width: 2520, height: 1080 },
    '4K': { width: 5040, height: 2160 },
  },
  '2:1': {
    '1K': { width: 1440, height: 720 },
    '2K': { width: 2880, height: 1440 },
    '4K': { width: 4096, height: 2048 },
  },
  '3:1': {
    '1K': { width: 1536, height: 512 },
    '2K': { width: 2304, height: 768 },
    '4K': { width: 3840, height: 1280 },
  },
  '1:3': {
    '1K': { width: 512, height: 1536 },
    '2K': { width: 768, height: 2304 },
    '4K': { width: 1280, height: 3840 },
  },
  '4:1': {
    '1K': { width: 1728, height: 432 },
    '2K': { width: 2880, height: 720 },
    '4K': { width: 4096, height: 1024 },
  },
  '8:1': {
    '1K': { width: 1728, height: 216 },
    '2K': { width: 2880, height: 360 },
    '4K': { width: 4096, height: 512 },
  },
  '1:4': {
    '1K': { width: 432, height: 1728 },
    '2K': { width: 720, height: 2880 },
    '4K': { width: 1024, height: 4096 },
  },
  '1:8': {
    '1K': { width: 216, height: 1728 },
    '2K': { width: 360, height: 2880 },
    '4K': { width: 512, height: 4096 },
  },
};

function imageDimensionSize(width: number, height: number): `${number}x${number}` {
  return `${width}x${height}`;
}

function normalizedImageSize(imageSize?: ImageGenerationSize): ImageGenerationSize {
  return imageSize ?? '2K';
}

export function resolveImageGenerationDimensions(
  aspectRatio?: ImageAspectRatio,
  imageSize?: ImageGenerationSize,
): ImageGenerationDimensions | undefined {
  if (!aspectRatio || aspectRatio === 'auto') {
    return undefined;
  }

  const normalizedSize = normalizedImageSize(imageSize);
  const dimensions = IMAGE_GENERATION_DIMENSIONS[aspectRatio]?.[normalizedSize];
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

export function resolveImageGenerationInputDimensions(
  input: Pick<GenerateImageInput, 'aspectRatio' | 'imageSize' | 'targetDimensions'>,
): ImageGenerationDimensions | undefined {
  const normalizedSize = normalizedImageSize(input.imageSize);
  const explicit = input.targetDimensions;
  if (explicit?.width && explicit.height) {
    const width = Math.max(1, Math.round(explicit.width));
    const height = Math.max(1, Math.round(explicit.height));
    return {
      width,
      height,
      size: imageDimensionSize(width, height),
      aspectRatio: input.aspectRatio,
      imageSize: normalizedSize,
    };
  }

  return resolveImageGenerationDimensions(input.aspectRatio, normalizedSize);
}

export function imageGenerationSizeParam(input: Pick<GenerateImageInput, 'aspectRatio' | 'imageSize' | 'targetDimensions'>) {
  return resolveImageGenerationInputDimensions(input)?.size ?? 'auto';
}

export function imageGenerationDimensionsLabel(
  aspectRatio?: ImageAspectRatio,
  imageSize?: ImageGenerationSize,
) {
  const dimensions = resolveImageGenerationDimensions(aspectRatio, imageSize);
  return dimensions ? `${dimensions.width} x ${dimensions.height}` : 'auto';
}
