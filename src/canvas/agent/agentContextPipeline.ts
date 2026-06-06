import {
  buildCanvasRuntimeKnowledgeContext,
  describeCanvasKnowledgeSearch,
  summarizeCanvasKnowledgeRetrievalModes,
  toCanvasRunLogKnowledgeSources,
  type AgentContextBuildResult,
  type AgentContextSource,
  type AgentTaskType,
  type CanvasRuntimeKnowledgeSearchStatus,
} from '../runtime';
import type { CanvasNodeData, CanvasRunContext } from '../../types';
import {
  agentKnowledgeScopeLabel,
  resolveAgentKnowledgeConfig,
  type ResolvedAgentKnowledgeConfig,
} from './agentKnowledgeConfig';
import { createAgentBudgetForModel } from './modelContext';

export interface AgentContextPipelineResult {
  knowledgeConfig: ResolvedAgentKnowledgeConfig;
  agentContext: AgentContextBuildResult;
}

export type AgentKnowledgeSearchStatus = CanvasRuntimeKnowledgeSearchStatus;

export function createCanvasRuntimeId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export const toRunLogKnowledgeSources = toCanvasRunLogKnowledgeSources;
export const summarizeAgentRetrievalModes = summarizeCanvasKnowledgeRetrievalModes;
export const describeAgentKnowledgeSearch = describeCanvasKnowledgeSearch;

export function describeAgentKnowledgeSetting(
  config: ResolvedAgentKnowledgeConfig,
  sourceCount: number,
) {
  if (!config.enabled) {
    return 'Knowledge reading disabled by Agent node settings.';
  }
  return `Knowledge setting: ${agentKnowledgeScopeLabel(config.scope)}, up to ${config.limit} source(s); selected ${sourceCount}.`;
}

export async function buildCanvasAgentContextPipeline(input: {
  node: CanvasNodeData;
  context: CanvasRunContext;
  userInput: string;
  model: string;
  maxTokens: number;
  taskType?: AgentTaskType;
  toolContract?: string;
  knowledgeConfig?: ResolvedAgentKnowledgeConfig;
}): Promise<AgentContextPipelineResult> {
  const knowledgeConfig = input.knowledgeConfig ?? resolveAgentKnowledgeConfig(input.node.agentConfig);
  const agentContext = await buildCanvasRuntimeKnowledgeContext({
    projectId: input.context.projectId,
    currentNode: input.node,
    nodes: input.context.nodes,
    edges: input.context.edges,
    userInput: input.userInput,
    taskType: input.taskType,
    knowledgeEnabled: knowledgeConfig.enabled,
    knowledgeScope: knowledgeConfig.scope,
    knowledgeLimit: knowledgeConfig.limit,
    knowledgeShowSources: knowledgeConfig.showSources,
    budget: createAgentBudgetForModel(input.model, input.maxTokens),
    toolContract: input.toolContract,
  });

  return {
    knowledgeConfig,
    agentContext,
  };
}
