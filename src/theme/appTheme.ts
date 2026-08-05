import { create } from 'zustand';

export type AppThemeMode = 'light' | 'dark';

export const APP_THEME_STORAGE_KEY = 'dark-ai-canvas-theme-mode-v1';

const DEFAULT_THEME_MODE: AppThemeMode = 'light';

export function normalizeAppThemeMode(value: unknown): AppThemeMode {
  return value === 'dark' ? 'dark' : 'light';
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

export function applyAppThemeMode(mode: AppThemeMode, targetDocument?: Document) {
  const documentRef = targetDocument ?? (typeof document === 'undefined' ? undefined : document);
  if (!documentRef) return;

  const elements = [documentRef.documentElement, documentRef.body].filter(Boolean);
  elements.forEach((element) => {
    element.dataset.theme = mode;
    element.dataset.canvasTheme = mode;
  });
  documentRef.documentElement.style.colorScheme = mode;
}

function persistAppThemeMode(mode: AppThemeMode) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(APP_THEME_STORAGE_KEY, JSON.stringify(mode));
  } catch {
    // Theme changes still apply when storage is unavailable.
  }
}

interface AppThemeStore {
  mode: AppThemeMode;
  setMode: (mode: AppThemeMode) => void;
  toggleMode: () => void;
}

export const useAppThemeStore = create<AppThemeStore>((set, get) => ({
  mode: readAppThemeMode(),
  setMode: (mode) => {
    persistAppThemeMode(mode);
    applyAppThemeMode(mode);
    set({ mode });
  },
  toggleMode: () => {
    const nextMode = get().mode === 'light' ? 'dark' : 'light';
    get().setMode(nextMode);
  },
}));

export function bootstrapAppTheme() {
  const mode = readAppThemeMode();
  applyAppThemeMode(mode);
  if (useAppThemeStore.getState().mode !== mode) {
    useAppThemeStore.setState({ mode });
  }
  return mode;
}

export function syncAppThemeFromStorage() {
  const mode = readAppThemeMode();
  applyAppThemeMode(mode);
  useAppThemeStore.setState({ mode });
}
