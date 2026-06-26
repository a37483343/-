import { useEffect, type MutableRefObject, type RefObject } from 'react';
import type { CanvasInteractionDragState } from '../features/interaction/canvasInteractionSession';

interface FinalizeCapturedPointerOptions {
  completeConnection?: boolean;
  completeSelection?: boolean;
  releasePointer?: boolean;
  commitPreview?: boolean;
}

interface UseWorkflowCanvasWindowPointerEventsOptions {
  canvasRef: RefObject<HTMLDivElement | null>;
  dragRef: MutableRefObject<CanvasInteractionDragState | null>;
  scheduleDragFrame: (clientX: number, clientY: number) => void;
  finalizeCapturedPointerInteraction: (pointerId: number, options?: FinalizeCapturedPointerOptions) => void;
}

export function useWorkflowCanvasWindowPointerEvents({
  canvasRef,
  dragRef,
  scheduleDragFrame,
  finalizeCapturedPointerInteraction,
}: UseWorkflowCanvasWindowPointerEventsOptions) {
  useEffect(() => {
    if (typeof window === 'undefined') {
      return undefined;
    }

    function handleWindowPointerMove(event: globalThis.PointerEvent) {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== event.pointerId) {
        return;
      }
      if (drag.kind === 'pan') {
        event.preventDefault();
        scheduleDragFrame(event.clientX, event.clientY);
      }
    }

    function handleWindowPointerUp(event: globalThis.PointerEvent) {
      finalizeCapturedPointerInteraction(event.pointerId, {
        completeConnection: true,
        completeSelection: true,
        releasePointer: true,
      });
    }

    function handleWindowPointerCancel(event: globalThis.PointerEvent) {
      finalizeCapturedPointerInteraction(event.pointerId, {
        completeConnection: false,
        completeSelection: false,
        releasePointer: true,
        commitPreview: false,
      });
    }

    function handleWindowMouseDown(event: globalThis.MouseEvent) {
      if (event.button === 1 && canvasRef.current?.contains(event.target as Node | null)) {
        event.preventDefault();
      }
    }

    function handleWindowAuxClick(event: globalThis.MouseEvent) {
      if (event.button === 1) {
        event.preventDefault();
      }
    }

    window.addEventListener('pointermove', handleWindowPointerMove, { passive: false });
    window.addEventListener('pointerup', handleWindowPointerUp);
    window.addEventListener('pointercancel', handleWindowPointerCancel);
    window.addEventListener('mousedown', handleWindowMouseDown, { capture: true, passive: false });
    window.addEventListener('auxclick', handleWindowAuxClick, { capture: true });

    return () => {
      window.removeEventListener('pointermove', handleWindowPointerMove);
      window.removeEventListener('pointerup', handleWindowPointerUp);
      window.removeEventListener('pointercancel', handleWindowPointerCancel);
      window.removeEventListener('mousedown', handleWindowMouseDown, { capture: true });
      window.removeEventListener('auxclick', handleWindowAuxClick, { capture: true });
    };
  }, [canvasRef, dragRef, finalizeCapturedPointerInteraction, scheduleDragFrame]);
}
