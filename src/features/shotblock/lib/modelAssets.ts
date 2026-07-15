/**
 * Local model asset library (libtv 云端资产库 replacement, no backend):
 * user-imported .glb files persisted in IndexedDB, parsed on demand and
 * cached per asset. Projects reference assets by id; a missing asset
 * degrades to the placeholder box in the viewport.
 */

import { Box3, Group, LoadingManager, Vector3 } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { builtinModelFor, builtinModelUrl } from './builtinLibrary';
import { makeId } from './ids';

/** 1×1 transparent png — stand-in for any non-embedded GLB resource. */
const SAFE_PIXEL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

const DB_NAME = 'shotblock-assets';
const STORE = 'models';
export const MAX_GLB_BYTES = 30 * 1024 * 1024;

export interface AssetMeta {
  id: string;
  name: string;
  sizeKB: number;
  addedAt: number;
}

interface AssetRecord extends AssetMeta {
  bytes: ArrayBuffer;
}

export interface LoadedModel {
  scene: Group;
  /** natural bounding-box size in model units */
  size: Vector3;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) {
        req.result.createObjectStore(STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB unavailable'));
  });
}

async function withStore<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = run(tx.objectStore(STORE));
      const fail = () => reject(tx.error ?? req.error ?? new Error('asset store error'));
      if (mode === 'readwrite') {
        // a put can "succeed" and the transaction still abort at commit
        // (quota) — only report success once the transaction completes
        tx.oncomplete = () => resolve(req.result);
        tx.onabort = fail;
        tx.onerror = fail;
      } else {
        req.onsuccess = () => resolve(req.result);
        req.onerror = fail;
      }
    });
  } finally {
    db.close();
  }
}

export async function listAssets(): Promise<AssetMeta[]> {
  const all = await withStore<AssetRecord[]>('readonly', (s) => s.getAll() as IDBRequest<AssetRecord[]>);
  return all
    .map(({ id, name, sizeKB, addedAt }) => ({ id, name, sizeKB, addedAt }))
    .sort((a, b) => b.addedAt - a.addedAt);
}

export async function deleteAsset(id: string): Promise<void> {
  await withStore('readwrite', (s) => s.delete(id));
  modelCache.delete(id);
}

/** GLB magic: ascii "glTF" little-endian at byte 0. */
export function isGlb(bytes: ArrayBuffer): boolean {
  return bytes.byteLength > 12 && new DataView(bytes).getUint32(0, true) === 0x46546c67;
}

function parseGlb(bytes: ArrayBuffer): Promise<LoadedModel> {
  return new Promise((resolve, reject) => {
    // a poisoned GLB can reference external URIs (tracking beacons) — only
    // embedded data:/blob: resources may resolve; anything else gets a pixel
    const manager = new LoadingManager();
    manager.setURLModifier((url) =>
      url.startsWith('data:') || url.startsWith('blob:') ? url : SAFE_PIXEL,
    );
    new GLTFLoader(manager).parse(
      bytes,
      '',
      (gltf) => {
        const size = new Box3().setFromObject(gltf.scene).getSize(new Vector3());
        resolve({ scene: gltf.scene, size });
      },
      (err) => reject(err instanceof Error ? err : new Error('failed to parse GLB')),
    );
  });
}

const modelCache = new Map<string, Promise<LoadedModel | null>>();

async function fetchBytes(id: string): Promise<ArrayBuffer | null> {
  const builtin = builtinModelFor(id);
  if (builtin) {
    const res = await fetch(builtinModelUrl(builtin));
    if (!res.ok) throw new Error(`builtin model ${builtin.id}: HTTP ${res.status}`);
    return res.arrayBuffer();
  }
  const rec = await withStore<AssetRecord | undefined>(
    'readonly',
    (s) => s.get(id) as IDBRequest<AssetRecord | undefined>,
  );
  return rec?.bytes ?? null;
}

/** Parsed model for an asset id (`builtin:` or IndexedDB); null when gone/unparsable. */
export function loadModel(id: string): Promise<LoadedModel | null> {
  let entry = modelCache.get(id);
  if (!entry) {
    entry = fetchBytes(id)
      .then((bytes) => (bytes ? parseGlb(bytes) : null))
      .catch(() => {
        // transient failure (IndexedDB / network) — drop so a later render retries
        modelCache.delete(id);
        return null;
      });
    modelCache.set(id, entry);
  }
  return entry;
}

/**
 * Validates, measures, and persists an uploaded .glb. Throws with a
 * user-facing message on invalid input. Asks for storage persistence
 * (best effort) so Safari is less likely to evict the library.
 */
export async function importGlbFile(file: File): Promise<{ meta: AssetMeta; size: Vector3 }> {
  if (file.size > MAX_GLB_BYTES) {
    throw new Error(`"${file.name}" is over the ${Math.round(MAX_GLB_BYTES / 1024 / 1024)}MB limit`);
  }
  const bytes = await file.arrayBuffer();
  if (!isGlb(bytes)) {
    throw new Error(`"${file.name}" is not a binary glTF (.glb) file`);
  }
  const model = await parseGlb(bytes);

  const meta: AssetMeta = {
    id: makeId('asset'),
    name: file.name.replace(/\.glb$/i, ''),
    sizeKB: Math.round(file.size / 1024),
    addedAt: Date.now(),
  };
  await withStore('readwrite', (s) => s.put({ ...meta, bytes } satisfies AssetRecord));
  modelCache.set(meta.id, Promise.resolve(model));
  void navigator.storage?.persist?.().catch(() => undefined);
  return { meta, size: model.size };
}
