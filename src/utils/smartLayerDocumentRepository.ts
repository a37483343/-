import type { SmartLayerDocument } from '../canvas/features/smart-layer/domain/smartLayerTypes';

const DB_NAME = 'dark-ai-smart-layer-documents';
const DB_VERSION = 1;
const STORE_NAME = 'documents';
const PROJECT_INDEX = 'projectId';

function openSmartLayerDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      const store = db.objectStoreNames.contains(STORE_NAME)
        ? request.transaction?.objectStore(STORE_NAME)
        : db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      if (store && !store.indexNames.contains(PROJECT_INDEX)) {
        store.createIndex(PROJECT_INDEX, PROJECT_INDEX, { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function withSmartLayerStore<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore, resolve: (value: T) => void, reject: (reason?: unknown) => void) => void,
) {
  return openSmartLayerDb().then((db) => new Promise<T>((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, mode);
    const store = transaction.objectStore(STORE_NAME);
    transaction.oncomplete = () => db.close();
    transaction.onerror = () => {
      db.close();
      reject(transaction.error);
    };
    run(store, resolve, reject);
  }));
}

export function saveSmartLayerDocument(document: SmartLayerDocument) {
  return withSmartLayerStore<void>('readwrite', (store, resolve, reject) => {
    const request = store.put(document);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

export function getSmartLayerDocument(id?: string) {
  if (!id) {
    return Promise.resolve(undefined);
  }
  return withSmartLayerStore<SmartLayerDocument | undefined>('readonly', (store, resolve, reject) => {
    const request = store.get(id);
    request.onsuccess = () => resolve(request.result as SmartLayerDocument | undefined);
    request.onerror = () => reject(request.error);
  });
}

export function listSmartLayerDocumentsForProject(projectId: string) {
  return withSmartLayerStore<SmartLayerDocument[]>('readonly', (store, resolve, reject) => {
    const request = store.index(PROJECT_INDEX).getAll(projectId);
    request.onsuccess = () => resolve(request.result as SmartLayerDocument[]);
    request.onerror = () => reject(request.error);
  });
}

export function deleteSmartLayerDocument(id?: string) {
  if (!id) {
    return Promise.resolve();
  }
  return withSmartLayerStore<void>('readwrite', (store, resolve, reject) => {
    const request = store.delete(id);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

export async function deleteSmartLayerDocumentsForProject(projectId: string) {
  const documents = await listSmartLayerDocumentsForProject(projectId);
  await Promise.all(documents.map((document) => deleteSmartLayerDocument(document.id)));
  return documents;
}

export interface SmartLayerDocumentRepository {
  save: typeof saveSmartLayerDocument;
  get: typeof getSmartLayerDocument;
  listForProject: typeof listSmartLayerDocumentsForProject;
  delete: typeof deleteSmartLayerDocument;
  deleteForProject: typeof deleteSmartLayerDocumentsForProject;
}

export const smartLayerDocumentRepository: SmartLayerDocumentRepository = {
  save: saveSmartLayerDocument,
  get: getSmartLayerDocument,
  listForProject: listSmartLayerDocumentsForProject,
  delete: deleteSmartLayerDocument,
  deleteForProject: deleteSmartLayerDocumentsForProject,
};

