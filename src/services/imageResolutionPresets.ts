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

// GPT Image 2 exposes the pixel matrix from the GPT Image 2 relay contract.
// This is intentionally separate from the Nano Banana matrix used by Gemini
// and generic image relays; the two providers advertise different dimensions
// for several aspect ratios at the same 1K/2K/4K tier.
const GPT_IMAGE_API_RESOLUTION_PRESETS: Partial<Record<
  ImageGenerationSize,
  Partial<Record<ImageResolutionAspectRatio, ImageResolutionDimensions[]>>
>> = {
  '1K': {
    '1:1': [{ width: 1024, height: 1024 }],
    '4:3': [{ width: 1152, height: 896 }],
    '3:4': [{ width: 896, height: 1152 }],
    '4:5': [{ width: 1024, height: 1280 }],
    '5:4': [{ width: 1280, height: 1024 }],
    '16:9': [{ width: 1536, height: 864 }],
    '9:16': [{ width: 864, height: 1536 }],
    '3:2': [{ width: 1536, height: 1024 }],
    '2:3': [{ width: 1024, height: 1536 }],
    '21:9': [{ width: 1792, height: 768 }],
    '1:4': [{ width: 512, height: 2048 }],
    '4:1': [{ width: 2048, height: 512 }],
    '1:8': [{ width: 384, height: 3072 }],
    '8:1': [{ width: 3072, height: 384 }],
  },
  '2K': {
    '1:1': [{ width: 2048, height: 2048 }],
    '4:3': [{ width: 2048, height: 1536 }],
    '3:4': [{ width: 1536, height: 2048 }],
    '4:5': [{ width: 2048, height: 2560 }],
    '5:4': [{ width: 2560, height: 2048 }],
    '16:9': [{ width: 2048, height: 1152 }],
    '9:16': [{ width: 1152, height: 2048 }],
    '3:2': [{ width: 2048, height: 1360 }],
    '2:3': [{ width: 1360, height: 2048 }],
    '21:9': [{ width: 2048, height: 880 }],
    '1:4': [{ width: 1024, height: 4096 }],
    '4:1': [{ width: 4096, height: 1024 }],
    '1:8': [{ width: 768, height: 6144 }],
    '8:1': [{ width: 6144, height: 768 }],
  },
  '4K': {
    '1:1': [{ width: 3840, height: 3840 }],
    '4:3': [{ width: 3840, height: 2880 }],
    '3:4': [{ width: 2880, height: 3840 }],
    '4:5': [{ width: 3072, height: 3840 }],
    '5:4': [{ width: 3840, height: 3072 }],
    '16:9': [{ width: 3840, height: 2160 }],
    '9:16': [{ width: 2160, height: 3840 }],
    '3:2': [{ width: 3840, height: 2560 }],
    '2:3': [{ width: 2560, height: 3840 }],
    '21:9': [{ width: 3840, height: 1648 }],
    '1:4': [{ width: 2048, height: 8192 }],
    '4:1': [{ width: 8192, height: 2048 }],
    '1:8': [{ width: 1536, height: 12288 }],
    '8:1': [{ width: 12288, height: 1536 }],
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
