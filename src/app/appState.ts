import type { WorkspaceView } from '../components/canvas/CanvasWorkspaceRail';
import type { Project } from '../types';
import { syncAppThemeFromStorage } from '../theme/appTheme';
import { canvasProjectRepository } from '../utils/projectRepository';
import { readStorage, writeStorage } from '../utils/storage';

export type AppScreen = 'projects' | WorkspaceView | 'canvas-workspace' | 'agent';

export interface AppState {
  projects: Project[];
  currentProjectId?: string;
  screen: AppScreen;
  returnScreen?: 'projects' | 'canvas';
}

const CURRENT_SCREEN_KEY = 'dark-ai-current-screen-v1';

export const projectRepository = canvasProjectRepository;

export function scheduleAppIdle(callback: () => void, timeout = 1000) {
  if (typeof window === 'undefined') return () => {};

  const idleWindow = window as Window & {
    requestIdleCallback?: (callback: () => void, options?: { timeout?: number }) => number;
    cancelIdleCallback?: (handle: number) => void;
  };

  if (idleWindow.requestIdleCallback) {
    const handle = idleWindow.requestIdleCallback(callback, { timeout });
    return () => idleWindow.cancelIdleCallback?.(handle);
  }

  const handle = window.setTimeout(callback, 0);
  return () => window.clearTimeout(handle);
}

export function writeCurrentScreen(screen: AppScreen) {
  writeStorage(CURRENT_SCREEN_KEY, screen);
}

export function readCurrentScreen(hasCurrentProject: boolean): AppScreen {
  if (!hasCurrentProject) return 'projects';

  const screen = readStorage<unknown>(CURRENT_SCREEN_KEY, 'canvas');
  return screen === 'projects' ||
    screen === 'canvas-workspace' ||
    screen === 'canvas' ||
    screen === 'image' ||
    screen === 'video' ||
    screen === 'agent' ||
    screen === 'assets' ||
    screen === 'knowledge' ||
    screen === 'settings'
    ? screen
    : 'canvas';
}

export function syncCanvasThemeDataset() {
  syncAppThemeFromStorage();
}

export function getInitialAppState(): AppState {
  const projects = projectRepository.ensureProjectMigration();
  const currentProjectId = projectRepository.readCurrentProjectId();
  const hasCurrentProject = Boolean(currentProjectId && projects.some((project) => project.id === currentProjectId));

  if (!hasCurrentProject) {
    projectRepository.writeCurrentProjectId(undefined);
    projectRepository.writeCurrentView('projects');
  }

  return {
    projects,
    currentProjectId: hasCurrentProject ? currentProjectId : undefined,
    screen: readCurrentScreen(hasCurrentProject),
  };
}
