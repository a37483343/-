import { Pause, Play, Square, StepForward, Wifi, WifiOff } from 'lucide-react';
import { isProviderRunnable, providerTypeLabel, useApiStore } from '../store/apiStore';
import { useWorkflowStore } from '../store/workflowStore';
import type { QueueMode, QueueProgress } from '../types';
import type { RunScope } from '../hooks/useTaskQueue';

interface TopToolbarProps {
  mode: QueueMode;
  progress: QueueProgress;
  onRun: (scope?: RunScope) => void;
  onPause: () => void;
  onResume: () => void;
  onStop: () => void;
}

const modeLabels: Record<QueueMode, string> = {
  idle: '待运行',
  running: '运行中',
  paused: '已暂停',
  stopped: '已停止',
  completed: '已完成',
};

export function TopToolbar({
  mode,
  progress,
  onRun,
  onPause,
  onResume,
  onStop,
}: TopToolbarProps) {
  const director = useWorkflowStore((state) => state.director);
  const providers = useApiStore((state) => state.providers);
  const activeProviderId = useApiStore((state) => state.activeProviderId);
  const activeProvider = providers.find((provider) => provider.id === activeProviderId) ?? providers[0];
  const runnable = isProviderRunnable(activeProvider);
  const running = mode === 'running' || mode === 'paused';

  return (
    <header className="top-toolbar">
      <div className="project-switcher">
        <span className="project-id">{director.projectId}</span>
        <span className="project-caret">▾</span>
      </div>

      <div className="mission-status">
        <span>
          <small>任务 ID</small>
          <strong>{director.taskId}</strong>
        </span>
        <span className={`queue-mode queue-mode--${mode}`}>
          <small>状态</small>
          <strong>{modeLabels[mode]}</strong>
        </span>
        <span>
          <small>进度</small>
          <strong>{progress.percent}%</strong>
        </span>
        <span className={`connection-pill connection-pill--${activeProvider.status}`}>
          {activeProvider.status === 'success' ? <Wifi size={16} /> : <WifiOff size={16} />}
          {providerTypeLabel(activeProvider.providerType)} / {activeProvider.model}
        </span>
      </div>

      <div className="toolbar-actions">
        <button
          className="primary-button run-button"
          type="button"
          onClick={() => onRun('all')}
          disabled={!runnable || running}
          title={!runnable ? '请先完成 API 连接测试' : '运行完整导演流程'}
        >
          <Play size={17} />
          运行
        </button>
        <button
          className="ghost-button"
          type="button"
          onClick={mode === 'paused' ? onResume : onPause}
          disabled={mode !== 'running' && mode !== 'paused'}
        >
          {mode === 'paused' ? <StepForward size={16} /> : <Pause size={16} />}
          {mode === 'paused' ? '继续' : '暂停'}
        </button>
        <button className="danger-button" type="button" onClick={onStop} disabled={!running}>
          <Square size={16} />
          停止
        </button>
      </div>
    </header>
  );
}
