import { RefreshCw } from 'lucide-react';
import {
  knowledgeVectorModelLabel,
  type KnowledgeVectorIndexStatus,
} from '../../knowledge/panel/knowledgePanelServices';
import { GlassButton } from '../ui/GlassButton';

interface KnowledgeVectorStatusBarProps {
  vectorStatus?: KnowledgeVectorIndexStatus;
  vectorLoading: boolean;
  hasActiveProvider: boolean;
  onRebuildVectorIndex: () => void;
}

export function KnowledgeVectorStatusBar({
  vectorStatus,
  vectorLoading,
  hasActiveProvider,
  onRebuildVectorIndex,
}: KnowledgeVectorStatusBarProps) {
  return (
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
        onClick={onRebuildVectorIndex}
        disabled={vectorLoading || !hasActiveProvider}
        title="使用当前文本 Provider 的 Embedding Model 重建项目知识索引"
      >
        <RefreshCw size={14} /> {vectorLoading ? '重建中' : '重建索引'}
      </GlassButton>
    </div>
  );
}
