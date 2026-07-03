import type { CanvasViewport } from '../../types';

const CANVAS_RASTER_IMAGE_LAYER_INVALIDATE_EVENT = 'canvas-raster-image-layer:invalidate';
let rasterImageLayerSubscriberCount = 0;

export interface CanvasRasterImageLayerDrawRequest {
  viewport?: CanvasViewport;
}

export function requestCanvasRasterImageLayerDraw(request?: CanvasRasterImageLayerDrawRequest) {
  if (typeof window === 'undefined' || rasterImageLayerSubscriberCount === 0) {
    return;
  }
  window.dispatchEvent(new CustomEvent<CanvasRasterImageLayerDrawRequest>(
    CANVAS_RASTER_IMAGE_LAYER_INVALIDATE_EVENT,
    { detail: request ?? {} },
  ));
}

export function subscribeCanvasRasterImageLayerDraw(
  listener: (request?: CanvasRasterImageLayerDrawRequest) => void,
) {
  if (typeof window === 'undefined') {
    return () => undefined;
  }
  rasterImageLayerSubscriberCount += 1;
  const handleInvalidate = (event: Event) => {
    listener(event instanceof CustomEvent ? event.detail : undefined);
  };
  window.addEventListener(CANVAS_RASTER_IMAGE_LAYER_INVALIDATE_EVENT, handleInvalidate);
  return () => {
    rasterImageLayerSubscriberCount = Math.max(0, rasterImageLayerSubscriberCount - 1);
    window.removeEventListener(CANVAS_RASTER_IMAGE_LAYER_INVALIDATE_EVENT, handleInvalidate);
  };
}
