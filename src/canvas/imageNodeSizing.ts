import type { CanvasSize } from '../types';
import type { ImageAssetRecord } from '../utils/assetRepository';

export interface ImageNodeSizeConstraints {
  minWidth: number;
  minHeight: number;
  maxWidth: number;
  maxHeight: number;
  fallback: CanvasSize;
}

export const IMPORTED_IMAGE_NODE_SIZE_CONSTRAINTS: ImageNodeSizeConstraints = {
  minWidth: 180,
  minHeight: 120,
  maxWidth: 560,
  maxHeight: 520,
  fallback: { width: 560, height: 315 },
};

export const GENERATED_IMAGE_NODE_SIZE_CONSTRAINTS: ImageNodeSizeConstraints = {
  minWidth: 180,
  minHeight: 120,
  maxWidth: 560,
  maxHeight: 520,
  fallback: { width: 560, height: 315 },
};

export const LIVE_IMAGE_NODE_SIZE_CONSTRAINTS: ImageNodeSizeConstraints = {
  minWidth: 180,
  minHeight: 120,
  maxWidth: 1400,
  maxHeight: 1200,
  fallback: { width: 560, height: 315 },
};

const IMAGE_PREVIEW_NODE_CHROME = {
  width: 26,
  height: 112,
};

function positiveNumber(value: unknown) {
  const numberValue = Number(value);
  return Number.isFinite(numberValue) && numberValue > 0 ? numberValue : undefined;
}

export function imageAspectRatioFromDimensions(width?: number, height?: number) {
  const imageWidth = positiveNumber(width);
  const imageHeight = positiveNumber(height);
  return imageWidth && imageHeight ? imageWidth / imageHeight : undefined;
}

export function imageAspectRatioFromString(aspectRatio?: string) {
  if (!aspectRatio) {
    return undefined;
  }

  const [width, height] = aspectRatio.split(':').map((part) => positiveNumber(part));
  return width && height ? width / height : undefined;
}

function fallbackRatio(constraints: ImageNodeSizeConstraints) {
  return constraints.fallback.width / constraints.fallback.height;
}

function fitImageSize(
  rawWidth: number,
  rawHeight: number,
  ratio: number,
  constraints: ImageNodeSizeConstraints,
): CanvasSize {
  let width = positiveNumber(rawWidth) ?? constraints.fallback.width;
  let height = positiveNumber(rawHeight) ?? width / ratio;

  const maxDownScale = Math.min(constraints.maxWidth / width, constraints.maxHeight / height, 1);
  width *= maxDownScale;
  height *= maxDownScale;

  const minUpScale = Math.max(constraints.minWidth / width, constraints.minHeight / height, 1);
  width *= minUpScale;
  height *= minUpScale;

  const finalDownScale = Math.min(constraints.maxWidth / width, constraints.maxHeight / height, 1);
  width *= finalDownScale;
  height *= finalDownScale;

  if (Math.abs(width / height - ratio) > 0.001) {
    if (width / height > ratio) {
      width = height * ratio;
    } else {
      height = width / ratio;
    }
  }

  return {
    width: Math.max(1, Math.round(width)),
    height: Math.max(1, Math.round(height)),
  };
}

export function imageNodeSizeForAspectRatio(
  ratio: number | undefined,
  currentSize: CanvasSize | undefined,
  constraints: ImageNodeSizeConstraints,
) {
  const safeRatio = Number.isFinite(ratio) && ratio && ratio > 0 ? ratio : fallbackRatio(constraints);
  const currentRatio = imageAspectRatioFromDimensions(currentSize?.width, currentSize?.height);

  if (!currentSize || !currentRatio) {
    return fitImageSize(constraints.fallback.width, constraints.fallback.width / safeRatio, safeRatio, constraints);
  }

  const width = currentRatio > safeRatio ? currentSize.height * safeRatio : currentSize.width;
  const height = currentRatio > safeRatio ? currentSize.height : currentSize.width / safeRatio;
  return fitImageSize(width, height, safeRatio, constraints);
}

export function imageNodeSizeForAspectRatioString(
  aspectRatio: string | undefined,
  constraints: ImageNodeSizeConstraints,
) {
  return imageNodeSizeForAspectRatio(imageAspectRatioFromString(aspectRatio), undefined, constraints);
}

export function imageNodeSizeForAsset(
  asset: Pick<ImageAssetRecord, 'width' | 'height'> | undefined,
  constraints: ImageNodeSizeConstraints,
) {
  const ratio = imageAspectRatioFromDimensions(asset?.width, asset?.height) ?? fallbackRatio(constraints);
  const width = positiveNumber(asset?.width) ?? constraints.fallback.width;
  const height = positiveNumber(asset?.height) ?? width / ratio;
  return fitImageSize(width, height, ratio, constraints);
}

function imagePreviewOuterSize(previewSize: CanvasSize): CanvasSize {
  return {
    width: previewSize.width + IMAGE_PREVIEW_NODE_CHROME.width,
    height: previewSize.height + IMAGE_PREVIEW_NODE_CHROME.height,
  };
}

function imagePreviewInnerSize(size?: CanvasSize) {
  if (!size) {
    return undefined;
  }

  return {
    width: Math.max(1, size.width - IMAGE_PREVIEW_NODE_CHROME.width),
    height: Math.max(1, size.height - IMAGE_PREVIEW_NODE_CHROME.height),
  };
}

export function imagePreviewNodeSizeForAspectRatio(
  ratio: number | undefined,
  currentSize: CanvasSize | undefined,
  constraints: ImageNodeSizeConstraints,
) {
  return imagePreviewOuterSize(
    imageNodeSizeForAspectRatio(ratio, imagePreviewInnerSize(currentSize), constraints),
  );
}

export function imagePreviewNodeSizeForAspectRatioString(
  aspectRatio: string | undefined,
  constraints: ImageNodeSizeConstraints,
) {
  return imagePreviewNodeSizeForAspectRatio(imageAspectRatioFromString(aspectRatio), undefined, constraints);
}

export function imagePreviewNodeSizeForAsset(
  asset: Pick<ImageAssetRecord, 'width' | 'height'> | undefined,
  constraints: ImageNodeSizeConstraints,
) {
  return imagePreviewOuterSize(imageNodeSizeForAsset(asset, constraints));
}
