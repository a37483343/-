import {
  isAutoImageAspectRatio,
} from '../../services/imageAspectRatios';
import {
  isMetaInstructionNodeType,
} from '../metaInstructionKinds';
import { getNodeDefinition, getPortDefinition, PORTS } from '../nodeRegistry';
import { isModelCallNode } from '../features/execution/nodeRunState';
import type { CanvasEdgeHandle, CanvasNodeData, CanvasSize } from '../../types';

export const AGENT_COMPACT_NODE_SIZE: CanvasSize = { width: 240, height: 44 };
export const COMPACT_GENERATOR_CONFIG_MAX_WIDTH = 420;
export const COMPACT_GENERATOR_CONFIG_MIN_WIDTH = 260;
export const COMPACT_GENERATOR_CONFIG_HEIGHT = 286;
export const COMPACT_GENERATOR_PROMPT_PORT_RATIO = 0.61;
export const COMPACT_GENERATOR_REFERENCE_PORT_RATIO = 0.79;
export const IMAGE_GENERATOR_OUTPUT_PORT_RATIO = 0.5;
export const COMPACT_GENERATOR_OUTPUT_PORT_RATIO = IMAGE_GENERATOR_OUTPUT_PORT_RATIO;
// Keep these totals aligned with canvasGenerationNodeConsole.css:
// 1px outer borders + 7px media insets + 1px preview borders.
export const IMAGE_GENERATOR_FRAME_INLINE_CHROME = 18;
// 1px outer borders + 47px top / 7px bottom media insets + 1px preview borders.
export const IMAGE_GENERATOR_FRAME_BLOCK_CHROME = 58;

export function compactGeneratorConfigSize(node: Pick<CanvasNodeData, 'size'>): CanvasSize {
  return {
    width: Math.min(
      COMPACT_GENERATOR_CONFIG_MAX_WIDTH,
      Math.max(COMPACT_GENERATOR_CONFIG_MIN_WIDTH, Math.round(node.size.width)),
    ),
    height: COMPACT_GENERATOR_CONFIG_HEIGHT,
  };
}

export function isCompactGeneratorConfigPresentation(
  _node: CanvasNodeData,
  _selected = false,
) {
  // Image generators now keep one stable preview shell in every interaction state.
  return false;
}

export function canvasNodePresentationFrame(
  node: CanvasNodeData,
  selected = false,
): { x: number; y: number; width: number; height: number } {
  const size = isCompactGeneratorConfigPresentation(node, selected)
    ? compactGeneratorConfigSize(node)
    : node.size;
  return {
    x: node.position.x,
    y: node.position.y,
    width: size.width,
    height: size.height,
  };
}

export function aspectRatioCssValue(ratio?: string) {
  if (!ratio || isAutoImageAspectRatio(ratio)) {
    return undefined;
  }

  const [width = 16, height = 9] = ratio.split(':').map((part) => Number(part) || 1);
  return `${width} / ${height}`;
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

export function sizeForDisplayAspectRatio(
  ratio?: string,
) {
  if (isAutoImageAspectRatio(ratio)) {
    const width = 520;
    return { width, height: imageGeneratorFrameHeight(width, ratio) };
  }

  const [width = 16, height = 9] = (ratio ?? '16:9').split(':').map((part) => Number(part) || 1);
  const displaySize = sizeForNumericAspectRatio(width / height);
  return {
    width: displaySize.width,
    height: imageGeneratorFrameHeight(displaySize.width, ratio),
  };
}

export function numericAspectRatio(
  ratio?: string,
) {
  if (isAutoImageAspectRatio(ratio)) {
    return 1;
  }

  const [width = 16, height = 9] = (ratio ?? '16:9').split(':').map((part) => Number(part) || 1);
  return width / height;
}

export function imageGeneratorFrameHeight(width: number, ratio?: string) {
  const mediaWidth = Math.max(1, width - IMAGE_GENERATOR_FRAME_INLINE_CHROME);
  return Math.round(mediaWidth / numericAspectRatio(ratio)) + IMAGE_GENERATOR_FRAME_BLOCK_CHROME;
}

export function assetAspectRatio(asset?: { width?: number; height?: number }) {
  const width = Number(asset?.width);
  const height = Number(asset?.height);
  if (!width || !height) {
    return undefined;
  }
  return {
    cssValue: `${width} / ${height}`,
    ratio: width / height,
  };
}

export function nodePreviewAspectRatio(node: CanvasNodeData, isGenerator: boolean, isResult: boolean) {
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

export function nodeConnectionFrame(
  node: CanvasNodeData,
  options: { compactGeneratorConfig?: boolean } = {},
): { x: number; y: number; width: number; height: number } {
  if (node.type === 'agent') {
    return {
      x: node.position.x,
      y: node.position.y,
      width: AGENT_COMPACT_NODE_SIZE.width,
      height: AGENT_COMPACT_NODE_SIZE.height,
    };
  }

  if (options.compactGeneratorConfig && isModelCallNode(node) && node.generationConfig?.mode === 'image') {
    const size = compactGeneratorConfigSize(node);
    return {
      x: node.position.x,
      y: node.position.y,
      width: size.width,
      height: size.height,
    };
  }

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

export function sourcePortForNode(node: CanvasNodeData) {
  if (isMetaInstructionNodeType(node.type) && getPortDefinition(node, PORTS.generatorImagesOut, 'output')) {
    return PORTS.generatorImagesOut;
  }
  if (isModelCallNode(node)) {
    const outputId = node.generationConfig?.mode === 'text' || node.generationConfig?.mode === 'agent'
      ? PORTS.generatorTextOut
      : node.generationConfig?.mode === 'video'
        ? PORTS.generatorVideosOut
        : PORTS.generatorImagesOut;
    if (getPortDefinition(node, outputId, 'output')) {
      return outputId;
    }
  }
  if (getPortDefinition(node, PORTS.textOut, 'output')) {
    return PORTS.textOut;
  }
  if (getPortDefinition(node, PORTS.imageOut, 'output')) {
    return PORTS.imageOut;
  }
  return getNodeDefinition(node.type).ports.find((port) => port.direction === 'output')?.id;
}

export function handlePointForFrame(
  frame: { x: number; y: number; width: number; height: number },
  handle: CanvasEdgeHandle,
  offsets: { source?: number; target?: number } = {},
) {
  const sourceOffset = offsets.source ?? 0;
  const targetOffset = offsets.target ?? 0;
  const centerY = frame.y + frame.height / 2;
  if (handle === 'input') {
    return { x: frame.x - targetOffset, y: centerY };
  }
  if (handle === 'left') {
    return { x: frame.x - sourceOffset, y: centerY };
  }
  if (handle === 'right') {
    return { x: frame.x + frame.width + sourceOffset, y: centerY };
  }
  if (handle === 'bottom-right') {
    return { x: frame.x + frame.width + sourceOffset, y: frame.y + frame.height + sourceOffset };
  }
  return { x: frame.x + frame.width, y: centerY };
}
