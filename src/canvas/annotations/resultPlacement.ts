import { GENERATED_IMAGE_NODE_SIZE_CONSTRAINTS, imagePreviewNodeSizeForAsset } from '../imageNodeSizing';
import { expandedRect, nodeRect, rectsIntersect } from '../features/viewport/viewportGeometry';
import type { CanvasNodeData, CanvasPoint, CanvasSize } from '../../types';
import type { ImageAssetRecord } from '../../utils/assetRepository';

const RESULT_NODE_MARGIN = 80;
const RESULT_NODE_SEARCH_LIMIT = 20;

function hasTargetDimensions(node: CanvasNodeData) {
  const dimensions = node.generationConfig?.targetDimensions;
  return Boolean(dimensions?.width && dimensions.height);
}

function sourceFrameSize(node: CanvasNodeData): CanvasSize {
  return {
    width: Math.max(1, Math.round(node.size.width)),
    height: Math.max(1, Math.round(node.size.height)),
  };
}

function candidateRect(position: CanvasPoint, size: CanvasSize) {
  return {
    left: position.x,
    top: position.y,
    right: position.x + size.width,
    bottom: position.y + size.height,
    centerX: position.x + size.width / 2,
    centerY: position.y + size.height / 2,
    width: size.width,
    height: size.height,
  };
}

export function annotatedResultNodeSize(asset: ImageAssetRecord, sourceNode: CanvasNodeData) {
  if (hasTargetDimensions(sourceNode)) {
    return sourceFrameSize(sourceNode);
  }

  const size = imagePreviewNodeSizeForAsset(asset, GENERATED_IMAGE_NODE_SIZE_CONSTRAINTS);
  if (!sourceNode.size.height || !size.height) {
    return size;
  }
  const height = Math.max(180, Math.min(sourceNode.size.height, 720));
  return {
    width: Math.round(size.width * (height / size.height)),
    height,
  };
}

export function annotatedPlaceholderNodeSize(sourceNode: CanvasNodeData): CanvasSize {
  if (hasTargetDimensions(sourceNode)) {
    return sourceFrameSize(sourceNode);
  }

  return {
    width: Math.max(220, Math.min(sourceNode.size.width, 720)),
    height: Math.max(180, Math.min(sourceNode.size.height, 720)),
  };
}

function placementForSize(
  sourceNode: CanvasNodeData,
  size: CanvasSize,
  nodes: CanvasNodeData[],
): { position: CanvasPoint; size: CanvasSize } {
  const sourceRect = nodeRect(sourceNode);
  const occupied = nodes
    .filter((node) => node.id !== sourceNode.id)
    .map((node) => expandedRect(nodeRect(node), 16));
  let position = {
    x: Math.round(sourceRect.right + RESULT_NODE_MARGIN),
    y: Math.round(sourceRect.top),
  };

  for (let attempt = 0; attempt < RESULT_NODE_SEARCH_LIMIT; attempt += 1) {
    const rect = expandedRect(candidateRect(position, size), 16);
    if (!occupied.some((occupiedRect) => rectsIntersect(rect, occupiedRect))) {
      return { position, size };
    }
    position = {
      x: Math.round(position.x + size.width + RESULT_NODE_MARGIN),
      y: position.y,
    };
  }

  return { position, size };
}

export function placementForAnnotatedPlaceholder(
  sourceNode: CanvasNodeData,
  nodes: CanvasNodeData[],
): { position: CanvasPoint; size: CanvasSize } {
  return placementForSize(sourceNode, annotatedPlaceholderNodeSize(sourceNode), nodes);
}

export function placementForAnnotatedResult(
  sourceNode: CanvasNodeData,
  resultAsset: ImageAssetRecord,
  nodes: CanvasNodeData[],
): { position: CanvasPoint; size: CanvasSize } {
  const size = annotatedResultNodeSize(resultAsset, sourceNode);
  return placementForSize(sourceNode, size, nodes);
}
