import {
  isKnowledgeMetaTag,
  normalizedKnowledgeTagSet as normalizedTagSet,
  searchKnowledge,
  type KnowledgeCategoryId,
  type KnowledgeDomainFilterId,
  type KnowledgeDomainId,
  type KnowledgeFilterId,
  type KnowledgeRecord,
  type KnowledgeScope,
  type KnowledgeType,
} from './knowledgePanelServices';

export type KnowledgeSectionId = 'feed' | 'editor' | 'feedback' | 'list' | 'obsidian';

export type KnowledgeDraft = Pick<KnowledgeRecord, 'title' | 'content' | 'tags' | 'summary' | 'relatedNodeIds'> & {
  type: KnowledgeType;
  scope: KnowledgeScope;
};

export const knowledgeTypes: Array<{ value: KnowledgeType | 'all'; label: string }> = [
  { value: 'all', label: '全部类型' },
  { value: 'project-context', label: '项目上下文' },
  { value: 'project-memory', label: '项目记忆' },
  { value: 'session-memory', label: '会话记忆' },
  { value: 'role', label: '角色设定' },
  { value: 'storyboard-rule', label: '分镜规则' },
  { value: 'prompt-template', label: 'Prompt 模板' },
  { value: 'workflow-template', label: '工作流模板' },
  { value: 'asset-info', label: '素材信息' },
  { value: 'canvas-node', label: '画布节点' },
  { value: 'agent-output', label: 'Agent 输出' },
  { value: 'quality-feedback', label: '质量反馈' },
  { value: 'custom', label: '自定义' },
];

export const knowledgeDomainFilterOptions: Array<{ value: KnowledgeDomainFilterId; label: string; tag?: string }> = [
  { value: 'all', label: '全部方向' },
  { value: 'ecommerce-image', label: '电商图', tag: 'domain:ecommerce-image' },
  { value: 'aigc-video', label: 'AIGC 视频', tag: 'domain:aigc-video' },
  { value: 'unclassified', label: '未分类' },
];

export const knowledgeDomainAssignOptions: Array<{ value: KnowledgeDomainId; label: string; tag?: string }> = [
  { value: 'unclassified', label: '通用/未分类' },
  { value: 'ecommerce-image', label: '电商图', tag: 'domain:ecommerce-image' },
  { value: 'aigc-video', label: 'AIGC 视频', tag: 'domain:aigc-video' },
];

export const knowledgeCategoryOptions: Array<{
  value: KnowledgeCategoryId;
  label: string;
  tag: string;
  types: KnowledgeType[];
  defaultType: KnowledgeType;
}> = [
  {
    value: 'project',
    label: '项目资料',
    tag: 'category:project',
    types: ['project-context', 'project-memory', 'session-memory', 'canvas-node', 'custom'],
    defaultType: 'project-context',
  },
  {
    value: 'brand-product',
    label: '品牌/产品',
    tag: 'category:brand-product',
    types: [],
    defaultType: 'project-context',
  },
  {
    value: 'role-scene',
    label: '角色/场景',
    tag: 'category:role-scene',
    types: ['role'],
    defaultType: 'role',
  },
  {
    value: 'director-storyboard',
    label: '导演/分镜',
    tag: 'category:director-storyboard',
    types: ['storyboard-rule'],
    defaultType: 'storyboard-rule',
  },
  {
    value: 'visual-asset',
    label: '视觉素材',
    tag: 'category:visual-asset',
    types: ['asset-info'],
    defaultType: 'asset-info',
  },
  {
    value: 'prompt-workflow',
    label: 'Prompt/流程',
    tag: 'category:prompt-workflow',
    types: ['prompt-template', 'workflow-template'],
    defaultType: 'prompt-template',
  },
  {
    value: 'output-feedback',
    label: '输出/反馈',
    tag: 'category:output-feedback',
    types: ['agent-output', 'quality-feedback'],
    defaultType: 'agent-output',
  },
];

export const knowledgeFilterOptions: Array<{
  value: KnowledgeFilterId;
  label: string;
  tag?: string;
  types: KnowledgeType[] | 'all';
}> = [
  { value: 'all', label: '全部资料', types: 'all' },
  ...knowledgeCategoryOptions.map(({ value, label, tag, types }) => ({ value, label, tag, types })),
];

export function parseTags(value: string) {
  return value.split(/[，,]/).map((tag) => tag.trim()).filter(Boolean);
}

export function typeLabel(type: KnowledgeType) {
  return knowledgeTypes.find((item) => item.value === type)?.label ?? type;
}

export function categoryOption(categoryId: KnowledgeCategoryId) {
  return knowledgeCategoryOptions.find((item) => item.value === categoryId) ?? knowledgeCategoryOptions[0];
}

export function domainOption(domainId: KnowledgeDomainId) {
  return knowledgeDomainAssignOptions.find((item) => item.value === domainId) ?? knowledgeDomainAssignOptions[0];
}

export function tagsWithBusinessMeta(tags: string[], domainId: KnowledgeDomainId, categoryId: KnowledgeCategoryId) {
  return Array.from(new Set([
    ...tags.filter((tag) => !isKnowledgeMetaTag(tag)),
    domainOption(domainId).tag,
    categoryOption(categoryId).tag,
  ].filter((tag): tag is string => Boolean(tag))));
}

export function domainFromRecord(record: KnowledgeRecord): KnowledgeDomainId {
  const tags = normalizedTagSet(record.tags);
  const matched = knowledgeDomainAssignOptions.find((item) => item.tag && tags.has(item.tag));
  return matched?.value ?? 'unclassified';
}

export function categoryFromRecord(record: KnowledgeRecord): KnowledgeCategoryId {
  const tags = normalizedTagSet(record.tags);
  const byTag = knowledgeCategoryOptions.find((item) => tags.has(item.tag));
  if (byTag) {
    return byTag.value;
  }
  return knowledgeCategoryOptions.find((item) => item.types.includes(record.type))?.value ?? 'project';
}

export function domainLabelFromRecord(record: KnowledgeRecord) {
  const domain = domainFromRecord(record);
  return domain === 'unclassified' ? undefined : domainOption(domain).label;
}

export function categoryLabelFromRecord(record: KnowledgeRecord) {
  return categoryOption(categoryFromRecord(record)).label;
}

export function matchesKnowledgeFilter(record: KnowledgeRecord, filterId: KnowledgeFilterId) {
  const option = knowledgeFilterOptions.find((item) => item.value === filterId);
  if (!option || option.types === 'all') {
    return true;
  }
  const tags = normalizedTagSet(record.tags);
  return option.types.includes(record.type) || Boolean(option.tag && tags.has(option.tag));
}

export function matchesKnowledgeDomain(record: KnowledgeRecord, domainId: KnowledgeDomainFilterId) {
  if (domainId === 'all') {
    return true;
  }
  const tags = normalizedTagSet(record.tags);
  if (domainId === 'unclassified') {
    return !knowledgeDomainAssignOptions.some((item) => item.tag && tags.has(item.tag));
  }
  return tags.has(`domain:${domainId}`);
}

export function knowledgePreview(record: KnowledgeRecord) {
  const summary = record.summary.trim();
  const content = record.content.trim();
  if (!summary) {
    return content.slice(0, 420);
  }
  const contentPreview = content && !content.startsWith(summary) ? content.slice(0, 420) : '';
  return [summary, contentPreview].filter(Boolean).join('\n\n');
}

export function createEmptyDraft(): KnowledgeDraft {
  return {
    type: 'project-context',
    scope: 'project',
    title: '',
    content: '',
    tags: [],
    summary: '',
    relatedNodeIds: [],
  };
}

export function newestKnowledgeRecord(records: KnowledgeRecord[]) {
  return records.slice().sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))[0];
}

export function oldestKnowledgeRecord(records: KnowledgeRecord[]) {
  return records.slice().sort((a, b) => Date.parse(a.updatedAt) - Date.parse(b.updatedAt))[0];
}

export function selectVisibleKnowledgeRecords({
  projectId,
  records,
  keyword,
  tagInput,
  domainId,
  filterId,
}: {
  projectId?: string;
  records: KnowledgeRecord[];
  keyword: string;
  tagInput: string;
  domainId: KnowledgeDomainFilterId;
  filterId: KnowledgeFilterId;
}) {
  const hasSearchInput = Boolean(keyword.trim() || tagInput.trim());
  const searchedRecords = searchKnowledge({
    projectId,
    keyword,
    tags: parseTags(tagInput),
    type: 'all',
    limit: 500,
  }).map((result) => result.record);
  const source = (hasSearchInput ? searchedRecords : records)
    .filter((record) => !record.metadata?.obsidianDeleted);
  const filteredRecords = source.filter((record) => (
    matchesKnowledgeDomain(record, domainId) && matchesKnowledgeFilter(record, filterId)
  ));
  return hasSearchInput || domainId !== 'all' || filterId !== 'all'
    ? filteredRecords.slice(0, 80)
    : filteredRecords;
}
