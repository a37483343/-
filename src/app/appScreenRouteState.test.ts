import { describe, expect, it } from 'vitest';

import { isCanvasRouteScreen } from './appScreenRouteState';

describe('isCanvasRouteScreen', () => {
  it.each(['canvas', 'canvas-workspace', 'assets', 'knowledge', 'settings'] as const)(
    'keeps the %s screen open under /canvas',
    (screen) => {
      expect(isCanvasRouteScreen(screen)).toBe(true);
    },
  );

  it.each(['projects', 'image', 'video', 'agent'] as const)(
    'redirects the %s screen to the canvas for /canvas',
    (screen) => {
      expect(isCanvasRouteScreen(screen)).toBe(false);
    },
  );
});
