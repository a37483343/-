import type { CanvasEdgeData, CanvasEdgeHandle, CanvasNodeData } from '../../types';
import { getPortDefinition, inferEdgePorts, PORTS } from '../../canvas/nodeRegistry';
import { isReferenceInputHandle, referenceInputHandleForIndex } from '../../canvas/referenceInputSlots';
import { createWorkflowId } from './workflowIds';

function normalizeCanvasEdgeHandle(handle: unknown, fallback: CanvasEdgeHandle): CanvasEdgeHandle {
  return handle === 'left' ||
    handle === 'right' ||
    handle === 'bottom-right' ||
    handle === 'input' ||
    handle === 'output' ||
    isReferenceInputHandle(typeof handle === 'string' ? handle : undefined)
    ? handle as CanvasEdgeHandle
    : fallback;
}

function normalizeCanvasEdgeType(type: unknown, toPortId: string): CanvasEdgeData['type'] {
  if (type === 'reference' || type === 'prompt' || type === 'result' || type === 'text-result') {
    return type;
  }
  if (toPortId === PORTS.generatorReferencesIn) {
    return 'reference';
  }
  if (toPortId === PORTS.imageIn) {
    return 'result';
  }
  if (toPortId === PORTS.textIn) {
    return 'text-result';
  }
  return 'prompt';
}

export function buildCanvasEdge(
  edge: Partial<CanvasEdgeData>,
  fromNode: CanvasNodeData,
  toNode: CanvasNodeData,
  id = typeof edge.id === 'string' && edge.id.trim() ? edge.id : createWorkflowId('edge'),
) {
  const inferenceType = normalizeCanvasEdgeType(edge.type, '');
  const inferred = inferEdgePorts({ type: inferenceType }, fromNode, toNode);
  const fromPortId = typeof edge.fromPortId === 'string' && edge.fromPortId.trim()
    ? edge.fromPortId
    : inferred.fromPortId;
  const toPortId = typeof edge.toPortId === 'string' && edge.toPortId.trim()
    ? edge.toPortId
    : inferred.toPortId;
  const fromPort = getPortDefinition(fromNode, fromPortId, 'output');
  const toPort = getPortDefinition(toNode, toPortId, 'input');
  if (!fromPort || !toPort || fromPort.type !== toPort.type) {
    return undefined;
  }

  return {
    id,
    fromNodeId: fromNode.id,
    fromHandle: normalizeCanvasEdgeHandle(edge.fromHandle, 'right'),
    fromPortId,
    toNodeId: toNode.id,
    toHandle: normalizeCanvasEdgeHandle(
      edge.toHandle,
      toPortId === PORTS.generatorReferencesIn ? referenceInputHandleForIndex(1) : 'input',
    ),
    toPortId,
    type: normalizeCanvasEdgeType(edge.type, toPortId),
  } satisfies CanvasEdgeData;
}
