import type { Project } from '../types';
import {
  CURRENT_PROJECT_KEY,
  CURRENT_VIEW_KEY,
  LEGACY_WORKFLOW_KEY,
  PROJECTS_KEY,
  WORKFLOW_SCHEMA_V2_BACKUP_SUFFIX,
  backupProjectWorkflowRaw,
  createProject,
  deleteProjectData,
  ensureProjectMigration,
  getProject,
  markProjectSaved,
  projectWorkflowStorageKey,
  projectWorkflowBackupStorageKey,
  readProjectWorkflowBackupRaw,
  readProjectWorkflowRaw,
  readProjectWorkflowState,
  readCurrentProjectId,
  readCurrentView,
  readProjects,
  removeProjectWorkflowState,
  removeProject,
  renameProject,
  touchProjectUpdatedAt,
  writeProjectWorkflowRaw,
  writeProjectWorkflowState,
  writeCurrentProjectId,
  writeCurrentView,
  type AppView,
} from './projectStorage';

export {
  CURRENT_PROJECT_KEY,
  CURRENT_VIEW_KEY,
  LEGACY_WORKFLOW_KEY,
  PROJECTS_KEY,
  WORKFLOW_SCHEMA_V2_BACKUP_SUFFIX,
  backupProjectWorkflowRaw,
  createProject,
  deleteProjectData,
  ensureProjectMigration,
  getProject,
  markProjectSaved,
  projectWorkflowStorageKey,
  projectWorkflowBackupStorageKey,
  readProjectWorkflowBackupRaw,
  readProjectWorkflowRaw,
  readProjectWorkflowState,
  readCurrentProjectId,
  readCurrentView,
  readProjects,
  removeProjectWorkflowState,
  removeProject,
  renameProject,
  touchProjectUpdatedAt,
  writeProjectWorkflowRaw,
  writeProjectWorkflowState,
  writeCurrentProjectId,
  writeCurrentView,
};

export type { AppView };

export interface CanvasProjectRepository {
  createProject: typeof createProject;
  backupProjectWorkflowRaw: typeof backupProjectWorkflowRaw;
  deleteProjectData: typeof deleteProjectData;
  ensureProjectMigration: typeof ensureProjectMigration;
  getProject: typeof getProject;
  markProjectSaved: typeof markProjectSaved;
  projectWorkflowStorageKey: typeof projectWorkflowStorageKey;
  projectWorkflowBackupStorageKey: typeof projectWorkflowBackupStorageKey;
  readProjectWorkflowBackupRaw: typeof readProjectWorkflowBackupRaw;
  readProjectWorkflowRaw: typeof readProjectWorkflowRaw;
  readProjectWorkflowState: typeof readProjectWorkflowState;
  readCurrentProjectId: typeof readCurrentProjectId;
  readCurrentView: typeof readCurrentView;
  readProjects: typeof readProjects;
  removeProjectWorkflowState: typeof removeProjectWorkflowState;
  removeProject: typeof removeProject;
  renameProject: typeof renameProject;
  touchProjectUpdatedAt: typeof touchProjectUpdatedAt;
  writeProjectWorkflowRaw: typeof writeProjectWorkflowRaw;
  writeProjectWorkflowState: typeof writeProjectWorkflowState;
  writeCurrentProjectId: typeof writeCurrentProjectId;
  writeCurrentView: typeof writeCurrentView;
}

export type ProjectRepository = CanvasProjectRepository;

export const browserCanvasProjectRepository: CanvasProjectRepository = {
  backupProjectWorkflowRaw,
  createProject,
  deleteProjectData,
  ensureProjectMigration,
  getProject,
  markProjectSaved,
  projectWorkflowStorageKey,
  projectWorkflowBackupStorageKey,
  readProjectWorkflowBackupRaw,
  readProjectWorkflowRaw,
  readProjectWorkflowState,
  readCurrentProjectId,
  readCurrentView,
  readProjects,
  removeProjectWorkflowState,
  removeProject,
  renameProject,
  touchProjectUpdatedAt,
  writeProjectWorkflowRaw,
  writeProjectWorkflowState,
  writeCurrentProjectId,
  writeCurrentView,
};

export const browserProjectRepository = browserCanvasProjectRepository;
export const canvasProjectRepository = browserCanvasProjectRepository;
export const projectRepository = canvasProjectRepository;

export type { Project };
