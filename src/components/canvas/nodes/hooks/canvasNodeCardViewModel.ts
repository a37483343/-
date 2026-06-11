import type { CSSProperties } from 'react';
import { AGENT_COMPACT_NODE_SIZE, nodeConnectionFrame, sizeForDisplayAspectRatio } from '../../../../canvas/render/canvasNodeGeometry';
import { isNodeError, isNodeRunning } from '../../../../canvas/features/execution/nodeRunState';
import type { CanvasGenerationConfig, CanvasNodeData } from '../../../../types';

export const AGENT_SELECTED_NODE_WIDTH = 430;
export const AGENT_SELECTED_NODE_MIN_HEIGHT = 236;

export interface CanvasNodeSurfaceViewModel {
  isImagePreview: boolean;
  isImageGenerator: boolean;
  lightweightImageDragRendering: boolean;
  lightweightImageNode: boolean;
  imageSurfaceHasVisual: boolean;
  isImageSurfaceNode: boolean;
  compactImageSurface: boolean;
}

export function buildCanvasNodeSurfaceViewModel({
  node,
  selected,
  isDragging,
  isGenerator,
  isResult,
  imagePreviewCollapsed,
  imagePreviewHidden,
  nodePreviewAssetIds,
  rasterImageLayerEnabled,
  config,
}: {
  node: CanvasNodeData;
  selected: boolean;
  isDragging: boolean;
  isGenerator: boolean;
  isResult: boolean;
  imagePreviewCollapsed: boolean;
  imagePreviewHidden: boolean;
  nodePreviewAssetIds: string[];
  rasterImageLayerEnabled: boolean;
  config?: CanvasNodeData['generationConfig'];
}): CanvasNodeSurfaceViewModel {
  const isImagePreview = node.type === 'image';
  const isImageGenerator = isGenerator && config?.mode === 'image';
  const lightweightImageDragRendering = Boolean(
    isDragging &&
      (
        isImagePreview ||
        isResult ||
        isImageGenerator
      ),
  );
  const lightweightImageNode = Boolean(
    isImagePreview &&
      rasterImageLayerEnabled &&
      !selected &&
      !imagePreviewCollapsed &&
      !imagePreviewHidden,
  );
  const imageSurfaceHasVisual = isImagePreview || isResult || (isImageGenerator && nodePreviewAssetIds.length > 0);
  const isImageSurfaceNode = isImagePreview || isResult || isImageGenerator;
  const compactImageSurface = Boolean(
    imageSurfaceHasVisual &&
      !selected &&
      !imagePreviewCollapsed &&
      !imagePreviewHidden &&
      !isNodeRunning(node.status),
  );

  return {
    isImagePreview,
    isImageGenerator,
    lightweightImageDragRendering,
    lightweightImageNode,
    imageSurfaceHasVisual,
    isImageSurfaceNode,
    compactImageSurface,
  };
}

export function buildCanvasNodeFrameViewModel({
  node,
  selected,
  isAgent,
  isImagePreview,
  isGenerator,
  config,
  selectedDisplayAspectRatio,
}: {
  node: CanvasNodeData;
  selected: boolean;
  isAgent: boolean;
  isImagePreview: boolean;
  isGenerator: boolean;
  config?: CanvasGenerationConfig;
  selectedDisplayAspectRatio: CanvasGenerationConfig['aspectRatio'];
}) {
  const mediaShellStyle = isGenerator && config?.mode === 'image'
    ? ({ width: `min(100%, ${sizeForDisplayAspectRatio(selectedDisplayAspectRatio).width}px)`, marginInline: 'auto' } as CSSProperties)
    : undefined;
  const imageGeneratorFrame = isGenerator && config?.mode === 'image'
    ? nodeConnectionFrame(node)
    : undefined;
  const imageGeneratorFrameOffset = imageGeneratorFrame
    ? Math.max(0, imageGeneratorFrame.x - node.position.x)
    : 0;
  const compactImageGeneratorFrame = imageGeneratorFrame && !selected ? imageGeneratorFrame : undefined;
  const compactAgentFrame = isAgent && !selected;
  const selectedAgentFrame = isAgent && selected;
  const nodeStyle = isImagePreview
    ? ({ width: node.size.width, height: node.size.height } as CSSProperties)
    : compactAgentFrame
      ? ({
          width: AGENT_COMPACT_NODE_SIZE.width,
          minHeight: AGENT_COMPACT_NODE_SIZE.height,
          height: AGENT_COMPACT_NODE_SIZE.height,
          '--node-title-left': '0px',
          '--node-title-max-width': `${AGENT_COMPACT_NODE_SIZE.width}px`,
        } as CSSProperties)
    : selectedAgentFrame
      ? ({
          width: AGENT_SELECTED_NODE_WIDTH,
          minHeight: AGENT_SELECTED_NODE_MIN_HEIGHT,
          '--node-title-left': '0px',
          '--node-title-max-width': `${AGENT_SELECTED_NODE_WIDTH}px`,
        } as CSSProperties)
    : compactImageGeneratorFrame
      ? ({
          width: compactImageGeneratorFrame.width,
          height: compactImageGeneratorFrame.height,
          minHeight: compactImageGeneratorFrame.height,
          marginLeft: Math.max(0, compactImageGeneratorFrame.x - node.position.x),
          '--node-title-left': '0px',
          '--node-title-max-width': `${compactImageGeneratorFrame.width}px`,
          '--node-delete-left': `${Math.max(8, compactImageGeneratorFrame.width - 36)}px`,
        } as CSSProperties)
      : ({
          width: node.size.width,
          minHeight: node.size.height,
          ...(imageGeneratorFrame
            ? {
                '--node-title-left': `${imageGeneratorFrameOffset}px`,
                '--node-title-max-width': `${imageGeneratorFrame.width}px`,
                '--node-delete-left': `${Math.max(8, imageGeneratorFrameOffset + imageGeneratorFrame.width - 36)}px`,
              }
            : {}),
        } as CSSProperties);

  return {
    mediaShellStyle,
    nodeStyle,
  };
}

export function buildCanvasNodeClassName({
  node,
  selected,
  isDragging,
  isConnectTarget,
  isMetaInstruction,
  isGenerator,
  config,
  hasGeneratedPreviewFullBleed,
  isCodexAgent,
  rasterImageLayerEnabled,
  isImageSurfaceNode,
  compactImageSurface,
  lightweightImageNode,
  lightweightImageDragRendering,
  imagePreviewHidden,
  imagePreviewCollapsed,
}: {
  node: CanvasNodeData;
  selected: boolean;
  isDragging: boolean;
  isConnectTarget?: boolean;
  isMetaInstruction: boolean;
  isGenerator: boolean;
  config?: CanvasNodeData['generationConfig'];
  hasGeneratedPreviewFullBleed: boolean;
  isCodexAgent: boolean;
  rasterImageLayerEnabled: boolean;
  isImageSurfaceNode: boolean;
  compactImageSurface: boolean;
  lightweightImageNode: boolean;
  lightweightImageDragRendering: boolean;
  imagePreviewHidden: boolean;
  imagePreviewCollapsed: boolean;
}) {
  return [
    'free-node',
    'canvas-node',
    `free-node--${node.type}`,
    isMetaInstruction ? 'ecommerce-poster-node' : '',
    selected ? 'is-selected' : '',
    selected ? 'selected' : '',
    isDragging ? 'is-dragging-node' : '',
    isConnectTarget ? 'is-connect-target' : '',
    isGenerator ? 'generator-node' : '',
    isGenerator && config ? `generator-node--${config.mode}` : '',
    hasGeneratedPreviewFullBleed ? 'is-generated-preview-full-bleed' : '',
    isCodexAgent ? 'is-codex-agent' : '',
    rasterImageLayerEnabled ? 'uses-raster-image-layer' : '',
    isImageSurfaceNode ? 'is-image-surface-node' : '',
    compactImageSurface ? 'is-compact-image-surface' : '',
    lightweightImageNode ? 'is-lightweight-image-node' : '',
    lightweightImageDragRendering ? 'is-lightweight-drag-node' : '',
    imagePreviewHidden ? 'is-image-preview-hidden' : '',
    imagePreviewCollapsed ? 'is-image-preview-collapsed' : '',
    isNodeRunning(node.status) ? 'is-running is-generating' : '',
    node.status === 'success' ? 'is-success' : '',
    isNodeError(node.status) ? 'is-error' : '',
  ].filter(Boolean).join(' ');
}
