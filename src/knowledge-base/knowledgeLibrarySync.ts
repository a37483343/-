import { importKnowledge, listKnowledge } from './knowledgeStore';
import type { KnowledgeBaseState, KnowledgeRecord } from './types';

const SNAPSHOT_KIND = 'dark-ai-knowledge-base-snapshot';
const SNAPSHOT_VERSION = 1;
const LIBRARY_DB_NAME = 'dark-ai-knowledge-library-handles';
const LIBRARY_DB_VERSION = 1;
const LIBRARY_STORE_NAME = 'bindings';
const GLOBAL_PROJECT_KEY = '__global__';
const DIRECTORY_PICKER_ID_PREFIX = 'kb-';
const DIRECTORY_PICKER_ID_MAX_LENGTH = 32;

type FilePermissionMode = 'read' | 'readwrite';
type FilePermissionState = 'granted' | 'denied' | 'prompt';

interface LocalWritableFileStream {
  write: (data: Blob | string) => Promise<void>;
  close: () => Promise<void>;
}

interface LocalFileHandle {
  kind: 'file';
  name: string;
  createWritable: () => Promise<LocalWritableFileStream>;
}

interface LocalDirectoryHandle {
  kind: 'directory';
  name: string;
  queryPermission?: (descriptor?: { mode?: FilePermissionMode }) => Promise<FilePermissionState>;
  requestPermission?: (descriptor?: { mode?: FilePermissionMode }) => Promise<FilePermissionState>;
  getDirectoryHandle: (name: string, options?: { create?: boolean }) => Promise<LocalDirectoryHandle>;
  getFileHandle: (name: string, options?: { create?: boolean }) => Promise<LocalFileHandle>;
  removeEntry?: (name: string, options?: { recursive?: boolean }) => Promise<void>;
}

interface LocalWindowWithFilePicker extends Window {
  showDirectoryPicker?: (options?: { id?: string; mode?: FilePermissionMode }) => Promise<LocalDirectoryHandle>;
}

interface StoredLibraryBinding {
  projectKey: string;
  handle: LocalDirectoryHandle;
  updatedAt: string;
}

interface KnowledgeRecordsManifest {
  kind: 'dark-ai-knowledge-records-manifest';
  version: 1;
  updatedAt: string;
  files: Array<{ knowledgeId: string; fileName: string }>;
}

export interface KnowledgeBaseSnapshot {
  kind: typeof SNAPSHOT_KIND;
  version: typeof SNAPSHOT_VERSION;
  projectId?: string;
  exportedAt: string;
  recordCount: number;
  records: KnowledgeRecord[];
}

export interface KnowledgeLibraryBindingStatus {
  supported: boolean;
  bound: boolean;
  directoryName?: string;
  permission?: FilePermissionState;
  error?: string;
}

export interface KnowledgeLibrarySaveResult {
  saved: boolean;
  skipped?: boolean;
  directoryName?: string;
  recordCount: number;
  savedAt: string;
  error?: string;
}

function projectKey(projectId?: string) {
  return projectId?.trim() || GLOBAL_PROJECT_KEY;
}

function shortHash(value: string) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function directoryPickerId(projectId?: string) {
  const id = `${DIRECTORY_PICKER_ID_PREFIX}${shortHash(projectKey(projectId))}`;
  return id.slice(0, DIRECTORY_PICKER_ID_MAX_LENGTH);
}

function openLibraryDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(LIBRARY_DB_NAME, LIBRARY_DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(LIBRARY_STORE_NAME)) {
        db.createObjectStore(LIBRARY_STORE_NAME, { keyPath: 'projectKey' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function withLibraryStore<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore, setResult: (value: T) => void, reject: (reason?: unknown) => void) => void,
) {
  return openLibraryDb().then((db) => new Promise<T>((resolve, reject) => {
    const transaction = db.transaction(LIBRARY_STORE_NAME, mode);
    const store = transaction.objectStore(LIBRARY_STORE_NAME);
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

function filePickerWindow() {
  return window as LocalWindowWithFilePicker;
}

function canUseFileSystemAccess() {
  return typeof window !== 'undefined' && typeof filePickerWindow().showDirectoryPicker === 'function';
}

async function readBinding(projectId?: string) {
  if (!canUseFileSystemAccess()) {
    return undefined;
  }
  return withLibraryStore<StoredLibraryBinding | undefined>('readonly', (store, setResult, reject) => {
    const request = store.get(projectKey(projectId));
    request.onsuccess = () => setResult(request.result as StoredLibraryBinding | undefined);
    request.onerror = () => reject(request.error);
  });
}

async function writeBinding(projectId: string | undefined, handle: LocalDirectoryHandle) {
  await withLibraryStore<void>('readwrite', (store, setResult, reject) => {
    const request = store.put({
      projectKey: projectKey(projectId),
      handle,
      updatedAt: new Date().toISOString(),
    } satisfies StoredLibraryBinding);
    request.onsuccess = () => setResult();
    request.onerror = () => reject(request.error);
  });
}

async function queryPermission(handle: LocalDirectoryHandle, mode: FilePermissionMode) {
  if (!handle.queryPermission) {
    return 'granted' as FilePermissionState;
  }
  return handle.queryPermission({ mode });
}

async function requestPermission(handle: LocalDirectoryHandle, mode: FilePermissionMode) {
  if (!handle.requestPermission) {
    return 'granted' as FilePermissionState;
  }
  return handle.requestPermission({ mode });
}

async function ensurePermission(handle: LocalDirectoryHandle, mode: FilePermissionMode, request = false) {
  const current = await queryPermission(handle, mode);
  if (current === 'granted') {
    return current;
  }
  return request ? requestPermission(handle, mode) : current;
}

async function writeTextFile(directory: LocalDirectoryHandle, fileName: string, content: string) {
  const file = await directory.getFileHandle(fileName, { create: true });
  const writable = await file.createWritable();
  await writable.write(content);
  await writable.close();
}

async function readTextFile(file: File) {
  return file.text();
}

function createKnowledgeSnapshot(projectId?: string): KnowledgeBaseSnapshot {
  const records = listKnowledge(projectId);
  return {
    kind: SNAPSHOT_KIND,
    version: SNAPSHOT_VERSION,
    projectId,
    exportedAt: new Date().toISOString(),
    recordCount: records.length,
    records,
  };
}

function downloadTextFile(fileName: string, content: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function safeDateStamp(value = new Date()) {
  return value.toISOString().slice(0, 19).replace(/[:T]/g, '-');
}

function safeFileName(value: string, fallback = 'knowledge') {
  const clean = value
    .normalize('NFKC')
    .replace(/[<>:"/\\|?*\x00-\x1f]+/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);
  return clean || fallback;
}

function markdownEscape(value: string) {
  return value.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

function recordMarkdown(record: KnowledgeRecord) {
  return [
    '---',
    `id: ${record.id}`,
    `type: ${record.type}`,
    `scope: ${record.metadata?.scope ?? 'project'}`,
    `tags: ${JSON.stringify(record.tags)}`,
    `createdAt: ${record.createdAt}`,
    `updatedAt: ${record.updatedAt}`,
    '---',
    '',
    `# ${record.title}`,
    '',
    record.summary ? `> ${record.summary}` : '',
    '',
    markdownEscape(record.content),
    '',
  ].filter((line) => line !== undefined).join('\n');
}

function recordFileName(record: KnowledgeRecord) {
  const domain = record.tags.find((tag) => tag.startsWith('domain:'))?.replace('domain:', '') ?? 'unclassified';
  return `${domain}__${safeFileName(record.id)}__${safeFileName(record.title)}.md`;
}

function parseSnapshot(value: unknown): KnowledgeBaseSnapshot {
  const candidate = value as Partial<KnowledgeBaseSnapshot> & { records?: unknown };
  const records = Array.isArray(candidate.records) ? candidate.records : Array.isArray(value) ? value : undefined;
  if (!records) {
    throw new Error('文件不是有效的知识库 JSON。');
  }
  return {
    kind: SNAPSHOT_KIND,
    version: SNAPSHOT_VERSION,
    projectId: typeof candidate.projectId === 'string' ? candidate.projectId : undefined,
    exportedAt: typeof candidate.exportedAt === 'string' ? candidate.exportedAt : new Date().toISOString(),
    recordCount: records.length,
    records: records
      .map((record) => record as Partial<KnowledgeRecord>)
      .filter((record) => typeof record.title === 'string' && typeof record.content === 'string')
      .map((record) => ({
        id: typeof record.id === 'string' ? record.id : '',
        type: record.type ?? 'custom',
        title: record.title ?? '',
        content: record.content ?? '',
        tags: Array.isArray(record.tags) ? record.tags.filter((tag): tag is string => typeof tag === 'string') : [],
        summary: typeof record.summary === 'string' ? record.summary : '',
        relatedNodeIds: Array.isArray(record.relatedNodeIds)
          ? record.relatedNodeIds.filter((id): id is string => typeof id === 'string')
          : [],
        createdAt: typeof record.createdAt === 'string' ? record.createdAt : new Date().toISOString(),
        updatedAt: typeof record.updatedAt === 'string' ? record.updatedAt : new Date().toISOString(),
        metadata: record.metadata,
      })),
  };
}

async function readPreviousManifest(knowledgeDirectory: LocalDirectoryHandle): Promise<KnowledgeRecordsManifest | undefined> {
  try {
    const file = await knowledgeDirectory.getFileHandle('records-manifest.json');
    const readable = await (file as unknown as { getFile: () => Promise<File> }).getFile();
    const parsed = JSON.parse(await readable.text()) as KnowledgeRecordsManifest;
    return parsed.kind === 'dark-ai-knowledge-records-manifest' ? parsed : undefined;
  } catch {
    return undefined;
  }
}

async function removeStaleRecordFiles(
  recordsDirectory: LocalDirectoryHandle,
  previousManifest: KnowledgeRecordsManifest | undefined,
  nextFileNames: Set<string>,
) {
  if (!previousManifest || !recordsDirectory.removeEntry) {
    return;
  }
  await Promise.all(previousManifest.files
    .filter((item) => !nextFileNames.has(item.fileName))
    .map(async (item) => {
      try {
        await recordsDirectory.removeEntry?.(item.fileName);
      } catch {
        // Stale generated files should not block saving the current library.
      }
    }));
}

async function writeSnapshotToDirectory(projectId: string | undefined, root: LocalDirectoryHandle) {
  const snapshot = createKnowledgeSnapshot(projectId);
  const updatedAt = new Date().toISOString();
  const knowledgeDirectory = await root.getDirectoryHandle('knowledge', { create: true });
  const recordsDirectory = await knowledgeDirectory.getDirectoryHandle('records', { create: true });
  const vectorDirectory = await knowledgeDirectory.getDirectoryHandle('vector', { create: true });
  const previousManifest = await readPreviousManifest(knowledgeDirectory);

  await writeTextFile(knowledgeDirectory, 'knowledge-base.json', `${JSON.stringify(snapshot, null, 2)}\n`);
  await writeTextFile(knowledgeDirectory, 'project.json', `${JSON.stringify({
    projectId,
    updatedAt,
    recordCount: snapshot.records.length,
  }, null, 2)}\n`);
  await writeTextFile(vectorDirectory, 'vector-manifest.json', `${JSON.stringify({
    kind: 'dark-ai-knowledge-vector-manifest',
    version: 1,
    updatedAt,
    note: '向量索引保存在浏览器 IndexedDB 中，可由 knowledge-base.json 重新生成。',
  }, null, 2)}\n`);

  const files = snapshot.records.map((record) => ({
    knowledgeId: record.id,
    fileName: recordFileName(record),
  }));
  const nextFileNames = new Set(files.map((item) => item.fileName));
  await removeStaleRecordFiles(recordsDirectory, previousManifest, nextFileNames);
  await Promise.all(snapshot.records.map((record) => (
    writeTextFile(recordsDirectory, recordFileName(record), recordMarkdown(record))
  )));
  await writeTextFile(knowledgeDirectory, 'records-manifest.json', `${JSON.stringify({
    kind: 'dark-ai-knowledge-records-manifest',
    version: 1,
    updatedAt,
    files,
  } satisfies KnowledgeRecordsManifest, null, 2)}\n`);

  return {
    saved: true,
    directoryName: root.name,
    recordCount: snapshot.records.length,
    savedAt: updatedAt,
  } satisfies KnowledgeLibrarySaveResult;
}

export function isKnowledgeLibraryFileSystemSupported() {
  return canUseFileSystemAccess();
}

export function exportKnowledgeBaseJson(projectId?: string) {
  const snapshot = createKnowledgeSnapshot(projectId);
  const suffix = projectId ? safeFileName(projectId) : 'global';
  downloadTextFile(
    `knowledge-base-${suffix}-${safeDateStamp()}.json`,
    `${JSON.stringify(snapshot, null, 2)}\n`,
    'application/json',
  );
  return snapshot;
}

export async function importKnowledgeBaseJson(file: File, projectId?: string) {
  const parsed = parseSnapshot(JSON.parse(await readTextFile(file)));
  if (!parsed.records.length) {
    throw new Error('文件中没有可导入的知识记录。');
  }
  importKnowledge(parsed.records, projectId);
  return parsed;
}

export async function readKnowledgeLibraryBindingStatus(projectId?: string): Promise<KnowledgeLibraryBindingStatus> {
  if (!canUseFileSystemAccess()) {
    return {
      supported: false,
      bound: false,
      error: '当前浏览器不支持文件夹自动保存，请使用手动导出。',
    };
  }
  const binding = await readBinding(projectId);
  if (!binding?.handle) {
    return {
      supported: true,
      bound: false,
    };
  }
  return {
    supported: true,
    bound: true,
    directoryName: binding.handle.name,
    permission: await queryPermission(binding.handle, 'readwrite'),
  };
}

export async function bindKnowledgeLibraryFolder(projectId?: string) {
  const picker = filePickerWindow().showDirectoryPicker;
  if (!picker) {
    throw new Error('当前浏览器不支持绑定本地资料库文件夹。');
  }
  const handle = await picker({ id: directoryPickerId(projectId), mode: 'readwrite' });
  const permission = await ensurePermission(handle, 'readwrite', true);
  if (permission !== 'granted') {
    throw new Error('没有获得资料库文件夹写入权限。');
  }
  await writeBinding(projectId, handle);
  return writeSnapshotToDirectory(projectId, handle);
}

export async function autoSaveKnowledgeLibrary(projectId?: string): Promise<KnowledgeLibrarySaveResult> {
  const binding = await readBinding(projectId);
  if (!binding?.handle) {
    return {
      saved: false,
      skipped: true,
      recordCount: listKnowledge(projectId).length,
      savedAt: new Date().toISOString(),
      error: '尚未绑定资料库文件夹。',
    };
  }
  const permission = await ensurePermission(binding.handle, 'readwrite', false);
  if (permission !== 'granted') {
    return {
      saved: false,
      skipped: true,
      directoryName: binding.handle.name,
      recordCount: listKnowledge(projectId).length,
      savedAt: new Date().toISOString(),
      error: '资料库文件夹权限未授予，请重新绑定。',
    };
  }
  return writeSnapshotToDirectory(projectId, binding.handle);
}

export async function saveKnowledgeSourceFiles(projectId: string | undefined, files: File[]) {
  const binding = await readBinding(projectId);
  if (!binding?.handle || !files.length) {
    return;
  }
  const permission = await ensurePermission(binding.handle, 'readwrite', false);
  if (permission !== 'granted') {
    return;
  }
  const knowledgeDirectory = await binding.handle.getDirectoryHandle('knowledge', { create: true });
  const sourcesDirectory = await knowledgeDirectory.getDirectoryHandle('sources', { create: true });
  const stamp = safeDateStamp();
  await Promise.all(files.map(async (file, index) => {
    const fileName = `${stamp}-${String(index + 1).padStart(2, '0')}-${safeFileName(file.name)}`;
    await writeTextFile(sourcesDirectory, fileName, await file.text());
  }));
}
