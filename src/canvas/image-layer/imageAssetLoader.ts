import {
  getCachedCanvasImageAsset,
  getCachedCanvasImageSource,
  getCachedCanvasImageThumbnail,
  getCachedCanvasPreviewAsset,
  releaseCachedCanvasImageSource,
} from '../../stores/canvasAssetStore';

export interface LoadedCanvasImageAsset {
  assetId: string;
  source: string;
  image: HTMLImageElement;
  width: number;
  height: number;
  release: () => void;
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

async function loadAssetSource(asset: LoadedCanvasImageAssetSource, alt: string, renderMode: 'preview' | 'full') {
  const source = await getCachedCanvasImageSource(asset, renderMode);
  try {
    return {
      source,
      image: await loadHtmlImage(source, alt),
    };
  } catch (error) {
    releaseCachedCanvasImageSource(source);
    throw error;
  }
}

type LoadedCanvasImageAssetSource = Awaited<ReturnType<typeof getCachedCanvasImageAsset>> extends infer T
  ? Exclude<T, undefined>
  : never;

export async function loadCanvasImageAssetPreview(assetId: string, alt: string): Promise<LoadedCanvasImageAsset | undefined> {
  const thumbnail = await getCachedCanvasImageThumbnail(assetId, { generateIfMissing: false }).catch(() => undefined);
  const fullAsset = await getCachedCanvasImageAsset(assetId).catch(() => undefined);
  const baseAsset = thumbnail ?? fullAsset;
  if (!baseAsset) {
    return undefined;
  }

  if (!thumbnail && fullAsset && !fullAsset.thumbnailDataUrl && !fullAsset.previewDataUrl) {
    void getCachedCanvasPreviewAsset(fullAsset).catch(() => undefined);
  }

  let loaded: Awaited<ReturnType<typeof loadAssetSource>>;
  try {
    loaded = await loadAssetSource(baseAsset, alt, 'preview');
  } catch (error) {
    if (!fullAsset) {
      throw error;
    }
    loaded = await loadAssetSource(fullAsset, alt, 'full');
  }

  const { source, image } = loaded;
  return {
    assetId,
    source,
    image,
    width: image.naturalWidth || image.width || baseAsset.thumbnailWidth || baseAsset.previewWidth || baseAsset.width || 1,
    height: image.naturalHeight || image.height || baseAsset.thumbnailHeight || baseAsset.previewHeight || baseAsset.height || 1,
    release: () => releaseCachedCanvasImageSource(source),
  };
}
