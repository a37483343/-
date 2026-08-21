import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { installMemoryBrowserStorage } from '../test/memoryStorage';
import { writeRawStorage } from './storage';
import {
  CURRENT_PROJECT_KEY,
  backupProjectWorkflowRaw,
  createProject,
  ensureProjectMigration,
  getProject,
  LEGACY_WORKFLOW_KEY,
  markProjectSaved,
  projectWorkflowStorageKey,
  readProjectWorkflowBackupRaw,
  readCurrentProjectId,
  readCurrentView,
  readProjectWorkflowRaw,
  readProjectWorkflowState,
  readProjects,
  removeProjectWorkflowState,
  removeProject,
  renameProject,
  writeCurrentView,
  writeProjectWorkflowState,
} from './projectStorage';

const memory = installMemoryBrowserStorage();

beforeEach(() => {
  memory.localStorage.clear();
  memory.sessionStorage.clear();
});

afterAll(() => {
  memory.restore();
});

describe('project storage', () => {
  it('stores project-scoped workflow data under the compatible legacy key', () => {
    const state = { canvasNodes: [{ id: 'node-a' }], canvasEdges: [] };

    writeProjectWorkflowState('project-a', state);

    expect(projectWorkflowStorageKey('project-a')).toBe(`${LEGACY_WORKFLOW_KEY}:project-a`);
    expect(readProjectWorkflowState('project-a', {})).toEqual(state);
    expect(readProjectWorkflowRaw('project-a')).toBe(JSON.stringify(state));
  });

  it('keeps the current project pinned to the current tab across reloads', () => {
    const firstProject = createProject('Project A');

    memory.localStorage.setItem(CURRENT_PROJECT_KEY, JSON.stringify('project-from-another-tab'));

    expect(readCurrentProjectId()).toBe(firstProject.id);
    expect(memory.sessionStorage.getItem(CURRENT_PROJECT_KEY)).toBe(JSON.stringify(firstProject.id));
  });

  it('creates, renames, saves, and removes projects consistently', () => {
    const project = createProject('Project A');

    expect(readCurrentProjectId()).toBe(project.id);
    expect(readProjects()).toHaveLength(1);
    expect(renameProject(project.id, '  Renamed  ')?.name).toBe('Renamed');
    expect(markProjectSaved(project.id, 1234)).toMatchObject({
      id: project.id,
      revision: 1,
      savedAt: 1234,
      updatedAt: 1234,
    });
    expect(getProject(project.id)?.name).toBe('Renamed');

    writeCurrentView('canvas');
    removeProject(project.id);
    expect(readProjects()).toEqual([]);
    expect(memory.localStorage.getItem(CURRENT_PROJECT_KEY)).toBeNull();
    expect(readCurrentView()).toBe('projects');
  });

  it('keeps one pre-v2 workflow backup and removes it with project workflow data', () => {
    backupProjectWorkflowRaw('project-a', 'legacy-first');
    backupProjectWorkflowRaw('project-a', 'legacy-second');

    expect(readProjectWorkflowBackupRaw('project-a')).toBe('legacy-first');

    removeProjectWorkflowState('project-a');
    expect(readProjectWorkflowBackupRaw('project-a')).toBeNull();
  });

  it('migrates a single legacy workflow into a project without changing its payload', () => {
    const legacyRaw = JSON.stringify({
      canvasNodes: [{ id: 'legacy-node', type: 'model-call' }],
      canvasEdges: [],
    });
    writeRawStorage(LEGACY_WORKFLOW_KEY, legacyRaw);

    const migrated = ensureProjectMigration();

    expect(migrated).toHaveLength(1);
    expect(readProjectWorkflowRaw(migrated[0].id)).toBe(legacyRaw);
    expect(readCurrentProjectId()).toBe(migrated[0].id);
  });
});
