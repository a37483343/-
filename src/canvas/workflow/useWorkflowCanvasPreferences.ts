import { useCallback, useEffect, useRef, useState, type SetStateAction } from 'react';
import {
  isSpaceKeyEvent,
  shouldIgnoreSpacePanShortcut,
} from '../features/keyboard/useCanvasKeyboardShortcuts';
import type { CanvasPanMode } from '../../types';
import { useAppThemeStore } from '../../theme/appTheme';
import { readStorage, writeStorage } from '../../utils/storage';
import {
  CANVAS_PAN_MODE_KEY,
  KNOWLEDGE_PANEL_OPEN_KEY,
} from './workflowCanvasConstants';

export type CanvasThemeMode = 'dark' | 'light';

export function useWorkflowCanvasPreferences() {
  const [knowledgePanelOpen, setKnowledgePanelOpenState] = useState(() => readStorage(KNOWLEDGE_PANEL_OPEN_KEY, false));
  const themeMode = useAppThemeStore((state) => state.mode);
  const toggleThemeMode = useAppThemeStore((state) => state.toggleMode);
  const [canvasPanMode, setCanvasPanModeState] = useState<CanvasPanMode>(() => (
    readStorage<CanvasPanMode>(CANVAS_PAN_MODE_KEY, 'wheel') === 'space-left' ? 'space-left' : 'wheel'
  ));
  const [spacePanActive, setSpacePanActiveState] = useState(false);
  const canvasPanModeRef = useRef<CanvasPanMode>(canvasPanMode);
  const spacePanActiveRef = useRef(false);

  const setKnowledgePanelOpen = useCallback((next: SetStateAction<boolean>) => {
    setKnowledgePanelOpenState((current) => {
      const resolved = typeof next === 'function'
        ? (next as (value: boolean) => boolean)(current)
        : next;
      writeStorage(KNOWLEDGE_PANEL_OPEN_KEY, resolved);
      return resolved;
    });
  }, []);

  const setSpacePanActiveValue = useCallback((active: boolean) => {
    spacePanActiveRef.current = active;
    setSpacePanActiveState(active);
  }, []);

  const updateCanvasPanMode = useCallback((mode: CanvasPanMode) => {
    setCanvasPanModeState(mode);
    canvasPanModeRef.current = mode;
    if (mode !== 'space-left') {
      setSpacePanActiveValue(false);
    }
  }, [setSpacePanActiveValue]);

  useEffect(() => {
    canvasPanModeRef.current = canvasPanMode;
    writeStorage(CANVAS_PAN_MODE_KEY, canvasPanMode);
    if (canvasPanMode !== 'space-left') {
      setSpacePanActiveValue(false);
    }
  }, [canvasPanMode, setSpacePanActiveValue]);

  useEffect(() => {
    if (canvasPanMode !== 'space-left') {
      return undefined;
    }

    function handleSpacePanKeyDown(event: KeyboardEvent) {
      if (
        !isSpaceKeyEvent(event) ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        shouldIgnoreSpacePanShortcut(event.target)
      ) {
        return;
      }
      event.preventDefault();
      if (!spacePanActiveRef.current) {
        setSpacePanActiveValue(true);
      }
    }

    function handleSpacePanKeyUp(event: KeyboardEvent) {
      if (!isSpaceKeyEvent(event)) {
        return;
      }
      setSpacePanActiveValue(false);
    }

    function resetSpacePan() {
      setSpacePanActiveValue(false);
    }

    window.addEventListener('keydown', handleSpacePanKeyDown);
    window.addEventListener('keyup', handleSpacePanKeyUp);
    window.addEventListener('blur', resetSpacePan);

    return () => {
      window.removeEventListener('keydown', handleSpacePanKeyDown);
      window.removeEventListener('keyup', handleSpacePanKeyUp);
      window.removeEventListener('blur', resetSpacePan);
    };
  }, [canvasPanMode, setSpacePanActiveValue]);

  return {
    knowledgePanelOpen,
    setKnowledgePanelOpen,
    themeMode,
    toggleThemeMode,
    canvasPanMode,
    canvasPanModeRef,
    updateCanvasPanMode,
    spacePanActive,
    spacePanActiveRef,
  };
}
