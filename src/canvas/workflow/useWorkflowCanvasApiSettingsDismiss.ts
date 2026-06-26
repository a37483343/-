import { useEffect, type RefObject } from 'react';

interface UseWorkflowCanvasApiSettingsDismissOptions {
  open: boolean;
  panelRef: RefObject<HTMLElement | null>;
  onClose: () => void;
}

export function useWorkflowCanvasApiSettingsDismiss({
  open,
  panelRef,
  onClose,
}: UseWorkflowCanvasApiSettingsDismissOptions) {
  useEffect(() => {
    if (!open) {
      return undefined;
    }

    function closeOnOutsidePointer(event: globalThis.PointerEvent) {
      if (event.target instanceof Node && panelRef.current?.contains(event.target)) {
        return;
      }
      if (event.target instanceof Element && event.target.closest('.canvas-api-settings-toggle')) {
        return;
      }
      onClose();
    }

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onClose();
      }
    }

    window.addEventListener('pointerdown', closeOnOutsidePointer);
    window.addEventListener('keydown', closeOnEscape);
    return () => {
      window.removeEventListener('pointerdown', closeOnOutsidePointer);
      window.removeEventListener('keydown', closeOnEscape);
    };
  }, [onClose, open, panelRef]);
}
