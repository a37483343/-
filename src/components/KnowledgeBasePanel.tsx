import { BookOpen, Database, FlaskConical, Plus, RefreshCw, Search, Star, ThumbsDown, ThumbsUp, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { syncCanvasGraphToKnowledge, syncCanvasNodeToKnowledge } from '../knowledge-base/canvasKnowledgeSync';
import { deleteKnowledge, listKnowledge, upsertKnowledge } from '../knowledge-base/knowledgeStore';
import { searchKnowledge } from '../knowledge-base/knowledgeSearch';
import { saveMemory } from '../knowledge-base/memoryStore';
import { saveQualityFeedback } from '../knowledge-base/qualityFeedbackStore';
import { ensureDefaultWorkflowTemplates } from '../knowledge-base/workflowTemplates';
import type { KnowledgeRecord, KnowledgeScope, KnowledgeType } from '../knowledge-base/types';
import type { CanvasEdgeData, CanvasNodeData } from '../types';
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

interface KnowledgeBasePanelProps {
  projectId?: string;
  nodes: CanvasNodeData[];
  edges: CanvasEdgeData[];
  selectedNode?: CanvasNodeData;
  onCreateAcceptanceFixture?: () => void;
  onClose: () => void;
}

function parseTags(value: string) {
  return value.split(/[，,]/).map((tag) => tag.trim()).filter(Boolean);
}

function typeLabel(type: KnowledgeType) {
  return knowledgeTypes.find((item) => item.value === type)?.label ?? type;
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

function initialPanelPosition() {
  if (typeof window === 'undefined') {
    return { x: 520, y: 86 };
  }
  return {
    x: Math.max(16, window.innerWidth - 924),
    y: 86,
  };
}

function clampPanelPosition(position: { x: number; y: number }) {
  if (typeof window === 'undefined') {
    return position;
  }
  return {
    x: Math.min(Math.max(12, position.x), Math.max(12, window.innerWidth - 280)),
    y: Math.min(Math.max(12, position.y), Math.max(12, window.innerHeight - 160)),
  };
}

export function KnowledgeBasePanel({
  projectId,
  nodes,
  edges,
  selectedNode,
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
  const [panelPosition, setPanelPosition] = useState(initialPanelPosition);
  const [isDraggingPanel, setIsDraggingPanel] = useState(false);
  const panelDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);

  useEffect(() => {
    function refresh() {
      setVersion((value) => value + 1);
    }
    window.addEventListener('knowledge-base:changed', refresh);
    return () => window.removeEventListener('knowledge-base:changed', refresh);
  }, []);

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

  function importTemplates() {
    ensureDefaultWorkflowTemplates(projectId);
    bumpVersion();
  }

  function createAcceptanceFixture() {
    onCreateAcceptanceFixture?.();
    bumpVersion();
  }

  function seedFromSelectedNode() {
    if (!selectedNode) {
      return;
    }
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
    setPanelPosition(clampPanelPosition({
      x: drag.originX + event.clientX - drag.startX,
      y: drag.originY + event.clientY - drag.startY,
    }));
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

      <div className="knowledge-editor">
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

      <div className="knowledge-feedback-box">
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

      <div className="knowledge-list">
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
            <p>{record.summary || record.content.slice(0, 120)}</p>
            <div className="knowledge-list-actions">
              <button type="button" onClick={() => editRecord(record)}>编辑</button>
              <button type="button" onClick={() => { deleteKnowledge(record.id, projectId); bumpVersion(); }}>
                <Trash2 size={13} /> 删除
              </button>
            </div>
          </article>
        ))}
      </div>
    </GlassPanel>
  );
}
