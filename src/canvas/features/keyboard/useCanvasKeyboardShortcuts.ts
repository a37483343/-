import { useEffect, type RefObject } from 'react';

function isEditableShortcutTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  return Boolean(target.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]')) ||
    target.isContentEditable;
}

function isAiAssistantTarget(target: EventTarget | null) {
  return target instanceof HTMLElement && Boolean(target.closest('.ai-assistant-sidebar'));
}

function isNodeInsideAiAssistant(node: Node | null) {
  if (!node) {
    return false;
  }
  const element = node instanceof HTMLElement ? node : node.parentElement;
  return Boolean(element?.closest('.ai-assistant-sidebar'));
}

function hasAiAssistantTextSelection() {
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed || !selection.rangeCount) {
    return false;
  }
  return isNodeInsideAiAssistant(selection.anchorNode) || isNodeInsideAiAssistant(selection.focusNode);
}

function shouldIgnoreCanvasKeyboardShortcut(target: EventTarget | null) {
  if (typeof document !== 'undefined' && document.querySelector('.image-edit-workspace, .shotblock-workspace-overlay')) {
    return true;
  }
  return isEditableShortcutTarget(target) || isAiAssistantTarget(target) || hasAiAssistantTextSelection();
}

export function shouldIgnoreSpacePanShortcut(target: EventTarget | null) {
  if (isEditableShortcutTarget(target) || isAiAssistantTarget(target)) {
    return true;
  }
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  return Boolean(target.closest('button, [role="button"], input, textarea, select, a, .canvas-float, .canvas-menu, .image-preview-modal, .image-edit-workspace, .shotblock-workspace-overlay'));
}

export function isSpaceKeyEvent(event: KeyboardEvent) {
  return event.code === 'Space' || event.key === ' ';
}

export function useCanvasKeyboardShortcuts({
  canvasRef,
  copyCanvasSelection,
  deleteSelectedCanvasItems,
  pasteCanvasClipboard,
  pasteImageFromClipboard,
  undoCanvas,
}: {
  canvasRef: RefObject<HTMLDivElement | null>;
  copyCanvasSelection: () => boolean;
  deleteSelectedCanvasItems: () => void | Promise<void>;
  pasteCanvasClipboard: () => boolean;
  pasteImageFromClipboard: (event: ClipboardEvent) => void;
  undoCanvas: () => boolean;
}) {
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (shouldIgnoreCanvasKeyboardShortcut(event.target)) {
        return;
      }
      const isUndoShortcut = event.ctrlKey &&
        !event.altKey &&
        !event.metaKey &&
        !event.shiftKey &&
        (event.code === 'KeyZ' || event.key.toLowerCase() === 'z');
      if (isUndoShortcut) {
        event.preventDefault();
        undoCanvas();
        return;
      }
      const isCopyShortcut = event.ctrlKey &&
        !event.altKey &&
        !event.metaKey &&
        !event.shiftKey &&
        (event.code === 'KeyC' || event.key.toLowerCase() === 'c');
      if (isCopyShortcut) {
        if (copyCanvasSelection()) {
          event.preventDefault();
        }
        return;
      }
      const isPasteShortcut = event.ctrlKey &&
        !event.altKey &&
        !event.metaKey &&
        !event.shiftKey &&
        (event.code === 'KeyV' || event.key.toLowerCase() === 'v');
      if (isPasteShortcut && pasteCanvasClipboard()) {
        event.preventDefault();
        return;
      }
      if (event.key !== 'Delete' && event.key !== 'Backspace') {
        return;
      }
      event.preventDefault();
      void deleteSelectedCanvasItems();
    }

    function handlePaste(event: ClipboardEvent) {
      if (!canvasRef.current) {
        return;
      }
      if (document.querySelector('.shotblock-workspace-overlay')) {
        return;
      }
      if (isEditableShortcutTarget(event.target) || isAiAssistantTarget(event.target)) {
        return;
      }
      pasteImageFromClipboard(event);
    }

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('paste', handlePaste);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('paste', handlePaste);
    };
  }, [canvasRef, copyCanvasSelection, deleteSelectedCanvasItems, pasteCanvasClipboard, pasteImageFromClipboard, undoCanvas]);
}
