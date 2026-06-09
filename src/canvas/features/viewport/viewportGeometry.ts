import type { CanvasNodeData, CanvasPoint, CanvasSize, CanvasViewport } from '../../../types';

export const DEFAULT_MIN_ZOOM = 0.25;
export const ABSOLUTE_MIN_ZOOM = 0.01;
export const MAX_ZOOM = 1.8;
export const MAX_WHEEL_DELTA = 120;
export const FIT_VIEW_PADDING_SCREEN = 160;
export const MIN_ZOOM_FIT_PADDING_SCREEN = 96;
export const FIT_VIEW_MIN_SCREEN_SIZE: CanvasSize = { width: 320, height: 240 };
export const FIT_VIEW_ZOOM_HEADROOM = 0.92;

export interface CanvasRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  centerX: number;
  centerY: number;
  width: number;
  height: number;
}

export function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

export function screenToWorld(point: CanvasPoint, viewport: { x: number; y: number; zoom: number }) {
  const zoom = Math.max(viewport.zoom, ABSOLUTE_MIN_ZOOM);
  return {
    x: Math.round((point.x - viewport.x) / zoom),
    y: Math.round((point.y - viewport.y) / zoom),
  };
}

export function normalizeViewport(viewport: CanvasViewport, minZoom = ABSOLUTE_MIN_ZOOM): CanvasViewport {
  return {
    x: Math.round(viewport.x),
    y: Math.round(viewport.y),
    zoom: Number(clamp(viewport.zoom, minZoom, MAX_ZOOM).toFixed(3)),
  };
}

export function sameViewport(a: CanvasViewport, b: CanvasViewport) {
  return a.x === b.x && a.y === b.y && a.zoom === b.zoom;
}

export function normalizeWheelDelta(event: { deltaMode: number; deltaY: number }, viewportHeight = window.innerHeight) {
  const modeScale = event.deltaMode === 1
    ? 16
    : event.deltaMode === 2
      ? viewportHeight
      : 1;
  return clamp(event.deltaY * modeScale, -MAX_WHEEL_DELTA, MAX_WHEEL_DELTA);
}

export function viewportZoomedAroundPoint(
  viewport: CanvasViewport,
  nextZoom: number,
  screenPoint: CanvasPoint,
  minZoom = ABSOLUTE_MIN_ZOOM,
) {
  const zoom = Number(clamp(nextZoom, minZoom, MAX_ZOOM).toFixed(3));
  const currentZoom = Math.max(viewport.zoom, ABSOLUTE_MIN_ZOOM);
  const worldX = (screenPoint.x - viewport.x) / currentZoom;
  const worldY = (screenPoint.y - viewport.y) / currentZoom;

  return normalizeViewport({
    x: Math.round(screenPoint.x - worldX * zoom),
    y: Math.round(screenPoint.y - worldY * zoom),
    zoom,
  }, minZoom);
}

export function nodeRect(node: Pick<CanvasNodeData, 'position' | 'size'>): CanvasRect {
  const left = node.position.x;
  const top = node.position.y;
  const width = node.size.width;
  const height = node.size.height;
  const right = left + width;
  const bottom = top + height;
  return {
    left,
    top,
    right,
    bottom,
    centerX: left + width / 2,
    centerY: top + height / 2,
    width,
    height,
  };
}

export function boundsForRects(rects: CanvasRect[]): CanvasRect | undefined {
  if (!rects.length) {
    return undefined;
  }
  const left = Math.min(...rects.map((rect) => rect.left));
  const top = Math.min(...rects.map((rect) => rect.top));
  const right = Math.max(...rects.map((rect) => rect.right));
  const bottom = Math.max(...rects.map((rect) => rect.bottom));
  const width = right - left;
  const height = bottom - top;
  return {
    left,
    top,
    right,
    bottom,
    centerX: left + width / 2,
    centerY: top + height / 2,
    width,
    height,
  };
}

export function translateRect(rect: CanvasRect, dx: number, dy: number): CanvasRect {
  return {
    ...rect,
    left: rect.left + dx,
    top: rect.top + dy,
    right: rect.right + dx,
    bottom: rect.bottom + dy,
    centerX: rect.centerX + dx,
    centerY: rect.centerY + dy,
  };
}

export function boundsForNodes(nodes: CanvasNodeData[]) {
  return boundsForRects(nodes.map(nodeRect));
}

export function expandedRect(rect: CanvasRect, padding: number): CanvasRect {
  const left = rect.left - padding;
  const top = rect.top - padding;
  const right = rect.right + padding;
  const bottom = rect.bottom + padding;
  return {
    left,
    top,
    right,
    bottom,
    centerX: left + (right - left) / 2,
    centerY: top + (bottom - top) / 2,
    width: right - left,
    height: bottom - top,
  };
}

export function rectsIntersect(left: CanvasRect, right: CanvasRect) {
  return left.left <= right.right &&
    left.right >= right.left &&
    left.top <= right.bottom &&
    left.bottom >= right.top;
}

export function viewportWorldRect(viewport: CanvasViewport, canvasSize: { width: number; height: number }, overscanScreen = 1400) {
  const width = canvasSize.width / viewport.zoom;
  const height = canvasSize.height / viewport.zoom;
  const left = -viewport.x / viewport.zoom;
  const top = -viewport.y / viewport.zoom;
  return expandedRect({
    left,
    top,
    right: left + width,
    bottom: top + height,
    centerX: left + width / 2,
    centerY: top + height / 2,
    width,
    height,
  }, overscanScreen / viewport.zoom);
}

export function canvasScreenRect(canvasSize: { width: number; height: number }): CanvasRect {
  const width = Math.max(1, canvasSize.width);
  const height = Math.max(1, canvasSize.height);
  return {
    left: 0,
    top: 0,
    right: width,
    bottom: height,
    centerX: width / 2,
    centerY: height / 2,
    width,
    height,
  };
}

export function rectFromScreenBounds(left: number, top: number, right: number, bottom: number): CanvasRect {
  const width = Math.max(1, right - left);
  const height = Math.max(1, bottom - top);
  return {
    left,
    top,
    right: left + width,
    bottom: top + height,
    centerX: left + width / 2,
    centerY: top + height / 2,
    width,
    height,
  };
}

export function minZoomForRect(rect: CanvasRect, viewportRect: CanvasRect, paddingScreen = MIN_ZOOM_FIT_PADDING_SCREEN) {
  const availableWidth = Math.max(FIT_VIEW_MIN_SCREEN_SIZE.width, viewportRect.width - paddingScreen * 2);
  const availableHeight = Math.max(FIT_VIEW_MIN_SCREEN_SIZE.height, viewportRect.height - paddingScreen * 2);
  const fitZoom = Math.min(
    1,
    availableWidth / Math.max(rect.width, 1),
    availableHeight / Math.max(rect.height, 1),
  );
  return Number(clamp(fitZoom * FIT_VIEW_ZOOM_HEADROOM, ABSOLUTE_MIN_ZOOM, DEFAULT_MIN_ZOOM).toFixed(3));
}

export function viewportForRect(
  rect: CanvasRect,
  canvasSize: { width: number; height: number },
  options?: {
    paddingScreen?: number;
    minZoom?: number;
    safeViewport?: CanvasRect;
  },
): CanvasViewport {
  const paddingScreen = options?.paddingScreen ?? FIT_VIEW_PADDING_SCREEN;
  const safeViewport = options?.safeViewport ?? canvasScreenRect(canvasSize);
  const minZoom = options?.minZoom ?? ABSOLUTE_MIN_ZOOM;
  const availableWidth = Math.max(FIT_VIEW_MIN_SCREEN_SIZE.width, safeViewport.width - paddingScreen * 2);
  const availableHeight = Math.max(FIT_VIEW_MIN_SCREEN_SIZE.height, safeViewport.height - paddingScreen * 2);
  const zoom = Number(clamp(
    Math.min(1, availableWidth / Math.max(rect.width, 1), availableHeight / Math.max(rect.height, 1)),
    minZoom,
    1,
  ).toFixed(3));

  return normalizeViewport({
    x: Math.round(safeViewport.centerX - rect.centerX * zoom),
    y: Math.round(safeViewport.centerY - rect.centerY * zoom),
    zoom,
  }, minZoom);
}

export function edgeWorldRect(from: CanvasPoint, to: CanvasPoint, padding: number): CanvasRect {
  const left = Math.min(from.x, to.x) - padding;
  const top = Math.min(from.y, to.y) - padding;
  const right = Math.max(from.x, to.x) + padding;
  const bottom = Math.max(from.y, to.y) + padding;
  return {
    left,
    top,
    right,
    bottom,
    centerX: left + (right - left) / 2,
    centerY: top + (bottom - top) / 2,
    width: right - left,
    height: bottom - top,
  };
}
