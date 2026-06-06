import type { ProviderConfig } from '../../services/llm';
import {
  applyKnowledgeClassificationSuggestion,
  classifyKnowledgeRecordBatch,
  planKnowledgeClassificationBatches,
  type KnowledgeClassificationSuggestion,
  type KnowledgeRecord,
} from './knowledgePanelServices';

export const KNOWLEDGE_CLASSIFICATION_BATCH_TIMEOUT_MS = 60000;

export interface KnowledgeClassificationProgress {
  current: number;
  total: number;
  currentTitle?: string;
  autoApplied: number;
  pending: number;
  failures: number;
  skipped: number;
  currentBatch?: number;
  totalBatches?: number;
  stopped?: boolean;
}

export interface KnowledgePanelClassificationFailure {
  recordId: string;
  title: string;
  error: string;
}

export interface KnowledgePanelClassificationResult {
  summary: string;
  stopped: boolean;
  autoApplied: KnowledgeClassificationSuggestion[];
  pending: KnowledgeClassificationSuggestion[];
  failures: KnowledgePanelClassificationFailure[];
  processedRecords: number;
  completedBatches: number;
  totalBatches: number;
  totalRecords: number;
}

export function knowledgeClassifierProviderIssue(provider: ProviderConfig | undefined) {
  if (!provider) {
    return '请先配置文本模型后再进行 AI 分类。';
  }
  if (!provider.baseUrl.trim()) {
    return '文本模型缺少 Base URL，无法进行 AI 分类。';
  }
  if (!provider.apiKey.trim()) {
    return '文本模型缺少 API Key，无法进行 AI 分类。';
  }
  if (!provider.model.trim()) {
    return '文本模型缺少模型名称，无法进行 AI 分类。';
  }
  return undefined;
}

export async function runKnowledgePanelClassification({
  projectId,
  records,
  provider,
  signal,
  recordForSuggestion,
  onProgress,
  onSummary,
}: {
  projectId?: string;
  records: KnowledgeRecord[];
  provider: ProviderConfig;
  signal: AbortSignal;
  recordForSuggestion?: (suggestion: KnowledgeClassificationSuggestion) => KnowledgeRecord | undefined;
  onProgress?: (progress: KnowledgeClassificationProgress) => void;
  onSummary?: (summary: string) => void;
}): Promise<KnowledgePanelClassificationResult> {
  const uniqueRecords = Array.from(new Map(records.map((record) => [record.id, record])).values());
  const batches = planKnowledgeClassificationBatches(uniqueRecords);
  const autoApplied: KnowledgeClassificationSuggestion[] = [];
  const pending: KnowledgeClassificationSuggestion[] = [];
  const failures: KnowledgePanelClassificationFailure[] = [];
  let processedRecords = 0;
  let completedBatches = 0;

  onProgress?.({
    current: 0,
    total: uniqueRecords.length,
    autoApplied: 0,
    pending: 0,
    failures: 0,
    skipped: 0,
    currentBatch: 0,
    totalBatches: batches.length,
  });
  onSummary?.(`准备分析 ${uniqueRecords.length} 条资料，共 ${batches.length} 批...`);

  for (let batchIndex = 0; batchIndex < batches.length; batchIndex += 1) {
    const batch = batches[batchIndex];
    if (signal.aborted) {
      break;
    }

    const batchLabel = `第 ${batchIndex + 1} / ${batches.length} 批，${batch.records.length} 条资料`;
    onProgress?.({
      current: processedRecords,
      total: uniqueRecords.length,
      currentTitle: batchLabel,
      autoApplied: autoApplied.length,
      pending: pending.length,
      failures: failures.length,
      skipped: 0,
      currentBatch: batchIndex + 1,
      totalBatches: batches.length,
    });
    onSummary?.(`正在分析 ${batchLabel}`);

    const result = await classifyKnowledgeRecordBatch(batch.records, provider, {
      signal,
      timeoutMs: KNOWLEDGE_CLASSIFICATION_BATCH_TIMEOUT_MS,
    });
    if (signal.aborted) {
      break;
    }

    result.suggestions.forEach((suggestion) => {
      const record = batch.records.find((item) => item.id === suggestion.recordId) ?? recordForSuggestion?.(suggestion);
      if (suggestion.confidence >= 0.82 && record) {
        applyKnowledgeClassificationSuggestion(projectId, record, suggestion);
        autoApplied.push(suggestion);
        return;
      }
      pending.push(suggestion);
    });
    failures.push(...result.failures);
    processedRecords += batch.records.length;
    completedBatches = batchIndex + 1;

    onProgress?.({
      current: processedRecords,
      total: uniqueRecords.length,
      currentTitle: batchLabel,
      autoApplied: autoApplied.length,
      pending: pending.length,
      failures: failures.length,
      skipped: 0,
      currentBatch: batchIndex + 1,
      totalBatches: batches.length,
    });
  }

  const stopped = signal.aborted;
  const summary = [
    stopped ? `AI 分类已停止，已处理 ${processedRecords} / ${uniqueRecords.length} 条资料` : `AI 已处理 ${processedRecords} 条资料`,
    `自动应用 ${autoApplied.length} 条`,
    pending.length ? `${pending.length} 条待确认` : '',
    failures.length ? `${failures.length} 条失败` : '',
    batches.length > 1 ? `共 ${batches.length} 批` : '',
  ].filter(Boolean).join('，');

  return {
    summary,
    stopped,
    autoApplied,
    pending,
    failures,
    processedRecords,
    completedBatches,
    totalBatches: batches.length,
    totalRecords: uniqueRecords.length,
  };
}
