import { useEffect, useRef, useState } from 'react';
import type { ProviderConfig } from '../../services/llm';
import type { ToastMessage } from '../../store/toastStore';
import {
  applyKnowledgeClassificationSuggestion,
  findDefaultClassifiedKnowledge,
  type KnowledgeClassificationSuggestion,
  type KnowledgeRecord,
} from '../../knowledge/panel/knowledgePanelServices';
import {
  knowledgeClassifierProviderIssue,
  runKnowledgePanelClassification,
  type KnowledgeClassificationProgress,
} from '../../knowledge/panel/knowledgePanelClassificationWorkflow';

type PushToast = (toast: Omit<ToastMessage, 'id'>) => void;

interface UseKnowledgeClassificationQueueOptions {
  projectId?: string;
  records: KnowledgeRecord[];
  visibleRecords: KnowledgeRecord[];
  activeProvider?: ProviderConfig;
  pushToast: PushToast;
  onKnowledgeChanged: () => void;
  refreshVectorIndexIfAvailable: () => void;
}

export function useKnowledgeClassificationQueue({
  projectId,
  records,
  visibleRecords,
  activeProvider,
  pushToast,
  onKnowledgeChanged,
  refreshVectorIndexIfAvailable,
}: UseKnowledgeClassificationQueueOptions) {
  const [classificationLoading, setClassificationLoading] = useState(false);
  const [classificationSummary, setClassificationSummary] = useState('');
  const [classificationProgress, setClassificationProgress] = useState<KnowledgeClassificationProgress>();
  const [classificationSuggestions, setClassificationSuggestions] = useState<KnowledgeClassificationSuggestion[]>([]);
  const classificationAbortRef = useRef<AbortController | undefined>(undefined);

  useEffect(() => () => {
    classificationAbortRef.current?.abort();
  }, []);

  function recordForClassificationSuggestion(suggestion: KnowledgeClassificationSuggestion) {
    return records.find((record) => record.id === suggestion.recordId);
  }

  function applyClassificationSuggestion(suggestion: KnowledgeClassificationSuggestion) {
    const record = recordForClassificationSuggestion(suggestion);
    if (!record) {
      setClassificationSuggestions((items) => items.filter((item) => item.recordId !== suggestion.recordId));
      return;
    }
    applyKnowledgeClassificationSuggestion(projectId, record, suggestion);
    setClassificationSuggestions((items) => items.filter((item) => item.recordId !== suggestion.recordId));
    onKnowledgeChanged();
    refreshVectorIndexIfAvailable();
  }

  function skipClassificationSuggestion(suggestion: KnowledgeClassificationSuggestion) {
    setClassificationSuggestions((items) => items.filter((item) => item.recordId !== suggestion.recordId));
  }

  async function runKnowledgeAutoClassificationAll(recordsToClassify: KnowledgeRecord[], label: string) {
    if (classificationLoading) {
      pushToast({ tone: 'info', title: 'AI 分类正在运行', detail: '可以先停止当前任务，再重新开始。' });
      return 'AI 分类正在运行，本次新增资料已入库，可稍后再整理默认分类资料。';
    }
    const uniqueRecords = Array.from(new Map(recordsToClassify.map((record) => [record.id, record])).values());
    if (!uniqueRecords.length) {
      pushToast({ tone: 'info', title: '没有需要分类的资料' });
      return '没有需要 AI 分类的新增资料。';
    }
    const issue = knowledgeClassifierProviderIssue(activeProvider);
    const provider = activeProvider;
    if (issue || !provider) {
      const message = `${label}已入库，但 AI 分类未执行：${issue}`;
      setClassificationSummary(message);
      pushToast({ tone: 'info', title: 'AI 分类未执行', detail: issue });
      return `AI 分类未执行：${issue}`;
    }

    const controller = new AbortController();
    classificationAbortRef.current = controller;

    setClassificationLoading(true);

    try {
      const result = await runKnowledgePanelClassification({
        projectId,
        records: uniqueRecords,
        provider,
        signal: controller.signal,
        recordForSuggestion: recordForClassificationSuggestion,
        onProgress: setClassificationProgress,
        onSummary: setClassificationSummary,
      });

      if (result.autoApplied.length) {
        onKnowledgeChanged();
        refreshVectorIndexIfAvailable();
      }
      if (result.pending.length) {
        setClassificationSuggestions((current) => [
          ...result.pending,
          ...current.filter((item) => !result.pending.some((next) => next.recordId === item.recordId)),
        ]);
      }

      setClassificationProgress({
        current: result.processedRecords,
        total: result.totalRecords,
        autoApplied: result.autoApplied.length,
        pending: result.pending.length,
        failures: result.failures.length,
        skipped: 0,
        currentBatch: result.completedBatches,
        totalBatches: result.totalBatches,
        stopped: result.stopped,
      });
      setClassificationSummary(result.summary);
      pushToast({
        tone: result.failures.length && !result.autoApplied.length && !result.pending.length ? 'error' : 'success',
        title: result.stopped ? 'AI 分类已停止' : 'AI 分类完成',
        detail: result.summary,
      });
      return result.summary;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'AI 分类失败。';
      setClassificationSummary(message);
      pushToast({ tone: 'error', title: 'AI 分类失败', detail: message });
      return message;
    } finally {
      if (classificationAbortRef.current === controller) {
        classificationAbortRef.current = undefined;
      }
      setClassificationLoading(false);
    }
  }

  function stopKnowledgeAutoClassification() {
    classificationAbortRef.current?.abort();
    setClassificationSummary('正在停止 AI 分类...');
    setClassificationProgress((progress) => progress ? { ...progress, stopped: true } : progress);
  }

  function classifyDefaultKnowledgeRecords() {
    const candidates = findDefaultClassifiedKnowledge(records);
    void runKnowledgeAutoClassificationAll(candidates, '默认分类资料');
  }

  function classifyVisibleKnowledgeRecords() {
    void runKnowledgeAutoClassificationAll(visibleRecords.length ? visibleRecords : records, '当前资料');
  }

  return {
    classificationLoading,
    classificationSummary,
    classificationProgress,
    classificationSuggestions,
    setClassificationSummary,
    setClassificationProgress,
    applyClassificationSuggestion,
    skipClassificationSuggestion,
    runKnowledgeAutoClassificationAll,
    stopKnowledgeAutoClassification,
    classifyDefaultKnowledgeRecords,
    classifyVisibleKnowledgeRecords,
  };
}
