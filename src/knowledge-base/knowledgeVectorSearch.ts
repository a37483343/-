import { embedTexts, type ProviderConfig } from '../services/llm';
import { chunkKnowledgeRecord } from './knowledgeChunking';
import { listKnowledge } from './knowledgeStore';
import { searchKnowledge } from './knowledgeSearch';
import { clampTextToTokenBudget } from './tokenEstimate';
import type { KnowledgeRecord, KnowledgeSearchQuery, KnowledgeSearchResult } from './types';
import {
  createKnowledgeVectorChunkId,
  deleteKnowledgeVectorChunks,
  listKnowledgeVectorChunks,
  replaceKnowledgeVectorChunks,
  vectorChunkProjectKey,
  vectorChunkRecordKey,
  type KnowledgeVectorChunkRecord,
} from './vectorIndexStore';
import {
  setKnowledgeVectorSearchAdapter,
  type KnowledgeVectorSearchAdapter,
} from './vectorSearchAdapter';

const DEFAULT_OPENAI_EMBEDDING_MODEL = 'text-embedding-3-small';
const LOCAL_FALLBACK_EMBEDDING_MODEL = 'local-keyword-vector-v1';
const LOCAL_EMBEDDING_DIMENSIONS = 384;
const EMBEDDING_BATCH_SIZE = 24;
const NON_EMBEDDING_PROVIDER_TYPES = new Set<ProviderConfig['providerType']>(['gemini', 'anthropic', 'modelscope', 'minimax']);

export interface KnowledgeVectorIndexStatus {
  enabled: boolean;
  indexedRecords: number;
  indexedChunks: number;
  reindexedRecords: number;
  model?: string;
  error?: string;
}

export async function readProjectKnowledgeVectorIndexStatus(
  projectId?: string,
): Promise<KnowledgeVectorIndexStatus> {
  const chunks = await listKnowledgeVectorChunks(projectId);
  return {
    enabled: chunks.length > 0,
    indexedRecords: new Set(chunks.map((chunk) => chunk.knowledgeId)).size,
    indexedChunks: chunks.length,
    reindexedRecords: 0,
    model: chunks[0]?.embeddingModel,
  };
}

export function resolveEmbeddingModel(provider: ProviderConfig) {
  const configured = provider.embeddingModel?.trim();
  if (configured) {
    return configured;
  }
  if (provider.providerType === 'openai-compatible') {
    return DEFAULT_OPENAI_EMBEDDING_MODEL;
  }
  return undefined;
}

export function knowledgeVectorModelLabel(model?: string) {
  if (!model) {
    return '';
  }
  if (model === LOCAL_FALLBACK_EMBEDDING_MODEL) {
    return '本地轻量向量索引';
  }
  return model;
}

function canEmbedWithProvider(provider: ProviderConfig, model?: string) {
  if (model === LOCAL_FALLBACK_EMBEDDING_MODEL) {
    return true;
  }
  return Boolean(
    model &&
    !NON_EMBEDDING_PROVIDER_TYPES.has(provider.providerType) &&
    provider.baseUrl.trim() &&
    provider.apiKey.trim(),
  );
}

export function getEmbeddingProviderIssue(provider?: ProviderConfig) {
  if (!provider) {
    return '请先选择文本 Provider。';
  }
  if (NON_EMBEDDING_PROVIDER_TYPES.has(provider.providerType)) {
    return '当前向量 MVP 先支持 OpenAI-compatible Embedding 端点，Gemini / Anthropic / ModelScope / MiniMax 目前不接入向量索引。';
  }
  if (!provider.baseUrl.trim()) {
    return '请先填写 Embedding 可用的 Base URL。';
  }
  if (!provider.apiKey.trim()) {
    return '请先填写 Embedding 可用的 API Key。';
  }
  if (!resolveEmbeddingModel(provider)) {
    return '请先填写 Embedding Model。';
  }
  return undefined;
}

export const getEmbeddingProvidersIssue = getEmbeddingProviderIssue;

function hashEmbeddingToken(token: string) {
  let hash = 2166136261;
  for (let index = 0; index < token.length; index += 1) {
    hash ^= token.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function localEmbeddingTokens(text: string) {
  const normalized = text.toLowerCase();
  const tokens = normalized.match(/[\p{L}\p{N}]+/gu) ?? [];
  const cjkChars = normalized.match(/[\u3400-\u9fff]/g) ?? [];
  const cjkBigrams = cjkChars.slice(0, -1).map((char, index) => `${char}${cjkChars[index + 1]}`);
  return [...tokens, ...cjkBigrams];
}

function createLocalEmbedding(text: string) {
  const vector = new Array<number>(LOCAL_EMBEDDING_DIMENSIONS).fill(0);
  const tokens = localEmbeddingTokens(text);
  if (!tokens.length) {
    return vector;
  }

  tokens.forEach((token) => {
    const hash = hashEmbeddingToken(token);
    const index = hash % LOCAL_EMBEDDING_DIMENSIONS;
    vector[index] += (hash & 1) ? 1 : -1;
  });

  const magnitude = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
  return magnitude ? vector.map((value) => value / magnitude) : vector;
}

function sourceHashForRecord(record: KnowledgeRecord) {
  return record.metadata?.sourceHash ?? `${record.updatedAt}:${record.content.length}`;
}

function groupChunksByKnowledgeId(chunks: KnowledgeVectorChunkRecord[]) {
  const grouped = new Map<string, KnowledgeVectorChunkRecord[]>();
  chunks.forEach((chunk) => {
    grouped.set(chunk.knowledgeId, [...(grouped.get(chunk.knowledgeId) ?? []), chunk]);
  });
  return grouped;
}

function chunksMatchRecord(
  chunks: KnowledgeVectorChunkRecord[] | undefined,
  record: KnowledgeRecord,
  provider: ProviderConfig,
  embeddingModel: string,
) {
  if (!chunks?.length) {
    return false;
  }
  const sourceHash = sourceHashForRecord(record);
  return chunks.every((chunk) => (
    chunk.sourceHash === sourceHash &&
    chunk.embeddingProviderId === provider.id &&
    chunk.embeddingModel === embeddingModel &&
    chunk.embedding.length > 0
  ));
}

async function embedInBatches(provider: ProviderConfig, model: string, inputs: string[]) {
  if (model === LOCAL_FALLBACK_EMBEDDING_MODEL) {
    return inputs.map(createLocalEmbedding);
  }

  const embeddings: number[][] = [];
  for (let index = 0; index < inputs.length; index += EMBEDDING_BATCH_SIZE) {
    const batch = inputs.slice(index, index + EMBEDDING_BATCH_SIZE);
    const result = await embedTexts({
      provider: provider.providerType,
      baseUrl: provider.baseUrl,
      apiKey: provider.apiKey,
      model,
      inputs: batch,
      timeoutMs: 30000,
    });

    if (!result.ok || !result.embeddings) {
      throw new Error(result.error ?? 'Embedding request failed.');
    }
    embeddings.push(...result.embeddings);
  }
  return embeddings;
}

async function indexKnowledgeRecord(
  projectId: string | undefined,
  record: KnowledgeRecord,
  provider: ProviderConfig,
  embeddingModel: string,
) {
  const drafts = chunkKnowledgeRecord(record);
  if (!drafts.length) {
    await deleteKnowledgeVectorChunks(projectId, record.id);
    return [];
  }

  const embeddings = await embedInBatches(provider, embeddingModel, drafts.map((draft) => draft.content));
  const updatedAt = new Date().toISOString();
  const chunks = drafts.map((draft, index): KnowledgeVectorChunkRecord => ({
    id: createKnowledgeVectorChunkId(projectId, record.id, draft.chunkIndex),
    projectKey: vectorChunkProjectKey(projectId),
    recordKey: vectorChunkRecordKey(projectId, record.id),
    projectId,
    knowledgeId: record.id,
    chunkIndex: draft.chunkIndex,
    title: record.title,
    content: draft.content,
    sourceHash: draft.sourceHash,
    embeddingProviderId: provider.id,
    embeddingModel,
    embedding: embeddings[index] ?? [],
    updatedAt,
  }));

  await replaceKnowledgeVectorChunks(projectId, record.id, chunks);
  return chunks;
}

export async function ensureProjectKnowledgeVectorIndex(
  projectId: string | undefined,
  provider: ProviderConfig,
  embeddingModel = resolveEmbeddingModel(provider),
): Promise<KnowledgeVectorIndexStatus> {
  const localFallback = embeddingModel === LOCAL_FALLBACK_EMBEDDING_MODEL;
  const issue = localFallback ? undefined : getEmbeddingProviderIssue(provider);
  if (issue || !canEmbedWithProvider(provider, embeddingModel) || !embeddingModel) {
    return {
      enabled: false,
      indexedRecords: 0,
      indexedChunks: 0,
      reindexedRecords: 0,
      error: issue,
    };
  }

  const records = listKnowledge(projectId).filter((record) => record.content.trim() && !record.metadata?.obsidianDeleted);
  const chunks = await listKnowledgeVectorChunks(projectId);
  const chunksByKnowledgeId = groupChunksByKnowledgeId(chunks);
  const recordIds = new Set(records.map((record) => record.id));

  await Promise.all(Array.from(chunksByKnowledgeId.keys())
    .filter((knowledgeId) => !recordIds.has(knowledgeId))
    .map((knowledgeId) => deleteKnowledgeVectorChunks(projectId, knowledgeId)));

  let reindexedRecords = 0;
  for (const record of records) {
    if (chunksMatchRecord(chunksByKnowledgeId.get(record.id), record, provider, embeddingModel)) {
      continue;
    }
    await indexKnowledgeRecord(projectId, record, provider, embeddingModel);
    reindexedRecords += 1;
  }

  const indexedChunks = await listKnowledgeVectorChunks(projectId);
  const validChunks = indexedChunks.filter((chunk) => (
    chunk.embeddingProviderId === provider.id &&
    chunk.embeddingModel === embeddingModel
  ));
  return {
    enabled: true,
    indexedRecords: new Set(validChunks.map((chunk) => chunk.knowledgeId)).size,
    indexedChunks: validChunks.length,
    reindexedRecords,
    model: embeddingModel,
  };
}

async function prepareLocalFallbackVectorSearch(
  projectId: string | undefined,
  provider: ProviderConfig,
): Promise<KnowledgeVectorIndexStatus> {
  const status = await ensureProjectKnowledgeVectorIndex(projectId, provider, LOCAL_FALLBACK_EMBEDDING_MODEL);
  setKnowledgeVectorSearchAdapter(createVectorSearchAdapter(provider, LOCAL_FALLBACK_EMBEDDING_MODEL));
  return {
    ...status,
    model: LOCAL_FALLBACK_EMBEDDING_MODEL,
    error: undefined,
  };
}

function staticFiltersMatch(record: KnowledgeRecord, query: KnowledgeSearchQuery) {
  if (query.type && query.type !== 'all' && record.type !== query.type) {
    return false;
  }
  if (query.scope && query.scope !== 'all' && record.metadata?.scope !== query.scope) {
    return false;
  }
  if (query.taskType && query.taskType !== 'all' && record.metadata?.taskType !== query.taskType) {
    return false;
  }

  const tags = (query.tags ?? []).map((tag) => tag.toLowerCase().trim()).filter(Boolean);
  if (tags.length) {
    const recordTags = new Set(record.tags.map((tag) => tag.toLowerCase()));
    return tags.some((tag) => recordTags.has(tag));
  }
  return true;
}

function cosineSimilarity(left: number[], right: number[]) {
  if (!left.length || left.length !== right.length) {
    return undefined;
  }

  let dot = 0;
  let leftLength = 0;
  let rightLength = 0;
  for (let index = 0; index < left.length; index += 1) {
    const leftValue = left[index] ?? 0;
    const rightValue = right[index] ?? 0;
    dot += leftValue * rightValue;
    leftLength += leftValue * leftValue;
    rightLength += rightValue * rightValue;
  }

  if (!leftLength || !rightLength) {
    return undefined;
  }
  return dot / (Math.sqrt(leftLength) * Math.sqrt(rightLength));
}

function vectorScore(similarity: number) {
  return Math.max(0, (similarity + 1) * 18);
}

function mergeSearchResults(
  keywordResults: KnowledgeSearchResult[],
  vectorResults: KnowledgeSearchResult[],
  limit: number,
) {
  const results = new Map(keywordResults.map((result) => [result.record.id, result]));
  vectorResults.forEach((vectorResult) => {
    const existing = results.get(vectorResult.record.id);
    if (!existing) {
      results.set(vectorResult.record.id, vectorResult);
      return;
    }
    results.set(vectorResult.record.id, {
      record: existing.record,
      score: existing.score + vectorResult.score,
      matchedFields: Array.from(new Set([...existing.matchedFields, ...vectorResult.matchedFields])),
    });
  });
  return Array.from(results.values())
    .sort((a, b) => b.score - a.score || Date.parse(b.record.updatedAt) - Date.parse(a.record.updatedAt))
    .slice(0, limit);
}

function createVectorSearchAdapter(provider: ProviderConfig, embeddingModel: string): KnowledgeVectorSearchAdapter {
  return {
    search: async (query) => {
      const limit = query.limit ?? 12;
      const keywordResults = searchKnowledge({
        ...query,
        limit: Math.max(limit * 2, limit),
      });
      const keyword = query.keyword?.trim();
      if (!keyword) {
        return keywordResults.slice(0, limit);
      }

      const embeddingQuery = clampTextToTokenBudget(keyword, 1200).text;
      const queryEmbedding = await embedInBatches(provider, embeddingModel, [embeddingQuery]);
      const vector = queryEmbedding[0];
      if (!vector) {
        return keywordResults.slice(0, limit);
      }

      const records = listKnowledge(query.projectId).filter((record) => !record.metadata?.obsidianDeleted);
      const recordsById = new Map(records.map((record) => [record.id, record]));
      const bestVectorMatches = new Map<string, KnowledgeSearchResult>();
      const chunks = await listKnowledgeVectorChunks(query.projectId);
      chunks
        .filter((chunk) => (
          chunk.embeddingProviderId === provider.id &&
          chunk.embeddingModel === embeddingModel
        ))
        .forEach((chunk) => {
          const record = recordsById.get(chunk.knowledgeId);
          if (!record || !staticFiltersMatch(record, query)) {
            return;
          }
          const similarity = cosineSimilarity(vector, chunk.embedding);
          if (similarity === undefined) {
            return;
          }
          const next: KnowledgeSearchResult = {
            record,
            score: vectorScore(similarity),
            matchedFields: ['vector'],
          };
          const existing = bestVectorMatches.get(record.id);
          if (!existing || next.score > existing.score) {
            bestVectorMatches.set(record.id, next);
          }
        });

      return mergeSearchResults(keywordResults, Array.from(bestVectorMatches.values()), limit);
    },
  };
}

export async function prepareProjectKnowledgeVectorSearch(
  projectId: string | undefined,
  provider: ProviderConfig,
): Promise<KnowledgeVectorIndexStatus> {
  const embeddingModel = resolveEmbeddingModel(provider);
  const issue = getEmbeddingProviderIssue(provider);
  if (issue || !canEmbedWithProvider(provider, embeddingModel) || !embeddingModel) {
    try {
      return await prepareLocalFallbackVectorSearch(projectId, provider);
    } catch {
      setKnowledgeVectorSearchAdapter(undefined);
      return {
        enabled: false,
        indexedRecords: 0,
        indexedChunks: 0,
        reindexedRecords: 0,
        error: issue,
      };
    }
  }

  try {
    const status = await ensureProjectKnowledgeVectorIndex(projectId, provider, embeddingModel);
    setKnowledgeVectorSearchAdapter(createVectorSearchAdapter(provider, embeddingModel));
    return status;
  } catch (error) {
    try {
      return await prepareLocalFallbackVectorSearch(projectId, provider);
    } catch {
      setKnowledgeVectorSearchAdapter(undefined);
      return {
        enabled: false,
        indexedRecords: 0,
        indexedChunks: 0,
        reindexedRecords: 0,
        model: embeddingModel,
        error: error instanceof Error ? error.message : 'Knowledge vector indexing failed.',
      };
    }
  }
}
