import { useMemo } from 'react';
import {
  listKnowledge,
  type KnowledgeDomainFilterId,
  type KnowledgeFilterId,
  type ObsidianVaultBindingStatus,
} from '../../knowledge/panel/knowledgePanelServices';
import {
  selectVisibleKnowledgeRecords,
  type KnowledgeSectionId,
} from '../../knowledge/panel/knowledgePanelModel';
import type { CanvasNodeData } from '../../types';

interface UseKnowledgePanelRecordsViewOptions {
  projectId?: string;
  version: number;
  keyword: string;
  tagInput: string;
  domainId: KnowledgeDomainFilterId;
  filterId: KnowledgeFilterId;
  feedbackTargetId: string;
  selectedNode?: CanvasNodeData;
  ingestionCandidateCount: number;
  feedText: string;
  obsidianStatus?: ObsidianVaultBindingStatus;
  editingId?: string;
  draftTitle: string;
  draftContent: string;
  activeSection: KnowledgeSectionId;
}

export function useKnowledgePanelRecordsView({
  projectId,
  version,
  keyword,
  tagInput,
  domainId,
  filterId,
  feedbackTargetId,
  selectedNode,
  ingestionCandidateCount,
  feedText,
  obsidianStatus,
  editingId,
  draftTitle,
  draftContent,
  activeSection,
}: UseKnowledgePanelRecordsViewOptions) {
  const allRecords = useMemo(() => listKnowledge(projectId), [projectId, version]);
  const records = useMemo(
    () => allRecords.filter((record) => !record.metadata?.obsidianDeleted),
    [allRecords],
  );
  const visibleRecords = useMemo(() => selectVisibleKnowledgeRecords({
    projectId,
    records,
    keyword,
    tagInput,
    domainId,
    filterId,
  }), [projectId, records, keyword, tagInput, domainId, filterId, version]);
  const selectedFeedbackRecord = records.find((record) => record.id === feedbackTargetId);
  const feedbackDisabled = !selectedFeedbackRecord && !selectedNode;
  const latestAgentOutput = records.find((record) => record.type === 'agent-output');
  const latestFeedback = records.find((record) => record.type === 'quality-feedback');
  const obsidianRecordCount = records.filter((record) => record.metadata?.source === 'obsidian').length;
  const deletedObsidianRecordCount = allRecords.filter((record) => (
    record.metadata?.source === 'obsidian' && record.metadata?.obsidianDeleted
  )).length;
  const allSectionItems: Array<{ id: KnowledgeSectionId; title: string; summary: string; badge?: number }> = [
    {
      id: 'list',
      title: '资料列表',
      summary: `${visibleRecords.length} 条匹配 / ${records.length} 条资料`,
      badge: visibleRecords.length,
    },
    {
      id: 'feed',
      title: '上传 / 投喂',
      summary: ingestionCandidateCount
        ? `${ingestionCandidateCount} 条待确认`
        : feedText.trim()
          ? '已有待入库内容'
          : '上传文件或粘贴项目资料',
      badge: ingestionCandidateCount || undefined,
    },
    {
      id: 'obsidian',
      title: 'Obsidian',
      summary: obsidianStatus?.bound
        ? `${obsidianStatus.vaultName ?? obsidianStatus.directoryName ?? 'Vault'} / ${obsidianRecordCount} 条有效${deletedObsidianRecordCount ? ` / 已删除 ${deletedObsidianRecordCount}` : ''}`
        : '绑定 vault 后同步 Markdown 笔记',
      badge: obsidianRecordCount || undefined,
    },
    {
      id: 'editor',
      title: '手动编辑',
      summary: editingId
        ? '正在编辑已有资料'
        : draftTitle.trim() || draftContent.trim()
          ? '草稿待保存'
          : '手动补充结构化资料',
    },
    {
      id: 'feedback',
      title: '结果反馈',
      summary: selectedFeedbackRecord
        ? selectedFeedbackRecord.title
        : selectedNode
          ? '可反馈当前选中节点'
          : '选择 Agent 输出或节点写入质量反馈',
    },
  ];
  const sectionItems = allSectionItems.filter((item) => (
    item.id === 'list' ||
    item.id === 'feed' ||
    item.id === 'obsidian' ||
    (item.id === 'editor' && activeSection === 'editor')
  ));
  const activeSectionItem = allSectionItems.find((item) => item.id === activeSection) ?? allSectionItems[0];

  return {
    records,
    visibleRecords,
    selectedFeedbackRecord,
    feedbackDisabled,
    latestAgentOutput,
    latestFeedback,
    obsidianRecordCount,
    deletedObsidianRecordCount,
    sectionItems,
    activeSectionItem,
  };
}
