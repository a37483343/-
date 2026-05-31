import { Bot, CheckCircle2, Loader2, TerminalSquare } from 'lucide-react';
import { memo } from 'react';
import type { AgentActivityItem } from './useAgentNodeRuntime';

export const AgentLiveConsole = memo(function AgentLiveConsole({
  isCodexAgent,
  running,
  activities,
  preview,
}: {
  isCodexAgent: boolean;
  running: boolean;
  activities: AgentActivityItem[];
  preview: string;
}) {
  const empty = !running && !preview;

  return (
    <section className={`agent-node-live-console ${running ? 'is-running' : ''} ${empty ? 'is-empty' : ''}`}>
      <header>
        <span>
          {isCodexAgent ? <TerminalSquare size={13} /> : <Bot size={13} />}
          实时执行
        </span>
        <strong>{running ? '运行中' : preview ? '已有结果' : '待运行'}</strong>
      </header>
      <div className="agent-node-live-rows" role="log" aria-live="polite">
        {activities.map((item) => (
          <div className={`agent-node-live-row is-${item.tone}`} key={item.id}>
            <span className="agent-node-live-row__icon">
              {item.streaming ? <Loader2 className="is-spinning" size={11} /> : <CheckCircle2 size={11} />}
            </span>
            <strong>{item.label}</strong>
            <small>{item.detail}</small>
          </div>
        ))}
      </div>
      {empty ? null : (
        <div className="agent-node-result-preview">
          <span>结果预览</span>
          <p>{preview || (isCodexAgent ? '暂无 Codex 输出。' : '暂无 Agent 输出。')}</p>
        </div>
      )}
    </section>
  );
});
