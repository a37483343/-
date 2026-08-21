import { describe, expect, it } from 'vitest';
import type { Project } from '../types';
import type { AppState } from './appState';
import { reconcileSyncedProjectCatalog } from './projectSyncState';

function project(id: string): Project {
  return {
    id,
    name: id,
    createdAt: 1,
    updatedAt: 1,
    revision: 0,
  };
}

describe('reconcileSyncedProjectCatalog', () => {
  it('does not replace the active project when another window changes its current project', () => {
    const state: AppState = {
      projects: [project('project-a')],
      currentProjectId: 'project-a',
      screen: 'image',
    };

    const next = reconcileSyncedProjectCatalog(state, [project('project-a'), project('project-b')]);

    expect(next.currentProjectId).toBe('project-a');
    expect(next.screen).toBe('image');
  });

  it('returns to the project list when the active project was deleted elsewhere', () => {
    const state: AppState = {
      projects: [project('project-a')],
      currentProjectId: 'project-a',
      screen: 'image',
    };

    const next = reconcileSyncedProjectCatalog(state, [project('project-b')]);

    expect(next.currentProjectId).toBeUndefined();
    expect(next.screen).toBe('projects');
  });
});
