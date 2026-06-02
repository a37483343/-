import type { CanvasImageEditLayer } from '../../types';
import type { ImageAssetRecord } from '../../utils/assetRepository';
import { normalizeImageLayerTransform } from './layerTransform';

export interface ImageEditLayerAsset {
  layer: CanvasImageEditLayer;
  asset: ImageAssetRecord;
}

export interface ComposedImageEditLayer {
  dataUrl: string;
  mimeType: string;
  width: number;
  height: number;
}

const IMAGE_LOAD_TIMEOUT_MS = 20000;

function loadImage(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    let settled = false;
    const timeoutId = window.setTimeout(() => {
      if (settled) {
        return;
      }
      settled = true;
      image.onload = null;
      image.onerror = null;
      reject(new Error('图片图层解码超时。'));
    }, IMAGE_LOAD_TIMEOUT_MS);

    image.onload = () => {
      if (settled) {
        return;
      }
      settled = true;
      window.clearTimeout(timeoutId);
      resolve(image);
    };
    image.onerror = () => {
      if (settled) {
        return;
      }
      settled = true;
      window.clearTimeout(timeoutId);
      reject(new Error('图片图层无法解码。'));
    };
    image.decoding = 'async';
    image.src = dataUrl;
  });
}

function dimensionsForAsset(asset: ImageAssetRecord, image: HTMLImageElement) {
  const width = asset.width ?? image.naturalWidth ?? image.width;
  const height = asset.height ?? image.naturalHeight ?? image.height;
  if (!width || !height) {
    throw new Error('图片图层缺少可用尺寸。');
  }
  return { width, height };
}

function drawImageContain(
  context: CanvasRenderingContext2D,
  image: HTMLImageElement,
  canvasWidth: number,
  canvasHeight: number,
) {
  const sourceWidth = image.naturalWidth || image.width;
  const sourceHeight = image.naturalHeight || image.height;
  if (!sourceWidth || !sourceHeight) {
    context.drawImage(image, -canvasWidth / 2, -canvasHeight / 2, canvasWidth, canvasHeight);
    return;
  }

  const scale = Math.min(canvasWidth / sourceWidth, canvasHeight / sourceHeight);
  const drawWidth = sourceWidth * scale;
  const drawHeight = sourceHeight * scale;
  context.drawImage(image, -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight);
}

function layerCompositeOperation(layer: CanvasImageEditLayer): GlobalCompositeOperation {
  if (layer.blendMode && layer.blendMode !== 'normal') {
    return layer.blendMode;
  }
  return 'source-over';
}

export async function composeImageEditLayers(layers: ImageEditLayerAsset[]): Promise<ComposedImageEditLayer> {
  const visibleLayers = layers.filter(({ layer }) => layer.visible && layer.opacity > 0);
  if (!visibleLayers.length) {
    throw new Error('没有可合成的可见图层。');
  }

  const loadedLayers = await Promise.all(visibleLayers.map(async ({ layer, asset }) => ({
    layer,
    asset,
    image: await loadImage(asset.dataUrl),
  })));

  const base = loadedLayers[0];
  const { width, height } = dimensionsForAsset(base.asset, base.image);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { alpha: true });
  if (!context) {
    throw new Error('当前浏览器无法创建图层合成画布。');
  }

  context.clearRect(0, 0, width, height);
  loadedLayers.forEach(({ layer, image }) => {
    const transform = normalizeImageLayerTransform(layer.transform);
    const flipX = transform.flipX ? -1 : 1;
    const flipY = transform.flipY ? -1 : 1;
    context.save();
    context.globalAlpha = Math.min(Math.max(layer.opacity, 0), 1);
    context.globalCompositeOperation = layerCompositeOperation(layer);
    context.translate(
      width / 2 + transform.x * width,
      height / 2 + transform.y * height,
    );
    context.rotate((transform.rotation * Math.PI) / 180);
    context.scale(transform.scale * flipX, transform.scale * flipY);
    drawImageContain(context, image, width, height);
    context.restore();
  });
  context.globalAlpha = 1;

  return {
    dataUrl: canvas.toDataURL('image/png'),
    mimeType: 'image/png',
    width,
    height,
  };
}
