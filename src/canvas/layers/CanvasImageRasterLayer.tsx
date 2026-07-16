import { memo, useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { CanvasRect } from '../features/viewport/viewportGeometry';
import { Canvas2DImageRenderer } from '../image-layer/Canvas2DImageRenderer';
import { WebGLImageRenderer } from '../image-layer/WebGLImageRenderer';
import { getCanvasRasterImageSlots, useCanvasRasterImageSlotStore } from '../image-layer/rasterImageStore';
import {
  subscribeCanvasRasterImageLayerDraw,
  type CanvasRasterImageLayerDrawRequest,
} from '../image-layer/rasterImageEvents';
import type { CanvasImageDrawItem, CanvasImageRenderer, CanvasImageRendererKind } from '../image-layer/types';
import type { CanvasSize, CanvasViewport } from '../../types';
import { timeCanvasPerf } from '../../utils/canvasPerf';

interface CanvasImageRasterLayerProps {
  containerRef: RefObject<HTMLElement | null>;
  enabled: boolean;
  rendererKind: CanvasImageRendererKind;
  viewport: CanvasViewport;
  canvasSize: CanvasSize;
}

function rectsIntersect(a: CanvasRect, b: CanvasRect) {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

interface CachedRasterSlotGeometry {
  slot: ReturnType<typeof getCanvasRasterImageSlots>[number];
  x: number;
  y: number;
  width: number;
  height: number;
}

function canvasItemForSlotGeometry(
  geometry: CachedRasterSlotGeometry,
  viewport: CanvasViewport,
  screenRect: CanvasRect,
): CanvasImageDrawItem | undefined {
  const { slot } = geometry;
  const left = viewport.x + geometry.x * viewport.zoom;
  const top = viewport.y + geometry.y * viewport.zoom;
  const width = geometry.width * viewport.zoom;
  const height = geometry.height * viewport.zoom;
  const itemRect: CanvasRect = {
    left,
    top,
    right: left + width,
    bottom: top + height,
    width,
    height,
    centerX: left + width / 2,
    centerY: top + height / 2,
  };
  if (!rectsIntersect(itemRect, screenRect)) {
    return undefined;
  }

  return {
    id: slot.id,
    assetId: slot.assetId,
    alt: slot.alt,
    x: itemRect.left,
    y: itemRect.top,
    width: itemRect.width,
    height: itemRect.height,
    radius: Math.min(12, itemRect.width / 2, itemRect.height / 2),
    opacity: slot.opacity,
  };
}

function createRenderer(kind: CanvasImageRendererKind, onInvalidate: () => void): CanvasImageRenderer {
  if (kind === 'webgl') {
    return new WebGLImageRenderer({ onInvalidate });
  }
  return new Canvas2DImageRenderer({ onInvalidate });
}

function pixelRatioForCanvas() {
  const dpr = typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1;
  return Math.max(1, Math.min(3, dpr));
}

function screenLayerStyle(viewport: CanvasViewport, canvasSize: CanvasSize) {
  const zoom = Math.max(viewport.zoom, 0.001);
  return {
    left: 0,
    top: 0,
    width: canvasSize.width,
    height: canvasSize.height,
    transform: `translate3d(${-viewport.x / zoom}px, ${-viewport.y / zoom}px, 0) scale(${1 / zoom})`,
    transformOrigin: '0 0',
  };
}

export const CanvasImageRasterLayer = memo(function CanvasImageRasterLayer({
  containerRef,
  enabled,
  rendererKind,
  viewport,
  canvasSize,
}: CanvasImageRasterLayerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const frameRef = useRef<number | null>(null);
  const pendingDrawRequestRef = useRef<CanvasRasterImageLayerDrawRequest | undefined>(undefined);
  const slotGeometryRef = useRef<CachedRasterSlotGeometry[]>([]);
  const slotGeometryVersionRef = useRef(-1);
  const rendererRef = useRef<CanvasImageRenderer | null>(null);
  const rendererKindRef = useRef<CanvasImageRendererKind>(rendererKind);
  const [activeRendererKind, setActiveRendererKind] = useState<CanvasImageRendererKind>(rendererKind);
  const slotsVersion = useCanvasRasterImageSlotStore((state) => state.version);
  const pixelRatio = useMemo(() => pixelRatioForCanvas(), []);
  const rasterStyle = useMemo(() => screenLayerStyle(viewport, canvasSize), [canvasSize, viewport]);
  const drawStateRef = useRef({ viewport, canvasSize, pixelRatio, slotsVersion });
  drawStateRef.current = { viewport, canvasSize, pixelRatio, slotsVersion };

  const applyCanvasViewportStyle = useCallback((activeViewport: CanvasViewport, activeCanvasSize: CanvasSize) => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const style = screenLayerStyle(activeViewport, activeCanvasSize);
    canvas.style.transform = style.transform;
  }, []);

  const draw = useCallback((request?: CanvasRasterImageLayerDrawRequest) => {
    const renderer = rendererRef.current;
    const container = containerRef.current;
    if (!renderer || !container || !canvasRef.current) {
      return;
    }
    timeCanvasPerf('rasterImageLayer.draw', () => {
      const {
        viewport: stateViewport,
        canvasSize: activeCanvasSize,
        pixelRatio: statePixelRatio,
        slotsVersion: activeSlotsVersion,
      } = drawStateRef.current;
      const activeViewport = request?.viewport ?? stateViewport;
      applyCanvasViewportStyle(activeViewport, activeCanvasSize);
      if (!request?.viewport || slotGeometryVersionRef.current !== activeSlotsVersion) {
        const containerRect = container.getBoundingClientRect();
        const zoom = Math.max(stateViewport.zoom, 0.001);
        slotGeometryRef.current = getCanvasRasterImageSlots().flatMap((slot) => {
          const rect = slot.element.getBoundingClientRect();
          if (rect.width <= 1 || rect.height <= 1) {
            return [];
          }
          return [{
            slot,
            x: (rect.left - containerRect.left - stateViewport.x) / zoom,
            y: (rect.top - containerRect.top - stateViewport.y) / zoom,
            width: rect.width / zoom,
            height: rect.height / zoom,
          }];
        });
        slotGeometryVersionRef.current = activeSlotsVersion;
      }
      const screenRect: CanvasRect = {
        left: 0,
        top: 0,
        right: activeCanvasSize.width,
        bottom: activeCanvasSize.height,
        width: activeCanvasSize.width,
        height: activeCanvasSize.height,
        centerX: activeCanvasSize.width / 2,
        centerY: activeCanvasSize.height / 2,
      };
      const items = slotGeometryRef.current
        .map((geometry) => canvasItemForSlotGeometry(geometry, activeViewport, screenRect))
        .filter(Boolean) as CanvasImageDrawItem[];
      renderer.setMetrics({
        width: activeCanvasSize.width,
        height: activeCanvasSize.height,
        pixelRatio: statePixelRatio,
      });
      renderer.setItems(items);
      renderer.invalidate();
    });
  }, [applyCanvasViewportStyle, containerRef]);

  const scheduleDraw = useCallback((request?: CanvasRasterImageLayerDrawRequest) => {
    if (request?.viewport) {
      applyCanvasViewportStyle(request.viewport, drawStateRef.current.canvasSize);
    }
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
      slotGeometryRef.current = [];
      slotGeometryVersionRef.current = -1;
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
  }, [canvasSize, enabled, pixelRatio, scheduleDraw, slotsVersion, viewport]);

  if (!enabled) {
    return null;
  }

  return (
    <canvas
      ref={canvasRef}
      className={`canvas-raster-image-layer canvas-raster-image-layer--${activeRendererKind}`}
      aria-hidden="true"
      style={{
        left: rasterStyle.left,
        top: rasterStyle.top,
        width: rasterStyle.width,
        height: rasterStyle.height,
        transform: rasterStyle.transform,
        transformOrigin: rasterStyle.transformOrigin,
      }}
    />
  );
});
