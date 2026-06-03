import { inferAgentTaskType } from '../../knowledge/templates/workflowTemplateService';
import type { AgentTaskType } from '../../knowledge/domain/knowledgeTypes';
import type { AgentToolDescriptor } from './agentTools';

export interface AgentIntent {
  userInput: string;
  taskType: AgentTaskType;
  preferredTools: string[];
}

export function routeAgentIntent(
  title: string,
  userInput: string,
  availableTools: AgentToolDescriptor[],
): AgentIntent {
  const taskType = inferAgentTaskType(`${title}\n${userInput}`);
  const availableNames = new Set(availableTools.map((tool) => tool.name));
  const preferredTools = [
    'knowledge.search',
    'canvas.read',
    taskType === 'connect-node' ? 'canvas.connectTextNodes' : 'canvas.createTextNode',
    taskType === 'summarize-node' ? 'knowledge.save' : undefined,
    'knowledge.save',
  ].filter((toolName): toolName is string => Boolean(toolName && availableNames.has(toolName)));

  return {
    userInput,
    taskType,
    preferredTools: Array.from(new Set(preferredTools)),
  };
}
