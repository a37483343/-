import type { CanvasImageAnnotation, CanvasImageAnnotationType, CanvasNodeData, CanvasPoint, CanvasSize } from '../../types';

export const DEFAULT_ANNOTATION_COLOR = '#c93a3a';
export const DEFAULT_ANNOTATION_STROKE_WIDTH = 3;
export const DEFAULT_ANNOTATION_LABEL_OFFSET = 0.1;

export interface AnnotationRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface WorldAnnotationGeometry {
  imageRect: AnnotationRect;
  start: CanvasPoint;
  end: CanvasPoint;
  labelPosition: CanvasPoint;
}

export function createAnnotationId() {
  return `image-annotation-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function clampAnnotationCoordinate(value: number) {
  return Math.min(Math.max(value, -4), 4);
}

export function imageAnnotationRectForNode(node: Pick<CanvasNodeData, 'position' | 'size'>): AnnotationRect {
  return {
    x: node.position.x,
    y: node.position.y,
    width: Math.max(1, node.size.width),
    height: Math.max(1, node.size.height),
  };
}

export function worldPointToAnnotationPoint(point: CanvasPoint, rect: AnnotationRect): CanvasPoint {
  return {
    x: clampAnnotationCoordinate((point.x - rect.x) / Math.max(rect.width, 1)),
    y: clampAnnotationCoordinate((point.y - rect.y) / Math.max(rect.height, 1)),
  };
}

export function annotationPointToWorld(point: CanvasPoint, rect: AnnotationRect): CanvasPoint {
  return {
    x: rect.x + point.x * rect.width,
    y: rect.y + point.y * rect.height,
  };
}

export function annotationGeometryForNode(
  node: Pick<CanvasNodeData, 'position' | 'size'>,
  annotation: CanvasImageAnnotation,
): WorldAnnotationGeometry {
  const imageRect = imageAnnotationRectForNode(node);
  return annotationGeometryForRect(annotation, imageRect);
}

export function annotationGeometryForRect(
  annotation: CanvasImageAnnotation,
  imageRect: AnnotationRect,
): WorldAnnotationGeometry {
  return {
    imageRect,
    start: annotationPointToWorld(annotation.start, imageRect),
    end: annotationPointToWorld(annotation.end, imageRect),
    labelPosition: annotationPointToWorld(annotation.labelPosition, imageRect),
  };
}

export function defaultLabelPosition(start: CanvasPoint, end: CanvasPoint, rect: AnnotationRect): CanvasPoint {
  const direction = end.x >= start.x ? 1 : -1;
  return worldPointToAnnotationPoint({
    x: end.x + rect.width * DEFAULT_ANNOTATION_LABEL_OFFSET * direction,
    y: end.y,
  }, rect);
}

export function defaultAnnotationLabelPosition(
  type: CanvasImageAnnotationType,
  start: CanvasPoint,
  end: CanvasPoint,
  rect: AnnotationRect,
): CanvasPoint {
  if (type !== 'circle-text') {
    return defaultLabelPosition(start, end, rect);
  }

  const direction = end.x >= start.x ? 1 : -1;
  const left = Math.min(start.x, end.x);
  const right = Math.max(start.x, end.x);
  const centerY = (start.y + end.y) / 2;
  return worldPointToAnnotationPoint({
    x: (direction > 0 ? right : left) + rect.width * DEFAULT_ANNOTATION_LABEL_OFFSET * direction,
    y: centerY,
  }, rect);
}

export function annotationDisplaySize(assetSize: CanvasSize | undefined, fallback: CanvasSize): CanvasSize {
  if (!assetSize?.width || !assetSize.height) {
    return fallback;
  }
  return assetSize;
}
