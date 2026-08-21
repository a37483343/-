import type { Project } from '../types';
import type { AppState } from './appState';

export function reconcileSyncedProjectCatalog(state: AppState, projects: Project[]): AppState {
  if (!state.currentProjectId || projects.some((project) => project.id === state.currentProjectId)) {
    return { ...state, projects };
  }

  return {
    ...state,
    projects,
    currentProjectId: undefined,
    screen: 'projects',
    returnScreen: undefined,
  };
}
