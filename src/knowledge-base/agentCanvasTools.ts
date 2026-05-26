import {
  createMetaInstructionBranchGraph,
  type MetaInstructionBranch,
} from '../canvas/metaInstructionBranchGraph';
import type { CanvasNodeData, CanvasPoint, CanvasRunContext } from '../types';

const TEXT_OUT_PORT = 'text';
const TEXT_IN_PORT = 'sourceText';

export interface AgentCanvasObservation {
  ok: boolean;
  message: string;
  nodeIds?: string[];
}

export interface AgentCanvasTools {
  readNodes: () => CanvasNodeData[];
  readCurrentNode: () => CanvasNodeData;
  createTextNode: (title: string, content: string, position?: CanvasPoint) => AgentCanvasObservation;
  createImagePromptBranches: (branches: MetaInstructionBranch[]) => AgentCanvasObservation;
  updateNodeText: (nodeId: string, content: string) => AgentCanvasObservation;
  connectTextNodes: (fromNodeId: string, toNodeId: string) => AgentCanvasObservation;
}

export function createAgentCanvasTools(currentNode: CanvasNodeData, context: CanvasRunContext): AgentCanvasTools {
  function nextOutputPosition(position?: CanvasPoint) {
    if (position) {
      return position;
    }
    const nearbyOutputs = context.nodes.filter((node) => (
      node.position.x > currentNode.position.x &&
      Math.abs(node.position.y - currentNode.position.y) < 900
    ));
    return {
      x: currentNode.position.x + currentNode.size.width + 96,
      y: currentNode.position.y + nearbyOutputs.length * 390,
    };
  }

  return {
    readNodes: () => context.nodes,
    readCurrentNode: () => currentNode,
    createTextNode: (title, content, position) => {
      const node = context.addNode('text', nextOutputPosition(position), {
        title,
        prompt: content,
        textOutput: content,
        size: { width: 560, height: 360 },
      });
      context.addEdge({
        fromNodeId: currentNode.id,
        fromHandle: 'right',
        fromPortId: 'output',
        toNodeId: node.id,
        toHandle: 'left',
        toPortId: TEXT_IN_PORT,
        type: 'text-result',
      });
      return {
        ok: true,
        message: `Created text node ${node.id}.`,
        nodeIds: [node.id],
      };
    },
    createImagePromptBranches: (branches) => {
      const graph = createMetaInstructionBranchGraph({
        sourceNode: currentNode,
        context,
        branches,
        sourceOutputPortId: 'output',
      });
      const nodeIds = [...graph.textNodeIds, ...graph.generatorNodeIds];
      return {
        ok: Boolean(nodeIds.length),
        message: nodeIds.length
          ? `Created ${graph.textNodeIds.length} prompt node(s) and ${graph.generatorNodeIds.length} image generator node(s).`
          : 'No image prompt branches were created.',
        nodeIds,
      };
    },
    updateNodeText: (nodeId, content) => {
      const node = context.nodes.find((item) => item.id === nodeId);
      if (!node) {
        return { ok: false, message: `Node ${nodeId} was not found.` };
      }
      context.updateNode(nodeId, {
        prompt: content,
        textOutput: content,
      });
      return { ok: true, message: `Updated node ${nodeId}.`, nodeIds: [nodeId] };
    },
    connectTextNodes: (fromNodeId, toNodeId) => {
      const fromNode = context.nodes.find((item) => item.id === fromNodeId);
      const toNode = context.nodes.find((item) => item.id === toNodeId);
      if (!fromNode || !toNode) {
        return { ok: false, message: 'Cannot connect missing nodes.' };
      }
      const edge = context.addEdge({
        fromNodeId,
        fromHandle: 'right',
        fromPortId: TEXT_OUT_PORT,
        toNodeId,
        toHandle: 'left',
        toPortId: TEXT_IN_PORT,
        type: 'text-result',
      });
      return edge
        ? { ok: true, message: `Connected ${fromNodeId} to ${toNodeId}.`, nodeIds: [fromNodeId, toNodeId] }
        : { ok: false, message: `Connection ${fromNodeId} -> ${toNodeId} was not created.` };
    },
  };
}
