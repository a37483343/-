import type { CanvasEdgeData } from '../types';

export type CanvasEdgeIndex = Map<string, string[]>;

export function buildCanvasEdgeIndex(edges: CanvasEdgeData[]): CanvasEdgeIndex {
  const index: CanvasEdgeIndex = new Map();
  edges.forEach((edge) => {
    const fromEdges = index.get(edge.fromNodeId) ?? [];
    fromEdges.push(edge.id);
    index.set(edge.fromNodeId, fromEdges);

    if (edge.toNodeId !== edge.fromNodeId) {
      const toEdges = index.get(edge.toNodeId) ?? [];
      toEdges.push(edge.id);
      index.set(edge.toNodeId, toEdges);
    }
  });
  return index;
}

export function connectedEdgeIdsForNodes(index: CanvasEdgeIndex, nodeIds: Iterable<string>) {
  const edgeIds = new Set<string>();
  for (const nodeId of nodeIds) {
    index.get(nodeId)?.forEach((edgeId) => edgeIds.add(edgeId));
  }
  return edgeIds;
}
