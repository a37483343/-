import {
  createAssetId,
  ensureImageAssetPreview,
  saveImageAsset,
  type ImageAssetRecord,
} from '../../../../utils/assetRepository';
import {
  defaultSmartLayerTransform,
  type SmartLayerBounds,
  type SmartLayerObject,
  type SmartLayerObjectCandidate,
} from '../domain/smartLayerTypes';

const IMAGE_DECODE_TIMEOUT_MS = 30_000;

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function loadImage(dataUrl: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    let settled = false;
    const timeoutId = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error('智能分层主体图片解码超时。'));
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
      reject(new Error('智能分层主体图片无法解码。'));
    };
    image.decoding = 'async';
    image.src = dataUrl;
  });
}

function boundsArea(bounds: SmartLayerBounds) {
  return bounds.width * bounds.height;
}

function overlapAgainstSmaller(left: SmartLayerBounds, right: SmartLayerBounds) {
  const x = Math.max(left.x, right.x);
  const y = Math.max(left.y, right.y);
  const rightEdge = Math.min(left.x + left.width, right.x + right.width);
  const bottomEdge = Math.min(left.y + left.height, right.y + right.height);
  const intersection = Math.max(0, rightEdge - x) * Math.max(0, bottomEdge - y);
  return intersection / Math.max(0.000_001, Math.min(boundsArea(left), boundsArea(right)));
}

export function selectSmartLayerSegmentationCandidates(candidates: SmartLayerObjectCandidate[]) {
  const selected: SmartLayerObjectCandidate[] = [];
  candidates
    .filter((candidate) => candidate.editable && candidate.bounds.width >= 0.01 && candidate.bounds.height >= 0.01)
    .sort((left, right) => right.confidence - left.confidence)
    .slice(0, 32)
    .forEach((candidate) => {
      if (!selected.some((item) => overlapAgainstSmaller(item.bounds, candidate.bounds) >= 0.84)) {
        selected.push(candidate);
      }
    });
  return selected.slice(0, 16);
}

function paddedPixelRect(bounds: SmartLayerBounds, width: number, height: number, paddingRatio = 0.012) {
  const padding = Math.max(2, Math.round(Math.min(width, height) * paddingRatio));
  const x = Math.max(0, Math.floor(bounds.x * width) - padding);
  const y = Math.max(0, Math.floor(bounds.y * height) - padding);
  const right = Math.min(width, Math.ceil((bounds.x + bounds.width) * width) + padding);
  const bottom = Math.min(height, Math.ceil((bounds.y + bounds.height) * height) + padding);
  return {
    x,
    y,
    width: Math.max(1, right - x),
    height: Math.max(1, bottom - y),
    normalized: {
      x: x / width,
      y: y / height,
      width: Math.max(1, right - x) / width,
      height: Math.max(1, bottom - y) / height,
    } satisfies SmartLayerBounds,
  };
}

function smoothStep(edge0: number, edge1: number, value: number) {
  const normalized = clamp((value - edge0) / Math.max(0.000_001, edge1 - edge0), 0, 1);
  return normalized * normalized * (3 - 2 * normalized);
}

export function smartLayerDifferenceAlpha(
  sourceR: number,
  sourceG: number,
  sourceB: number,
  repairedR: number,
  repairedG: number,
  repairedB: number,
) {
  const red = sourceR - repairedR;
  const green = sourceG - repairedG;
  const blue = sourceB - repairedB;
  const perceptualDifference = Math.sqrt((red * red * 0.299) + (green * green * 0.587) + (blue * blue * 0.114));
  return Math.round(smoothStep(7, 46, perceptualDifference) * 255);
}

function blurAlpha(alpha: Uint8ClampedArray, width: number, height: number, radius: number) {
  if (radius <= 0) return alpha;
  const horizontal = new Float32Array(alpha.length);
  const output = new Uint8ClampedArray(alpha.length);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let sum = 0;
      let count = 0;
      for (let offset = -radius; offset <= radius; offset += 1) {
        const sampleX = clamp(x + offset, 0, width - 1);
        sum += alpha[y * width + sampleX];
        count += 1;
      }
      horizontal[y * width + x] = sum / count;
    }
  }
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let sum = 0;
      let count = 0;
      for (let offset = -radius; offset <= radius; offset += 1) {
        const sampleY = clamp(y + offset, 0, height - 1);
        sum += horizontal[sampleY * width + x];
        count += 1;
      }
      output[y * width + x] = clamp(Math.round((sum / count - 8) * 1.16), 0, 255);
    }
  }
  return output;
}

function canvasFromImage(image: HTMLImageElement, width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('当前浏览器无法读取智能分层主体像素。');
  context.drawImage(image, 0, 0, width, height);
  return { context };
}

function cutoutFromDifference(input: {
  source: CanvasRenderingContext2D;
  repaired: CanvasRenderingContext2D;
  rect: ReturnType<typeof paddedPixelRect>;
}) {
  const { rect } = input;
  const sourcePixels = input.source.getImageData(rect.x, rect.y, rect.width, rect.height);
  const repairedPixels = input.repaired.getImageData(rect.x, rect.y, rect.width, rect.height);
  const alpha = new Uint8ClampedArray(rect.width * rect.height);
  for (let pixel = 0; pixel < alpha.length; pixel += 1) {
    const offset = pixel * 4;
    alpha[pixel] = smartLayerDifferenceAlpha(
      sourcePixels.data[offset],
      sourcePixels.data[offset + 1],
      sourcePixels.data[offset + 2],
      repairedPixels.data[offset],
      repairedPixels.data[offset + 1],
      repairedPixels.data[offset + 2],
    );
  }
  const featheredAlpha = blurAlpha(alpha, rect.width, rect.height, 2);
  let visiblePixels = 0;
  const maskPixels = new ImageData(rect.width, rect.height);
  for (let pixel = 0; pixel < featheredAlpha.length; pixel += 1) {
    const offset = pixel * 4;
    const value = featheredAlpha[pixel];
    sourcePixels.data[offset + 3] = value;
    maskPixels.data[offset] = 255;
    maskPixels.data[offset + 1] = 255;
    maskPixels.data[offset + 2] = 255;
    maskPixels.data[offset + 3] = value;
    if (value >= 24) visiblePixels += 1;
  }
  const coverage = visiblePixels / Math.max(1, featheredAlpha.length);
  const cutoutCanvas = document.createElement('canvas');
  cutoutCanvas.width = rect.width;
  cutoutCanvas.height = rect.height;
  cutoutCanvas.getContext('2d')?.putImageData(sourcePixels, 0, 0);
  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = rect.width;
  maskCanvas.height = rect.height;
  maskCanvas.getContext('2d')?.putImageData(maskPixels, 0, 0);
  return { cutoutCanvas, maskCanvas, coverage };
}

export async function segmentSmartLayerObjects(input: {
  source: ImageAssetRecord & { width: number; height: number };
  repairedBackground: ImageAssetRecord;
  candidates: SmartLayerObjectCandidate[];
  signal?: AbortSignal;
}) {
  const candidates = selectSmartLayerSegmentationCandidates(input.candidates);
  if (!candidates.length) {
    return { objectLayers: [] as SmartLayerObject[], warnings: [] as string[] };
  }
  const [sourceImage, repairedImage] = await Promise.all([
    loadImage(input.source.dataUrl),
    loadImage(input.repairedBackground.dataUrl),
  ]);
  const sourceCanvas = canvasFromImage(sourceImage, input.source.width, input.source.height);
  const repairedCanvas = canvasFromImage(repairedImage, input.source.width, input.source.height);
  const objectLayers: SmartLayerObject[] = [];
  const warnings: string[] = [];
  const now = new Date().toISOString();

  for (let index = 0; index < candidates.length; index += 1) {
    if (input.signal?.aborted) throw new DOMException('智能分层任务已取消。', 'AbortError');
    const candidate = candidates[index];
    const rect = paddedPixelRect(candidate.bounds, input.source.width, input.source.height);
    const cutout = cutoutFromDifference({
      source: sourceCanvas.context,
      repaired: repairedCanvas.context,
      rect,
    });
    if (cutout.coverage < 0.008) {
      warnings.push(`“${candidate.label}”与修复背景差异不足，未自动建立主体层。`);
      continue;
    }
    const baseName = input.source.name.replace(/\.[^.]+$/, '');
    const objectAsset = await ensureImageAssetPreview({
      id: createAssetId('smart-layer-object'),
      name: `${baseName}-${candidate.label}-cutout.png`,
      mimeType: 'image/png',
      dataUrl: cutout.cutoutCanvas.toDataURL('image/png'),
      width: rect.width,
      height: rect.height,
      createdAt: now,
    });
    const maskAsset = await ensureImageAssetPreview({
      id: createAssetId('smart-layer-mask'),
      name: `${baseName}-${candidate.label}-mask.png`,
      mimeType: 'image/png',
      dataUrl: cutout.maskCanvas.toDataURL('image/png'),
      width: rect.width,
      height: rect.height,
      createdAt: now,
    });
    await Promise.all([saveImageAsset(objectAsset), saveImageAsset(maskAsset)]);
    objectLayers.push({
      id: `object-${index + 1}`,
      type: 'object',
      name: candidate.label,
      assetId: objectAsset.id,
      maskAssetId: maskAsset.id,
      originalBounds: rect.normalized,
      confidence: candidate.confidence,
      semanticLabel: candidate.label,
      visible: true,
      opacity: 1,
      transform: defaultSmartLayerTransform(),
      createdAt: now,
      updatedAt: now,
    });
    if (cutout.coverage > 0.92) {
      warnings.push(`“${candidate.label}”的主体蒙版覆盖范围较大，建议检查边缘。`);
    }
  }
  return { objectLayers, warnings };
}
