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
  draggingCanvasNodeIds: string[];
}

export function useWorkflowCanvasVisibleNodeState({
  nodes,
  canvasEdges,
  nodeById,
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
  draggingCanvasNodeIds,
}: UseWorkflowCanvasVisibleNodeStateOptions) {
  const cullingPerfKeyRef = useRef('');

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
    draggingCanvasNodeIds.forEach((id) => ids.add(id));

    const forceEdgeEndpoints = (edgeId?: string) => {
      if (!edgeId) {
        return;
      }
      const edge = canvasEdges.find((item) => item.id === edgeId);
      if (edge) {
        ids.add(edge.fromNodeId);
        ids.add(edge.toNodeId);
      }
    };
    forceEdgeEndpoints(selectedCanvasEdgeId);
    forceEdgeEndpoints(edgeCutActionEdgeId);
    return ids;
  }, [
    canvasEdges,
    connectionActionFromNodeId,
    draggingCanvasNodeIds,
    edgeCutActionEdgeId,
    menuNodeId,
    selectedCanvasEdgeId,
    selectedCanvasNodeIds,
  ]);

  const visibleCanvasNodeIds = useMemo(() => resolveVisibleCanvasNodeIds({
    cullingEnabled,
    imageHeavyCullingEnabled,
    nodes,
    nodeById,
    spatialIndex,
    cullingRect,
    imageCullingRect,
    forcedVisibleNodeIds,
  }), [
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
      cullingEnabled ? nodes.filter((node) => visibleCanvasNodeIds.has(node.id)) : nodes
    )),
    [cullingEnabled, nodes, visibleCanvasNodeIds],
  );

  const visibleNodeIds = useMemo(
    () => visibleNodes.map((node) => node.id),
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
