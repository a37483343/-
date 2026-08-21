import type { CanvasGenerationHistoryItem } from '../types';

const DB_NAME = 'dark-ai-image-operations-history';
const DB_VERSION = 1;
const STORE_NAME = 'projects';

interface ImageOperationsHistoryRecord {
  projectId: string;
  history: CanvasGenerationHistoryItem[];
  updatedAt: string;
}

function openHistoryDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'projectId' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function isHistoryItem(value: unknown): value is CanvasGenerationHistoryItem {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const item = value as Partial<CanvasGenerationHistoryItem>;
  return Boolean(
    typeof item.id === 'string' && item.id.trim()
      && typeof item.assetId === 'string' && item.assetId.trim(),
  );
}

function normalizeHistory(history: unknown) {
  if (!Array.isArray(history)) return [];
  return history.filter(isHistoryItem).map((item) => ({
    ...item,
    status: item.status === 'error' ? 'error' as const : 'success' as const,
  }));
}

export function mergeImageOperationsHistory(
  current: CanvasGenerationHistoryItem[],
  archived: CanvasGenerationHistoryItem[],
) {
  const merged = new Map<string, CanvasGenerationHistoryItem>();
  current.forEach((item) => merged.set(item.id, item));
  archived.forEach((item) => {
    if (!merged.has(item.id)) merged.set(item.id, item);
  });
  return Array.from(merged.values());
}

export async function readImageOperationsHistory(projectId: string) {
  const db = await openHistoryDb();
  return new Promise<CanvasGenerationHistoryItem[]>((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, 'readonly');
    const request = transaction.objectStore(STORE_NAME).get(projectId);
    let history: CanvasGenerationHistoryItem[] = [];
    request.onsuccess = () => {
      const record = request.result as ImageOperationsHistoryRecord | undefined;
      history = record?.projectId === projectId ? normalizeHistory(record.history) : [];
    };
    request.onerror = () => reject(request.error);
    transaction.oncomplete = () => {
      db.close();
      resolve(history);
    };
    transaction.onerror = () => {
      db.close();
      reject(transaction.error);
    };
  });
}

export async function replaceImageOperationsHistory(
  projectId: string,
  history: CanvasGenerationHistoryItem[],
) {
  const db = await openHistoryDb();
  return new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, 'readwrite');
    const request = transaction.objectStore(STORE_NAME).put({
      projectId,
      history: normalizeHistory(history),
      updatedAt: new Date().toISOString(),
    } satisfies ImageOperationsHistoryRecord);
    request.onerror = () => reject(request.error);
    transaction.oncomplete = () => {
      db.close();
      resolve();
    };
    transaction.onerror = () => {
      db.close();
      reject(transaction.error);
    };
  });
}

export async function appendImageOperationsHistory(
  projectId: string,
  history: CanvasGenerationHistoryItem[],
) {
  if (!history.length) return;
  const db = await openHistoryDb();
  return new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, 'readwrite');
    const store = transaction.objectStore(STORE_NAME);
    const readRequest = store.get(projectId);
    readRequest.onerror = () => reject(readRequest.error);
    readRequest.onsuccess = () => {
      const current = normalizeHistory((readRequest.result as ImageOperationsHistoryRecord | undefined)?.history);
      const writeRequest = store.put({
        projectId,
        history: mergeImageOperationsHistory(normalizeHistory(history), current),
        updatedAt: new Date().toISOString(),
      } satisfies ImageOperationsHistoryRecord);
      writeRequest.onerror = () => reject(writeRequest.error);
    };
    transaction.oncomplete = () => {
      db.close();
      resolve();
    };
    transaction.onerror = () => {
      db.close();
      reject(transaction.error);
    };
  });
}

export async function deleteImageOperationsHistory(projectId: string) {
  const db = await openHistoryDb();
  return new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, 'readwrite');
    const request = transaction.objectStore(STORE_NAME).delete(projectId);
    request.onerror = () => reject(request.error);
    transaction.oncomplete = () => {
      db.close();
      resolve();
    };
    transaction.onerror = () => {
      db.close();
      reject(transaction.error);
    };
  });
}
