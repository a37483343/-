import type { CSSProperties } from 'react';
import type { ImageAssetRecord } from '../../../../utils/assetRepository';
import type { CanvasImageEditLayerTransform } from '../../../../types';
import {
  normalizeImageLayerTransform,
  serializeImageLayerTransform,
} from './layerTransform';

export interface StageViewportSize {
  width: number;
  height: number;
}

export const IMAGE_EDIT_STAGE_MAX_WIDTH = 760;
export const IMAGE_EDIT_STAGE_BORDER_SIZE = 16;

export function stageImageSource(asset: ImageAssetRecord) {
  return asset.previewDataUrl ?? asset.thumbnailDataUrl ?? asset.dataUrl;
}

export function imageAssetDisplaySize(asset?: ImageAssetRecord): StageViewportSize | undefined {
  const width = asset?.width ?? asset?.previewWidth ?? asset?.thumbnailWidth;
  const height = asset?.height ?? asset?.previewHeight ?? asset?.thumbnailHeight;
  if (!width || !height) {
    return undefined;
  }
  return {
    width,
    height,
  };
}

export function fitStageToViewport(
  imageSize: StageViewportSize | undefined,
  viewportSize: StageViewportSize,
) {
  if (!imageSize || !viewportSize.width || !viewportSize.height) {
    return undefined;
  }
  const availableWidth = Math.max(1, Math.min(viewportSize.width, IMAGE_EDIT_STAGE_MAX_WIDTH) - IMAGE_EDIT_STAGE_BORDER_SIZE);
  const availableHeight = Math.max(1, viewportSize.height - IMAGE_EDIT_STAGE_BORDER_SIZE);
  const scale = Math.min(availableWidth / imageSize.width, availableHeight / imageSize.height);
  if (!Number.isFinite(scale) || scale <= 0) {
    return undefined;
  }
  return {
    width: Math.max(1, Math.floor(imageSize.width * scale)),
    height: Math.max(1, Math.floor(imageSize.height * scale)),
  };
}

export function clampNumber(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export function nextTransform(
  transform: CanvasImageEditLayerTransform | undefined,
  patch: Partial<CanvasImageEditLayerTransform>,
) {
  return serializeImageLayerTransform({
    ...normalizeImageLayerTransform(transform),
    ...patch,
  });
}

export function rangeProgressStyle(value: number, min: number, max: number): CSSProperties {
  const progress = ((value - min) / (max - min)) * 100;
  return { '--range-progress': `${Math.min(100, Math.max(0, progress))}%` } as CSSProperties;
}
