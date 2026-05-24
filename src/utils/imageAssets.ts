const DB_NAME = 'dark-ai-canvas-assets';
const DB_VERSION = 1;
const STORE_NAME = 'assets';

export interface ImageAssetRecord {
  id: string;
  name: string;
  mimeType: string;
  dataUrl: string;
  createdAt: string;
  width?: number;
  height?: number;
  previewDataUrl?: string;
  previewWidth?: number;
  previewHeight?: number;
  previewGeneratedAt?: string;
}

export const IMAGE_ASSET_PREVIEW_MAX_EDGE = 720;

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

export function readImageDimensions(dataUrl: string): Promise<Pick<ImageAssetRecord, 'width' | 'height'>> {
  return new Promise((resolve) => {
    if (typeof Image === 'undefined') {
      resolve({});
      return;
    }
    const image = new Image();
    image.onload = () => resolve({
      width: image.naturalWidth || image.width,
      height: image.naturalHeight || image.height,
    });
    image.onerror = () => resolve({});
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
}> {
  return new Promise((resolve) => {
    if (typeof Image === 'undefined' || typeof document === 'undefined') {
      resolve({ dataUrl });
      return;
    }

    const image = new Image();
    image.decoding = 'async';
    image.onload = () => {
      const width = image.naturalWidth || image.width;
      const height = image.naturalHeight || image.height;
      const imageMaxEdge = Math.max(width, height);
      if (!width || !height || imageMaxEdge <= maxEdge) {
        resolve({ dataUrl, width, height });
        return;
      }

      runWhenBrowserIdle(() => {
        const scale = maxEdge / imageMaxEdge;
        const previewWidth = Math.max(1, Math.round(width * scale));
        const previewHeight = Math.max(1, Math.round(height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = previewWidth;
        canvas.height = previewHeight;
        const context = canvas.getContext('2d', { alpha: true });
        if (!context) {
          resolve({ dataUrl, width, height });
          return;
        }

        context.imageSmoothingEnabled = true;
        context.imageSmoothingQuality = 'medium';
        context.drawImage(image, 0, 0, previewWidth, previewHeight);
        try {
          resolve({
            dataUrl: canvas.toDataURL('image/webp', 0.82),
            width: previewWidth,
            height: previewHeight,
          });
        } catch {
          resolve({ dataUrl, width, height });
        }
      });
    };
    image.onerror = () => resolve({ dataUrl });
    image.src = dataUrl;
  });
}

export async function ensureImageAssetPreview(asset: ImageAssetRecord): Promise<ImageAssetRecord> {
  if (asset.previewDataUrl && asset.previewWidth && asset.previewHeight) {
    return asset;
  }

  const dimensions = asset.width && asset.height
    ? { width: asset.width, height: asset.height }
    : await readImageDimensions(asset.dataUrl);
  const preview = await createImagePreviewDataUrl(asset.dataUrl);

  return {
    ...asset,
    ...dimensions,
    previewDataUrl: preview.dataUrl,
    previewWidth: preview.width ?? dimensions.width,
    previewHeight: preview.height ?? dimensions.height,
    previewGeneratedAt: new Date().toISOString(),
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
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function createTransaction<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore, resolve: (value: T) => void, reject: (reason?: unknown) => void) => void,
) {
  return openAssetDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const transaction = db.transaction(STORE_NAME, mode);
        const store = transaction.objectStore(STORE_NAME);

        transaction.oncomplete = () => db.close();
        transaction.onerror = () => {
          db.close();
          reject(transaction.error);
        };

        run(store, resolve, reject);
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

export async function saveImageAsset(record: ImageAssetRecord) {
  return createTransaction<void>('readwrite', (store, resolve, reject) => {
    const request = store.put(record);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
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

  return createTransaction<void>('readwrite', (store, resolve, reject) => {
    const request = store.delete(id);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

export async function deleteImageAssets(ids: Array<string | undefined>) {
  await Promise.all(ids.filter(Boolean).map((id) => deleteImageAsset(id)));
}
