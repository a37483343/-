const DB_NAME = 'dark-ai-canvas-assets';
const DB_VERSION = 2;
const STORE_NAME = 'assets';
const THUMBNAIL_STORE_NAME = 'thumbnails';
const IMAGE_ASSET_THUMBNAIL_MAX_EDGE = 512;
const IMAGE_ASSET_THUMBNAIL_QUALITY = 0.78;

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
}

export function readImageDimensions(dataUrl: string): Promise<Pick<ImageAssetRecord, 'width' | 'height'>> {
  return new Promise((resolve) => {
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

function scaledImageSize(width: number, height: number, maxEdge: number) {
  const imageMaxEdge = Math.max(width, height);
  if (!width || !height || imageMaxEdge <= maxEdge) {
    return { width, height };
  }
  const scale = maxEdge / imageMaxEdge;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

function canvasToDataUrl(canvas: HTMLCanvasElement) {
  try {
    return {
      dataUrl: canvas.toDataURL('image/webp', IMAGE_ASSET_THUMBNAIL_QUALITY),
      mimeType: 'image/webp',
    };
  } catch {
    return {
      dataUrl: canvas.toDataURL('image/png'),
      mimeType: 'image/png',
    };
  }
}

export function createImagePreviewDataUrl(dataUrl: string, maxEdge = IMAGE_ASSET_THUMBNAIL_MAX_EDGE): Promise<{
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
    image.onload = () => {
      const originalWidth = image.naturalWidth || image.width;
      const originalHeight = image.naturalHeight || image.height;
      const size = scaledImageSize(originalWidth, originalHeight, maxEdge);
      if (!size.width || !size.height) {
        resolve({ dataUrl, originalWidth, originalHeight });
        return;
      }

      const canvas = document.createElement('canvas');
      canvas.width = size.width;
      canvas.height = size.height;
      const context = canvas.getContext('2d', { alpha: true });
      if (!context) {
        resolve({ dataUrl, originalWidth, originalHeight });
        return;
      }

      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = 'medium';
      context.drawImage(image, 0, 0, size.width, size.height);
      const preview = canvasToDataUrl(canvas);
      resolve({
        ...preview,
        width: size.width,
        height: size.height,
        originalWidth,
        originalHeight,
      });
    };
    image.onerror = () => resolve({ dataUrl });
    image.src = dataUrl;
  });
}

export async function ensureImageAssetPreview(asset: ImageAssetRecord): Promise<ImageAssetRecord> {
  if (asset.thumbnailDataUrl && asset.thumbnailWidth && asset.thumbnailHeight) {
    return asset;
  }

  try {
    const preview = await createImagePreviewDataUrl(asset.dataUrl);
    return {
      ...asset,
      width: asset.width ?? preview.originalWidth,
      height: asset.height ?? preview.originalHeight,
      thumbnailDataUrl: preview.dataUrl,
      thumbnailWidth: preview.width ?? preview.originalWidth ?? asset.width,
      thumbnailHeight: preview.height ?? preview.originalHeight ?? asset.height,
      thumbnailGeneratedAt: new Date().toISOString(),
      thumbnailMimeType: preview.mimeType ?? 'image/webp',
    };
  } catch {
    return asset;
  }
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

function thumbnailRecordFromAsset(record: ImageAssetRecord): ImageAssetRecord | undefined {
  if (!record.thumbnailDataUrl) {
    return undefined;
  }

  return {
    ...record,
    mimeType: record.thumbnailMimeType ?? 'image/webp',
    dataUrl: record.thumbnailDataUrl,
  };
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
  const recordWithPreview = await ensureImageAssetPreview(record);
  return openAssetDb().then(
    (db) =>
      new Promise<void>((resolve, reject) => {
        const transaction = db.transaction([STORE_NAME, THUMBNAIL_STORE_NAME], 'readwrite');
        const assetStore = transaction.objectStore(STORE_NAME);
        const thumbnailStore = transaction.objectStore(THUMBNAIL_STORE_NAME);
        const thumbnailRecord = thumbnailRecordFromAsset(recordWithPreview);

        transaction.oncomplete = () => {
          db.close();
          resolve();
        };
        transaction.onerror = () => {
          db.close();
          reject(transaction.error);
        };

        assetStore.put(recordWithPreview);
        if (thumbnailRecord) {
          thumbnailStore.put(thumbnailRecord);
        }
      }),
  );
}

export async function getImageAssetThumbnail(id?: string) {
  if (!id) {
    return undefined;
  }

  const thumbnail = await createTransaction<ImageAssetRecord | undefined>('readonly', (store, resolve, reject) => {
    const request = store.get(id);
    request.onsuccess = () => resolve(request.result as ImageAssetRecord | undefined);
    request.onerror = () => reject(request.error);
  }, THUMBNAIL_STORE_NAME);

  if (thumbnail) {
    return thumbnail;
  }

  const asset = await getImageAsset(id);
  if (!asset) {
    return undefined;
  }

  const assetWithPreview = await ensureImageAssetPreview(asset);
  if (
    assetWithPreview.thumbnailDataUrl &&
    (
      assetWithPreview.thumbnailDataUrl !== asset.thumbnailDataUrl ||
      assetWithPreview.thumbnailGeneratedAt !== asset.thumbnailGeneratedAt
    )
  ) {
    await saveImageAsset(assetWithPreview);
  }
  return thumbnailRecordFromAsset(assetWithPreview) ?? assetWithPreview;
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

export async function deleteImageAsset(id?: string) {
  if (!id) {
    return;
  }

  return openAssetDb().then(
    (db) =>
      new Promise<void>((resolve, reject) => {
        const transaction = db.transaction([STORE_NAME, THUMBNAIL_STORE_NAME], 'readwrite');
        transaction.objectStore(STORE_NAME).delete(id);
        transaction.objectStore(THUMBNAIL_STORE_NAME).delete(id);
        transaction.oncomplete = () => {
          db.close();
          resolve();
        };
        transaction.onerror = () => {
          db.close();
          reject(transaction.error);
        };
      }),
  );
}

export async function deleteImageAssets(ids: Array<string | undefined>) {
  await Promise.all(ids.filter(Boolean).map((id) => deleteImageAsset(id)));
}
