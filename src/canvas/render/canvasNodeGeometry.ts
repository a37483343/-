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
    return { width: 520, height: 520 };
  }

  const [width = 16, height = 9] = (ratio ?? '16:9').split(':').map((part) => Number(part) || 1);
  return sizeForNumericAspectRatio(width / height);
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

export function nodeConnectionFrame(node: CanvasNodeData): { x: number; y: number; width: number; height: number } {
  if (node.type === 'agent') {
    return {
      x: node.position.x,
      y: node.position.y,
      width: AGENT_COMPACT_NODE_SIZE.width,
      height: AGENT_COMPACT_NODE_SIZE.height,
    };
  }

  if (isModelCallNode(node) && node.generationConfig?.mode === 'image') {
    const displaySize = sizeForDisplayAspectRatio(node.generationConfig.aspectRatio);
    const width = Math.min(node.size.width, displaySize.width);
    const height = Math.round(width / numericAspectRatio(node.generationConfig.aspectRatio));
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
