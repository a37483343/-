import {
  readRawStorage,
  readSessionStorage,
  readStorage,
  removeSessionStorage,
  removeStorage,
  writeRawStorage,
  writeSessionStorage,
  writeStorage,
} from './storage';

const LEGACY_WORKFLOW_STORAGE_PREFIX = 'dark-ai-director-workflow-v2';
const PROJECT_CANVASES_PREFIX = 'dark-ai-project-canvases-v1';
const ACTIVE_PROJECT_CANVAS_PREFIX = 'dark-ai-active-project-canvas-v1';
const WORKFLOW_BACKUP_SUFFIX = ':pre-schema-v2-backup';

export const PRIMARY_PROJECT_CANVAS_ID = 'canvas-main';

export interface ProjectCanvasDocument {
  id: string;
  title: string;
  boardX: number;
  boardY: number;
  createdAt: number;
  updatedAt: number;
  nodeCount?: number;
  imageCount?: number;
}

interface CanvasWorkflowSummary {
  canvasNodes?: Array<{
    assetId?: string;
    outputAssetIds?: string[];
    imageEditState?: { resultAssetIds?: string[] };
  }>;
}

function projectCanvasesKey(projectId: string) {
  return `${PROJECT_CANVASES_PREFIX}:${projectId}`;
}

function activeProjectCanvasKey(projectId: string) {
  return `${ACTIVE_PROJECT_CANVAS_PREFIX}:${projectId}`;
}

function defaultCanvasDocument(now = Date.now()): ProjectCanvasDocument {
  return {
    id: PRIMARY_PROJECT_CANVAS_ID,
    title: '主画布',
    boardX: 92,
    boardY: 86,
    createdAt: now,
    updatedAt: now,
  };
}

function isCanvasDocument(value: unknown): value is ProjectCanvasDocument {
  if (!value || typeof value !== 'object') return false;
  const item = value as Partial<ProjectCanvasDocument>;
  return Boolean(
    item.id &&
      item.title &&
      typeof item.boardX === 'number' &&
      typeof item.boardY === 'number' &&
      typeof item.createdAt === 'number' &&
      typeof item.updatedAt === 'number',
  );
}

function createCanvasId() {
  return `canvas-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function defaultCanvasTitle(documents: ProjectCanvasDocument[]) {
  return `画布 ${documents.length + 1}`;
}

export function readProjectCanvases(projectId: string): ProjectCanvasDocument[] {
  const stored = readStorage<unknown>(projectCanvasesKey(projectId), []);
  const documents = Array.isArray(stored) ? stored.filter(isCanvasDocument) : [];
  return documents.length ? documents : [defaultCanvasDocument()];
}

export function ensureProjectCanvases(projectId: string) {
  const stored = readStorage<unknown>(projectCanvasesKey(projectId), []);
  const documents = Array.isArray(stored) ? stored.filter(isCanvasDocument) : [];
  if (documents.length) return documents;
  const initial = [defaultCanvasDocument()];
  writeStorage(projectCanvasesKey(projectId), initial);
  writeStorage(activeProjectCanvasKey(projectId), PRIMARY_PROJECT_CANVAS_ID);
  writeSessionStorage(activeProjectCanvasKey(projectId), PRIMARY_PROJECT_CANVAS_ID);
  return initial;
}

export function writeProjectCanvases(projectId: string, documents: ProjectCanvasDocument[]) {
  writeStorage(projectCanvasesKey(projectId), documents);
}

export function readActiveProjectCanvasId(projectId: string) {
  const documents = ensureProjectCanvases(projectId);
  const key = activeProjectCanvasKey(projectId);
  const sessionActiveId = readSessionStorage<string | undefined>(key, undefined);
  if (documents.some((document) => document.id === sessionActiveId)) return sessionActiveId!;

  const storedActiveId = readStorage<string | undefined>(key, undefined);
  const activeId = documents.some((document) => document.id === storedActiveId)
    ? storedActiveId!
    : documents[0].id;
  writeSessionStorage(key, activeId);
  return activeId;
}

export function writeActiveProjectCanvasId(projectId: string, canvasId: string) {
  if (!readProjectCanvases(projectId).some((document) => document.id === canvasId)) return;
  writeSessionStorage(activeProjectCanvasKey(projectId), canvasId);
  writeStorage(activeProjectCanvasKey(projectId), canvasId);
}

export function createProjectCanvas(
  projectId: string,
  title?: string,
  position?: { boardX: number; boardY: number },
) {
  const documents = ensureProjectCanvases(projectId);
  const now = Date.now();
  const index = documents.length;
  const document: ProjectCanvasDocument = {
    id: createCanvasId(),
    title: title?.trim() || defaultCanvasTitle(documents),
    boardX: position?.boardX ?? 92 + (index % 2) * 560,
    boardY: position?.boardY ?? 86 + Math.floor(index / 2) * 390,
    createdAt: now,
    updatedAt: now,
    nodeCount: 0,
    imageCount: 0,
  };
  writeProjectCanvases(projectId, [...documents, document]);
  writeActiveProjectCanvasId(projectId, document.id);
  return document;
}

export function updateProjectCanvas(
  projectId: string,
  canvasId: string,
  patch: Partial<Pick<ProjectCanvasDocument, 'title' | 'boardX' | 'boardY' | 'updatedAt' | 'nodeCount' | 'imageCount'>>,
) {
  let updated: ProjectCanvasDocument | undefined;
  const documents = ensureProjectCanvases(projectId).map((document) => {
    if (document.id !== canvasId) return document;
    updated = {
      ...document,
      ...patch,
      title: patch.title?.trim() || document.title,
    };
    return updated;
  });
  writeProjectCanvases(projectId, documents);
  return updated;
}

export function removeProjectCanvas(projectId: string, canvasId: string) {
  const documents = ensureProjectCanvases(projectId);
  if (documents.length <= 1 || canvasId === PRIMARY_PROJECT_CANVAS_ID) return undefined;
  const remaining = documents.filter((document) => document.id !== canvasId);
  if (remaining.length === documents.length) return undefined;
  writeProjectCanvases(projectId, remaining);
  removeStorage(projectCanvasWorkflowStorageKey(projectId, canvasId));
  removeStorage(projectCanvasWorkflowBackupStorageKey(projectId, canvasId));
  if (readActiveProjectCanvasId(projectId) === canvasId) {
    writeActiveProjectCanvasId(projectId, remaining[0].id);
  }
  return remaining;
}

export function projectCanvasWorkflowStorageKey(projectId: string, canvasId = PRIMARY_PROJECT_CANVAS_ID) {
  const projectKey = `${LEGACY_WORKFLOW_STORAGE_PREFIX}:${projectId}`;
  return canvasId === PRIMARY_PROJECT_CANVAS_ID ? projectKey : `${projectKey}:canvas:${canvasId}`;
}

export function projectCanvasWorkflowBackupStorageKey(projectId: string, canvasId = PRIMARY_PROJECT_CANVAS_ID) {
  return `${projectCanvasWorkflowStorageKey(projectId, canvasId)}${WORKFLOW_BACKUP_SUFFIX}`;
}

export function readProjectCanvasWorkflowState<T>(projectId: string, canvasId: string, fallback: T) {
  return readStorage<T>(projectCanvasWorkflowStorageKey(projectId, canvasId), fallback);
}

export function readProjectCanvasWorkflowRaw(projectId: string, canvasId: string) {
  return readRawStorage(projectCanvasWorkflowStorageKey(projectId, canvasId));
}

export function writeProjectCanvasWorkflowState(projectId: string, canvasId: string, payload: unknown) {
  return writeStorage(projectCanvasWorkflowStorageKey(projectId, canvasId), payload);
}

export function writeProjectCanvasWorkflowRaw(projectId: string, canvasId: string, raw: string) {
  writeRawStorage(projectCanvasWorkflowStorageKey(projectId, canvasId), raw);
}

export function backupProjectCanvasWorkflowRaw(projectId: string, canvasId: string, raw: string) {
  const key = projectCanvasWorkflowBackupStorageKey(projectId, canvasId);
  if (readRawStorage(key) === null) writeRawStorage(key, raw);
}

export function markProjectCanvasSaved(projectId: string, canvasId: string, payload: CanvasWorkflowSummary) {
  const nodes = payload.canvasNodes ?? [];
  const imageAssetIds = new Set(nodes.flatMap((node) => [
    node.assetId,
    ...(node.outputAssetIds ?? []),
    ...(node.imageEditState?.resultAssetIds ?? []),
  ]).filter(Boolean));
  return updateProjectCanvas(projectId, canvasId, {
    updatedAt: Date.now(),
    nodeCount: nodes.length,
    imageCount: imageAssetIds.size,
  });
}

export function deleteProjectCanvasData(projectId: string) {
  ensureProjectCanvases(projectId).forEach((document) => {
    removeStorage(projectCanvasWorkflowStorageKey(projectId, document.id));
    removeStorage(projectCanvasWorkflowBackupStorageKey(projectId, document.id));
  });
  removeStorage(projectCanvasesKey(projectId));
  removeStorage(activeProjectCanvasKey(projectId));
  removeSessionStorage(activeProjectCanvasKey(projectId));
}
