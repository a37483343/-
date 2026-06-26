import { useState } from 'react';
import type { ToastMessage } from '../../store/toastStore';
import type { KnowledgeDuplicateGroup, KnowledgeRecord } from '../../knowledge/panel/knowledgePanelServices';
import {
  duplicateGroupsSummary,
  keepKnowledgeDuplicateWorkflow,
  mergeKnowledgeDuplicateWorkflow,
  runKnowledgeDuplicateAuditWorkflow,
} from '../../knowledge/panel/knowledgePanelWorkflows';

type PushToast = (toast: Omit<ToastMessage, 'id'>) => void;

interface UseKnowledgeDuplicateQueueOptions {
  projectId?: string;
  pushToast: PushToast;
  onOpenFeed: () => void;
  onKnowledgeChanged: () => void;
  refreshVectorIndexIfAvailable: () => void;
}

export function useKnowledgeDuplicateQueue({
  projectId,
  pushToast,
  onOpenFeed,
  onKnowledgeChanged,
  refreshVectorIndexIfAvailable,
}: UseKnowledgeDuplicateQueueOptions) {
  const [duplicateGroups, setDuplicateGroups] = useState<KnowledgeDuplicateGroup[]>([]);
  const [duplicateAuditSummary, setDuplicateAuditSummary] = useState('');

  function runDuplicateAudit() {
    onOpenFeed();
    const result = runKnowledgeDuplicateAuditWorkflow(projectId);
    setDuplicateGroups(result.groups);
    setDuplicateAuditSummary(result.summary);
    pushToast({
      tone: result.toastTone,
      title: result.toastTitle,
      detail: result.toastDetail,
    });
  }

  function clearDuplicateGroup(groupId: string) {
    const nextGroups = duplicateGroups.filter((group) => group.id !== groupId);
    setDuplicateGroups(nextGroups);
    setDuplicateAuditSummary(duplicateGroupsSummary(nextGroups));
  }

  function mergeDuplicateGroup(group: KnowledgeDuplicateGroup, targetId?: string) {
    const saved = mergeKnowledgeDuplicateWorkflow(projectId, group, targetId);
    clearDuplicateGroup(group.id);
    if (saved) {
      onKnowledgeChanged();
      refreshVectorIndexIfAvailable();
      pushToast({ tone: 'success', title: '重复资料已合并', detail: `已合并到《${saved.title}》。` });
    }
  }

  function keepDuplicateRecord(group: KnowledgeDuplicateGroup, record: KnowledgeRecord | undefined, label: string) {
    if (!record) {
      return;
    }
    const removedCount = keepKnowledgeDuplicateWorkflow(projectId, group, record);
    clearDuplicateGroup(group.id);
    onKnowledgeChanged();
    refreshVectorIndexIfAvailable();
    pushToast({ tone: 'success', title: `已${label}`, detail: `保留《${record.title}》，移除 ${removedCount} 条重复资料。` });
  }

  return {
    duplicateGroups,
    duplicateAuditSummary,
    runDuplicateAudit,
    mergeDuplicateGroup,
    keepDuplicateRecord,
    clearDuplicateGroup,
  };
}
