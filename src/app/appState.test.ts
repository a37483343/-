import { describe, expect, it } from 'vitest';
import type { Project } from '../types';
import { resolveInitialAppState } from './appState';

function project(id: string): Project {
  return {
    id,
    name: id,
    createdAt: 1,
    updatedAt: 1,
    revision: 0,
  };
}

describe('resolveInitialAppState', () => {
  it('uses the project in the URL instead of the globally stored project', () => {
    const state = resolveInitialAppState(
      [project('project-a'), project('project-b')],
      'project-b',
      'canvas',
      '/projects/project-a/operations/image',
    );

    expect(state.currentProjectId).toBe('project-a');
    expect(state.screen).toBe('image');
    expect(state.returnScreen).toBe('projects');
  });

  it('keeps the stored project for a legacy project-less route', () => {
    const state = resolveInitialAppState(
      [project('project-b')],
      'project-b',
      'image',
      '/operations/image',
    );

    expect(state.currentProjectId).toBe('project-b');
    expect(state.screen).toBe('image');
  });

  it('does not silently open another project for a missing routed project', () => {
    const state = resolveInitialAppState(
      [project('project-b')],
      'project-b',
      'image',
      '/projects/project-a/operations/image',
    );

    expect(state.currentProjectId).toBeUndefined();
    expect(state.screen).toBe('projects');
  });
});
