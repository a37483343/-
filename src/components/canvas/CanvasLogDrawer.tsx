import { GlassPanel } from '../ui/GlassPanel';
import { useWorkflowStore } from '../../store/workflowStore';
import { selectWorkflowClearLogs, selectWorkflowLogs } from '../../store/workflow/workflowSelectors';
import type { RunLogKnowledgeSource } from '../../types';
import { memo } from 'react';
import { useCanvasRenderDiagnostics } from '../../canvas/hooks/useCanvasRenderDiagnostics';
import { imageModelDisplayLabel } from './nodes/shared/providerModelOptions';

const retrievalModeLabels: Record<RunLogKnowledgeSource['retrievalMode'], string> = {
  vector: '向量',
  keyword: '关键词',
  hybrid: '混合',
  memory: '记忆',
  template: '模板',
  recent: '最近',
  feedback: '反馈',
  unknown: '未知',
};

function formatKnowledgeSourceMeta(source: RunLogKnowledgeSource) {
  return [
    `score ${source.score.toFixed(1)}`,
    typeof source.tokens === 'number' ? `${source.tokens} tokens` : '',
    source.matchedFields?.length ? `matched: ${source.matchedFields.join(', ')}` : '',
  ].filter(Boolean).join(' / ');
}

interface CanvasLogDrawerProps {
  open: boolean;
  hasMinimap: boolean;
  onClose: () => void;
}

export const CanvasLogDrawer = memo(function CanvasLogDrawer({ open, hasMinimap, onClose }: CanvasLogDrawerProps) {
  const logs = useWorkflowStore(selectWorkflowLogs);
  const clearLogs = useWorkflowStore(selectWorkflowClearLogs);
  useCanvasRenderDiagnostics('CanvasLogDrawer', {
    open,
    hasMinimap,
    logCount: logs.length,
  });

  return (
    <GlassPanel className={`canvas-log-drawer ${open ? 'is-open' : ''} ${hasMinimap ? 'has-minimap' : ''}`}>
      <div className="canvas-log-header">
        <strong>运行日志</strong>
        <div>
          <button className="ghost-button compact-button" type="button" onClick={clearLogs}>清空</button>
          <button className="ghost-button compact-button" type="button" onClick={onClose}>收起</button>
        </div>
      </div>
      <div className="canvas-log-list">
        {logs.length === 0 ? <p>暂无运行日志</p> : null}
        {logs.map((log) => (
          <article className={`canvas-log-item canvas-log-item--${log.status}`} key={log.id}>
            <span>{log.status === 'success' ? '成功' : log.status === 'failed' ? '失败' : '运行中'}</span>
            <strong>{log.message}</strong>
            <small>{log.providerName} / {imageModelDisplayLabel(log.model)} / {new Date(log.startedAt).toLocaleString()}</small>
            {log.contextUsage ? (
              <small>
                上下文 {log.contextUsage.totalTokens}/{log.contextUsage.inputBudgetTokens} tokens
                {log.contextUsage.truncated ? ' / 已截断' : ''}
              </small>
            ) : null}
            {log.knowledgeSources?.length ? (
              <div className="canvas-log-knowledge">
                <small>知识命中</small>
                {log.knowledgeSources.map((source) => (
                  <div className="canvas-log-knowledge-row" key={`${log.id}-${source.id}`}>
                    <span className={`canvas-log-hit-mode is-${source.retrievalMode}`}>
                      {retrievalModeLabels[source.retrievalMode]}
                    </span>
                    <strong>{source.title}</strong>
                    <small>{formatKnowledgeSourceMeta(source)}</small>
                  </div>
                ))}
              </div>
            ) : null}
            {log.error ? <pre>{log.error}</pre> : null}
          </article>
        ))}
      </div>
    </GlassPanel>
  );
});
