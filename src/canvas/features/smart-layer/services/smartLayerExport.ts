import type { BlendMode, Layer, Psd } from 'ag-psd';
import { smartLayerDocumentAssetIds } from '../domain/smartLayerDocument';
import type { SmartLayerDocument, SmartLayerDocumentLayer, SmartLayerText } from '../domain/smartLayerTypes';
import { getImageAsset, type ImageAssetRecord } from '../../../../utils/assetRepository';
import { renderSmartLayerDocumentCanvas } from './smartLayerCompositor';

export const SMART_LAYER_PORTABLE_PROJECT_FORMAT = 'dark-ai-smart-layer-project';

function sanitizeFileName(value: string) {
  return value.trim().replace(/[\\/:*?"<>|]+/g, '_').replace(/\s+/g, ' ').slice(0, 96) || 'smart-layer';
}

function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

function hexColor(value: string) {
  const match = /^#([0-9a-f]{6})$/i.exec(value);
  const hex = match?.[1] ?? 'ffffff';
  return {
    r: Number.parseInt(hex.slice(0, 2), 16),
    g: Number.parseInt(hex.slice(2, 4), 16),
    b: Number.parseInt(hex.slice(4, 6), 16),
  };
}

function photoshopFontName(fontFamily: string) {
  const normalized = fontFamily.trim().toLowerCase();
  if (normalized.includes('microsoft yahei')) return 'MicrosoftYaHei';
  if (normalized.includes('simhei')) return 'SimHei';
  if (normalized.includes('times') || normalized === 'serif') return 'TimesNewRomanPSMT';
  if (normalized.includes('arial') || normalized === 'sans-serif') return 'ArialMT';
  return fontFamily.replace(/["']/g, '').trim() || 'ArialMT';
}

function psdBlendMode(layer: SmartLayerDocumentLayer): BlendMode {
  return layer.blendMode === 'soft-light' ? 'soft light' : (layer.blendMode ?? 'normal');
}

function textMetadata(layer: SmartLayerText, document: SmartLayerDocument) {
  const angle = (layer.transform.rotation * Math.PI) / 180;
  const scaleX = layer.transform.scaleX * (layer.transform.flipX ? -1 : 1);
  const scaleY = layer.transform.scaleY * (layer.transform.flipY ? -1 : 1);
  const left = (layer.bounds.x + layer.transform.x) * document.width;
  const top = (layer.bounds.y + layer.transform.y) * document.height;
  const width = layer.bounds.width * document.width;
  const height = layer.bounds.height * document.height;
  return {
    text: layer.text,
    transform: [
      Math.cos(angle) * scaleX,
      Math.sin(angle) * scaleX,
      -Math.sin(angle) * scaleY,
      Math.cos(angle) * scaleY,
      left,
      top,
    ],
    shapeType: 'box' as const,
    boxBounds: [0, 0, width, height],
    antiAlias: 'smooth' as const,
    style: {
      font: { name: photoshopFontName(layer.style.fontFamily) },
      fontSize: layer.style.fontSize,
      fauxBold: layer.style.fontWeight >= 600,
      fauxItalic: layer.style.fontStyle === 'italic',
      fillColor: hexColor(layer.style.color),
      leading: layer.style.fontSize * layer.style.lineHeight,
      tracking: Math.round((layer.style.letterSpacing / Math.max(1, layer.style.fontSize)) * 1000),
    },
    paragraphStyle: {
      justification: layer.style.textAlign,
    },
  };
}

async function psdPixelLayer(document: SmartLayerDocument, layer: SmartLayerDocumentLayer): Promise<Layer> {
  const canvas = await renderSmartLayerDocumentCanvas({
    ...document,
    layers: [layer],
    selectedLayerIds: [],
  });
  const base: Layer = {
    name: layer.name,
    canvas,
    hidden: !layer.visible,
    opacity: layer.opacity,
    blendMode: psdBlendMode(layer),
    transparencyProtected: Boolean(layer.locked),
  };
  return layer.type === 'text'
    ? { ...base, text: textMetadata(layer, document) }
    : base;
}

async function createPsdChildren(document: SmartLayerDocument) {
  const pixelLayers = document.layers.filter((layer) => layer.type !== 'group');
  const entries = await Promise.all(pixelLayers.map(async (layer) => [layer.id, await psdPixelLayer(document, layer)] as const));
  const layerById = new Map(entries);
  const childIds = new Set(document.layers.flatMap((layer) => layer.type === 'group' ? layer.childLayerIds : []));
  const rootLayers: Layer[] = [];
  [...document.layers].reverse().forEach((layer) => {
    if (layer.type === 'group') {
      const children = [...layer.childLayerIds]
        .reverse()
        .map((id) => layerById.get(id))
        .filter((child): child is Layer => Boolean(child));
      if (children.length) {
        rootLayers.push({
          name: layer.name,
          children,
          opened: true,
          hidden: !layer.visible,
          opacity: layer.opacity,
          blendMode: 'pass through',
        });
      }
      return;
    }
    if (!childIds.has(layer.id)) {
      const psdLayer = layerById.get(layer.id);
      if (psdLayer) rootLayers.push(psdLayer);
    }
  });
  return rootLayers;
}

export async function createSmartLayerPsd(document: SmartLayerDocument) {
  const [canvas, children] = await Promise.all([
    renderSmartLayerDocumentCanvas(document),
    createPsdChildren(document),
  ]);
  const psd: Psd = {
    width: document.width,
    height: document.height,
    canvas,
    children,
  };
  const { writePsd } = await import('ag-psd');
  return writePsd(psd, {
    generateThumbnail: true,
    invalidateTextLayers: false,
  });
}

export async function downloadSmartLayerPsd(document: SmartLayerDocument, title: string) {
  const buffer = await createSmartLayerPsd(document);
  downloadBlob(new Blob([buffer], { type: 'image/vnd.adobe.photoshop' }), `${sanitizeFileName(title)}.psd`);
}

function canvasBlob(canvas: HTMLCanvasElement, mimeType: string, quality?: number) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('浏览器未能生成导出图片。')), mimeType, quality);
  });
}

export async function downloadSmartLayerRaster(
  document: SmartLayerDocument,
  title: string,
  format: 'png' | 'jpeg',
) {
  const canvas = await renderSmartLayerDocumentCanvas(document);
  const mimeType = format === 'jpeg' ? 'image/jpeg' : 'image/png';
  const blob = await canvasBlob(canvas, mimeType, format === 'jpeg' ? 0.94 : undefined);
  downloadBlob(blob, `${sanitizeFileName(title)}.${format === 'jpeg' ? 'jpg' : 'png'}`);
}

export async function createSmartLayerPortableProject(document: SmartLayerDocument) {
  const assets = await Promise.all(smartLayerDocumentAssetIds(document).map((assetId) => getImageAsset(assetId)));
  return {
    format: SMART_LAYER_PORTABLE_PROJECT_FORMAT,
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    document,
    assets: assets.filter((asset): asset is ImageAssetRecord => Boolean(asset?.dataUrl)),
  };
}

export async function downloadSmartLayerPortableProject(document: SmartLayerDocument, title: string) {
  const payload = await createSmartLayerPortableProject(document);
  downloadBlob(
    new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' }),
    `${sanitizeFileName(title)}.smart-layer-project.json`,
  );
}
