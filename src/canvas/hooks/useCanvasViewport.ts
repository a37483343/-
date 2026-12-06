import { useCallback, useEffect, useRef, type RefObject } from 'react';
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
  const gridRafIdRef = useRef<number | null>(null);
  const pendingGridPropsRef = useRef<{ x: number; y: number; size: number } | null>(null);

  useEffect(() => {
    return () => {
      if (gridRafIdRef.current !== null) {
        cancelAnimationFrame(gridRafIdRef.current);
      }
    };
  }, []);

  const applyViewportDom = useCallback((nextViewport: CanvasViewport, options?: ApplyViewportDomOptions) => {
    timeCanvasPerf('viewport.applyViewport', () => {
      // 1. Instant GPU Transform on Canvas World
      if (worldRef.current) {
        if (worldRef.current.style.willChange !== 'transform') {
          worldRef.current.style.willChange = 'transform';
        }
        worldRef.current.style.transform = `translate3d(${nextViewport.x}px, ${nextViewport.y}px, 0) scale(${nextViewport.zoom})`;
      }

      // 2. Raster Layer Sync
      if (options?.syncRaster !== false) {
        requestCanvasRasterImageLayerDraw({ viewport: nextViewport });
      }

      // 3. Grid Background Sync (RAF-coalesced to prevent CSS custom property layout thrashing)
      if (options?.syncGrid === false || !gridRef.current) {
        return;
      }

      pendingGridPropsRef.current = {
        x: nextViewport.x,
        y: nextViewport.y,
        size: Math.max(18, Math.round(32 * nextViewport.zoom)),
      };

      if (gridRafIdRef.current === null) {
        gridRafIdRef.current = requestAnimationFrame(() => {
          gridRafIdRef.current = null;
          const target = gridRef.current;
          const props = pendingGridPropsRef.current;
          if (target && props) {
            target.style.setProperty('--grid-x', `${props.x}px`);
            target.style.setProperty('--grid-y', `${props.y}px`);
            target.style.setProperty('--grid-size', `${props.size}px`);
          }
        });
      }
    });
  }, [gridRef, worldRef]);

  return { applyViewportDom };
}
