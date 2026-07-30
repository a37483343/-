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
import { useEffect, useId, useRef, useState } from 'react';
import { CODEX_MODEL_OPTIONS, codexModelLabel, codexModelSupportsFastMode } from '../../codex/codexModels';
import {
  DEFAULT_CODEX_API_BASE_URL,
  useAgentEngineStore,
  type CodexConnectionStatus,
} from '../../store/agentEngineStore';
import type {
  CanvasAgentEngine,
  CanvasCodexAuthMode,
  CanvasCodexReasoningEffort,
  CanvasCodexSpeed,
} from '../../types';

interface AgentEngineControlProps {
  onCodexSelected?: () => void;
}

const REASONING_OPTIONS: Array<{ value: CanvasCodexReasoningEffort; label: string }> = [
  { value: 'low', label: '低' },
  { value: 'medium', label: '中' },
  { value: 'high', label: '高' },
  { value: 'xhigh', label: '超高' },
  { value: 'max', label: '最大' },
];

const SPEED_OPTIONS: Array<{ value: CanvasCodexSpeed; label: string; detail: string }> = [
  { value: 'balanced', label: '标准', detail: '默认速度' },
  { value: 'fast', label: '快速', detail: '1.5 倍速度，会增加用量' },
];

function statusLabel(status: CodexConnectionStatus) {
  if (status === 'ready') return '已连接';
  if (status === 'detecting') return '检测中';
  if (status === 'starting') return '启动中';
  if (status === 'reconnecting') return '重连中';
  if (status === 'offline') return '未连接';
  if (status === 'error') return '连接异常';
  return '待检测';
}

function statusTone(status: CodexConnectionStatus) {
  if (status === 'ready') return 'ready';
  if (status === 'detecting' || status === 'starting' || status === 'reconnecting') return 'pending';
  if (status === 'offline' || status === 'error') return 'error';
  return 'idle';
}

function reasoningLabel(reasoningEffort: CanvasCodexReasoningEffort) {
  return REASONING_OPTIONS.find((option) => option.value === reasoningEffort)?.label ?? '高';
}

export function AgentEngineControl({ onCodexSelected }: AgentEngineControlProps) {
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

  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuId = useId();
  const [open, setOpen] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [savingAdvanced, setSavingAdvanced] = useState(false);
  const [draftSidecarUrl, setDraftSidecarUrl] = useState(sidecarUrl);
  const [draftCodexCommand, setDraftCodexCommand] = useState(codexCommand);
  const [draftIndependentBaseUrl, setDraftIndependentBaseUrl] = useState(independentBaseUrl);
  const [draftIndependentApiKey, setDraftIndependentApiKey] = useState(independentApiKey);
  const [draftIndependentQuotaLabel, setDraftIndependentQuotaLabel] = useState(independentQuotaLabel);

  const codexMode = engine === 'codex-sidecar';
  const effectiveSpeed: CanvasCodexSpeed = speed === 'fast' ? 'fast' : 'balanced';
  const fastModeSupported = codexModelSupportsFastMode(model);
  const independentReady = Boolean(independentBaseUrl.trim() && independentApiKey.trim());
  const tone = codexMode ? statusTone(codexStatus) : 'native';
  const authLabel = codexAuthMode === 'independent'
    ? independentQuotaLabel || '独立 API'
    : '本机 Codex';
  const busy = codexStatus === 'detecting' || codexStatus === 'starting' || codexStatus === 'reconnecting';

  useEffect(() => {
    if (open) return;
    setDraftSidecarUrl(sidecarUrl);
    setDraftCodexCommand(codexCommand);
    setDraftIndependentBaseUrl(independentBaseUrl);
    setDraftIndependentApiKey(independentApiKey);
    setDraftIndependentQuotaLabel(independentQuotaLabel);
  }, [codexCommand, independentApiKey, independentBaseUrl, independentQuotaLabel, open, sidecarUrl]);

  useEffect(() => {
    if (!open) return undefined;

    function closeOnOutsidePointer(event: PointerEvent) {
      if (event.target instanceof Node && rootRef.current?.contains(event.target)) return;
      setOpen(false);
    }

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      setOpen(false);
      triggerRef.current?.focus();
    }

    window.addEventListener('pointerdown', closeOnOutsidePointer);
    window.addEventListener('keydown', closeOnEscape);
    return () => {
      window.removeEventListener('pointerdown', closeOnOutsidePointer);
      window.removeEventListener('keydown', closeOnEscape);
    };
  }, [open]);

  useEffect(() => {
    if (open && codexMode && codexStatus === 'idle') {
      void detectCodex();
    }
  }, [codexMode, codexStatus, detectCodex, open]);

  function activateCodex() {
    if (!codexMode) {
      setEngine('codex-sidecar');
    }
    onCodexSelected?.();
  }

  function chooseEngine(nextEngine: CanvasAgentEngine) {
    if (nextEngine === 'codex-sidecar') {
      activateCodex();
      return;
    }
    setEngine('native');
  }

  function chooseAuthMode(nextMode: CanvasCodexAuthMode) {
    activateCodex();
    setCodexAuthMode(nextMode);
  }

  function chooseModel(nextModel: string) {
    activateCodex();
    setModel(nextModel);
    if (effectiveSpeed === 'fast' && !codexModelSupportsFastMode(nextModel)) {
      setSpeed('balanced');
    }
  }

  function chooseReasoning(nextReasoning: CanvasCodexReasoningEffort) {
    activateCodex();
    setReasoningEffort(nextReasoning);
  }

  function chooseSpeed(nextSpeed: CanvasCodexSpeed) {
    if (codexAuthMode !== 'default' || (nextSpeed === 'fast' && !fastModeSupported)) return;
    activateCodex();
    setSpeed(nextSpeed);
  }

  async function refreshCodex() {
    if (!codexMode) {
      activateCodex();
      return;
    }
    activateCodex();
    await recoverCodex();
  }

  async function saveAdvancedSettings() {
    setSavingAdvanced(true);
    try {
      activateCodex();
      if (codexAuthMode === 'default') {
        setSidecarUrl(draftSidecarUrl);
        setCodexCommand(draftCodexCommand);
        await configureCodexCommand(draftCodexCommand);
        return;
      }
      setIndependentBaseUrl(draftIndependentBaseUrl || DEFAULT_CODEX_API_BASE_URL);
      setIndependentApiKey(draftIndependentApiKey);
      setIndependentQuotaLabel(draftIndependentQuotaLabel);
    } finally {
      setSavingAdvanced(false);
    }
  }

  return (
    <div
      ref={rootRef}
      className="agent-engine-control"
      onPointerDown={(event) => event.stopPropagation()}
    >
      <button
        ref={triggerRef}
        type="button"
        className={`agent-engine-button agent-engine-button--${engine} ${open ? 'is-active' : ''}`}
        aria-haspopup="dialog"
        aria-controls={menuId}
        aria-expanded={open}
        title="切换和配置 Codex 运行方式"
        onClick={() => setOpen((value) => !value)}
      >
        <span className="agent-engine-button__icon" aria-hidden="true">
          {codexMode ? <TerminalSquare size={16} /> : <Bot size={16} />}
        </span>
        <span className="agent-engine-button__copy">
          <strong>{codexMode ? 'Codex' : 'Agent'}</strong>
          <small>
            <i className={`agent-engine-status-dot is-${tone}`} aria-hidden="true" />
            {codexMode ? authLabel : '画布原生 · 可切换 Codex'}
          </small>
        </span>
        {codexMode ? (
          <>
            <span className="agent-engine-button__badge is-model">{codexModelLabel(model)}</span>
            <span className="agent-engine-button__badge is-reasoning">{reasoningLabel(reasoningEffort)}</span>
            {codexAuthMode === 'default' ? (
              <span className="agent-engine-button__speed">{effectiveSpeed === 'fast' && fastModeSupported ? '快速' : '标准'}</span>
            ) : null}
          </>
        ) : (
          <span className="agent-engine-button__badge is-codex-hint">Codex</span>
        )}
        <ChevronDown className="agent-engine-button__chevron" size={14} aria-hidden="true" />
      </button>

      {open ? (
        <section id={menuId} className="agent-engine-menu" role="dialog" aria-label="Codex 运行设置">
          <header className="agent-engine-menu__header">
            <div>
              <p className="eyebrow">Agent Engine</p>
              <strong>Codex 运行设置</strong>
            </div>
            <div className={`agent-engine-menu__connection is-${codexMode ? statusTone(codexStatus) : 'native'}`}>
              <i className={`agent-engine-status-dot is-${codexMode ? statusTone(codexStatus) : 'native'}`} aria-hidden="true" />
              <span>{codexMode ? statusLabel(codexStatus) : '画布原生'}</span>
            </div>
          </header>

          <div className="agent-engine-segmented" role="group" aria-label="运行引擎">
            <button
              type="button"
              className={engine === 'native' ? 'is-selected' : ''}
              aria-pressed={engine === 'native'}
              onClick={() => chooseEngine('native')}
            >
              <Bot size={14} />
              画布原生
            </button>
            <button
              type="button"
              className={codexMode ? 'is-selected' : ''}
              aria-pressed={codexMode}
              onClick={() => chooseEngine('codex-sidecar')}
            >
              <TerminalSquare size={14} />
              Codex Sidecar
            </button>
          </div>

          {!codexMode ? (
            <p className="agent-engine-menu__hint">调整下方 Codex 设置时会自动切换到 Codex Sidecar。</p>
          ) : null}

          <div className="agent-engine-setting-row">
            <span>模式</span>
            <div className="agent-engine-setting-row__control agent-engine-setting-row__control--two" role="group" aria-label="Codex 认证模式">
              <button
                type="button"
                className={codexAuthMode === 'default' ? 'is-selected' : ''}
                aria-pressed={codexAuthMode === 'default'}
                onClick={() => chooseAuthMode('default')}
              >
                <PlugZap size={13} />
                本机 Codex
              </button>
              <button
                type="button"
                className={codexAuthMode === 'independent' ? 'is-selected' : ''}
                aria-pressed={codexAuthMode === 'independent'}
                onClick={() => chooseAuthMode('independent')}
              >
                <KeyRound size={13} />
                独立 API
              </button>
            </div>
          </div>

          <label className="agent-engine-setting-row">
            <span>模型</span>
            <select value={model} onChange={(event) => chooseModel(event.target.value)}>
              {CODEX_MODEL_OPTIONS.map((option) => (
                <option key={option.model} value={option.model}>{option.label}</option>
              ))}
            </select>
          </label>

          <div className="agent-engine-setting-row">
            <span><Gauge size={13} /> 推理</span>
            <div className="agent-engine-setting-row__control" role="group" aria-label="推理强度">
              {REASONING_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  className={reasoningEffort === option.value ? 'is-selected' : ''}
                  aria-pressed={reasoningEffort === option.value}
                  onClick={() => chooseReasoning(option.value)}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          <div className="agent-engine-setting-row">
            <span><Zap size={13} /> 速度</span>
            <div className="agent-engine-setting-row__control agent-engine-setting-row__control--two" role="group" aria-label="Codex 速度">
              {SPEED_OPTIONS.map((option) => {
                const disabled = codexAuthMode !== 'default' || (option.value === 'fast' && !fastModeSupported);
                return (
                  <button
                    key={option.value}
                    type="button"
                    className={effectiveSpeed === option.value ? 'is-selected' : ''}
                    aria-pressed={effectiveSpeed === option.value}
                    disabled={disabled}
                    title={disabled ? '独立 API 或当前模型不支持 Codex 快速模式' : option.detail}
                    onClick={() => chooseSpeed(option.value)}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className={`agent-engine-auto-card is-${codexAuthMode === 'independent' ? independentReady ? 'ready' : 'error' : statusTone(codexStatus)}`}>
            <i className={`agent-engine-status-dot is-${codexAuthMode === 'independent' ? independentReady ? 'ready' : 'error' : statusTone(codexStatus)}`} aria-hidden="true" />
            <div>
              <strong>{codexAuthMode === 'default' ? '自动识别本机 Codex' : independentQuotaLabel || '独立 API'}</strong>
              <small>
                {codexAuthMode === 'default'
                  ? codexStatus === 'ready'
                    ? `${codexInfo?.version ? `Codex ${codexInfo.version} · ` : ''}已连接，无需填写路径`
                    : codexError || '启动连接器后自动扫描本机 Codex CLI。'
                  : independentReady
                    ? independentBaseUrl
                    : '请在高级设置中填写 API Base URL 和 API Key。'}
              </small>
            </div>
            {codexAuthMode === 'default' ? (
              <button type="button" title="重新检测本机 Codex" aria-label="重新检测本机 Codex" disabled={busy} onClick={() => void refreshCodex()}>
                {busy ? <Loader2 className="is-spinning" size={14} /> : <RefreshCw size={14} />}
              </button>
            ) : null}
          </div>

          <button
            type="button"
            className="agent-engine-advanced-trigger"
            aria-expanded={advancedOpen}
            onClick={() => setAdvancedOpen((value) => !value)}
          >
            <Settings2 size={14} />
            <span>高级设置</span>
            <small>{codexAuthMode === 'default' ? 'CLI 路径与连接器' : '独立 API 与额度'}</small>
            <ChevronRight className={advancedOpen ? 'is-open' : ''} size={14} aria-hidden="true" />
          </button>

          {advancedOpen ? (
            <div className="agent-engine-advanced-panel">
              {codexAuthMode === 'default' ? (
                <>
                  <label className="agent-engine-field">
                    <span>连接器地址</span>
                    <input
                      value={draftSidecarUrl}
                      spellCheck={false}
                      placeholder="http://127.0.0.1:17677"
                      onChange={(event) => setDraftSidecarUrl(event.target.value)}
                    />
                  </label>
                  <label className="agent-engine-field">
                    <span>Codex CLI 命令或完整路径</span>
                    <input
                      value={draftCodexCommand}
                      spellCheck={false}
                      placeholder="codex"
                      onChange={(event) => setDraftCodexCommand(event.target.value)}
                    />
                  </label>
                </>
              ) : (
                <>
                  <label className="agent-engine-field">
                    <span>API Base URL</span>
                    <input
                      value={draftIndependentBaseUrl}
                      spellCheck={false}
                      placeholder={DEFAULT_CODEX_API_BASE_URL}
                      onChange={(event) => setDraftIndependentBaseUrl(event.target.value)}
                    />
                  </label>
                  <label className="agent-engine-field">
                    <span>API Key</span>
                    <input
                      value={draftIndependentApiKey}
                      type="password"
                      autoComplete="off"
                      spellCheck={false}
                      placeholder="sk-..."
                      onChange={(event) => setDraftIndependentApiKey(event.target.value)}
                    />
                  </label>
                  <label className="agent-engine-field">
                    <span>额度标签</span>
                    <input
                      value={draftIndependentQuotaLabel}
                      placeholder="例如：公司额度"
                      onChange={(event) => setDraftIndependentQuotaLabel(event.target.value)}
                    />
                  </label>
                </>
              )}
              <button
                type="button"
                className="agent-engine-save-button"
                disabled={savingAdvanced}
                onClick={() => void saveAdvancedSettings()}
              >
                {savingAdvanced ? <Loader2 className="is-spinning" size={14} /> : <Check size={14} />}
                {codexAuthMode === 'default' ? '保存并检测' : '保存独立 API'}
              </button>
            </div>
          ) : null}

          {codexError && codexAuthMode === 'default' && codexStatus === 'error' ? (
            <p className="agent-engine-error" role="alert">{codexError}</p>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
