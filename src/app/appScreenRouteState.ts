import type { AppScreen } from './appState';

const CANVAS_ROUTE_SCREENS = new Set<AppScreen>([
  'canvas',
  'canvas-workspace',
  'video',
  'image',
  'agent',
  'assets',
  'knowledge',
  'settings',
]);

export function isCanvasRouteScreen(screen: AppScreen) {
  return CANVAS_ROUTE_SCREENS.has(screen);
}
