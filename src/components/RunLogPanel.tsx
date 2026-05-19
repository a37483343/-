import { Clipboard, Trash2 } from 'lucide-react';
import { useToastStore } from '../store/toastStore';
import { useWorkflowStore } from '../store/workflowStore';

const statusLabels = {
  started: '开始',
  success: '成功',
  failed: '失败',
} as const;

export function RunLogPanel() {
  const logs = useWorkflowStore((state) => state.logs);
  const clearLogs = useWorkflowStore((state) => state.clearLogs);
  const pushToast = useToastStore((state) => state.pushToast);

  async function copyError(error: string) {
    try {
      await navigator.clipboard.writeText(error);
      pushToast({ tone: 'success', title: '错误已复制' });
    } catch {
      pushToast({ tone: 'error', title: '复制失败', detail: '请手动选择文本复制。' });
    }
  }

  return (
    <section className="panel log-panel">
      <div className="panel-header">
        <div>
          <p className="eyebrow">Run Logs</p>
          <h2>运行日志</h2>
        </div>
        <button className="ghost-button" type="button" onClick={clearLogs}>
          <Trash2 size={16} />
          清空
        </button>
      </div>

      <div className="log-list">
        {logs.length === 0 ? <p className="muted-text">暂无日志。</p> : null}
        {logs.map((log) => (
          <article className={`log-item log-item--${log.status}`} key={log.id}>
            <div className="log-item__meta">
              <span>{statusLabels[log.status]}</span>
              <span>{log.nodeId ?? 'workflow'}</span>
              <span>{log.providerName}</span>
              <time>{new Date(log.startedAt).toLocaleString()}</time>
              {typeof log.durationMs === 'number' ? <span>{log.durationMs}ms</span> : null}
            </div>
            <p>{log.message}</p>
            {log.error ? (
              <details className="log-error-detail">
                <summary>错误详情</summary>
                <pre>{log.error}</pre>
              </details>
            ) : null}
            {log.error ? (
              <div className="item-actions">
                <button className="ghost-button" type="button" onClick={() => copyError(log.error ?? '')}>
                  <Clipboard size={14} />
                  复制错误
                </button>
              </div>
            ) : null}
          </article>
        ))}
      </div>
    </section>
  );
}
