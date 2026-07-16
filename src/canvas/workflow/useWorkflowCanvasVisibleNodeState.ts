import { useEffect, useMemo, useRef } from 'react';
import type { CanvasSpatialIndex } from '../canvasSpatialIndex';
import { isCanvasImageLikeNode } from '../render/canvasRenderHeuristics';
import { resolveVisibleCanvasNodeIds } from '../render/canvasViewportVirtualization';
import type { CanvasRect } from '../features/viewport/viewportGeometry';
import type { CanvasEdgeData, CanvasNodeData } from '../../types';
import { timeCanvasPerf } from '../../utils/canvasPerf';
import { CANVAS_CULLING_OVERSCAN_SCREEN } from './workflowCanvasConstants';
import { BULK_SELECTION_FORCE_VISIBLE_LIMIT } from '../render/canvasSelectionPerformance';

interface UseWorkflowCanvasVisibleNodeStateOptions {
  nodes: CanvasNodeData[];
  canvasEdges: CanvasEdgeData[];
  nodeById: Map<string, CanvasNodeData>;
  nodeOrder: string[];
  spatialIndex: CanvasSpatialIndex;
  cullingEnabled: boolean;
  imageHeavyCullingEnabled: boolean;
  cullingRect: CanvasRect;
  imageCullingRect: CanvasRect;
  imageNodeCount: number;
  cullingOverscanScreen: number;
  selectedCanvasNodeIds: string[];
  selectedCanvasEdgeId?: string;
  edgeCutActionEdgeId?: string;
  menuNodeId?: string;
  connectionActionFromNodeId?: string;
}

function sameStringSet(left: ReadonlySet<string>, right: ReadonlySet<string>) {
  if (left === right) {
    return true;
  }
  if (left.size !== right.size) {
    return false;
  }
  for (const value of right) {
    if (!left.has(value)) {
      return false;
    }
  }
  return true;
}

function sameStringList(left: string[], right: string[]) {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

function stabilizeStringSet(next: Set<string>, previousRef: { current: Set<string> }) {
  const previous = previousRef.current;
  if (sameStringSet(previous, next)) {
    return previous;
  }
  previousRef.current = next;
  return next;
}

function stabilizeStringList(next: string[], previousRef: { current: string[] }) {
  const previous = previousRef.current;
  if (sameStringList(previous, next)) {
    return previous;
  }
  previousRef.current = next;
  return next;
}

export function useWorkflowCanvasVisibleNodeState({
  nodes,
  canvasEdges,
  nodeById,
  nodeOrder,
  spatialIndex,
  cullingEnabled,
  imageHeavyCullingEnabled,
  cullingRect,
  imageCullingRect,
  imageNodeCount,
  cullingOverscanScreen,
  selectedCanvasNodeIds,
  selectedCanvasEdgeId,
  edgeCutActionEdgeId,
  menuNodeId,
  connectionActionFromNodeId,
}: UseWorkflowCanvasVisibleNodeStateOptions) {
  const cullingPerfKeyRef = useRef('');
  const visibleCanvasNodeIdsRef = useRef(new Set<string>());
  const visibleNodeIdsRef = useRef<string[]>([]);
  const edgeById = useMemo(
    () => new Map(canvasEdges.map((edge) => [edge.id, edge])),
    [canvasEdges],
  );
  const nodeOrderRank = useMemo(
    () => new Map(nodeOrder.map((id, index) => [id, index])),
    [nodeOrder],
  );

  const forcedVisibleNodeIds = useMemo(() => {
    const ids = new Set<string>();
    if (selectedCanvasNodeIds.length <= BULK_SELECTION_FORCE_VISIBLE_LIMIT) {
      selectedCanvasNodeIds.forEach((id) => ids.add(id));
    }
    if (menuNodeId) {
      ids.add(menuNodeId);
    }
    if (connectionActionFromNodeId) {
      ids.add(connectionActionFromNodeId);
    }

    const forceEdgeEndpoints = (edgeId?: string) => {
      if (!edgeId) {
        return;
      }
      const edge = edgeById.get(edgeId);
      if (edge) {
        ids.add(edge.fromNodeId);
        ids.add(edge.toNodeId);
      }
    };
    forceEdgeEndpoints(selectedCanvasEdgeId);
    forceEdgeEndpoints(edgeCutActionEdgeId);
    return ids;
  }, [
    connectionActionFromNodeId,
    edgeById,
    edgeCutActionEdgeId,
    menuNodeId,
    selectedCanvasEdgeId,
    selectedCanvasNodeIds,
  ]);

  const visibleCanvasNodeIds = useMemo(() => stabilizeStringSet(resolveVisibleCanvasNodeIds({
    cullingEnabled,
    imageHeavyCullingEnabled,
    nodes,
    nodeById,
    spatialIndex,
    cullingRect,
    imageCullingRect,
    forcedVisibleNodeIds,
  }), visibleCanvasNodeIdsRef), [
    cullingEnabled,
    cullingRect,
    forcedVisibleNodeIds,
    imageCullingRect,
    imageHeavyCullingEnabled,
    nodeById,
    nodes,
    spatialIndex,
  ]);

  const visibleNodes = useMemo(
    () => timeCanvasPerf('WorkflowCanvas.visibleNodes', () => (
      cullingEnabled
        ? Array.from(visibleCanvasNodeIds)
            .sort((left, right) => (nodeOrderRank.get(left) ?? 0) - (nodeOrderRank.get(right) ?? 0))
            .map((id) => nodeById.get(id))
            .filter((node): node is CanvasNodeData => Boolean(node))
        : nodes
    )),
    [cullingEnabled, nodeById, nodeOrderRank, nodes, visibleCanvasNodeIds],
  );

  const visibleNodeIds = useMemo(
    () => stabilizeStringList(visibleNodes.map((node) => node.id), visibleNodeIdsRef),
    [visibleNodes],
  );

  useEffect(() => {
    if (!import.meta.env.DEV || !cullingEnabled) {
      return;
    }
    const visibleImageNodes = visibleNodes.reduce((count, node) => (
      isCanvasImageLikeNode(node) ? count + 1 : count
    ), 0);
    const key = [
      nodes.length,
      imageNodeCount,
      visibleNodes.length,
      visibleImageNodes,
      forcedVisibleNodeIds.size,
      cullingOverscanScreen,
      imageHeavyCullingEnabled ? 'image-heavy' : 'node-heavy',
    ].join(':');
    if (cullingPerfKeyRef.current === key) {
      return;
    }
    cullingPerfKeyRef.current = key;
    console.info(
      `[canvas-perf] culling mode=${imageHeavyCullingEnabled ? 'image-heavy' : 'node-heavy'} nodes=${nodes.length} images=${imageNodeCount} visible=${visibleNodes.length} visibleImages=${visibleImageNodes} forced=${forcedVisibleNodeIds.size} imageOverscanScreen=${cullingOverscanScreen} nodeOverscanScreen=${CANVAS_CULLING_OVERSCAN_SCREEN}`,
    );
  }, [
    cullingEnabled,
    cullingOverscanScreen,
    forcedVisibleNodeIds.size,
    imageHeavyCullingEnabled,
    imageNodeCount,
    nodes.length,
    visibleNodes,
  ]);

  return {
    forcedVisibleNodeIds,
    visibleCanvasNodeIds,
    visibleNodeIds,
  };
}
