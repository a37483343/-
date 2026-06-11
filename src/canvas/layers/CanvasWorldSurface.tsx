import { memo, type ReactNode, type RefObject } from 'react';
import { CanvasRasterImageLayerProvider } from '../image-layer/rasterImageLayerContext';
import type { CanvasImageRendererKind } from '../image-layer/types';
import type { CanvasSize, CanvasViewport as CanvasViewportState } from '../../types';
import { CanvasImageRasterLayer } from './CanvasImageRasterLayer';
import { CanvasViewport } from './CanvasViewport';

interface CanvasWorldSurfaceProps {
  gridRef: RefObject<HTMLDivElement | null>;
  worldRef: RefObject<HTMLDivElement | null>;
  viewport: CanvasViewportState;
  rasterImageLayerEnabled: boolean;
  children: ReactNode;
}

interface CanvasWorldRasterLayerProps {
  containerRef: RefObject<HTMLElement | null>;
  enabled: boolean;
  rendererKind: CanvasImageRendererKind;
  viewport: CanvasViewportState;
  canvasSize: CanvasSize;
}

export const CanvasWorldSurface = memo(function CanvasWorldSurface({
  gridRef,
  worldRef,
  viewport,
  rasterImageLayerEnabled,
  children,
}: CanvasWorldSurfaceProps) {
  return (
    <CanvasRasterImageLayerProvider enabled={rasterImageLayerEnabled}>
      <CanvasViewport gridRef={gridRef} worldRef={worldRef} viewport={viewport}>
        {children}
      </CanvasViewport>
    </CanvasRasterImageLayerProvider>
  );
});

export const CanvasWorldRasterLayer = memo(function CanvasWorldRasterLayer({
  containerRef,
  enabled,
  rendererKind,
  viewport,
  canvasSize,
}: CanvasWorldRasterLayerProps) {
  return (
    <CanvasImageRasterLayer
      containerRef={containerRef}
      enabled={enabled}
      rendererKind={rendererKind}
      viewport={viewport}
      canvasSize={canvasSize}
    />
  );
});
