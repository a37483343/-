import {
  splitIngestionText,
  type KnowledgeIngestionCandidate,
  type KnowledgeIngestionDecision,
  type KnowledgeIngestionItem,
  type KnowledgeScope,
  type KnowledgeType,
} from './knowledgePanelServices';

export const decisionLabels: Record<KnowledgeIngestionDecision, string> = {
  create: '新知识',
  merge: '建议合并',
  update: '已存在',
  skip: '跳过',
  'needs-review': '待确认',
};

export function shouldAutoApplyCandidate(candidate: KnowledgeIngestionCandidate) {
  return candidate.decision !== 'needs-review' && candidate.confidence >= 0.85;
}

export function summarizeIngestionResult(candidates: KnowledgeIngestionCandidate[], pendingCount: number, failedCount = 0) {
  const autoApplied = candidates.filter(shouldAutoApplyCandidate);
  const createCount = autoApplied.filter((candidate) => candidate.decision === 'create').length;
  const mergeCount = autoApplied.filter((candidate) => candidate.decision === 'merge').length;
  const updateCount = autoApplied.filter((candidate) => candidate.decision === 'update').length;
  const skipCount = autoApplied.filter((candidate) => candidate.decision === 'skip').length;
  const parts = [
    `新增 ${createCount} 条`,
    `合并 ${mergeCount} 条`,
    `已存在/更新 ${updateCount} 条`,
    `跳过重复 ${skipCount} 条`,
    `待确认 ${pendingCount} 条`,
  ];
  if (failedCount) {
    parts.push(`失败 ${failedCount} 个文件`);
  }
  return `识别完成：${parts.join('，')}。`;
}

export function buildDuplicateUploadNotice(items: Array<{ fileName: string; candidate: KnowledgeIngestionCandidate }>) {
  const duplicates = items.filter(({ candidate }) => (
    (candidate.decision === 'update' || candidate.decision === 'skip') && candidate.confidence >= 0.85
  ));
  if (!duplicates.length) {
    return '';
  }

  const shown = duplicates.slice(0, 3).map(({ fileName, candidate }) => {
    const target = candidate.matches[0]?.record;
    if (candidate.decision === 'skip') {
      return target
        ? `${fileName} 与本批次《${target.title}》重复`
        : `${fileName} 与本批次其他资料重复`;
    }
    return target ? `${fileName} 与《${target.title}》重复` : `${fileName} 重复`;
  });
  const extra = duplicates.length > shown.length ? `，另有 ${duplicates.length - shown.length} 条` : '';
  return `重复资料：已检测到 ${duplicates.length} 条重复内容，本次未重复入库，也未保存重复源文件。${shown.join('；')}${extra}。`;
}

export function createKnowledgeFeedItems({
  text,
  type,
  scope,
  tags,
}: {
  text: string;
  type: KnowledgeType;
  scope: KnowledgeScope;
  tags: string[];
}): KnowledgeIngestionItem[] {
  return splitIngestionText(text).map((content) => ({
    content,
    type,
    tags,
    scope,
    source: 'ingestion',
  }));
}
