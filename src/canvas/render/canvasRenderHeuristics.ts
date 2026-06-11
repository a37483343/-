import { clamp } from '../features/viewport/viewportGeometry';
import type { CanvasNodeData } from '../../types';

export const CANVAS_LOW_EFFECT_IMAGE_NODE_THRESHOLD = 4;
export const CANVAS_IMAGE_CULLING_NODE_THRESHOLD = 4;
export const CANVAS_IMAGE_CULLING_OVERSCAN_MIN_SCREEN = 320;
export const CANVAS_IMAGE_CULLING_OVERSCAN_MAX_SCREEN = 720;
export const CANVAS_DENSE_IMAGE_CULLING_OVERSCAN_MAX_SCREEN = 520;
export const CANVAS_DENSE_IMAGE_CULLING_NODE_THRESHOLD = 40;
const CANVAS_VERY_DENSE_IMAGE_CULLING_NODE_THRESHOLD = 80;
const CANVAS_VERY_DENSE_IMAGE_CULLING_OVERSCAN_MAX_SCREEN = 440;
const CANVAS_DENSE_IMAGE_CULLING_OVERSCAN_MIN_SCREEN = 260;
export const CANVAS_RASTER_IMAGE_LAYER_MIN_IMAGES = 4;
export const CANVAS_RASTER_IMAGE_CULLING_NODE_THRESHOLD = 16;

export function isCanvasImageLikeNode(node: CanvasNodeData) {
  return node.type === 'image' || node.type === 'result' || Boolean(node.assetId);
}

export function imageCullingOverscanScreenForCanvas(
  canvasSize: { width: number; height: number },
  imageNodeCount: number,
  viewportZoom = 1,
) {
  const longestViewportEdge = Math.max(canvasSize.width, canvasSize.height);
  const denseImageCanvas = imageNodeCount >= CANVAS_DENSE_IMAGE_CULLING_NODE_THRESHOLD;
  const veryDenseImageCanvas = imageNodeCount >= CANVAS_VERY_DENSE_IMAGE_CULLING_NODE_THRESHOLD;
  const viewportRatio = veryDenseImageCanvas ? 0.28 : denseImageCanvas ? 0.32 : 0.46;
  const zoomScale = imageCullingOverscanScaleForZoom(viewportZoom);
  const minOverscan = denseImageCanvas
    ? CANVAS_DENSE_IMAGE_CULLING_OVERSCAN_MIN_SCREEN
    : CANVAS_IMAGE_CULLING_OVERSCAN_MIN_SCREEN;
  const maxOverscan = denseImageCanvas
    ? (
      veryDenseImageCanvas
        ? CANVAS_VERY_DENSE_IMAGE_CULLING_OVERSCAN_MAX_SCREEN
        : CANVAS_DENSE_IMAGE_CULLING_OVERSCAN_MAX_SCREEN
    )
    : CANVAS_IMAGE_CULLING_OVERSCAN_MAX_SCREEN;

  return Math.round(clamp(
    longestViewportEdge * viewportRatio * zoomScale,
    minOverscan,
    maxOverscan,
  ));
}

function imageCullingOverscanScaleForZoom(viewportZoom: number) {
  const zoom = clamp(viewportZoom, 0.05, 1.8);
  if (zoom < 0.25) {
    return 0.72;
  }
  if (zoom < 0.5) {
    return 0.84;
  }
  if (zoom > 1.1) {
    return 1.06;
  }
  return 1;
}
