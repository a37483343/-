import { create } from 'zustand';
import {
  ensureImageAssetPreview,
  getImageAsset,
  getImageAssetThumbnail,
  saveImageAsset,
  type ImageAssetRecord,
} from '../utils/assetRepository';

interface ObjectUrlEntry {
  url: string;
  lastUsedAt: number;
  refCount: number;
}

interface BlobCacheEntry {
  blob: Blob;
  bytes: number;
  lastUsedAt: number;
}

interface CanvasAssetState {
  imageAssetsById: Map<string, ImageAssetRecord>;
  thumbnailAssetsById: Map<string, ImageAssetRecord>;
  previewAssetsByKey: Map<string, Promise<ImageAssetRecord>>;
  blobsByKey: Map<string, BlobCacheEntry>;
  objectUrlsByKey: Map<string, ObjectUrlEntry>;
  objectUrlKeyByUrl: Map<string, string>;
  pendingBlobsByKey: Map<string, Promise<Blob>>;
  pendingObjectUrlsByKey: Map<string, Promise<string>>;
  pendingAssetById: Map<string, Promise<ImageAssetRecord | undefined>>;
  pendingThumbnailById: Map<string, Promise<ImageAssetRecord | undefined>>;
  previewQueue: Promise<void>;
  objectUrlEpoch: number;
  cacheAsset: (record: ImageAssetRecord) => ImageAssetRecord;
  getAsset: (assetId?: string) => Promise<ImageAssetRecord | undefined>;
  getThumbnail: (assetId?: string, options?: { generateIfMissing?: boolean }) => Promise<ImageAssetRecord | undefined>;
  getPreviewAsset: (asset: ImageAssetRecord) => Promise<ImageAssetRecord>;
  getObjectUrl: (asset: ImageAssetRecord, renderMode: 'preview' | 'full') => Promise<string>;
  releaseObjectUrl: (url?: string) => void;
  releaseAll: () => void;
}

const MAX_BLOB_CACHE = 220;
const MAX_BLOB_CACHE_BYTES = 160 * 1024 * 1024;
const MAX_OBJECT_URL_CACHE = 180;

function imageSourceForRenderMode(asset: ImageAssetRecord, renderMode: 'preview' | 'full') {
  return renderMode === 'full'
    ? asset.dataUrl
    : asset.thumbnailDataUrl ?? asset.previewDataUrl ?? asset.dataUrl;
}

function imageSourceCacheKey(asset: ImageAssetRecord, renderMode: 'preview' | 'full') {
  const source = imageSourceForRenderMode(asset, renderMode);
  return [
    asset.id,
    renderMode,
    renderMode === 'full' ? asset.createdAt : asset.thumbnailGeneratedAt ?? asset.previewGeneratedAt ?? 'raw',
    renderMode === 'full' ? asset.width ?? '' : asset.thumbnailWidth ?? asset.previewWidth ?? asset.width ?? '',
    renderMode === 'full' ? asset.height ?? '' : asset.thumbnailHeight ?? asset.previewHeight ?? asset.height ?? '',
    source.length,
    source.slice(0, 48),
    source.slice(-48),
  ].join(':');
}

function isThumbnailOnlyAsset(asset: ImageAssetRecord) {
  const thumbnailSource = asset.thumbnailDataUrl ?? asset.previewDataUrl;
  return Boolean(thumbnailSource && asset.dataUrl === thumbnailSource);
}

function hasUsablePreview(asset: ImageAssetRecord) {
  return Boolean(
    (asset.thumbnailDataUrl && asset.thumbnailWidth && asset.thumbnailHeight) ||
    (asset.previewDataUrl && asset.previewWidth && asset.previewHeight),
  );
}

function previewNormalizedAsset(asset: ImageAssetRecord) {
  if (asset.thumbnailDataUrl && asset.thumbnailWidth && asset.thumbnailHeight) {
    return asset;
  }
  if (asset.previewDataUrl && asset.previewWidth && asset.previewHeight) {
    return {
      ...asset,
      thumbnailDataUrl: asset.previewDataUrl,
      thumbnailWidth: asset.previewWidth,
      thumbnailHeight: asset.previewHeight,
      thumbnailGeneratedAt: asset.thumbnailGeneratedAt ?? asset.previewGeneratedAt,
      thumbnailMimeType: asset.thumbnailMimeType ?? 'image/webp',
    };
  }
  return asset;
}

function cacheThumbnailAsset(state: CanvasAssetState, record: ImageAssetRecord) {
  if (!record.thumbnailDataUrl && !record.previewDataUrl) {
    return;
  }

  state.thumbnailAssetsById.set(record.id, {
    ...record,
    dataUrl: record.thumbnailDataUrl ?? record.previewDataUrl ?? record.dataUrl,
  });
}

function dataUrlToBlob(dataUrl: string) {
  const match = dataUrl.match(/^data:([^;,]+)?(;base64)?,(.*)$/s);
  if (!match) {
    return fetch(dataUrl).then((response) => response.blob());
  }

  const mimeType = match[1] || 'application/octet-stream';
  const isBase64 = Boolean(match[2]);
  const payload = match[3] ?? '';
  if (!isBase64) {
    return Promise.resolve(new Blob([decodeURIComponent(payload)], { type: mimeType }));
  }

  const binary = atob(payload);
  const chunkSize = 64 * 1024;
  const chunks: Uint8Array[] = [];
  for (let offset = 0; offset < binary.length; offset += chunkSize) {
    const chunk = binary.slice(offset, offset + chunkSize);
    const bytes = new Uint8Array(chunk.length);
    for (let index = 0; index < chunk.length; index += 1) {
      bytes[index] = chunk.charCodeAt(index);
    }
    chunks.push(bytes);
  }
  return Promise.resolve(new Blob(chunks as BlobPart[], { type: mimeType }));
}

function currentBlobCacheBytes(state: CanvasAssetState) {
  let total = 0;
  state.blobsByKey.forEach((entry) => {
    total += entry.bytes;
  });
  return total;
}

function pruneBlobCache(state: CanvasAssetState) {
  let bytes = currentBlobCacheBytes(state);
  if (state.blobsByKey.size <= MAX_BLOB_CACHE && bytes <= MAX_BLOB_CACHE_BYTES) {
    return;
  }

  const removable = [...state.blobsByKey.entries()]
    .sort((left, right) => left[1].lastUsedAt - right[1].lastUsedAt);

  for (const [key, entry] of removable) {
    if (state.blobsByKey.size <= MAX_BLOB_CACHE && bytes <= MAX_BLOB_CACHE_BYTES) {
      return;
    }
    state.blobsByKey.delete(key);
    bytes -= entry.bytes;
  }
}

function retainObjectUrl(state: CanvasAssetState, key: string, url: string) {
  if (!url.startsWith('blob:')) {
    return url;
  }
  const entry = state.objectUrlsByKey.get(key);
  if (!entry || entry.url !== url) {
    return url;
  }
  entry.refCount += 1;
  entry.lastUsedAt = Date.now();
  state.objectUrlKeyByUrl.set(url, key);
  return url;
}

function whenBrowserIdle<T>(task: () => Promise<T>) {
  return new Promise<T>((resolve, reject) => {
    const run = () => {
      task().then(resolve, reject);
    };
    const idleWindow = typeof window !== 'undefined'
      ? (window as Window & { requestIdleCallback?: (callback: () => void, options?: { timeout?: number }) => number })
      : undefined;
    if (idleWindow?.requestIdleCallback) {
      idleWindow.requestIdleCallback(run, { timeout: 900 });
      return;
    }
    globalThis.setTimeout(run, 0);
  });
}

function pruneObjectUrlCache(state: CanvasAssetState) {
  if (state.objectUrlsByKey.size <= MAX_OBJECT_URL_CACHE) {
    return;
  }

  const removable = [...state.objectUrlsByKey.entries()]
    .filter(([, entry]) => entry.refCount <= 0)
    .sort((left, right) => left[1].lastUsedAt - right[1].lastUsedAt)
    .slice(0, state.objectUrlsByKey.size - MAX_OBJECT_URL_CACHE);

  removable.forEach(([key, entry]) => {
    URL.revokeObjectURL(entry.url);
    state.objectUrlsByKey.delete(key);
    state.objectUrlKeyByUrl.delete(entry.url);
  });
}

function queuePreviewTask<T>(state: CanvasAssetState, task: () => Promise<T>) {
  const next = state.previewQueue.then(task, task);
  state.previewQueue = next.catch(() => undefined).then(() => undefined);
  return next;
}

export const useCanvasAssetStore = create<CanvasAssetState>((set, get) => ({
  imageAssetsById: new Map(),
  thumbnailAssetsById: new Map(),
  previewAssetsByKey: new Map(),
  blobsByKey: new Map(),
  objectUrlsByKey: new Map(),
  objectUrlKeyByUrl: new Map(),
  pendingBlobsByKey: new Map(),
  pendingObjectUrlsByKey: new Map(),
  pendingAssetById: new Map(),
  pendingThumbnailById: new Map(),
  previewQueue: Promise.resolve(),
  objectUrlEpoch: 0,
  cacheAsset: (record) => {
    set((state) => {
      cacheThumbnailAsset(state, record);
      if (!isThumbnailOnlyAsset(record)) {
        state.imageAssetsById.set(record.id, record);
      }
      return state;
    });
    return record;
  },
  getAsset: (assetId) => {
    if (!assetId) {
      return Promise.resolve(undefined);
    }
    const cached = get().imageAssetsById.get(assetId);
    if (cached) {
      return Promise.resolve(cached);
    }
    const pending = get().pendingAssetById.get(assetId);
    if (pending) {
      return pending;
    }
    const request = getImageAsset(assetId)
      .then((record) => {
        get().pendingAssetById.delete(assetId);
        if (record) {
          get().cacheAsset(record);
        }
        return record;
      })
      .catch((error) => {
        get().pendingAssetById.delete(assetId);
        throw error;
      });
    get().pendingAssetById.set(assetId, request);
    return request;
  },
  getThumbnail: (assetId, options) => {
    if (!assetId) {
      return Promise.resolve(undefined);
    }
    const cached = get().thumbnailAssetsById.get(assetId);
    if (cached) {
      return Promise.resolve(cached);
    }
    if (options?.generateIfMissing === false) {
      return getImageAssetThumbnail(assetId, { generateIfMissing: false })
        .then((record) => {
          if (record) {
            set((state) => {
              cacheThumbnailAsset(state, record);
              return state;
            });
          }
          return record;
        });
    }
    const pending = get().pendingThumbnailById.get(assetId);
    if (pending) {
      return pending;
    }
    const request = getImageAssetThumbnail(assetId, { generateIfMissing: false })
      .then(async (record) => {
        if (record) {
          get().pendingThumbnailById.delete(assetId);
          set((state) => {
            cacheThumbnailAsset(state, record);
            return state;
          });
          return record;
        }

        const asset = await get().getAsset(assetId);
        if (!asset) {
          get().pendingThumbnailById.delete(assetId);
          return undefined;
        }
        if (!asset.mimeType.startsWith('image/')) {
          get().pendingThumbnailById.delete(assetId);
          return asset;
        }

        const upgraded = await get().getPreviewAsset(asset).catch(() => undefined);
        get().pendingThumbnailById.delete(assetId);
        if (!upgraded) {
          return undefined;
        }
        const normalized = previewNormalizedAsset(upgraded);
        set((state) => {
          cacheThumbnailAsset(state, normalized);
          return state;
        });
        return normalized;
      })
      .catch((error) => {
        get().pendingThumbnailById.delete(assetId);
        throw error;
      });
    get().pendingThumbnailById.set(assetId, request);
    return request;
  },
  getPreviewAsset: (asset) => {
    if (!asset.mimeType.startsWith('image/')) {
      return Promise.resolve(asset);
    }

    if (hasUsablePreview(asset)) {
      return Promise.resolve(previewNormalizedAsset(asset));
    }

    const key = `${asset.id}:${asset.width ?? ''}:${asset.height ?? ''}:${asset.thumbnailGeneratedAt ?? asset.previewGeneratedAt ?? ''}`;
    const cached = get().previewAssetsByKey.get(key);
    if (cached) {
      return cached;
    }

    const request = queuePreviewTask(get(), async () => {
      const upgraded = await whenBrowserIdle(() => ensureImageAssetPreview(asset));
      if (
        upgraded.thumbnailGeneratedAt !== asset.thumbnailGeneratedAt ||
        upgraded.thumbnailDataUrl !== asset.thumbnailDataUrl ||
        upgraded.previewGeneratedAt !== asset.previewGeneratedAt ||
        upgraded.previewDataUrl !== asset.previewDataUrl
      ) {
        try {
          await saveImageAsset(upgraded);
          get().cacheAsset(upgraded);
        } catch {
          // A failed lazy upgrade should not prevent the image from rendering.
        }
      }
      return upgraded;
    });

    set((state) => {
      state.previewAssetsByKey.set(key, request);
      return state;
    });
    return request;
  },
  getObjectUrl: (asset, renderMode) => {
    const source = imageSourceForRenderMode(asset, renderMode);
    if (!source.startsWith('data:')) {
      return Promise.resolve(source);
    }

    const key = imageSourceCacheKey(asset, renderMode);
    const cached = get().objectUrlsByKey.get(key);
    if (cached) {
      return Promise.resolve(retainObjectUrl(get(), key, cached.url));
    }

    const pending = get().pendingObjectUrlsByKey.get(key);
    if (pending) {
      return pending.then((url) => retainObjectUrl(get(), key, url));
    }

    const requestEpoch = get().objectUrlEpoch;
    const blobRequest = (() => {
      const cachedBlob = get().blobsByKey.get(key);
      if (cachedBlob) {
        cachedBlob.lastUsedAt = Date.now();
        return Promise.resolve(cachedBlob.blob);
      }

      const pendingBlob = get().pendingBlobsByKey.get(key);
      if (pendingBlob) {
        return pendingBlob;
      }

      const request = dataUrlToBlob(source)
        .then((blob) => {
          get().pendingBlobsByKey.delete(key);
          get().blobsByKey.set(key, {
            blob,
            bytes: blob.size,
            lastUsedAt: Date.now(),
          });
          pruneBlobCache(get());
          return blob;
        })
        .catch((error) => {
          get().pendingBlobsByKey.delete(key);
          throw error;
        });
      get().pendingBlobsByKey.set(key, request);
      return request;
    })();

    const request = blobRequest
      .then((blob) => URL.createObjectURL(blob))
      .then((url) => {
        get().pendingObjectUrlsByKey.delete(key);
        if (requestEpoch !== get().objectUrlEpoch) {
          URL.revokeObjectURL(url);
          return source;
        }
        get().objectUrlsByKey.set(key, { url, lastUsedAt: Date.now(), refCount: 0 });
        get().objectUrlKeyByUrl.set(url, key);
        pruneObjectUrlCache(get());
        return url;
      })
      .catch(() => {
        get().pendingObjectUrlsByKey.delete(key);
        return source;
      });
    get().pendingObjectUrlsByKey.set(key, request);
    return request.then((url) => retainObjectUrl(get(), key, url));
  },
  releaseObjectUrl: (url) => {
    if (!url?.startsWith('blob:')) {
      return;
    }
    const key = get().objectUrlKeyByUrl.get(url);
    if (!key) {
      return;
    }
    const entry = get().objectUrlsByKey.get(key);
    if (!entry || entry.url !== url) {
      return;
    }
    entry.refCount = Math.max(0, entry.refCount - 1);
    entry.lastUsedAt = Date.now();
    pruneObjectUrlCache(get());
  },
  releaseAll: () => {
    set((state) => {
      state.objectUrlEpoch += 1;
      state.objectUrlsByKey.forEach((entry) => {
        URL.revokeObjectURL(entry.url);
      });
      state.imageAssetsById.clear();
      state.thumbnailAssetsById.clear();
      state.previewAssetsByKey.clear();
      state.blobsByKey.clear();
      state.objectUrlsByKey.clear();
      state.objectUrlKeyByUrl.clear();
      state.pendingBlobsByKey.clear();
      state.pendingObjectUrlsByKey.clear();
      state.pendingAssetById.clear();
      state.pendingThumbnailById.clear();
      state.previewQueue = Promise.resolve();
      return state;
    });
  },
}));

export function getCachedCanvasImageAsset(assetId?: string) {
  return useCanvasAssetStore.getState().getAsset(assetId);
}

export function getCachedCanvasImageThumbnail(assetId?: string, options?: { generateIfMissing?: boolean }) {
  return useCanvasAssetStore.getState().getThumbnail(assetId, options);
}

export function getCachedCanvasPreviewAsset(asset: ImageAssetRecord) {
  return useCanvasAssetStore.getState().getPreviewAsset(asset);
}

export function getCachedCanvasImageSource(asset: ImageAssetRecord, renderMode: 'preview' | 'full') {
  return useCanvasAssetStore.getState().getObjectUrl(asset, renderMode);
}

export function releaseCachedCanvasImageSource(source?: string) {
  useCanvasAssetStore.getState().releaseObjectUrl(source);
}

export function cacheCanvasImageAsset(record: ImageAssetRecord) {
  return useCanvasAssetStore.getState().cacheAsset(record);
}

export function releaseCanvasAssetPreviewUrls() {
  useCanvasAssetStore.getState().releaseAll();
}
