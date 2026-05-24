import type { Project } from '../types';
import {
  CURRENT_PROJECT_KEY,
  CURRENT_VIEW_KEY,
  LEGACY_WORKFLOW_KEY,
  PROJECTS_KEY,
  createProject,
  deleteProjectData,
  ensureProjectMigration,
  getProject,
  projectWorkflowStorageKey,
  readCurrentProjectId,
  readCurrentView,
  readProjects,
  removeProject,
  renameProject,
  touchProjectUpdatedAt,
  writeCurrentProjectId,
  writeCurrentView,
  type AppView,
} from './projectStorage';

export {
  CURRENT_PROJECT_KEY,
  CURRENT_VIEW_KEY,
  LEGACY_WORKFLOW_KEY,
  PROJECTS_KEY,
  createProject,
  deleteProjectData,
  ensureProjectMigration,
  getProject,
  projectWorkflowStorageKey,
  readCurrentProjectId,
  readCurrentView,
  readProjects,
  removeProject,
  renameProject,
  touchProjectUpdatedAt,
  writeCurrentProjectId,
  writeCurrentView,
};

export type { AppView };

export interface ProjectRepository {
  createProject: typeof createProject;
  deleteProjectData: typeof deleteProjectData;
  ensureProjectMigration: typeof ensureProjectMigration;
  getProject: typeof getProject;
  projectWorkflowStorageKey: typeof projectWorkflowStorageKey;
  readCurrentProjectId: typeof readCurrentProjectId;
  readCurrentView: typeof readCurrentView;
  readProjects: typeof readProjects;
  removeProject: typeof removeProject;
  renameProject: typeof renameProject;
  touchProjectUpdatedAt: typeof touchProjectUpdatedAt;
  writeCurrentProjectId: typeof writeCurrentProjectId;
  writeCurrentView: typeof writeCurrentView;
}

export const browserProjectRepository: ProjectRepository = {
  createProject,
  deleteProjectData,
  ensureProjectMigration,
  getProject,
  projectWorkflowStorageKey,
  readCurrentProjectId,
  readCurrentView,
  readProjects,
  removeProject,
  renameProject,
  touchProjectUpdatedAt,
  writeCurrentProjectId,
  writeCurrentView,
};

export const projectRepository = browserProjectRepository;

export type { Project };
