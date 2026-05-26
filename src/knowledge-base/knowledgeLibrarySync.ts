import { importKnowledge, listKnowledge } from './knowledgeStore';
import type { KnowledgeRecord, KnowledgeType } from './types';

const SNAPSHOT_KIND = 'dark-ai-knowledge-base-snapshot';
const SNAPSHOT_VERSION = 1;
const PROJECT_MANIFEST_KIND = 'dark-ai-knowledge-project-library';
const RECORDS_MANIFEST_KIND = 'dark-ai-knowledge-records-manifest';
const VECTOR_MANIFEST_KIND = 'dark-ai-knowledge-vector-manifest';
const LIBRARY_DB_NAME = 'dark-ai-knowledge-library-handles';
const LIBRARY_DB_VERSION = 1;
const LIBRARY_STORE_NAME = 'bindings';
const GLOBAL_PROJECT_KEY = '__global__';
const DIRECTORY_PICKER_ID_PREFIX = 'kb-';
const DIRECTORY_PICKER_ID_MAX_LENGTH = 32;

const knownKnowledgeTypes = new Set<KnowledgeType>([
  'project-context',
  'project-memory',
  'session-memory',
  'role',
  'storyboard-rule',
  'prompt-template',
  'workflow-template',
  'asset-info',
  'canvas-node',
  'agent-output',
  'quality-feedback',
  'custom',
]);

type WritablePayload = string | Blob | BufferSource;

interface LocalWritableFileStream {
  write: (data: WritablePayload) => Promise<void>;
  close: () => Promise<void>;
}

interface LocalFileHandle {
  kind?: 'file';
  name: string;
  createWritable: () => Promise<LocalWritableFileStream>;
  getFile?: () => Promise<File>;
}

interface LocalDirectoryHandle {
  kind?: 'directory';
  name: string;
  getDirectoryHandle: (name: string, options?: { create?: boolean }) => Promise<LocalDirectoryHandle>;
  getFileHandle: (name: string, options?: { create?: boolean }) => Promise<LocalFileHandle>;
  removeEntry: (name: string, options?: { recursive?: boolean }) => Promise<void>;
  queryPermission?: (descriptor?: { mode?: 'read' | 'readwrite' }) => Promise<PermissionState>;
  requestPermission?: (descriptor?: { mode?: 'read' | 'readwrite' }) => Promise<PermissionState>;
}

interface LocalWindowWithFilePicker extends Window {
  showDirectoryPicker?: (options?: {
    id?: string;
    mode?: 'read' | 'readwrite';
    startIn?: string | LocalDirectoryHandle;
  }) => Promise<LocalDirectoryHandle>;
}

interface StoredDirectoryBinding {
  projectKey: string;
  handle: LocalDirectoryHandle;
  updatedAt: string;
}

interface KnowledgeLibrarySnapshot {
  kind: typeof SNAPSHOT_KIND;
  version: typeof SNAPSHOT_VERSION;
  projectId: string | null;
  exportedAt: string;
  recordCount: number;
  records: KnowledgeRecord[];
}

interface RecordsManifest {
  kind: typeof RECORDS_MANIFEST_KIND;
  version: typeof SNAPSHOT_VERSION;
  savedAt: string;
  records: Array<{
    id: string;
    fileName: string;
    title: string;
    type: KnowledgeType;
    updatedAt: string;
  }>;
}

export interface KnowledgeLibraryBindingStatus {
  supported: boolean;
  bound: boolean;
  directoryName?: string;
  permission?: PermissionState;
  error?: string;
}

export interface KnowledgeLibrarySaveResult {
  status: 'saved' | 'skipped' | 'error';
  savedAt?: string;
  recordCount?: number;
  message: string;
}

export interface KnowledgeLibraryBindResult {
  status: KnowledgeLibraryBindingStatus;
  saveResult: KnowledgeLibrarySaveResult;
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
  return `${DIRECTORY_PICKER_ID_PREFIX}${shortHash(projectKey(projectId))}`.slice(0, DIRECTORY_PICKER_ID_MAX_LENGTH);
}

function windowWithFilePicker() {
  if (typeof window === 'undefined') {
    return undefined;
  }
  return window as LocalWindowWithFilePicker;
}

function isFileSystemAccessSupported() {
  return Boolean(windowWithFilePicker()?.showDirectoryPicker && typeof indexedDB !== 'undefined');
}

function requestToPromise<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed.'));
  });
}

function openHandleDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(LIBRARY_DB_NAME, LIBRARY_DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(LIBRARY_STORE_NAME)) {
        db.createObjectStore(LIBRARY_STORE_NAME, { keyPath: 'projectKey' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Unable to open knowledge library database.'));
  });
}

async function readStoredDirectory(projectId?: string) {
  if (!isFileSystemAccessSupported()) {
    return undefined;
  }

  const db = await openHandleDatabase();
  try {
    const transaction = db.transaction(LIBRARY_STORE_NAME, 'readonly');
    const store = transaction.objectStore(LIBRARY_STORE_NAME);
    const result = await requestToPromise<StoredDirectoryBinding | undefined>(store.get(projectKey(projectId)));
    return result?.handle;
  } finally {
    db.close();
  }
}

async function writeStoredDirectory(projectId: string | undefined, handle: LocalDirectoryHandle) {
  const db = await openHandleDatabase();
  try {
    const transaction = db.transaction(LIBRARY_STORE_NAME, 'readwrite');
    const store = transaction.objectStore(LIBRARY_STORE_NAME);
    await requestToPromise(store.put({
      projectKey: projectKey(projectId),
      handle,
      updatedAt: new Date().toISOString(),
    } satisfies StoredDirectoryBinding));
  } finally {
    db.close();
  }
}

async function queryDirectoryPermission(handle: LocalDirectoryHandle): Promise<PermissionState> {
  if (!handle.queryPermission) {
    return 'granted';
  }
  return handle.queryPermission({ mode: 'readwrite' });
}

async function ensureDirectoryPermission(handle: LocalDirectoryHandle): Promise<PermissionState> {
  let permission = await queryDirectoryPermission(handle);
  if (permission !== 'granted' && handle.requestPermission) {
    permission = await handle.requestPermission({ mode: 'readwrite' });
  }
  return permission;
}

function safeJsonParse(value: string) {
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return undefined;
  }
}

function safeFileSegment(value: string, fallback = 'untitled') {
  const cleaned = value
    .normalize('NFKC')
    .replace(/[<>:"/\\|?*\u0000-\u001f]+/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
  return (cleaned || fallback).slice(0, 96);
}

function sourceFileName(file: File, index: number) {
  const safeName = safeFileSegment(file.name, `source-${index + 1}`);
  return `${new Date().toISOString().replace(/[:.]/g, '-')}-${index + 1}-${safeName}`;
}

function domainFromTags(tags: string[]) {
  const domainTag = tags.find((tag) => tag.toLowerCase().startsWith('domain:'));
  return safeFileSegment(domainTag?.slice('domain:'.length) || 'general');
}

function recordFileName(record: KnowledgeRecord) {
  return [
    domainFromTags(record.tags),
    safeFileSegment(record.id, 'record'),
    safeFileSegment(record.title, 'untitled'),
  ].join('__').slice(0, 180) + '.md';
}

function createSnapshot(projectId?: string): KnowledgeLibrarySnapshot {
  const records = listKnowledge(projectId);
  return {
    kind: SNAPSHOT_KIND,
    version: SNAPSHOT_VERSION,
    projectId: projectId ?? null,
    exportedAt: new Date().toISOString(),
    recordCount: records.length,
    records,
  };
}

function recordToMarkdown(record: KnowledgeRecord) {
  const metadata = record.metadata ? JSON.stringify(record.metadata, null, 2) : '';
  return [
    '---',
    `id: ${record.id}`,
    `type: ${record.type}`,
    `title: ${JSON.stringify(record.title)}`,
    `createdAt: ${record.createdAt}`,
    `updatedAt: ${record.updatedAt}`,
    `tags: ${JSON.stringify(record.tags)}`,
    `relatedNodeIds: ${JSON.stringify(record.relatedNodeIds)}`,
    '---',
    '',
    `# ${record.title}`,
    '',
    record.summary ? `> ${record.summary}` : '',
    '',
    record.content,
    metadata ? '\n## Metadata\n\n```json\n' + metadata + '\n```' : '',
  ].filter((line) => line !== '').join('\n');
}

async function ensureSubDirectory(parent: LocalDirectoryHandle, name: string) {
  return parent.getDirectoryHandle(name, { create: true });
}

async function writeTextFile(directory: LocalDirectoryHandle, fileName: string, content: string) {
  const file = await directory.getFileHandle(fileName, { create: true });
  const writable = await file.createWritable();
  await writable.write(content);
  await writable.close();
}

async function writeBlobFile(directory: LocalDirectoryHandle, fileName: string, blob: Blob) {
  const file = await directory.getFileHandle(fileName, { create: true });
  const writable = await file.createWritable();
  await writable.write(blob);
  await writable.close();
}

async function readTextFile(directory: LocalDirectoryHandle, fileName: string) {
  try {
    const fileHandle = await directory.getFileHandle(fileName);
    const file = await fileHandle.getFile?.();
    return file ? file.text() : undefined;
  } catch {
    return undefined;
  }
}

async function removeFileIfExists(directory: LocalDirectoryHandle, fileName: string) {
  try {
    await directory.removeEntry(fileName);
  } catch {
    // The generated manifest is best-effort; ignore missing or locked stale files.
  }
}

function buildRecordsManifest(records: KnowledgeRecord[], savedAt: string): RecordsManifest {
  return {
    kind: RECORDS_MANIFEST_KIND,
    version: SNAPSHOT_VERSION,
    savedAt,
    records: records.map((record) => ({
      id: record.id,
      fileName: recordFileName(record),
      title: record.title,
      type: record.type,
      updatedAt: record.updatedAt,
    })),
  };
}

async function cleanupStaleRecordFiles(recordsDirectory: LocalDirectoryHandle, previous: RecordsManifest | undefined, next: RecordsManifest) {
  if (!previous?.records?.length) {
    return;
  }
  const nextFiles = new Set(next.records.map((record) => record.fileName));
  await Promise.all(previous.records
    .filter((record) => !nextFiles.has(record.fileName))
    .map((record) => removeFileIfExists(recordsDirectory, record.fileName)));
}

async function writeSnapshotToDirectory(directory: LocalDirectoryHandle, projectId?: string): Promise<KnowledgeLibrarySaveResult> {
  const savedAt = new Date().toISOString();
  const snapshot = createSnapshot(projectId);
  const knowledgeDirectory = await ensureSubDirectory(directory, 'knowledge');
  const recordsDirectory = await ensureSubDirectory(knowledgeDirectory, 'records');
  const vectorDirectory = await ensureSubDirectory(knowledgeDirectory, 'vector');
  const previousManifest = safeJsonParse(await readTextFile(knowledgeDirectory, 'records-manifest.json') ?? '') as RecordsManifest | undefined;
  const nextManifest = buildRecordsManifest(snapshot.records, savedAt);

  await cleanupStaleRecordFiles(recordsDirectory, previousManifest, nextManifest);
  await Promise.all(snapshot.records.map((record) => writeTextFile(recordsDirectory, recordFileName(record), recordToMarkdown(record))));
  await writeTextFile(knowledgeDirectory, 'knowledge-base.json', JSON.stringify(snapshot, null, 2));
  await writeTextFile(knowledgeDirectory, 'project.json', JSON.stringify({
    kind: PROJECT_MANIFEST_KIND,
    version: SNAPSHOT_VERSION,
    projectId: projectId ?? null,
    savedAt,
    recordCount: snapshot.records.length,
  }, null, 2));
  await writeTextFile(knowledgeDirectory, 'records-manifest.json', JSON.stringify(nextManifest, null, 2));
  await writeTextFile(vectorDirectory, 'vector-manifest.json', JSON.stringify({
    kind: VECTOR_MANIFEST_KIND,
    version: SNAPSHOT_VERSION,
    projectId: projectId ?? null,
    savedAt,
    note: 'The vector index is rebuilt inside the app from knowledge-base.json and local embedding settings.',
  }, null, 2));

  return {
    status: 'saved',
    savedAt,
    recordCount: snapshot.records.length,
    message: `Saved ${snapshot.records.length} knowledge records.`,
  };
}

function normalizeImportedType(value: unknown): KnowledgeType {
  return typeof value === 'string' && knownKnowledgeTypes.has(value as KnowledgeType) ? value as KnowledgeType : 'custom';
}

function normalizeImportedRecord(value: unknown, index: number): KnowledgeRecord | undefined {
  if (!value || typeof value !== 'object') {
    return undefined;
  }
  const input = value as Partial<KnowledgeRecord>;
  if (typeof input.title !== 'string' || typeof input.content !== 'string') {
    return undefined;
  }
  const now = new Date().toISOString();
  return {
    id: typeof input.id === 'string' && input.id.trim() ? input.id : `imported-${Date.now()}-${index}`,
    type: normalizeImportedType(input.type),
    title: input.title,
    content: input.content,
    tags: Array.isArray(input.tags) ? input.tags.filter((tag): tag is string => typeof tag === 'string') : [],
    summary: typeof input.summary === 'string' ? input.summary : '',
    relatedNodeIds: Array.isArray(input.relatedNodeIds)
      ? input.relatedNodeIds.filter((id): id is string => typeof id === 'string')
      : [],
    createdAt: typeof input.createdAt === 'string' ? input.createdAt : now,
    updatedAt: typeof input.updatedAt === 'string' ? input.updatedAt : now,
    metadata: input.metadata && typeof input.metadata === 'object' ? input.metadata : undefined,
  };
}

function parseImportedRecords(value: unknown) {
  const records = Array.isArray(value)
    ? value
    : value && typeof value === 'object' && Array.isArray((value as { records?: unknown }).records)
      ? (value as { records: unknown[] }).records
      : [];
  return records
    .map((record, index) => normalizeImportedRecord(record, index))
    .filter((record): record is KnowledgeRecord => Boolean(record));
}

export async function readKnowledgeLibraryBindingStatus(projectId?: string): Promise<KnowledgeLibraryBindingStatus> {
  if (!isFileSystemAccessSupported()) {
    return {
      supported: false,
      bound: false,
      error: 'Current browser does not support project folder binding.',
    };
  }

  try {
    const handle = await readStoredDirectory(projectId);
    if (!handle) {
      return { supported: true, bound: false, permission: 'prompt' };
    }
    const permission = await queryDirectoryPermission(handle);
    return {
      supported: true,
      bound: true,
      directoryName: handle.name,
      permission,
    };
  } catch (error) {
    return {
      supported: true,
      bound: false,
      error: error instanceof Error ? error.message : 'Unable to read project library binding.',
    };
  }
}

export async function bindKnowledgeLibraryFolder(projectId?: string): Promise<KnowledgeLibraryBindResult> {
  const picker = windowWithFilePicker()?.showDirectoryPicker;
  if (!picker) {
    throw new Error('Current browser does not support folder binding.');
  }

  const handle = await picker({
    id: directoryPickerId(projectId),
    mode: 'readwrite',
  });
  const permission = await ensureDirectoryPermission(handle);
  if (permission !== 'granted') {
    throw new Error('Folder write permission was not granted.');
  }

  await writeStoredDirectory(projectId, handle);
  const saveResult = await writeSnapshotToDirectory(handle, projectId);
  return {
    status: {
      supported: true,
      bound: true,
      directoryName: handle.name,
      permission,
    },
    saveResult,
  };
}

export async function autoSaveKnowledgeLibrary(projectId?: string): Promise<KnowledgeLibrarySaveResult> {
  if (!isFileSystemAccessSupported()) {
    return {
      status: 'skipped',
      message: 'Project folder binding is not supported in this browser.',
    };
  }

  const handle = await readStoredDirectory(projectId);
  if (!handle) {
    return {
      status: 'skipped',
      message: 'No project library folder is bound.',
    };
  }

  const permission = await queryDirectoryPermission(handle);
  if (permission !== 'granted') {
    return {
      status: 'skipped',
      message: 'Project library folder permission is not granted.',
    };
  }

  try {
    return await writeSnapshotToDirectory(handle, projectId);
  } catch (error) {
    return {
      status: 'error',
      message: error instanceof Error ? error.message : 'Unable to save project library.',
    };
  }
}

export function exportKnowledgeBaseJson(projectId?: string) {
  const snapshot = createSnapshot(projectId);
  const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `knowledge-base-${projectKey(projectId)}-${snapshot.exportedAt.replace(/[:.]/g, '-')}.json`;
  anchor.click();
  URL.revokeObjectURL(url);
  return snapshot.recordCount;
}

export async function importKnowledgeBaseJson(file: File, projectId?: string) {
  const text = await file.text();
  const parsed = safeJsonParse(text);
  const records = parseImportedRecords(parsed);
  if (!records.length) {
    throw new Error('No valid knowledge records found in this JSON file.');
  }
  importKnowledge(records, projectId);
  return records.length;
}

export async function saveKnowledgeSourceFiles(projectId: string | undefined, files: File[]): Promise<KnowledgeLibrarySaveResult> {
  if (!files.length || !isFileSystemAccessSupported()) {
    return {
      status: 'skipped',
      message: 'No source files to save.',
    };
  }

  const handle = await readStoredDirectory(projectId);
  if (!handle) {
    return {
      status: 'skipped',
      message: 'No project library folder is bound.',
    };
  }

  const permission = await queryDirectoryPermission(handle);
  if (permission !== 'granted') {
    return {
      status: 'skipped',
      message: 'Project library folder permission is not granted.',
    };
  }

  try {
    const knowledgeDirectory = await ensureSubDirectory(handle, 'knowledge');
    const sourcesDirectory = await ensureSubDirectory(knowledgeDirectory, 'sources');
    await Promise.all(files.map((file, index) => writeBlobFile(sourcesDirectory, sourceFileName(file, index), file)));
    return {
      status: 'saved',
      savedAt: new Date().toISOString(),
      recordCount: files.length,
      message: `Saved ${files.length} source files.`,
    };
  } catch (error) {
    return {
      status: 'error',
      message: error instanceof Error ? error.message : 'Unable to save source files.',
    };
  }
}
