import type { CanvasGenerationConfig } from '../types';
import type { ImageGenerationSize } from '../services/llm';
import type { ImageAssetRecord } from './assetRepository';

const DB_NAME = 'dark-ai-generated-history';
const DB_VERSION = 1;
const STORE_NAME = 'items';

export const GENERATED_HISTORY_UPDATED_EVENT = 'generated-history-updated';

export type GeneratedHistoryMediaType = 'image' | 'video' | 'audio';

export interface GeneratedHistoryItem {
  id: string;
  type: GeneratedHistoryMediaType;
  title: string;
  dataUrl: string;
  mimeType: string;
  thumbnailDataUrl?: string;
  thumbnailWidth?: number;
  thumbnailHeight?: number;
  width?: number;
  height?: number;
  prompt?: string;
  providerLabel?: string;
  model?: string;
  aspectRatio?: CanvasGenerationConfig['aspectRatio'];
  imageSize?: ImageGenerationSize;
  sourceNodeId?: string;
  sourceNodeTitle?: string;
  createdAt: string;
}

interface GeneratedHistoryImageMetadata {
  title?: string;
  prompt?: string;
  providerLabel?: string;
  model?: string;
  aspectRatio?: CanvasGenerationConfig['aspectRatio'];
  imageSize?: ImageGenerationSize;
  sourceNodeId?: string;
  sourceNodeTitle?: string;
}

function openGeneratedHistoryDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('type', 'type', { unique: false });
        store.createIndex('createdAt', 'createdAt', { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function createGeneratedHistoryTransaction<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore, resolve: (value: T) => void, reject: (reason?: unknown) => void) => void,
) {
  return openGeneratedHistoryDb().then(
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

function notifyGeneratedHistoryUpdated() {
  if (typeof window === 'undefined') {
    return;
  }
  window.dispatchEvent(new CustomEvent(GENERATED_HISTORY_UPDATED_EVENT));
}

export function subscribeGeneratedHistoryUpdates(callback: () => void) {
  if (typeof window === 'undefined') {
    return () => undefined;
  }
  window.addEventListener(GENERATED_HISTORY_UPDATED_EVENT, callback);
  return () => window.removeEventListener(GENERATED_HISTORY_UPDATED_EVENT, callback);
}

export function createGeneratedHistoryId(prefix = 'history') {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function assetTitle(asset: ImageAssetRecord, fallback = '生成图片') {
  return asset.name.replace(/\.[^.]+$/, '') || fallback;
}

export function generatedHistoryItemFromImageAsset(
  asset: ImageAssetRecord,
  metadata: GeneratedHistoryImageMetadata = {},
): GeneratedHistoryItem {
  return {
    id: createGeneratedHistoryId('image-history'),
    type: 'image',
    title: metadata.title || assetTitle(asset),
    dataUrl: asset.dataUrl,
    mimeType: asset.mimeType,
    thumbnailDataUrl: asset.thumbnailDataUrl ?? asset.previewDataUrl,
    thumbnailWidth: asset.thumbnailWidth ?? asset.previewWidth,
    thumbnailHeight: asset.thumbnailHeight ?? asset.previewHeight,
    width: asset.width,
    height: asset.height,
    prompt: metadata.prompt,
    providerLabel: metadata.providerLabel,
    model: metadata.model,
    aspectRatio: metadata.aspectRatio,
    imageSize: metadata.imageSize,
    sourceNodeId: metadata.sourceNodeId,
    sourceNodeTitle: metadata.sourceNodeTitle,
    createdAt: asset.createdAt,
  };
}

export async function saveGeneratedHistoryItems(items: GeneratedHistoryItem[]) {
  if (!items.length) {
    return;
  }

  await createGeneratedHistoryTransaction<void>('readwrite', (store, resolve, reject) => {
    let completed = 0;
    const finishOne = () => {
      completed += 1;
      if (completed === items.length) {
        resolve();
      }
    };

    items.forEach((item) => {
      const request = store.put(item);
      request.onsuccess = finishOne;
      request.onerror = () => reject(request.error);
    });
  });
  notifyGeneratedHistoryUpdated();
}

export async function saveGeneratedImageHistoryFromAssets(
  assets: ImageAssetRecord[],
  metadata: GeneratedHistoryImageMetadata = {},
) {
  await saveGeneratedHistoryItems(
    assets.map((asset, index) => generatedHistoryItemFromImageAsset(asset, {
      ...metadata,
      title: metadata.title
        ? assets.length > 1
          ? `${metadata.title} ${index + 1}`
          : metadata.title
        : assetTitle(asset),
    })),
  );
}

export async function listGeneratedHistoryItems(type?: GeneratedHistoryMediaType) {
  const items = await createGeneratedHistoryTransaction<GeneratedHistoryItem[]>('readonly', (store, resolve, reject) => {
    const request = store.getAll();
    request.onsuccess = () => resolve(request.result as GeneratedHistoryItem[]);
    request.onerror = () => reject(request.error);
  });

  return items
    .filter((item) => !type || item.type === type)
    .sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt));
}

export async function deleteGeneratedHistoryItem(id: string) {
  await createGeneratedHistoryTransaction<void>('readwrite', (store, resolve, reject) => {
    const request = store.delete(id);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
  notifyGeneratedHistoryUpdated();
}
