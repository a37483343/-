import { History } from 'lucide-react';
import type { CanvasNodeData } from '../../../../types';
import { CanvasNodeStatusDot } from './CanvasNodeStatusDot';

interface GenerationNodeHeaderActionsProps {
  node: CanvasNodeData;
  statusClass: string;
  statusLabel: string;
}

export function GenerationNodeHeaderActions({
  node,
  statusClass,
  statusLabel,
}: GenerationNodeHeaderActionsProps) {
  const historyCount = node.generationHistory?.length ?? node.outputAssetIds?.length ?? 0;

  return (
    <div className="generation-node-header-actions" aria-label="生成节点状态">
      <span className="generation-node-history-chip" title={`历史生成 ${historyCount} 次`}>
        <History size={12} />
        <span>历史 {historyCount}</span>
      </span>
      <span className={`generation-node-status-chip is-${statusClass}`} title={statusLabel}>
        <CanvasNodeStatusDot statusClass={statusClass} />
        <span>{statusLabel}</span>
      </span>
    </div>
  );
}
