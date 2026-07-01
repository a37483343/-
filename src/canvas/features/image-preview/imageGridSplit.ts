import type { ImageAssetRecord } from '../../../utils/assetRepository';
import { createAssetId } from '../../../utils/assetRepository';
import { withImageFileExtension } from '../../../utils/imageAssetNaming';

export type ImageGridSplitPreset = '2x2' | '3x3' | '4x2' | '2x4';

export interface ImageGridSplitSpec {
  preset?: ImageGridSplitPreset;
  rows: number;
  columns: number;
  label: string;
}

export const IMAGE_GRID_SPLIT_SIDE_LIMIT = 12;
export const IMAGE_GRID_SPLIT_CELL_LIMIT = 64;

export const IMAGE_GRID_SPLIT_PRESETS: ImageGridSplitSpec[] = [
  { preset: '2x2', rows: 2, columns: 2, label: '2x2' },
  { preset: '3x3', rows: 3, columns: 3, label: '3x3' },
  { preset: '4x2', rows: 4, columns: 2, label: '4x2' },
  { preset: '2x4', rows: 2, columns: 4, label: '2x4' },
];

export function imageGridSplitSpecForPreset(preset: ImageGridSplitPreset) {
  return IMAGE_GRID_SPLIT_PRESETS.find((item) => item.preset === preset) ?? IMAGE_GRID_SPLIT_PRESETS[0];
}

function normalizeImageGridSplitSpec(spec: ImageGridSplitSpec): ImageGridSplitSpec {
  const rows = Number(spec.rows);
  const columns = Number(spec.columns);

  if (!Number.isInteger(rows) || !Number.isInteger(columns)) {
    throw new Error('宫格切分行列必须是整数。');
  }
  if (rows < 1 || columns < 1) {
    throw new Error('宫格切分规格不正确。');
  }
  if (rows > IMAGE_GRID_SPLIT_SIDE_LIMIT || columns > IMAGE_GRID_SPLIT_SIDE_LIMIT) {
    throw new Error(`单边最多支持 ${IMAGE_GRID_SPLIT_SIDE_LIMIT} 格。`);
  }
  if (rows * columns > IMAGE_GRID_SPLIT_CELL_LIMIT) {
    throw new Error(`一次最多切分 ${IMAGE_GRID_SPLIT_CELL_LIMIT} 张图片。`);
  }

  return {
    ...spec,
    rows,
    columns,
    label: spec.label || `${rows}x${columns}`,
  };
}

function outputMimeType(asset: ImageAssetRecord) {
  const mimeType = (asset.mimeType || '').toLowerCase();
  return mimeType === 'image/jpeg' || mimeType === 'image/png' || mimeType === 'image/webp'
    ? mimeType
    : 'image/png';
}

function assetBaseName(asset: ImageAssetRecord) {
  return (asset.name || asset.id || 'image').replace(/\.[^.]+$/, '');
}

function loadImage(dataUrl: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('图片读取失败，无法进行宫格切分。'));
    image.src = dataUrl;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, mimeType: string) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob);
        return;
      }
      reject(new Error('图片切分失败，浏览器没有返回图片数据。'));
    }, mimeType, mimeType === 'image/jpeg' ? 0.95 : undefined);
  });
}

function blobToDataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('图片切分结果读取失败。'));
    reader.readAsDataURL(blob);
  });
}

function cellBounds(total: number, parts: number, index: number) {
  const start = Math.floor((total * index) / parts);
  const end = index === parts - 1 ? total : Math.floor((total * (index + 1)) / parts);
  return {
    start,
    size: Math.max(1, end - start),
  };
}

export async function splitImageAssetToGrid(asset: ImageAssetRecord, spec: ImageGridSplitSpec) {
  if (!asset.dataUrl) {
    throw new Error('当前图片没有可切分的原始数据。');
  }
  const normalizedSpec = normalizeImageGridSplitSpec(spec);

  const image = await loadImage(asset.dataUrl);
  const sourceWidth = image.naturalWidth || image.width || asset.width || 0;
  const sourceHeight = image.naturalHeight || image.height || asset.height || 0;
  if (sourceWidth < normalizedSpec.columns || sourceHeight < normalizedSpec.rows) {
    throw new Error('图片尺寸太小，无法按当前宫格规格切分。');
  }

  const mimeType = outputMimeType(asset);
  const baseName = assetBaseName(asset);
  const createdAt = new Date().toISOString();
  const results: ImageAssetRecord[] = [];

  for (let row = 0; row < normalizedSpec.rows; row += 1) {
    const y = cellBounds(sourceHeight, normalizedSpec.rows, row);
    for (let column = 0; column < normalizedSpec.columns; column += 1) {
      const x = cellBounds(sourceWidth, normalizedSpec.columns, column);
      const canvas = document.createElement('canvas');
      canvas.width = x.size;
      canvas.height = y.size;
      const context = canvas.getContext('2d');
      if (!context) {
        throw new Error('当前浏览器不支持图片切分画布。');
      }
      context.drawImage(image, x.start, y.start, x.size, y.size, 0, 0, x.size, y.size);

      const blob = await canvasToBlob(canvas, mimeType);
      const dataUrl = await blobToDataUrl(blob);
      const actualMimeType = blob.type || mimeType;
      const index = row * normalizedSpec.columns + column + 1;
      results.push({
        id: createAssetId('grid-split'),
        name: withImageFileExtension(`${baseName}-${normalizedSpec.label}-${index}`, actualMimeType),
        mimeType: actualMimeType,
        dataUrl,
        createdAt,
        width: x.size,
        height: y.size,
      });
    }
  }

  return results;
}
