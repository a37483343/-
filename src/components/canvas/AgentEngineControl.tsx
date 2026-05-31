import {
  Bot,
  Check,
  ChevronDown,
  ChevronRight,
  Gauge,
  KeyRound,
  Loader2,
  PlugZap,
  RefreshCw,
  Settings2,
  TerminalSquare,
  Zap,
} from 'lucide-react';
import { memo, useEffect, useRef, useState, type MouseEvent } from 'react';
import { CODEX_MODEL_OPTIONS, codexModelLabel, codexModelSupportsFastMode } from '../../codex/codexModels';
import {
  DEFAULT_CODEX_API_BASE_URL,
  useAgentEngineStore,
  type CodexConnectionStatus,
} from '../../store/agentEngineStore';
import type { CanvasAgentEngine, CanvasCodexAuthMode, CanvasCodexReasoningEffort, CanvasCodexSpeed } from '../../types';

type AgentSubmenu = 'model' | 'reasoning' | 'speed' | null;

const reasoningOptions: Array<{ value: CanvasCodexReasoningEffort; label: string }> = [
  { value: 'low', label: '低' },
  { value: 'medium', label: '中' },
  { value: 'high', label: '高' },
  { value: 'xhigh', label: '超高' },
];

const speedOptions: Array<{ value: CanvasCodexSpeed; label: string; description: string }> = [
  { value: 'balanced', label: '标准', description: '默认速度' },
  { value: 'fast', label: '快速', description: '1.5x speed, increased usage' },
];

function statusLabel(status: CodexConnectionStatus) {
  if (status === 'ready') return '已连接';
  if (status === 'detecting') return '检测中';
  if (status === 'starting') return '启动中';
  if (status === 'reconnecting') return '重连中';
  if (status === 'offline') return '未连接';
  if (status === 'error') return '异常';
  return '待连接';
}

function engineLabel(engine: CanvasAgentEngine) {
  return engine === 'codex-sidecar' ? 'Codex' : 'Native';
}

function authModeLabel(mode: CanvasCodexAuthMode) {
  return mode === 'independent' ? '独立模式' : '默认模式';
}

export const AgentEngineControl = memo(function AgentEngineControl({ projectId }: { projectId?: string }) {
  const engine = useAgentEngineStore((state) => state.engine);
  const codexAuthMode = useAgentEngineStore((state) => state.codexAuthMode);
  const reasoningEffort = useAgentEngineStore((state) => state.reasoningEffort);
  const speed = useAgentEngineStore((state) => state.speed);
  const model = useAgentEngineStore((state) => state.model);
  const sidecarUrl = useAgentEngineStore((state) => state.sidecarUrl);
  const codexCommand = useAgentEngineStore((state) => state.codexCommand);
  const independentBaseUrl = useAgentEngineStore((state) => state.independentBaseUrl);
  const independentApiKey = useAgentEngineStore((state) => state.independentApiKey);
  const independentQuotaLabel = useAgentEngineStore((state) => state.independentQuotaLabel);
  const codexStatus = useAgentEngineStore((state) => state.codexStatus);
  const codexInfo = useAgentEngineStore((state) => state.codexInfo);
  const codexError = useAgentEngineStore((state) => state.codexError);
  const setEngine = useAgentEngineStore((state) => state.setEngine);
  const setCodexAuthMode = useAgentEngineStore((state) => state.setCodexAuthMode);
  const setReasoningEffort = useAgentEngineStore((state) => state.setReasoningEffort);
  const setSpeed = useAgentEngineStore((state) => state.setSpeed);
  const setModel = useAgentEngineStore((state) => state.setModel);
  const setSidecarUrl = useAgentEngineStore((state) => state.setSidecarUrl);
  const setCodexCommand = useAgentEngineStore((state) => state.setCodexCommand);
  const setIndependentBaseUrl = useAgentEngineStore((state) => state.setIndependentBaseUrl);
  const setIndependentApiKey = useAgentEngineStore((state) => state.setIndependentApiKey);
  const setIndependentQuotaLabel = useAgentEngineStore((state) => state.setIndependentQuotaLabel);
  const configureCodexCommand = useAgentEngineStore((state) => state.configureCodexCommand);
  const detectCodex = useAgentEngineStore((state) => state.detectCodex);
  const recoverCodex = useAgentEngineStore((state) => state.recoverCodex);
  const [open, setOpen] = useState(false);
  const [submenu, setSubmenu] = useState<AgentSubmenu>(null);
  const [submenuTop, setSubmenuTop] = useState(0);
  const [showAdvanced, setShowAdvanced] = useState(false);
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

  useEffect(() => {
    if (codexStatus === 'idle') {
      void detectCodex();
    }
  }, [codexStatus, detectCodex]);

  const selectedReasoning = reasoningOptions.find((option) => option.value === reasoningEffort) ?? reasoningOptions[2];
  const effectiveSpeed: CanvasCodexSpeed = speed === 'fast' ? 'fast' : 'balanced';
  const selectedSpeed = speedOptions.find((option) => option.value === effectiveSpeed) ?? speedOptions[0];
  const detectingCodex = codexStatus === 'detecting' || codexStatus === 'reconnecting';
  const fastModeSupported = codexModelSupportsFastMode(model);
  const independentReady = Boolean(independentBaseUrl.trim() && independentApiKey.trim());
  const statusTone = engine === 'native'
    ? 'native'
    : codexStatus === 'ready'
      ? 'ready'
      : codexStatus === 'detecting' || codexStatus === 'starting' || codexStatus === 'reconnecting'
        ? 'pending'
        : 'error';
  const authTone = codexAuthMode === 'independent'
    ? independentReady
      ? 'ready'
      : 'error'
    : statusTone;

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

  function chooseAuthMode(nextMode: CanvasCodexAuthMode) {
    setCodexAuthMode(nextMode);
    if (engine !== 'codex-sidecar') {
      setEngine('codex-sidecar');
      void detectCodex();
    }
    setSubmenu(null);
  }

  function chooseModel(nextModel: string) {
    setModel(nextModel);
    closePicker();
  }

  function chooseReasoning(nextReasoning: CanvasCodexReasoningEffort) {
    setReasoningEffort(nextReasoning);
    closePicker();
  }

  function chooseSpeed(nextSpeed: CanvasCodexSpeed) {
    if (codexAuthMode !== 'default' || (nextSpeed === 'fast' && !fastModeSupported)) {
      return;
    }
    setSpeed(nextSpeed);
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

  function recoverOrDetectCodex() {
    if (projectId) {
      void recoverCodex(projectId);
      return;
    }
    void detectCodex();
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
            <span className={`agent-engine-status-dot is-${authTone}`} />
            {engine === 'codex-sidecar' ? authModeLabel(codexAuthMode) : '内置 Agent'}
          </small>
        </span>
        <span className="agent-engine-button__reasoning">
          <Gauge size={12} />
          {selectedReasoning.label}
        </span>
        {engine === 'codex-sidecar' && codexAuthMode === 'default' ? (
          <span className="agent-engine-button__reasoning">
            <Zap size={12} />
            {effectiveSpeed === 'fast' && fastModeSupported ? '快速' : '标准'}
          </span>
        ) : null}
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
                title={detectingCodex ? '正在检测 Codex' : '重新检测 Codex'}
                aria-label={detectingCodex ? '正在检测 Codex' : '重新检测 Codex'}
                onClick={recoverOrDetectCodex}
              >
                {detectingCodex ? <Loader2 className="is-spinning" size={14} /> : <RefreshCw size={14} />}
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

            <div className="agent-engine-mode-tabs" role="tablist" aria-label="Codex 认证模式">
              <button
                type="button"
                role="tab"
                aria-selected={codexAuthMode === 'default'}
                className={codexAuthMode === 'default' ? 'is-selected' : ''}
                onClick={() => chooseAuthMode('default')}
              >
                默认模式
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={codexAuthMode === 'independent'}
                className={codexAuthMode === 'independent' ? 'is-selected' : ''}
                onClick={() => chooseAuthMode('independent')}
              >
                独立模式
              </button>
            </div>

            <div className="agent-engine-connection-grid">
              <span>连接</span>
              <strong>
                <span className={`agent-engine-status-dot is-${statusTone}`} />
                {engine === 'codex-sidecar' ? statusLabel(codexStatus) : '内置可用'}
              </strong>
              <span>版本</span>
              <strong>{codexInfo?.version || '未检测'}</strong>
              <span>额度</span>
              <strong>{codexAuthMode === 'independent' ? independentQuotaLabel || '独立 API' : '本机 Codex'}</strong>
            </div>

            {codexAuthMode === 'default' ? (
              <div className={`agent-engine-auto-card is-${statusTone}`}>
                <span className={`agent-engine-status-dot is-${statusTone}`} />
                <div>
                  <strong>自动识别本机 Codex</strong>
                  <small>{codexStatus === 'ready' ? '已在画布内完成连接，无需填写路径。' : '打开 EXE 后会自动启动连接器并扫描本机 Codex。'}</small>
                </div>
              </div>
            ) : (
              <>
                <label className="agent-engine-field">
                  <span>API Base URL</span>
                  <input
                    value={independentBaseUrl}
                    spellCheck={false}
                    placeholder={DEFAULT_CODEX_API_BASE_URL}
                    onChange={(event) => setIndependentBaseUrl(event.target.value)}
                  />
                </label>
                <label className="agent-engine-field">
                  <span>API Key</span>
                  <input
                    value={independentApiKey}
                    type="password"
                    spellCheck={false}
                    placeholder="sk-..."
                    onChange={(event) => setIndependentApiKey(event.target.value)}
                  />
                </label>
                <label className="agent-engine-field">
                  <span>额度标签</span>
                  <input
                    value={independentQuotaLabel}
                    spellCheck={false}
                    placeholder="例如：公司额度 / 测试额度"
                    onChange={(event) => setIndependentQuotaLabel(event.target.value)}
                  />
                </label>
              </>
            )}

            <button
              type="button"
              className="agent-engine-advanced-toggle"
              aria-expanded={showAdvanced}
              onClick={() => setShowAdvanced((value) => !value)}
            >
              <Settings2 size={13} />
              <span>{showAdvanced ? '收起高级排障' : '高级排障'}</span>
              <ChevronDown size={13} />
            </button>

            {showAdvanced ? (
              <div className="agent-engine-advanced-grid">
                {codexAuthMode === 'default' ? (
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
                ) : null}
                <label className="agent-engine-field">
                  <span>Sidecar URL</span>
                  <input
                    value={sidecarUrl}
                    spellCheck={false}
                    onChange={(event) => setSidecarUrl(event.target.value)}
                  />
                </label>
              </div>
            ) : null}

            {codexError ? (
              <button
                type="button"
                className="agent-engine-reconnect"
                onClick={recoverOrDetectCodex}
              >
                <PlugZap size={13} />
                重新连接
              </button>
            ) : null}

            {codexAuthMode === 'independent' && !independentReady ? (
              <div className="agent-engine-auth-warning">
                <KeyRound size={13} />
                <span>独立模式需要 API Base URL 和 API Key，运行 Codex Agent 时会单独注入到 Sidecar。</span>
              </div>
            ) : null}

            <div className="agent-engine-menu-group" aria-label="Codex 设置">
              <button
                type="button"
                className={`agent-engine-menu-row agent-engine-menu-row--submenu ${submenu === 'model' ? 'is-active' : ''}`}
                onClick={(event) => toggleSubmenu('model', event)}
              >
                <span>
                  <strong>模型</strong>
                  <small>{codexModelLabel(model)}</small>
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
              <button
                type="button"
                className={`agent-engine-menu-row agent-engine-menu-row--submenu ${submenu === 'speed' ? 'is-active' : ''} ${codexAuthMode === 'independent' ? 'is-disabled' : ''}`}
                disabled={codexAuthMode === 'independent'}
                onClick={(event) => toggleSubmenu('speed', event)}
              >
                <span>
                  <strong>速度</strong>
                  <small>
                    {codexAuthMode === 'independent'
                      ? '独立 API 使用标准速度'
                      : effectiveSpeed === 'fast' && !fastModeSupported
                        ? '标准（当前模型不支持快速）'
                        : selectedSpeed.label}
                  </small>
                </span>
                {codexAuthMode === 'default' ? <ChevronRight size={15} /> : null}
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
                      {CODEX_MODEL_OPTIONS.map((option) => (
                        <button
                          key={option.model}
                          type="button"
                          className={option.model === model ? 'is-selected' : ''}
                          onClick={() => chooseModel(option.model)}
                        >
                          <span>{option.label}</span>
                          {option.model === model ? <Check size={14} /> : null}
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

                {submenu === 'speed' ? (
                  <>
                    <header className="agent-engine-submenu__header">速度</header>
                    <div className="agent-engine-select-list">
                      {speedOptions.map((option) => {
                        const disabled = option.value === 'fast' && !fastModeSupported;
                        return (
                          <button
                            key={option.value}
                            type="button"
                            className={option.value === effectiveSpeed ? 'is-selected' : ''}
                            disabled={disabled}
                            title={disabled ? '当前模型不支持 Codex 快速模式' : option.description}
                            onClick={() => chooseSpeed(option.value)}
                          >
                            <span>
                              <strong>{option.label}</strong>
                              <small>{disabled ? '当前模型不支持' : option.description}</small>
                            </span>
                            {option.value === effectiveSpeed ? <Check size={14} /> : null}
                          </button>
                        );
                      })}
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
