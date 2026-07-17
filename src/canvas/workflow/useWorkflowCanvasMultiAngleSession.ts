import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CanvasNodeData } from '../../types';
import { previewAssetIdsForNode } from '../features/image-preview/imagePreviewState';
import { readStorage, removeStorage, writeStorage } from '../../utils/storage';
import { CANVAS_UI_SESSION_KEY } from './workflowCanvasConstants';

interface CanvasUiSessionState {
  projectId: string;
  surface: 'multi-angle';
  nodeId: string;
}

interface UseWorkflowCanvasMultiAngleSessionOptions {
  currentProjectId?: string;
  nodeById: Map<string, CanvasNodeData>;
  selectCanvasNode: (id?: string, mode?: 'replace' | 'toggle' | 'add') => void;
  closeImagePreview: () => void;
}

export function useWorkflowCanvasMultiAngleSession({
  currentProjectId,
  nodeById,
  selectCanvasNode,
  closeImagePreview,
}: UseWorkflowCanvasMultiAngleSessionOptions) {
  const [multiAngleNodeId, setMultiAngleNodeId] = useState<string | null>(null);
  const hydratedProjectIdRef = useRef<string | undefined>(undefined);
  const multiAngleNode = useMemo(
    () => (multiAngleNodeId ? nodeById.get(multiAngleNodeId) : undefined),
    [multiAngleNodeId, nodeById],
  );

  const openMultiAngleWorkspace = useCallback((nodeId: string) => {
    closeImagePreview();
    setMultiAngleNodeId(nodeId);
  }, [closeImagePreview]);

  const closeMultiAngleWorkspace = useCallback(() => setMultiAngleNodeId(null), []);

  useEffect(() => {
    if (multiAngleNodeId && !multiAngleNode) {
      setMultiAngleNodeId(null);
    }
  }, [multiAngleNode, multiAngleNodeId]);

  useEffect(() => {
    if (!currentProjectId || hydratedProjectIdRef.current === currentProjectId) {
      return;
    }
    hydratedProjectIdRef.current = currentProjectId;
    const session = readStorage<CanvasUiSessionState | undefined>(CANVAS_UI_SESSION_KEY, undefined);
    if (!session || session.projectId !== currentProjectId || session.surface !== 'multi-angle') {
      return;
    }
    const node = nodeById.get(session.nodeId);
    if (!node || !previewAssetIdsForNode(node).length) {
      removeStorage(CANVAS_UI_SESSION_KEY);
      return;
    }
    closeImagePreview();
    selectCanvasNode(node.id, 'replace');
    setMultiAngleNodeId(node.id);
  }, [closeImagePreview, currentProjectId, nodeById, selectCanvasNode]);

  useEffect(() => {
    if (!currentProjectId || hydratedProjectIdRef.current !== currentProjectId) {
      return;
    }
    if (!multiAngleNodeId) {
      const session = readStorage<CanvasUiSessionState | undefined>(CANVAS_UI_SESSION_KEY, undefined);
      if (session?.projectId === currentProjectId && session.surface === 'multi-angle') {
        removeStorage(CANVAS_UI_SESSION_KEY);
      }
      return;
    }
    if (!multiAngleNode || !previewAssetIdsForNode(multiAngleNode).length) {
      return;
    }
    writeStorage<CanvasUiSessionState>(CANVAS_UI_SESSION_KEY, {
      projectId: currentProjectId,
      surface: 'multi-angle',
      nodeId: multiAngleNodeId,
    });
  }, [currentProjectId, multiAngleNode, multiAngleNodeId]);

  return {
    multiAngleNode,
    multiAngleNodeId,
    openMultiAngleWorkspace,
    closeMultiAngleWorkspace,
  };
}
