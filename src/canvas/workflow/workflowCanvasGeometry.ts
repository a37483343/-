import { canConnectPorts, getNodeDefinition, getPortDefinition, PORTS } from '../nodeRegistry';
import { isModelCallNode } from '../features/execution/nodeRunState';
import { screenToWorld } from '../features/viewport/viewportGeometry';
import {
  COMPACT_GENERATOR_OUTPUT_PORT_RATIO,
  COMPACT_GENERATOR_PROMPT_PORT_RATIO,
  COMPACT_GENERATOR_REFERENCE_PORT_RATIO,
  IMAGE_GENERATOR_OUTPUT_PORT_RATIO,
  nodeConnectionFrame,
  sourcePortForNode,
} from '../render/canvasNodeGeometry';
import { referenceInputSlotPoint } from '../referenceInputSlots';
import type {
  CanvasEdgeHandle,
  CanvasNodeData,
  CanvasPoint,
  CanvasViewport,
} from '../../types';
import {
  SOURCE_HANDLE_OFFSET,
  TARGET_INPUT_OFFSET,
} from './workflowCanvasConstants';

export function visibleConnectionHandleForEdgeHandle(handle: CanvasEdgeHandle) {
  if (handle === 'left' || handle === 'input') {
    return 'left';
  }
  if (handle === 'right' || handle === 'output') {
    return 'right';
  }
  if (handle === 'bottom-right') {
    return 'bottom-right';
  }
  return undefined;
}

export function visibleConnectionHandleCenterPoint(
  canvasElement: HTMLDivElement | null,
  viewport: CanvasViewport,
  nodeId: string,
  handle: CanvasEdgeHandle,
) {
  const visibleHandle = visibleConnectionHandleForEdgeHandle(handle);
  if (!canvasElement || !visibleHandle) {
    return undefined;
  }

  const handles = canvasElement.querySelectorAll<HTMLElement>('.connection-handle[data-connect-source][data-connect-handle]');
  const element = Array.from(handles).find((item) => (
    item.dataset.connectSource === nodeId && item.dataset.connectHandle === visibleHandle
  ));
  if (!element) {
    return undefined;
  }

  const canvasRect = canvasElement.getBoundingClientRect();
  const handleRect = element.getBoundingClientRect();
  return screenToWorld({
    x: handleRect.left + handleRect.width / 2 - canvasRect.left,
    y: handleRect.top + handleRect.height / 2 - canvasRect.top,
  }, viewport);
}

export function nodeHandlePoint(
  node: CanvasNodeData,
  handle: CanvasEdgeHandle,
  referenceSlotCount?: number,
  options: { compactGeneratorConfig?: boolean } = {},
): CanvasPoint {
  const compactGeneratorConfig = Boolean(options.compactGeneratorConfig);
  const frame = nodeConnectionFrame(node, { compactGeneratorConfig });
  const referencePoint = referenceInputSlotPoint(handle, frame, referenceSlotCount);
  if (referencePoint) {
    const isImageGeneratorReference = isModelCallNode(node) && node.generationConfig?.mode === 'image';
    return {
      ...referencePoint,
      x: referencePoint.x - (isImageGeneratorReference ? 1 : 0),
      y: compactGeneratorConfig
        ? referencePoint.y + frame.height * (COMPACT_GENERATOR_REFERENCE_PORT_RATIO - 0.5)
        : isImageGeneratorReference && node.size.height < 280
          ? referencePoint.y - frame.height * 0.045
          : referencePoint.y,
    };
  }
  const centerY = frame.y + frame.height / 2;
  const isImageGenerator = isModelCallNode(node) && node.generationConfig?.mode === 'image';
  const outputRatio = isImageGenerator
    ? compactGeneratorConfig
      ? COMPACT_GENERATOR_OUTPUT_PORT_RATIO
      : IMAGE_GENERATOR_OUTPUT_PORT_RATIO
    : node.type === 'prompt' || node.type === 'text'
      ? 0.63
      : node.type === 'image'
        ? 0.44
        : node.type === 'result'
          ? 0.475
          : 0.5;
  const inputRatio = isImageGenerator
    ? compactGeneratorConfig ? COMPACT_GENERATOR_PROMPT_PORT_RATIO : 0.9
    : node.type === 'image' || node.type === 'result'
      ? 0.475
      : 0.5;
  if (handle === 'input') {
    return {
      x: frame.x - TARGET_INPUT_OFFSET - (isImageGenerator ? 1 : 0),
      y: frame.y + frame.height * inputRatio,
    };
  }
  if (handle === 'left') {
    return {
      x: frame.x - SOURCE_HANDLE_OFFSET,
      y: compactGeneratorConfig
        ? frame.y + frame.height * COMPACT_GENERATOR_REFERENCE_PORT_RATIO
        : node.type === 'image' || node.type === 'result'
        ? frame.y + frame.height * inputRatio
        : centerY,
    };
  }
  if (handle === 'right' || handle === 'output') {
    return {
      x: frame.x + frame.width + SOURCE_HANDLE_OFFSET - (
        node.type === 'result' ? 3 : isImageGenerator && !compactGeneratorConfig && node.size.height < 280 ? 1 : 0
      ),
      y: frame.y + frame.height * outputRatio,
    };
  }
  if (handle === 'bottom-right') {
    return {
      x: frame.x + frame.width + SOURCE_HANDLE_OFFSET - (node.type === 'result' ? 3 : 0),
      y: frame.y + frame.height + SOURCE_HANDLE_OFFSET - (node.type === 'result' ? 7 : 0),
    };
  }
  return { x: frame.x + frame.width, y: centerY };
}

export function edgePath(from: CanvasPoint, to: CanvasPoint) {
  const distance = Math.max(80, Math.abs(to.x - from.x) * 0.48);
  const direction = to.x >= from.x ? 1 : -1;
  return `M ${from.x} ${from.y} C ${from.x + direction * distance} ${from.y}, ${to.x - direction * distance} ${to.y}, ${to.x} ${to.y}`;
}

export function generatorInputPortForSource(node: CanvasNodeData) {
  const sourcePort = sourcePortForNode(node);
  const sourcePortType = sourcePort ? getPortDefinition(node, sourcePort, 'output')?.type : undefined;
  if (sourcePortType === 'text') {
    return PORTS.generatorPromptIn;
  }
  if (sourcePortType === 'image') {
    return PORTS.generatorReferencesIn;
  }
  return undefined;
}

export function compatibleInputPortForTarget(
  fromNode: CanvasNodeData,
  fromPortId: string,
  toNode: CanvasNodeData,
) {
  const fromPort = getPortDefinition(fromNode, fromPortId, 'output');
  if (!fromPort) {
    return undefined;
  }

  const preferredModelInput = isModelCallNode(toNode) ? generatorInputPortForSource(fromNode) : undefined;
  if (preferredModelInput && canConnectPorts(fromNode, fromPortId, toNode, preferredModelInput)) {
    return preferredModelInput;
  }

  return getNodeDefinition(toNode.type).ports.find((port) => (
    port.direction === 'input' &&
    port.type === fromPort.type &&
    canConnectPorts(fromNode, fromPortId, toNode, port.id)
  ))?.id;
}
