import type { Dispatch, SetStateAction } from 'react';
import type { ProviderConfig } from '../../services/llm';
import type { ToastMessage } from '../../store/toastStore';
import {
  applyKnowledgeIngestionCandidate,
  ingestKnowledgeBatch,
  type KnowledgeCategoryId,
  type KnowledgeDomainId,
  type KnowledgeIngestionCandidate,
  type KnowledgeIngestionDecision,
  type KnowledgeIngestionItem,
  type KnowledgeLibrarySaveResult,
  type KnowledgeRecord,
  type KnowledgeScope,
  type KnowledgeType,
  type KnowledgeVectorIndexStatus,
} from '../../knowledge/panel/knowledgePanelServices';
import {
  createKnowledgeFeedItems,
  shouldAutoApplyCandidate,
  summarizeIngestionResult,
} from '../../knowledge/panel/knowledgePanelIngestion';
import { parseTags, tagsWithBusinessMeta } from '../../knowledge/panel/knowledgePanelModel';
import { useKnowledgeClassificationQueue } from './useKnowledgeClassificationQueue';
import { useKnowledgeDuplicateQueue } from './useKnowledgeDuplicateQueue';
import { useKnowledgeFileImport } from './useKnowledgeFileImport';

type PushToast = (toast: Omit<ToastMessage, 'id'>) => void;

interface UseKnowledgeFeedQueueOptions {
  projectId?: string;
  records: KnowledgeRecord[];
  visibleRecords: KnowledgeRecord[];
  activeProvider?: ProviderConfig;
  feedText: string;
  feedTags: string;
  feedDomainId: KnowledgeDomainId;
  feedCategoryId: KnowledgeCategoryId;
  feedType: KnowledgeType;
  feedScope: KnowledgeScope;
  ingestionCandidates: KnowledgeIngestionCandidate[];
  setIngestionCandidates: Dispatch<SetStateAction<KnowledgeIngestionCandidate[]>>;
  pushToast: PushToast;
  onOpenFeed: () => void;
  onKnowledgeChanged: () => void;
  onLibrarySaveResult: (result: KnowledgeLibrarySaveResult) => void;
  refreshVectorIndex: () => Promise<KnowledgeVectorIndexStatus | undefined>;
  refreshVectorIndexIfAvailable: () => void;
}

export function useKnowledgeFeedQueue({
  projectId,
  records,
  visibleRecords,
  activeProvider,
  feedText,
  feedTags,
  feedDomainId,
  feedCategoryId,
  feedType,
  feedScope,
  ingestionCandidates,
  setIngestionCandidates,
  pushToast,
  onOpenFeed,
  onKnowledgeChanged,
  onLibrarySaveResult,
  refreshVectorIndex,
  refreshVectorIndexIfAvailable,
}: UseKnowledgeFeedQueueOptions) {
  const {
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
  } = useKnowledgeClassificationQueue({
    projectId,
    records,
    visibleRecords,
    activeProvider,
    pushToast,
    onKnowledgeChanged,
    refreshVectorIndexIfAvailable,
  });
  const {
    fileImporting,
    fileImportSummary,
    fileDragActive,
    fileInputRef,
    setFileImportSummary,
    importKnowledgeFiles,
    startFileDrag,
    moveFileDrag,
    stopFileDrag,
    dropKnowledgeFiles,
  } = useKnowledgeFileImport({
    projectId,
    activeProvider,
    feedType,
    feedScope,
    feedDefaultTags,
    setIngestionCandidates,
    setClassificationSummary,
    setClassificationProgress,
    pushToast,
    onOpenFeed,
    onKnowledgeChanged,
    onLibrarySaveResult,
    refreshVectorIndex,
    runKnowledgeAutoClassificationAll,
  });
  const {
    duplicateGroups,
    duplicateAuditSummary,
    runDuplicateAudit,
    mergeDuplicateGroup,
    keepDuplicateRecord,
    clearDuplicateGroup,
  } = useKnowledgeDuplicateQueue({
    projectId,
    pushToast,
    onOpenFeed,
    onKnowledgeChanged,
    refreshVectorIndexIfAvailable,
  });

  function feedDefaultTags() {
    return tagsWithBusinessMeta(parseTags(feedTags), feedDomainId, feedCategoryId);
  }

  function createFeedItems(): KnowledgeIngestionItem[] {
    return createKnowledgeFeedItems({
      text: feedText,
      type: feedType,
      scope: feedScope,
      tags: feedDefaultTags(),
    });
  }

  function analyzeFeed(autoApply = false) {
    onOpenFeed();
    const items = createFeedItems();
    if (!items.length) {
      setIngestionCandidates([]);
      return;
    }
    const result = ingestKnowledgeBatch(projectId, items, {
      defaultType: feedType,
      defaultScope: feedScope,
      defaultTags: feedDefaultTags(),
      source: 'ingestion',
      autoApply,
    });
    setIngestionCandidates(autoApply
      ? result.candidates.filter((candidate) => (
        candidate.decision === 'needs-review' || candidate.confidence < 0.85
      ))
      : result.candidates);
    const pendingCount = result.candidates.filter((candidate) => !shouldAutoApplyCandidate(candidate)).length;
    setFileImportSummary(autoApply
      ? summarizeIngestionResult(result.candidates, pendingCount)
      : `已识别 ${result.candidates.length} 条投喂内容，请在下方确认新增、合并或跳过。`);
    pushToast({
      tone: autoApply ? 'success' : 'info',
      title: autoApply ? '投喂内容已自动处理' : '投喂内容已识别',
      detail: autoApply
        ? summarizeIngestionResult(result.candidates, pendingCount)
        : `共 ${result.candidates.length} 条识别结果，建议先确认重复项。`,
    });
    if (result.applied.length) {
      onKnowledgeChanged();
    }
  }

  function applyCandidate(candidate: KnowledgeIngestionCandidate, decision?: KnowledgeIngestionDecision) {
    applyKnowledgeIngestionCandidate(projectId, candidate, decision);
    setIngestionCandidates((items) => items.filter((item) => item.id !== candidate.id));
    onKnowledgeChanged();
    refreshVectorIndexIfAvailable();
  }

  function applyHighConfidenceCandidates() {
    ingestionCandidates
      .filter(shouldAutoApplyCandidate)
      .forEach((candidate) => applyKnowledgeIngestionCandidate(projectId, candidate));
    setIngestionCandidates((items) => items.filter((candidate) => (
      !shouldAutoApplyCandidate(candidate)
    )));
    onKnowledgeChanged();
    refreshVectorIndexIfAvailable();
  }

  function applyAllCandidates() {
    ingestionCandidates.forEach((candidate) => {
      const decision = candidate.decision === 'needs-review' ? 'merge' : candidate.decision;
      applyKnowledgeIngestionCandidate(projectId, candidate, decision);
    });
    setIngestionCandidates([]);
    onKnowledgeChanged();
    refreshVectorIndexIfAvailable();
  }

  return {
    ingestionCandidates,
    fileImporting,
    fileImportSummary,
    fileDragActive,
    classificationLoading,
    classificationSummary,
    classificationProgress,
    classificationSuggestions,
    duplicateGroups,
    duplicateAuditSummary,
    fileInputRef,
    analyzeFeed,
    importKnowledgeFiles,
    startFileDrag,
    moveFileDrag,
    stopFileDrag,
    dropKnowledgeFiles,
    applyClassificationSuggestion,
    skipClassificationSuggestion,
    classifyVisibleKnowledgeRecords,
    classifyDefaultKnowledgeRecords,
    stopKnowledgeAutoClassification,
    runDuplicateAudit,
    mergeDuplicateGroup,
    keepDuplicateRecord,
    clearDuplicateGroup,
    applyHighConfidenceCandidates,
    applyAllCandidates,
    applyCandidate,
  };
}
