import { listKnowledge, upsertKnowledge } from './knowledgeStore';
import type { KnowledgeRecord, KnowledgeScope } from './types';

export function listMemories(projectId: string | undefined, scope?: KnowledgeScope) {
  return listKnowledge(projectId).filter((record) => (
    (record.type === 'project-memory' || record.type === 'session-memory') &&
    (!scope || record.metadata?.scope === scope)
  ));
}

export function saveMemory(
  projectId: string | undefined,
  input: Pick<KnowledgeRecord, 'title' | 'content'> & {
    id?: string;
    scope: KnowledgeScope;
    tags?: string[];
    relatedNodeIds?: string[];
    summary?: string;
  },
) {
  return upsertKnowledge({
    id: input.id,
    type: input.scope === 'project' ? 'project-memory' : 'session-memory',
    title: input.title,
    content: input.content,
    tags: [input.scope === 'project' ? 'project-memory' : 'session-memory', ...(input.tags ?? [])],
    summary: input.summary,
    relatedNodeIds: input.relatedNodeIds ?? [],
    metadata: {
      source: 'manual',
      scope: input.scope,
    },
  }, projectId);
}
