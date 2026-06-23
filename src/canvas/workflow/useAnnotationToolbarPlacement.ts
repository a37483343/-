import { useLayoutEffect, useState, type CSSProperties, type RefObject } from 'react';
import type { CanvasNodeData, CanvasSize, CanvasViewport } from '../../types';

interface ScreenRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

interface UseAnnotationToolbarPlacementOptions {
  canvasRef: RefObject<HTMLDivElement | null>;
  targetNode?: CanvasNodeData;
  viewport: CanvasViewport;
  canvasSize: CanvasSize;
  visible: boolean;
  expanded: boolean;
}

export interface AnnotationToolbarPlacement {
  style: CSSProperties;
  placement: 'top' | 'right' | 'bottom' | 'left';
}

const EDGE_MARGIN = 16;
const TOOLBAR_GAP = 8;
const COLLAPSED_WIDTH = 108;
const COLLAPSED_HEIGHT = 38;
const EXPANDED_WIDTH = 590;
const EXPANDED_HEIGHT = 44;

function clamp(value: number, min: number, max: number) {
  if (max < min) {
    return min;
  }
  return Math.min(Math.max(value, min), max);
}

function defaultSafeRect(canvasSize: CanvasSize): ScreenRect {
  return {
    left: EDGE_MARGIN,
    top: 72,
    right: Math.max(EDGE_MARGIN + 1, canvasSize.width - EDGE_MARGIN),
    bottom: Math.max(73, canvasSize.height - 88),
    width: Math.max(1, canvasSize.width - EDGE_MARGIN * 2),
    height: Math.max(1, canvasSize.height - 160),
  };
}

function rectFromBounds(left: number, top: number, right: number, bottom: number): ScreenRect {
  return {
    left,
    top,
    right,
    bottom,
    width: Math.max(1, right - left),
    height: Math.max(1, bottom - top),
  };
}

function nodeScreenRect(node: CanvasNodeData, viewport: CanvasViewport): ScreenRect {
  const left = node.position.x * viewport.zoom + viewport.x;
  const top = node.position.y * viewport.zoom + viewport.y;
  const width = node.size.width * viewport.zoom;
  const height = node.size.height * viewport.zoom;
  return rectFromBounds(left, top, left + width, top + height);
}

function sameRect(left: number, top: number, right: number, bottom: number, rect: ScreenRect) {
  return (
    Math.abs(left - rect.left) < 0.5 &&
    Math.abs(top - rect.top) < 0.5 &&
    Math.abs(right - rect.right) < 0.5 &&
    Math.abs(bottom - rect.bottom) < 0.5
  );
}

function liveNodeScreenRect(
  canvas: HTMLDivElement | null,
  node: CanvasNodeData,
  viewport: CanvasViewport,
): ScreenRect {
  const fallback = nodeScreenRect(node, viewport);
  const canvasRect = canvas?.getBoundingClientRect();
  if (!canvas || !canvasRect) {
    return fallback;
  }

  const nodeElements = canvas.querySelectorAll<HTMLElement>('.node-position[data-node-id]');
  for (const element of nodeElements) {
    if (element.dataset.nodeId !== node.id) {
      continue;
    }
    const rect = element.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return fallback;
    }
    const left = rect.left - canvasRect.left;
    const top = rect.top - canvasRect.top;
    const right = rect.right - canvasRect.left;
    const bottom = rect.bottom - canvasRect.top;
    return rectFromBounds(left, top, right, bottom);
  }
  return fallback;
}

function readSafeRect(canvas: HTMLDivElement | null, canvasSize: CanvasSize): ScreenRect {
  const fallback = defaultSafeRect(canvasSize);
  const canvasRect = canvas?.getBoundingClientRect();
  if (!canvas || !canvasRect) {
    return fallback;
  }

  let left = EDGE_MARGIN;
  let top = EDGE_MARGIN;
  let right = Math.max(left + 1, canvasSize.width - EDGE_MARGIN);
  let bottom = Math.max(top + 1, canvasSize.height - EDGE_MARGIN);

  const topbar = canvas.querySelector<HTMLElement>('.canvas-topbar')?.getBoundingClientRect();
  if (topbar && topbar.bottom > canvasRect.top && topbar.top < canvasRect.top + canvasSize.height * 0.35) {
    top = Math.max(top, Math.round(topbar.bottom - canvasRect.top + 12));
  }

  const assistant = canvas.querySelector<HTMLElement>('.ai-assistant-sidebar:not(.is-collapsed)')?.getBoundingClientRect();
  if (
    assistant &&
    assistant.left < canvasRect.right &&
    assistant.right > canvasRect.left &&
    assistant.left > canvasRect.left + canvasSize.width * 0.35
  ) {
    right = Math.min(right, Math.round(assistant.left - canvasRect.left - 14));
  }

  const bottomSelectors = [
    '.canvas-zoom',
    '.canvas-hint',
    '.canvas-bottom-right-hud',
    '.canvas-log-drawer.is-open',
  ];
  bottomSelectors.forEach((selector) => {
    canvas.querySelectorAll<HTMLElement>(selector).forEach((element) => {
      const rect = element.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0 || rect.top < canvasRect.top + canvasSize.height * 0.45) {
        return;
      }
      const elementLeft = rect.left - canvasRect.left;
      const elementRight = rect.right - canvasRect.left;
      if (elementRight <= left || elementLeft >= right) {
        return;
      }
      bottom = Math.min(bottom, Math.round(rect.top - canvasRect.top - 14));
    });
  });

  if (right - left < 1 || bottom - top < 1) {
    return fallback;
  }
  return rectFromBounds(left, top, right, bottom);
}

function toolbarPlacementForRect({
  target,
  safeRect,
  expanded,
}: {
  target: ScreenRect;
  safeRect: ScreenRect;
  expanded: boolean;
}): AnnotationToolbarPlacement {
  if (expanded) {
    const toolbarWidth = Math.min(EXPANDED_WIDTH, Math.max(1, safeRect.width));
    const targetCenter = target.left + target.width / 2;
    const preferredLeft = targetCenter - toolbarWidth / 2;
    const left = Math.round(clamp(preferredLeft, safeRect.left, safeRect.right - toolbarWidth));
    const topCandidate = target.top - EXPANDED_HEIGHT - TOOLBAR_GAP;
    const bottomCandidate = target.bottom + TOOLBAR_GAP;
    const hasRoomAbove = topCandidate >= safeRect.top;
    const hasRoomBelow = bottomCandidate + EXPANDED_HEIGHT <= safeRect.bottom;
    const placement: AnnotationToolbarPlacement['placement'] = hasRoomAbove || !hasRoomBelow ? 'top' : 'bottom';
    const top = Math.round(clamp(
      placement === 'top' ? topCandidate : bottomCandidate,
      safeRect.top,
      safeRect.bottom - EXPANDED_HEIGHT,
    ));

    return {
      placement,
      style: {
        left,
        top,
        width: Math.round(toolbarWidth),
        maxWidth: Math.round(Math.max(1, safeRect.width)),
      },
    };
  }

  const toolbarWidth = Math.min(COLLAPSED_WIDTH, Math.max(1, safeRect.width));
  const rightOutsideLeft = target.right + TOOLBAR_GAP;
  if (rightOutsideLeft + toolbarWidth <= safeRect.right) {
    return {
      placement: 'right',
      style: {
        left: Math.round(rightOutsideLeft),
        top: Math.round(clamp(target.top + 6, safeRect.top, safeRect.bottom - COLLAPSED_HEIGHT)),
        maxWidth: Math.round(Math.max(1, safeRect.width)),
      },
    };
  }

  const leftOutsideLeft = target.left - toolbarWidth - TOOLBAR_GAP;
  if (leftOutsideLeft >= safeRect.left) {
    return {
      placement: 'left',
      style: {
        left: Math.round(leftOutsideLeft),
        top: Math.round(clamp(target.top + 6, safeRect.top, safeRect.bottom - COLLAPSED_HEIGHT)),
        maxWidth: Math.round(Math.max(1, safeRect.width)),
      },
    };
  }

  const left = Math.round(clamp(target.right - toolbarWidth, safeRect.left, safeRect.right - toolbarWidth));
  const bottomCandidate = target.bottom + TOOLBAR_GAP;
  if (bottomCandidate + COLLAPSED_HEIGHT <= safeRect.bottom) {
    return {
      placement: 'bottom',
      style: {
        left,
        top: Math.round(bottomCandidate),
        maxWidth: Math.round(Math.max(1, safeRect.width)),
      },
    };
  }

  const topCandidate = target.top - COLLAPSED_HEIGHT - TOOLBAR_GAP;
  const top = Math.round(clamp(topCandidate, safeRect.top, safeRect.bottom - COLLAPSED_HEIGHT));

  return {
    placement: 'top',
    style: {
      left,
      top,
      maxWidth: Math.round(Math.max(1, safeRect.width)),
    },
  };
}

function samePlacement(left: AnnotationToolbarPlacement | null, right: AnnotationToolbarPlacement | null) {
  if (left === right) {
    return true;
  }
  if (!left || !right || left.placement !== right.placement) {
    return false;
  }
  return (
    left.style.left === right.style.left &&
    left.style.top === right.style.top &&
    left.style.width === right.style.width &&
    left.style.maxWidth === right.style.maxWidth
  );
}

export function useAnnotationToolbarPlacement({
  canvasRef,
  targetNode,
  viewport,
  canvasSize,
  visible,
  expanded,
}: UseAnnotationToolbarPlacementOptions): AnnotationToolbarPlacement | null {
  const [placement, setPlacement] = useState<AnnotationToolbarPlacement | null>(null);

  useLayoutEffect(() => {
    if (!visible || !targetNode) {
      setPlacement(null);
      return undefined;
    }

    let frameId: number | null = null;
    let lastTargetRect: ScreenRect | null = null;
    let lastSafeRect: ScreenRect | null = null;

    const updatePlacement = () => {
      const canvas = canvasRef.current;
      const target = liveNodeScreenRect(canvas, targetNode, viewport);
      const safeRect = readSafeRect(canvas, canvasSize);
      const targetUnchanged = lastTargetRect &&
        sameRect(target.left, target.top, target.right, target.bottom, lastTargetRect);
      const safeRectUnchanged = lastSafeRect &&
        sameRect(safeRect.left, safeRect.top, safeRect.right, safeRect.bottom, lastSafeRect);
      if (!targetUnchanged || !safeRectUnchanged) {
        lastTargetRect = target;
        lastSafeRect = safeRect;
        const nextPlacement = toolbarPlacementForRect({ target, safeRect, expanded });
        setPlacement((current) => (
          samePlacement(current, nextPlacement) ? current : nextPlacement
        ));
      }
      frameId = window.requestAnimationFrame(updatePlacement);
    };

    updatePlacement();
    const observer = typeof ResizeObserver !== 'undefined' && canvasRef.current
      ? new ResizeObserver(() => {
          lastSafeRect = null;
        })
      : undefined;
    if (canvasRef.current && observer) {
      observer.observe(canvasRef.current);
    }
    return () => {
      if (frameId !== null) {
        window.cancelAnimationFrame(frameId);
      }
      observer?.disconnect();
    };
  }, [canvasRef, canvasSize, expanded, targetNode, viewport, visible]);

  return placement;
}
