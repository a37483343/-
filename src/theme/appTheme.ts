export type AppThemeMode = 'dark';

export const APP_THEME_STORAGE_KEY = 'dark-ai-canvas-theme-mode-v1';

const DEFAULT_THEME_MODE: AppThemeMode = 'dark';

export function normalizeAppThemeMode(value: unknown): AppThemeMode {
  return 'dark';
}

export function readAppThemeMode(): AppThemeMode {
  if (typeof window === 'undefined') return DEFAULT_THEME_MODE;

  try {
    const storedValue = window.localStorage.getItem(APP_THEME_STORAGE_KEY);
    return storedValue ? normalizeAppThemeMode(JSON.parse(storedValue)) : DEFAULT_THEME_MODE;
  } catch {
    return DEFAULT_THEME_MODE;
  }
}

export function applyAppThemeMode(_mode: AppThemeMode, targetDocument?: Document) {
  const documentRef = targetDocument ?? (typeof document === 'undefined' ? undefined : document);
  if (!documentRef) return;

  const elements = [documentRef.documentElement, documentRef.body].filter(Boolean);
  elements.forEach((element) => {
    element.dataset.theme = 'dark';
    element.dataset.canvasTheme = 'dark';
  });
  documentRef.documentElement.style.colorScheme = 'dark';
}

export function bootstrapAppTheme() {
  applyAppThemeMode(DEFAULT_THEME_MODE);
  return DEFAULT_THEME_MODE;
}

export function syncAppThemeFromStorage() {
  applyAppThemeMode(DEFAULT_THEME_MODE);
}
