const DB_NAME = 'dark-ai-knowledge-vector-index';
const DB_VERSION = 1;
const STORE_NAME = 'chunks';
const PROJECT_INDEX = 'projectKey';
const RECORD_INDEX = 'recordKey';
const GLOBAL_PROJECT_KEY = '__global__';

export interface KnowledgeVectorChunkRecord {
  id: string;
  projectKey: string;
  recordKey: string;
  projectId?: string;
  knowledgeId: string;
  chunkIndex: number;
  title: string;
  content: string;
  sourceHash: string;
  embeddingProviderId: string;
  embeddingModel: string;
  embedding: number[];
  updatedAt: string;
}

function vectorProjectKey(projectId?: string) {
  return projectId?.trim() || GLOBAL_PROJECT_KEY;
}

function vectorRecordKey(projectId: string | undefined, knowledgeId: string) {
  return `${vectorProjectKey(projectId)}:${knowledgeId}`;
}

export function createKnowledgeVectorChunkId(
  projectId: string | undefined,
  knowledgeId: string,
  chunkIndex: number,
) {
  return `${vectorRecordKey(projectId, knowledgeId)}:${chunkIndex}`;
}

function openVectorDb(): Promise<IDBDatabase> {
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
      if (store && !store.indexNames.contains(RECORD_INDEX)) {
        store.createIndex(RECORD_INDEX, RECORD_INDEX, { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function withVectorStore<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore, setResult: (value: T) => void, reject: (reason?: unknown) => void) => void,
) {
  return openVectorDb().then((db) => new Promise<T>((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, mode);
    const store = transaction.objectStore(STORE_NAME);
    let result: T;

    transaction.oncomplete = () => {
      db.close();
      resolve(result);
    };
    transaction.onerror = () => {
      db.close();
      reject(transaction.error);
    };
    transaction.onabort = () => {
      db.close();
      reject(transaction.error);
    };

    run(store, (value) => {
      result = value;
    }, reject);
  }));
}

export async function listKnowledgeVectorChunks(projectId?: string) {
  return withVectorStore<KnowledgeVectorChunkRecord[]>('readonly', (store, setResult, reject) => {
    const request = store.index(PROJECT_INDEX).getAll(vectorProjectKey(projectId));
    request.onsuccess = () => setResult(request.result as KnowledgeVectorChunkRecord[]);
    request.onerror = () => reject(request.error);
  });
}

export async function putKnowledgeVectorChunks(records: KnowledgeVectorChunkRecord[]) {
  if (!records.length) {
    return;
  }

  await withVectorStore<void>('readwrite', (store, setResult, reject) => {
    records.forEach((record) => {
      const request = store.put(record);
      request.onerror = () => reject(request.error);
    });
    setResult();
  });
}

export async function deleteKnowledgeVectorChunks(projectId: string | undefined, knowledgeId: string) {
  await withVectorStore<void>('readwrite', (store, setResult, reject) => {
    const request = store.index(RECORD_INDEX).getAllKeys(vectorRecordKey(projectId, knowledgeId));
    request.onsuccess = () => {
      request.result.forEach((key) => {
        const deleteRequest = store.delete(key);
        deleteRequest.onerror = () => reject(deleteRequest.error);
      });
      setResult();
    };
    request.onerror = () => reject(request.error);
  });
}

export async function replaceKnowledgeVectorChunks(
  projectId: string | undefined,
  knowledgeId: string,
  records: KnowledgeVectorChunkRecord[],
) {
  await deleteKnowledgeVectorChunks(projectId, knowledgeId);
  await putKnowledgeVectorChunks(records);
}

export async function clearKnowledgeVectorProject(projectId?: string) {
  const records = await listKnowledgeVectorChunks(projectId);
  await withVectorStore<void>('readwrite', (store, setResult, reject) => {
    records.forEach((record) => {
      const request = store.delete(record.id);
      request.onerror = () => reject(request.error);
    });
    setResult();
  });
}

export function vectorChunkRecordKey(projectId: string | undefined, knowledgeId: string) {
  return vectorRecordKey(projectId, knowledgeId);
}

export function vectorChunkProjectKey(projectId?: string) {
  return vectorProjectKey(projectId);
}
