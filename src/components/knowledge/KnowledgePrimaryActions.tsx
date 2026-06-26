import { Database, Plus, Search, Upload } from 'lucide-react';
import { GlassButton } from '../ui/GlassButton';

interface KnowledgePrimaryActionsProps {
  advancedOpen: boolean;
  hasSelectedNode: boolean;
  onOpenFeed: () => void;
  onOpenList: () => void;
  onSeedSelectedNode: () => void;
  onToggleAdvanced: () => void;
}

export function KnowledgePrimaryActions({
  advancedOpen,
  hasSelectedNode,
  onOpenFeed,
  onOpenList,
  onSeedSelectedNode,
  onToggleAdvanced,
}: KnowledgePrimaryActionsProps) {
  return (
    <div className="knowledge-primary-actions">
      <GlassButton className="compact-button" data-testid="knowledge-panel-open-feed" variant="primary" onClick={onOpenFeed}>
        <Upload size={14} /> 上传 / 粘贴资料
      </GlassButton>
      <GlassButton className="compact-button" data-testid="knowledge-panel-open-list" onClick={onOpenList}>
        <Search size={14} /> 查看资料
      </GlassButton>
      <GlassButton className="compact-button" data-testid="knowledge-panel-seed-selected" onClick={onSeedSelectedNode} disabled={!hasSelectedNode}>
        <Plus size={14} /> 从选中节点新建
      </GlassButton>
      <GlassButton className="compact-button" data-testid="knowledge-panel-advanced-toggle" onClick={onToggleAdvanced}>
        <Database size={14} /> {advancedOpen ? '收起高级' : '高级工具'}
      </GlassButton>
    </div>
  );
}
