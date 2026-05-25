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
}

interface CanvasAssetState {
  imageAssetsById: Map<string, ImageAssetRecord>;
  thumbnailAssetsById: Map<string, ImageAssetRecord>;
  previewAssetsByKey: Map<string, Promise<ImageAssetRecord>>;
  objectUrlsByKey: Map<string, ObjectUrlEntry>;
  pendingObjectUrlsByKey: Map<string, Promise<string>>;
  pendingAssetById: Map<string, Promise<ImageAssetRecord | undefined>>;
  pendingThumbnailById: Map<string, Promise<ImageAssetRecord | undefined>>;
  previewQueue: Promise<void>;
  objectUrlEpoch: number;
  cacheAsset: (record: ImageAssetRecord) => ImageAssetRecord;
  getAsset: (assetId?: string) => Promise<ImageAssetRecord | undefined>;
  getThumbnail: (assetId?: string) => Promise<ImageAssetRecord | undefined>;
  getPreviewAsset: (asset: ImageAssetRecord) => Promise<ImageAssetRecord>;
  getObjectUrl: (asset: ImageAssetRecord, renderMode: 'preview' | 'full') => Promise<string>;
  releaseAll: () => void;
}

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
  ].join(':');
}

function isThumbnailOnlyAsset(asset: ImageAssetRecord) {
  const thumbnailSource = asset.thumbnailDataUrl ?? asset.previewDataUrl;
  return Boolean(thumbnailSource && asset.dataUrl === thumbnailSource);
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

async function createObjectUrlFromDataUrl(dataUrl: string) {
  const response = await fetch(dataUrl);
  const blob = await response.blob();
  return URL.createObjectURL(blob);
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
    .sort((left, right) => left[1].lastUsedAt - right[1].lastUsedAt)
    .slice(0, state.objectUrlsByKey.size - MAX_OBJECT_URL_CACHE);

  removable.forEach(([key, entry]) => {
    URL.revokeObjectURL(entry.url);
    state.objectUrlsByKey.delete(key);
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
  objectUrlsByKey: new Map(),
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
        if (record) {
          get().cacheAsset(record);
        } else {
          get().pendingAssetById.delete(assetId);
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
  getThumbnail: (assetId) => {
    if (!assetId) {
      return Promise.resolve(undefined);
    }
    const cached = get().thumbnailAssetsById.get(assetId);
    if (cached) {
      return Promise.resolve(cached);
    }
    const pending = get().pendingThumbnailById.get(assetId);
    if (pending) {
      return pending;
    }
    const request = getImageAssetThumbnail(assetId)
      .then((record) => {
        if (record) {
          set((state) => {
            cacheThumbnailAsset(state, record);
            return state;
          });
        } else {
          get().pendingThumbnailById.delete(assetId);
        }
        return record;
      })
      .catch((error) => {
        get().pendingThumbnailById.delete(assetId);
        throw error;
      });
    get().pendingThumbnailById.set(assetId, request);
    return request;
  },
  getPreviewAsset: (asset) => {
    if (asset.thumbnailDataUrl && asset.thumbnailWidth && asset.thumbnailHeight) {
      return Promise.resolve(asset);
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
    if (!source.startsWith('data:image/')) {
      return Promise.resolve(source);
    }

    const key = imageSourceCacheKey(asset, renderMode);
    const cached = get().objectUrlsByKey.get(key);
    if (cached) {
      cached.lastUsedAt = Date.now();
      return Promise.resolve(cached.url);
    }

    const pending = get().pendingObjectUrlsByKey.get(key);
    if (pending) {
      return pending;
    }

    const requestEpoch = get().objectUrlEpoch;
    const request = createObjectUrlFromDataUrl(source)
      .then((url) => {
        get().pendingObjectUrlsByKey.delete(key);
        if (requestEpoch !== get().objectUrlEpoch) {
          URL.revokeObjectURL(url);
          return source;
        }
        get().objectUrlsByKey.set(key, { url, lastUsedAt: Date.now() });
        pruneObjectUrlCache(get());
        return url;
      })
      .catch(() => {
        get().pendingObjectUrlsByKey.delete(key);
        return source;
      });
    get().pendingObjectUrlsByKey.set(key, request);
    return request;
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
      state.objectUrlsByKey.clear();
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

export function getCachedCanvasImageThumbnail(assetId?: string) {
  return useCanvasAssetStore.getState().getThumbnail(assetId);
}

export function getCachedCanvasPreviewAsset(asset: ImageAssetRecord) {
  return useCanvasAssetStore.getState().getPreviewAsset(asset);
}

export function getCachedCanvasImageSource(asset: ImageAssetRecord, renderMode: 'preview' | 'full') {
  return useCanvasAssetStore.getState().getObjectUrl(asset, renderMode);
}

export function cacheCanvasImageAsset(record: ImageAssetRecord) {
  return useCanvasAssetStore.getState().cacheAsset(record);
}

export function releaseCanvasAssetPreviewUrls() {
  useCanvasAssetStore.getState().releaseAll();
}
