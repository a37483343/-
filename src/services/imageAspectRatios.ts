import type { CanvasFixedAspectRatio, CanvasGenerationAspectRatio } from '../types';

export const AUTO_IMAGE_ASPECT_RATIO = 'auto' as const;

export const FIXED_IMAGE_ASPECT_RATIOS = [
  '1:1',
  '2:3',
  '3:2',
  '3:4',
  '4:3',
  '4:5',
  '5:4',
  '9:16',
  '16:9',
  '21:9',
  '2:1',
  '1:2',
  '3:1',
  '1:3',
  '4:1',
  '8:1',
  '1:4',
  '1:8',
] as const satisfies readonly CanvasFixedAspectRatio[];

export const SELECTABLE_FIXED_IMAGE_ASPECT_RATIOS = [
  '1:1',
  '2:3',
  '3:2',
  '3:4',
  '4:3',
  '9:16',
  '16:9',
  '21:9',
] as const satisfies readonly CanvasFixedAspectRatio[];

export const IMAGE_ASPECT_RATIO_OPTIONS = [
  AUTO_IMAGE_ASPECT_RATIO,
  ...SELECTABLE_FIXED_IMAGE_ASPECT_RATIOS,
] as const satisfies readonly CanvasGenerationAspectRatio[];

export interface ImageTargetDimensions {
  width: number;
  height: number;
}

function finitePositiveInteger(value: unknown) {
  const numberValue = Number(value);
  return Number.isFinite(numberValue) && numberValue > 0
    ? Math.round(numberValue)
    : undefined;
}

function gcd(left: number, right: number): number {
  let a = Math.abs(Math.round(left));
  let b = Math.abs(Math.round(right));
  while (b) {
    const next = a % b;
    a = b;
    b = next;
  }
  return a || 1;
}

export function isAutoImageAspectRatio(value?: string): value is typeof AUTO_IMAGE_ASPECT_RATIO {
  return value === AUTO_IMAGE_ASPECT_RATIO;
}

export function isFixedImageAspectRatio(value?: string): value is CanvasFixedAspectRatio {
  return (FIXED_IMAGE_ASPECT_RATIOS as readonly string[]).includes(value ?? '');
}

export function isSelectableFixedImageAspectRatio(value?: string): value is CanvasFixedAspectRatio {
  return (SELECTABLE_FIXED_IMAGE_ASPECT_RATIOS as readonly string[]).includes(value ?? '');
}

export function normalizedImageTargetDimensions(
  dimensions?: { width?: unknown; height?: unknown },
): ImageTargetDimensions | undefined {
  const width = finitePositiveInteger(dimensions?.width);
  const height = finitePositiveInteger(dimensions?.height);
  return width && height ? { width, height } : undefined;
}

export function firstImageTargetDimensions(
  images: Array<{ width?: unknown; height?: unknown }>,
): ImageTargetDimensions | undefined {
  for (const image of images) {
    const dimensions = normalizedImageTargetDimensions(image);
    if (dimensions) {
      return dimensions;
    }
  }
  return undefined;
}

export function fixedAspectRatioFromDimensions(
  dimensions?: { width?: unknown; height?: unknown },
  fallback: CanvasFixedAspectRatio = '1:1',
): CanvasFixedAspectRatio {
  const target = normalizedImageTargetDimensions(dimensions);
  if (!target) {
    return fallback;
  }

  const divisor = gcd(target.width, target.height);
  const reduced = `${target.width / divisor}:${target.height / divisor}`;
  if (isSelectableFixedImageAspectRatio(reduced)) {
    return reduced;
  }

  const targetRatio = target.width / target.height;
  let closest = fallback;
  let closestDistance = Number.POSITIVE_INFINITY;
  for (const candidate of SELECTABLE_FIXED_IMAGE_ASPECT_RATIOS) {
    const [rawWidth, rawHeight] = candidate.split(':').map((part) => Number(part));
    const candidateRatio = rawWidth / rawHeight;
    const distance = Math.abs(Math.log(targetRatio / candidateRatio));
    if (distance < closestDistance) {
      closest = candidate;
      closestDistance = distance;
    }
  }
  return closest;
}

export function imageTargetDimensionsLabel(dimensions?: { width?: unknown; height?: unknown }) {
  const target = normalizedImageTargetDimensions(dimensions);
  return target ? `${target.width} x ${target.height}` : 'auto';
}
