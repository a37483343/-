import { loadCanvasImageAssetPreview, type LoadedCanvasImageAsset } from './imageAssetLoader';
import type { CanvasImageDrawItem, CanvasImageRenderer, CanvasImageRendererMetrics } from './types';

interface Canvas2DImageRendererOptions {
  onInvalidate: () => void;
}

type AssetCacheEntry =
  | { status: 'loading'; request: Promise<LoadedCanvasImageAsset | undefined> }
  | { status: 'loaded'; asset: LoadedCanvasImageAsset }
  | { status: 'failed' };

function roundedRect(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) {
  const safeRadius = Math.max(0, Math.min(radius, width / 2, height / 2));
  context.beginPath();
  context.moveTo(x + safeRadius, y);
  context.lineTo(x + width - safeRadius, y);
  context.quadraticCurveTo(x + width, y, x + width, y + safeRadius);
  context.lineTo(x + width, y + height - safeRadius);
  context.quadraticCurveTo(x + width, y + height, x + width - safeRadius, y + height);
  context.lineTo(x + safeRadius, y + height);
  context.quadraticCurveTo(x, y + height, x, y + height - safeRadius);
  context.lineTo(x, y + safeRadius);
  context.quadraticCurveTo(x, y, x + safeRadius, y);
  context.closePath();
}

function drawPlaceholder(context: CanvasRenderingContext2D, item: CanvasImageDrawItem) {
  context.save();
  roundedRect(context, item.x, item.y, item.width, item.height, item.radius);
  context.fillStyle = 'rgba(96, 96, 96, 0.28)';
  context.fill();
  context.restore();
}

function drawImageCover(
  context: CanvasRenderingContext2D,
  image: HTMLImageElement,
  item: CanvasImageDrawItem,
) {
  const sourceWidth = image.naturalWidth || image.width;
  const sourceHeight = image.naturalHeight || image.height;
  if (!sourceWidth || !sourceHeight || item.width <= 0 || item.height <= 0) {
    return;
  }

  const scale = Math.max(item.width / sourceWidth, item.height / sourceHeight);
  const drawWidth = sourceWidth * scale;
  const drawHeight = sourceHeight * scale;
  const drawX = item.x + (item.width - drawWidth) / 2;
  const drawY = item.y + (item.height - drawHeight) / 2;

  context.save();
  context.globalAlpha = item.opacity;
  roundedRect(context, item.x, item.y, item.width, item.height, item.radius);
  context.clip();
  context.drawImage(image, drawX, drawY, drawWidth, drawHeight);
  context.restore();
}

export class Canvas2DImageRenderer implements CanvasImageRenderer {
  private canvas?: HTMLCanvasElement;
  private context?: CanvasRenderingContext2D;
  private metrics: CanvasImageRendererMetrics = { width: 0, height: 0, pixelRatio: 1 };
  private items: CanvasImageDrawItem[] = [];
  private assetCache = new Map<string, AssetCacheEntry>();
  private disposed = false;
  private onInvalidate: () => void;

  constructor(options: Canvas2DImageRendererOptions) {
    this.onInvalidate = options.onInvalidate;
  }

  mount(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const context = canvas.getContext('2d', { alpha: true });
    if (!context) {
      throw new Error('Canvas 2D renderer is unavailable.');
    }
    this.context = context;
    this.disposed = false;
  }

  setMetrics(metrics: CanvasImageRendererMetrics) {
    this.metrics = metrics;
    if (!this.canvas) {
      return;
    }

    const width = Math.max(1, Math.round(metrics.width * metrics.pixelRatio));
    const height = Math.max(1, Math.round(metrics.height * metrics.pixelRatio));
    if (this.canvas.width !== width) {
      this.canvas.width = width;
    }
    if (this.canvas.height !== height) {
      this.canvas.height = height;
    }
  }

  setItems(items: CanvasImageDrawItem[]) {
    this.items = items;
  }

  invalidate() {
    this.draw();
  }

  dispose() {
    this.disposed = true;
    this.assetCache.forEach((entry) => {
      if (entry.status === 'loaded') {
        entry.asset.release();
      }
    });
    this.items = [];
    this.assetCache.clear();
    if (this.context && this.canvas) {
      this.context.clearRect(0, 0, this.canvas.width, this.canvas.height);
    }
  }

  private ensureAsset(item: CanvasImageDrawItem) {
    const cached = this.assetCache.get(item.assetId);
    if (cached) {
      return cached;
    }

    const request = loadCanvasImageAssetPreview(item.assetId, item.alt)
      .then((asset) => {
        if (this.disposed) {
          asset?.release();
          return undefined;
        }
        if (asset) {
          this.assetCache.set(item.assetId, { status: 'loaded', asset });
        } else {
          this.assetCache.set(item.assetId, { status: 'failed' });
        }
        this.onInvalidate();
        return asset;
      })
      .catch(() => {
        if (!this.disposed) {
          this.assetCache.set(item.assetId, { status: 'failed' });
          this.onInvalidate();
        }
        return undefined;
      });

    const entry: AssetCacheEntry = { status: 'loading', request };
    this.assetCache.set(item.assetId, entry);
    return entry;
  }

  private draw() {
    if (!this.context || !this.canvas) {
      return;
    }

    const { width, height, pixelRatio } = this.metrics;
    const context = this.context;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, this.canvas.width, this.canvas.height);
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'medium';
    context.clearRect(0, 0, width, height);

    this.items.forEach((item) => {
      const cached = this.ensureAsset(item);
      if (cached.status === 'loaded') {
        drawImageCover(context, cached.asset.image, item);
        return;
      }
      drawPlaceholder(context, item);
    });
  }
}
