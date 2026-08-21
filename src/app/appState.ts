import type { WorkspaceView } from '../components/canvas/CanvasWorkspaceRail';
import type { Project } from '../types';
import { syncAppThemeFromStorage } from '../theme/appTheme';
import { canvasProjectRepository } from '../utils/projectRepository';
import { readSessionStorage, readStorage, writeSessionStorage, writeStorage } from '../utils/storage';
import { parseProjectScreenRoute } from './appScreenRouteState';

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
  writeSessionStorage(CURRENT_SCREEN_KEY, screen);
  writeStorage(CURRENT_SCREEN_KEY, screen);
}

export function readCurrentScreen(hasCurrentProject: boolean): AppScreen {
  if (!hasCurrentProject) return 'projects';

  const sessionScreen = readSessionStorage<unknown>(CURRENT_SCREEN_KEY, undefined);
  const screen = sessionScreen ?? readStorage<unknown>(CURRENT_SCREEN_KEY, 'canvas');
  if (sessionScreen === undefined) writeSessionStorage(CURRENT_SCREEN_KEY, screen);
  return screen === 'projects' ||
    screen === 'canvas-workspace' ||
    screen === 'canvas' ||
    screen === 'image' ||
    screen === 'video' ||
    screen === 'operations-video' ||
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

export function resolveInitialAppState(
  projects: Project[],
  storedProjectId: string | undefined,
  storedScreen: AppScreen,
  pathname: string,
): AppState {
  const route = parseProjectScreenRoute(pathname);
  const routedProjectExists = Boolean(
    route && projects.some((project) => project.id === route.projectId),
  );
  const storedProjectExists = Boolean(
    storedProjectId && projects.some((project) => project.id === storedProjectId),
  );

  if (route && !routedProjectExists) {
    return {
      projects,
      currentProjectId: undefined,
      screen: 'projects',
    };
  }

  const currentProjectId = routedProjectExists ? route?.projectId : storedProjectId;
  const hasCurrentProject = routedProjectExists || storedProjectExists;

  return {
    projects,
    currentProjectId: hasCurrentProject ? currentProjectId : undefined,
    screen: routedProjectExists ? route!.screen : (hasCurrentProject ? storedScreen : 'projects'),
    returnScreen: routedProjectExists ? 'projects' : undefined,
  };
}

export function getInitialAppState(): AppState {
  const projects = projectRepository.ensureProjectMigration();
  const storedProjectId = projectRepository.readCurrentProjectId();
  const storedProjectExists = Boolean(
    storedProjectId && projects.some((project) => project.id === storedProjectId),
  );
  const pathname = typeof window === 'undefined' ? '/' : window.location.pathname;
  const route = parseProjectScreenRoute(pathname);
  const state = resolveInitialAppState(
    projects,
    storedProjectId,
    readCurrentScreen(storedProjectExists),
    pathname,
  );

  if (route && state.currentProjectId) {
    projectRepository.writeCurrentProjectId(state.currentProjectId);
    projectRepository.writeCurrentView('canvas');
    writeCurrentScreen(state.screen);
  } else if (!storedProjectExists) {
    projectRepository.writeCurrentProjectId(undefined);
    projectRepository.writeCurrentView('projects');
  }

  return state;
}
