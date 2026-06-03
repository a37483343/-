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

const IMAGE_GENERATION_DIMENSIONS: Record<
  FixedImageAspectRatio,
  Record<ImageGenerationSize, Pick<ImageGenerationDimensions, 'width' | 'height'>>
> = {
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
  '2:1': {
    '1K': { width: 1280, height: 640 },
    '2K': { width: 2560, height: 1280 },
    '4K': { width: 3840, height: 1920 },
  },
  '1:2': {
    '1K': { width: 640, height: 1280 },
    '2K': { width: 1280, height: 2560 },
    '4K': { width: 1920, height: 3840 },
  },
  '3:1': {
    '1K': { width: 1536, height: 512 },
    '2K': { width: 3456, height: 1152 },
    '4K': { width: 3840, height: 1280 },
  },
  '1:3': {
    '1K': { width: 512, height: 1536 },
    '2K': { width: 1152, height: 3456 },
    '4K': { width: 1280, height: 3840 },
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
