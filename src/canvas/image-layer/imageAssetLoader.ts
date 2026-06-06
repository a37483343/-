import {
  getCachedCanvasImageAsset,
  getCachedCanvasImageSource,
  getCachedCanvasImageThumbnail,
  getCachedCanvasPreviewAsset,
} from '../../stores/canvasAssetStore';

export interface LoadedCanvasImageAsset {
  assetId: string;
  source: string;
  image: HTMLImageElement;
  width: number;
  height: number;
}

function loadHtmlImage(source: string, alt: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Unable to load canvas image asset.'));
    image.alt = alt;
    image.src = source;
  });
}

export async function loadCanvasImageAssetPreview(assetId: string, alt: string): Promise<LoadedCanvasImageAsset | undefined> {
  const thumbnail = await getCachedCanvasImageThumbnail(assetId).catch(() => undefined);
  const baseAsset = thumbnail ?? await getCachedCanvasImageAsset(assetId).catch(() => undefined);
  if (!baseAsset) {
    return undefined;
  }

  const renderAsset = baseAsset.thumbnailDataUrl || baseAsset.previewDataUrl
    ? baseAsset
    : await getCachedCanvasPreviewAsset(baseAsset).catch(() => baseAsset);
  const source = await getCachedCanvasImageSource(renderAsset, 'preview');
  const image = await loadHtmlImage(source, alt);
  return {
    assetId,
    source,
    image,
    width: image.naturalWidth || image.width || renderAsset.thumbnailWidth || renderAsset.previewWidth || renderAsset.width || 1,
    height: image.naturalHeight || image.height || renderAsset.thumbnailHeight || renderAsset.previewHeight || renderAsset.height || 1,
  };
}
