import { createAgentCanvasTools, type AgentCanvasTools } from '../../knowledge/canvas/agentCanvasTools';
import type { CanvasNodeData, CanvasRunContext } from '../../types';

export type AgentToolPhase = 'context' | 'action' | 'maintenance';

export interface AgentToolDescriptor {
  name: string;
  phase: AgentToolPhase;
  description: string;
}

export interface CanvasAgentToolRegistry {
  canvas: AgentCanvasTools;
  descriptors: AgentToolDescriptor[];
  contractText: string;
}

export const CANVAS_AGENT_TOOL_DESCRIPTORS: AgentToolDescriptor[] = [
  {
    name: 'knowledge.search',
    phase: 'context',
    description: 'Retrieve project knowledge, memory, feedback, templates, and future vector matches before model reasoning.',
  },
  {
    name: 'canvas.read',
    phase: 'context',
    description: 'Read the current canvas node, adjacent nodes, and relevant graph links.',
  },
  {
    name: 'canvas.createTextNode',
    phase: 'action',
    description: 'Create a text node for the final Agent result and connect it to the Agent node.',
  },
  {
    name: 'canvas.createImagePromptBranches',
    phase: 'action',
    description: 'Create multiple prompt text nodes, image generator nodes, and compatible edges from a structured branch plan.',
  },
  {
    name: 'canvas.updateNodeText',
    phase: 'action',
    description: 'Update an existing canvas text field when an explicit node id is provided.',
  },
  {
    name: 'canvas.connectTextNodes',
    phase: 'action',
    description: 'Create text-result edges between compatible existing text nodes.',
  },
  {
    name: 'knowledge.save',
    phase: 'maintenance',
    description: 'Save Agent output and source references back into the project knowledge base.',
  },
];

export function formatAgentToolContract(descriptors = CANVAS_AGENT_TOOL_DESCRIPTORS) {
  return [
    'Available tool boundary:',
    ...descriptors.map((tool) => `- ${tool.name} [${tool.phase}]: ${tool.description}`),
    'Do not claim that file-system or code-writing tools were executed unless those tools are explicitly added later.',
  ].join('\n');
}

export function createCanvasAgentToolRegistry(
  currentNode: CanvasNodeData,
  context: CanvasRunContext,
): CanvasAgentToolRegistry {
  const descriptors = CANVAS_AGENT_TOOL_DESCRIPTORS;
  return {
    canvas: createAgentCanvasTools(currentNode, context),
    descriptors,
    contractText: formatAgentToolContract(descriptors),
  };
}
