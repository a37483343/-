const IMAGE_SKILL_AUTHORING_DB_NAME = 'canvas-image-skill-authoring';
const IMAGE_SKILL_AUTHORING_DB_VERSION = 1;
const IMAGE_SKILL_AUTHORING_STORE_NAME = 'state';
const IMAGE_SKILL_AUTHORING_STATE_KEY = 'current';

function openImageSkillAuthoringDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable.'));
      return;
    }
    const request = indexedDB.open(
      IMAGE_SKILL_AUTHORING_DB_NAME,
      IMAGE_SKILL_AUTHORING_DB_VERSION,
    );
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(IMAGE_SKILL_AUTHORING_STORE_NAME)) {
        request.result.createObjectStore(IMAGE_SKILL_AUTHORING_STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Could not open Skill storage.'));
  });
}

export async function readImageSkillAuthoringIndexedDbState() {
  let database: IDBDatabase | undefined;
  try {
    database = await openImageSkillAuthoringDatabase();
    return await new Promise<unknown>((resolve, reject) => {
      const transaction = database!.transaction(IMAGE_SKILL_AUTHORING_STORE_NAME, 'readonly');
      const request = transaction.objectStore(IMAGE_SKILL_AUTHORING_STORE_NAME)
        .get(IMAGE_SKILL_AUTHORING_STATE_KEY);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('Could not read Skill storage.'));
    });
  } catch {
    return undefined;
  } finally {
    database?.close();
  }
}

export async function writeImageSkillAuthoringIndexedDbState(value: unknown) {
  let database: IDBDatabase | undefined;
  try {
    database = await openImageSkillAuthoringDatabase();
    await new Promise<void>((resolve, reject) => {
      const transaction = database!.transaction(IMAGE_SKILL_AUTHORING_STORE_NAME, 'readwrite');
      transaction.objectStore(IMAGE_SKILL_AUTHORING_STORE_NAME)
        .put(value, IMAGE_SKILL_AUTHORING_STATE_KEY);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error('Could not write Skill storage.'));
      transaction.onabort = () => reject(transaction.error ?? new Error('Skill storage write was aborted.'));
    });
    return true;
  } catch {
    return false;
  } finally {
    database?.close();
  }
}
