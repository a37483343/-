import { listKnowledge } from './knowledgeStore';
import type { KnowledgeRecord, KnowledgeSearchQuery, KnowledgeSearchResult } from './types';

function tokenize(value: string) {
  return value
    .toLowerCase()
    .split(/[\s,，。.;；:：!！?？()[\]{}"'“”‘’<>/\\|_-]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function includesAny(source: string, terms: string[]) {
  const normalized = source.toLowerCase();
  return terms.some((term) => normalized.includes(term));
}

function obsidianSearchText(record: KnowledgeRecord) {
  if (record.metadata?.source !== 'obsidian') {
    return '';
  }
  return [
    record.metadata.vaultName,
    record.metadata.sourcePath,
    record.metadata.fileName,
    record.metadata.headingPath?.join(' '),
    record.metadata.obsidianTags?.join(' '),
    record.metadata.wikilinks?.join(' '),
    record.metadata.aliases?.join(' '),
    record.metadata.usageContexts?.join(' '),
  ].filter(Boolean).join('\n');
}

function scoreRecord(record: KnowledgeRecord, query: KnowledgeSearchQuery): KnowledgeSearchResult | undefined {
  const terms = tokenize(query.keyword ?? '');
  const queryTags = (query.tags ?? []).map((tag) => tag.toLowerCase().trim()).filter(Boolean);
  const relatedNodeIds = new Set(query.relatedNodeIds ?? []);
  const matchedFields = new Set<string>();
  let score = 0;

  if (query.type && query.type !== 'all') {
    if (record.type !== query.type) {
      return undefined;
    }
    matchedFields.add('type');
    score += 5;
  }

  if (query.scope && query.scope !== 'all' && record.metadata?.scope !== query.scope) {
    return undefined;
  }

  if (query.taskType && query.taskType !== 'all' && record.metadata?.taskType !== query.taskType) {
    return undefined;
  }

  if (queryTags.length) {
    const recordTags = record.tags.map((tag) => tag.toLowerCase());
    const matches = queryTags.filter((tag) => recordTags.includes(tag));
    if (!matches.length) {
      return undefined;
    }
    matchedFields.add('tags');
    score += matches.length * 12;
  }

  if (relatedNodeIds.size) {
    const matches = record.relatedNodeIds.filter((id) => relatedNodeIds.has(id));
    if (matches.length) {
      matchedFields.add('relatedNodeIds');
      score += matches.length * 14;
    }
  }

  if (terms.length) {
    if (includesAny(record.title, terms)) {
      matchedFields.add('title');
      score += 18;
    }
    if (includesAny(record.summary, terms)) {
      matchedFields.add('summary');
      score += 10;
    }
    if (includesAny(record.content, terms)) {
      matchedFields.add('content');
      score += 6;
    }
    if (includesAny(record.tags.join(' '), terms)) {
      matchedFields.add('tags');
      score += 8;
    }
    const obsidianText = obsidianSearchText(record);
    if (obsidianText && includesAny(obsidianText, terms)) {
      matchedFields.add('obsidian');
      score += 12;
    }
    if (record.metadata && includesAny(JSON.stringify(record.metadata), terms)) {
      matchedFields.add('metadata');
      score += 4;
    }
    if (!matchedFields.size && !queryTags.length && !query.type) {
      return undefined;
    }
  }

  if (!terms.length && !queryTags.length && (!query.type || query.type === 'all') && !relatedNodeIds.size) {
    score = 1;
  }

  if (score <= 0) {
    return undefined;
  }

  return {
    record,
    score,
    matchedFields: Array.from(matchedFields),
  };
}

export function searchKnowledge(query: KnowledgeSearchQuery): KnowledgeSearchResult[] {
  return listKnowledge(query.projectId)
    .filter((record) => !record.metadata?.obsidianDeleted)
    .map((record) => scoreRecord(record, query))
    .filter((result): result is KnowledgeSearchResult => Boolean(result))
    .sort((a, b) => b.score - a.score || Date.parse(b.record.updatedAt) - Date.parse(a.record.updatedAt))
    .slice(0, query.limit ?? 12);
}
