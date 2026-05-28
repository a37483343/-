const DB_NAME = 'dark-ai-canvas-assets';
const DB_VERSION = 2;
const STORE_NAME = 'assets';
const THUMBNAIL_STORE_NAME = 'thumbnails';

export interface ImageAssetRecord {
  id: string;
  name: string;
  mimeType: string;
  dataUrl: string;
  createdAt: string;
  width?: number;
  height?: number;
  thumbnailDataUrl?: string;
  thumbnailWidth?: number;
  thumbnailHeight?: number;
  thumbnailGeneratedAt?: string;
  thumbnailMimeType?: string;
  previewDataUrl?: string;
  previewWidth?: number;
  previewHeight?: number;
  previewGeneratedAt?: string;
}

interface ImageAssetThumbnailRecord {
  id: string;
  name: string;
  mimeType: string;
  createdAt: string;
  width?: number;
  height?: number;
  thumbnailDataUrl: string;
  thumbnailWidth?: number;
  thumbnailHeight?: number;
  thumbnailGeneratedAt?: string;
  thumbnailMimeType?: string;
}

export const IMAGE_ASSET_THUMBNAIL_MAX_EDGE = 512;
export const IMAGE_ASSET_THUMBNAIL_QUALITY = 0.78;
export const IMAGE_ASSET_PREVIEW_MAX_EDGE = IMAGE_ASSET_THUMBNAIL_MAX_EDGE;
const IMAGE_ASSET_DIMENSION_TIMEOUT_MS = 15000;
const IMAGE_ASSET_PREVIEW_TIMEOUT_MS = 30000;

interface ThumbnailWorkerResponse {
  id: string;
  ok: boolean;
  thumbnailDataUrl?: string;
  thumbnailWidth?: number;
  thumbnailHeight?: number;
  width?: number;
  height?: number;
  mimeType?: string;
  error?: string;
}

interface ThumbnailResult {
  dataUrl: string;
  width?: number;
  height?: number;
  originalWidth?: number;
  originalHeight?: number;
  mimeType?: string;
}

let thumbnailWorker: Worker | undefined;
let thumbnailRequestId = 0;
const thumbnailWorkerRequests = new Map<string, {
  resolve: (result: ThumbnailResult) => void;
  reject: (error: Error) => void;
}>();

function runWhenBrowserIdle(callback: () => void) {
  const idleWindow = typeof window !== 'undefined'
    ? (window as Window & { requestIdleCallback?: (callback: () => void, options?: { timeout?: number }) => number })
    : undefined;
  if (idleWindow?.requestIdleCallback) {
    idleWindow.requestIdleCallback(callback, { timeout: 900 });
    return;
  }
  globalThis.setTimeout(callback, 0);
}

function canUseThumbnailWorker() {
  return typeof Worker !== 'undefined' &&
    typeof URL !== 'undefined' &&
    typeof fetch !== 'undefined';
}

function getThumbnailWorker() {
  if (!canUseThumbnailWorker()) {
    return undefined;
  }
  if (thumbnailWorker) {
    return thumbnailWorker;
  }

  thumbnailWorker = new Worker(new URL('../workers/thumbnailWorker.ts', import.meta.url), {
    type: 'module',
    name: 'canvas-thumbnail-worker',
  });
  thumbnailWorker.onmessage = (event: MessageEvent<ThumbnailWorkerResponse>) => {
    const response = event.data;
    const request = thumbnailWorkerRequests.get(response.id);
    if (!request) {
      return;
    }
    thumbnailWorkerRequests.delete(response.id);

    if (!response.ok || !response.thumbnailDataUrl) {
      request.reject(new Error(response.error ?? 'Unable to create thumbnail.'));
      return;
    }

    request.resolve({
      dataUrl: response.thumbnailDataUrl,
      width: response.thumbnailWidth,
      height: response.thumbnailHeight,
      originalWidth: response.width,
      originalHeight: response.height,
      mimeType: response.mimeType,
    });
  };
  thumbnailWorker.onerror = (event) => {
    const error = new Error(event.message || 'Thumbnail worker failed.');
    thumbnailWorkerRequests.forEach((request) => request.reject(error));
    thumbnailWorkerRequests.clear();
    thumbnailWorker?.terminate();
    thumbnailWorker = undefined;
  };

  return thumbnailWorker;
}

function createImageThumbnailInWorker(source: string | Blob, maxEdge = IMAGE_ASSET_THUMBNAIL_MAX_EDGE): Promise<ThumbnailResult> {
  const worker = getThumbnailWorker();
  if (!worker) {
    return Promise.reject(new Error('Thumbnail worker is unavailable.'));
  }

  const id = `thumbnail-${Date.now()}-${thumbnailRequestId += 1}`;
  return new Promise((resolve, reject) => {
    let settled = false;
    const timeoutId = globalThis.setTimeout(() => {
      if (settled) {
        return;
      }
      settled = true;
      thumbnailWorkerRequests.delete(id);
      reject(new Error('Creating the local image preview timed out.'));
    }, IMAGE_ASSET_PREVIEW_TIMEOUT_MS);

    thumbnailWorkerRequests.set(id, {
      resolve: (result) => {
        if (settled) {
          return;
        }
        settled = true;
        globalThis.clearTimeout(timeoutId);
        resolve(result);
      },
      reject: (error) => {
        if (settled) {
          return;
        }
        settled = true;
        globalThis.clearTimeout(timeoutId);
        reject(error);
      },
    });

    try {
      worker.postMessage({
        id,
        ...(typeof source === 'string' ? { dataUrl: source } : { blob: source }),
        maxEdge,
        quality: IMAGE_ASSET_THUMBNAIL_QUALITY,
      });
    } catch (error) {
      settled = true;
      globalThis.clearTimeout(timeoutId);
      thumbnailWorkerRequests.delete(id);
      reject(error);
    }
  });
}

export function createImageThumbnailFromBlob(blob: Blob, maxEdge = IMAGE_ASSET_THUMBNAIL_MAX_EDGE) {
  return createImageThumbnailInWorker(blob, maxEdge);
}

export function readImageDimensions(dataUrl: string): Promise<Pick<ImageAssetRecord, 'width' | 'height'>> {
  return new Promise((resolve) => {
    if (typeof Image === 'undefined') {
      resolve({});
      return;
    }
    const image = new Image();
    let settled = false;
    let timeoutId: ReturnType<typeof globalThis.setTimeout> | undefined;
    const finish = (dimensions: Pick<ImageAssetRecord, 'width' | 'height'>) => {
      if (settled) {
        return;
      }
      settled = true;
      if (timeoutId) {
        globalThis.clearTimeout(timeoutId);
      }
      image.onload = null;
      image.onerror = null;
      resolve(dimensions);
    };
    timeoutId = globalThis.setTimeout(() => finish({}), IMAGE_ASSET_DIMENSION_TIMEOUT_MS);
    image.onload = () => finish({
      width: image.naturalWidth || image.width,
      height: image.naturalHeight || image.height,
    });
    image.onerror = () => finish({});
    image.src = dataUrl;
  });
}

export async function withImageDimensions(asset: ImageAssetRecord): Promise<ImageAssetRecord> {
  if (asset.width && asset.height) {
    return asset;
  }

  return {
    ...asset,
    ...(await readImageDimensions(asset.dataUrl)),
  };
}

export function createImagePreviewDataUrl(dataUrl: string, maxEdge = IMAGE_ASSET_PREVIEW_MAX_EDGE): Promise<{
  dataUrl: string;
  width?: number;
  height?: number;
  originalWidth?: number;
  originalHeight?: number;
  mimeType?: string;
}> {
  if (canUseThumbnailWorker()) {
    return createImageThumbnailInWorker(dataUrl, maxEdge).catch(() => createImagePreviewDataUrlOnMainThread(dataUrl, maxEdge));
  }
  return createImagePreviewDataUrlOnMainThread(dataUrl, maxEdge);
}

function createImagePreviewDataUrlOnMainThread(dataUrl: string, maxEdge = IMAGE_ASSET_PREVIEW_MAX_EDGE): Promise<{
  dataUrl: string;
  width?: number;
  height?: number;
  originalWidth?: number;
  originalHeight?: number;
  mimeType?: string;
}> {
  return new Promise((resolve) => {
    if (typeof Image === 'undefined' || typeof document === 'undefined') {
      resolve({ dataUrl });
      return;
    }

    const image = new Image();
    let settled = false;
    let timeoutId: ReturnType<typeof globalThis.setTimeout> | undefined;
    const finish = (result: {
      dataUrl: string;
      width?: number;
      height?: number;
      originalWidth?: number;
      originalHeight?: number;
      mimeType?: string;
    }) => {
      if (settled) {
        return;
      }
      settled = true;
      if (timeoutId) {
        globalThis.clearTimeout(timeoutId);
      }
      image.onload = null;
      image.onerror = null;
      resolve(result);
    };
    timeoutId = globalThis.setTimeout(() => finish({ dataUrl }), IMAGE_ASSET_PREVIEW_TIMEOUT_MS);
    image.decoding = 'async';
    image.onload = () => {
      const width = image.naturalWidth || image.width;
      const height = image.naturalHeight || image.height;
      const imageMaxEdge = Math.max(width, height);
      if (!width || !height) {
        finish({ dataUrl, width, height, originalWidth: width, originalHeight: height });
        return;
      }

      runWhenBrowserIdle(() => {
        if (settled) {
          return;
        }
        const scale = imageMaxEdge > maxEdge ? maxEdge / imageMaxEdge : 1;
        const previewWidth = Math.max(1, Math.round(width * scale));
        const previewHeight = Math.max(1, Math.round(height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = previewWidth;
        canvas.height = previewHeight;
        const context = canvas.getContext('2d', { alpha: true });
        if (!context) {
          finish({ dataUrl, width, height, originalWidth: width, originalHeight: height });
          return;
        }

        context.imageSmoothingEnabled = true;
        context.imageSmoothingQuality = 'medium';
        try {
          context.drawImage(image, 0, 0, previewWidth, previewHeight);
          finish({
            dataUrl: canvas.toDataURL('image/webp', 0.82),
            width: previewWidth,
            height: previewHeight,
            originalWidth: width,
            originalHeight: height,
            mimeType: 'image/webp',
          });
        } catch {
          finish({ dataUrl, width, height, originalWidth: width, originalHeight: height });
        }
      });
    };
    image.onerror = () => finish({ dataUrl });
    image.src = dataUrl;
  });
}

export async function ensureImageAssetPreview(asset: ImageAssetRecord): Promise<ImageAssetRecord> {
  if (asset.thumbnailDataUrl && asset.thumbnailWidth && asset.thumbnailHeight) {
    return {
      ...asset,
      previewDataUrl: asset.previewDataUrl ?? asset.thumbnailDataUrl,
      previewWidth: asset.previewWidth ?? asset.thumbnailWidth,
      previewHeight: asset.previewHeight ?? asset.thumbnailHeight,
      previewGeneratedAt: asset.previewGeneratedAt ?? asset.thumbnailGeneratedAt,
    };
  }

  if (asset.previewDataUrl && asset.previewWidth && asset.previewHeight) {
    return {
      ...asset,
      thumbnailDataUrl: asset.previewDataUrl,
      thumbnailWidth: asset.previewWidth,
      thumbnailHeight: asset.previewHeight,
      thumbnailGeneratedAt: asset.previewGeneratedAt,
      thumbnailMimeType: asset.thumbnailMimeType ?? 'image/webp',
    };
  }

  const preview = await createImagePreviewDataUrl(asset.dataUrl);
  const fallbackDimensions = asset.width && asset.height
    ? { width: asset.width, height: asset.height }
    : (!preview.originalWidth || !preview.originalHeight ? await readImageDimensions(asset.dataUrl) : {});
  const dimensions = {
    width: asset.width ?? preview.originalWidth ?? fallbackDimensions.width,
    height: asset.height ?? preview.originalHeight ?? fallbackDimensions.height,
  };
  const thumbnailGeneratedAt = new Date().toISOString();

  return {
    ...asset,
    ...dimensions,
    thumbnailDataUrl: preview.dataUrl,
    thumbnailWidth: preview.width ?? dimensions.width,
    thumbnailHeight: preview.height ?? dimensions.height,
    thumbnailGeneratedAt,
    thumbnailMimeType: preview.mimeType ?? 'image/webp',
    previewDataUrl: preview.dataUrl,
    previewWidth: preview.width ?? dimensions.width,
    previewHeight: preview.height ?? dimensions.height,
    previewGeneratedAt: thumbnailGeneratedAt,
  };
}

function openAssetDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(THUMBNAIL_STORE_NAME)) {
        db.createObjectStore(THUMBNAIL_STORE_NAME, { keyPath: 'id' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function createTransaction<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore, resolve: (value: T) => void, reject: (reason?: unknown) => void) => void,
  storeName = STORE_NAME,
) {
  return openAssetDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const transaction = db.transaction(storeName, mode);
        const store = transaction.objectStore(storeName);

        transaction.oncomplete = () => db.close();
        transaction.onerror = () => {
          db.close();
          reject(transaction.error);
        };

        run(store, resolve, reject);
      }),
  );
}

function createMultiStoreTransaction<T>(
  storeNames: string[],
  mode: IDBTransactionMode,
  run: (
    stores: Record<string, IDBObjectStore>,
    resolve: (value: T) => void,
    reject: (reason?: unknown) => void,
  ) => void,
) {
  return openAssetDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const transaction = db.transaction(storeNames, mode);
        const stores = Object.fromEntries(
          storeNames.map((name) => [name, transaction.objectStore(name)]),
        ) as Record<string, IDBObjectStore>;

        transaction.oncomplete = () => db.close();
        transaction.onerror = () => {
          db.close();
          reject(transaction.error);
        };

        run(stores, resolve, reject);
      }),
  );
}

export function createAssetId(prefix = 'asset') {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function thumbnailRecordFromAsset(record: ImageAssetRecord): ImageAssetThumbnailRecord | undefined {
  const thumbnailDataUrl = record.thumbnailDataUrl ?? record.previewDataUrl;
  if (!thumbnailDataUrl) {
    return undefined;
  }

  return {
    id: record.id,
    name: record.name,
    mimeType: record.mimeType,
    createdAt: record.createdAt,
    width: record.width,
    height: record.height,
    thumbnailDataUrl,
    thumbnailWidth: record.thumbnailWidth ?? record.previewWidth,
    thumbnailHeight: record.thumbnailHeight ?? record.previewHeight,
    thumbnailGeneratedAt: record.thumbnailGeneratedAt ?? record.previewGeneratedAt,
    thumbnailMimeType: record.thumbnailMimeType,
  };
}

function thumbnailRecordToAsset(record: ImageAssetThumbnailRecord): ImageAssetRecord {
  return {
    id: record.id,
    name: record.name,
    mimeType: record.mimeType,
    dataUrl: record.thumbnailDataUrl,
    createdAt: record.createdAt,
    width: record.width,
    height: record.height,
    thumbnailDataUrl: record.thumbnailDataUrl,
    thumbnailWidth: record.thumbnailWidth,
    thumbnailHeight: record.thumbnailHeight,
    thumbnailGeneratedAt: record.thumbnailGeneratedAt,
    thumbnailMimeType: record.thumbnailMimeType,
    previewDataUrl: record.thumbnailDataUrl,
    previewWidth: record.thumbnailWidth,
    previewHeight: record.thumbnailHeight,
    previewGeneratedAt: record.thumbnailGeneratedAt,
  };
}

export async function saveImageAsset(record: ImageAssetRecord) {
  return createMultiStoreTransaction<void>(
    [STORE_NAME, THUMBNAIL_STORE_NAME],
    'readwrite',
    (stores, resolve, reject) => {
      const request = stores[STORE_NAME].put(record);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const thumbnail = thumbnailRecordFromAsset(record);
        if (!thumbnail) {
          resolve();
          return;
        }
        const thumbnailRequest = stores[THUMBNAIL_STORE_NAME].put(thumbnail);
        thumbnailRequest.onsuccess = () => resolve();
        thumbnailRequest.onerror = () => reject(thumbnailRequest.error);
      };
    },
  );
}

export async function getImageAsset(id?: string) {
  if (!id) {
    return undefined;
  }

  return createTransaction<ImageAssetRecord | undefined>('readonly', (store, resolve, reject) => {
    const request = store.get(id);
    request.onsuccess = () => resolve(request.result as ImageAssetRecord | undefined);
    request.onerror = () => reject(request.error);
  });
}

export async function getImageAssetThumbnail(id?: string, options?: { generateIfMissing?: boolean }) {
  if (!id) {
    return undefined;
  }

  const thumbnail = await createMultiStoreTransaction<ImageAssetThumbnailRecord | undefined>(
    [THUMBNAIL_STORE_NAME],
    'readonly',
    (stores, resolve, reject) => {
      const request = stores[THUMBNAIL_STORE_NAME].get(id);
      request.onsuccess = () => resolve(request.result as ImageAssetThumbnailRecord | undefined);
      request.onerror = () => reject(request.error);
    },
  ).catch((error) => {
    if (error instanceof DOMException && error.name === 'NotFoundError') {
      return undefined;
    }
    throw error;
  });
  if (thumbnail) {
    return thumbnailRecordToAsset(thumbnail);
  }

  if (options?.generateIfMissing === false) {
    return undefined;
  }

  const asset = await getImageAsset(id);
  if (!asset) {
    return undefined;
  }
  const upgraded = await ensureImageAssetPreview(asset);
  if (
    upgraded.thumbnailDataUrl !== asset.thumbnailDataUrl ||
    upgraded.previewDataUrl !== asset.previewDataUrl
  ) {
    await saveImageAsset(upgraded);
  }
  const nextThumbnail = thumbnailRecordFromAsset(upgraded);
  return nextThumbnail ? thumbnailRecordToAsset(nextThumbnail) : undefined;
}

export async function listImageAssets() {
  return createTransaction<ImageAssetRecord[]>('readonly', (store, resolve, reject) => {
    const request = store.getAll();
    request.onsuccess = () => resolve(request.result as ImageAssetRecord[]);
    request.onerror = () => reject(request.error);
  });
}

export async function deleteImageAsset(id?: string) {
  if (!id) {
    return;
  }

  return createMultiStoreTransaction<void>(
    [STORE_NAME, THUMBNAIL_STORE_NAME],
    'readwrite',
    (stores, resolve, reject) => {
      const assetRequest = stores[STORE_NAME].delete(id);
      assetRequest.onerror = () => reject(assetRequest.error);
      assetRequest.onsuccess = () => {
        const thumbnailRequest = stores[THUMBNAIL_STORE_NAME].delete(id);
        thumbnailRequest.onsuccess = () => resolve();
        thumbnailRequest.onerror = () => reject(thumbnailRequest.error);
      };
    },
  );
}

export async function deleteImageAssets(ids: Array<string | undefined>) {
  await Promise.all(ids.filter(Boolean).map((id) => deleteImageAsset(id)));
}
