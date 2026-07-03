import { useCallback, useEffect, useRef } from 'react';
import { EdgeRenderController } from '../core/EdgeRenderController';
import type { CanvasEdgeData, CanvasNodeData, CanvasPoint, CanvasSize } from '../../types';

interface UseEdgeDomUpdaterOptions {
  nodes: CanvasNodeData[];
  edges: CanvasEdgeData[];
  nodeHandlePoint: (node: CanvasNodeData, handle: CanvasEdgeData['fromHandle']) => CanvasPoint;
  edgePath: (from: CanvasPoint, to: CanvasPoint) => string;
}

interface EdgeDomSyncOptions {
  syncHitPath?: boolean;
}

export function useEdgeDomUpdater({
  nodes,
  edges,
  nodeHandlePoint,
  edgePath,
}: UseEdgeDomUpdaterOptions) {
  const controllerRef = useRef<EdgeRenderController | null>(null);
  if (!controllerRef.current) {
    controllerRef.current = new EdgeRenderController({ nodeHandlePoint, edgePath });
    controllerRef.current.setGraph(nodes, edges);
  }
  controllerRef.current.setGeometry({ nodeHandlePoint, edgePath });

  useEffect(() => {
    controllerRef.current?.setNodes(nodes);
  }, [nodes]);

  useEffect(() => {
    controllerRef.current?.setEdges(edges);
  }, [edges]);

  const registerEdgeElement = useCallback((edgeId: string, kind: 'visible' | 'hit', element: SVGPathElement | null) => {
    controllerRef.current?.registerEdgeElement(edgeId, kind, element);
  }, []);

  const syncConnectedEdgeDomPositions = useCallback((
    changedIds: Set<string>,
    previewPositions?: Map<string, CanvasPoint> | null,
    previewSizes?: Map<string, CanvasSize> | null,
    options?: EdgeDomSyncOptions,
  ) => {
    return controllerRef.current?.syncConnectedEdges(changedIds, previewPositions, previewSizes, options) ?? 0;
  }, []);

  const syncEdgeDomPositions = useCallback((
    edgeIds: Iterable<string>,
    previewPositions?: Map<string, CanvasPoint> | null,
    previewSizes?: Map<string, CanvasSize> | null,
    options?: EdgeDomSyncOptions,
  ) => {
    return controllerRef.current?.syncEdges(edgeIds, previewPositions, previewSizes, options) ?? 0;
  }, []);

  return {
    registerEdgeElement,
    syncConnectedEdgeDomPositions,
    syncEdgeDomPositions,
  };
}
