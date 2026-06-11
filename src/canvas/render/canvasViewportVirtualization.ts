import type { CanvasSpatialIndex } from '../canvasSpatialIndex';
import {
  nodeRect,
  rectsIntersect,
  type CanvasRect,
} from '../features/viewport/viewportGeometry';
import type { CanvasNodeData } from '../../types';
import { isCanvasImageLikeNode } from './canvasRenderHeuristics';

interface ResolveVisibleCanvasNodeIdsInput {
  cullingEnabled: boolean;
  imageHeavyCullingEnabled: boolean;
  nodes: CanvasNodeData[];
  nodeById: Map<string, CanvasNodeData>;
  spatialIndex: CanvasSpatialIndex;
  cullingRect: CanvasRect;
  imageCullingRect: CanvasRect;
  forcedVisibleNodeIds: Set<string>;
}

export function resolveVisibleCanvasNodeIds({
  cullingEnabled,
  imageHeavyCullingEnabled,
  nodes,
  nodeById,
  spatialIndex,
  cullingRect,
  imageCullingRect,
  forcedVisibleNodeIds,
}: ResolveVisibleCanvasNodeIdsInput) {
  if (!cullingEnabled) {
    return new Set(nodes.map((node) => node.id));
  }

  const ids = new Set<string>();
  spatialIndex.queryRect(cullingRect).forEach((node) => {
    if (
      imageHeavyCullingEnabled &&
      isCanvasImageLikeNode(node) &&
      !rectsIntersect(nodeRect(node), imageCullingRect)
    ) {
      return;
    }
    ids.add(node.id);
  });

  forcedVisibleNodeIds.forEach((id) => {
    if (nodeById.has(id)) {
      ids.add(id);
    }
  });

  return ids;
}
