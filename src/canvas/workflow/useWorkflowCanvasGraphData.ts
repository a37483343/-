import { useEffect, useMemo, useRef } from 'react';
import { buildCanvasSpatialIndex } from '../canvasSpatialIndex';
import { sameStringList, useLatestRef } from '../hooks/useStableCanvasValues';
import {
  selectCanvasEdges as selectCanvasDataEdges,
  selectCanvasNodes as selectCanvasDataNodes,
  useCanvasDataStore,
} from '../../stores/canvasDataStore';

export function useWorkflowCanvasGraphData() {
  const storedNodes = useCanvasDataStore(selectCanvasDataNodes);
  const nodes = useMemo(() => storedNodes.filter((node) => node.type !== 'api'), [storedNodes]);
  const canvasEdges = useCanvasDataStore(selectCanvasDataEdges);
  const nodeById = useMemo(
    () => new Map(nodes.map((node) => [node.id, node])),
    [nodes],
  );
  const spatialIndex = useMemo(() => buildCanvasSpatialIndex(nodes), [nodes]);
  const nodeOrderRef = useRef<string[]>([]);
  const nextNodeOrder = useMemo(() => nodes.map((node) => node.id), [nodes]);
  if (!sameStringList(nodeOrderRef.current, nextNodeOrder)) {
    nodeOrderRef.current = nextNodeOrder;
  }
  const nodeOrder = nodeOrderRef.current;
  const nodesRef = useRef(nodes);
  const canvasEdgesRef = useLatestRef(canvasEdges);
  const spatialIndexRef = useLatestRef(spatialIndex);

  useEffect(() => {
    nodesRef.current = nodes;
  }, [nodes]);

  return {
    nodes,
    canvasEdges,
    nodeById,
    nodeOrder,
    spatialIndex,
    nodesRef,
    canvasEdgesRef,
    spatialIndexRef,
  };
}
