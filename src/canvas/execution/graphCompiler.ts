import { canConnectPorts, getNodeDefinition, getPortDefinition, PORTS } from '../nodeRegistry';
import type { CanvasEdgeData, CanvasNodeData, CanvasPortDefinition } from '../../types';
import { isMetaInstructionNode } from '../metaInstructionKinds';

export interface CanvasExecutionPlan {
  targetNodeId: string;
  nodes: CanvasNodeData[];
  edges: CanvasEdgeData[];
}

export interface CompileCanvasRunResult {
  ok: boolean;
  plan?: CanvasExecutionPlan;
  error?: string;
}

function edgeLabel(edge: CanvasEdgeData) {
  return `${edge.fromNodeId}:${edge.fromPortId} -> ${edge.toNodeId}:${edge.toPortId}`;
}

function validateEdge(edge: CanvasEdgeData, nodesById: Map<string, CanvasNodeData>) {
  const fromNode = nodesById.get(edge.fromNodeId);
  const toNode = nodesById.get(edge.toNodeId);

  if (!fromNode || !toNode) {
    return `连线引用了不存在的节点：${edgeLabel(edge)}`;
  }

  if (!getPortDefinition(fromNode, edge.fromPortId, 'output')) {
    return `连线起点端口不存在：${edgeLabel(edge)}`;
  }

  if (!getPortDefinition(toNode, edge.toPortId, 'input')) {
    return `连线终点端口不存在：${edgeLabel(edge)}`;
  }

  if (!canConnectPorts(fromNode, edge.fromPortId, toNode, edge.toPortId)) {
    return `连线端口类型不匹配：${edgeLabel(edge)}`;
  }

  return undefined;
}

function validateRequiredInputs(node: CanvasNodeData, planEdges: CanvasEdgeData[]) {
  const definition = getNodeDefinition(node.type);
  const requiredInputs = definition.ports.filter(
    (port): port is CanvasPortDefinition => port.direction === 'input' && Boolean(port.required),
  );

  for (const port of requiredInputs) {
    const hasIncoming = planEdges.some((edge) => edge.toNodeId === node.id && edge.toPortId === port.id);
    if (!hasIncoming) {
      return `${node.title} 缺少必填输入：${port.name}`;
    }
  }

  return undefined;
}

function isPassiveRuntimeInputEdge(edge: CanvasEdgeData, nodesById: Map<string, CanvasNodeData>) {
  if (edge.toPortId === PORTS.generatorReferencesIn) {
    return true;
  }

  if (
    edge.toPortId === PORTS.textIn ||
    edge.toPortId === PORTS.imageIn
  ) {
    return true;
  }

  const fromNode = nodesById.get(edge.fromNodeId);
  return isMetaInstructionNode(fromNode);
}

export function compileCanvasRun(
  targetNodeId: string,
  nodes: CanvasNodeData[],
  edges: CanvasEdgeData[],
): CompileCanvasRunResult {
  const nodesById = new Map(nodes.map((node) => [node.id, node]));
  const targetNode = nodesById.get(targetNodeId);
  if (!targetNode) {
    return { ok: false, error: '目标节点不存在。' };
  }

  const targetDefinition = getNodeDefinition(targetNode.type);
  if (!targetDefinition.executable || !targetDefinition.executor) {
    return { ok: false, error: '当前节点还没有可执行能力。' };
  }

  for (const edge of edges) {
    const error = validateEdge(edge, nodesById);
    if (error) {
      return { ok: false, error };
    }
  }

  const incomingByNode = new Map<string, CanvasEdgeData[]>();
  for (const edge of edges) {
    const incoming = incomingByNode.get(edge.toNodeId) ?? [];
    incoming.push(edge);
    incomingByNode.set(edge.toNodeId, incoming);
  }

  const visiting = new Set<string>();
  const visited = new Set<string>();
  const planNodeIds: string[] = [];
  const planEdgeIds = new Set<string>();

  function visit(nodeId: string): string | undefined {
    if (visiting.has(nodeId)) {
      return '画布依赖里存在循环连线，无法运行。';
    }
    if (visited.has(nodeId)) {
      return undefined;
    }

    const node = nodesById.get(nodeId);
    if (!node) {
      return `依赖节点不存在：${nodeId}`;
    }

    visiting.add(nodeId);
    for (const edge of incomingByNode.get(nodeId) ?? []) {
      planEdgeIds.add(edge.id);
      if (isPassiveRuntimeInputEdge(edge, nodesById)) {
        continue;
      }
      const error = visit(edge.fromNodeId);
      if (error) {
        return error;
      }
    }
    visiting.delete(nodeId);
    visited.add(nodeId);
    planNodeIds.push(nodeId);
    return undefined;
  }

  const visitError = visit(targetNodeId);
  if (visitError) {
    return { ok: false, error: visitError };
  }

  const planNodes = planNodeIds
    .map((nodeId) => nodesById.get(nodeId))
    .filter(Boolean) as CanvasNodeData[];
  const planEdges = edges.filter((edge) => planEdgeIds.has(edge.id));

  for (const node of planNodes) {
    const error = validateRequiredInputs(node, planEdges);
    if (error) {
      return { ok: false, error };
    }
  }

  return {
    ok: true,
    plan: {
      targetNodeId,
      nodes: planNodes,
      edges: planEdges,
    },
  };
}
