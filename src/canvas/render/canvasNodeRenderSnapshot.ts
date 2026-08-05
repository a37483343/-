import {
  isImagePreviewCollapsed,
  isImagePreviewHidden,
  previewAssetIdsForNode,
} from '../features/image-preview/imagePreviewState';
import type {
  CanvasGenerationAspectRatio,
  CanvasNodeData,
  CanvasNodeStatus,
  CanvasNodeType,
  CanvasPoint,
  CanvasSize,
} from '../../types';

export interface CanvasNodeRenderFrame {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CanvasNodeRenderSnapshot {
  id: string;
  type: CanvasNodeType;
  title: string;
  position: CanvasPoint;
  size: CanvasSize;
  status: CanvasNodeStatus;
  assetId?: string;
  previewAssetIds: string[];
  primaryAssetId?: string;
  displayAspectRatio?: CanvasGenerationAspectRatio;
  imagePreviewMode?: CanvasNodeData['imagePreviewMode'];
  generationMode?: NonNullable<CanvasNodeData['generationConfig']>['mode'];
  generationAspectRatio?: CanvasGenerationAspectRatio;
  generationImageSize?: NonNullable<CanvasNodeData['generationConfig']>['imageSize'];
  generationCount?: number;
  isGenerator: boolean;
  isResult: boolean;
  isImagePreview: boolean;
  isImageGenerator: boolean;
  isImageSurfaceNode: boolean;
  imageSurfaceHasVisual: boolean;
  compactEligible: boolean;
  compactFrame?: CanvasNodeRenderFrame;
  previewAspectRatio?: string;
  hasGeneratedPreviewFullBleed: boolean;
}

function isNodeRunning(status: CanvasNodeStatus) {
  return status === 'running' || status === 'generating';
}

function isModelCallNode(node: CanvasNodeData) {
  return node.type === 'model-call' || node.type === 'generator';
}

function isResultNode(node: CanvasNodeData) {
  return node.type === 'result' || node.type === 'image';
}

function samePoint(left: CanvasPoint, right: CanvasPoint) {
  return left.x === right.x && left.y === right.y;
}

function sameSize(left: CanvasSize, right: CanvasSize) {
  return left.width === right.width && left.height === right.height;
}

function sameStringList(left: string[], right: string[]) {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

function sameFrame(left?: CanvasNodeRenderFrame, right?: CanvasNodeRenderFrame) {
  if (!left || !right) {
    return left === right;
  }
  return left.x === right.x &&
    left.y === right.y &&
    left.width === right.width &&
    left.height === right.height;
}

function isAutoImageAspectRatio(ratio?: string) {
  return !ratio || ratio === 'auto';
}

function aspectRatioCssValue(ratio?: string) {
  if (isAutoImageAspectRatio(ratio)) {
    return undefined;
  }

  const normalizedRatio = ratio ?? '16:9';
  const [width = 16, height = 9] = normalizedRatio.split(':').map((part) => Number(part) || 1);
  return `${width} / ${height}`;
}

function numericAspectRatio(ratio?: string) {
  if (isAutoImageAspectRatio(ratio)) {
    return 1;
  }

  const [width = 16, height = 9] = (ratio ?? '16:9').split(':').map((part) => Number(part) || 1);
  return width / height;
}

function sizeForNumericAspectRatio(value: number) {
  const maxWidth = 560;
  const maxHeight = 520;
  const minWidth = 260;
  const minHeight = 180;

  if (value >= 1) {
    return {
      width: maxWidth,
      height: Math.max(minHeight, Math.round(maxWidth / value)),
    };
  }

  return {
    width: Math.max(minWidth, Math.round(maxHeight * value)),
    height: maxHeight,
  };
}

function imageGeneratorFrameHeight(width: number, ratio?: string) {
  const mediaWidth = Math.max(1, width - 18);
  return Math.round(mediaWidth / numericAspectRatio(ratio)) + 58;
}

function sizeForDisplayAspectRatio(ratio?: string) {
  if (isAutoImageAspectRatio(ratio)) {
    const width = 520;
    return { width, height: imageGeneratorFrameHeight(width, ratio) };
  }

  const [width = 16, height = 9] = (ratio ?? '16:9').split(':').map((part) => Number(part) || 1);
  const displaySize = sizeForNumericAspectRatio(width / height);
  return { width: displaySize.width, height: imageGeneratorFrameHeight(displaySize.width, ratio) };
}

function nodeConnectionFrame(node: CanvasNodeData): CanvasNodeRenderFrame {
  if (isModelCallNode(node) && node.generationConfig?.mode === 'image') {
    const displayAspectRatio = node.displayAspectRatio ?? node.generationConfig.aspectRatio;
    const displaySize = sizeForDisplayAspectRatio(displayAspectRatio);
    const width = Math.min(node.size.width, displaySize.width);
    const height = imageGeneratorFrameHeight(width, displayAspectRatio);
    return {
      x: node.position.x + Math.round((node.size.width - width) / 2),
      y: node.position.y,
      width,
      height,
    };
  }

  return {
    x: node.position.x,
    y: node.position.y,
    width: node.size.width,
    height: node.size.height,
  };
}

function nodePreviewAspectRatio(node: CanvasNodeData, isGenerator: boolean, isResult: boolean) {
  if (node.displayAspectRatio) {
    return aspectRatioCssValue(node.displayAspectRatio);
  }

  if (node.type === 'image' && node.size.width > 0 && node.size.height > 0) {
    return `${node.size.width} / ${node.size.height}`;
  }

  if (isGenerator && node.generationConfig?.mode === 'image') {
    return aspectRatioCssValue(node.generationConfig.aspectRatio);
  }

  if (node.generationConfig?.aspectRatio) {
    return aspectRatioCssValue(node.generationConfig.aspectRatio);
  }

  if (isResult && node.size.width > 0 && node.size.height > 0) {
    return `${node.size.width} / ${node.size.height}`;
  }

  return undefined;
}

export function createCanvasNodeRenderSnapshot(node: CanvasNodeData): CanvasNodeRenderSnapshot {
  const isGenerator = isModelCallNode(node);
  const isResult = isResultNode(node);
  const isImagePreview = node.type === 'image';
  const isImageGenerator = isGenerator && node.generationConfig?.mode === 'image';
  const previewAssetIds = previewAssetIdsForNode(node);
  const primaryAssetId = previewAssetIds[0];
  const imagePreviewHidden = isImagePreviewHidden(node);
  const imagePreviewCollapsed = isImagePreviewCollapsed(node);
  const imageSurfaceHasVisual = previewAssetIds.length > 0 || (isImageGenerator && previewAssetIds.length > 0);
  const isImageSurfaceNode = isImagePreview || isResult || isImageGenerator;
  const compactFrame = isImageGenerator && !imagePreviewHidden && !imagePreviewCollapsed
    ? nodeConnectionFrame(node)
    : undefined;

  return {
    id: node.id,
    type: node.type,
    title: node.title,
    position: node.position,
    size: node.size,
    status: node.status,
    assetId: node.assetId,
    previewAssetIds,
    primaryAssetId,
    displayAspectRatio: node.displayAspectRatio,
    imagePreviewMode: node.imagePreviewMode,
    generationMode: node.generationConfig?.mode,
    generationAspectRatio: node.generationConfig?.aspectRatio,
    generationImageSize: node.generationConfig?.imageSize,
    generationCount: node.generationConfig?.count,
    isGenerator,
    isResult,
    isImagePreview,
    isImageGenerator,
    isImageSurfaceNode,
    imageSurfaceHasVisual,
    compactEligible: Boolean(
      imageSurfaceHasVisual &&
        previewAssetIds.length > 0 &&
        !imagePreviewCollapsed &&
        !imagePreviewHidden &&
        !isNodeRunning(node.status),
    ),
    compactFrame,
    previewAspectRatio: nodePreviewAspectRatio(node, isGenerator, isResult),
    hasGeneratedPreviewFullBleed: Boolean(
      isImageGenerator &&
        primaryAssetId &&
        !imagePreviewHidden &&
        !imagePreviewCollapsed &&
        !isNodeRunning(node.status),
    ),
  };
}

export function sameCanvasNodeRenderSnapshot(
  left?: CanvasNodeRenderSnapshot,
  right?: CanvasNodeRenderSnapshot,
) {
  if (!left || !right) {
    return left === right;
  }

  return left.id === right.id &&
    left.type === right.type &&
    left.title === right.title &&
    samePoint(left.position, right.position) &&
    sameSize(left.size, right.size) &&
    left.status === right.status &&
    left.assetId === right.assetId &&
    sameStringList(left.previewAssetIds, right.previewAssetIds) &&
    left.primaryAssetId === right.primaryAssetId &&
    left.displayAspectRatio === right.displayAspectRatio &&
    left.imagePreviewMode === right.imagePreviewMode &&
    left.generationMode === right.generationMode &&
    left.generationAspectRatio === right.generationAspectRatio &&
    left.generationImageSize === right.generationImageSize &&
    left.generationCount === right.generationCount &&
    left.isGenerator === right.isGenerator &&
    left.isResult === right.isResult &&
    left.isImagePreview === right.isImagePreview &&
    left.isImageGenerator === right.isImageGenerator &&
    left.isImageSurfaceNode === right.isImageSurfaceNode &&
    left.imageSurfaceHasVisual === right.imageSurfaceHasVisual &&
    left.compactEligible === right.compactEligible &&
    sameFrame(left.compactFrame, right.compactFrame) &&
    left.previewAspectRatio === right.previewAspectRatio &&
    left.hasGeneratedPreviewFullBleed === right.hasGeneratedPreviewFullBleed;
}

export function indexCanvasNodeRenderSnapshots(
  nodes: CanvasNodeData[],
  previous: Record<string, CanvasNodeRenderSnapshot> = {},
) {
  return Object.fromEntries(nodes.map((node) => {
    const next = createCanvasNodeRenderSnapshot(node);
    const current = previous[node.id];
    return [node.id, sameCanvasNodeRenderSnapshot(current, next) ? current : next];
  })) as Record<string, CanvasNodeRenderSnapshot>;
}
