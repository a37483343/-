import { useCallback, useMemo, type MutableRefObject } from 'react';
import type { CanvasEdgeData, CanvasNodeData, CanvasSize } from '../../types';

interface UseWorkflowCanvasKnowledgeBridgeOptions {
  nodesRef: MutableRefObject<CanvasNodeData[]>;
  canvasEdgesRef: MutableRefObject<CanvasEdgeData[]>;
  canvasSize: CanvasSize;
}

export function useWorkflowCanvasKnowledgeBridge({
  nodesRef,
  canvasEdgesRef,
  canvasSize,
}: UseWorkflowCanvasKnowledgeBridgeOptions) {
  const getKnowledgeCanvasSnapshot = useCallback(() => ({
    nodes: nodesRef.current,
    edges: canvasEdgesRef.current,
  }), [canvasEdgesRef, nodesRef]);
  const knowledgePanelInitialPosition = useMemo(() => ({
    x: Math.max(16, canvasSize.width - 876),
    y: 86,
  }), [canvasSize.width]);

  return {
    getKnowledgeCanvasSnapshot,
    knowledgePanelInitialPosition,
  };
}
