export type CanvasImageRendererKind = 'canvas2d' | 'webgl';

export interface CanvasImageDrawItem {
  id: string;
  assetId: string;
  alt: string;
  x: number;
  y: number;
  width: number;
  height: number;
  radius: number;
  opacity: number;
}

export interface CanvasImageRendererMetrics {
  width: number;
  height: number;
  pixelRatio: number;
}

export interface CanvasImageRenderer {
  mount: (canvas: HTMLCanvasElement) => void;
  setMetrics: (metrics: CanvasImageRendererMetrics) => void;
  setItems: (items: CanvasImageDrawItem[]) => void;
  invalidate: () => void;
  dispose: () => void;
}
