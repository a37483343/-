import { useCallback, useEffect, useRef, useState, type PointerEvent, type RefObject } from 'react';
import type { CanvasPoint } from '../../../types';

interface ViewportSize {
  width: number;
  height: number;
}

interface FloatingPanelDragSession {
  pointerId: number;
  startX: number;
  startY: number;
  originX: number;
  originY: number;
  currentX: number;
  currentY: number;
}

interface UseFloatingPanelDragOptions {
  panelRef: RefObject<HTMLElement | null>;
  positionRef: RefObject<CanvasPoint>;
  viewportRef: RefObject<ViewportSize>;
  clampPosition: (position: CanvasPoint, viewport: ViewportSize) => CanvasPoint;
  commitPosition: (position: CanvasPoint) => void;
}

function isPanelDragBlocked(target: EventTarget | null) {
  return target instanceof HTMLElement && Boolean(target.closest('button, input, select, textarea, a'));
}

export function useFloatingPanelDrag({
  panelRef,
  positionRef,
  viewportRef,
  clampPosition,
  commitPosition,
}: UseFloatingPanelDragOptions) {
  const [isDragging, setIsDragging] = useState(false);
  const dragRef = useRef<FloatingPanelDragSession | null>(null);
  const frameRef = useRef<number | undefined>(undefined);
  const offsetRef = useRef<CanvasPoint | undefined>(undefined);

  const applyTransform = useCallback((position: CanvasPoint) => {
    const element = panelRef.current;
    if (!element) {
      return;
    }
    element.style.willChange = 'transform';
    element.style.transition = 'none';
    element.style.transform = `translate3d(${Math.round(position.x)}px, ${Math.round(position.y)}px, 0)`;
  }, [panelRef]);

  const clearTransform = useCallback(() => {
    const element = panelRef.current;
    if (!element) {
      return;
    }
    element.style.transform = '';
    element.style.transition = '';
    element.style.willChange = '';
  }, [panelRef]);

  const cancelPendingFrame = useCallback(() => {
    if (frameRef.current !== undefined) {
      window.cancelAnimationFrame(frameRef.current);
      frameRef.current = undefined;
    }
  }, []);

  const startDrag = useCallback((event: PointerEvent<HTMLElement>) => {
    if (isPanelDragBlocked(event.target)) {
      return;
    }
    event.preventDefault();
    cancelPendingFrame();
    clearTransform();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: positionRef.current.x,
      originY: positionRef.current.y,
      currentX: positionRef.current.x,
      currentY: positionRef.current.y,
    };
    setIsDragging(true);
  }, [cancelPendingFrame, clearTransform, positionRef]);

  const moveDrag = useCallback((event: PointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }

    event.preventDefault();
    const nextPosition = clampPosition({
      x: drag.originX + event.clientX - drag.startX,
      y: drag.originY + event.clientY - drag.startY,
    }, viewportRef.current);
    drag.currentX = nextPosition.x;
    drag.currentY = nextPosition.y;
    offsetRef.current = {
      x: nextPosition.x - drag.originX,
      y: nextPosition.y - drag.originY,
    };
    if (frameRef.current !== undefined) {
      return;
    }
    frameRef.current = window.requestAnimationFrame(() => {
      frameRef.current = undefined;
      const pendingOffset = offsetRef.current;
      if (pendingOffset) {
        applyTransform(pendingOffset);
      }
    });
  }, [applyTransform, clampPosition, viewportRef]);

  const stopDrag = useCallback((event: PointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    cancelPendingFrame();
    offsetRef.current = undefined;
    dragRef.current = null;
    clearTransform();
    commitPosition(clampPosition({
      x: drag.currentX,
      y: drag.currentY,
    }, viewportRef.current));
    setIsDragging(false);
  }, [cancelPendingFrame, clampPosition, clearTransform, commitPosition, viewportRef]);

  useEffect(() => () => {
    cancelPendingFrame();
  }, [cancelPendingFrame]);

  return {
    isDragging,
    startDrag,
    moveDrag,
    stopDrag,
  };
}
