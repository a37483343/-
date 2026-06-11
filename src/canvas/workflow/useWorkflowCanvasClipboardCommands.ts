import { useCallback, type MutableRefObject } from 'react';
import {
  createCanvasClipboardSnapshot,
  pasteCanvasClipboardSnapshot,
  type CanvasClipboard,
} from '../features/clipboard/canvasClipboard';
import type { ToastMessage } from '../../store/toastStore';
import type {
  CanvasEdgeData,
  CanvasNodeData,
  CanvasPoint,
} from '../../types';

type PushToast = (toast: Omit<ToastMessage, 'id'>) => void;

type AddImageFile = (
  file: File,
  position: CanvasPoint,
  options?: { quiet?: boolean },
) => Promise<CanvasNodeData | undefined>;

interface UseWorkflowCanvasClipboardCommandsOptions {
  canvasClipboardRef: MutableRefObject<CanvasClipboard | null>;
  nodesRef: MutableRefObject<CanvasNodeData[]>;
  canvasEdgesRef: MutableRefObject<CanvasEdgeData[]>;
  selectedCanvasNodeIdsRef: MutableRefObject<string[]>;
  addImageFile: AddImageFile;
  setCanvasGraph: (nodes: CanvasNodeData[], edges: CanvasEdgeData[]) => void;
  selectCanvasNodes: (ids: string[]) => void;
  createId: (prefix: string) => string;
  defaultMenuPosition: CanvasPoint | undefined;
  closeCreateMenu: () => void;
  closeConnectionActionMenu: () => void;
  pushToast: PushToast;
}

const DEFAULT_PASTE_POSITION: CanvasPoint = { x: 140, y: 140 };
const DEFAULT_CLIPBOARD_IMAGE_POSITION: CanvasPoint = { x: 160, y: 160 };

export function useWorkflowCanvasClipboardCommands({
  canvasClipboardRef,
  nodesRef,
  canvasEdgesRef,
  selectedCanvasNodeIdsRef,
  addImageFile,
  setCanvasGraph,
  selectCanvasNodes,
  createId,
  defaultMenuPosition,
  closeCreateMenu,
  closeConnectionActionMenu,
  pushToast,
}: UseWorkflowCanvasClipboardCommandsOptions) {
  const copyCanvasSelection = useCallback(() => {
    const selectedIds = selectedCanvasNodeIdsRef.current;
    const clipboard = createCanvasClipboardSnapshot({
      selectedIds,
      nodes: nodesRef.current,
      edges: canvasEdgesRef.current,
    });
    if (!clipboard) {
      return false;
    }

    canvasClipboardRef.current = clipboard;
    pushToast({
      tone: 'success',
      title: `已复制 ${clipboard.nodes.length} 个节点`,
      detail: '按 Ctrl+V 粘贴到画布。',
    });
    return true;
  }, [canvasClipboardRef, canvasEdgesRef, nodesRef, pushToast, selectedCanvasNodeIdsRef]);

  const pasteCanvasClipboard = useCallback(() => {
    const clipboard = canvasClipboardRef.current;
    if (!clipboard?.nodes.length) {
      return false;
    }

    const pasted = pasteCanvasClipboardSnapshot({
      clipboard,
      nodes: nodesRef.current,
      edges: canvasEdgesRef.current,
      createId,
    });

    setCanvasGraph(pasted.nodes, pasted.edges);
    const pastedNodes = pasted.pastedNodes;
    selectCanvasNodes(pastedNodes.map((node) => node.id));
    canvasClipboardRef.current = pasted.nextClipboard;
    closeCreateMenu();
    closeConnectionActionMenu();
    pushToast({
      tone: 'success',
      title: `已粘贴 ${pastedNodes.length} 个节点`,
    });
    return true;
  }, [
    canvasClipboardRef,
    canvasEdgesRef,
    closeConnectionActionMenu,
    closeCreateMenu,
    createId,
    nodesRef,
    pushToast,
    selectCanvasNodes,
    setCanvasGraph,
  ]);

  const pasteImageAt = useCallback(async (position = defaultMenuPosition ?? DEFAULT_PASTE_POSITION) => {
    try {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const type = item.types.find((value) => value.startsWith('image/'));
        if (type) {
          const blob = await item.getType(type);
          await addImageFile(new File([blob], 'pasted-image.png', { type }), position);
          return;
        }
      }
      pushToast({ tone: 'error', title: '剪贴板没有图片' });
    } catch {
      pushToast({
        tone: 'error',
        title: '无法读取剪贴板',
        detail: '浏览器可能未授权剪贴板读取。',
      });
    } finally {
      closeCreateMenu();
    }
  }, [addImageFile, closeCreateMenu, defaultMenuPosition, pushToast]);

  const pasteImageFromClipboard = useCallback((event: ClipboardEvent) => {
    const imageItem = Array.from(event.clipboardData?.items ?? []).find((item) => item.type.startsWith('image/'));
    if (!imageItem) {
      return;
    }
    event.preventDefault();
    const file = imageItem.getAsFile();
    if (file) {
      void addImageFile(file, DEFAULT_CLIPBOARD_IMAGE_POSITION);
    }
  }, [addImageFile]);

  return {
    copyCanvasSelection,
    pasteCanvasClipboard,
    pasteImageAt,
    pasteImageFromClipboard,
  };
}
