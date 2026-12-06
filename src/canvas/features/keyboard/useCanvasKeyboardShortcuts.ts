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
  if (typeof document !== 'undefined' && document.querySelector('.image-edit-workspace')) {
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
  return Boolean(target.closest('button, [role="button"], input, textarea, select, a, .canvas-float, .canvas-menu, .image-preview-modal, .image-edit-workspace'));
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
  redoCanvas,
  selectAllNodes,
  duplicateSelection,
  zoomIn,
  zoomOut,
  resetZoom,
}: {
  canvasRef: RefObject<HTMLDivElement | null>;
  copyCanvasSelection: () => boolean;
  deleteSelectedCanvasItems: () => void | Promise<void>;
  pasteCanvasClipboard: () => boolean;
  pasteImageFromClipboard: (event: ClipboardEvent) => void;
  undoCanvas: () => boolean;
  redoCanvas?: () => boolean;
  selectAllNodes?: () => void;
  duplicateSelection?: () => void;
  zoomIn?: () => void;
  zoomOut?: () => void;
  resetZoom?: () => void;
}) {
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (shouldIgnoreCanvasKeyboardShortcut(event.target)) {
        return;
      }
      const isMod = event.ctrlKey || event.metaKey;

      // Redo: Cmd/Ctrl + Shift + Z OR Ctrl + Y
      const isRedoShortcut = (isMod && event.shiftKey && !event.altKey && (event.code === 'KeyZ' || event.key.toLowerCase() === 'z')) ||
        (!event.metaKey && event.ctrlKey && !event.shiftKey && !event.altKey && (event.code === 'KeyY' || event.key.toLowerCase() === 'y'));
      if (isRedoShortcut) {
        event.preventDefault();
        redoCanvas?.();
        return;
      }

      // Undo: Cmd/Ctrl + Z
      const isUndoShortcut = isMod && !event.shiftKey && !event.altKey && (event.code === 'KeyZ' || event.key.toLowerCase() === 'z');
      if (isUndoShortcut) {
        event.preventDefault();
        undoCanvas();
        return;
      }

      // Select All: Cmd/Ctrl + A
      const isSelectAllShortcut = isMod && !event.shiftKey && !event.altKey && (event.code === 'KeyA' || event.key.toLowerCase() === 'a');
      if (isSelectAllShortcut && selectAllNodes) {
        event.preventDefault();
        selectAllNodes();
        return;
      }

      // Duplicate: Cmd/Ctrl + D
      const isDuplicateShortcut = isMod && !event.shiftKey && !event.altKey && (event.code === 'KeyD' || event.key.toLowerCase() === 'd');
      if (isDuplicateShortcut && duplicateSelection) {
        event.preventDefault();
        duplicateSelection();
        return;
      }

      // Copy: Cmd/Ctrl + C
      const isCopyShortcut = isMod && !event.shiftKey && !event.altKey && (event.code === 'KeyC' || event.key.toLowerCase() === 'c');
      if (isCopyShortcut) {
        if (copyCanvasSelection()) {
          event.preventDefault();
        }
        return;
      }

      // Paste: Cmd/Ctrl + V
      const isPasteShortcut = isMod && !event.shiftKey && !event.altKey && (event.code === 'KeyV' || event.key.toLowerCase() === 'v');
      if (isPasteShortcut && pasteCanvasClipboard()) {
        event.preventDefault();
        return;
      }

      // Zoom In: Cmd/Ctrl + '=' or '+'
      if (isMod && (event.key === '=' || event.key === '+') && zoomIn) {
        event.preventDefault();
        zoomIn();
        return;
      }

      // Zoom Out: Cmd/Ctrl + '-'
      if (isMod && event.key === '-' && zoomOut) {
        event.preventDefault();
        zoomOut();
        return;
      }

      // Zoom to Fit / Reset: Cmd/Ctrl + '0'
      if (isMod && event.key === '0' && resetZoom) {
        event.preventDefault();
        resetZoom();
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
  }, [
    canvasRef,
    copyCanvasSelection,
    deleteSelectedCanvasItems,
    duplicateSelection,
    pasteCanvasClipboard,
    pasteImageFromClipboard,
    redoCanvas,
    resetZoom,
    selectAllNodes,
    undoCanvas,
    zoomIn,
    zoomOut,
  ]);
}
