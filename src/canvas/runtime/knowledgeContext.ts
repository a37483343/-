import { buildAgentContext } from '../../knowledge/context/agentContextService';
import type {
  AgentContextBuildInput,
  AgentContextBuildResult,
  AgentContextSource,
  AgentTaskType,
} from '../../knowledge/domain/knowledgeTypes';
import {
  prepareProjectKnowledgeVectorSearch,
  type KnowledgeVectorIndexStatus,
} from '../../knowledge/retrieval/knowledgeRetrieval';
import { listKnowledge, upsertKnowledge } from '../../knowledge/storage/knowledgeRepository';
import type { ProviderConfig } from '../../services/llm';
import type { RunLogKnowledgeSource } from '../../types';

export type {
  AgentContextBuildInput,
  AgentContextBuildResult,
  AgentContextSource,
  AgentTaskType,
  KnowledgeVectorIndexStatus,
};

export type CanvasRuntimeKnowledgeRecordInput = Parameters<typeof upsertKnowledge>[0];
export type CanvasRuntimeKnowledgeSearchStatus = Pick<
  KnowledgeVectorIndexStatus,
  'enabled' | 'indexedChunks' | 'error'
>;

export function buildCanvasRuntimeKnowledgeContext(
  input: AgentContextBuildInput,
): Promise<AgentContextBuildResult> {
  return buildAgentContext(input);
}

export function countCanvasRuntimeKnowledgeRecords(projectId?: string) {
  return listKnowledge(projectId).length;
}

export function prepareCanvasRuntimeKnowledgeSearch(
  projectId: string | undefined,
  provider: ProviderConfig,
): Promise<KnowledgeVectorIndexStatus> {
  return prepareProjectKnowledgeVectorSearch(projectId, provider);
}

export function createCanvasRuntimeKnowledgeDisabledStatus(
  error = 'Knowledge reading disabled.',
): KnowledgeVectorIndexStatus {
  return {
    enabled: false,
    indexedRecords: 0,
    indexedChunks: 0,
    reindexedRecords: 0,
    error,
  };
}

export function saveCanvasRuntimeKnowledgeRecord(
  record: CanvasRuntimeKnowledgeRecordInput,
  projectId?: string,
) {
  return upsertKnowledge(record, projectId);
}

export function toCanvasRunLogKnowledgeSources(
  sources: AgentContextSource[],
): RunLogKnowledgeSource[] {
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

export function summarizeCanvasKnowledgeRetrievalModes(sources: AgentContextSource[]) {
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

export function describeCanvasKnowledgeSearch(
  status: CanvasRuntimeKnowledgeSearchStatus,
  sources: AgentContextSource[],
) {
  const hitSummary = summarizeCanvasKnowledgeRetrievalModes(sources);
  if (status.enabled) {
    return `Knowledge search: vector index ready (${status.indexedChunks} chunk(s)); hits: ${hitSummary}.`;
  }
  if (status.error) {
    return `Knowledge search: keyword fallback; vector unavailable: ${status.error}; hits: ${hitSummary}.`;
  }
  return `Knowledge search: keyword fallback; hits: ${hitSummary}.`;
}
