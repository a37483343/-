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
  it('keeps the legacy dark and light values compatible', () => {
    expect(normalizeAppThemeMode('dark')).toBe('dark');
    expect(normalizeAppThemeMode('light')).toBe('light');
    expect(normalizeAppThemeMode('unknown')).toBe('light');
  });

  it('reads the existing canvas theme storage key', () => {
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (key: string) => key === APP_THEME_STORAGE_KEY ? JSON.stringify('dark') : null,
      },
    });

    expect(readAppThemeMode()).toBe('dark');
  });

  it('synchronizes the global and canvas-compatible datasets', () => {
    const documentElement = { dataset: {}, style: {} };
    const body = { dataset: {} };
    const targetDocument = { documentElement, body } as unknown as Document;

    applyAppThemeMode('light', targetDocument);

    expect(documentElement.dataset).toEqual({ theme: 'light', canvasTheme: 'light' });
    expect(documentElement.style).toEqual({ colorScheme: 'light' });
    expect(body.dataset).toEqual({ theme: 'light', canvasTheme: 'light' });
  });
});
