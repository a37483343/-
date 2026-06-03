import type { CanvasGenerationConfig } from '../types';
import type { ImageGenerationSize } from './llm';

export type ImageResolutionAspectRatio = Exclude<CanvasGenerationConfig['aspectRatio'], 'auto'>;

export interface ImageResolutionDimensions {
  width: number;
  height: number;
}

export interface ImageResolutionPreset extends ImageResolutionDimensions {
  size: `${number}x${number}`;
  label: string;
}

const GPT_IMAGE_API_RESOLUTION_PRESETS: Partial<Record<
  ImageGenerationSize,
  Partial<Record<ImageResolutionAspectRatio, ImageResolutionDimensions[]>>
>> = {
  '2K': {
    '1:1': [
      { width: 1024, height: 1024 },
      { width: 1536, height: 1536 },
      { width: 2048, height: 2048 },
    ],
    '16:9': [
      { width: 1280, height: 720 },
      { width: 1536, height: 864 },
      { width: 1792, height: 1008 },
      { width: 2048, height: 1152 },
      { width: 2560, height: 1440 },
    ],
    '9:16': [
      { width: 720, height: 1280 },
      { width: 864, height: 1536 },
      { width: 1008, height: 1792 },
      { width: 1152, height: 2048 },
      { width: 1440, height: 2560 },
    ],
    '4:3': [
      { width: 1024, height: 768 },
      { width: 1280, height: 960 },
      { width: 1600, height: 1200 },
      { width: 2048, height: 1536 },
    ],
    '3:4': [
      { width: 768, height: 1024 },
      { width: 960, height: 1280 },
      { width: 1200, height: 1600 },
      { width: 1536, height: 2048 },
    ],
    '3:2': [
      { width: 1536, height: 1024 },
      { width: 1920, height: 1280 },
      { width: 2304, height: 1536 },
    ],
    '2:3': [
      { width: 1024, height: 1536 },
      { width: 1280, height: 1920 },
      { width: 1536, height: 2304 },
    ],
    '2:1': [
      { width: 1280, height: 640 },
      { width: 1536, height: 768 },
      { width: 2048, height: 1024 },
      { width: 2560, height: 1280 },
    ],
    '1:2': [
      { width: 640, height: 1280 },
      { width: 768, height: 1536 },
      { width: 1024, height: 2048 },
      { width: 1280, height: 2560 },
    ],
    '3:1': [
      { width: 1536, height: 512 },
      { width: 1920, height: 640 },
      { width: 2400, height: 800 },
      { width: 2880, height: 960 },
      { width: 3072, height: 1024 },
      { width: 3456, height: 1152 },
    ],
    '1:3': [
      { width: 512, height: 1536 },
      { width: 640, height: 1920 },
      { width: 800, height: 2400 },
      { width: 960, height: 2880 },
      { width: 1024, height: 3072 },
      { width: 1152, height: 3456 },
    ],
  },
  '4K': {
    '1:1': [
      { width: 2560, height: 2560 },
      { width: 2880, height: 2880 },
    ],
    '16:9': [
      { width: 3072, height: 1728 },
      { width: 3840, height: 2160 },
    ],
    '9:16': [
      { width: 1728, height: 3072 },
      { width: 2160, height: 3840 },
    ],
    '4:3': [
      { width: 2560, height: 1920 },
      { width: 3072, height: 2304 },
    ],
    '3:4': [
      { width: 1920, height: 2560 },
      { width: 2304, height: 3072 },
    ],
    '3:2': [
      { width: 2880, height: 1920 },
      { width: 3072, height: 2048 },
      { width: 3456, height: 2304 },
    ],
    '2:3': [
      { width: 1920, height: 2880 },
      { width: 2048, height: 3072 },
      { width: 2304, height: 3456 },
    ],
    '2:1': [
      { width: 3072, height: 1536 },
      { width: 3840, height: 1920 },
    ],
    '1:2': [
      { width: 1536, height: 3072 },
      { width: 1920, height: 3840 },
    ],
    '3:1': [
      { width: 3840, height: 1280 },
    ],
    '1:3': [
      { width: 1280, height: 3840 },
    ],
  },
};

const GPT_IMAGE_API_FALLBACK_ASPECT_RATIO: ImageResolutionAspectRatio = '16:9';

function presetLabel(dimensions: ImageResolutionDimensions) {
  return `${dimensions.width} x ${dimensions.height}`;
}

function presetSize(dimensions: ImageResolutionDimensions): `${number}x${number}` {
  return `${dimensions.width}x${dimensions.height}`;
}

function toPreset(dimensions: ImageResolutionDimensions): ImageResolutionPreset {
  return {
    ...dimensions,
    size: presetSize(dimensions),
    label: presetLabel(dimensions),
  };
}

export function gptImageApiResolutionPresets(
  aspectRatio: ImageResolutionAspectRatio,
  imageSize: ImageGenerationSize,
) {
  return (GPT_IMAGE_API_RESOLUTION_PRESETS[imageSize]?.[aspectRatio] ?? []).map(toPreset);
}

export function hasGptImageApiResolutionPreset(
  aspectRatio: ImageResolutionAspectRatio,
  imageSize: ImageGenerationSize,
) {
  return Boolean(GPT_IMAGE_API_RESOLUTION_PRESETS[imageSize]?.[aspectRatio]?.length);
}

export function normalizeGptImageApiAspectRatio(
  aspectRatio: ImageResolutionAspectRatio,
  imageSize: ImageGenerationSize,
) {
  return hasGptImageApiResolutionPreset(aspectRatio, imageSize)
    ? aspectRatio
    : GPT_IMAGE_API_FALLBACK_ASPECT_RATIO;
}

export function defaultGptImageApiTargetDimensions(
  aspectRatio: ImageResolutionAspectRatio,
  imageSize: ImageGenerationSize,
) {
  const presets = gptImageApiResolutionPresets(aspectRatio, imageSize);
  return presets[presets.length - 1];
}

export function normalizeGptImageApiTargetDimensions(
  aspectRatio: ImageResolutionAspectRatio,
  imageSize: ImageGenerationSize,
  targetDimensions?: ImageResolutionDimensions,
) {
  const presets = gptImageApiResolutionPresets(aspectRatio, imageSize);
  if (!presets.length) {
    return undefined;
  }

  const matched = targetDimensions
    ? presets.find((preset) => preset.width === targetDimensions.width && preset.height === targetDimensions.height)
    : undefined;
  return matched ?? presets[presets.length - 1];
}

export function imageResolutionDimensionsLabel(targetDimensions?: ImageResolutionDimensions) {
  return targetDimensions ? presetLabel(targetDimensions) : 'auto';
}
