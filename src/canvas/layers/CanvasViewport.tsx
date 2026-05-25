import type { CSSProperties, ReactNode, RefObject } from 'react';
import type { CanvasViewport as CanvasViewportState } from '../../types';

interface CanvasViewportProps {
  gridRef: RefObject<HTMLDivElement | null>;
  worldRef: RefObject<HTMLDivElement | null>;
  viewport: CanvasViewportState;
  children: ReactNode;
}

export function CanvasViewport({
  gridRef,
  worldRef,
  viewport,
  children,
}: CanvasViewportProps) {
  return (
    <>
      <div
        className="canvas-grid"
        ref={gridRef}
        style={{
          '--grid-x': `${viewport.x}px`,
          '--grid-y': `${viewport.y}px`,
          '--grid-size': `${Math.max(18, Math.round(32 * viewport.zoom))}px`,
        } as CSSProperties}
      />

      <div
        className="canvas-world free-canvas-world"
        ref={worldRef}
        style={{
          transform: `translate3d(${viewport.x}px, ${viewport.y}px, 0) scale(${viewport.zoom})`,
        }}
      >
        {children}
      </div>
    </>
  );
}
