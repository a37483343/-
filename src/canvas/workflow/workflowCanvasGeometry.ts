import { canConnectPorts, getNodeDefinition, getPortDefinition, PORTS } from '../nodeRegistry';
import { isModelCallNode } from '../features/execution/nodeRunState';
import { screenToWorld } from '../features/viewport/viewportGeometry';
import { nodeConnectionFrame, sourcePortForNode } from '../render/canvasNodeGeometry';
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
): CanvasPoint {
  const frame = nodeConnectionFrame(node);
  const referencePoint = referenceInputSlotPoint(handle, frame, referenceSlotCount);
  if (referencePoint) {
    return referencePoint;
  }
  const centerY = frame.y + frame.height / 2;
  if (handle === 'input') {
    return { x: frame.x - TARGET_INPUT_OFFSET, y: centerY };
  }
  if (handle === 'left') {
    return { x: frame.x - SOURCE_HANDLE_OFFSET, y: centerY };
  }
  if (handle === 'right') {
    return { x: frame.x + frame.width + SOURCE_HANDLE_OFFSET, y: centerY };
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
