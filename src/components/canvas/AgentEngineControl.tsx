import {
  Bot,
  Check,
  ChevronDown,
  ChevronRight,
  Gauge,
  PlugZap,
  RefreshCw,
  TerminalSquare,
} from 'lucide-react';
import { memo, useEffect, useRef, useState, type MouseEvent } from 'react';
import {
  useAgentEngineStore,
  type CodexConnectionStatus,
} from '../../store/agentEngineStore';
import type { CanvasAgentEngine, CanvasCodexReasoningEffort } from '../../types';

type AgentSubmenu = 'model' | 'reasoning' | null;

const reasoningOptions: Array<{ value: CanvasCodexReasoningEffort; label: string }> = [
  { value: 'low', label: '低' },
  { value: 'medium', label: '中' },
  { value: 'high', label: '高' },
  { value: 'xhigh', label: '超高' },
];

const codexModelOptions = ['GPT-5.5', 'GPT-5.4', 'GPT-5.4-Mini', 'GPT-5.3-Codex', 'GPT-5.2'];

function statusLabel(status: CodexConnectionStatus) {
  if (status === 'ready') return '已就绪';
  if (status === 'detecting') return '检测中';
  if (status === 'starting') return '启动中';
  if (status === 'offline') return '未连接';
  if (status === 'error') return '异常';
  return '待连接';
}

function engineLabel(engine: CanvasAgentEngine) {
  return engine === 'codex-sidecar' ? 'Codex' : 'Native';
}

export const AgentEngineControl = memo(function AgentEngineControl() {
  const engine = useAgentEngineStore((state) => state.engine);
  const reasoningEffort = useAgentEngineStore((state) => state.reasoningEffort);
  const model = useAgentEngineStore((state) => state.model);
  const sidecarUrl = useAgentEngineStore((state) => state.sidecarUrl);
  const codexCommand = useAgentEngineStore((state) => state.codexCommand);
  const codexStatus = useAgentEngineStore((state) => state.codexStatus);
  const codexInfo = useAgentEngineStore((state) => state.codexInfo);
  const codexError = useAgentEngineStore((state) => state.codexError);
  const setEngine = useAgentEngineStore((state) => state.setEngine);
  const setReasoningEffort = useAgentEngineStore((state) => state.setReasoningEffort);
  const setModel = useAgentEngineStore((state) => state.setModel);
  const setSidecarUrl = useAgentEngineStore((state) => state.setSidecarUrl);
  const setCodexCommand = useAgentEngineStore((state) => state.setCodexCommand);
  const configureCodexCommand = useAgentEngineStore((state) => state.configureCodexCommand);
  const detectCodex = useAgentEngineStore((state) => state.detectCodex);
  const [open, setOpen] = useState(false);
  const [submenu, setSubmenu] = useState<AgentSubmenu>(null);
  const [submenuTop, setSubmenuTop] = useState(0);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return undefined;
    function closeOnOutsidePointer(event: PointerEvent) {
      if (event.target instanceof Node && rootRef.current?.contains(event.target)) return;
      setOpen(false);
      setSubmenu(null);
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false);
        setSubmenu(null);
      }
    }
    window.addEventListener('pointerdown', closeOnOutsidePointer);
    window.addEventListener('keydown', closeOnEscape);
    return () => {
      window.removeEventListener('pointerdown', closeOnOutsidePointer);
      window.removeEventListener('keydown', closeOnEscape);
    };
  }, [open]);

  const selectedReasoning = reasoningOptions.find((option) => option.value === reasoningEffort) ?? reasoningOptions[2];
  const statusTone = engine === 'native'
    ? 'native'
    : codexStatus === 'ready'
      ? 'ready'
      : codexStatus === 'detecting' || codexStatus === 'starting'
        ? 'pending'
        : 'error';

  function closePicker() {
    setOpen(false);
    setSubmenu(null);
  }

  function chooseEngine(nextEngine: CanvasAgentEngine) {
    setEngine(nextEngine);
    if (nextEngine === 'codex-sidecar') {
      void detectCodex();
    }
    closePicker();
  }

  function chooseModel(nextModel: string) {
    setModel(nextModel);
    closePicker();
  }

  function chooseReasoning(nextReasoning: CanvasCodexReasoningEffort) {
    setReasoningEffort(nextReasoning);
    closePicker();
  }

  function toggleOpen() {
    setOpen((value) => {
      if (value) setSubmenu(null);
      return !value;
    });
  }

  function toggleSubmenu(nextSubmenu: Exclude<AgentSubmenu, null>, event: MouseEvent<HTMLButtonElement>) {
    const row = event.currentTarget;
    const menu = row.closest('.agent-engine-menu--primary') as HTMLElement | null;
    setSubmenuTop(menu ? row.offsetTop - menu.scrollTop : row.offsetTop);
    setSubmenu((value) => (value === nextSubmenu ? null : nextSubmenu));
  }

  return (
    <div
      ref={rootRef}
      className="agent-engine-control agent-engine-control--final"
      onPointerDown={(event) => event.stopPropagation()}
    >
      <button
        className={`agent-engine-button agent-engine-button--${engine}`}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        title="切换画布 Agent 引擎"
        onClick={toggleOpen}
      >
        <span className="agent-engine-button__icon" aria-hidden="true">
          {engine === 'codex-sidecar' ? <TerminalSquare size={15} /> : <Bot size={15} />}
        </span>
        <span className="agent-engine-button__copy">
          <strong>{engineLabel(engine)}</strong>
          <small>
            <span className={`agent-engine-status-dot is-${statusTone}`} />
            {engine === 'codex-sidecar' ? statusLabel(codexStatus) : '内置 Agent'}
          </small>
        </span>
        <span className="agent-engine-button__reasoning">
          <Gauge size={12} />
          {selectedReasoning.label}
        </span>
        <ChevronDown size={14} />
      </button>

      {open ? (
        <div className="agent-engine-cascade" role="dialog" aria-label="Agent Engine">
          <section className="agent-engine-menu agent-engine-menu--primary">
            <header className="agent-engine-menu__header">
              <div>
                <p className="eyebrow">Agent Engine</p>
                <strong>选择运行方式</strong>
              </div>
              <button
                type="button"
                className="agent-engine-icon-button"
                title="重新检测 Codex"
                onClick={() => void detectCodex()}
              >
                <RefreshCw size={14} />
              </button>
            </header>

            <div className="agent-engine-menu-group" aria-label="运行引擎">
              <button
                type="button"
                className={`agent-engine-menu-row ${engine === 'native' ? 'is-selected' : ''}`}
                onClick={() => chooseEngine('native')}
              >
                <Bot size={16} />
                <span>
                  <strong>Minflow Native</strong>
                  <small>内置画布 Agent</small>
                </span>
                {engine === 'native' ? <Check size={15} /> : null}
              </button>
              <button
                type="button"
                className={`agent-engine-menu-row ${engine === 'codex-sidecar' ? 'is-selected' : ''}`}
                onClick={() => chooseEngine('codex-sidecar')}
              >
                <TerminalSquare size={16} />
                <span>
                  <strong>Codex Sidecar</strong>
                  <small>连接本机 Codex CLI</small>
                </span>
                {engine === 'codex-sidecar' ? <Check size={15} /> : null}
              </button>
            </div>

            <div className="agent-engine-connection-grid">
              <span>状态</span>
              <strong>
                <span className={`agent-engine-status-dot is-${statusTone}`} />
                {engine === 'codex-sidecar' ? statusLabel(codexStatus) : '内置可用'}
              </strong>
              <span>版本</span>
              <strong>{codexInfo?.version || '未检测'}</strong>
              <span>命令</span>
              <strong>{codexInfo?.command || codexCommand || 'codex'}</strong>
            </div>

            <label className="agent-engine-field">
              <span>Codex CLI 路径/命令</span>
              <input
                value={codexCommand}
                spellCheck={false}
                placeholder="codex 或 C:\\...\\codex.cmd"
                onChange={(event) => setCodexCommand(event.target.value)}
                onBlur={() => void configureCodexCommand(codexCommand)}
              />
            </label>
            <label className="agent-engine-field">
              <span>Sidecar URL</span>
              <input
                value={sidecarUrl}
                spellCheck={false}
                onChange={(event) => setSidecarUrl(event.target.value)}
              />
            </label>

            {codexError ? (
              <button
                type="button"
                className="agent-engine-reconnect"
                onClick={() => void configureCodexCommand(codexCommand)}
              >
                <PlugZap size={13} />
                重新连接
              </button>
            ) : null}

            <div className="agent-engine-menu-group" aria-label="Codex 设置">
              <button
                type="button"
                className={`agent-engine-menu-row agent-engine-menu-row--submenu ${submenu === 'model' ? 'is-active' : ''}`}
                onClick={(event) => toggleSubmenu('model', event)}
              >
                <span>
                  <strong>模型</strong>
                  <small>{model}</small>
                </span>
                <ChevronRight size={15} />
              </button>
              <button
                type="button"
                className={`agent-engine-menu-row agent-engine-menu-row--submenu ${submenu === 'reasoning' ? 'is-active' : ''}`}
                onClick={(event) => toggleSubmenu('reasoning', event)}
              >
                <span>
                  <strong>推理</strong>
                  <small>{selectedReasoning.label}</small>
                </span>
                <ChevronRight size={15} />
              </button>
            </div>

            {submenu ? (
              <section
                className="agent-engine-submenu agent-engine-submenu--codex"
                style={{ top: submenuTop }}
                aria-label="Codex 设置选项"
              >
                {submenu === 'model' ? (
                  <>
                    <header className="agent-engine-submenu__header">模型</header>
                    <div className="agent-engine-select-list">
                      {codexModelOptions.map((option) => (
                        <button
                          key={option}
                          type="button"
                          className={option === model ? 'is-selected' : ''}
                          onClick={() => chooseModel(option)}
                        >
                          <span>{option}</span>
                          {option === model ? <Check size={14} /> : null}
                        </button>
                      ))}
                    </div>
                  </>
                ) : null}

                {submenu === 'reasoning' ? (
                  <>
                    <header className="agent-engine-submenu__header">推理</header>
                    <div className="agent-engine-select-list">
                      {reasoningOptions.map((option) => (
                        <button
                          key={option.value}
                          type="button"
                          className={option.value === reasoningEffort ? 'is-selected' : ''}
                          onClick={() => chooseReasoning(option.value)}
                        >
                          <span>{option.label}</span>
                          {option.value === reasoningEffort ? <Check size={14} /> : null}
                        </button>
                      ))}
                    </div>
                  </>
                ) : null}
              </section>
            ) : null}
          </section>
        </div>
      ) : null}
    </div>
  );
});
