import type { ImageAssetRecord, ImageAssetThumbnailRecord } from './imageAssetTypes';
import { ensureImageAssetPreview } from './imageAssetPreviews';
export type { ImageAssetRecord } from './imageAssetTypes';
export {
  IMAGE_ASSET_PREVIEW_MAX_EDGE,
  IMAGE_ASSET_THUMBNAIL_MAX_EDGE,
  IMAGE_ASSET_THUMBNAIL_QUALITY,
  createImagePreviewDataUrl,
  createImageThumbnailFromBlob,
  ensureImageAssetPreview,
  readImageDimensions,
  withImageDimensions,
} from './imageAssetPreviews';

const DB_NAME = 'dark-ai-canvas-assets';
const DB_VERSION = 2;
const STORE_NAME = 'assets';
const THUMBNAIL_STORE_NAME = 'thumbnails';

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

/** Reads only IndexedDB keys so maintenance tasks never hydrate full image data URLs. */
export async function listImageAssetIds() {
  return createTransaction<string[]>('readonly', (store, resolve, reject) => {
    const request = store.getAllKeys();
    request.onsuccess = () => resolve(request.result.map((key) => String(key)));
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

async function deleteImageAssetBatch(ids: string[]) {
  const db = await openAssetDb();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction([STORE_NAME, THUMBNAIL_STORE_NAME], 'readwrite');
    const assetStore = transaction.objectStore(STORE_NAME);
    const thumbnailStore = transaction.objectStore(THUMBNAIL_STORE_NAME);
    transaction.oncomplete = () => {
      db.close();
      resolve();
    };
    transaction.onabort = () => {
      db.close();
      reject(transaction.error);
    };
    transaction.onerror = () => {
      db.close();
      reject(transaction.error);
    };
    ids.forEach((id) => {
      assetStore.delete(id);
      thumbnailStore.delete(id);
    });
  });
}

export async function deleteImageAssets(ids: Array<string | undefined>) {
  const uniqueIds = Array.from(new Set(ids.filter((id): id is string => Boolean(id))));
  const batchSize = 100;
  for (let index = 0; index < uniqueIds.length; index += batchSize) {
    await deleteImageAssetBatch(uniqueIds.slice(index, index + batchSize));
  }
}
