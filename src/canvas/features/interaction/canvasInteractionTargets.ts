import type { PointerEvent } from 'react';

export function latestPointerClientPoint(event: PointerEvent<Element>) {
  const nativeEvent = event.nativeEvent as { getCoalescedEvents?: () => Array<{ clientX: number; clientY: number }> };
  const coalesced = nativeEvent.getCoalescedEvents?.();
  const latest = coalesced?.[coalesced.length - 1];
  return {
    clientX: latest?.clientX ?? event.clientX,
    clientY: latest?.clientY ?? event.clientY,
  };
}

export function isInteractiveCanvasTarget(target: EventTarget) {
  if (!(target instanceof Element)) {
    return false;
  }

  return Boolean(
    target.closest([
      'button',
      'input',
      'select',
      'textarea',
      'a',
      '[contenteditable="true"]',
      '[contenteditable="plaintext-only"]',
      '[role="textbox"]',
      '[data-canvas-interactive="true"]',
      '.node-prompt-field',
      '.node-rich-prompt-field',
      '.image-preview-modal',
      '.canvas-float',
      '.canvas-menu',
      '.connection-handle',
    ].join(', ')),
  );
}

export function isCanvasDoubleClickBlockedTarget(target: EventTarget) {
  if (!(target instanceof Element)) {
    return false;
  }

  return Boolean(
    target.closest([
      '.node-position',
      '[data-edge-id]',
      '.free-image',
      '.node-preview-stage',
      '.meta-branch-tile',
      '.meta-instruction-branch-row',
      '.image-preview-modal',
      '.canvas-float',
      '.canvas-menu',
      '.connection-handle',
      'button',
      'input',
      'select',
      'textarea',
      'a',
    ].join(', ')),
  );
}

export function isPointInsideCanvasNode(root: HTMLElement | null, x: number, y: number) {
  if (!root) {
    return false;
  }

  const nodeElements = root.querySelectorAll<HTMLElement>('.node-position');
  for (const element of nodeElements) {
    const rect = element.getBoundingClientRect();
    if (
      rect.width > 0 &&
      rect.height > 0 &&
      x >= rect.left &&
      x <= rect.right &&
      y >= rect.top &&
      y <= rect.bottom
    ) {
      return true;
    }
  }
  return false;
}
