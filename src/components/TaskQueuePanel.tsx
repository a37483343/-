import { Clipboard, RotateCcw, Trash2 } from 'lucide-react';
import type { RunScope } from '../hooks/useTaskQueue';
import { useToastStore } from '../store/toastStore';
import { useWorkflowStore } from '../store/workflowStore';
import type { QueueMode, QueueProgress, ShotRecord } from '../types';

interface TaskQueuePanelProps {
  shots: ShotRecord[];
  progress: QueueProgress;
  mode: QueueMode;
  onRun: (scope: RunScope) => void;
}

const statusLabels: Record<ShotRecord['status'], string> = {
  pending: '待润色',
  splitting: '拆分中',
  polishing: '润色中',
  done: '已完成',
  failed: '失败',
};

export function TaskQueuePanel({ shots, progress, mode, onRun }: TaskQueuePanelProps) {
  const selectedShotIds = useWorkflowStore((state) => state.selectedShotIds);
  const toggleShotSelection = useWorkflowStore((state) => state.toggleShotSelection);
  const selectAllShots = useWorkflowStore((state) => state.selectAllShots);
  const clearShotSelection = useWorkflowStore((state) => state.clearShotSelection);
  const clearResults = useWorkflowStore((state) => state.clearResults);
  const pushToast = useToastStore((state) => state.pushToast);
  const running = mode === 'running' || mode === 'paused';

  async function copyText(text: string, successMessage: string) {
    try {
      await navigator.clipboard.writeText(text);
      pushToast({ tone: 'success', title: successMessage });
    } catch {
      pushToast({ tone: 'error', title: '复制失败', detail: '请手动选择文本复制。' });
    }
  }

  return (
    <section className="panel queue-panel">
      <div className="panel-header">
        <div>
          <p className="eyebrow">Shot Queue</p>
          <h2>镜头队列</h2>
        </div>
        <span className="queue-mode">{progress.completed}/{progress.total}</span>
      </div>

      <div className="progress-grid">
        <div>
          <span>总数</span>
          <strong>{progress.total}</strong>
        </div>
        <div>
          <span>完成</span>
          <strong>{progress.completed}</strong>
        </div>
        <div>
          <span>失败</span>
          <strong>{progress.failed}</strong>
        </div>
        <div>
          <span>运行</span>
          <strong>{progress.running}</strong>
        </div>
      </div>

      <div className="progress-track" aria-label="镜头进度">
        <span style={{ width: `${progress.percent}%` }} />
      </div>

      <div className="action-row">
        <button className="ghost-button" type="button" onClick={selectAllShots} disabled={!shots.length}>
          全选
        </button>
        <button className="ghost-button" type="button" onClick={clearShotSelection} disabled={!selectedShotIds.length}>
          取消选择
        </button>
        <button className="danger-button" type="button" onClick={clearResults} disabled={running || !shots.length}>
          <Trash2 size={15} />
          清空
        </button>
      </div>

      <div className="run-control-grid">
        <button className="ghost-button" type="button" onClick={() => onRun('selected')} disabled={running}>
          润色选中
        </button>
        <button className="ghost-button" type="button" onClick={() => onRun('failed')} disabled={running}>
          <RotateCcw size={14} />
          重跑失败
        </button>
      </div>

      <div className="task-list">
        {shots.length === 0 ? (
          <p className="muted-text">还没有镜头。点击顶部运行按钮，先生成镜头拆分，再自动润色提示词。</p>
        ) : null}
        {shots.map((shot) => (
          <article className={`task-item task-item--${shot.status}`} key={shot.id}>
            <div className="task-item__meta">
              <label className="task-check">
                <input
                  type="checkbox"
                  checked={selectedShotIds.includes(shot.id)}
                  onChange={() => toggleShotSelection(shot.id)}
                />
                <span>{statusLabels[shot.status]}</span>
              </label>
              <span>{shot.duration}</span>
            </div>
            <p><strong>{shot.index}. {shot.title}</strong></p>
            <p>{shot.scene}</p>
            {shot.error ? <pre className="error-detail">{shot.error}</pre> : null}
            <div className="item-actions">
              {shot.polishedPrompt ? (
                <button
                  className="ghost-button"
                  type="button"
                  onClick={() => copyText(shot.polishedPrompt ?? '', '提示词已复制')}
                >
                  <Clipboard size={14} />
                  复制提示词
                </button>
              ) : null}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
