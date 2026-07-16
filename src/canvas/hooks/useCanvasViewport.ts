import { useCallback, type RefObject } from 'react';
import type { CanvasViewport } from '../../types';
import { requestCanvasRasterImageLayerDraw } from '../image-layer/rasterImageEvents';
import { timeCanvasPerf } from '../../utils/canvasPerf';

interface UseCanvasViewportOptions {
  worldRef: RefObject<HTMLDivElement | null>;
  gridRef: RefObject<HTMLDivElement | null>;
}

export interface ApplyViewportDomOptions {
  syncGrid?: boolean;
  syncRaster?: boolean;
}

export function useCanvasViewport({ worldRef, gridRef }: UseCanvasViewportOptions) {
  const applyViewportDom = useCallback((nextViewport: CanvasViewport, options?: ApplyViewportDomOptions) => {
    timeCanvasPerf('viewport.applyViewport', () => {
      if (worldRef.current) {
        worldRef.current.style.transform = `translate3d(${nextViewport.x}px, ${nextViewport.y}px, 0) scale(${nextViewport.zoom})`;
      }
      if (options?.syncRaster !== false) {
        requestCanvasRasterImageLayerDraw({ viewport: nextViewport });
      }
      if (options?.syncGrid === false) {
        return;
      }
      if (gridRef.current) {
        gridRef.current.style.setProperty('--grid-x', `${nextViewport.x}px`);
        gridRef.current.style.setProperty('--grid-y', `${nextViewport.y}px`);
        gridRef.current.style.setProperty('--grid-size', `${Math.max(18, Math.round(32 * nextViewport.zoom))}px`);
      }
    });
  }, [gridRef, worldRef]);

  return { applyViewportDom };
}
