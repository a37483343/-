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
  const isImagePreview = node.type === 'image' || node.type === 'smart-layer';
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
  const imageSurfaceHasVisual = nodePreviewAssetIds.length > 0 || (isImageGenerator && nodePreviewAssetIds.length > 0);
  const isImageSurfaceNode = isImagePreview || isResult || isImageGenerator;
  const compactImageSurface = Boolean(
    imageSurfaceHasVisual &&
      nodePreviewAssetIds.length > 0 &&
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

function imageGeneratorDockStyleVars(
  config?: CanvasNodeData['generationConfig'],
  frame?: { width: number; height: number },
): CSSProperties {
  if (config?.mode !== 'image') {
    return {};
  }

  const displaySize = frame ?? sizeForDisplayAspectRatio(config.aspectRatio);
  const compact = displaySize.width < 460;
  const narrow = displaySize.width <= 320;
  const dockInset = compact
    ? displaySize.width <= 300 ? 8 : 10
    : 12;
  const promptHeight = narrow
    ? 72
    : compact
    ? Math.max(48, Math.min(58, Math.round(displaySize.height * 0.11)))
    : 62;

  return {
    '--generator-frame-width': `${displaySize.width}px`,
    '--generator-frame-height': `${displaySize.height}px`,
    '--generator-dock-inset': `${dockInset}px`,
    '--generator-dock-max-height': `${Math.max(160, displaySize.height - dockInset * 2)}px`,
    '--generator-dock-prompt-height': `${promptHeight}px`,
    '--generator-toolbar-row-height': narrow ? '42px' : compact ? '38px' : '44px',
  } as CSSProperties;
}

export function buildCanvasNodeFrameViewModel({
  node,
  selected,
  isAgent,
  isImagePreview,
  isGenerator,
  config,
}: {
  node: CanvasNodeData;
  selected: boolean;
  isAgent: boolean;
  isImagePreview: boolean;
  isGenerator: boolean;
  config?: CanvasGenerationConfig;
}) {
  const imageGeneratorFrame = isGenerator && config?.mode === 'image'
    ? nodeConnectionFrame(node)
    : undefined;
  const mediaShellStyle = isGenerator && config?.mode === 'image'
    ? ({ width: `min(100%, ${imageGeneratorFrame?.width ?? node.size.width}px)`, marginInline: 'auto' } as CSSProperties)
    : undefined;
  const compactAgentFrame = isAgent && !selected;
  const selectedAgentFrame = isAgent && selected;
  const generatorDockStyleVars = isGenerator ? imageGeneratorDockStyleVars(config, imageGeneratorFrame) : {};
  const nodeStyle = isImagePreview
    ? ({ width: node.size.width, height: node.size.height, ...generatorDockStyleVars } as CSSProperties)
    : compactAgentFrame
      ? ({
          width: AGENT_COMPACT_NODE_SIZE.width,
          minHeight: AGENT_COMPACT_NODE_SIZE.height,
          height: AGENT_COMPACT_NODE_SIZE.height,
          '--node-title-left': '0px',
          '--node-title-max-width': `${AGENT_COMPACT_NODE_SIZE.width}px`,
          ...generatorDockStyleVars,
        } as CSSProperties)
    : selectedAgentFrame
      ? ({
          width: AGENT_SELECTED_NODE_WIDTH,
          minHeight: AGENT_SELECTED_NODE_MIN_HEIGHT,
          '--node-title-left': '0px',
          '--node-title-max-width': `${AGENT_SELECTED_NODE_WIDTH}px`,
          ...generatorDockStyleVars,
        } as CSSProperties)
    : imageGeneratorFrame
      ? ({
          width: imageGeneratorFrame.width,
          minHeight: imageGeneratorFrame.height,
          height: imageGeneratorFrame.height,
          marginLeft: Math.max(0, imageGeneratorFrame.x - node.position.x),
          '--node-title-left': '0px',
          '--node-title-max-width': `${imageGeneratorFrame.width}px`,
          '--node-delete-left': `${Math.max(8, imageGeneratorFrame.width - 36)}px`,
          ...generatorDockStyleVars,
        } as CSSProperties)
    : ({
        width: node.size.width,
        minHeight: node.size.height,
        ...generatorDockStyleVars,
      } as CSSProperties);

  return {
    mediaShellStyle,
    nodeStyle,
  };
}

function imageGeneratorAspectClasses(node: CanvasNodeData, config?: CanvasNodeData['generationConfig']) {
  if (config?.mode !== 'image') {
    return '';
  }

  const [width = 1, height = 1] = (config.aspectRatio ?? '1:1').split(':').map((part) => Number(part) || 1);
  const ratio = width / height;
  const orientationClass = Math.abs(ratio - 1) < 0.01
    ? 'generator-node--square-aspect'
    : ratio < 1
      ? 'generator-node--portrait-aspect'
      : 'generator-node--landscape-aspect';
  const displaySize = nodeConnectionFrame(node);
  return [
    orientationClass,
    displaySize.width < 460 ? 'generator-node--compact-aspect' : '',
    displaySize.width <= 320 ? 'generator-node--narrow-aspect' : '',
  ].filter(Boolean).join(' ');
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
    isGenerator ? imageGeneratorAspectClasses(node, config) : '',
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
