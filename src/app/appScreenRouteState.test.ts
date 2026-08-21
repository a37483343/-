import { describe, expect, it } from 'vitest';

import {
  createProjectImageRoute,
  isCanvasRouteScreen,
  parseProjectScreenRoute,
} from './appScreenRouteState';

describe('isCanvasRouteScreen', () => {
  it.each(['canvas', 'canvas-workspace', 'assets', 'knowledge', 'settings'] as const)(
    'keeps the %s screen open under /canvas',
    (screen) => {
      expect(isCanvasRouteScreen(screen)).toBe(true);
    },
  );

  it.each(['projects', 'image', 'video', 'operations-video', 'agent'] as const)(
    'redirects the %s screen to the canvas for /canvas',
    (screen) => {
      expect(isCanvasRouteScreen(screen)).toBe(false);
    },
  );
});

describe('project-scoped screen routes', () => {
  it('round-trips an image workspace project id', () => {
    const path = createProjectImageRoute('project-a 1');

    expect(path).toBe('/projects/project-a%201/operations/image');
    expect(parseProjectScreenRoute(path)).toEqual({
      projectId: 'project-a 1',
      screen: 'image',
    });
  });

  it('does not treat the legacy project-less workspace path as project scoped', () => {
    expect(parseProjectScreenRoute('/operations/image')).toBeUndefined();
  });

  it.each([
    '/projects//operations/image',
    '/projects/project-a/operations/video',
    '/projects/%E0%A4%A/operations/image',
    '/projects/project%2Fa/operations/image',
  ])('rejects an invalid project workspace route: %s', (path) => {
    expect(parseProjectScreenRoute(path)).toBeUndefined();
  });
});
