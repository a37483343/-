import type { CanvasEdgeInput } from '../../commands/graphCommands';
import { isImageGeneratorNode } from '../execution/nodeRunState';
import { canConnectPorts, getPortDefinition, PORTS } from '../../nodeRegistry';
import { referenceInputHandleForIndex } from '../../referenceInputSlots';
import { sourcePortForNode } from '../../render/canvasNodeGeometry';
import type { CanvasEdgeData, CanvasNodeData } from '../../../types';

export interface MultiSelectionImageSource {
  node: CanvasNodeData;
  fromPortId: string;
}

export interface MultiSelectionReferenceEdgePlan {
  edges: CanvasEdgeInput[];
  compatibleCount: number;
  duplicateCount: number;
  incompatibleCount: number;
}

export function resolveMultiSelectionImageSources(
  nodes: readonly CanvasNodeData[],
  selectedNodeIds: readonly string[],
): MultiSelectionImageSource[] {
  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  return selectedNodeIds.flatMap((nodeId) => {
    const node = nodeById.get(nodeId);
    if (!node) {
      return [];
    }
    const fromPortId = sourcePortForNode(node);
    const output = fromPortId ? getPortDefinition(node, fromPortId, 'output') : undefined;
    if (!fromPortId || output?.type !== 'image') {
      return [];
    }
    return [{ node, fromPortId }];
  });
}

function isDuplicateReferenceEdge(
  edges: readonly CanvasEdgeData[],
  source: MultiSelectionImageSource,
  targetNodeId: string,
) {
  return edges.some((edge) => (
    edge.fromNodeId === source.node.id &&
    edge.fromPortId === source.fromPortId &&
    edge.toNodeId === targetNodeId &&
    edge.toPortId === PORTS.generatorReferencesIn
  ));
}

export function planMultiSelectionReferenceEdges(input: {
  sources: readonly MultiSelectionImageSource[];
  target: CanvasNodeData;
  existingEdges: readonly CanvasEdgeData[];
}): MultiSelectionReferenceEdgePlan {
  if (!isImageGeneratorNode(input.target)) {
    return {
      edges: [],
      compatibleCount: 0,
      duplicateCount: 0,
      incompatibleCount: input.sources.length,
    };
  }

  const existingReferenceCount = input.existingEdges.filter((edge) => (
    edge.toNodeId === input.target.id && edge.toPortId === PORTS.generatorReferencesIn
  )).length;
  let duplicateCount = 0;
  let incompatibleCount = 0;
  const compatibleSources = input.sources.filter((source) => {
    if (
      source.node.id === input.target.id ||
      !canConnectPorts(source.node, source.fromPortId, input.target, PORTS.generatorReferencesIn)
    ) {
      incompatibleCount += 1;
      return false;
    }
    if (isDuplicateReferenceEdge(input.existingEdges, source, input.target.id)) {
      duplicateCount += 1;
      return false;
    }
    return true;
  });

  return {
    compatibleCount: compatibleSources.length,
    duplicateCount,
    incompatibleCount,
    edges: compatibleSources.map((source, index) => ({
      fromNodeId: source.node.id,
      fromHandle: 'right',
      fromPortId: source.fromPortId,
      toNodeId: input.target.id,
      toHandle: referenceInputHandleForIndex(existingReferenceCount + index + 1),
      toPortId: PORTS.generatorReferencesIn,
      type: 'reference',
    })),
  };
}

export function canConnectMultiSelectionToTarget(
  sources: readonly MultiSelectionImageSource[],
  target: CanvasNodeData,
) {
  return isImageGeneratorNode(target) && sources.some((source) => (
    source.node.id !== target.id &&
    canConnectPorts(source.node, source.fromPortId, target, PORTS.generatorReferencesIn)
  ));
}
