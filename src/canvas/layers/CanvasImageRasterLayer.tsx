import { memo, useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { screenToWorld, type CanvasRect } from '../features/viewport/viewportGeometry';
import { Canvas2DImageRenderer } from '../image-layer/Canvas2DImageRenderer';
import { WebGLImageRenderer } from '../image-layer/WebGLImageRenderer';
import { getCanvasRasterImageSlots, useCanvasRasterImageSlotStore } from '../image-layer/rasterImageStore';
import {
  subscribeCanvasRasterImageLayerDraw,
  type CanvasRasterImageLayerDrawRequest,
} from '../image-layer/rasterImageEvents';
import type { CanvasImageDrawItem, CanvasImageRenderer, CanvasImageRendererKind } from '../image-layer/types';
import type { CanvasSize, CanvasViewport } from '../../types';

interface CanvasImageRasterLayerProps {
  containerRef: RefObject<HTMLElement | null>;
  enabled: boolean;
  rendererKind: CanvasImageRendererKind;
  viewport: CanvasViewport;
  canvasSize: CanvasSize;
  worldRect: CanvasRect;
}

function rectsIntersect(a: CanvasRect, b: CanvasRect) {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

function canvasItemForSlot(
  slot: ReturnType<typeof getCanvasRasterImageSlots>[number],
  containerRect: DOMRect,
  viewport: CanvasViewport,
  worldRect: CanvasRect,
): CanvasImageDrawItem | undefined {
  const rect = slot.element.getBoundingClientRect();
  if (rect.width <= 1 || rect.height <= 1) {
    return undefined;
  }

  const topLeft = screenToWorld({
    x: rect.left - containerRect.left,
    y: rect.top - containerRect.top,
  }, viewport);
  const itemRect: CanvasRect = {
    left: topLeft.x,
    top: topLeft.y,
    right: topLeft.x + rect.width / viewport.zoom,
    bottom: topLeft.y + rect.height / viewport.zoom,
    width: rect.width / viewport.zoom,
    height: rect.height / viewport.zoom,
    centerX: topLeft.x + rect.width / viewport.zoom / 2,
    centerY: topLeft.y + rect.height / viewport.zoom / 2,
  };
  if (!rectsIntersect(itemRect, worldRect)) {
    return undefined;
  }

  return {
    id: slot.id,
    assetId: slot.assetId,
    alt: slot.alt,
    x: itemRect.left - worldRect.left,
    y: itemRect.top - worldRect.top,
    width: itemRect.width,
    height: itemRect.height,
    radius: Math.min(12 / viewport.zoom, itemRect.width / 2, itemRect.height / 2),
    opacity: slot.opacity,
  };
}

function createRenderer(kind: CanvasImageRendererKind, onInvalidate: () => void): CanvasImageRenderer {
  if (kind === 'webgl') {
    return new WebGLImageRenderer({ onInvalidate });
  }
  return new Canvas2DImageRenderer({ onInvalidate });
}

function pixelRatioForViewport(viewport: CanvasViewport) {
  const dpr = typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1;
  return Math.max(1, Math.min(4, dpr * viewport.zoom));
}

export const CanvasImageRasterLayer = memo(function CanvasImageRasterLayer({
  containerRef,
  enabled,
  rendererKind,
  viewport,
  canvasSize,
  worldRect,
}: CanvasImageRasterLayerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const frameRef = useRef<number | null>(null);
  const pendingDrawRequestRef = useRef<CanvasRasterImageLayerDrawRequest | undefined>(undefined);
  const rendererRef = useRef<CanvasImageRenderer | null>(null);
  const rendererKindRef = useRef<CanvasImageRendererKind>(rendererKind);
  const [activeRendererKind, setActiveRendererKind] = useState<CanvasImageRendererKind>(rendererKind);
  const slotsVersion = useCanvasRasterImageSlotStore((state) => state.version);
  const pixelRatio = useMemo(() => pixelRatioForViewport(viewport), [viewport]);
  const drawStateRef = useRef({ viewport, worldRect, pixelRatio });
  drawStateRef.current = { viewport, worldRect, pixelRatio };

  const draw = useCallback((request?: CanvasRasterImageLayerDrawRequest) => {
    const renderer = rendererRef.current;
    const container = containerRef.current;
    if (!renderer || !container || !canvasRef.current) {
      return;
    }
    const { viewport: stateViewport, worldRect: activeWorldRect, pixelRatio: statePixelRatio } = drawStateRef.current;
    const activeViewport = request?.viewport ?? stateViewport;
    const activePixelRatio = request?.viewport ? pixelRatioForViewport(request.viewport) : statePixelRatio;
    const containerRect = container.getBoundingClientRect();
    const items = getCanvasRasterImageSlots()
      .map((slot) => canvasItemForSlot(slot, containerRect, activeViewport, activeWorldRect))
      .filter(Boolean) as CanvasImageDrawItem[];
    renderer.setMetrics({
      width: activeWorldRect.width,
      height: activeWorldRect.height,
      pixelRatio: activePixelRatio,
    });
    renderer.setItems(items);
    renderer.invalidate();
  }, [containerRef]);

  const scheduleDraw = useCallback((request?: CanvasRasterImageLayerDrawRequest) => {
    if (typeof window === 'undefined' || frameRef.current !== null) {
      if (request?.viewport) {
        pendingDrawRequestRef.current = request;
      }
      return;
    }
    if (request?.viewport) {
      pendingDrawRequestRef.current = request;
    }
    frameRef.current = window.requestAnimationFrame(() => {
      frameRef.current = null;
      const pendingRequest = pendingDrawRequestRef.current;
      pendingDrawRequestRef.current = undefined;
      draw(pendingRequest);
    });
  }, [draw]);

  useEffect(() => {
    if (!enabled) {
      rendererRef.current?.dispose();
      rendererRef.current = null;
      return undefined;
    }

    const canvas = canvasRef.current;
    if (!canvas) {
      return undefined;
    }

    const mountRenderer = (kind: CanvasImageRendererKind) => {
      rendererRef.current?.dispose();
      const nextRenderer = createRenderer(kind, scheduleDraw);
      nextRenderer.mount(canvas);
      rendererRef.current = nextRenderer;
      rendererKindRef.current = kind;
      setActiveRendererKind(kind);
    };

    try {
      mountRenderer(rendererKind);
    } catch {
      mountRenderer('canvas2d');
    }

    function handleContextLost(event: Event) {
      event.preventDefault();
      try {
        mountRenderer('canvas2d');
      } catch {
        rendererRef.current = null;
      }
      scheduleDraw();
    }

    canvas.addEventListener('webglcontextlost', handleContextLost);
    scheduleDraw();

    return () => {
      canvas.removeEventListener('webglcontextlost', handleContextLost);
      if (frameRef.current !== null) {
        window.cancelAnimationFrame(frameRef.current);
        frameRef.current = null;
      }
      rendererRef.current?.dispose();
      rendererRef.current = null;
    };
  }, [enabled, rendererKind, scheduleDraw]);

  useEffect(() => {
    if (!enabled || rendererKindRef.current === rendererKind) {
      return;
    }
    rendererKindRef.current = rendererKind;
  }, [enabled, rendererKind]);

  useEffect(() => {
    if (!enabled) {
      return undefined;
    }
    return subscribeCanvasRasterImageLayerDraw(scheduleDraw);
  }, [enabled, scheduleDraw]);

  useEffect(() => {
    if (!enabled) {
      return;
    }
    scheduleDraw();
  }, [canvasSize, enabled, pixelRatio, scheduleDraw, slotsVersion, viewport, worldRect]);

  if (!enabled) {
    return null;
  }

  return (
    <canvas
      ref={canvasRef}
      className={`canvas-raster-image-layer canvas-raster-image-layer--${activeRendererKind}`}
      aria-hidden="true"
      style={{
        left: worldRect.left,
        top: worldRect.top,
        width: worldRect.width,
        height: worldRect.height,
      }}
    />
  );
});
