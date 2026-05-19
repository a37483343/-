import type { RefObject } from 'react';
import { useEffect } from 'react';

export function attachPointerGlow(element: HTMLElement) {
  let frame = 0;
  let nextX = 0;
  let nextY = 0;

  function flush() {
    frame = 0;
    element.style.setProperty('--mx', `${nextX}px`);
    element.style.setProperty('--my', `${nextY}px`);
  }

  function handlePointerMove(event: PointerEvent) {
    const rect = element.getBoundingClientRect();
    nextX = event.clientX - rect.left;
    nextY = event.clientY - rect.top;

    if (!frame) {
      frame = window.requestAnimationFrame(flush);
    }
  }

  element.addEventListener('pointermove', handlePointerMove);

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
