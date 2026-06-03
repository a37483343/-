import { buildAgentContext } from '../../knowledge/context/agentContextService';
import type {
  AgentContextBuildResult,
  AgentContextSource,
  AgentTaskType,
} from '../../knowledge/domain/knowledgeTypes';
import type {
  CanvasNodeData,
  CanvasRunContext,
  RunLogKnowledgeSource,
} from '../../types';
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

export interface AgentKnowledgeSearchStatus {
  enabled: boolean;
  indexedChunks: number;
  error?: string;
}

export function createCanvasRuntimeId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function toRunLogKnowledgeSources(sources: AgentContextSource[]): RunLogKnowledgeSource[] {
  return sources.map((source) => ({
    id: source.id,
    title: source.title,
    type: source.type,
    retrievalMode: source.retrievalMode,
    score: source.score,
    tokens: source.tokens,
    matchedFields: source.matchedFields,
  }));
}

export function summarizeAgentRetrievalModes(sources: AgentContextSource[]) {
  const counts = sources.reduce<Record<string, number>>((summary, source) => {
    summary[source.retrievalMode] = (summary[source.retrievalMode] ?? 0) + 1;
    return summary;
  }, {});

  return [
    counts.hybrid ? `${counts.hybrid} hybrid` : '',
    counts.vector ? `${counts.vector} vector` : '',
    counts.keyword ? `${counts.keyword} keyword` : '',
    counts.memory ? `${counts.memory} memory` : '',
    counts.template ? `${counts.template} template` : '',
    counts.recent ? `${counts.recent} recent` : '',
    counts.feedback ? `${counts.feedback} feedback` : '',
    counts.unknown ? `${counts.unknown} unknown` : '',
  ].filter(Boolean).join(', ') || 'no matches';
}

export function describeAgentKnowledgeSearch(status: AgentKnowledgeSearchStatus, sources: AgentContextSource[]) {
  const hitSummary = summarizeAgentRetrievalModes(sources);
  if (status.enabled) {
    return `Knowledge search: vector index ready (${status.indexedChunks} chunk(s)); hits: ${hitSummary}.`;
  }
  if (status.error) {
    return `Knowledge search: keyword fallback; vector unavailable: ${status.error}; hits: ${hitSummary}.`;
  }
  return `Knowledge search: keyword fallback; hits: ${hitSummary}.`;
}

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
  const agentContext = await buildAgentContext({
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
