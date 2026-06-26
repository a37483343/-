import type { RefObject } from 'react';
import { useEffect } from 'react';

export function attachPointerGlow(element: HTMLElement) {
  let frame = 0;
  let nextClientX = 0;
  let nextClientY = 0;

  function flush() {
    frame = 0;
    if (element.closest('.is-interacting, .is-dragging, .reduce-motion, .is-low-effects')) {
      return;
    }
    const rect = element.getBoundingClientRect();
    element.style.setProperty('--mx', `${nextClientX - rect.left}px`);
    element.style.setProperty('--my', `${nextClientY - rect.top}px`);
  }

  function handlePointerMove(event: PointerEvent) {
    if (element.closest('.is-interacting, .is-dragging, .reduce-motion, .is-low-effects')) {
      return;
    }
    nextClientX = event.clientX;
    nextClientY = event.clientY;
    if (!frame) {
      frame = window.requestAnimationFrame(flush);
    }
  }

  element.addEventListener('pointermove', handlePointerMove, { passive: true });

  return () => {
    if (frame) {
      window.cancelAnimationFrame(frame);
    }
    element.removeEventListener('pointermove', handlePointerMove);
  };
}

export function usePointerGlow<T extends HTMLElement>(ref: RefObject<T | null>) {
  useEffect(() => {
    const target = ref.current;
    if (!target) {
      return undefined;
    }
    return attachPointerGlow(target);
  }, [ref]);
}
