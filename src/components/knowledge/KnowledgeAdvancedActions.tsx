import { Database, RefreshCw, Search, Star, ThumbsUp } from 'lucide-react';
import { GlassButton } from '../ui/GlassButton';

interface KnowledgeAdvancedActionsProps {
  visible: boolean;
  nodeCount: number;
  recordCount: number;
  hasSelectedNode: boolean;
  canFeedLatestAgentOutput: boolean;
  hasLatestFeedback: boolean;
  onSyncSelectedNode: () => void;
  onSyncAllNodes: () => void;
  onFeedCanvasNodes: () => void;
  onRunDuplicateAudit: () => void;
  onImportTemplates: () => void;
  onFeedLatestAgentOutput: () => void;
  onFeedLatestFeedback: () => void;
  onOpenFeedback: () => void;
}

export function KnowledgeAdvancedActions({
  visible,
  nodeCount,
  recordCount,
  hasSelectedNode,
  canFeedLatestAgentOutput,
  hasLatestFeedback,
  onSyncSelectedNode,
  onSyncAllNodes,
  onFeedCanvasNodes,
  onRunDuplicateAudit,
  onImportTemplates,
  onFeedLatestAgentOutput,
  onFeedLatestFeedback,
  onOpenFeedback,
}: KnowledgeAdvancedActionsProps) {
  if (!visible) {
    return null;
  }

  return (
    <div className="knowledge-advanced-actions">
      <div>
        <strong>高级工具</strong>
        <span>这些能力会批量写入知识库，默认收起，避免干扰主流程。</span>
      </div>
      <div>
        <GlassButton className="compact-button" data-testid="knowledge-panel-sync-selected" onClick={onSyncSelectedNode} disabled={!hasSelectedNode}>
          <RefreshCw size={14} /> 导入选中节点
        </GlassButton>
        <GlassButton className="compact-button" data-testid="knowledge-panel-sync-all" onClick={onSyncAllNodes}>
          <Database size={14} /> 导入全画布
        </GlassButton>
        <GlassButton className="compact-button" data-testid="knowledge-panel-feed-canvas" onClick={onFeedCanvasNodes} disabled={!nodeCount}>
          全画布投喂
        </GlassButton>
        <GlassButton className="compact-button" data-testid="knowledge-panel-duplicate-audit" onClick={onRunDuplicateAudit} disabled={recordCount < 2}>
          <Search size={14} /> 重复资料体检
        </GlassButton>
        <GlassButton className="compact-button" onClick={onImportTemplates}>
          <Star size={14} /> 工作流模板
        </GlassButton>
        <GlassButton className="compact-button" onClick={onFeedLatestAgentOutput} disabled={!canFeedLatestAgentOutput}>
          Agent 输出回流
        </GlassButton>
        <GlassButton className="compact-button" onClick={onFeedLatestFeedback} disabled={!hasLatestFeedback}>
          反馈回流
        </GlassButton>
        <GlassButton className="compact-button" onClick={onOpenFeedback}>
          <ThumbsUp size={14} /> 结果反馈
        </GlassButton>
      </div>
    </div>
  );
}
