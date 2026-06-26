import type { CanvasNodeData, CanvasPoint, CanvasSize, CanvasViewport } from '../../types';
import {
  MAX_PERSISTED_CANVAS_COORDINATE,
  MAX_PERSISTED_CANVAS_ZOOM,
  MAX_PERSISTED_NODE_SIZE,
  MIN_PERSISTED_CANVAS_ZOOM,
  RECOVERY_VIEWPORT_PADDING,
  RECOVERY_VIEWPORT_SIZE,
} from './workflowDefaults';
import {
  clampNumber,
  finiteClampedNumber,
  finiteNumber,
  isRecord,
} from './workflowStateUtils';

export function normalizeCanvasPoint(point: Partial<CanvasPoint> | undefined, fallback: CanvasPoint): CanvasPoint {
  const source = isRecord(point) ? point : {};
  return {
    x: finiteClampedNumber(source.x, fallback.x, -MAX_PERSISTED_CANVAS_COORDINATE, MAX_PERSISTED_CANVAS_COORDINATE),
    y: finiteClampedNumber(source.y, fallback.y, -MAX_PERSISTED_CANVAS_COORDINATE, MAX_PERSISTED_CANVAS_COORDINATE),
  };
}

export function normalizeCanvasSize(size: Partial<CanvasSize> | undefined, fallback: CanvasSize): CanvasSize {
  const source = isRecord(size) ? size : {};
  return {
    width: finiteClampedNumber(source.width, fallback.width, 120, MAX_PERSISTED_NODE_SIZE.width),
    height: finiteClampedNumber(source.height, fallback.height, 80, MAX_PERSISTED_NODE_SIZE.height),
  };
}

function normalizeViewportState(viewport: Partial<CanvasViewport> | undefined, fallback: CanvasViewport): CanvasViewport {
  const source = isRecord(viewport) ? viewport : {};
  const zoom = finiteNumber(source.zoom, fallback.zoom);
  return {
    x: finiteClampedNumber(source.x, fallback.x, -MAX_PERSISTED_CANVAS_COORDINATE, MAX_PERSISTED_CANVAS_COORDINATE),
    y: finiteClampedNumber(source.y, fallback.y, -MAX_PERSISTED_CANVAS_COORDINATE, MAX_PERSISTED_CANVAS_COORDINATE),
    zoom: Math.min(MAX_PERSISTED_CANVAS_ZOOM, Math.max(MIN_PERSISTED_CANVAS_ZOOM, zoom)),
  };
}

function nodeRect(node: CanvasNodeData) {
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
    width,
    height,
    centerX: left + width / 2,
    centerY: top + height / 2,
  };
}

function boundsForCanvasNodes(nodes: CanvasNodeData[]) {
  if (!nodes.length) {
    return undefined;
  }

  const rects = nodes.map(nodeRect);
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
    width,
    height,
    centerX: left + width / 2,
    centerY: top + height / 2,
  };
}

function rectsIntersect(
  left: { left: number; right: number; top: number; bottom: number },
  right: { left: number; right: number; top: number; bottom: number },
) {
  return left.left <= right.right &&
    left.right >= right.left &&
    left.top <= right.bottom &&
    left.bottom >= right.top;
}

function viewportRect(viewport: CanvasViewport, padding = 0) {
  const zoom = Math.max(viewport.zoom, MIN_PERSISTED_CANVAS_ZOOM);
  const width = RECOVERY_VIEWPORT_SIZE.width / zoom;
  const height = RECOVERY_VIEWPORT_SIZE.height / zoom;
  const left = -viewport.x / zoom - padding;
  const top = -viewport.y / zoom - padding;

  return {
    left,
    top,
    right: left + width + padding * 2,
    bottom: top + height + padding * 2,
  };
}

function viewportForCanvasNodes(nodes: CanvasNodeData[], fallback: CanvasViewport): CanvasViewport {
  const bounds = boundsForCanvasNodes(nodes);
  if (!bounds) {
    return fallback;
  }

  const availableWidth = Math.max(320, RECOVERY_VIEWPORT_SIZE.width - RECOVERY_VIEWPORT_PADDING * 2);
  const availableHeight = Math.max(240, RECOVERY_VIEWPORT_SIZE.height - RECOVERY_VIEWPORT_PADDING * 2);
  const zoom = clampNumber(
    Math.min(1, availableWidth / Math.max(bounds.width, 1), availableHeight / Math.max(bounds.height, 1)),
    MIN_PERSISTED_CANVAS_ZOOM,
    1,
  );

  return normalizeViewportState({
    x: Math.round(RECOVERY_VIEWPORT_SIZE.width / 2 - bounds.centerX * zoom),
    y: Math.round(RECOVERY_VIEWPORT_SIZE.height / 2 - bounds.centerY * zoom),
    zoom,
  }, fallback);
}

export function normalizeViewportForCanvas(
  viewport: Partial<CanvasViewport> | undefined,
  fallback: CanvasViewport,
  nodes: CanvasNodeData[],
) {
  const normalized = normalizeViewportState(viewport, fallback);
  const bounds = boundsForCanvasNodes(nodes);
  if (!bounds) {
    return normalized;
  }

  if (rectsIntersect(viewportRect(normalized, RECOVERY_VIEWPORT_PADDING * 2), bounds)) {
    return normalized;
  }

  return viewportForCanvasNodes(nodes, fallback);
}
