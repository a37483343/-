import type { CanvasImageEditLayerTransform } from '../../types';

export const DEFAULT_IMAGE_LAYER_TRANSFORM: CanvasImageEditLayerTransform = {
  x: 0,
  y: 0,
  scale: 1,
  rotation: 0,
};

function finiteNumber(value: unknown, fallback: number) {
  const numberValue = Number(value);
  return Number.isFinite(numberValue) ? numberValue : fallback;
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function roundTransformValue(value: number) {
  return Math.round(value * 1000) / 1000;
}

export function normalizeImageLayerTransform(
  transform?: Partial<CanvasImageEditLayerTransform>,
): CanvasImageEditLayerTransform {
  if (!transform || typeof transform !== 'object') {
    return DEFAULT_IMAGE_LAYER_TRANSFORM;
  }

  return {
    x: roundTransformValue(clamp(finiteNumber(transform.x, 0), -2, 2)),
    y: roundTransformValue(clamp(finiteNumber(transform.y, 0), -2, 2)),
    scale: roundTransformValue(clamp(finiteNumber(transform.scale, 1), 0.1, 5)),
    rotation: roundTransformValue(clamp(finiteNumber(transform.rotation, 0), -360, 360)),
    flipX: transform.flipX === true ? true : undefined,
    flipY: transform.flipY === true ? true : undefined,
  };
}

export function isDefaultImageLayerTransform(transform?: Partial<CanvasImageEditLayerTransform>) {
  const normalized = normalizeImageLayerTransform(transform);
  return normalized.x === 0 &&
    normalized.y === 0 &&
    normalized.scale === 1 &&
    normalized.rotation === 0 &&
    !normalized.flipX &&
    !normalized.flipY;
}

export function serializeImageLayerTransform(transform?: Partial<CanvasImageEditLayerTransform>) {
  const normalized = normalizeImageLayerTransform(transform);
  return isDefaultImageLayerTransform(normalized) ? undefined : normalized;
}

export function imageLayerTransformCss(transform?: Partial<CanvasImageEditLayerTransform>) {
  const normalized = normalizeImageLayerTransform(transform);
  const flipX = normalized.flipX ? -1 : 1;
  const flipY = normalized.flipY ? -1 : 1;
  return [
    `translate(${normalized.x * 100}%, ${normalized.y * 100}%)`,
    `rotate(${normalized.rotation}deg)`,
    `scale(${normalized.scale * flipX}, ${normalized.scale * flipY})`,
  ].join(' ');
}

export function imageLayerTransformSummary(transform?: Partial<CanvasImageEditLayerTransform>) {
  const normalized = normalizeImageLayerTransform(transform);
  return `${Math.round(normalized.x * 100)}%, ${Math.round(normalized.y * 100)}% / ${Math.round(normalized.scale * 100)}% / ${Math.round(normalized.rotation)}°`;
}
