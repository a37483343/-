import { useEffect } from 'react';
import type { PendingAnnotation } from './workflowCanvasAnnotationCommandTypes';

interface UseAnnotationEscapeCancelOptions {
  annotationMode: boolean;
  moveScaleMode: boolean;
  pendingAnnotation: PendingAnnotation | null;
  cancelPendingAnnotation: () => void;
  exitAnnotationMode: () => void;
  exitMoveScaleMode: () => void;
}

export function useAnnotationEscapeCancel({
  annotationMode,
  moveScaleMode,
  pendingAnnotation,
  cancelPendingAnnotation,
  exitAnnotationMode,
  exitMoveScaleMode,
}: UseAnnotationEscapeCancelOptions) {
  useEffect(() => {
    if (!annotationMode && !moveScaleMode && !pendingAnnotation) {
      return undefined;
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      if (pendingAnnotation) {
        cancelPendingAnnotation();
        return;
      }
      if (moveScaleMode) {
        exitMoveScaleMode();
        return;
      }
      exitAnnotationMode();
    }
    window.addEventListener('keydown', handleKeyDown, { capture: true });
    return () => {
      window.removeEventListener('keydown', handleKeyDown, { capture: true });
    };
  }, [
    annotationMode,
    cancelPendingAnnotation,
    exitAnnotationMode,
    exitMoveScaleMode,
    moveScaleMode,
    pendingAnnotation,
  ]);
}
