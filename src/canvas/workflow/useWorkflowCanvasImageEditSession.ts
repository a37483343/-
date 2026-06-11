import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { previewAssetIdsForNode } from '../features/image-preview/imagePreviewState';
import type { CanvasNodeData } from '../../types';
import { readStorage, removeStorage, writeStorage } from '../../utils/storage';
import { CANVAS_UI_SESSION_KEY } from './workflowCanvasConstants';

interface CanvasUiSessionState {
  projectId: string;
  surface: 'image-edit';
  nodeId: string;
}

interface UseWorkflowCanvasImageEditSessionOptions {
  currentProjectId?: string;
  nodeById: Map<string, CanvasNodeData>;
  selectCanvasNode: (id?: string, mode?: 'replace' | 'toggle' | 'add') => void;
  closeImagePreview: () => void;
}

export function useWorkflowCanvasImageEditSession({
  currentProjectId,
  nodeById,
  selectCanvasNode,
  closeImagePreview,
}: UseWorkflowCanvasImageEditSessionOptions) {
  const [editingImageNodeId, setEditingImageNodeId] = useState<string | null>(null);
  const uiSessionHydratedProjectIdRef = useRef<string | undefined>(undefined);
  const editingImageNode = useMemo(
    () => (editingImageNodeId ? nodeById.get(editingImageNodeId) : undefined),
    [editingImageNodeId, nodeById],
  );

  const openImageEditWorkspace = useCallback((nodeId: string) => {
    closeImagePreview();
    setEditingImageNodeId(nodeId);
  }, [closeImagePreview]);

  const closeImageEditWorkspace = useCallback(() => {
    setEditingImageNodeId(null);
  }, []);

  useEffect(() => {
    if (editingImageNodeId && !editingImageNode) {
      setEditingImageNodeId(null);
    }
  }, [editingImageNode, editingImageNodeId]);

  useEffect(() => {
    if (!currentProjectId || uiSessionHydratedProjectIdRef.current === currentProjectId) {
      return;
    }

    uiSessionHydratedProjectIdRef.current = currentProjectId;
    const session = readStorage<CanvasUiSessionState | undefined>(CANVAS_UI_SESSION_KEY, undefined);
    if (
      !session ||
      session.projectId !== currentProjectId ||
      session.surface !== 'image-edit'
    ) {
      return;
    }

    const node = nodeById.get(session.nodeId);
    if (!node || !previewAssetIdsForNode(node).length) {
      removeStorage(CANVAS_UI_SESSION_KEY);
      return;
    }

    closeImagePreview();
    selectCanvasNode(node.id, 'replace');
    setEditingImageNodeId(node.id);
  }, [closeImagePreview, currentProjectId, nodeById, selectCanvasNode]);

  useEffect(() => {
    if (!currentProjectId || uiSessionHydratedProjectIdRef.current !== currentProjectId) {
      return;
    }

    if (!editingImageNodeId) {
      const session = readStorage<CanvasUiSessionState | undefined>(CANVAS_UI_SESSION_KEY, undefined);
      if (session?.projectId === currentProjectId && session.surface === 'image-edit') {
        removeStorage(CANVAS_UI_SESSION_KEY);
      }
      return;
    }

    if (!editingImageNode || !previewAssetIdsForNode(editingImageNode).length) {
      return;
    }

    writeStorage<CanvasUiSessionState>(CANVAS_UI_SESSION_KEY, {
      projectId: currentProjectId,
      surface: 'image-edit',
      nodeId: editingImageNodeId,
    });
  }, [currentProjectId, editingImageNode, editingImageNodeId]);

  return {
    editingImageNode,
    editingImageNodeId,
    setEditingImageNodeId,
    openImageEditWorkspace,
    closeImageEditWorkspace,
  };
}
