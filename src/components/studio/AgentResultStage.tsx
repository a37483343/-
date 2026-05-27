import {
  AlertTriangle,
  Bot,
  BrainCircuit,
  CheckCircle2,
  Clipboard,
  Clock3,
  FileText,
  Loader2,
  RotateCcw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  AgentOutputMode,
  AgentReferenceSource,
  AgentTaskType,
  StudioAgentRun,
} from '../../utils/studioAgentStorage';

interface AgentResultStageProps {
  loading: boolean;
  runs: StudioAgentRun[];
  selectedRunId?: string;
  task: string;
  modelLabel: string;
  taskTypeLabel: string;
  referenceLabel: string;
  outputLabel: string;
  referenceImageCount: number;
  providerReady: boolean;
  providerIssue?: string;
  onSelectRun: (id: string) => void;
  onCopyRun: (run: StudioAgentRun) => void | Promise<void>;
  onDeleteRun: (run: StudioAgentRun) => void;
  onRetryRun: (run: StudioAgentRun) => void | Promise<void>;
}

const taskTypeLabels: Record<AgentTaskType, string> = {
  'ecommerce-image': '电商图方案',
  'aigc-video': 'AIGC 视频分镜',
};

const referenceLabels: Record<AgentReferenceSource, string> = {
  task: '当前任务',
  canvas: '当前画布',
  knowledge: '知识库',
  none: '不使用上下文',
};

const outputLabels: Record<AgentOutputMode, string> = {
  plan: '执行方案',
  prompts: 'Prompt 组',
  storyboard: '分镜表',
  checklist: '检查清单',
};

function formatAgentRunTime(value?: string) {
  if (!value) {
    return '本次会话';
  }
  return new Date(value).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function shortTask(value: string, maxLength = 70) {
  const chars = Array.from(value.trim());
  return chars.length > maxLength ? `${chars.slice(0, maxLength).join('')}...` : value;
}

export function AgentResultStage({
  loading,
  runs,
  selectedRunId,
  task,
  modelLabel,
  taskTypeLabel,
  referenceLabel,
  outputLabel,
  referenceImageCount,
  providerReady,
  providerIssue,
  onSelectRun,
  onCopyRun,
  onDeleteRun,
  onRetryRun,
}: AgentResultStageProps) {
  const activeRun = runs.find((run) => run.id === selectedRunId) ?? runs[0];
  const hasRuns = Boolean(runs.length);
  const activeText = activeRun?.status === 'error'
    ? activeRun.error
    : activeRun?.content;
  const activeTaskTypeLabel = activeRun ? taskTypeLabels[activeRun.taskType] : taskTypeLabel;
  const activeReferenceLabel = activeRun ? referenceLabels[activeRun.referenceSource] : referenceLabel;
  const activeOutputLabel = activeRun ? outputLabels[activeRun.outputMode] : outputLabel;

  return (
    <div className="studio-agent-workspace">
      <header className="studio-agent-workspace__header">
        <div>
          <span className="studio-agent-kicker">
            <Bot size={15} />
            Agent 工作台
          </span>
          <h2>{activeRun ? shortTask(activeRun.task, 44) : '当前任务预检'}</h2>
        </div>
        <div className={[
          'studio-agent-status-pill',
          loading ? 'is-loading' : '',
          activeRun?.status === 'error' ? 'is-error' : '',
          !loading && !activeRun && providerReady ? 'is-ready' : '',
        ].filter(Boolean).join(' ')}
        >
          {loading ? <Loader2 className="is-spinning" size={15} /> : activeRun?.status === 'error' ? <AlertTriangle size={15} /> : <CheckCircle2 size={15} />}
          <span>{loading ? '执行中' : activeRun?.status === 'error' ? '执行失败' : providerReady ? '已就绪' : '需连接'}</span>
        </div>
      </header>

      <section className="studio-agent-main-card">
        {loading ? (
          <div className="studio-agent-running">
            <Sparkles size={24} />
            <strong>正在生成 Agent 结果</strong>
            <span>{modelLabel}</span>
          </div>
        ) : activeRun ? (
          <>
            <div className="studio-agent-result-toolbar">
              <div>
                <strong>{activeRun.status === 'error' ? '错误信息' : '执行结果'}</strong>
                <span>{formatAgentRunTime(activeRun.createdAt)} / {activeRun.providerLabel} / {activeRun.model}</span>
              </div>
              <div>
                <button type="button" title="复制结果" onClick={() => void onCopyRun(activeRun)}>
                  <Clipboard size={15} />
                  复制
                </button>
                <button type="button" title="重新执行" onClick={() => void onRetryRun(activeRun)}>
                  <RotateCcw size={15} />
                  重跑
                </button>
                <button type="button" title="删除结果" onClick={() => onDeleteRun(activeRun)}>
                  <Trash2 size={15} />
                </button>
              </div>
            </div>
            <pre className={`studio-agent-result-text ${activeRun.status === 'error' ? 'is-error' : ''}`}>
              {activeText || '模型已返回空内容。'}
            </pre>
          </>
        ) : (
          <div className="studio-agent-empty">
            <BrainCircuit size={32} />
            <strong>{providerReady ? '暂无 Agent 结果' : 'Agent 未连接'}</strong>
            <span>{providerIssue || shortTask(task, 110)}</span>
          </div>
        )}
      </section>

      <section className="studio-agent-brief-grid" aria-label="Agent 当前任务配置">
        <div>
          <span>任务类型</span>
          <strong>{activeTaskTypeLabel}</strong>
        </div>
        <div>
          <span>参考来源</span>
          <strong>{activeReferenceLabel}</strong>
        </div>
        <div>
          <span>输出格式</span>
          <strong>{activeOutputLabel}</strong>
        </div>
        <div>
          <span>参考图</span>
          <strong>{activeRun?.referenceImageNames?.length ?? referenceImageCount}/10</strong>
        </div>
      </section>

      <section className="studio-agent-history" aria-label="Agent 历史结果">
        <div className="studio-agent-history__title">
          <span>
            <Clock3 size={14} />
            最近结果
          </span>
          <strong>{runs.length}</strong>
        </div>
        {hasRuns ? (
          <div className="studio-agent-history__list">
            {runs.map((run) => (
              <button
                key={run.id}
                type="button"
                className={[
                  'studio-agent-history-item',
                  run.id === activeRun?.id ? 'is-selected' : '',
                  run.status === 'error' ? 'is-error' : '',
                ].filter(Boolean).join(' ')}
                onClick={() => onSelectRun(run.id)}
              >
                <FileText size={15} />
                <span>
                  <strong>{shortTask(run.task, 42)}</strong>
                  <small>{formatAgentRunTime(run.createdAt)} / {outputLabels[run.outputMode]}</small>
                </span>
              </button>
            ))}
          </div>
        ) : (
          <p className="studio-agent-history__empty">暂无记录</p>
        )}
      </section>
    </div>
  );
}
