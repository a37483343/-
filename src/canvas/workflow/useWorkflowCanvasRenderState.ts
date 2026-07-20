import { useMemo } from 'react';
import type { CanvasSpatialIndex } from '../canvasSpatialIndex';
import type { ReferenceInputSlot } from '../referenceInputSlots';
import { imageCullingOverscanScreenForCanvas } from '../render/canvasRenderHeuristics';
import { viewportWorldRect } from '../features/viewport/viewportGeometry';
import type {
  CanvasEdgeData,
  CanvasNodeData,
  CanvasSize,
  CanvasViewport,
} from '../../types';
import { useWorkflowCanvasEdgeLayerState } from './useWorkflowCanvasEdgeLayerState';
import { useWorkflowCanvasVisibleNodeState } from './useWorkflowCanvasVisibleNodeState';
import {
  CANVAS_CULLING_NODE_THRESHOLD,
  CANVAS_CULLING_OVERSCAN_SCREEN,
} from './workflowCanvasConstants';

interface UseWorkflowCanvasRenderStateOptions {
  nodes: CanvasNodeData[];
  canvasEdges: CanvasEdgeData[];
  nodeById: Map<string, CanvasNodeData>;
  nodeOrder: string[];
  inputReferenceSlotsByNodeId: Map<string, ReferenceInputSlot[]>;
  spatialIndex: CanvasSpatialIndex;
  canvasSize: CanvasSize;
  cullingViewport: CanvasViewport;
  selectedCanvasNodeIds: string[];
  selectedCanvasEdgeId?: string;
  edgeCutActionEdgeId?: string;
  menuNodeId?: string;
  connectionActionFromNodeId?: string;
  imageNodeCount: number;
  imageCullingNodeThreshold: number;
}

export function useWorkflowCanvasRenderState({
  nodes,
  canvasEdges,
  nodeById,
  nodeOrder,
  inputReferenceSlotsByNodeId,
  spatialIndex,
  canvasSize,
  cullingViewport,
  selectedCanvasNodeIds,
  selectedCanvasEdgeId,
  edgeCutActionEdgeId,
  menuNodeId,
  connectionActionFromNodeId,
  imageNodeCount,
  imageCullingNodeThreshold,
}: UseWorkflowCanvasRenderStateOptions) {
  const imageHeavyCullingEnabled = imageNodeCount >= imageCullingNodeThreshold;
  const cullingEnabled = nodes.length > CANVAS_CULLING_NODE_THRESHOLD || imageHeavyCullingEnabled;
  const cullingOverscanScreen = imageHeavyCullingEnabled
    ? imageCullingOverscanScreenForCanvas(canvasSize, imageNodeCount)
    : CANVAS_CULLING_OVERSCAN_SCREEN;
  const cullingRect = useMemo(
    () => viewportWorldRect(cullingViewport, canvasSize, cullingOverscanScreen),
    [canvasSize, cullingOverscanScreen, cullingViewport],
  );

  const {
    visibleCanvasNodeIds,
    visibleNodeIds,
  } = useWorkflowCanvasVisibleNodeState({
    nodes,
    canvasEdges,
    nodeById,
    nodeOrder,
    spatialIndex,
    cullingEnabled,
    imageHeavyCullingEnabled,
    cullingRect,
    imageCullingRect: cullingRect,
    imageNodeCount,
    cullingOverscanScreen,
    selectedCanvasNodeIds,
    selectedCanvasEdgeId,
    edgeCutActionEdgeId,
    menuNodeId,
    connectionActionFromNodeId,
  });

  const {
    nodeHandlePointForEdge,
    renderableCanvasEdges,
    visibleEdgeIds,
  } = useWorkflowCanvasEdgeLayerState({
    canvasEdges,
    nodeById,
    inputReferenceSlotsByNodeId,
    cullingEnabled,
    cullingRect,
    cullingViewport,
    visibleCanvasNodeIds,
    selectedCanvasNodeIds,
    selectedCanvasEdgeId,
    edgeCutActionEdgeId,
  });

  return {
    imageHeavyCullingEnabled,
    cullingEnabled,
    cullingOverscanScreen,
    cullingRect,
    visibleCanvasNodeIds,
    visibleNodeIds,
    nodeHandlePointForEdge,
    renderableCanvasEdges,
    visibleEdgeIds,
  };
}
