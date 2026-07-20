import type { SmartLayerDocument, SmartLayerDocumentLayer, SmartLayerText } from '../domain/smartLayerTypes';
import {
  createAssetId,
  ensureImageAssetPreview,
  getImageAsset,
  saveImageAsset,
  type ImageAssetRecord,
} from '../../../../utils/assetRepository';

function loadImage(dataUrl: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('无法解码智能分层图层图片。'));
    image.decoding = 'async';
    image.src = dataUrl;
  });
}

function compositeOperation(layer: SmartLayerDocumentLayer): GlobalCompositeOperation {
  return layer.blendMode && layer.blendMode !== 'normal' ? layer.blendMode : 'source-over';
}

function measureTextWithSpacing(context: CanvasRenderingContext2D, text: string, letterSpacing: number) {
  const characters = Array.from(text);
  return characters.reduce((width, character) => width + context.measureText(character).width, 0)
    + Math.max(0, characters.length - 1) * letterSpacing;
}

function wrapText(context: CanvasRenderingContext2D, text: string, maxWidth: number, letterSpacing: number) {
  const lines: string[] = [];
  text.split('\n').forEach((paragraph) => {
    if (!paragraph) {
      lines.push('');
      return;
    }
    let line = '';
    Array.from(paragraph).forEach((character) => {
      const candidate = `${line}${character}`;
      if (line && measureTextWithSpacing(context, candidate, letterSpacing) > maxWidth) {
        lines.push(line);
        line = character;
      } else {
        line = candidate;
      }
    });
    lines.push(line);
  });
  return lines;
}

function drawTextLine(
  context: CanvasRenderingContext2D,
  text: string,
  anchorX: number,
  y: number,
  letterSpacing: number,
  align: SmartLayerText['style']['textAlign'],
) {
  const width = measureTextWithSpacing(context, text, letterSpacing);
  let x = align === 'center' ? anchorX - width / 2 : align === 'right' ? anchorX - width : anchorX;
  context.textAlign = 'left';
  Array.from(text).forEach((character) => {
    context.fillText(character, x, y);
    x += context.measureText(character).width + letterSpacing;
  });
}

function drawTextLayer(context: CanvasRenderingContext2D, layer: SmartLayerText, width: number, height: number) {
  const boxWidth = layer.bounds.width * width;
  const boxHeight = layer.bounds.height * height;
  const centerX = (layer.bounds.x + layer.transform.x) * width + boxWidth / 2;
  const centerY = (layer.bounds.y + layer.transform.y) * height + boxHeight / 2;
  const fontStyle = layer.style.fontStyle === 'italic' ? 'italic ' : '';
  context.save();
  context.globalAlpha = layer.opacity;
  context.globalCompositeOperation = compositeOperation(layer);
  context.translate(centerX, centerY);
  context.rotate((layer.transform.rotation * Math.PI) / 180);
  context.scale(
    layer.transform.scaleX * (layer.transform.flipX ? -1 : 1),
    layer.transform.scaleY * (layer.transform.flipY ? -1 : 1),
  );
  context.font = `${fontStyle}${layer.style.fontWeight} ${layer.style.fontSize}px ${JSON.stringify(layer.style.fontFamily)}`;
  context.fillStyle = layer.style.color;
  context.textBaseline = 'top';
  context.textAlign = layer.style.textAlign;
  const lines = wrapText(context, layer.text, boxWidth, layer.style.letterSpacing);
  const lineHeight = layer.style.fontSize * layer.style.lineHeight;
  const startX = layer.style.textAlign === 'center' ? 0 : layer.style.textAlign === 'right' ? boxWidth / 2 : -boxWidth / 2;
  const startY = -boxHeight / 2;
  lines.forEach((line, index) => drawTextLine(
    context,
    line,
    startX,
    startY + index * lineHeight,
    layer.style.letterSpacing,
    layer.style.textAlign,
  ));
  context.restore();
}

async function drawRasterLayer(
  context: CanvasRenderingContext2D,
  document: SmartLayerDocument,
  layer: Extract<SmartLayerDocumentLayer, { type: 'background' | 'object' }>,
  asset: ImageAssetRecord,
) {
  const image = await loadImage(asset.dataUrl);
  if (layer.type === 'background') {
    context.save();
    context.globalAlpha = layer.opacity;
    context.globalCompositeOperation = compositeOperation(layer);
    context.drawImage(image, 0, 0, document.width, document.height);
    context.restore();
    return;
  }
  const bounds = layer.originalBounds;
  const boxWidth = bounds.width * document.width;
  const boxHeight = bounds.height * document.height;
  const centerX = (bounds.x + layer.transform.x) * document.width + boxWidth / 2;
  const centerY = (bounds.y + layer.transform.y) * document.height + boxHeight / 2;
  context.save();
  context.globalAlpha = layer.opacity;
  context.globalCompositeOperation = compositeOperation(layer);
  context.translate(centerX, centerY);
  context.rotate((layer.transform.rotation * Math.PI) / 180);
  context.scale(
    layer.transform.scaleX * (layer.transform.flipX ? -1 : 1),
    layer.transform.scaleY * (layer.transform.flipY ? -1 : 1),
  );
  context.drawImage(image, -boxWidth / 2, -boxHeight / 2, boxWidth, boxHeight);
  context.restore();
}

export async function renderSmartLayerDocumentCanvas(document: SmartLayerDocument) {
  const layerDocument = document;
  const canvas = globalThis.document.createElement('canvas');
  canvas.width = layerDocument.width;
  canvas.height = layerDocument.height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('当前浏览器无法合成智能分层文档。');
  context.clearRect(0, 0, canvas.width, canvas.height);
  const assetIds = layerDocument.layers.flatMap((layer) => (
    layer.type === 'background' || layer.type === 'object' ? [layer.assetId] : []
  ));
  const assets = await Promise.all(assetIds.map((assetId) => getImageAsset(assetId)));
  const assetById = new Map(assets.filter(Boolean).map((asset) => [asset!.id, asset!]));
  for (const layer of layerDocument.layers) {
    if (!layer.visible || layer.opacity <= 0 || layer.type === 'group') continue;
    if (layer.type === 'text') {
      drawTextLayer(context, layer, layerDocument.width, layerDocument.height);
      continue;
    }
    const asset = assetById.get(layer.assetId);
    if (!asset) throw new Error(`智能分层资产缺失：${layer.name}`);
    await drawRasterLayer(context, layerDocument, layer, asset);
  }
  return canvas;
}

export async function composeSmartLayerDocument(document: SmartLayerDocument) {
  const canvas = await renderSmartLayerDocumentCanvas(document);
  return {
    dataUrl: canvas.toDataURL('image/png'),
    width: canvas.width,
    height: canvas.height,
    mimeType: 'image/png',
  };
}

export async function saveSmartLayerComposition(document: SmartLayerDocument, name: string) {
  const composed = await composeSmartLayerDocument(document);
  const asset = await ensureImageAssetPreview({
    id: createAssetId('smart-layer-output'),
    name: `${name.replace(/\.[^.]+$/, '')}-layered.png`,
    mimeType: composed.mimeType,
    dataUrl: composed.dataUrl,
    width: composed.width,
    height: composed.height,
    createdAt: new Date().toISOString(),
  });
  await saveImageAsset(asset);
  return asset;
}
