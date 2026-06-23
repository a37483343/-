import type { CanvasImageTransformRect, CanvasPoint } from '../../types';
import type { AnnotationRect } from './annotationGeometry';

const MIN_RECT_SIZE = 0.025;
const HANDLE_HIT_RADIUS = 0.035;

export type MoveScaleResizeHandle = 'nw' | 'ne' | 'sw' | 'se';

export function clampUnit(value: number) {
  return Math.min(1, Math.max(0, value));
}

export function normalizeMoveScaleRect(rect: CanvasImageTransformRect): CanvasImageTransformRect {
  const x = clampUnit(rect.x);
  const y = clampUnit(rect.y);
  const width = Math.max(MIN_RECT_SIZE, Math.min(1 - x, rect.width));
  const height = Math.max(MIN_RECT_SIZE, Math.min(1 - y, rect.height));
  return { x, y, width, height };
}

export function moveScaleRectFromPoints(
  start: CanvasPoint,
  end: CanvasPoint,
): CanvasImageTransformRect {
  const left = Math.min(start.x, end.x);
  const top = Math.min(start.y, end.y);
  const right = Math.max(start.x, end.x);
  const bottom = Math.max(start.y, end.y);
  return normalizeMoveScaleRect({
    x: left,
    y: top,
    width: right - left,
    height: bottom - top,
  });
}

export function worldPointToMoveScalePoint(point: CanvasPoint, imageRect: AnnotationRect): CanvasPoint {
  return {
    x: clampUnit((point.x - imageRect.x) / Math.max(1, imageRect.width)),
    y: clampUnit((point.y - imageRect.y) / Math.max(1, imageRect.height)),
  };
}

export function moveScalePointToWorld(point: CanvasPoint, imageRect: AnnotationRect): CanvasPoint {
  return {
    x: imageRect.x + point.x * imageRect.width,
    y: imageRect.y + point.y * imageRect.height,
  };
}

export function moveScaleRectToWorld(
  rect: CanvasImageTransformRect,
  imageRect: AnnotationRect,
) {
  const normalized = normalizeMoveScaleRect(rect);
  return {
    x: imageRect.x + normalized.x * imageRect.width,
    y: imageRect.y + normalized.y * imageRect.height,
    width: normalized.width * imageRect.width,
    height: normalized.height * imageRect.height,
  };
}

export function pointInMoveScaleRect(point: CanvasPoint, rect: CanvasImageTransformRect) {
  return point.x >= rect.x &&
    point.x <= rect.x + rect.width &&
    point.y >= rect.y &&
    point.y <= rect.y + rect.height;
}

export function moveScaleHandleAtPoint(
  point: CanvasPoint,
  rect: CanvasImageTransformRect,
): MoveScaleResizeHandle | undefined {
  const handles: Array<[MoveScaleResizeHandle, CanvasPoint]> = [
    ['nw', { x: rect.x, y: rect.y }],
    ['ne', { x: rect.x + rect.width, y: rect.y }],
    ['sw', { x: rect.x, y: rect.y + rect.height }],
    ['se', { x: rect.x + rect.width, y: rect.y + rect.height }],
  ];
  return handles.find(([, handlePoint]) => (
    Math.hypot(point.x - handlePoint.x, point.y - handlePoint.y) <= HANDLE_HIT_RADIUS
  ))?.[0];
}

export function moveScaleRectByDelta(
  rect: CanvasImageTransformRect,
  delta: CanvasPoint,
) {
  const width = Math.max(MIN_RECT_SIZE, Math.min(1, rect.width));
  const height = Math.max(MIN_RECT_SIZE, Math.min(1, rect.height));
  return {
    ...rect,
    width,
    height,
    x: Math.min(Math.max(0, rect.x + delta.x), Math.max(0, 1 - width)),
    y: Math.min(Math.max(0, rect.y + delta.y), Math.max(0, 1 - height)),
  };
}

export function resizeMoveScaleRect(
  rect: CanvasImageTransformRect,
  handle: MoveScaleResizeHandle,
  point: CanvasPoint,
) {
  const left = handle === 'ne' || handle === 'se' ? rect.x : point.x;
  const right = handle === 'nw' || handle === 'sw' ? rect.x + rect.width : point.x;
  const top = handle === 'sw' || handle === 'se' ? rect.y : point.y;
  const bottom = handle === 'nw' || handle === 'ne' ? rect.y + rect.height : point.y;
  return moveScaleRectFromPoints(
    { x: left, y: top },
    { x: right, y: bottom },
  );
}
