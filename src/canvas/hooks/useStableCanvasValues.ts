import { useCallback, useMemo, useRef } from 'react';
import type { CanvasNodeData } from '../../types';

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
