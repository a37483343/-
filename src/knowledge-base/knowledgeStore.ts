import { readStorage, writeStorage } from '../utils/storage';
import type { KnowledgeBaseState, KnowledgeRecord, KnowledgeType } from './types';

const GLOBAL_KNOWLEDGE_KEY = 'dark-ai-knowledge-base-v1';
const MAX_SUMMARY_LENGTH = 180;

export interface KnowledgeStoreAdapter {
  read: (projectId?: string) => KnowledgeBaseState;
  write: (state: KnowledgeBaseState, projectId?: string) => void;
}

const localJsonAdapter: KnowledgeStoreAdapter = {
  read: (projectId) => readStorage<KnowledgeBaseState>(knowledgeStorageKey(projectId), createEmptyKnowledgeState()),
  write: (state, projectId) => writeStorage(knowledgeStorageKey(projectId), state),
};

let activeAdapter: KnowledgeStoreAdapter = localJsonAdapter;

export function setKnowledgeStoreAdapter(adapter: KnowledgeStoreAdapter) {
  activeAdapter = adapter;
}

export function knowledgeStorageKey(projectId?: string) {
  return projectId ? `${GLOBAL_KNOWLEDGE_KEY}:${projectId}` : GLOBAL_KNOWLEDGE_KEY;
}

export function createKnowledgeId(prefix = 'knowledge') {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function createEmptyKnowledgeState(): KnowledgeBaseState {
  return {
    records: [],
    version: 1,
  };
}

function normalizeTags(tags?: string[]) {
  return Array.from(new Set(
    (tags ?? [])
      .flatMap((tag) => tag.split(/[，,]/))
      .map((tag) => tag.trim())
      .filter(Boolean),
  ));
}

function summarize(content: string, summary?: string) {
  const cleanSummary = summary?.trim();
  if (cleanSummary) {
    return cleanSummary.slice(0, MAX_SUMMARY_LENGTH);
  }
  return content.replace(/\s+/g, ' ').trim().slice(0, MAX_SUMMARY_LENGTH);
}

function normalizeComparable(value: string) {
  return value
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, '');
}

function hashString(value: string) {
  let hash = 5381;
  for (let index = 0; index < value.length; index += 1) {
    hash = ((hash << 5) + hash) ^ value.charCodeAt(index);
  }
  return `h${(hash >>> 0).toString(16)}`;
}

function normalizeMetadata(record: KnowledgeRecord) {
  const metadata = record.metadata ?? {};
  return {
    ...metadata,
    fingerprint: metadata.fingerprint ?? hashString(normalizeComparable(`${record.title}\n${record.content}`)),
    sourceHash: metadata.sourceHash ?? hashString(normalizeComparable(record.content)),
    aliases: Array.from(new Set([...(metadata.aliases ?? []), record.title].filter(Boolean))),
  };
}

function normalizeRecord(record: KnowledgeRecord): KnowledgeRecord {
  const now = new Date().toISOString();
  const normalized = {
    ...record,
    id: record.id || createKnowledgeId(),
    type: record.type || 'custom',
    title: record.title.trim() || 'Untitled knowledge',
    content: record.content ?? '',
    tags: normalizeTags(record.tags),
    summary: summarize(record.content ?? '', record.summary),
    relatedNodeIds: Array.from(new Set((record.relatedNodeIds ?? []).filter(Boolean))),
    createdAt: record.createdAt || now,
    updatedAt: record.updatedAt || now,
    metadata: record.metadata,
  };
  return {
    ...normalized,
    metadata: normalizeMetadata(normalized),
  };
}

function readState(projectId?: string) {
  const state = activeAdapter.read(projectId);
  return {
    version: 1 as const,
    records: Array.isArray(state.records) ? state.records.map(normalizeRecord) : [],
  };
}

function writeState(state: KnowledgeBaseState, projectId?: string) {
  activeAdapter.write({
    version: 1,
    records: state.records.map(normalizeRecord),
  }, projectId);
}

export function listKnowledge(projectId?: string) {
  return readState(projectId).records.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
}

export function getKnowledge(id: string, projectId?: string) {
  return listKnowledge(projectId).find((record) => record.id === id);
}

export function upsertKnowledge(
  record: Partial<KnowledgeRecord> & Pick<KnowledgeRecord, 'title' | 'content'> & { type?: KnowledgeType },
  projectId?: string,
) {
  const state = readState(projectId);
  const existing = record.id ? state.records.find((item) => item.id === record.id) : undefined;
  const now = new Date().toISOString();
  const nextRecord = normalizeRecord({
    id: record.id ?? createKnowledgeId(record.type ?? 'knowledge'),
    type: record.type ?? existing?.type ?? 'custom',
    title: record.title,
    content: record.content,
    tags: record.tags ?? existing?.tags ?? [],
    summary: record.summary ?? existing?.summary ?? '',
    relatedNodeIds: record.relatedNodeIds ?? existing?.relatedNodeIds ?? [],
    metadata: record.metadata ?? existing?.metadata,
    createdAt: existing?.createdAt ?? record.createdAt ?? now,
    updatedAt: now,
  });

  const records = existing
    ? state.records.map((item) => (item.id === nextRecord.id ? nextRecord : item))
    : [nextRecord, ...state.records];

  writeState({ ...state, records }, projectId);
  window.dispatchEvent(new CustomEvent('knowledge-base:changed', { detail: { projectId } }));
  return nextRecord;
}

export function deleteKnowledge(id: string, projectId?: string) {
  const state = readState(projectId);
  const records = state.records.filter((record) => record.id !== id);
  writeState({ ...state, records }, projectId);
  window.dispatchEvent(new CustomEvent('knowledge-base:changed', { detail: { projectId } }));
}

export function importKnowledge(records: KnowledgeRecord[], projectId?: string) {
  const state = readState(projectId);
  const byId = new Map(state.records.map((record) => [record.id, record]));
  records.forEach((record) => {
    const normalized = normalizeRecord(record);
    byId.set(normalized.id, normalized);
  });
  writeState({ ...state, records: Array.from(byId.values()) }, projectId);
  window.dispatchEvent(new CustomEvent('knowledge-base:changed', { detail: { projectId } }));
}
