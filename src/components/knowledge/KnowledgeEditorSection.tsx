import { Plus } from 'lucide-react';
import type {
  KnowledgeCategoryId,
  KnowledgeDomainId,
  KnowledgeScope,
  KnowledgeType,
} from '../../knowledge/panel/knowledgePanelServices';
import {
  categoryOption,
  knowledgeCategoryOptions,
  knowledgeDomainAssignOptions,
  knowledgeTypes,
  parseTags,
} from '../../knowledge/panel/knowledgePanelModel';
import { GlassButton } from '../ui/GlassButton';

interface KnowledgeDraftFormValue {
  type: KnowledgeType;
  scope: KnowledgeScope;
  title: string;
  content: string;
  tags: string[];
  summary: string;
  relatedNodeIds: string[];
}

interface KnowledgeEditorSectionProps {
  draft: KnowledgeDraftFormValue;
  draftDomainId: KnowledgeDomainId;
  draftCategoryId: KnowledgeCategoryId;
  editingId?: string;
  setDraft: (updater: (value: KnowledgeDraftFormValue) => KnowledgeDraftFormValue) => void;
  setDraftDomainId: (value: KnowledgeDomainId) => void;
  setDraftCategoryId: (value: KnowledgeCategoryId) => void;
  saveDraft: () => void;
  resetDraft: () => void;
}

export function KnowledgeEditorSection({
  draft,
  draftDomainId,
  draftCategoryId,
  editingId,
  setDraft,
  setDraftDomainId,
  setDraftCategoryId,
  saveDraft,
  resetDraft,
}: KnowledgeEditorSectionProps) {
  return (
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
  );
}
