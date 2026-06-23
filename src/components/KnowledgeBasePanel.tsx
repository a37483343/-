import { BookOpen, BrainCircuit, Database, Download, FileText, FolderOpen, Link, Plus, RefreshCw, Save, Search, Star, ThumbsDown, ThumbsUp, Trash2, Upload, X } from 'lucide-react';
import { memo, useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent, type PointerEvent } from 'react';
import {
  applyKnowledgeIngestionCandidate,
  applyKnowledgeClassificationSuggestion,
  bindObsidianVaultFolder,
  createKnowledgeItemFromFile,
  bindKnowledgeLibraryFolder,
  deleteKnowledge,
  ensureDefaultWorkflowTemplates,
  findDefaultClassifiedKnowledge,
  ingestKnowledgeBatch,
  isSupportedKnowledgeFile,
  knowledgeVectorModelLabel,
  listKnowledge,
  readObsidianVaultBindingStatus,
  readProjectKnowledgeVectorIndexStatus,
  saveKnowledgeSourceFiles,
  saveMemory,
  saveQualityFeedback,
  syncObsidianVaultToKnowledge,
  upsertKnowledge,
  visibleKnowledgeUserTags as visibleUserTags,
  type KnowledgeCategoryId,
  type KnowledgeClassificationSuggestion,
  type KnowledgeDomainFilterId,
  type KnowledgeDomainId,
  type KnowledgeDuplicateGroup,
  type KnowledgeFilterId,
  type KnowledgeIngestionCandidate,
  type KnowledgeIngestionDecision,
  type KnowledgeIngestionItem,
  type KnowledgeLibraryBindingStatus,
  type KnowledgeLibrarySaveResult,
  type KnowledgeRecord,
  type KnowledgeScope,
  type KnowledgeType,
  type KnowledgeVectorIndexStatus,
  type ObsidianVaultBindingStatus,
  type ObsidianVaultSyncOptions,
  type ObsidianVaultSyncResult,
} from '../knowledge/panel/knowledgePanelServices';
import {
  categoryFromRecord,
  categoryLabelFromRecord,
  categoryOption,
  createEmptyDraft,
  domainFromRecord,
  domainLabelFromRecord,
  domainOption,
  knowledgeCategoryOptions,
  knowledgeDomainAssignOptions,
  knowledgeDomainFilterOptions,
  knowledgeFilterOptions,
  knowledgePreview,
  knowledgeTypes,
  newestKnowledgeRecord,
  oldestKnowledgeRecord,
  parseTags,
  selectVisibleKnowledgeRecords,
  tagsWithBusinessMeta,
  typeLabel,
  type KnowledgeSectionId,
} from '../knowledge/panel/knowledgePanelModel';
import {
  buildDuplicateUploadNotice,
  createKnowledgeFeedItems,
  decisionLabels,
  shouldAutoApplyCandidate,
  summarizeIngestionResult,
} from '../knowledge/panel/knowledgePanelIngestion';
import {
  knowledgeClassifierProviderIssue,
  runKnowledgePanelClassification,
  type KnowledgeClassificationProgress,
} from '../knowledge/panel/knowledgePanelClassificationWorkflow';
import {
  buildKnowledgeLibraryStatusText,
  duplicateGroupsSummary,
  exportKnowledgePanelJson,
  importKnowledgePanelJson,
  keepKnowledgeDuplicateWorkflow,
  mergeKnowledgeDuplicateWorkflow,
  readKnowledgePanelLibraryStatus,
  refreshKnowledgePanelVectorIndex,
  runKnowledgeDuplicateAuditWorkflow,
  saveKnowledgePanelLibrarySnapshot,
  syncCanvasGraphKnowledge,
  syncSelectedCanvasNodeToKnowledge,
  vectorIndexToastDetail,
  vectorIndexToastTitle,
  vectorIndexToastTone,
} from '../knowledge/panel/knowledgePanelWorkflows';
import { useApiStore } from '../store/apiStore';
import { useToastStore } from '../store/toastStore';
import type { CanvasEdgeData, CanvasNodeData, CanvasPoint } from '../types';
import { readStorage, writeStorage } from '../utils/storage';
import { GlassButton } from './ui/GlassButton';
import { GlassPanel } from './ui/GlassPanel';
import { useCanvasRenderDiagnostics } from '../canvas/hooks/useCanvasRenderDiagnostics';

const KNOWLEDGE_PANEL_POSITION_KEY = 'dark-ai-knowledge-panel-screen-position-v1';
const OBSIDIAN_SYNC_OPTIONS_KEY = 'dark-ai-obsidian-sync-options-v1';
const OBSIDIAN_SYNC_HISTORY_KEY = 'dark-ai-obsidian-sync-history-v1';
const OBSIDIAN_AUTO_SYNC_KEY = 'dark-ai-obsidian-auto-sync-v1';
const OBSIDIAN_SYNC_HISTORY_LIMIT = 8;
const OBSIDIAN_AUTO_SYNC_INTERVAL_OPTIONS = [15, 30, 60] as const;

interface ObsidianAutoSyncSettings {
  enabled: boolean;
  intervalMinutes: number;
}

interface ObsidianSyncHistoryEntry {
  id: string;
  mode: 'manual' | 'auto';
  syncedAt: string;
  vaultName?: string;
  scannedFiles: number;
  skippedFiles: number;
  importedBlocks: number;
  createdRecords: number;
  updatedRecords: number;
  deletedRecords: number;
  unchangedRecords: number;
  error?: string;
}

interface KnowledgeBasePanelProps {
  projectId?: string;
  nodes: CanvasNodeData[];
  edges: CanvasEdgeData[];
  selectedNode?: CanvasNodeData;
  initialPosition: CanvasPoint;
  onClose: () => void;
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

function obsidianSyncOptionsKey(projectId?: string) {
  return projectId ? `${OBSIDIAN_SYNC_OPTIONS_KEY}:${projectId}` : OBSIDIAN_SYNC_OPTIONS_KEY;
}

function obsidianSyncHistoryKey(projectId?: string) {
  return projectId ? `${OBSIDIAN_SYNC_HISTORY_KEY}:${projectId}` : OBSIDIAN_SYNC_HISTORY_KEY;
}

function obsidianAutoSyncKey(projectId?: string) {
  return projectId ? `${OBSIDIAN_AUTO_SYNC_KEY}:${projectId}` : OBSIDIAN_AUTO_SYNC_KEY;
}

function readObsidianAutoSync(projectId?: string): ObsidianAutoSyncSettings {
  const stored = readStorage<Partial<ObsidianAutoSyncSettings>>(obsidianAutoSyncKey(projectId), {
    enabled: false,
    intervalMinutes: 30,
  });
  const intervalMinutes = Number(stored.intervalMinutes);
  return {
    enabled: stored.enabled === true,
    intervalMinutes: OBSIDIAN_AUTO_SYNC_INTERVAL_OPTIONS.includes(intervalMinutes as typeof OBSIDIAN_AUTO_SYNC_INTERVAL_OPTIONS[number])
      ? intervalMinutes
      : 30,
  };
}

function obsidianSyncChangeCount(result: ObsidianVaultSyncResult) {
  return result.createdRecords + result.updatedRecords + result.deletedRecords;
}

function obsidianSyncHistoryEntry(result: ObsidianVaultSyncResult, mode: 'manual' | 'auto'): ObsidianSyncHistoryEntry {
  return {
    id: `${mode}-${result.syncedAt}-${Math.random().toString(36).slice(2, 8)}`,
    mode,
    syncedAt: result.syncedAt,
    vaultName: result.vaultName ?? result.status.vaultName,
    scannedFiles: result.scannedFiles,
    skippedFiles: result.skippedFiles,
    importedBlocks: result.importedBlocks,
    createdRecords: result.createdRecords,
    updatedRecords: result.updatedRecords,
    deletedRecords: result.deletedRecords,
    unchangedRecords: result.unchangedRecords,
    error: result.error,
  };
}

function parseCsvList(value: string) {
  return value
    .split(/[,，\n]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function listInputValue(value?: string[]) {
  return (value ?? []).join(', ');
}

function obsidianSourceLabel(record: KnowledgeRecord) {
  if (record.metadata?.source !== 'obsidian') {
    return undefined;
  }
  return [
    record.metadata.vaultName ? `Obsidian:${record.metadata.vaultName}` : 'Obsidian',
    record.metadata.sourcePath,
    record.metadata.headingPath?.length ? `#${record.metadata.headingPath.join(' / ')}` : '',
  ].filter(Boolean).join(' ');
}

export const KnowledgeBasePanel = memo(function KnowledgeBasePanel({
  projectId,
  nodes,
  edges,
  selectedNode,
  initialPosition,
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
  const [obsidianStatus, setObsidianStatus] = useState<ObsidianVaultBindingStatus>();
  const [obsidianSyncResult, setObsidianSyncResult] = useState<ObsidianVaultSyncResult>();
  const [obsidianPreviewResult, setObsidianPreviewResult] = useState<ObsidianVaultSyncResult>();
  const [obsidianSyncHistory, setObsidianSyncHistory] = useState<ObsidianSyncHistoryEntry[]>(() => readStorage(obsidianSyncHistoryKey(projectId), []));
  const [obsidianAutoSync, setObsidianAutoSync] = useState<ObsidianAutoSyncSettings>(() => readObsidianAutoSync(projectId));
  const [obsidianBusy, setObsidianBusy] = useState(false);
  const [obsidianOptions, setObsidianOptions] = useState<ObsidianVaultSyncOptions>(() => readStorage(obsidianSyncOptionsKey(projectId), {
    includeFolders: [],
    excludeFolders: ['.obsidian', 'Templates', 'Archive', 'attachments', 'assets'],
    requiredTags: [],
    excludedTags: [],
  }));
  const [activeSection, setActiveSection] = useState<KnowledgeSectionId>('list');
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [panelPosition, setPanelPosition] = useState(() => readPanelPosition(projectId, initialPosition));
  const [isDraggingPanel, setIsDraggingPanel] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const knowledgeImportInputRef = useRef<HTMLInputElement>(null);
  const autoSaveTimerRef = useRef<number | undefined>(undefined);
  const autoSaveReadyRef = useRef(false);
  const obsidianSyncRunningRef = useRef(false);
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
    const status = await readKnowledgePanelLibraryStatus(projectId);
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
    void readKnowledgePanelLibraryStatus(projectId)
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
      void saveKnowledgePanelLibrarySnapshot(projectId).then(({ result }) => {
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
    let active = true;
    setObsidianSyncResult(undefined);
    setObsidianPreviewResult(undefined);
    setObsidianSyncHistory(readStorage(obsidianSyncHistoryKey(projectId), []));
    setObsidianAutoSync(readObsidianAutoSync(projectId));
    setObsidianOptions(readStorage(obsidianSyncOptionsKey(projectId), {
      includeFolders: [],
      excludeFolders: ['.obsidian', 'Templates', 'Archive', 'attachments', 'assets'],
      requiredTags: [],
      excludedTags: [],
    }));
    void readObsidianVaultBindingStatus(projectId)
      .then((status) => {
        if (active) {
          setObsidianStatus(status);
        }
      })
      .catch((error) => {
        if (active) {
          setObsidianStatus({
            supported: true,
            bound: false,
            error: error instanceof Error ? error.message : 'Unable to read Obsidian vault binding.',
          });
        }
      });
    return () => {
      active = false;
    };
  }, [projectId]);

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
      id: 'obsidian',
      title: 'Obsidian',
      summary: obsidianStatus?.bound
        ? `${obsidianStatus.vaultName ?? obsidianStatus.directoryName ?? 'Vault'} / ${obsidianRecordCount} 条`
        : '绑定 vault 后同步 Markdown 笔记',
      badge: obsidianRecordCount || undefined,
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
    item.id === 'obsidian' ||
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
    if (syncSelectedCanvasNodeToKnowledge(projectId, selectedNode)) {
      bumpVersion();
    }
  }

  function syncAllNodes() {
    syncCanvasGraphKnowledge(projectId, nodes, edges);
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
    return createKnowledgeFeedItems({
      text: feedText,
      type: feedType,
      scope: feedScope,
      tags: feedDefaultTags(),
    });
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
      const status = await refreshKnowledgePanelVectorIndex(projectId, activeProvider);
      setVectorStatus(status);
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

  async function saveLibrarySnapshot(mode: 'auto' | 'manual' = 'manual') {
    setLibraryBusy(true);
    try {
      const { result, status } = await saveKnowledgePanelLibrarySnapshot(projectId);
      setLibrarySaveResult(result);
      setLibraryStatus(status);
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
      const count = exportKnowledgePanelJson(projectId);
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

  function updateObsidianOptions(patch: Partial<ObsidianVaultSyncOptions>) {
    setObsidianOptions((current) => {
      const next = { ...current, ...patch };
      writeStorage(obsidianSyncOptionsKey(projectId), next);
      return next;
    });
    setObsidianPreviewResult(undefined);
  }

  function updateObsidianAutoSync(patch: Partial<ObsidianAutoSyncSettings>) {
    setObsidianAutoSync((current) => {
      const intervalMinutes = patch.intervalMinutes ?? current.intervalMinutes;
      const next = {
        enabled: patch.enabled ?? current.enabled,
        intervalMinutes: OBSIDIAN_AUTO_SYNC_INTERVAL_OPTIONS.includes(intervalMinutes as typeof OBSIDIAN_AUTO_SYNC_INTERVAL_OPTIONS[number])
          ? intervalMinutes
          : current.intervalMinutes,
      };
      writeStorage(obsidianAutoSyncKey(projectId), next);
      return next;
    });
  }

  function recordObsidianSyncHistory(result: ObsidianVaultSyncResult, mode: 'manual' | 'auto') {
    setObsidianSyncHistory((current) => {
      const next = [
        obsidianSyncHistoryEntry(result, mode),
        ...current,
      ].slice(0, OBSIDIAN_SYNC_HISTORY_LIMIT);
      writeStorage(obsidianSyncHistoryKey(projectId), next);
      return next;
    });
  }

  async function bindObsidianVault() {
    setObsidianBusy(true);
    try {
      const status = await bindObsidianVaultFolder(projectId);
      setObsidianStatus(status);
      setActiveSection('obsidian');
      pushToast({
        tone: 'success',
        title: 'Obsidian vault 已绑定',
        detail: `已绑定 ${status.vaultName ?? status.directoryName ?? 'vault'}，可以开始同步 Markdown 笔记。`,
      });
    } catch (error) {
      const isAbort = error instanceof DOMException && error.name === 'AbortError';
      pushToast({
        tone: isAbort ? 'info' : 'error',
        title: isAbort ? '已取消绑定' : 'Obsidian vault 绑定失败',
        detail: isAbort ? '没有选择 vault 文件夹。' : error instanceof Error ? error.message : '无法绑定 Obsidian vault。',
      });
    } finally {
      setObsidianBusy(false);
    }
  }

  async function previewObsidianVaultSync() {
    if (obsidianSyncRunningRef.current) {
      return;
    }
    obsidianSyncRunningRef.current = true;
    setObsidianBusy(true);
    try {
      const result = await syncObsidianVaultToKnowledge(projectId, {
        ...obsidianOptions,
        dryRun: true,
      });
      setObsidianStatus(result.status);
      setObsidianPreviewResult(result);
      if (result.error) {
        pushToast({ tone: 'error', title: 'Obsidian 预检失败', detail: result.error });
        return;
      }
      pushToast({
        tone: 'info',
        title: 'Obsidian 预检完成',
        detail: `将扫描 ${result.scannedFiles} 个文件，预计新增 ${result.createdRecords}、更新 ${result.updatedRecords}、删除 ${result.deletedRecords}。`,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Obsidian vault 预检失败。';
      pushToast({ tone: 'error', title: 'Obsidian 预检失败', detail: message });
    } finally {
      obsidianSyncRunningRef.current = false;
      setObsidianBusy(false);
    }
  }

  async function syncObsidianVault(mode: 'manual' | 'auto' = 'manual') {
    if (obsidianSyncRunningRef.current) {
      return;
    }
    obsidianSyncRunningRef.current = true;
    setObsidianBusy(true);
    try {
      const result = await syncObsidianVaultToKnowledge(projectId, obsidianOptions);
      setObsidianStatus(result.status);
      setObsidianSyncResult(result);
      setObsidianPreviewResult(undefined);
      recordObsidianSyncHistory(result, mode);
      if (result.error) {
        pushToast({ tone: 'error', title: mode === 'auto' ? 'Obsidian 自动同步失败' : 'Obsidian 同步失败', detail: result.error });
        return;
      }
      bumpVersion();
      let vectorDetail = '未配置 Embedding 时会使用关键词检索。';
      if (activeProvider && (result.createdRecords || result.updatedRecords || result.deletedRecords)) {
        const status = await refreshVectorIndex();
        vectorDetail = status?.enabled
          ? `向量索引已更新：${status.indexedRecords} 条知识 / ${status.indexedChunks} 个分块。`
          : `向量索引未建立：${status?.error ?? '当前使用关键词检索。'}`;
      }
      pushToast({
        tone: mode === 'auto' && obsidianSyncChangeCount(result) === 0 ? 'info' : 'success',
        title: mode === 'auto' ? 'Obsidian 自动同步完成' : 'Obsidian 同步完成',
        detail: `扫描 ${result.scannedFiles} 个文件，入库 ${result.importedBlocks} 个知识块，新增 ${result.createdRecords}，更新 ${result.updatedRecords}，删除 ${result.deletedRecords}。${vectorDetail}`,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Obsidian vault 同步失败。';
      pushToast({ tone: 'error', title: mode === 'auto' ? 'Obsidian 自动同步失败' : 'Obsidian 同步失败', detail: message });
    } finally {
      obsidianSyncRunningRef.current = false;
      setObsidianBusy(false);
    }
  }

  useEffect(() => {
    if (!obsidianAutoSync.enabled || !obsidianStatus?.bound || obsidianStatus.permission !== 'granted') {
      return undefined;
    }
    const intervalMs = obsidianAutoSync.intervalMinutes * 60_000;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'hidden') {
        return;
      }
      void syncObsidianVault('auto');
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [
    activeProvider?.id,
    obsidianAutoSync.enabled,
    obsidianAutoSync.intervalMinutes,
    obsidianOptions,
    obsidianStatus?.bound,
    obsidianStatus?.permission,
    projectId,
  ]);

  async function importKnowledgeJson(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) {
      return;
    }

    setLibraryBusy(true);
    try {
      const count = await importKnowledgePanelJson(file, projectId);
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
        bumpVersion();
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

  function runDuplicateAudit() {
    setActiveSection('feed');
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
      bumpVersion();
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
    bumpVersion();
    refreshVectorIndexIfAvailable();
    pushToast({ tone: 'success', title: `已${label}`, detail: `保留《${record.title}》，移除 ${removedCount} 条重复资料。` });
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

  async function rebuildVectorIndex() {
    const status = await refreshVectorIndex();
    if (!status) {
      return;
    }
    pushToast({
      tone: vectorIndexToastTone(status),
      title: vectorIndexToastTitle(status),
      detail: vectorIndexToastDetail(status),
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
      data-testid="knowledge-panel"
      data-canvas-surface="knowledge-panel"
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
        <button className="icon-button" data-testid="knowledge-panel-close" type="button" title="关闭知识库" onClick={onClose}>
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
        <GlassButton className="compact-button" data-testid="knowledge-panel-open-feed" variant="primary" onClick={() => setActiveSection('feed')}>
          <Upload size={14} /> 上传 / 粘贴资料
        </GlassButton>
        <GlassButton className="compact-button" data-testid="knowledge-panel-open-list" onClick={() => setActiveSection('list')}>
          <Search size={14} /> 查看资料
        </GlassButton>
        <GlassButton className="compact-button" data-testid="knowledge-panel-seed-selected" onClick={seedFromSelectedNode} disabled={!selectedNode}>
          <Plus size={14} /> 从选中节点新建
        </GlassButton>
        <GlassButton className="compact-button" data-testid="knowledge-panel-advanced-toggle" onClick={() => setAdvancedOpen((value) => !value)}>
          <Database size={14} /> {advancedOpen ? '收起高级' : '高级工具'}
        </GlassButton>
      </div>

      <div className={`knowledge-library-status ${libraryStatus?.bound ? 'is-ready' : ''} ${libraryStatus?.error || librarySaveResult?.status === 'error' ? 'is-error' : ''}`}>
        <div>
          <strong>项目资料库</strong>
          <span>{buildKnowledgeLibraryStatusText(libraryStatus, librarySaveResult)}</span>
        </div>
        <div className="knowledge-library-actions">
          <GlassButton
            className="compact-button"
            data-testid="knowledge-panel-bind-folder"
            onClick={() => void bindLibraryFolder()}
            disabled={libraryBusy || libraryStatus?.supported === false}
          >
            <FolderOpen size={14} /> {libraryStatus?.bound ? '重新绑定' : '绑定文件夹'}
          </GlassButton>
          <GlassButton className="compact-button" data-testid="knowledge-panel-export-json" onClick={exportKnowledgeJson} disabled={libraryBusy}>
            <Download size={14} /> 导出 JSON
          </GlassButton>
          <GlassButton className="compact-button" data-testid="knowledge-panel-import-json" onClick={() => knowledgeImportInputRef.current?.click()} disabled={libraryBusy}>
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
            <GlassButton className="compact-button" data-testid="knowledge-panel-sync-selected" onClick={syncSelectedNode} disabled={!selectedNode}>
              <RefreshCw size={14} /> 导入选中节点
            </GlassButton>
            <GlassButton className="compact-button" data-testid="knowledge-panel-sync-all" onClick={syncAllNodes}>
              <Database size={14} /> 导入全画布
            </GlassButton>
            <GlassButton className="compact-button" data-testid="knowledge-panel-feed-canvas" onClick={feedCanvasNodes} disabled={!nodes.length}>
              全画布投喂
            </GlassButton>
            <GlassButton className="compact-button" data-testid="knowledge-panel-duplicate-audit" onClick={runDuplicateAudit} disabled={records.length < 2}>
              <Search size={14} /> 重复资料体检
            </GlassButton>
            <GlassButton className="compact-button" onClick={importTemplates}>
              <Star size={14} /> 工作流模板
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
          data-testid="knowledge-panel-vector-rebuild"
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
                <GlassButton className="compact-button" data-testid="knowledge-panel-classify-visible" onClick={classifyVisibleKnowledgeRecords} disabled={classificationLoading || !records.length}>
                  <BrainCircuit size={14} /> {classificationLoading ? 'AI 分类中' : 'AI 自动分类'}
                </GlassButton>
                <GlassButton className="compact-button" data-testid="knowledge-panel-classify-default" onClick={classifyDefaultKnowledgeRecords} disabled={classificationLoading || !records.length}>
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

          {activeSection === 'obsidian' ? (
            <div className="knowledge-module-scroll knowledge-ingestion-box">
              <div className={`knowledge-file-upload ${obsidianStatus?.bound ? 'is-dragging' : ''}`}>
                <div>
                  <Link size={15} />
                  <span>
                    <strong>{obsidianStatus?.bound ? obsidianStatus.vaultName ?? obsidianStatus.directoryName ?? 'Obsidian vault' : '绑定 Obsidian vault'}</strong>
                    <small>
                      {obsidianStatus?.bound
                        ? `权限：${obsidianStatus.permission ?? 'unknown'} / 已同步 ${obsidianRecordCount} 个知识块`
                        : obsidianStatus?.error ?? '选择一个 Obsidian vault 文件夹，将 Markdown 笔记同步进当前项目知识库。'}
                    </small>
                  </span>
                </div>
                <GlassButton className="compact-button" onClick={() => void bindObsidianVault()} disabled={obsidianBusy}>
                  <FolderOpen size={14} /> {obsidianStatus?.bound ? '重新绑定' : '绑定 vault'}
                </GlassButton>
              </div>

              <div className="knowledge-obsidian-automation">
                <label className={`knowledge-obsidian-toggle ${obsidianAutoSync.enabled ? 'is-enabled' : ''}`}>
                  <input
                    type="checkbox"
                    checked={obsidianAutoSync.enabled}
                    disabled={!obsidianStatus?.bound || obsidianBusy}
                    onChange={(event) => updateObsidianAutoSync({ enabled: event.target.checked })}
                  />
                  <span>
                    <strong>自动同步</strong>
                    <small>保持 vault 与项目知识库同步</small>
                  </span>
                </label>
                <label className="knowledge-obsidian-interval">
                  <span>间隔</span>
                  <select
                    value={obsidianAutoSync.intervalMinutes}
                    disabled={!obsidianAutoSync.enabled || obsidianBusy}
                    onChange={(event) => updateObsidianAutoSync({ intervalMinutes: Number(event.target.value) })}
                  >
                    {OBSIDIAN_AUTO_SYNC_INTERVAL_OPTIONS.map((minutes) => (
                      <option key={minutes} value={minutes}>{minutes} 分钟</option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="knowledge-editor-row">
                <input
                  value={listInputValue(obsidianOptions.includeFolders)}
                  placeholder="包含文件夹，留空表示全库，例如 Projects, Notes"
                  onChange={(event) => updateObsidianOptions({ includeFolders: parseCsvList(event.target.value) })}
                />
                <input
                  value={listInputValue(obsidianOptions.excludeFolders)}
                  placeholder="排除文件夹，例如 .obsidian, Templates, Archive"
                  onChange={(event) => updateObsidianOptions({ excludeFolders: parseCsvList(event.target.value) })}
                />
              </div>
              <div className="knowledge-editor-row">
                <input
                  value={listInputValue(obsidianOptions.requiredTags)}
                  placeholder="只同步这些标签，留空表示不限，例如 canvas, 项目知识"
                  onChange={(event) => updateObsidianOptions({ requiredTags: parseCsvList(event.target.value) })}
                />
                <input
                  value={listInputValue(obsidianOptions.excludedTags)}
                  placeholder="排除标签，例如 daily, private"
                  onChange={(event) => updateObsidianOptions({ excludedTags: parseCsvList(event.target.value) })}
                />
              </div>

              <div className="knowledge-feed-actions">
                <GlassButton className="compact-button" onClick={() => void previewObsidianVaultSync()} disabled={obsidianBusy || !obsidianStatus?.bound}>
                  <Search size={14} /> {obsidianBusy ? '预检中' : '预检'}
                </GlassButton>
                <GlassButton className="compact-button" variant="primary" onClick={() => void syncObsidianVault()} disabled={obsidianBusy || !obsidianStatus?.bound}>
                  <RefreshCw size={14} /> {obsidianBusy ? '同步中' : '同步到项目知识库'}
                </GlassButton>
                <GlassButton className="compact-button" onClick={() => { setFilterId('all'); setActiveSection('list'); }}>
                  <BookOpen size={14} /> 查看知识列表
                </GlassButton>
              </div>

              {obsidianPreviewResult ? (
                <div className={`knowledge-classification-panel ${obsidianPreviewResult.error ? 'is-error' : 'is-ready'}`}>
                  <div className="knowledge-classification-header">
                    <div>
                      <strong>预检结果</strong>
                      <span>
                        {obsidianPreviewResult.dryRun ? '仅扫描，不写入知识库。' : '已计算变更。'}
                        {' '}
                        扫描 {obsidianPreviewResult.scannedFiles} 个文件 / 入库 {obsidianPreviewResult.importedBlocks} 个知识块 / 跳过 {obsidianPreviewResult.skippedFiles} 项
                      </span>
                    </div>
                    <Search size={14} />
                  </div>
                  <p>
                    预计新增 {obsidianPreviewResult.createdRecords}，更新 {obsidianPreviewResult.updatedRecords}，
                    删除 {obsidianPreviewResult.deletedRecords}，未变化 {obsidianPreviewResult.unchangedRecords}。
                  </p>
                  {obsidianPreviewResult.error ? <p>{obsidianPreviewResult.error}</p> : null}
                </div>
              ) : null}

              {obsidianSyncResult ? (
                <div className="knowledge-classification-panel">
                  <div className="knowledge-classification-header">
                    <div>
                      <strong>最近同步</strong>
                      <span>
                        扫描 {obsidianSyncResult.scannedFiles} 个文件 / 入库 {obsidianSyncResult.importedBlocks} 个知识块 / 跳过 {obsidianSyncResult.skippedFiles} 项
                      </span>
                    </div>
                    {obsidianBusy ? <RefreshCw className="is-spinning" size={14} /> : null}
                  </div>
                  <p>
                    新增 {obsidianSyncResult.createdRecords}，更新 {obsidianSyncResult.updatedRecords}，
                    删除 {obsidianSyncResult.deletedRecords}，未变化 {obsidianSyncResult.unchangedRecords}。
                  </p>
                  {obsidianSyncResult.error ? <p>{obsidianSyncResult.error}</p> : null}
                </div>
              ) : null}

              {obsidianSyncHistory.length ? (
                <div className="knowledge-sync-history">
                  <div className="knowledge-duplicate-header">
                    <div>
                      <strong>同步历史</strong>
                      <span>保留最近 {OBSIDIAN_SYNC_HISTORY_LIMIT} 次结果</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setObsidianSyncHistory([]);
                        writeStorage(obsidianSyncHistoryKey(projectId), []);
                      }}
                    >
                      清空历史
                    </button>
                  </div>
                  <div className="knowledge-sync-history-list">
                    {obsidianSyncHistory.map((entry) => (
                      <article className={`knowledge-sync-history-item ${entry.error ? 'is-error' : ''}`} key={entry.id}>
                        <div>
                          <strong>{entry.mode === 'auto' ? '自动同步' : '手动同步'}</strong>
                          <small>{new Date(entry.syncedAt).toLocaleString()}</small>
                        </div>
                        <p>
                          {entry.vaultName ?? 'Obsidian vault'} / 扫描 {entry.scannedFiles} / 变更 {entry.createdRecords + entry.updatedRecords + entry.deletedRecords} /
                          预估 {entry.importedBlocks} 块
                        </p>
                        <small>
                          新增 {entry.createdRecords}，更新 {entry.updatedRecords}，删除 {entry.deletedRecords}，未变化 {entry.unchangedRecords}。
                        </small>
                        {entry.error ? <em>{entry.error}</em> : null}
                      </article>
                    ))}
                  </div>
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
                        obsidianSourceLabel(record),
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
