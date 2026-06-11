import type { CanvasSpatialIndex } from '../canvasSpatialIndex';
import type { CanvasRect } from '../features/viewport/viewportGeometry';
import type {
  CanvasEdgeData,
  CanvasNodeData,
} from '../../types';
import { useWorkflowCanvasNodeInputState } from './useWorkflowCanvasNodeInputState';
import { useWorkflowCanvasVisibleNodeState } from './useWorkflowCanvasVisibleNodeState';

interface UseWorkflowCanvasNodeLayerStateOptions {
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

export function useWorkflowCanvasNodeLayerState({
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
}: UseWorkflowCanvasNodeLayerStateOptions) {
  const {
    inputReferenceAssetIdsByNodeId,
    inputPreviewAssetIdsByNodeId,
    inputPreviewSourceStateByNodeId,
    inputReferenceSlotsByNodeId,
    inputSummaryByNodeId,
    inputTextSourcesByNodeId,
  } = useWorkflowCanvasNodeInputState({
    nodes,
    canvasEdges,
    nodeById,
  });

  const {
    visibleCanvasNodeIds,
    visibleNodeIds,
  } = useWorkflowCanvasVisibleNodeState({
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
  });

  return {
    inputReferenceAssetIdsByNodeId,
    inputPreviewAssetIdsByNodeId,
    inputPreviewSourceStateByNodeId,
    inputReferenceSlotsByNodeId,
    inputSummaryByNodeId,
    inputTextSourcesByNodeId,
    visibleCanvasNodeIds,
    visibleNodeIds,
  };
}
