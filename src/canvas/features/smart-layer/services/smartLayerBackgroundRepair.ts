import type { ImageProviderConfig } from '../../../../types';
import { generateImage } from '../../../../services/imageGeneration';
import { getImageEditProviderCapabilities } from '../../../imageEditing/providerCapabilities';
import {
  createAssetId,
  ensureImageAssetPreview,
  saveImageAsset,
  type ImageAssetRecord,
} from '../../../../utils/assetRepository';
import type { SmartLayerBounds } from '../domain/smartLayerTypes';

const IMAGE_DECODE_TIMEOUT_MS = 30_000;

function loadImage(dataUrl: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    let settled = false;
    const timeoutId = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error('智能分层图片解码超时。'));
    }, IMAGE_DECODE_TIMEOUT_MS);
    image.onload = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      resolve(image);
    };
    image.onerror = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      reject(new Error('智能分层图片无法解码。'));
    };
    image.decoding = 'async';
    image.src = dataUrl;
  });
}

function pixelRect(bounds: SmartLayerBounds, width: number, height: number, paddingRatio: number) {
  const padding = Math.max(2, Math.round(Math.min(width, height) * paddingRatio));
  const x = Math.max(0, Math.floor(bounds.x * width) - padding);
  const y = Math.max(0, Math.floor(bounds.y * height) - padding);
  const right = Math.min(width, Math.ceil((bounds.x + bounds.width) * width) + padding);
  const bottom = Math.min(height, Math.ceil((bounds.y + bounds.height) * height) + padding);
  return { x, y, width: Math.max(1, right - x), height: Math.max(1, bottom - y) };
}

export function createSmartLayerEditMask(
  bounds: SmartLayerBounds[],
  width: number,
  height: number,
  paddingRatio = 0.008,
) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('当前浏览器无法创建智能分层蒙版。');
  }
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, width, height);
  bounds.forEach((region) => {
    const rect = pixelRect(region, width, height, paddingRatio);
    context.clearRect(rect.x, rect.y, rect.width, rect.height);
  });
  return canvas.toDataURL('image/png');
}

async function mergeRepairedRegions(input: {
  sourceDataUrl: string;
  repairedDataUrl: string;
  bounds: SmartLayerBounds[];
  width: number;
  height: number;
  paddingRatio?: number;
}) {
  const [source, repaired] = await Promise.all([
    loadImage(input.sourceDataUrl),
    loadImage(input.repairedDataUrl),
  ]);
  const canvas = document.createElement('canvas');
  canvas.width = input.width;
  canvas.height = input.height;
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('当前浏览器无法合成干净背景。');
  }
  context.drawImage(source, 0, 0, input.width, input.height);
  input.bounds.forEach((region) => {
    const rect = pixelRect(region, input.width, input.height, input.paddingRatio ?? 0.008);
    context.save();
    context.beginPath();
    context.rect(rect.x, rect.y, rect.width, rect.height);
    context.clip();
    context.drawImage(repaired, 0, 0, input.width, input.height);
    context.restore();
  });
  return canvas.toDataURL('image/png');
}

function firstGeneratedImage(result: Awaited<ReturnType<typeof generateImage>>) {
  if (result.images?.[0]?.dataUrl) {
    return result.images[0];
  }
  if (result.imageDataUrl) {
    return { dataUrl: result.imageDataUrl, mimeType: result.mimeType ?? 'image/png' };
  }
  return undefined;
}

export async function repairSmartLayerBackground(input: {
  provider: ImageProviderConfig;
  model?: string;
  source: ImageAssetRecord & { width: number; height: number };
  removeBounds: SmartLayerBounds[];
  signal?: AbortSignal;
}) {
  if (!input.removeBounds.length) {
    return {
      asset: input.source,
      nativeMask: true,
      warning: undefined,
    };
  }
  const capabilities = getImageEditProviderCapabilities(input.provider, input.model || input.provider.model);
  const maskDataUrl = createSmartLayerEditMask(
    input.removeBounds,
    input.source.width,
    input.source.height,
  );
  const result = await generateImage(input.provider, {
    model: input.model || input.provider.model,
    prompt: [
      'Remove every foreground element inside the transparent mask, including text glyphs, captions, products, people, props, and isolated visual subjects.',
      'Reconstruct only the original background texture, lighting, shadows, and material beneath those regions.',
      'Do not add new text, symbols, objects, borders, or watermarks.',
      'Keep all pixels outside the mask unchanged.',
    ].join(' '),
    referenceImages: [{
      name: input.source.name,
      mimeType: input.source.mimeType,
      dataUrl: input.source.dataUrl,
    }],
    maskImage: {
      name: 'smart-layer-text-removal-mask.png',
      mimeType: 'image/png',
      dataUrl: maskDataUrl,
    },
    editMode: 'region',
    aspectRatio: 'auto',
    imageSize: Math.max(input.source.width, input.source.height) > 2048 ? '4K' : '2K',
    targetDimensions: { width: input.source.width, height: input.source.height },
    outputFit: 'contain',
    count: 1,
    signal: input.signal,
  });
  const generated = firstGeneratedImage(result);
  if (!result.ok || !generated) {
    throw new Error(result.error || '背景修复模型没有返回图片。');
  }
  const dataUrl = await mergeRepairedRegions({
    sourceDataUrl: input.source.dataUrl,
    repairedDataUrl: generated.dataUrl,
    bounds: input.removeBounds,
    width: input.source.width,
    height: input.source.height,
  });
  const createdAt = new Date().toISOString();
  const asset = await ensureImageAssetPreview({
    id: createAssetId('smart-layer-background'),
    name: `${input.source.name.replace(/\.[^.]+$/, '')}-clean-background.png`,
    mimeType: 'image/png',
    dataUrl,
    width: input.source.width,
    height: input.source.height,
    createdAt,
  });
  await saveImageAsset(asset);
  return {
    asset,
    nativeMask: capabilities.nativeMask,
    warning: capabilities.nativeMask
      ? undefined
      : '当前图片通道没有原生 mask，背景修复结果需要人工检查。',
  };
}
