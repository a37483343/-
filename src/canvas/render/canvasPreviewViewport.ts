import type { CanvasPoint, CanvasSize } from '../../types';

const MAX_WHEEL_DELTA = 120;
const IMAGE_PREVIEW_MIN_ZOOM = 0.01;
const IMAGE_PREVIEW_MAX_ZOOM = 8;

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function roundPreviewZoom(value: number) {
  return Number(value.toFixed(3));
}

export function clampPreviewZoom(value: number) {
  return roundPreviewZoom(clamp(value, IMAGE_PREVIEW_MIN_ZOOM, IMAGE_PREVIEW_MAX_ZOOM));
}

export function previewFitZoomForSize(imageSize: CanvasSize | null, frameSize: CanvasSize) {
  if (!imageSize?.width || !imageSize.height || !frameSize.width || !frameSize.height) {
    return 1;
  }

  return clampPreviewZoom(Math.min(frameSize.width / imageSize.width, frameSize.height / imageSize.height, 1));
}

export function centerPanOnFittedAxes(
  pan: CanvasPoint,
  imageSize: CanvasSize | null,
  frameSize: CanvasSize,
  zoom: number,
) {
  if (!imageSize?.width || !imageSize.height || !frameSize.width || !frameSize.height) {
    return pan;
  }

  const displayWidth = imageSize.width * zoom;
  const displayHeight = imageSize.height * zoom;
  return {
    x: displayWidth <= frameSize.width ? 0 : pan.x,
    y: displayHeight <= frameSize.height ? 0 : pan.y,
  };
}

export function scalePanAroundViewportCenter(
  pan: CanvasPoint,
  currentZoom: number,
  nextZoom: number,
  imageSize: CanvasSize | null,
  frameSize: CanvasSize,
) {
  const ratio = nextZoom / Math.max(currentZoom, IMAGE_PREVIEW_MIN_ZOOM);
  return centerPanOnFittedAxes({
    x: Math.round(pan.x * ratio),
    y: Math.round(pan.y * ratio),
  }, imageSize, frameSize, nextZoom);
}

export function sameCanvasSize(first: CanvasSize, second: CanvasSize) {
  return first.width === second.width && first.height === second.height;
}

export function normalizePreviewWheelDelta(event: { deltaMode: number; deltaY: number }) {
  const viewportHeight = typeof window === 'undefined' ? 800 : window.innerHeight;
  const modeScale = event.deltaMode === 1
    ? 16
    : event.deltaMode === 2
      ? viewportHeight
      : 1;
  return clamp(event.deltaY * modeScale, -MAX_WHEEL_DELTA, MAX_WHEEL_DELTA);
}
