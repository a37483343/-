import { searchKnowledge } from './knowledgeSearch';
import type { KnowledgeSearchQuery, KnowledgeSearchResult } from './types';

export interface KnowledgeVectorSearchAdapter {
  search: (query: KnowledgeSearchQuery) => Promise<KnowledgeSearchResult[]>;
}

let vectorAdapter: KnowledgeVectorSearchAdapter | undefined;

export function setKnowledgeVectorSearchAdapter(adapter?: KnowledgeVectorSearchAdapter) {
  vectorAdapter = adapter;
}

export async function searchKnowledgeWithFutureVectorFallback(query: KnowledgeSearchQuery) {
  if (vectorAdapter) {
    try {
      return await vectorAdapter.search(query);
    } catch {
      return searchKnowledge(query);
    }
  }
  return searchKnowledge(query);
}
