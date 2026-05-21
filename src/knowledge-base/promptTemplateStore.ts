import { deleteKnowledge, listKnowledge, upsertKnowledge } from './knowledgeStore';
import type { PromptTemplateInput } from './types';

export function listPromptTemplates(projectId?: string) {
  return listKnowledge(projectId).filter((record) => record.type === 'prompt-template');
}

export function savePromptTemplate(template: PromptTemplateInput, projectId?: string) {
  return upsertKnowledge({
    id: template.id,
    type: 'prompt-template',
    title: template.title,
    content: template.content,
    tags: ['prompt-template', ...(template.tags ?? [])],
    summary: template.summary,
    relatedNodeIds: template.relatedNodeIds ?? [],
    metadata: {
      source: 'manual',
      modality: 'text',
    },
  }, projectId);
}

export function deletePromptTemplate(id: string, projectId?: string) {
  deleteKnowledge(id, projectId);
}
