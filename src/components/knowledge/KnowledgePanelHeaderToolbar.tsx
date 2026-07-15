import { BookOpen, Search, X } from 'lucide-react';
import type { PointerEventHandler } from 'react';
import type {
  KnowledgeDomainFilterId,
  KnowledgeFilterId,
} from '../../knowledge/panel/knowledgePanelServices';
import {
  knowledgeDomainFilterOptions,
  knowledgeFilterOptions,
} from '../../knowledge/panel/knowledgePanelModel';

interface KnowledgePanelHeaderProps {
  recordCount: number;
  nodeCount: number;
  onClose: () => void;
  onPointerDown?: PointerEventHandler<HTMLDivElement>;
  onPointerMove?: PointerEventHandler<HTMLDivElement>;
  onPointerUp?: PointerEventHandler<HTMLDivElement>;
  onPointerCancel?: PointerEventHandler<HTMLDivElement>;
}

export function KnowledgePanelHeader({
  recordCount,
  nodeCount,
  onClose,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
}: KnowledgePanelHeaderProps) {
  return (
    <div
      className="knowledge-panel-header"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
    >
      <div>
        <p className="eyebrow">Knowledge Base</p>
        <strong>Agent 知识库</strong>
        <span>{recordCount} 条知识 / {nodeCount} 个画布节点</span>
      </div>
      <button className="icon-button" data-testid="knowledge-panel-close" type="button" title="关闭知识库" onClick={onClose}>
        <X size={16} />
      </button>
    </div>
  );
}

interface KnowledgePanelToolbarProps {
  keyword: string;
  tagInput: string;
  domainId: KnowledgeDomainFilterId;
  filterId: KnowledgeFilterId;
  onKeywordChange: (value: string) => void;
  onTagInputChange: (value: string) => void;
  onDomainIdChange: (value: KnowledgeDomainFilterId) => void;
  onFilterIdChange: (value: KnowledgeFilterId) => void;
}

export function KnowledgePanelToolbar({
  keyword,
  tagInput,
  domainId,
  filterId,
  onKeywordChange,
  onTagInputChange,
  onDomainIdChange,
  onFilterIdChange,
}: KnowledgePanelToolbarProps) {
  return (
    <div className="knowledge-panel-tools">
      <label>
        <Search size={14} />
        <input value={keyword} placeholder="关键词" onChange={(event) => onKeywordChange(event.target.value)} />
      </label>
      <label>
        <BookOpen size={14} />
        <input value={tagInput} placeholder="标签，逗号分隔" onChange={(event) => onTagInputChange(event.target.value)} />
      </label>
      <select value={domainId} onChange={(event) => onDomainIdChange(event.target.value as KnowledgeDomainFilterId)}>
        {knowledgeDomainFilterOptions.map((item) => (
          <option key={item.value} value={item.value}>{item.label}</option>
        ))}
      </select>
      <select value={filterId} onChange={(event) => onFilterIdChange(event.target.value as KnowledgeFilterId)}>
        {knowledgeFilterOptions.map((item) => (
          <option key={item.value} value={item.value}>{item.label}</option>
        ))}
      </select>
    </div>
  );
}
