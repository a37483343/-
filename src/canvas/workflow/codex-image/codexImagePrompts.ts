import {
  isAutoImageAspectRatio,
} from '../../../services/imageAspectRatios';
import { resolveImageGenerationDimensions } from '../../../services/imageDimensions';
import type { ImageGenerationSize } from '../../../services/llm';
import type { CanvasGenerationConfig } from '../../../types';

export function codexImageTargetInstruction(
  aspectRatio: CanvasGenerationConfig['aspectRatio'],
  imageSize: ImageGenerationSize,
  targetDimensions?: { width: number; height: number },
) {
  if (isAutoImageAspectRatio(aspectRatio)) {
    return targetDimensions
      ? `Target canvas output: match the first reference image size exactly, ${targetDimensions.width} x ${targetDimensions.height}px. Generate the image without borders or padding.`
      : 'Target canvas output: automatic size. If reference images are provided, match the first reference image pixel dimensions without borders or padding.';
  }

  const dimensions = resolveImageGenerationDimensions(aspectRatio, imageSize);
  return dimensions
    ? `Target canvas output: aspect ratio ${aspectRatio}, exact image size ${dimensions.width} x ${dimensions.height}px. Generate the image in this ratio without borders or padding.`
    : `Target canvas output: aspect ratio ${aspectRatio}, image size ${imageSize}. Generate the image in this ratio without borders or padding.`;
}

export function codexDirectImagePrompt(
  prompt: string,
  index: number,
  total: number,
  hasReferences: boolean,
  aspectRatio: CanvasGenerationConfig['aspectRatio'],
  imageSize: ImageGenerationSize,
  targetDimensions?: { width: number; height: number },
) {
  return [
    'Generate exactly one image artifact for the canvas.',
    'Use the built-in Codex image generation capability. Do not write code, do not call external APIs, and do not only describe the image.',
    'Return the generated image as an image artifact. Keep text replies minimal.',
    'If image generation is unavailable in this Codex runtime, reply exactly: IMAGE_GENERATION_UNAVAILABLE',
    codexImageTargetInstruction(aspectRatio, imageSize, targetDimensions),
    hasReferences
      ? 'Use the provided reference image files as visual/product references. Preserve product shape, packaging, colors, logo/text placement, and proportions when requested.'
      : '',
    '',
    `[Image ${index + 1} of ${total}]`,
    prompt.trim(),
  ].filter(Boolean).join('\n');
}
