import { useCallback, useMemo, useRef } from 'react';
import type { CanvasEdgeData, CanvasNodeData } from '../../types';

interface StableSelectedNodeSummary {
  id: string;
  title: string;
  type: CanvasNodeData['type'];
}

export function useStableEvent<T extends (...args: any[]) => unknown>(handler: T): T {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;
  return useCallback(((...args: Parameters<T>) => handlerRef.current(...args)) as T, []);
}

export function useLatestRef<T>(value: T) {
  const valueRef = useRef(value);
  valueRef.current = value;
  return valueRef;
}

export function useStableSelectedNodeSummaries(nodes: CanvasNodeData[]) {
  const summariesRef = useRef<StableSelectedNodeSummary[]>([]);
  const next = useMemo<StableSelectedNodeSummary[]>(() => nodes.map((node) => ({
    id: node.id,
    title: node.title,
    type: node.type,
  })), [nodes]);

  if (!sameSelectedNodeSummaryList(summariesRef.current, next)) {
    summariesRef.current = next;
  }

  return summariesRef.current;
}

export function useStableInspectorNode(node?: CanvasNodeData) {
  const nodeRef = useRef<CanvasNodeData | undefined>(node);
  if (!sameInspectorNode(nodeRef.current, node)) {
    nodeRef.current = node;
  }
  return nodeRef.current;
}

export function useStableKnowledgeGraph(nodes: CanvasNodeData[], edges: CanvasEdgeData[]) {
  const graphRef = useRef({ nodes, edges });
  if (!sameKnowledgeNodeList(graphRef.current.nodes, nodes) || !sameCanvasEdgeList(graphRef.current.edges, edges)) {
    graphRef.current = { nodes, edges };
  }
  return graphRef.current;
}

export function sameStringList(a?: string[], b?: string[]) {
  if (a === b) {
    return true;
  }
  if (!a || !b || a.length !== b.length) {
    return false;
  }
  return a.every((value, index) => value === b[index]);
}

function sameSelectedNodeSummaryList(a: StableSelectedNodeSummary[], b: StableSelectedNodeSummary[]) {
  if (a === b) {
    return true;
  }
  if (a.length !== b.length) {
    return false;
  }
  return a.every((item, index) => {
    const other = b[index];
    return item.id === other.id && item.title === other.title && item.type === other.type;
  });
}

function sameInspectorNode(a?: CanvasNodeData, b?: CanvasNodeData) {
  if (a === b) {
    return true;
  }
  if (!a || !b) {
    return false;
  }
  return a.id === b.id &&
    a.type === b.type &&
    a.title === b.title &&
    a.assetId === b.assetId &&
    a.prompt === b.prompt &&
    a.textOutput === b.textOutput &&
    a.displayAspectRatio === b.displayAspectRatio &&
    a.status === b.status &&
    a.error === b.error &&
    a.generationConfig === b.generationConfig &&
    a.referencedAssetIds === b.referencedAssetIds &&
    a.outputAssetIds === b.outputAssetIds &&
    a.generationHistory === b.generationHistory;
}

function sameKnowledgeNode(a: CanvasNodeData, b: CanvasNodeData) {
  return a.id === b.id &&
    a.type === b.type &&
    a.title === b.title &&
    a.assetId === b.assetId &&
    a.prompt === b.prompt &&
    a.textOutput === b.textOutput &&
    a.createdAt === b.createdAt &&
    a.generationConfig === b.generationConfig &&
    a.referencedAssetIds === b.referencedAssetIds &&
    a.outputAssetIds === b.outputAssetIds;
}

function sameKnowledgeNodeList(a: CanvasNodeData[], b: CanvasNodeData[]) {
  if (a === b) {
    return true;
  }
  if (a.length !== b.length) {
    return false;
  }
  return a.every((node, index) => sameKnowledgeNode(node, b[index]));
}

function sameCanvasEdgeList(a: CanvasEdgeData[], b: CanvasEdgeData[]) {
  if (a === b) {
    return true;
  }
  if (a.length !== b.length) {
    return false;
  }
  return a.every((edge, index) => {
    const other = b[index];
    return edge.id === other.id &&
      edge.fromNodeId === other.fromNodeId &&
      edge.fromHandle === other.fromHandle &&
      edge.fromPortId === other.fromPortId &&
      edge.toNodeId === other.toNodeId &&
      edge.toHandle === other.toHandle &&
      edge.toPortId === other.toPortId &&
      edge.type === other.type;
  });
}
