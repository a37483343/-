import { useEffect, type Dispatch, type SetStateAction } from 'react';
import type { GenerateImageInput } from '../../../services/llm';
import type { ImageMaskTool } from './ImageMaskOverlay';

interface ImageEditKeyboardShortcutsInput {
  running: boolean;
  onClose: () => void;
  undoEditState: () => void;
  redoEditState: () => void;
  setEditMode: Dispatch<SetStateAction<NonNullable<GenerateImageInput['editMode']>>>;
  setMaskTool: Dispatch<SetStateAction<ImageMaskTool>>;
  setBrushSize: Dispatch<SetStateAction<number>>;
  setCompareEnabled: Dispatch<SetStateAction<boolean>>;
  nudgeActiveLayer: (deltaX: number, deltaY: number) => void;
}

function isTypingTarget(target: EventTarget | null) {
  const element = target instanceof HTMLElement ? target : undefined;
  if (!element) {
    return false;
  }
  return element.closest('input, textarea, select, [contenteditable="true"]');
}

export function useImageEditKeyboardShortcuts({
  running,
  onClose,
  undoEditState,
  redoEditState,
  setEditMode,
  setMaskTool,
  setBrushSize,
  setCompareEnabled,
  nudgeActiveLayer,
}: ImageEditKeyboardShortcutsInput) {
  useEffect(() => {
    function handleWorkspaceKeyDown(event: KeyboardEvent) {
      const typing = isTypingTarget(event.target);
      const key = event.key.toLowerCase();
      if ((event.ctrlKey || event.metaKey) && key === 'z' && !typing) {
        event.preventDefault();
        if (event.shiftKey) {
          redoEditState();
        } else {
          undoEditState();
        }
        return;
      }
      if ((event.ctrlKey || event.metaKey) && key === 'y' && !typing) {
        event.preventDefault();
        redoEditState();
        return;
      }
      if (event.key === 'Escape' && !running && !typing) {
        onClose();
        return;
      }
      if (typing || event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }
      if (key === 'b') {
        setEditMode('brush');
        setMaskTool('brush');
        setCompareEnabled(false);
        return;
      }
      if (key === 'e') {
        setEditMode((mode) => mode === 'whole' ? 'brush' : mode);
        setMaskTool('eraser');
        setCompareEnabled(false);
        return;
      }
      if (event.key === '[') {
        event.preventDefault();
        setBrushSize((size) => Math.max(8, size - 4));
        return;
      }
      if (event.key === ']') {
        event.preventDefault();
        setBrushSize((size) => Math.min(120, size + 4));
        return;
      }
      const nudge = event.shiftKey ? 0.03 : 0.008;
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        nudgeActiveLayer(-nudge, 0);
      }
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        nudgeActiveLayer(nudge, 0);
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        nudgeActiveLayer(0, -nudge);
      }
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        nudgeActiveLayer(0, nudge);
      }
    }

    window.addEventListener('keydown', handleWorkspaceKeyDown);
    return () => window.removeEventListener('keydown', handleWorkspaceKeyDown);
  }, [
    nudgeActiveLayer,
    onClose,
    redoEditState,
    running,
    setBrushSize,
    setCompareEnabled,
    setEditMode,
    setMaskTool,
    undoEditState,
  ]);
}
