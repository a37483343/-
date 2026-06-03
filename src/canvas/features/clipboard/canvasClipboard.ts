import type { CanvasEdgeData, CanvasNodeData } from '../../../types';

export interface CanvasClipboard {
  nodes: CanvasNodeData[];
  edges: CanvasEdgeData[];
  pasteCount: number;
}

export function cloneCanvasNode(node: CanvasNodeData): CanvasNodeData {
  return {
    ...node,
    position: { ...node.position },
    size: { ...node.size },
    generationConfig: node.generationConfig ? { ...node.generationConfig } : undefined,
    outputAssetIds: node.outputAssetIds ? [...node.outputAssetIds] : undefined,
    generationHistory: node.generationHistory?.map((item) => ({ ...item })),
  };
}

export function createCanvasClipboardSnapshot({
  selectedIds,
  nodes,
  edges,
}: {
  selectedIds: string[];
  nodes: CanvasNodeData[];
  edges: CanvasEdgeData[];
}): CanvasClipboard | undefined {
  if (!selectedIds.length) {
    return undefined;
  }

  const selectedIdSet = new Set(selectedIds);
  const selectedNodes = selectedIds
    .map((id) => nodes.find((node) => node.id === id))
    .filter(Boolean) as CanvasNodeData[];
  if (!selectedNodes.length) {
    return undefined;
  }

  return {
    nodes: selectedNodes.map(cloneCanvasNode),
    edges: edges
      .filter((edge) => selectedIdSet.has(edge.fromNodeId) && selectedIdSet.has(edge.toNodeId))
      .map((edge) => ({ ...edge })),
    pasteCount: 0,
  };
}

export function pasteCanvasClipboardSnapshot({
  clipboard,
  nodes,
  edges,
  createId,
  createdAt = new Date().toISOString(),
}: {
  clipboard: CanvasClipboard;
  nodes: CanvasNodeData[];
  edges: CanvasEdgeData[];
  createId: (prefix: string) => string;
  createdAt?: string;
}) {
  const offset = 48 * (clipboard.pasteCount + 1);
  const idMap = new Map(clipboard.nodes.map((node) => [node.id, createId(node.type)]));
  const pastedNodes = clipboard.nodes.map((node) => ({
    ...cloneCanvasNode(node),
    id: idMap.get(node.id)!,
    position: {
      x: node.position.x + offset,
      y: node.position.y + offset,
    },
    createdAt,
    updatedAt: createdAt,
  }));
  const pastedEdges = clipboard.edges.flatMap((edge) => {
    const fromNodeId = idMap.get(edge.fromNodeId);
    const toNodeId = idMap.get(edge.toNodeId);
    if (!fromNodeId || !toNodeId) {
      return [];
    }
    return [{
      ...edge,
      id: createId('edge'),
      fromNodeId,
      toNodeId,
    }];
  });

  return {
    nodes: [...nodes, ...pastedNodes],
    edges: [...edges, ...pastedEdges],
    pastedNodes,
    pastedEdges,
    nextClipboard: {
      ...clipboard,
      pasteCount: clipboard.pasteCount + 1,
    },
  };
}
