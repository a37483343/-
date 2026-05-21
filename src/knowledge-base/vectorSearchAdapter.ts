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
    return vectorAdapter.search(query);
  }
  return searchKnowledge(query);
}
