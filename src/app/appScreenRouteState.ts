import type { AppScreen } from './appState';

export interface ProjectScreenRoute {
  projectId: string;
  screen: Extract<AppScreen, 'image'>;
}

const PROJECT_IMAGE_ROUTE = /^\/projects\/([^/]+)\/operations\/image\/?$/;

const CANVAS_ROUTE_SCREENS = new Set<AppScreen>([
  'canvas',
  'canvas-workspace',
  'assets',
  'knowledge',
  'settings',
]);

export function isCanvasRouteScreen(screen: AppScreen) {
  return CANVAS_ROUTE_SCREENS.has(screen);
}

export function createProjectImageRoute(projectId: string) {
  return `/projects/${encodeURIComponent(projectId)}/operations/image`;
}

export function parseProjectScreenRoute(pathname: string): ProjectScreenRoute | undefined {
  const match = PROJECT_IMAGE_ROUTE.exec(pathname);
  if (!match) return undefined;

  try {
    const projectId = decodeURIComponent(match[1]).trim();
    if (!projectId || projectId.includes('/')) return undefined;
    return { projectId, screen: 'image' };
  } catch {
    return undefined;
  }
}
