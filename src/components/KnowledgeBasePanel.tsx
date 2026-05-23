import { BookOpen, Database, FileText, FlaskConical, Plus, RefreshCw, Search, Star, ThumbsDown, ThumbsUp, Trash2, Upload, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type PointerEvent } from 'react';
import { syncCanvasGraphToKnowledge, syncCanvasNodeToKnowledge } from '../knowledge-base/canvasKnowledgeSync';
import {
  applyKnowledgeIngestionCandidate,
  ingestKnowledgeBatch,
  splitIngestionText,
} from '../knowledge-base/knowledgeIngestion';
import { createKnowledgeItemFromFile, isSupportedKnowledgeFile } from '../knowledge-base/knowledgeFileImport';
import { deleteKnowledge, listKnowledge, upsertKnowledge } from '../knowledge-base/knowledgeStore';
import { searchKnowledge } from '../knowledge-base/knowledgeSearch';
import {
  getEmbeddingProviderIssue,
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

const ingestionTypes: Array<{ value: KnowledgeType; label: string }> = [
  { value: 'project-context', label: '项目上下文' },
  { value: 'project-memory', label: '项目记忆' },
  { value: 'session-memory', label: '会话记忆' },
  { value: 'role', label: '角色设定' },
  { value: 'storyboard-rule', label: '分镜规则' },
  { value: 'prompt-template', label: 'Prompt 模板' },
  { value: 'asset-info', label: '素材信息' },
  { value: 'agent-output', label: 'Agent 输出' },
  { value: 'quality-feedback', label: '质量反馈' },
  { value: 'custom', label: '自动/自定义' },
];

const decisionLabels: Record<KnowledgeIngestionDecision, string> = {
  create: '新知识',
  merge: '建议合并',
  update: '已存在',
  skip: '跳过',
  'needs-review': '待确认',
};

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

export function KnowledgeBasePanel({
  projectId,
  nodes,
  edges,
  selectedNode,
  initialPosition,
  onCreateAcceptanceFixture,
  onClose,
}: KnowledgeBasePanelProps) {
  const [version, setVersion] = useState(0);
  const [keyword, setKeyword] = useState('');
  const [tagInput, setTagInput] = useState('');
  const [type, setType] = useState<KnowledgeType | 'all'>('all');
  const [editingId, setEditingId] = useState<string | undefined>();
  const [draft, setDraft] = useState(createEmptyDraft);
  const [feedbackTargetId, setFeedbackTargetId] = useState('');
  const [feedbackNote, setFeedbackNote] = useState('');
  const [feedText, setFeedText] = useState('');
  const [feedTags, setFeedTags] = useState('');
  const [feedType, setFeedType] = useState<KnowledgeType>('project-context');
  const [feedScope, setFeedScope] = useState<KnowledgeScope>('project');
  const [ingestionCandidates, setIngestionCandidates] = useState<KnowledgeIngestionCandidate[]>([]);
  const [vectorStatus, setVectorStatus] = useState<KnowledgeVectorIndexStatus>();
  const [vectorLoading, setVectorLoading] = useState(false);
  const [fileImporting, setFileImporting] = useState(false);
  const [fileImportSummary, setFileImportSummary] = useState('');
  const [activeSection, setActiveSection] = useState<KnowledgeSectionId>('list');
  const [panelPosition, setPanelPosition] = useState(() => readPanelPosition(projectId, initialPosition));
  const [isDraggingPanel, setIsDraggingPanel] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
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

  useEffect(() => {
    function refresh() {
      setVersion((value) => value + 1);
    }
    window.addEventListener('knowledge-base:changed', refresh);
    return () => window.removeEventListener('knowledge-base:changed', refresh);
  }, []);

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
    const filtered = searchKnowledge({
      projectId,
      keyword,
      tags: parseTags(tagInput),
      type,
      limit: 80,
    }).map((result) => result.record);
    return keyword.trim() || tagInput.trim() || type !== 'all' ? filtered : records;
  }, [projectId, keyword, tagInput, type, version, records]);
  const selectedFeedbackRecord = records.find((record) => record.id === feedbackTargetId);
  const feedbackDisabled = !selectedFeedbackRecord && !selectedNode;
  const latestAgentOutput = records.find((record) => record.type === 'agent-output');
  const latestFeedback = records.find((record) => record.type === 'quality-feedback');
  const sectionItems: Array<{ id: KnowledgeSectionId; title: string; summary: string; badge?: number }> = [
    {
      id: 'list',
      title: '知识列表',
      summary: `${visibleRecords.length} 条匹配 / ${records.length} 条总知识`,
      badge: visibleRecords.length,
    },
    {
      id: 'feed',
      title: '投喂知识',
      summary: ingestionCandidates.length
        ? `${ingestionCandidates.length} 条识别结果待处理`
        : feedText.trim()
          ? '已有待分析内容'
          : '粘贴新设定、Prompt、素材或 Agent 输出',
      badge: ingestionCandidates.length || undefined,
    },
    {
      id: 'editor',
      title: '新增 / 编辑',
      summary: editingId
        ? '正在编辑已有知识'
        : draft.title.trim() || draft.content.trim()
          ? '草稿待保存'
          : '手动补充结构化知识',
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
  const activeSectionItem = sectionItems.find((item) => item.id === activeSection) ?? sectionItems[0];

  function bumpVersion() {
    setVersion((value) => value + 1);
  }

  function resetDraft() {
    setEditingId(undefined);
    setDraft(createEmptyDraft());
  }

  function editRecord(record: KnowledgeRecord) {
    setEditingId(record.id);
    setDraft({
      type: record.type,
      scope: record.metadata?.scope ?? 'project',
      title: record.title,
      content: record.content,
      tags: record.tags,
      summary: record.summary,
      relatedNodeIds: record.relatedNodeIds,
    });
    setActiveSection('editor');
  }

  function saveDraft() {
    if (!draft.title.trim() || !draft.content.trim()) {
      return;
    }
    if (draft.type === 'project-memory' || draft.type === 'session-memory') {
      saveMemory(projectId, {
        id: editingId,
        title: draft.title,
        content: draft.content,
        scope: draft.type === 'project-memory' ? 'project' : 'session',
        tags: draft.tags,
        summary: draft.summary,
        relatedNodeIds: draft.relatedNodeIds,
      });
    } else {
      upsertKnowledge({
        id: editingId,
        type: draft.type,
        title: draft.title,
        content: draft.content,
        tags: draft.tags,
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

  function createFeedItems(): KnowledgeIngestionItem[] {
    return splitIngestionText(feedText).map((content) => ({
      content,
      type: feedType === 'custom' ? undefined : feedType,
      tags: parseTags(feedTags),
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
      defaultType: feedType === 'custom' ? 'project-context' : feedType,
      defaultScope: feedScope,
      defaultTags: parseTags(feedTags),
      source: 'ingestion',
      autoApply,
    });
    setIngestionCandidates(autoApply
      ? result.candidates.filter((candidate) => (
        candidate.decision === 'needs-review' || candidate.confidence < 0.85
      ))
      : result.candidates);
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
    if (activeProvider && !getEmbeddingProviderIssue(activeProvider)) {
      void refreshVectorIndex();
    }
  }

  async function importKnowledgeFiles(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = '';
    if (!files.length) {
      return;
    }

    setActiveSection('feed');
    setFileImporting(true);
    setFileImportSummary(`正在读取 ${files.length} 个文件...`);

    try {
      const defaultType = feedType === 'custom' ? 'project-context' : feedType;
      const supportedFiles = files.filter((file) => isSupportedKnowledgeFile(file.name));
      const unsupportedFiles = files.filter((file) => !isSupportedKnowledgeFile(file.name));
      const parsed = await Promise.all(supportedFiles.map((file) => createKnowledgeItemFromFile(file, {
        defaultType,
        defaultScope: feedScope,
        defaultTags: parseTags(feedTags),
      })));
      const failed = [
        ...unsupportedFiles.map((file) => ({ fileName: file.name, error: '不支持的文件类型。' })),
        ...parsed.filter((result) => result.error),
      ];
      const items = parsed
        .map((result) => result.item)
        .filter((item): item is KnowledgeIngestionItem => Boolean(item));

      if (!items.length) {
        const detail = failed.map((item) => `${item.fileName}: ${item.error}`).join(' / ');
        setFileImportSummary(detail || '没有可导入的文本内容。');
        pushToast({ tone: 'error', title: '资料上传失败', detail: detail || '没有可导入的文本内容。' });
        return;
      }

      const result = ingestKnowledgeBatch(projectId, items, {
        defaultType,
        defaultScope: feedScope,
        defaultTags: parseTags(feedTags),
        source: 'ingestion',
        autoApply: true,
      });
      const pendingReview = result.candidates.filter((candidate) => (
        candidate.decision === 'needs-review' || candidate.confidence < 0.85
      ));
      setIngestionCandidates((current) => [...pendingReview, ...current]);

      let vectorDetail = '未配置 Embedding 时，Agent 会使用关键词检索。';
      if (result.applied.length) {
        bumpVersion();
        const embeddingIssue = getEmbeddingProviderIssue(activeProvider);
        if (activeProvider && !embeddingIssue) {
          const status = await refreshVectorIndex();
          vectorDetail = status?.enabled
            ? `向量索引已更新：${status.indexedRecords} 条知识 / ${status.indexedChunks} 个分块。`
            : `向量索引未建立：${status?.error ?? '当前使用关键词检索。'}`;
        } else if (embeddingIssue) {
          setVectorStatus({
            enabled: false,
            indexedRecords: 0,
            indexedChunks: 0,
            reindexedRecords: 0,
            error: embeddingIssue,
          });
          vectorDetail = `向量索引未建立：${embeddingIssue}`;
        }
      }

      const failedText = failed.length ? `，${failed.length} 个文件失败` : '';
      const summary = `已入库 ${result.applied.length} 条知识，${pendingReview.length} 条待确认${failedText}。${vectorDetail}`;
      setFileImportSummary(summary);
      pushToast({
        tone: result.applied.length ? 'success' : 'info',
        title: result.applied.length ? '资料已入库' : '资料已解析',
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

  function applyCandidate(candidate: KnowledgeIngestionCandidate, decision?: KnowledgeIngestionDecision) {
    applyKnowledgeIngestionCandidate(projectId, candidate, decision);
    setIngestionCandidates((items) => items.filter((item) => item.id !== candidate.id));
    bumpVersion();
    refreshVectorIndexIfAvailable();
  }

  function applyHighConfidenceCandidates() {
    ingestionCandidates
      .filter((candidate) => candidate.decision !== 'needs-review' && candidate.confidence >= 0.85)
      .forEach((candidate) => applyKnowledgeIngestionCandidate(projectId, candidate));
    setIngestionCandidates((items) => items.filter((candidate) => (
      candidate.decision === 'needs-review' || candidate.confidence < 0.85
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
    setFeedType(selectedNode.assetId ? 'asset-info' : selectedNode.type === 'prompt' ? 'prompt-template' : 'canvas-node');
    setFeedTags(['canvas-node', selectedNode.type].join(', '));
    setFeedText([
      `标题：${selectedNode.title}`,
      [selectedNode.prompt, selectedNode.textOutput].filter(Boolean).join('\n\n'),
    ].filter(Boolean).join('\n'));
  }

  function feedCanvasNodes() {
    setActiveSection('feed');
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
    setFeedType('agent-output');
    setFeedTags(['agent-output', 'case', ...record.tags].join(', '));
    setFeedText(`标题：${record.title}\n${record.content}`);
  }

  function feedLatestFeedback() {
    if (!latestFeedback) {
      return;
    }
    setActiveSection('feed');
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
        <select value={type} onChange={(event) => setType(event.target.value as KnowledgeType | 'all')}>
          {knowledgeTypes.map((item) => (
            <option key={item.value} value={item.value}>{item.label}</option>
          ))}
        </select>
      </div>

      <div className="knowledge-sync-actions">
        <GlassButton className="compact-button" onClick={seedFromSelectedNode} disabled={!selectedNode}>
          <Plus size={14} /> 从选中节点填充
        </GlassButton>
        <GlassButton className="compact-button" onClick={syncSelectedNode} disabled={!selectedNode}>
          <RefreshCw size={14} /> 导入选中节点
        </GlassButton>
        <GlassButton className="compact-button" onClick={syncAllNodes}>
          <Database size={14} /> 导入全画布真实数据
        </GlassButton>
        <GlassButton className="compact-button" onClick={importTemplates}>
          <Star size={14} /> 导入工作流模板
        </GlassButton>
        <GlassButton className="compact-button" onClick={createAcceptanceFixture}>
          <FlaskConical size={14} /> 导入验收样例
        </GlassButton>
      </div>

      <div className={`knowledge-vector-status ${vectorStatus?.error ? 'is-error' : vectorStatus?.enabled ? 'is-ready' : ''}`}>
        <div>
          <strong>向量索引</strong>
          <span>
            {vectorLoading
              ? '正在重建索引...'
              : vectorStatus?.enabled
                ? `${vectorStatus.indexedRecords} 条知识 / ${vectorStatus.indexedChunks} 个分块${vectorStatus.model ? ` / ${vectorStatus.model}` : ''}`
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
              <div className="knowledge-editor-row">
                <select value={feedType} onChange={(event) => setFeedType(event.target.value as KnowledgeType)}>
                  {ingestionTypes.map((item) => (
                    <option key={item.value} value={item.value}>{item.label}</option>
                  ))}
                </select>
                <select value={feedScope} onChange={(event) => setFeedScope(event.target.value as KnowledgeScope)}>
                  <option value="project">项目长期</option>
                  <option value="session">会话短期</option>
                </select>
              </div>
              <div className="knowledge-file-upload">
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
                    <small>{fileImportSummary || '支持 txt / md / json / csv，上传后自动入库；Embedding 可用时会自动更新向量索引。'}</small>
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
                <GlassButton className="compact-button" onClick={feedCanvasNodes} disabled={!nodes.length}>
                  从全画布投喂
                </GlassButton>
                <GlassButton className="compact-button" onClick={feedLatestAgentOutput} disabled={!latestAgentOutput && selectedFeedbackRecord?.type !== 'agent-output'}>
                  从 Agent 输出投喂
                </GlassButton>
                <GlassButton className="compact-button" onClick={feedLatestFeedback} disabled={!latestFeedback}>
                  从反馈投喂
                </GlassButton>
              </div>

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
                      {record.tags.join(', ') || '无标签'}
                      {record.metadata?.scope ? ` / ${record.metadata.scope}` : ''}
                      {record.metadata?.taskType ? ` / ${record.metadata.taskType}` : ''}
                      {' / '}
                      {new Date(record.updatedAt).toLocaleString()}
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
}
