import { Bot, Gauge, Play, Settings2, Square, TerminalSquare, Zap } from 'lucide-react';
import { memo } from 'react';
import type { CanvasAgentEngine, CanvasCodexAuthMode, CanvasCodexReasoningEffort, CanvasCodexSpeed } from '../../../types';

function authModeText(mode: CanvasCodexAuthMode) {
  return mode === 'independent' ? '独立额度' : '默认额度';
}

function reasoningText(value: CanvasCodexReasoningEffort) {
  if (value === 'low') return '低推理';
  if (value === 'medium') return '中推理';
  if (value === 'xhigh') return '超高推理';
  return '高推理';
}

function speedText(value: CanvasCodexSpeed, fastModeSupported: boolean) {
  return value === 'fast' && fastModeSupported ? '快速' : '标准';
}

export const AgentRuntimeBar = memo(function AgentRuntimeBar({
  engine,
  modelLabel,
  reasoningEffort,
  speed,
  authMode,
  fastModeSupported,
  running,
  canStop,
  canRun,
  runTitle,
  settingsOpen,
  onRun,
  onStop,
  onToggleSettings,
}: {
  engine: CanvasAgentEngine;
  modelLabel: string;
  reasoningEffort: CanvasCodexReasoningEffort;
  speed: CanvasCodexSpeed;
  authMode: CanvasCodexAuthMode;
  fastModeSupported: boolean;
  running: boolean;
  canStop: boolean;
  canRun: boolean;
  runTitle: string;
  settingsOpen: boolean;
  onRun: () => void;
  onStop: () => void;
  onToggleSettings: () => void;
}) {
  return (
    <section className="agent-node-runtime-bar">
      <div className="agent-node-runtime-main">
        <span className={`agent-node-engine-pill is-${engine}`}>
          {engine === 'codex-sidecar' ? <TerminalSquare size={13} /> : <Bot size={13} />}
          {engine === 'codex-sidecar' ? 'Codex' : '内置'}
        </span>
        <strong>{modelLabel}</strong>
        {engine === 'codex-sidecar' ? (
          <>
            <span><Gauge size={12} /> {reasoningText(reasoningEffort)}</span>
            {authMode === 'default' ? <span><Zap size={12} /> {speedText(speed, fastModeSupported)}</span> : null}
            <span>{authModeText(authMode)}</span>
          </>
        ) : null}
      </div>
      <div className="agent-node-runtime-actions">
        <button
          type="button"
          className="agent-node-icon-button"
          aria-pressed={settingsOpen}
          title="Agent 设置"
          onClick={onToggleSettings}
        >
          <Settings2 size={14} />
        </button>
        <button
          type="button"
          className={`agent-node-run-button ${running ? 'is-running' : ''}`}
          disabled={running ? !canStop : !canRun}
          title={runTitle}
          onClick={running ? onStop : onRun}
        >
          {running ? <Square size={14} /> : <Play size={14} />}
          {running ? (canStop ? '停止' : '运行中') : '运行'}
        </button>
      </div>
    </section>
  );
});
