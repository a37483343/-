import type { CanvasSpatialIndex } from '../canvasSpatialIndex';
import type { ReferenceInputSlot } from '../referenceInputSlots';
import type {
  CanvasEdgeData,
  CanvasNodeData,
  CanvasSize,
  CanvasViewport,
} from '../../types';
import { useWorkflowCanvasMinimap } from './useWorkflowCanvasMinimap';
import { useWorkflowCanvasRenderState } from './useWorkflowCanvasRenderState';
import {
  CANVAS_IMAGE_CULLING_NODE_THRESHOLD,
  CANVAS_RASTER_IMAGE_CULLING_NODE_THRESHOLD,
  CANVAS_RASTER_IMAGE_LAYER_ENABLED,
  CANVAS_RASTER_IMAGE_LAYER_MIN_IMAGES,
} from './workflowCanvasConstants';

interface UseWorkflowCanvasViewportRenderStateOptions {
  canvasPrefsShowMinimap: boolean;
  nodes: CanvasNodeData[];
  canvasEdges: CanvasEdgeData[];
  nodeById: Map<string, CanvasNodeData>;
  nodeOrder: string[];
  inputReferenceSlotsByNodeId: Map<string, ReferenceInputSlot[]>;
  spatialIndex: CanvasSpatialIndex;
  canvasSize: CanvasSize;
  liveViewport: CanvasViewport;
  cullingViewport: CanvasViewport;
  selectedCanvasNodeIds: string[];
  selectedCanvasEdgeId?: string;
  edgeCutActionEdgeId?: string;
  menuNodeId?: string;
  connectionActionFromNodeId?: string;
  imageNodeCount: number;
  focusViewportAtWorldPoint: (worldX: number, worldY: number) => void;
}

export function useWorkflowCanvasViewportRenderState({
  canvasPrefsShowMinimap,
  nodes,
  canvasEdges,
  nodeById,
  nodeOrder,
  inputReferenceSlotsByNodeId,
  spatialIndex,
  canvasSize,
  liveViewport,
  cullingViewport,
  selectedCanvasNodeIds,
  selectedCanvasEdgeId,
  edgeCutActionEdgeId,
  menuNodeId,
  connectionActionFromNodeId,
  imageNodeCount,
  focusViewportAtWorldPoint,
}: UseWorkflowCanvasViewportRenderStateOptions) {
  const rasterImageLayerEnabled =
    CANVAS_RASTER_IMAGE_LAYER_ENABLED && imageNodeCount >= CANVAS_RASTER_IMAGE_LAYER_MIN_IMAGES;
  const imageCullingNodeThreshold = rasterImageLayerEnabled
    ? CANVAS_RASTER_IMAGE_CULLING_NODE_THRESHOLD
    : CANVAS_IMAGE_CULLING_NODE_THRESHOLD;
  const {
    minimapNodes,
    minimapEdges,
    minimapViewportOverlayStyle,
    focusMinimapPoint,
  } = useWorkflowCanvasMinimap({
    showMinimap: canvasPrefsShowMinimap,
    nodes,
    selectedNodeIds: selectedCanvasNodeIds,
    edges: canvasEdges,
    canvasSize,
    viewport: liveViewport,
    focusViewportAtWorldPoint,
  });
  const renderState = useWorkflowCanvasRenderState({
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
  });

  return {
    rasterImageLayerEnabled,
    minimapNodes,
    minimapEdges,
    minimapViewportOverlayStyle,
    focusMinimapPoint,
    ...renderState,
  };
}
