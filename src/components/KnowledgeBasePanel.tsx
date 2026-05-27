import { BookOpen, BrainCircuit, Database, Download, FileText, FlaskConical, FolderOpen, Plus, RefreshCw, Save, Search, Star, ThumbsDown, ThumbsUp, Trash2, Upload, X } from 'lucide-react';
import { memo, useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent, type PointerEvent } from 'react';
import { syncCanvasGraphToKnowledge, syncCanvasNodeToKnowledge } from '../knowledge-base/canvasKnowledgeSync';
import {
  analyzeKnowledgeDuplicateGroups,
  applyKnowledgeIngestionCandidate,
  keepOnlyKnowledgeDuplicateRecord,
  mergeKnowledgeDuplicateGroup,
  ingestKnowledgeBatch,
  splitIngestionText,
} from '../knowledge-base/knowledgeIngestion';
import {
  autoSaveKnowledgeLibrary,
  bindKnowledgeLibraryFolder,
  exportKnowledgeBaseJson,
  importKnowledgeBaseJson,
  readKnowledgeLibraryBindingStatus,
  saveKnowledgeSourceFiles,
  type KnowledgeLibraryBindingStatus,
  type KnowledgeLibrarySaveResult,
} from '../knowledge-base/knowledgeLibrarySync';
import {
  applyKnowledgeClassificationSuggestion,
  classifyKnowledgeRecord,
  classifyKnowledgeRecordBatch,
  classifyKnowledgeRecordsBatch,
  findDefaultClassifiedKnowledge,
  planKnowledgeClassificationBatches,
  type KnowledgeClassificationSuggestion,
} from '../knowledge-base/knowledgeAutoClassifier';
import { createKnowledgeItemFromFile, isSupportedKnowledgeFile } from '../knowledge-base/knowledgeFileImport';
import { deleteKnowledge, listKnowledge, upsertKnowledge } from '../knowledge-base/knowledgeStore';
import { searchKnowledge } from '../knowledge-base/knowledgeSearch';
import {
  knowledgeVectorModelLabel,
  prepareProjectKnowledgeVectorSearch,
  readProjectKnowledgeVectorIndexStatus,
  type KnowledgeVectorIndexStatus,
} from '../knowledge-base/knowledgeVectorSearch';
import { saveMemory } from '../knowledge-base/memoryStore';
import { saveQualityFeedback } from '../knowledge-base/qualityFeedbackStore';
import { ensureDefaultWorkflowTemplates } from '../knowledge-base/workflowTemplates';
import type {
  KnowledgeIngestionCandidate,
  KnowledgeIngestionDecision,
  KnowledgeDuplicateGroup,
  KnowledgeIngestionItem,
  KnowledgeRecord,
  KnowledgeScope,
  KnowledgeType,
} from '../knowledge-base/types';
import { useApiStore } from '../store/apiStore';
import { useToastStore } from '../store/toastStore';
import type { CanvasEdgeData, CanvasNodeData, CanvasPoint } from '../types';
import { readStorage, writeStorage } from '../utils/storage';
import { GlassButton } from './ui/GlassButton';
import { GlassPanel } from './ui/GlassPanel';
import { useCanvasRenderDiagnostics } from '../canvas/hooks/useCanvasRenderDiagnostics';

const knowledgeTypes: Array<{ value: KnowledgeType | 'all'; label: string }> = [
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

type KnowledgeDomainFilterId = 'all' | 'ecommerce-image' | 'aigc-video' | 'unclassified';
type KnowledgeDomainId = Exclude<KnowledgeDomainFilterId, 'all'>;
type KnowledgeCategoryId =
  | 'project'
  | 'brand-product'
  | 'role-scene'
  | 'director-storyboard'
  | 'visual-asset'
  | 'prompt-workflow'
  | 'output-feedback';
type KnowledgeFilterId = 'all' | KnowledgeCategoryId;

const KNOWLEDGE_DOMAIN_TAG_PREFIX = 'domain:';
const KNOWLEDGE_CATEGORY_TAG_PREFIX = 'category:';
const KNOWLEDGE_CLASSIFICATION_BATCH_TIMEOUT_MS = 60000;

interface KnowledgeClassificationProgress {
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

const knowledgeDomainFilterOptions: Array<{ value: KnowledgeDomainFilterId; label: string; tag?: string }> = [
  { value: 'all', label: '全部方向' },
  { value: 'ecommerce-image', label: '电商图', tag: 'domain:ecommerce-image' },
  { value: 'aigc-video', label: 'AIGC 视频', tag: 'domain:aigc-video' },
  { value: 'unclassified', label: '未分类' },
];

const knowledgeDomainAssignOptions: Array<{ value: KnowledgeDomainId; label: string; tag?: string }> = [
  { value: 'unclassified', label: '通用/未分类' },
  { value: 'ecommerce-image', label: '电商图', tag: 'domain:ecommerce-image' },
  { value: 'aigc-video', label: 'AIGC 视频', tag: 'domain:aigc-video' },
];

const knowledgeCategoryOptions: Array<{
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

const knowledgeFilterOptions: Array<{
  value: KnowledgeFilterId;
  label: string;
  tag?: string;
  types: KnowledgeType[] | 'all';
}> = [
  { value: 'all', label: '全部资料', types: 'all' },
  ...knowledgeCategoryOptions.map(({ value, label, tag, types }) => ({ value, label, tag, types })),
];

const decisionLabels: Record<KnowledgeIngestionDecision, string> = {
  create: '新知识',
  merge: '建议合并',
  update: '已存在',
  skip: '跳过',
  'needs-review': '待确认',
};

function shouldAutoApplyCandidate(candidate: KnowledgeIngestionCandidate) {
  return candidate.decision !== 'needs-review' && candidate.confidence >= 0.85;
}

function summarizeIngestionResult(candidates: KnowledgeIngestionCandidate[], pendingCount: number, failedCount = 0) {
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

function buildDuplicateUploadNotice(items: Array<{ fileName: string; candidate: KnowledgeIngestionCandidate }>) {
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
    return target
      ? `${fileName} 已存在于知识库《${target.title}》`
      : `${fileName} 已存在于知识库`;
  });
  const extra = duplicates.length > shown.length ? `，另有 ${duplicates.length - shown.length} 条` : '';
  return `重复资料：已检测到 ${duplicates.length} 条重复内容，本次未重复入库，也未保存重复源文件。${shown.join('；')}${extra}。`;
}

function newestKnowledgeRecord(records: KnowledgeRecord[]) {
  return [...records].sort((left, right) => Date.parse(right.updatedAt) - Date.parse(left.updatedAt))[0];
}

function oldestKnowledgeRecord(records: KnowledgeRecord[]) {
  return [...records].sort((left, right) => Date.parse(left.updatedAt) - Date.parse(right.updatedAt))[0];
}

type KnowledgeSectionId = 'feed' | 'editor' | 'feedback' | 'list';
const KNOWLEDGE_PANEL_POSITION_KEY = 'dark-ai-knowledge-panel-screen-position-v1';

interface KnowledgeBasePanelProps {
  projectId?: string;
  nodes: CanvasNodeData[];
  edges: CanvasEdgeData[];
  selectedNode?: CanvasNodeData;
  initialPosition: CanvasPoint;
  onCreateAcceptanceFixture?: () => void;
  onClose: () => void;
}

function parseTags(value: string) {
  return value.split(/[，,]/).map((tag) => tag.trim()).filter(Boolean);
}

function typeLabel(type: KnowledgeType) {
  return knowledgeTypes.find((item) => item.value === type)?.label ?? type;
}

function normalizedTagSet(tags: string[]) {
  return new Set(tags.map((tag) => tag.toLowerCase().trim()).filter(Boolean));
}

function isKnowledgeMetaTag(tag: string) {
  const normalized = tag.toLowerCase().trim();
  return normalized.startsWith(KNOWLEDGE_DOMAIN_TAG_PREFIX) || normalized.startsWith(KNOWLEDGE_CATEGORY_TAG_PREFIX);
}

function uniqueTags(tags: string[]) {
  return Array.from(new Set(tags.map((tag) => tag.trim()).filter(Boolean)));
}

function categoryOption(categoryId: KnowledgeCategoryId) {
  return knowledgeCategoryOptions.find((item) => item.value === categoryId) ?? knowledgeCategoryOptions[0];
}

function domainOption(domainId: KnowledgeDomainId) {
  return knowledgeDomainAssignOptions.find((item) => item.value === domainId) ?? knowledgeDomainAssignOptions[0];
}

function tagsWithBusinessMeta(tags: string[], domainId: KnowledgeDomainId, categoryId: KnowledgeCategoryId) {
  return uniqueTags([
    ...tags.filter((tag) => !isKnowledgeMetaTag(tag)),
    domainOption(domainId).tag,
    categoryOption(categoryId).tag,
  ].filter((tag): tag is string => Boolean(tag)));
}

function domainFromRecord(record: KnowledgeRecord): KnowledgeDomainId {
  const tags = normalizedTagSet(record.tags);
  const matched = knowledgeDomainAssignOptions.find((item) => item.tag && tags.has(item.tag));
  return matched?.value ?? 'unclassified';
}

function categoryFromRecord(record: KnowledgeRecord): KnowledgeCategoryId {
  const tags = normalizedTagSet(record.tags);
  const byTag = knowledgeCategoryOptions.find((item) => tags.has(item.tag));
  if (byTag) {
    return byTag.value;
  }
  return knowledgeCategoryOptions.find((item) => item.types.includes(record.type))?.value ?? 'project';
}

function visibleUserTags(tags: string[]) {
  return tags.filter((tag) => !isKnowledgeMetaTag(tag));
}

function domainLabelFromRecord(record: KnowledgeRecord) {
  const domain = domainFromRecord(record);
  return domain === 'unclassified' ? undefined : domainOption(domain).label;
}

function categoryLabelFromRecord(record: KnowledgeRecord) {
  return categoryOption(categoryFromRecord(record)).label;
}

function matchesKnowledgeFilter(record: KnowledgeRecord, filterId: KnowledgeFilterId) {
  const option = knowledgeFilterOptions.find((item) => item.value === filterId);
  if (!option || option.types === 'all') {
    return true;
  }
  const tags = normalizedTagSet(record.tags);
  return Boolean((option.tag && tags.has(option.tag)) || option.types.includes(record.type));
}

function matchesKnowledgeDomain(record: KnowledgeRecord, domainId: KnowledgeDomainFilterId) {
  if (domainId === 'all') {
    return true;
  }
  const tags = normalizedTagSet(record.tags);
  if (domainId === 'unclassified') {
    return !knowledgeDomainAssignOptions.some((item) => item.tag && tags.has(item.tag));
  }
  return tags.has(`${KNOWLEDGE_DOMAIN_TAG_PREFIX}${domainId}`);
}

function knowledgePreview(record: KnowledgeRecord) {
  const summary = record.summary.trim();
  const content = record.content.trim();
  if (!summary) {
    return content.slice(0, 520);
  }
  const contentPreview = content && !content.startsWith(summary) ? content.slice(0, 420) : '';
  return [summary, contentPreview].filter(Boolean).join('\n\n');
}

function createEmptyDraft(): Pick<KnowledgeRecord, 'title' | 'content' | 'tags' | 'summary' | 'relatedNodeIds'> & {
  type: KnowledgeType;
  scope: KnowledgeScope;
} {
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

function knowledgePanelPositionKey(projectId?: string) {
  return projectId ? `${KNOWLEDGE_PANEL_POSITION_KEY}:${projectId}` : KNOWLEDGE_PANEL_POSITION_KEY;
}

function isCanvasPoint(value: unknown): value is CanvasPoint {
  return Boolean(
    value &&
      typeof value === 'object' &&
      typeof (value as CanvasPoint).x === 'number' &&
      typeof (value as CanvasPoint).y === 'number' &&
      Number.isFinite((value as CanvasPoint).x) &&
      Number.isFinite((value as CanvasPoint).y),
  );
}

function readPanelPosition(projectId: string | undefined, fallback: CanvasPoint) {
  const saved = readStorage<unknown>(knowledgePanelPositionKey(projectId), undefined);
  return isCanvasPoint(saved) ? saved : fallback;
}

export const KnowledgeBasePanel = memo(function KnowledgeBasePanel({
  projectId,
  nodes,
  edges,
  selectedNode,
  initialPosition,
  onCreateAcceptanceFixture,
  onClose,
}: KnowledgeBasePanelProps) {
  useCanvasRenderDiagnostics('KnowledgeBasePanel', {
    nodeCount: nodes.length,
    edgeCount: edges.length,
    selectedNodeId: selectedNode?.id,
  });
  const [version, setVersion] = useState(0);
  const [keyword, setKeyword] = useState('');
  const [tagInput, setTagInput] = useState('');
  const [domainId, setDomainId] = useState<KnowledgeDomainFilterId>('all');
  const [filterId, setFilterId] = useState<KnowledgeFilterId>('all');
  const [editingId, setEditingId] = useState<string | undefined>();
  const [draft, setDraft] = useState(createEmptyDraft);
  const [draftDomainId, setDraftDomainId] = useState<KnowledgeDomainId>('unclassified');
  const [draftCategoryId, setDraftCategoryId] = useState<KnowledgeCategoryId>('project');
  const [feedbackTargetId, setFeedbackTargetId] = useState('');
  const [feedbackNote, setFeedbackNote] = useState('');
  const [feedText, setFeedText] = useState('');
  const [feedTags, setFeedTags] = useState('');
  const [feedDomainId, setFeedDomainId] = useState<KnowledgeDomainId>('unclassified');
  const [feedCategoryId, setFeedCategoryId] = useState<KnowledgeCategoryId>('project');
  const [feedType, setFeedType] = useState<KnowledgeType>('project-context');
  const [feedScope, setFeedScope] = useState<KnowledgeScope>('project');
  const [ingestionCandidates, setIngestionCandidates] = useState<KnowledgeIngestionCandidate[]>([]);
  const [vectorStatus, setVectorStatus] = useState<KnowledgeVectorIndexStatus>();
  const [vectorLoading, setVectorLoading] = useState(false);
  const [fileImporting, setFileImporting] = useState(false);
  const [fileImportSummary, setFileImportSummary] = useState('');
  const [fileDragActive, setFileDragActive] = useState(false);
  const [classificationLoading, setClassificationLoading] = useState(false);
  const [classificationSummary, setClassificationSummary] = useState('');
  const [classificationProgress, setClassificationProgress] = useState<KnowledgeClassificationProgress>();
  const [classificationSuggestions, setClassificationSuggestions] = useState<KnowledgeClassificationSuggestion[]>([]);
  const [duplicateGroups, setDuplicateGroups] = useState<KnowledgeDuplicateGroup[]>([]);
  const [duplicateAuditSummary, setDuplicateAuditSummary] = useState('');
  const [libraryStatus, setLibraryStatus] = useState<KnowledgeLibraryBindingStatus>();
  const [librarySaveResult, setLibrarySaveResult] = useState<KnowledgeLibrarySaveResult>();
  const [libraryBusy, setLibraryBusy] = useState(false);
  const [activeSection, setActiveSection] = useState<KnowledgeSectionId>('list');
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [panelPosition, setPanelPosition] = useState(() => readPanelPosition(projectId, initialPosition));
  const [isDraggingPanel, setIsDraggingPanel] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const knowledgeImportInputRef = useRef<HTMLInputElement>(null);
  const autoSaveTimerRef = useRef<number | undefined>(undefined);
  const autoSaveReadyRef = useRef(false);
  const fileDragDepthRef = useRef(0);
  const classificationAbortRef = useRef<AbortController | undefined>(undefined);
  const panelDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);
  const panelPositionKeyRef = useRef(knowledgePanelPositionKey(projectId));
  const skipNextPositionPersistRef = useRef(false);
  const providers = useApiStore((state) => state.providers);
  const activeProviderId = useApiStore((state) => state.activeProviderId);
  const pushToast = useToastStore((state) => state.pushToast);
  const activeProvider = providers.find((provider) => provider.id === activeProviderId) ?? providers[0];

  async function refreshLibraryStatus() {
    const status = await readKnowledgeLibraryBindingStatus(projectId);
    setLibraryStatus(status);
    return status;
  }

  useEffect(() => {
    function refresh() {
      setVersion((value) => value + 1);
    }
    window.addEventListener('knowledge-base:changed', refresh);
    return () => window.removeEventListener('knowledge-base:changed', refresh);
  }, []);

  useEffect(() => () => {
    classificationAbortRef.current?.abort();
  }, []);

  useEffect(() => {
    let active = true;
    autoSaveReadyRef.current = false;
    setLibrarySaveResult(undefined);
    void readKnowledgeLibraryBindingStatus(projectId)
      .then((status) => {
        if (active) {
          setLibraryStatus(status);
        }
      })
      .catch((error) => {
        if (active) {
          setLibraryStatus({
            supported: true,
            bound: false,
            error: error instanceof Error ? error.message : 'Unable to read project library binding.',
          });
        }
      });
    return () => {
      active = false;
      if (autoSaveTimerRef.current) {
        window.clearTimeout(autoSaveTimerRef.current);
      }
    };
  }, [projectId]);

  useEffect(() => {
    if (!libraryStatus?.bound || libraryStatus.permission !== 'granted') {
      return undefined;
    }
    if (!autoSaveReadyRef.current) {
      autoSaveReadyRef.current = true;
      return undefined;
    }
    if (autoSaveTimerRef.current) {
      window.clearTimeout(autoSaveTimerRef.current);
    }
    autoSaveTimerRef.current = window.setTimeout(() => {
      void autoSaveKnowledgeLibrary(projectId).then((result) => {
        setLibrarySaveResult(result);
        if (result.status === 'error') {
          pushToast({ tone: 'error', title: '项目资料库保存失败', detail: result.message });
        }
      });
    }, 900);
    return () => {
      if (autoSaveTimerRef.current) {
        window.clearTimeout(autoSaveTimerRef.current);
      }
    };
  }, [libraryStatus?.bound, libraryStatus?.permission, projectId, pushToast, version]);

  useEffect(() => {
    const nextKey = knowledgePanelPositionKey(projectId);
    if (panelPositionKeyRef.current === nextKey) {
      return;
    }
    panelPositionKeyRef.current = nextKey;
    skipNextPositionPersistRef.current = true;
    setPanelPosition(readPanelPosition(projectId, initialPosition));
  }, [initialPosition, projectId]);

  useEffect(() => {
    if (skipNextPositionPersistRef.current) {
      skipNextPositionPersistRef.current = false;
      return;
    }
    writeStorage(panelPositionKeyRef.current, panelPosition);
  }, [panelPosition]);

  useEffect(() => {
    let active = true;
    void readProjectKnowledgeVectorIndexStatus(projectId)
      .then((status) => {
        if (active) {
          setVectorStatus(status);
        }
      })
      .catch((error) => {
        if (active) {
          setVectorStatus({
            enabled: false,
            indexedRecords: 0,
            indexedChunks: 0,
            reindexedRecords: 0,
            error: error instanceof Error ? error.message : 'Unable to read vector index status.',
          });
        }
      });
    return () => {
      active = false;
    };
  }, [projectId, version]);

  const records = useMemo(() => listKnowledge(projectId), [projectId, version]);
  const visibleRecords = useMemo(() => {
    const hasSearchInput = Boolean(keyword.trim() || tagInput.trim());
    const searchedRecords = searchKnowledge({
      projectId,
      keyword,
      tags: parseTags(tagInput),
      type: 'all',
      limit: 500,
    }).map((result) => result.record);
    const source = hasSearchInput ? searchedRecords : records;
    const filteredRecords = source.filter((record) => (
      matchesKnowledgeDomain(record, domainId) && matchesKnowledgeFilter(record, filterId)
    ));
    return hasSearchInput || domainId !== 'all' || filterId !== 'all' ? filteredRecords.slice(0, 80) : filteredRecords;
  }, [projectId, keyword, tagInput, domainId, filterId, version, records]);
  const selectedFeedbackRecord = records.find((record) => record.id === feedbackTargetId);
  const feedbackDisabled = !selectedFeedbackRecord && !selectedNode;
  const latestAgentOutput = records.find((record) => record.type === 'agent-output');
  const latestFeedback = records.find((record) => record.type === 'quality-feedback');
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
      summary: ingestionCandidates.length
        ? `${ingestionCandidates.length} 条待确认`
        : feedText.trim()
          ? '已有待入库内容'
          : '上传文件或粘贴项目资料',
      badge: ingestionCandidates.length || undefined,
    },
    {
      id: 'editor',
      title: '手动编辑',
      summary: editingId
        ? '正在编辑已有资料'
        : draft.title.trim() || draft.content.trim()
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
    (item.id === 'editor' && activeSection === 'editor')
  ));
  const activeSectionItem = allSectionItems.find((item) => item.id === activeSection) ?? allSectionItems[0];

  function bumpVersion() {
    setVersion((value) => value + 1);
  }

  function resetDraft() {
    setEditingId(undefined);
    setDraft(createEmptyDraft());
    setDraftDomainId('unclassified');
    setDraftCategoryId('project');
  }

  function editRecord(record: KnowledgeRecord) {
    setEditingId(record.id);
    setDraftDomainId(domainFromRecord(record));
    setDraftCategoryId(categoryFromRecord(record));
    setDraft({
      type: record.type,
      scope: record.metadata?.scope ?? 'project',
      title: record.title,
      content: record.content,
      tags: visibleUserTags(record.tags),
      summary: record.summary,
      relatedNodeIds: record.relatedNodeIds,
    });
    setActiveSection('editor');
  }

  function saveDraft() {
    if (!draft.title.trim() || !draft.content.trim()) {
      return;
    }
    const tags = tagsWithBusinessMeta(draft.tags, draftDomainId, draftCategoryId);
    if (draft.type === 'project-memory' || draft.type === 'session-memory') {
      saveMemory(projectId, {
        id: editingId,
        title: draft.title,
        content: draft.content,
        scope: draft.type === 'project-memory' ? 'project' : 'session',
        tags,
        summary: draft.summary,
        relatedNodeIds: draft.relatedNodeIds,
      });
    } else {
      upsertKnowledge({
        id: editingId,
        type: draft.type,
        title: draft.title,
        content: draft.content,
        tags,
        summary: draft.summary,
        relatedNodeIds: draft.relatedNodeIds,
        metadata: {
          source: 'manual',
          scope: draft.scope,
          modality: draft.type === 'asset-info' ? 'mixed' : 'text',
        },
      }, projectId);
    }
    resetDraft();
    bumpVersion();
  }

  function syncSelectedNode() {
    if (!selectedNode) {
      return;
    }
    syncCanvasNodeToKnowledge(projectId, selectedNode);
    bumpVersion();
  }

  function syncAllNodes() {
    syncCanvasGraphToKnowledge(projectId, nodes, edges);
    bumpVersion();
  }

  function selectFeedCategory(categoryId: KnowledgeCategoryId) {
    setFeedCategoryId(categoryId);
    setFeedType(categoryOption(categoryId).defaultType);
  }

  function feedDefaultTags() {
    return tagsWithBusinessMeta(parseTags(feedTags), feedDomainId, feedCategoryId);
  }

  function createFeedItems(): KnowledgeIngestionItem[] {
    const defaultTags = feedDefaultTags();
    return splitIngestionText(feedText).map((content) => ({
      content,
      type: feedType,
      tags: defaultTags,
      scope: feedScope,
      source: 'ingestion',
    }));
  }

  function analyzeFeed(autoApply = false) {
    setActiveSection('feed');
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
      bumpVersion();
    }
  }

  async function refreshVectorIndex() {
    if (!activeProvider) {
      return undefined;
    }

    setVectorLoading(true);
    try {
      const status = await prepareProjectKnowledgeVectorSearch(projectId, activeProvider);
      setVectorStatus(status);
      window.dispatchEvent(new CustomEvent('knowledge-vector-index:changed', { detail: { projectId, status } }));
      return status;
    } finally {
      setVectorLoading(false);
    }
  }

  function refreshVectorIndexIfAvailable() {
    if (activeProvider) {
      void refreshVectorIndex();
    }
  }

  function libraryStatusText() {
    if (!libraryStatus) {
      return '正在读取项目资料库状态...';
    }
    if (!libraryStatus.supported) {
      return libraryStatus.error ?? '当前浏览器不支持绑定项目文件夹。';
    }
    if (!libraryStatus.bound) {
      return libraryStatus.error ?? '尚未绑定文件夹，可导出 JSON，也可绑定后自动保存。';
    }
    if (libraryStatus.permission !== 'granted') {
      return `已绑定 ${libraryStatus.directoryName ?? '项目文件夹'}，需要重新授权写入。`;
    }
    if (librarySaveResult?.status === 'saved') {
      return `已绑定 ${libraryStatus.directoryName ?? '项目文件夹'}，最近保存 ${librarySaveResult.recordCount ?? 0} 条资料。`;
    }
    if (librarySaveResult?.status === 'error') {
      return `已绑定 ${libraryStatus.directoryName ?? '项目文件夹'}，保存失败：${librarySaveResult.message}`;
    }
    return `已绑定 ${libraryStatus.directoryName ?? '项目文件夹'}，新资料会自动保存。`;
  }

  async function saveLibrarySnapshot(mode: 'auto' | 'manual' = 'manual') {
    setLibraryBusy(true);
    try {
      const result = await autoSaveKnowledgeLibrary(projectId);
      setLibrarySaveResult(result);
      const status = await refreshLibraryStatus();
      if (mode === 'manual' || result.status === 'error') {
        pushToast({
          tone: result.status === 'saved' ? 'success' : result.status === 'error' ? 'error' : 'info',
          title: result.status === 'saved' ? '项目资料库已保存' : '项目资料库未保存',
          detail: result.status === 'skipped' && status.bound && status.permission !== 'granted'
            ? '请重新绑定文件夹并允许写入。'
            : result.message,
        });
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : '项目资料库保存失败。';
      setLibrarySaveResult({ status: 'error', message });
      pushToast({ tone: 'error', title: '项目资料库保存失败', detail: message });
    } finally {
      setLibraryBusy(false);
    }
  }

  function exportKnowledgeJson() {
    try {
      const count = exportKnowledgeBaseJson(projectId);
      pushToast({ tone: 'success', title: 'JSON 已导出', detail: `已导出 ${count} 条知识资料。` });
    } catch (error) {
      pushToast({
        tone: 'error',
        title: 'JSON 导出失败',
        detail: error instanceof Error ? error.message : '无法导出知识库 JSON。',
      });
    }
  }

  async function bindLibraryFolder() {
    setLibraryBusy(true);
    try {
      const result = await bindKnowledgeLibraryFolder(projectId);
      setLibraryStatus(result.status);
      setLibrarySaveResult(result.saveResult);
      autoSaveReadyRef.current = true;
      pushToast({
        tone: 'success',
        title: '项目资料库已绑定',
        detail: `已保存 ${result.saveResult.recordCount ?? 0} 条资料到 ${result.status.directoryName ?? '项目文件夹'}。`,
      });
    } catch (error) {
      const isAbort = error instanceof DOMException && error.name === 'AbortError';
      pushToast({
        tone: isAbort ? 'info' : 'error',
        title: isAbort ? '已取消绑定' : '项目资料库绑定失败',
        detail: isAbort ? '没有选择文件夹。' : error instanceof Error ? error.message : '无法绑定项目资料库文件夹。',
      });
    } finally {
      setLibraryBusy(false);
      void refreshLibraryStatus();
    }
  }

  async function importKnowledgeJson(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) {
      return;
    }

    setLibraryBusy(true);
    try {
      const count = await importKnowledgeBaseJson(file, projectId);
      bumpVersion();
      refreshVectorIndexIfAvailable();
      pushToast({ tone: 'success', title: 'JSON 已导入', detail: `已合并 ${count} 条知识资料。` });
    } catch (error) {
      pushToast({
        tone: 'error',
        title: 'JSON 导入失败',
        detail: error instanceof Error ? error.message : '无法导入知识库 JSON。',
      });
    } finally {
      setLibraryBusy(false);
    }
  }

  function knowledgeClassifierProviderIssue() {
    if (!activeProvider) {
      return '请先配置文本模型后再进行 AI 分类。';
    }
    if (!activeProvider.baseUrl.trim()) {
      return '文本模型缺少 Base URL，无法进行 AI 分类。';
    }
    if (!activeProvider.apiKey.trim()) {
      return '文本模型缺少 API Key，无法进行 AI 分类。';
    }
    if (!activeProvider.model.trim()) {
      return '文本模型缺少模型名称，无法进行 AI 分类。';
    }
    return undefined;
  }

  function recordForClassificationSuggestion(suggestion: KnowledgeClassificationSuggestion) {
    return listKnowledge(projectId).find((record) => record.id === suggestion.recordId);
  }

  function applyClassificationSuggestion(suggestion: KnowledgeClassificationSuggestion) {
    const record = recordForClassificationSuggestion(suggestion);
    if (!record) {
      setClassificationSuggestions((items) => items.filter((item) => item.recordId !== suggestion.recordId));
      return;
    }
    applyKnowledgeClassificationSuggestion(projectId, record, suggestion);
    setClassificationSuggestions((items) => items.filter((item) => item.recordId !== suggestion.recordId));
    bumpVersion();
    refreshVectorIndexIfAvailable();
  }

  function skipClassificationSuggestion(suggestion: KnowledgeClassificationSuggestion) {
    setClassificationSuggestions((items) => items.filter((item) => item.recordId !== suggestion.recordId));
  }

  async function runKnowledgeAutoClassification(recordsToClassify: KnowledgeRecord[], label: string) {
    const uniqueRecords = Array.from(new Map(recordsToClassify.map((record) => [record.id, record])).values());
    if (!uniqueRecords.length) {
      pushToast({ tone: 'info', title: '没有需要分类的资料' });
      return;
    }
    const issue = knowledgeClassifierProviderIssue();
    if (issue || !activeProvider) {
      const message = `${label}已入库，但 AI 分类未执行：${issue}`;
      setClassificationSummary(message);
      pushToast({ tone: 'info', title: 'AI 分类未执行', detail: issue });
      return;
    }

    setClassificationLoading(true);
    setClassificationSummary(`正在分析 ${uniqueRecords.length} 条资料...`);
    try {
      const result = await classifyKnowledgeRecordsBatch(uniqueRecords, activeProvider);
      const autoApplied: KnowledgeClassificationSuggestion[] = [];
      const pending: KnowledgeClassificationSuggestion[] = [];
      result.suggestions.forEach((suggestion) => {
        if (suggestion.confidence >= 0.82) {
          const record = uniqueRecords.find((item) => item.id === suggestion.recordId) ?? recordForClassificationSuggestion(suggestion);
          if (record) {
            applyKnowledgeClassificationSuggestion(projectId, record, suggestion);
            autoApplied.push(suggestion);
          }
          return;
        }
        pending.push(suggestion);
      });
      if (autoApplied.length) {
        bumpVersion();
        refreshVectorIndexIfAvailable();
      }
      if (pending.length) {
        setClassificationSuggestions((current) => [
          ...pending,
          ...current.filter((item) => !pending.some((next) => next.recordId === item.recordId)),
        ]);
      }
      const summary = [
        `AI 已分析 ${result.suggestions.length} 条资料`,
        `自动应用 ${autoApplied.length} 条`,
        pending.length ? `${pending.length} 条待确认` : '',
        result.failures.length ? `${result.failures.length} 条失败` : '',
      ].filter(Boolean).join('，');
      setClassificationSummary(summary);
      pushToast({
        tone: result.failures.length && !result.suggestions.length ? 'error' : 'success',
        title: 'AI 分类完成',
        detail: summary,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'AI 分类失败。';
      setClassificationSummary(message);
      pushToast({ tone: 'error', title: 'AI 分类失败', detail: message });
    } finally {
      setClassificationLoading(false);
    }
  }

  async function runControlledKnowledgeAutoClassification(recordsToClassify: KnowledgeRecord[], label: string) {
    if (classificationLoading) {
      pushToast({ tone: 'info', title: 'AI 分类正在运行', detail: '可以先停止当前任务，再重新开始。' });
      return;
    }
    const uniqueRecords = Array.from(new Map(recordsToClassify.map((record) => [record.id, record])).values());
    if (!uniqueRecords.length) {
      pushToast({ tone: 'info', title: '没有需要分类的资料' });
      return;
    }
    const issue = knowledgeClassifierProviderIssue();
    const provider = activeProvider;
    if (issue || !provider) {
      const message = `${label}已入库，但 AI 分类未执行：${issue}`;
      setClassificationSummary(message);
      pushToast({ tone: 'info', title: 'AI 分类未执行', detail: issue });
      return;
    }

    const recordsForRun = uniqueRecords;
    const skippedCount = 0;
    const controller = new AbortController();
    const autoApplied: KnowledgeClassificationSuggestion[] = [];
    const pending: KnowledgeClassificationSuggestion[] = [];
    const failures: Array<{ record: KnowledgeRecord; error: string }> = [];
    classificationAbortRef.current = controller;

    setClassificationLoading(true);
    setClassificationProgress({
      current: 0,
      total: recordsForRun.length,
      autoApplied: 0,
      pending: 0,
      failures: 0,
      skipped: skippedCount,
    });
    setClassificationSummary(`准备分析 ${recordsForRun.length} 条资料${skippedCount ? `，本次先处理前 ${recordsForRun.length} 条` : ''}...`);

    try {
      for (let index = 0; index < recordsForRun.length; index += 1) {
        const record = recordsForRun[index];
        if (controller.signal.aborted) {
          break;
        }
        setClassificationProgress({
          current: index + 1,
          total: recordsForRun.length,
          currentTitle: record.title,
          autoApplied: autoApplied.length,
          pending: pending.length,
          failures: failures.length,
          skipped: skippedCount,
        });
        setClassificationSummary(`正在分析 ${index + 1} / ${recordsForRun.length}：${record.title}`);
        try {
          const suggestion = await classifyKnowledgeRecord(record, provider, {
            signal: controller.signal,
            timeoutMs: KNOWLEDGE_CLASSIFICATION_BATCH_TIMEOUT_MS,
          });
          if (controller.signal.aborted) {
            break;
          }
          if (suggestion.confidence >= 0.82) {
            applyKnowledgeClassificationSuggestion(projectId, record, suggestion);
            autoApplied.push(suggestion);
          } else {
            pending.push(suggestion);
          }
        } catch (error) {
          if (controller.signal.aborted) {
            break;
          }
          failures.push({
            record,
            error: error instanceof Error ? error.message : 'AI 分类失败。',
          });
        }
        setClassificationProgress({
          current: index + 1,
          total: recordsForRun.length,
          currentTitle: record.title,
          autoApplied: autoApplied.length,
          pending: pending.length,
          failures: failures.length,
          skipped: skippedCount,
        });
      }

      if (autoApplied.length) {
        bumpVersion();
        refreshVectorIndexIfAvailable();
      }
      if (pending.length) {
        setClassificationSuggestions((current) => [
          ...pending,
          ...current.filter((item) => !pending.some((next) => next.recordId === item.recordId)),
        ]);
      }

      const stopped = controller.signal.aborted;
      const processedCount = autoApplied.length + pending.length + failures.length;
      const summary = [
        stopped ? `AI 分类已停止，已处理 ${processedCount} 条资料` : `AI 已处理 ${processedCount} 条资料`,
        `自动应用 ${autoApplied.length} 条`,
        pending.length ? `${pending.length} 条待确认` : '',
        failures.length ? `${failures.length} 条失败` : '',
        skippedCount ? `${skippedCount} 条未处理` : '',
      ].filter(Boolean).join('，');
      setClassificationProgress({
        current: Math.min(recordsForRun.length, processedCount || recordsForRun.length),
        total: recordsForRun.length,
        autoApplied: autoApplied.length,
        pending: pending.length,
        failures: failures.length,
        skipped: skippedCount,
        stopped,
      });
      setClassificationSummary(summary);
      pushToast({
        tone: failures.length && !autoApplied.length && !pending.length ? 'error' : 'success',
        title: stopped ? 'AI 分类已停止' : 'AI 分类完成',
        detail: summary,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'AI 分类失败。';
      setClassificationSummary(message);
      pushToast({ tone: 'error', title: 'AI 分类失败', detail: message });
    } finally {
      if (classificationAbortRef.current === controller) {
        classificationAbortRef.current = undefined;
      }
      setClassificationLoading(false);
    }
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
    const issue = knowledgeClassifierProviderIssue();
    const provider = activeProvider;
    if (issue || !provider) {
      const message = `${label}已入库，但 AI 分类未执行：${issue}`;
      setClassificationSummary(message);
      pushToast({ tone: 'info', title: 'AI 分类未执行', detail: issue });
      return `AI 分类未执行：${issue}`;
    }

    const batches = planKnowledgeClassificationBatches(uniqueRecords);
    const controller = new AbortController();
    const autoApplied: KnowledgeClassificationSuggestion[] = [];
    const pending: KnowledgeClassificationSuggestion[] = [];
    const failures: Array<{ recordId: string; title: string; error: string }> = [];
    let processedRecords = 0;
    let completedBatches = 0;
    classificationAbortRef.current = controller;

    setClassificationLoading(true);
    setClassificationProgress({
      current: 0,
      total: uniqueRecords.length,
      autoApplied: 0,
      pending: 0,
      failures: 0,
      skipped: 0,
      currentBatch: 0,
      totalBatches: batches.length,
    });
    setClassificationSummary(`准备分析 ${uniqueRecords.length} 条资料，共 ${batches.length} 批...`);

    try {
      for (let batchIndex = 0; batchIndex < batches.length; batchIndex += 1) {
        const batch = batches[batchIndex];
        if (controller.signal.aborted) {
          break;
        }

        const batchLabel = `第 ${batchIndex + 1} / ${batches.length} 批，${batch.records.length} 条资料`;
        setClassificationProgress({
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
        setClassificationSummary(`正在分析 ${batchLabel}`);

        const result = await classifyKnowledgeRecordBatch(batch.records, provider, {
          signal: controller.signal,
          timeoutMs: KNOWLEDGE_CLASSIFICATION_BATCH_TIMEOUT_MS,
        });
        if (controller.signal.aborted) {
          break;
        }

        result.suggestions.forEach((suggestion) => {
          const record = batch.records.find((item) => item.id === suggestion.recordId) ?? recordForClassificationSuggestion(suggestion);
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

        setClassificationProgress({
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

      if (autoApplied.length) {
        bumpVersion();
        refreshVectorIndexIfAvailable();
      }
      if (pending.length) {
        setClassificationSuggestions((current) => [
          ...pending,
          ...current.filter((item) => !pending.some((next) => next.recordId === item.recordId)),
        ]);
      }

      const stopped = controller.signal.aborted;
      const summary = [
        stopped ? `AI 分类已停止，已处理 ${processedRecords} / ${uniqueRecords.length} 条资料` : `AI 已处理 ${processedRecords} 条资料`,
        `自动应用 ${autoApplied.length} 条`,
        pending.length ? `${pending.length} 条待确认` : '',
        failures.length ? `${failures.length} 条失败` : '',
        batches.length > 1 ? `共 ${batches.length} 批` : '',
      ].filter(Boolean).join('，');
      setClassificationProgress({
        current: processedRecords,
        total: uniqueRecords.length,
        autoApplied: autoApplied.length,
        pending: pending.length,
        failures: failures.length,
        skipped: 0,
        currentBatch: completedBatches,
        totalBatches: batches.length,
        stopped,
      });
      setClassificationSummary(summary);
      pushToast({
        tone: failures.length && !autoApplied.length && !pending.length ? 'error' : 'success',
        title: stopped ? 'AI 分类已停止' : 'AI 分类完成',
        detail: summary,
      });
      return summary;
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

  function runDuplicateAudit() {
    setActiveSection('feed');
    const groups = analyzeKnowledgeDuplicateGroups(projectId);
    setDuplicateGroups(groups);
    setDuplicateAuditSummary(groups.length
      ? `发现 ${groups.length} 组疑似重复资料，建议逐组确认后合并或只保留一条。`
      : '未发现需要处理的重复资料。');
    pushToast({
      tone: groups.length ? 'info' : 'success',
      title: groups.length ? '发现疑似重复资料' : '重复资料体检完成',
      detail: groups.length ? `共 ${groups.length} 组，已放入投喂页待确认。` : '当前知识库没有明显重复项。',
    });
  }

  function clearDuplicateGroup(groupId: string) {
    const nextGroups = duplicateGroups.filter((group) => group.id !== groupId);
    setDuplicateGroups(nextGroups);
    setDuplicateAuditSummary(nextGroups.length
      ? `还有 ${nextGroups.length} 组疑似重复资料待处理。`
      : '重复资料已处理完成。');
  }

  function mergeDuplicateGroup(group: KnowledgeDuplicateGroup, targetId?: string) {
    const saved = mergeKnowledgeDuplicateGroup(projectId, group.records, targetId);
    clearDuplicateGroup(group.id);
    if (saved) {
      bumpVersion();
      refreshVectorIndexIfAvailable();
      pushToast({ tone: 'success', title: '重复资料已合并', detail: `已合并到《${saved.title}》。` });
    }
  }

  function keepDuplicateRecord(group: KnowledgeDuplicateGroup, record: KnowledgeRecord | undefined, label: string) {
    if (!record) {
      return;
    }
    keepOnlyKnowledgeDuplicateRecord(projectId, group.records, record.id);
    clearDuplicateGroup(group.id);
    bumpVersion();
    refreshVectorIndexIfAvailable();
    pushToast({ tone: 'success', title: `已${label}`, detail: `保留《${record.title}》，移除 ${Math.max(0, group.records.length - 1)} 条重复资料。` });
  }

  async function importKnowledgeFileList(files: File[]) {
    if (!files.length) {
      return;
    }

    setActiveSection('feed');
    setFileImporting(true);
    setFileImportSummary(`正在读取 ${files.length} 个文件...`);

    try {
      const defaultType = feedType;
      const defaultTags = feedDefaultTags();
      const supportedFiles = files.filter((file) => isSupportedKnowledgeFile(file.name));
      const unsupportedFiles = files.filter((file) => !isSupportedKnowledgeFile(file.name));
      const parsed = await Promise.all(supportedFiles.map((file) => createKnowledgeItemFromFile(file, {
        defaultType,
        defaultScope: feedScope,
        defaultTags,
      })));
      const failed = [
        ...unsupportedFiles.map((file) => ({ fileName: file.name, error: '不支持的文件类型。' })),
        ...parsed.filter((result) => result.error),
      ];
      const importableFilePairs = parsed.flatMap((result, index) => {
        const file = supportedFiles[index];
        return result.item && file ? [{ file, item: result.item }] : [];
      });
      const items = importableFilePairs.map((entry) => entry.item);

      if (!items.length) {
        const detail = failed.map((item) => `${item.fileName}: ${item.error}`).join(' / ');
        setFileImportSummary(detail || '没有可导入的文本内容。');
        pushToast({ tone: 'error', title: '资料上传失败', detail: detail || '没有可导入的文本内容。' });
        return;
      }

      const result = ingestKnowledgeBatch(projectId, items, {
        defaultType,
        defaultScope: feedScope,
        defaultTags,
        source: 'ingestion',
        autoApply: true,
      });
      const pendingReview = result.candidates.filter((candidate) => (
        candidate.decision === 'needs-review' || candidate.confidence < 0.85
      ));
      setIngestionCandidates((current) => [...pendingReview, ...current]);
      const recognitionSummary = summarizeIngestionResult(result.candidates, pendingReview.length, failed.length);
      const duplicateNotice = buildDuplicateUploadNotice(result.candidates.map((candidate, index) => ({
        candidate,
        fileName: importableFilePairs[index]?.file.name ?? candidate.input.title ?? candidate.normalized.title,
      })));
      const autoClassifyRecords = result.appliedResults
        .filter(({ candidate }) => candidate.decision === 'create' || candidate.decision === 'merge')
        .map(({ record }) => record);
      const appliedCandidateIds = new Set(result.appliedResults.map(({ candidate }) => candidate.id));
      const sourceFilesToSave = importableFilePairs
        .filter((_, index) => {
          const candidate = result.candidates[index];
          return Boolean(candidate && appliedCandidateIds.has(candidate.id) && candidate.decision !== 'update' && candidate.decision !== 'skip');
        })
        .map((entry) => entry.file);

      let vectorDetail = '未配置 Embedding 时，Agent 会使用关键词检索。';
      let classificationDetail = '';
      if (result.applied.length) {
        bumpVersion();
        void saveKnowledgeSourceFiles(projectId, sourceFilesToSave).then((saveResult) => {
          if (saveResult.status === 'error') {
            setLibrarySaveResult(saveResult);
            pushToast({ tone: 'error', title: '源文件保存失败', detail: saveResult.message });
          }
        });
        setClassificationProgress(undefined);
        if (autoClassifyRecords.length) {
          setClassificationSummary(`已入库 ${result.applied.length} 条资料，正在自动分类 ${autoClassifyRecords.length} 条新增/合并资料...`);
          const autoClassificationSummary = await runKnowledgeAutoClassificationAll(autoClassifyRecords, '上传资料');
          classificationDetail = autoClassificationSummary ? `AI 分类：${autoClassificationSummary}` : '';
        } else {
          classificationDetail = 'AI 分类：本次没有新增资料需要分类。';
          setClassificationSummary(`已处理 ${result.applied.length} 条已存在资料，没有新增资料需要 AI 分类。`);
        }
        if (activeProvider) {
          const status = await refreshVectorIndex();
          vectorDetail = status?.enabled
            ? `向量索引已更新：${status.indexedRecords} 条知识 / ${status.indexedChunks} 个分块。`
            : `向量索引未建立：${status?.error ?? '当前使用关键词检索。'}`;
        }
      }

      const summary = [recognitionSummary, duplicateNotice, classificationDetail, vectorDetail].filter(Boolean).join(' ');
      setFileImportSummary(summary);
      pushToast({
        tone: result.applied.length ? 'success' : 'info',
        title: duplicateNotice
          ? pendingReview.length ? '已跳过重复资料，存在待确认项' : '已跳过重复资料'
          : pendingReview.length ? '资料已识别，存在待确认项' : result.applied.length ? '资料已入库' : '资料已解析',
        detail: summary,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : '读取文件失败。';
      setFileImportSummary(message);
      pushToast({ tone: 'error', title: '资料上传失败', detail: message });
    } finally {
      setFileImporting(false);
    }
  }

  async function importKnowledgeFiles(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = '';
    await importKnowledgeFileList(files);
  }

  function dragEventHasFiles(event: DragEvent<HTMLElement>) {
    return Array.from(event.dataTransfer.types).includes('Files');
  }

  function startFileDrag(event: DragEvent<HTMLElement>) {
    if (!dragEventHasFiles(event)) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    fileDragDepthRef.current += 1;
    setFileDragActive(true);
    event.dataTransfer.dropEffect = fileImporting ? 'none' : 'copy';
  }

  function moveFileDrag(event: DragEvent<HTMLElement>) {
    if (!dragEventHasFiles(event)) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = fileImporting ? 'none' : 'copy';
    setFileDragActive(true);
  }

  function stopFileDrag(event: DragEvent<HTMLElement>) {
    if (!dragEventHasFiles(event)) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    fileDragDepthRef.current = Math.max(0, fileDragDepthRef.current - 1);
    if (!fileDragDepthRef.current) {
      setFileDragActive(false);
    }
  }

  function dropKnowledgeFiles(event: DragEvent<HTMLElement>) {
    if (!dragEventHasFiles(event)) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    fileDragDepthRef.current = 0;
    setFileDragActive(false);
    if (fileImporting) {
      return;
    }
    const files = Array.from(event.dataTransfer.files ?? []);
    void importKnowledgeFileList(files);
  }

  function applyCandidate(candidate: KnowledgeIngestionCandidate, decision?: KnowledgeIngestionDecision) {
    applyKnowledgeIngestionCandidate(projectId, candidate, decision);
    setIngestionCandidates((items) => items.filter((item) => item.id !== candidate.id));
    bumpVersion();
    refreshVectorIndexIfAvailable();
  }

  function applyHighConfidenceCandidates() {
    ingestionCandidates
      .filter(shouldAutoApplyCandidate)
      .forEach((candidate) => applyKnowledgeIngestionCandidate(projectId, candidate));
    setIngestionCandidates((items) => items.filter((candidate) => (
      !shouldAutoApplyCandidate(candidate)
    )));
    bumpVersion();
    refreshVectorIndexIfAvailable();
  }

  function applyAllCandidates() {
    ingestionCandidates.forEach((candidate) => {
      const decision = candidate.decision === 'needs-review' ? 'merge' : candidate.decision;
      applyKnowledgeIngestionCandidate(projectId, candidate, decision);
    });
    setIngestionCandidates([]);
    bumpVersion();
    refreshVectorIndexIfAvailable();
  }

  function feedSelectedNode() {
    if (!selectedNode) {
      return;
    }
    setActiveSection('feed');
    setFeedCategoryId(selectedNode.assetId ? 'visual-asset' : selectedNode.type === 'prompt' ? 'prompt-workflow' : 'project');
    setFeedType(selectedNode.assetId ? 'asset-info' : selectedNode.type === 'prompt' ? 'prompt-template' : 'canvas-node');
    setFeedTags(['canvas-node', selectedNode.type].join(', '));
    setFeedText([
      `标题：${selectedNode.title}`,
      [selectedNode.prompt, selectedNode.textOutput].filter(Boolean).join('\n\n'),
    ].filter(Boolean).join('\n'));
  }

  function feedCanvasNodes() {
    setActiveSection('feed');
    setFeedCategoryId('project');
    setFeedType('canvas-node');
    setFeedTags('canvas-node, canvas-import');
    setFeedText(nodes.map((node) => [
      `标题：${node.title}`,
      `节点 ID：${node.id}`,
      `节点类型：${node.type}`,
      [node.prompt, node.textOutput].filter(Boolean).join('\n\n'),
    ].filter(Boolean).join('\n')).join('\n\n---\n\n'));
  }

  function feedLatestAgentOutput() {
    const record = selectedFeedbackRecord?.type === 'agent-output' ? selectedFeedbackRecord : latestAgentOutput;
    if (!record) {
      return;
    }
    setActiveSection('feed');
    setFeedCategoryId('output-feedback');
    setFeedType('agent-output');
    setFeedTags(['agent-output', 'case', ...record.tags].join(', '));
    setFeedText(`标题：${record.title}\n${record.content}`);
  }

  function feedLatestFeedback() {
    if (!latestFeedback) {
      return;
    }
    setActiveSection('feed');
    setFeedCategoryId('output-feedback');
    setFeedType(latestFeedback.metadata?.rating === 'negative' ? 'quality-feedback' : 'agent-output');
    setFeedTags(latestFeedback.metadata?.rating === 'negative' ? 'avoid-rule, feedback, negative' : 'accepted-case, feedback');
    setFeedText(`标题：${latestFeedback.title}\n${latestFeedback.content}`);
  }

  function importTemplates() {
    ensureDefaultWorkflowTemplates(projectId);
    bumpVersion();
  }

  function createAcceptanceFixture() {
    onCreateAcceptanceFixture?.();
    bumpVersion();
  }

  async function rebuildVectorIndex() {
    const status = await refreshVectorIndex();
    if (!status) {
      return;
    }
    pushToast({
      tone: status.enabled ? 'success' : status.error ? 'error' : 'info',
      title: status.enabled ? '向量索引已更新' : '当前使用关键词检索',
      detail: status.enabled
        ? `已索引 ${status.indexedRecords} 条知识 / ${status.indexedChunks} 个分块。`
        : status.error ?? '当前文本 Provider 未配置可用的 Embedding Model。',
    });
  }

  function seedFromSelectedNode() {
    if (!selectedNode) {
      return;
    }
    setActiveSection('editor');
    setDraftDomainId('unclassified');
    setDraftCategoryId(selectedNode.assetId ? 'visual-asset' : selectedNode.type === 'prompt' ? 'prompt-workflow' : 'project');
    setDraft({
      type: selectedNode.assetId ? 'asset-info' : selectedNode.type === 'prompt' ? 'prompt-template' : 'canvas-node',
      scope: 'project',
      title: selectedNode.title,
      content: [selectedNode.prompt, selectedNode.textOutput].filter(Boolean).join('\n\n'),
      tags: ['canvas-node', selectedNode.type],
      summary: selectedNode.prompt?.slice(0, 160) ?? '',
      relatedNodeIds: [selectedNode.id],
    });
  }

  function saveFeedback(rating: 'positive' | 'negative' | 'neutral') {
    if (feedbackDisabled) {
      return;
    }
    saveQualityFeedback({
      projectId,
      targetKnowledgeId: selectedFeedbackRecord?.id,
      targetNodeId: selectedNode?.id,
      task: selectedFeedbackRecord?.metadata?.sourceTask ?? selectedNode?.prompt ?? selectedFeedbackRecord?.title ?? 'Manual feedback',
      result: selectedFeedbackRecord?.content ?? selectedNode?.textOutput ?? selectedNode?.prompt ?? '',
      rating,
      note: feedbackNote,
    });
    setFeedbackNote('');
    bumpVersion();
  }

  function startPanelDrag(event: PointerEvent<HTMLDivElement>) {
    if ((event.target as HTMLElement).closest('button, input, select, textarea, a')) {
      return;
    }
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    panelDragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: panelPosition.x,
      originY: panelPosition.y,
    };
    setIsDraggingPanel(true);
  }

  function movePanel(event: PointerEvent<HTMLDivElement>) {
    const drag = panelDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }
    event.preventDefault();
    setPanelPosition({
      x: drag.originX + event.clientX - drag.startX,
      y: drag.originY + event.clientY - drag.startY,
    });
  }

  function stopPanelDrag(event: PointerEvent<HTMLDivElement>) {
    const drag = panelDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    panelDragRef.current = null;
    setIsDraggingPanel(false);
  }

  return (
    <GlassPanel
      className={`knowledge-panel canvas-float ${isDraggingPanel ? 'is-dragging' : ''}`}
      style={{ left: panelPosition.x, top: panelPosition.y, right: 'auto' }}
      onPointerDown={(event) => event.stopPropagation()}
      onWheel={(event) => event.stopPropagation()}
    >
      <input
        ref={knowledgeImportInputRef}
        className="knowledge-hidden-input"
        type="file"
        accept=".json,application/json"
        onChange={(event) => void importKnowledgeJson(event)}
      />

      <div
        className="knowledge-panel-header"
        onPointerDown={startPanelDrag}
        onPointerMove={movePanel}
        onPointerUp={stopPanelDrag}
        onPointerCancel={stopPanelDrag}
      >
        <div>
          <p className="eyebrow">Knowledge Base</p>
          <strong>Agent 知识库</strong>
          <span>{records.length} 条知识 / {nodes.length} 个画布节点</span>
        </div>
        <button className="icon-button" type="button" title="关闭知识库" onClick={onClose}>
          <X size={16} />
        </button>
      </div>

      <div className="knowledge-panel-tools">
        <label>
          <Search size={14} />
          <input value={keyword} placeholder="关键词" onChange={(event) => setKeyword(event.target.value)} />
        </label>
        <label>
          <BookOpen size={14} />
          <input value={tagInput} placeholder="标签，逗号分隔" onChange={(event) => setTagInput(event.target.value)} />
        </label>
        <select value={domainId} onChange={(event) => setDomainId(event.target.value as KnowledgeDomainFilterId)}>
          {knowledgeDomainFilterOptions.map((item) => (
            <option key={item.value} value={item.value}>{item.label}</option>
          ))}
        </select>
        <select value={filterId} onChange={(event) => setFilterId(event.target.value as KnowledgeFilterId)}>
          {knowledgeFilterOptions.map((item) => (
            <option key={item.value} value={item.value}>{item.label}</option>
          ))}
        </select>
      </div>

      <div className="knowledge-primary-actions">
        <GlassButton className="compact-button" variant="primary" onClick={() => setActiveSection('feed')}>
          <Upload size={14} /> 上传 / 粘贴资料
        </GlassButton>
        <GlassButton className="compact-button" onClick={() => setActiveSection('list')}>
          <Search size={14} /> 查看资料
        </GlassButton>
        <GlassButton className="compact-button" onClick={seedFromSelectedNode} disabled={!selectedNode}>
          <Plus size={14} /> 从选中节点新建
        </GlassButton>
        <GlassButton className="compact-button" onClick={() => setAdvancedOpen((value) => !value)}>
          <Database size={14} /> {advancedOpen ? '收起高级' : '高级工具'}
        </GlassButton>
      </div>

      <div className={`knowledge-library-status ${libraryStatus?.bound ? 'is-ready' : ''} ${libraryStatus?.error || librarySaveResult?.status === 'error' ? 'is-error' : ''}`}>
        <div>
          <strong>项目资料库</strong>
          <span>{libraryStatusText()}</span>
        </div>
        <div className="knowledge-library-actions">
          <GlassButton
            className="compact-button"
            onClick={() => void bindLibraryFolder()}
            disabled={libraryBusy || libraryStatus?.supported === false}
          >
            <FolderOpen size={14} /> {libraryStatus?.bound ? '重新绑定' : '绑定文件夹'}
          </GlassButton>
          <GlassButton className="compact-button" onClick={exportKnowledgeJson} disabled={libraryBusy}>
            <Download size={14} /> 导出 JSON
          </GlassButton>
          <GlassButton className="compact-button" onClick={() => knowledgeImportInputRef.current?.click()} disabled={libraryBusy}>
            <Upload size={14} /> 导入 JSON
          </GlassButton>
          {libraryStatus?.bound ? (
            <GlassButton
              className="compact-button"
              onClick={() => void saveLibrarySnapshot('manual')}
              disabled={libraryBusy || libraryStatus.permission !== 'granted'}
            >
              <Save size={14} /> 立即保存
            </GlassButton>
          ) : null}
        </div>
      </div>

      {advancedOpen ? (
        <div className="knowledge-advanced-actions">
          <div>
            <strong>高级工具</strong>
            <span>这些能力会批量写入知识库，默认收起，避免干扰主流程。</span>
          </div>
          <div>
            <GlassButton className="compact-button" onClick={syncSelectedNode} disabled={!selectedNode}>
              <RefreshCw size={14} /> 导入选中节点
            </GlassButton>
            <GlassButton className="compact-button" onClick={syncAllNodes}>
              <Database size={14} /> 导入全画布
            </GlassButton>
            <GlassButton className="compact-button" onClick={feedCanvasNodes} disabled={!nodes.length}>
              全画布投喂
            </GlassButton>
            <GlassButton className="compact-button" onClick={runDuplicateAudit} disabled={records.length < 2}>
              <Search size={14} /> 重复资料体检
            </GlassButton>
            <GlassButton className="compact-button" onClick={importTemplates}>
              <Star size={14} /> 工作流模板
            </GlassButton>
            <GlassButton className="compact-button" onClick={createAcceptanceFixture}>
              <FlaskConical size={14} /> 验收样例
            </GlassButton>
            <GlassButton className="compact-button" onClick={feedLatestAgentOutput} disabled={!latestAgentOutput && selectedFeedbackRecord?.type !== 'agent-output'}>
              Agent 输出回流
            </GlassButton>
            <GlassButton className="compact-button" onClick={feedLatestFeedback} disabled={!latestFeedback}>
              反馈回流
            </GlassButton>
            <GlassButton className="compact-button" onClick={() => setActiveSection('feedback')}>
              <ThumbsUp size={14} /> 结果反馈
            </GlassButton>
          </div>
        </div>
      ) : null}

      <div className={`knowledge-vector-status ${vectorStatus?.error ? 'is-error' : vectorStatus?.enabled ? 'is-ready' : ''}`}>
        <div>
          <strong>向量索引</strong>
          <span>
            {vectorLoading
              ? '正在重建索引...'
              : vectorStatus?.enabled
                ? `${vectorStatus.indexedRecords} 条知识 / ${vectorStatus.indexedChunks} 个分块${vectorStatus.model ? ` / ${knowledgeVectorModelLabel(vectorStatus.model)}` : ''}`
                : vectorStatus?.error ?? '尚未建立索引，Agent 会回退关键词检索。'}
          </span>
        </div>
        <GlassButton
          className="compact-button"
          onClick={() => void rebuildVectorIndex()}
          disabled={vectorLoading || !activeProvider}
          title="使用当前文本 Provider 的 Embedding Model 重建项目知识索引"
        >
          <RefreshCw size={14} /> {vectorLoading ? '重建中' : '重建索引'}
        </GlassButton>
      </div>

      <div className="knowledge-workbench">
        <nav className="knowledge-module-nav" aria-label="知识库模块">
          {sectionItems.map((item) => (
            <button
              key={item.id}
              type="button"
              className={activeSection === item.id ? 'is-active' : ''}
              onClick={() => setActiveSection(item.id)}
            >
              <span>
                <strong>{item.title}</strong>
                <small>{item.summary}</small>
              </span>
              {item.badge ? <em>{item.badge}</em> : null}
            </button>
          ))}
        </nav>

        <section className="knowledge-module-panel" aria-label={activeSectionItem.title}>
          <div className="knowledge-module-heading">
            <div>
              <strong>{activeSectionItem.title}</strong>
              <span>{activeSectionItem.summary}</span>
            </div>
            {activeSectionItem.badge ? <em>{activeSectionItem.badge}</em> : null}
          </div>

          {activeSection === 'feed' ? (
            <div className="knowledge-module-scroll knowledge-ingestion-box">
              <div className="knowledge-editor-row is-three">
                <select value={feedDomainId} onChange={(event) => setFeedDomainId(event.target.value as KnowledgeDomainId)}>
                  {knowledgeDomainAssignOptions.map((item) => (
                    <option key={item.value} value={item.value}>{item.label}</option>
                  ))}
                </select>
                <select value={feedCategoryId} onChange={(event) => selectFeedCategory(event.target.value as KnowledgeCategoryId)}>
                  {knowledgeCategoryOptions.map((item) => (
                    <option key={item.value} value={item.value}>{item.label}</option>
                  ))}
                </select>
                <select value={feedScope} onChange={(event) => setFeedScope(event.target.value as KnowledgeScope)}>
                  <option value="project">项目长期</option>
                  <option value="session">会话短期</option>
                </select>
              </div>
              <div
                className={`knowledge-file-upload ${fileDragActive ? 'is-dragging' : ''}`}
                onDragEnter={startFileDrag}
                onDragOver={moveFileDrag}
                onDragLeave={stopFileDrag}
                onDrop={dropKnowledgeFiles}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept=".txt,.md,.markdown,.json,.csv,text/plain,text/markdown,application/json,text/csv"
                  onChange={(event) => void importKnowledgeFiles(event)}
                />
                <div>
                  <FileText size={15} />
                  <span>
                    <strong>上传资料</strong>
                    <small>{fileImportSummary || (fileDragActive ? '松开即可批量上传这些资料。' : '支持拖拽多个 txt / md / json / csv，上传后自动入库；Embedding 可用时会自动更新向量索引。')}</small>
                  </span>
                </div>
                <GlassButton
                  className="compact-button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={fileImporting}
                >
                  <Upload size={14} /> {fileImporting ? '上传中' : '选择文件'}
                </GlassButton>
              </div>
              <textarea
                value={feedText}
                placeholder="每天把新设定、角色、分镜规则、Prompt、素材说明或 Agent 输出粘贴到这里。多段内容可用空行或 --- 分隔。"
                onChange={(event) => setFeedText(event.target.value)}
              />
              <input value={feedTags} placeholder="默认标签，逗号分隔" onChange={(event) => setFeedTags(event.target.value)} />
              <div className="knowledge-feed-actions">
                <GlassButton className="compact-button" variant="primary" onClick={() => analyzeFeed(false)} disabled={!feedText.trim()}>
                  <Search size={14} /> 分析投喂内容
                </GlassButton>
                <GlassButton className="compact-button" onClick={() => analyzeFeed(true)} disabled={!feedText.trim()}>
                  <RefreshCw size={14} /> 自动应用高置信度
                </GlassButton>
                <GlassButton className="compact-button" onClick={feedSelectedNode} disabled={!selectedNode}>
                  从选中节点投喂
                </GlassButton>
              </div>

              <div className="knowledge-feed-actions">
                <GlassButton className="compact-button" onClick={classifyVisibleKnowledgeRecords} disabled={classificationLoading || !records.length}>
                  <BrainCircuit size={14} /> {classificationLoading ? 'AI 分类中' : 'AI 自动分类'}
                </GlassButton>
                <GlassButton className="compact-button" onClick={classifyDefaultKnowledgeRecords} disabled={classificationLoading || !records.length}>
                  整理默认分类资料
                </GlassButton>
                {classificationLoading ? (
                  <GlassButton className="compact-button" onClick={stopKnowledgeAutoClassification}>
                    停止分类
                  </GlassButton>
                ) : null}
              </div>

              {classificationSummary || classificationSuggestions.length ? (
                <div className="knowledge-classification-panel">
                  <div className="knowledge-classification-header">
                    <div>
                      <strong>AI 分类整理</strong>
                      <span>{classificationSummary || `${classificationSuggestions.length} 条建议待确认`}</span>
                    </div>
                    {classificationLoading ? <RefreshCw className="is-spinning" size={14} /> : null}
                  </div>
                  {classificationProgress ? (
                    <div className="knowledge-classification-progress">
                      <div>
                        <span>
                          {classificationProgress.stopped ? '已停止' : classificationLoading ? '分析中' : '已完成'}
                          {' '}
                          {classificationProgress.current} / {classificationProgress.total}
                        </span>
                        <small>
                          自动应用 {classificationProgress.autoApplied} 条
                          {classificationProgress.pending ? ` / 待确认 ${classificationProgress.pending} 条` : ''}
                          {classificationProgress.failures ? ` / 失败 ${classificationProgress.failures} 条` : ''}
                          {classificationProgress.totalBatches && classificationProgress.totalBatches > 1 ? ` / 批次 ${classificationProgress.currentBatch ?? 0}/${classificationProgress.totalBatches}` : ''}
                        </small>
                      </div>
                      <div className={`knowledge-classification-progressbar ${classificationLoading ? 'is-active' : ''}`} aria-hidden="true">
                        <i style={{ width: `${Math.max(0, Math.min(100, (classificationProgress.current / Math.max(1, classificationProgress.total)) * 100))}%` }} />
                      </div>
                      {classificationProgress.currentTitle ? <p>{classificationProgress.currentTitle}</p> : null}
                    </div>
                  ) : null}
                  {classificationSuggestions.length ? (
                    <div className="knowledge-classification-list">
                      {classificationSuggestions.map((suggestion) => (
                        <article className="knowledge-classification-item" key={suggestion.recordId}>
                          <div>
                            <strong>{suggestion.title}</strong>
                            <small>
                              {domainOption(suggestion.domain).label} / {categoryOption(suggestion.category).label} / {typeLabel(suggestion.type)} / {(suggestion.confidence * 100).toFixed(0)}%
                            </small>
                            <p>{suggestion.reason}</p>
                          </div>
                          <div>
                            <button type="button" onClick={() => applyClassificationSuggestion(suggestion)}>应用建议</button>
                            <button type="button" onClick={() => skipClassificationSuggestion(suggestion)}>跳过</button>
                          </div>
                        </article>
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : null}

              {duplicateAuditSummary || duplicateGroups.length ? (
                <div className="knowledge-duplicate-panel">
                  <div className="knowledge-duplicate-header">
                    <div>
                      <strong>重复资料体检</strong>
                      <span>{duplicateAuditSummary || `${duplicateGroups.length} 组疑似重复资料待处理`}</span>
                    </div>
                    <button type="button" onClick={runDuplicateAudit}>重新扫描</button>
                  </div>
                  {duplicateGroups.length ? (
                    <div className="knowledge-duplicate-list">
                      {duplicateGroups.map((group) => {
                        const newest = newestKnowledgeRecord(group.records);
                        const oldest = oldestKnowledgeRecord(group.records);
                        return (
                          <article className="knowledge-duplicate-group" key={group.id}>
                            <div className="knowledge-duplicate-group__summary">
                              <div>
                                <strong>{group.records.length} 条相似资料</strong>
                                <small>最高相似度 {(group.bestScore * 100).toFixed(0)}% / {group.reason}</small>
                              </div>
                              <div>
                                <button type="button" onClick={() => mergeDuplicateGroup(group, newest?.id)} disabled={!newest}>合并到最新</button>
                                <button type="button" onClick={() => keepDuplicateRecord(group, newest, '保留最新')} disabled={!newest}>只保留最新</button>
                                <button type="button" onClick={() => keepDuplicateRecord(group, oldest, '保留最早')} disabled={!oldest}>只保留最早</button>
                                <button type="button" onClick={() => clearDuplicateGroup(group.id)}>忽略</button>
                              </div>
                            </div>
                            <div className="knowledge-duplicate-records">
                              {group.records.map((record) => (
                                <div className={record.id === newest?.id ? 'is-newest' : ''} key={record.id}>
                                  <strong>{record.title}</strong>
                                  <small>
                                    {typeLabel(record.type)} / 更新 {new Date(record.updatedAt).toLocaleString()}
                                    {record.metadata?.ingestCount ? ` / 投喂 ${record.metadata.ingestCount} 次` : ''}
                                  </small>
                                  <p>{knowledgePreview(record)}</p>
                                </div>
                              ))}
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              ) : null}

              {ingestionCandidates.length ? (
                <div className="knowledge-ingestion-queue">
                  <div className="knowledge-ingestion-queue-header">
                    <span>{ingestionCandidates.length} 条识别结果</span>
                    <div>
                      <button type="button" onClick={applyHighConfidenceCandidates}>应用高置信度</button>
                      <button type="button" onClick={applyAllCandidates}>确认全部建议</button>
                    </div>
                  </div>
                  {ingestionCandidates.map((candidate) => (
                    <article className={`knowledge-ingestion-item is-${candidate.decision}`} key={candidate.id}>
                      <div>
                        <span>{decisionLabels[candidate.decision]}</span>
                        <strong>{candidate.normalized.title}</strong>
                        <small>
                          {typeLabel(candidate.normalized.type)}
                          {' / '}
                          置信度 {(candidate.confidence * 100).toFixed(0)}%
                          {candidate.matches[0] ? ` / 命中：${candidate.matches[0].record.title}` : ''}
                        </small>
                      </div>
                      <p>{candidate.reason}</p>
                      <p>{candidate.normalized.summary}</p>
                      <div className="knowledge-ingestion-actions">
                        <button type="button" onClick={() => applyCandidate(candidate, 'create')}>新增</button>
                        <button type="button" onClick={() => applyCandidate(candidate, 'merge')} disabled={!candidate.matches.length}>合并</button>
                        <button type="button" onClick={() => applyCandidate(candidate, 'update')} disabled={!candidate.matches.length}>覆盖</button>
                        <button type="button" onClick={() => applyCandidate(candidate, 'skip')}>跳过</button>
                      </div>
                    </article>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}

          {activeSection === 'editor' ? (
            <div className="knowledge-module-scroll knowledge-editor">
              <div className="knowledge-editor-row">
                <select value={draftDomainId} onChange={(event) => setDraftDomainId(event.target.value as KnowledgeDomainId)}>
                  {knowledgeDomainAssignOptions.map((item) => (
                    <option key={item.value} value={item.value}>{item.label}</option>
                  ))}
                </select>
                <select
                  value={draftCategoryId}
                  onChange={(event) => {
                    const nextCategoryId = event.target.value as KnowledgeCategoryId;
                    setDraftCategoryId(nextCategoryId);
                    setDraft((value) => ({ ...value, type: categoryOption(nextCategoryId).defaultType }));
                  }}
                >
                  {knowledgeCategoryOptions.map((item) => (
                    <option key={item.value} value={item.value}>{item.label}</option>
                  ))}
                </select>
              </div>
              <div className="knowledge-editor-row">
                <select value={draft.type} onChange={(event) => setDraft((value) => ({ ...value, type: event.target.value as KnowledgeType }))}>
                  {knowledgeTypes.filter((item) => item.value !== 'all').map((item) => (
                    <option key={item.value} value={item.value}>{item.label}</option>
                  ))}
                </select>
                <select value={draft.scope} onChange={(event) => setDraft((value) => ({ ...value, scope: event.target.value as KnowledgeScope }))}>
                  <option value="project">项目长期</option>
                  <option value="session">会话短期</option>
                </select>
              </div>
              <input value={draft.title} placeholder="标题" onChange={(event) => setDraft((value) => ({ ...value, title: event.target.value }))} />
              <textarea
                value={draft.content}
                placeholder="知识内容、规则、角色设定、素材说明、Prompt 模板或记忆..."
                onChange={(event) => setDraft((value) => ({ ...value, content: event.target.value }))}
              />
              <div className="knowledge-editor-row">
                <input value={draft.tags.join(', ')} placeholder="标签" onChange={(event) => setDraft((value) => ({ ...value, tags: parseTags(event.target.value) }))} />
                <input value={draft.relatedNodeIds.join(', ')} placeholder="关联节点 ID" onChange={(event) => setDraft((value) => ({ ...value, relatedNodeIds: parseTags(event.target.value) }))} />
              </div>
              <input value={draft.summary} placeholder="摘要，可留空自动截取" onChange={(event) => setDraft((value) => ({ ...value, summary: event.target.value }))} />
              <div className="knowledge-editor-actions">
                <GlassButton className="compact-button" variant="primary" onClick={saveDraft} disabled={!draft.title.trim() || !draft.content.trim()}>
                  <Plus size={14} /> {editingId ? '保存修改' : '新增知识'}
                </GlassButton>
                {editingId ? <GlassButton className="compact-button" onClick={resetDraft}>取消编辑</GlassButton> : null}
              </div>
            </div>
          ) : null}

          {activeSection === 'feedback' ? (
            <div className="knowledge-module-scroll knowledge-feedback-box">
              <select value={feedbackTargetId} onChange={(event) => setFeedbackTargetId(event.target.value)}>
                <option value="">反馈对象：选中节点或选择 Agent 输出</option>
                {records.filter((record) => record.type === 'agent-output').map((record) => (
                  <option key={record.id} value={record.id}>{record.title}</option>
                ))}
              </select>
              <input value={feedbackNote} placeholder="反馈备注，可选" onChange={(event) => setFeedbackNote(event.target.value)} />
              <div>
                <button type="button" disabled={feedbackDisabled} onClick={() => saveFeedback('positive')}><ThumbsUp size={13} /> 满意</button>
                <button type="button" disabled={feedbackDisabled} onClick={() => saveFeedback('negative')}><ThumbsDown size={13} /> 不满意</button>
              </div>
            </div>
          ) : null}

          {activeSection === 'list' ? (
            <div className="knowledge-module-scroll knowledge-list">
              {visibleRecords.length === 0 ? <p className="muted-text">暂无匹配知识。</p> : null}
              {visibleRecords.map((record) => (
                <article className="knowledge-list-item" key={record.id}>
                  <div>
                    <span>{typeLabel(record.type)}</span>
                    <strong>{record.title}</strong>
                    <small>
                      {[
                        domainLabelFromRecord(record),
                        categoryLabelFromRecord(record),
                        visibleUserTags(record.tags).join(', ') || '无标签',
                        record.metadata?.scope,
                        record.metadata?.taskType,
                        new Date(record.updatedAt).toLocaleString(),
                      ].filter(Boolean).join(' / ')}
                    </small>
                  </div>
                  <p className="knowledge-list-preview">{knowledgePreview(record)}</p>
                  <div className="knowledge-list-actions">
                    <button type="button" onClick={() => editRecord(record)}>编辑</button>
                    <button type="button" onClick={() => { deleteKnowledge(record.id, projectId); bumpVersion(); }}>
                      <Trash2 size={13} /> 删除
                    </button>
                  </div>
                </article>
              ))}
            </div>
          ) : null}
        </section>
      </div>
    </GlassPanel>
  );
});
