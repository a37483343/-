import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CanvasNodeData } from '../../types';
import { readStorage, removeStorage, writeStorage } from '../../utils/storage';
import { CANVAS_UI_SESSION_KEY } from './workflowCanvasConstants';

interface CanvasUiSessionState {
  projectId: string;
  surface: 'smart-layer';
  nodeId: string;
}

interface UseWorkflowCanvasSmartLayerSessionOptions {
  currentProjectId?: string;
  nodeById: Map<string, CanvasNodeData>;
  selectCanvasNode: (id?: string, mode?: 'replace' | 'toggle' | 'add') => void;
  closeImagePreview: () => void;
}

export function useWorkflowCanvasSmartLayerSession({
  currentProjectId,
  nodeById,
  selectCanvasNode,
  closeImagePreview,
}: UseWorkflowCanvasSmartLayerSessionOptions) {
  const [smartLayerNodeId, setSmartLayerNodeId] = useState<string | null>(null);
  const hydratedProjectIdRef = useRef<string | undefined>(undefined);
  const smartLayerNode = useMemo(
    () => (smartLayerNodeId ? nodeById.get(smartLayerNodeId) : undefined),
    [nodeById, smartLayerNodeId],
  );

  const openSmartLayerWorkspace = useCallback((nodeId: string) => {
    closeImagePreview();
    setSmartLayerNodeId(nodeId);
  }, [closeImagePreview]);
  const closeSmartLayerWorkspace = useCallback(() => setSmartLayerNodeId(null), []);

  useEffect(() => {
    if (smartLayerNodeId && (!smartLayerNode || smartLayerNode.type !== 'smart-layer')) {
      setSmartLayerNodeId(null);
    }
  }, [smartLayerNode, smartLayerNodeId]);

  useEffect(() => {
    if (!currentProjectId || hydratedProjectIdRef.current === currentProjectId) return;
    hydratedProjectIdRef.current = currentProjectId;
    const session = readStorage<CanvasUiSessionState | undefined>(CANVAS_UI_SESSION_KEY, undefined);
    if (!session || session.projectId !== currentProjectId || session.surface !== 'smart-layer') return;
    const node = nodeById.get(session.nodeId);
    if (!node || node.type !== 'smart-layer') {
      removeStorage(CANVAS_UI_SESSION_KEY);
      return;
    }
    closeImagePreview();
    selectCanvasNode(node.id, 'replace');
    setSmartLayerNodeId(node.id);
  }, [closeImagePreview, currentProjectId, nodeById, selectCanvasNode]);

  useEffect(() => {
    if (!currentProjectId || hydratedProjectIdRef.current !== currentProjectId) return;
    if (!smartLayerNodeId) {
      const session = readStorage<CanvasUiSessionState | undefined>(CANVAS_UI_SESSION_KEY, undefined);
      if (session?.projectId === currentProjectId && session.surface === 'smart-layer') {
        removeStorage(CANVAS_UI_SESSION_KEY);
      }
      return;
    }
    if (!smartLayerNode || smartLayerNode.type !== 'smart-layer') return;
    writeStorage<CanvasUiSessionState>(CANVAS_UI_SESSION_KEY, {
      projectId: currentProjectId,
      surface: 'smart-layer',
      nodeId: smartLayerNodeId,
    });
  }, [currentProjectId, smartLayerNode, smartLayerNodeId]);

  return {
    smartLayerNode,
    smartLayerNodeId,
    openSmartLayerWorkspace,
    closeSmartLayerWorkspace,
  };
}

