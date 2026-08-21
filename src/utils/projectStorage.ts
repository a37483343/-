import type { CanvasGenerationHistoryItem, Project } from '../types';
import { knowledgeStorageKey } from '../knowledge/storage/knowledgeRepository';
import { deleteImageAssets } from './imageAssets';
import {
  deleteImageOperationsHistory,
  readImageOperationsHistory,
} from './imageOperationsHistoryStorage';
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
import {
  deleteProjectCanvasData,
  readProjectCanvases,
  readProjectCanvasWorkflowRaw,
} from './projectCanvasStorage';

export const PROJECTS_KEY = 'dark-ai-projects-v1';
export const CURRENT_PROJECT_KEY = 'dark-ai-current-project-id-v1';
export const CURRENT_VIEW_KEY = 'dark-ai-current-view-v1';
export const LEGACY_WORKFLOW_KEY = 'dark-ai-director-workflow-v2';
export const WORKFLOW_SCHEMA_V2_BACKUP_SUFFIX = ':pre-schema-v2-backup';

export type AppView = 'projects' | 'canvas';

interface WorkflowAssetNode {
  assetId?: string;
  outputAssetIds?: string[];
  generationHistory?: CanvasGenerationHistoryItem[];
  imageEditState?: {
    layers?: Array<{ assetId?: string }>;
    resultAssetIds?: string[];
  };
}

interface WorkflowAssetState {
  canvasNodes?: WorkflowAssetNode[];
}

export function projectWorkflowStorageKey(projectId: string) {
  return `${LEGACY_WORKFLOW_KEY}:${projectId}`;
}

export function projectWorkflowBackupStorageKey(projectId: string) {
  return `${projectWorkflowStorageKey(projectId)}${WORKFLOW_SCHEMA_V2_BACKUP_SUFFIX}`;
}

export function readProjectWorkflowState<T>(projectId: string, fallback: T) {
  return readStorage<T>(projectWorkflowStorageKey(projectId), fallback);
}

export function readProjectWorkflowRaw(projectId: string) {
  return readRawStorage(projectWorkflowStorageKey(projectId));
}

export function writeProjectWorkflowState(projectId: string, payload: unknown) {
  writeStorage(projectWorkflowStorageKey(projectId), payload);
}

export function writeProjectWorkflowRaw(projectId: string, raw: string) {
  writeRawStorage(projectWorkflowStorageKey(projectId), raw);
}

export function backupProjectWorkflowRaw(projectId: string, raw: string) {
  const key = projectWorkflowBackupStorageKey(projectId);
  if (readRawStorage(key) === null) writeRawStorage(key, raw);
}

export function readProjectWorkflowBackupRaw(projectId: string) {
  return readRawStorage(projectWorkflowBackupStorageKey(projectId));
}

export function removeProjectWorkflowState(projectId: string) {
  removeStorage(projectWorkflowStorageKey(projectId));
  removeStorage(projectWorkflowBackupStorageKey(projectId));
}

function createProjectId() {
  return `project-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function defaultProjectName(now = new Date()) {
  return `未命名项目 ${now.toLocaleTimeString('zh-CN', { hour12: false })}`;
}

function sortProjects(projects: Project[]) {
  return [...projects].sort((a, b) => b.updatedAt - a.updatedAt);
}

function isValidProject(value: unknown): value is Project {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }

  const project = value as Partial<Project>;
  return Boolean(
    typeof project.id === 'string' && project.id.trim() &&
      typeof project.name === 'string' && project.name.trim() &&
      typeof project.createdAt === 'number' && Number.isFinite(project.createdAt) &&
      typeof project.updatedAt === 'number' && Number.isFinite(project.updatedAt),
  );
}

export function readProjects() {
  const stored = readStorage<unknown>(PROJECTS_KEY, []);
  return sortProjects(Array.isArray(stored) ? stored.filter(isValidProject) : []);
}

export function writeProjects(projects: Project[]) {
  writeStorage(PROJECTS_KEY, sortProjects(projects));
}

export function readCurrentProjectId() {
  const sessionProjectId = readSessionStorage<string | undefined>(CURRENT_PROJECT_KEY, undefined);
  if (sessionProjectId) return sessionProjectId;

  const projectId = readStorage<string | undefined>(CURRENT_PROJECT_KEY, undefined);
  if (projectId) writeSessionStorage(CURRENT_PROJECT_KEY, projectId);
  return projectId;
}

export function writeCurrentProjectId(projectId?: string) {
  if (!projectId) {
    removeSessionStorage(CURRENT_PROJECT_KEY);
    removeStorage(CURRENT_PROJECT_KEY);
    return;
  }
  writeSessionStorage(CURRENT_PROJECT_KEY, projectId);
  writeStorage(CURRENT_PROJECT_KEY, projectId);
}

export function readCurrentView(): AppView {
  return readStorage<AppView>(CURRENT_VIEW_KEY, 'projects') === 'canvas' ? 'canvas' : 'projects';
}

export function writeCurrentView(view: AppView) {
  writeStorage(CURRENT_VIEW_KEY, view);
}

export function createProject(name = defaultProjectName()): Project {
  const now = Date.now();
  const project: Project = {
    id: createProjectId(),
    name,
    createdAt: now,
    updatedAt: now,
    revision: 0,
  };
  writeProjects([project, ...readProjects()]);
  writeCurrentProjectId(project.id);
  return project;
}

export function touchProjectUpdatedAt(projectId: string, updatedAt = Date.now()) {
  const projects = readProjects();
  if (!projects.some((project) => project.id === projectId)) {
    return;
  }
  writeProjects(
    projects.map((project) => (
      project.id === projectId ? { ...project, updatedAt } : project
    )),
  );
}

export function markProjectSaved(projectId: string, savedAt = Date.now()) {
  let savedProject: Project | undefined;
  writeProjects(
    readProjects().map((project) => {
      if (project.id !== projectId) {
        return project;
      }
      savedProject = {
        ...project,
        updatedAt: savedAt,
        savedAt,
        revision: Math.max(0, project.revision ?? 0) + 1,
      };
      return savedProject;
    }),
  );
  return savedProject;
}

export function renameProject(projectId: string, name: string) {
  const nextName = name.trim();
  if (!nextName) {
    return undefined;
  }

  let renamed: Project | undefined;
  writeProjects(
    readProjects().map((project) => {
      if (project.id !== projectId) {
        return project;
      }
      renamed = {
        ...project,
        name: nextName,
        updatedAt: Date.now(),
      };
      return renamed;
    }),
  );
  return renamed;
}

export function getProject(projectId?: string) {
  if (!projectId) {
    return undefined;
  }
  return readProjects().find((project) => project.id === projectId);
}

function assetIdsFromWorkflow(raw: string | null) {
  if (!raw) {
    return [];
  }
  try {
    const state = JSON.parse(raw) as WorkflowAssetState;
    return (state.canvasNodes ?? []).flatMap((node) => [
      node.assetId,
      ...(node.outputAssetIds ?? []),
      ...(node.generationHistory ?? []).map((item) => item.assetId),
      ...(node.imageEditState?.layers ?? []).map((layer) => layer.assetId),
      ...(node.imageEditState?.resultAssetIds ?? []),
    ]);
  } catch {
    return [];
  }
}

export async function deleteProjectData(projectId: string) {
  let operationsHistoryAssetIds: string[] = [];
  try {
    operationsHistoryAssetIds = (await readImageOperationsHistory(projectId)).map((item) => item.assetId);
  } catch {
    // Project deletion still removes the primary canvas data if the archive is unavailable.
  }
  const assetIds = Array.from(new Set([
    ...readProjectCanvases(projectId).flatMap((canvas) => (
      assetIdsFromWorkflow(readProjectCanvasWorkflowRaw(projectId, canvas.id))
    )),
    ...operationsHistoryAssetIds,
  ].filter(Boolean)));
  deleteProjectCanvasData(projectId);
  removeStorage(knowledgeStorageKey(projectId));
  try {
    await deleteImageAssets(assetIds);
  } catch {
    // Project deletion should not be blocked by IndexedDB cleanup failures.
  }
  try {
    await deleteImageOperationsHistory(projectId);
  } catch {
    // Project deletion should not be blocked by history cleanup failures.
  }
}

export function removeProject(projectId: string) {
  writeProjects(readProjects().filter((project) => project.id !== projectId));
  if (readCurrentProjectId() === projectId) {
    writeCurrentProjectId(undefined);
    writeCurrentView('projects');
  }
}

export function ensureProjectMigration() {
  const projects = readProjects();
  if (projects.length) {
    return projects;
  }

  const legacyRaw = readRawStorage(LEGACY_WORKFLOW_KEY);
  if (!legacyRaw) {
    return projects;
  }

  const migrated = createProject();
  writeProjectWorkflowRaw(migrated.id, legacyRaw);
  return [migrated];
}
