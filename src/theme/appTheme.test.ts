import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  APP_THEME_STORAGE_KEY,
  applyAppThemeMode,
  normalizeAppThemeMode,
  readAppThemeMode,
} from './appTheme';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('app theme', () => {
  it('normalizes every stored value to dark mode', () => {
    expect(normalizeAppThemeMode('dark')).toBe('dark');
    expect(normalizeAppThemeMode('light')).toBe('dark');
    expect(normalizeAppThemeMode('unknown')).toBe('dark');
  });

  it('keeps legacy canvas theme storage on the dark mode path', () => {
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (key: string) => key === APP_THEME_STORAGE_KEY ? JSON.stringify('light') : null,
      },
    });

    expect(readAppThemeMode()).toBe('dark');
  });

  it('synchronizes the global and canvas-compatible datasets', () => {
    const documentElement = { dataset: {}, style: {} };
    const body = { dataset: {} };
    const targetDocument = { documentElement, body } as unknown as Document;

    applyAppThemeMode('dark', targetDocument);

    expect(documentElement.dataset).toEqual({ theme: 'dark', canvasTheme: 'dark' });
    expect(documentElement.style).toEqual({ colorScheme: 'dark' });
    expect(body.dataset).toEqual({ theme: 'dark', canvasTheme: 'dark' });
  });
});
