import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, RefObject } from 'react';
import { canvasCursorMeta, type CanvasCursorIntent } from '../../canvas/cursorMeta';

const nativeCursorSelector = [
  'button',
  'input',
  'select',
  'textarea',
  'a',
  '[contenteditable="true"]',
  '[contenteditable=""]',
  '.canvas-float',
  '.canvas-menu',
  '.canvas-inspector',
  '.canvas-log-drawer',
  '.ai-assistant-sidebar',
  '.knowledge-panel',
  '.image-preview-modal',
].join(',');

function elementFromTarget(target: EventTarget | null) {
  if (target instanceof Element) {
    return target;
  }
  return target instanceof Node ? target.parentElement : null;
}

function shouldUseNativeCursor(target: EventTarget | null) {
  return Boolean(elementFromTarget(target)?.closest(nativeCursorSelector));
}

interface CanvasCursorOverlayProps {
  rootRef: RefObject<HTMLDivElement | null>;
  intent: CanvasCursorIntent;
}

export function CanvasCursorOverlay({ rootRef, intent }: CanvasCursorOverlayProps) {
  const cursorRef = useRef<HTMLDivElement | null>(null);
  const visibleRef = useRef(false);
  const pressedRef = useRef(false);
  const [visible, setVisible] = useState(false);
  const [pressed, setPressed] = useState(false);
  const meta = canvasCursorMeta[intent];

  useEffect(() => {
    const root = rootRef.current;
    if (!root) {
      return undefined;
    }
    const rootElement = root;

    let frame = 0;
    let nextX = 0;
    let nextY = 0;

    function updateVisible(nextVisible: boolean) {
      if (visibleRef.current === nextVisible) {
        return;
      }
      visibleRef.current = nextVisible;
      setVisible(nextVisible);
    }

    function updatePressed(nextPressed: boolean) {
      if (pressedRef.current === nextPressed) {
        return;
      }
      pressedRef.current = nextPressed;
      setPressed(nextPressed);
    }

    function flushPosition() {
      frame = 0;
      if (cursorRef.current) {
        cursorRef.current.style.transform = `translate3d(${nextX}px, ${nextY}px, 0)`;
      }
    }

    function schedulePosition(clientX: number, clientY: number) {
      const rect = rootElement.getBoundingClientRect();
      nextX = Math.round(clientX - rect.left);
      nextY = Math.round(clientY - rect.top);
      if (!frame) {
        frame = window.requestAnimationFrame(flushPosition);
      }
    }

    function handlePointerMove(event: PointerEvent) {
      if (event.pointerType === 'touch') {
        updateVisible(false);
        return;
      }
      schedulePosition(event.clientX, event.clientY);
      updateVisible(!shouldUseNativeCursor(event.target));
    }

    function handlePointerEnter(event: PointerEvent) {
      if (event.pointerType === 'touch') {
        return;
      }
      schedulePosition(event.clientX, event.clientY);
      updateVisible(!shouldUseNativeCursor(event.target));
    }

    function handlePointerLeave() {
      updateVisible(false);
      updatePressed(false);
    }

    function handlePointerDown(event: PointerEvent) {
      if (event.pointerType !== 'touch' && !shouldUseNativeCursor(event.target)) {
        updatePressed(true);
      }
    }

    function handlePointerUp() {
      updatePressed(false);
    }

    rootElement.addEventListener('pointerenter', handlePointerEnter, { passive: true });
    rootElement.addEventListener('pointermove', handlePointerMove, { passive: true });
    rootElement.addEventListener('pointerleave', handlePointerLeave, { passive: true });
    rootElement.addEventListener('pointerdown', handlePointerDown, { passive: true });
    window.addEventListener('pointerup', handlePointerUp, { passive: true });
    window.addEventListener('blur', handlePointerLeave);

    return () => {
      if (frame) {
        window.cancelAnimationFrame(frame);
      }
      rootElement.removeEventListener('pointerenter', handlePointerEnter);
      rootElement.removeEventListener('pointermove', handlePointerMove);
      rootElement.removeEventListener('pointerleave', handlePointerLeave);
      rootElement.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('blur', handlePointerLeave);
    };
  }, [rootRef]);

  return (
    <div
      ref={cursorRef}
      className={[
        'canvas-cursor-overlay',
        visible ? 'is-visible' : '',
        pressed ? 'is-pressed' : '',
        `canvas-cursor-overlay--${intent}`,
      ].filter(Boolean).join(' ')}
      aria-hidden="true"
      style={{
        '--canvas-cursor-color': meta.color,
        '--canvas-cursor-glow': meta.glow,
        '--canvas-cursor-text-color': meta.textColor,
      } as CSSProperties}
    >
      <span className="canvas-cursor-ring" />
      <span className="canvas-cursor-pointer" />
      <span className="canvas-cursor-label">{meta.label}</span>
    </div>
  );
}
