import type { PointerEvent } from 'react';
import type { AnnotationRect } from '../annotations/annotationGeometry';
import type { CanvasPoint } from '../../types';

const ANNOTATION_SURFACE_SELECTOR = [
  '[data-canvas-surface="image-preview-stage"]',
  '.image-preview-node-stage',
  '.image-preview-node-tile',
  '.free-image',
  '.free-image-placeholder',
  '.compact-image-surface',
  '.node-preview-stage',
].join(', ');

export function screenPointForEvent(canvas: HTMLDivElement | null, event: PointerEvent) {
  const rect = canvas?.getBoundingClientRect();
  return {
    x: Math.round(event.clientX - (rect?.left ?? 0)),
    y: Math.round(event.clientY - (rect?.top ?? 0)),
  };
}

export function isNodeUiTarget(target: EventTarget | null) {
  return Boolean((target as HTMLElement | null)?.closest('button, input, select, textarea, .connection-handle, .node-resize-handle'));
}

export function imageAnnotationSurfaceElement(target: EventTarget | null) {
  return (target as HTMLElement | null)?.closest(ANNOTATION_SURFACE_SELECTOR) as HTMLElement | null;
}

export function annotationRectForElement(
  element: HTMLElement | null | undefined,
  toWorld: (clientX: number, clientY: number) => CanvasPoint,
): AnnotationRect | undefined {
  const rect = element?.getBoundingClientRect();
  if (!rect || rect.width < 1 || rect.height < 1) {
    return undefined;
  }
  const topLeft = toWorld(rect.left, rect.top);
  const bottomRight = toWorld(rect.right, rect.bottom);
  const x = Math.min(topLeft.x, bottomRight.x);
  const y = Math.min(topLeft.y, bottomRight.y);
  return {
    x,
    y,
    width: Math.max(1, Math.abs(bottomRight.x - topLeft.x)),
    height: Math.max(1, Math.abs(bottomRight.y - topLeft.y)),
  };
}

export function annotationSurfaceForNode(canvas: HTMLElement | null, nodeId: string) {
  if (!canvas) {
    return undefined;
  }
  const nodeElements = canvas.querySelectorAll<HTMLElement>('[data-node-id]');
  for (const element of Array.from(nodeElements)) {
    if (element.dataset.nodeId !== nodeId) {
      continue;
    }
    const surface = element.matches(ANNOTATION_SURFACE_SELECTOR)
      ? element
      : element.querySelector<HTMLElement>(ANNOTATION_SURFACE_SELECTOR);
    if (surface) {
      return surface;
    }
  }
  return undefined;
}
