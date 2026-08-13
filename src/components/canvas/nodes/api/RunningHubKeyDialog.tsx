import { CheckCircle2, ExternalLink, Eye, EyeOff, KeyRound, Loader2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { testVideoProvider } from '../../../../services/videoGeneration';
import type { RunningHubSite, VideoProviderConfig } from '../../../../types';
import { getRunningHubKey } from '../../../../utils/localProviderSecrets';

const RUNNINGHUB_KEY_URLS: Record<RunningHubSite, string> = {
  cn: 'https://www.runninghub.cn/enterprise-api/sharedApi',
  ai: 'https://www.runninghub.ai/enterprise-api/sharedApi',
};

const RUNNINGHUB_BASE_URLS: Record<RunningHubSite, string> = {
  cn: 'https://www.runninghub.cn',
  ai: 'https://www.runninghub.ai',
};

interface RunningHubKeyDialogProps {
  open: boolean;
  provider: VideoProviderConfig;
  onClose: () => void;
  onOpenExternal: (url: string) => void;
  onSave: (patch: Partial<VideoProviderConfig>) => void;
}

export function RunningHubKeyDialog({
  open,
  provider,
  onClose,
  onOpenExternal,
  onSave,
}: RunningHubKeyDialogProps) {
  const [site, setSite] = useState<RunningHubSite>(provider.runningHubSite ?? 'cn');
  const [draftKey, setDraftKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [checking, setChecking] = useState(false);
  const [checkResult, setCheckResult] = useState<{ ok: boolean; message: string }>();
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const nextSite = provider.runningHubSite ?? 'cn';
    setSite(nextSite);
    setDraftKey(getRunningHubKey(nextSite, provider.id) || provider.apiKey || '');
    setShowKey(false);
    setCheckResult(undefined);
    window.setTimeout(() => inputRef.current?.focus(), 0);
  }, [open, provider.id, provider.runningHubSite, provider.apiKey]);

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !checking) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [checking, onClose, open]);

  if (!open) return null;

  const selectSite = (nextSite: RunningHubSite) => {
    setSite(nextSite);
    setDraftKey(getRunningHubKey(nextSite, provider.id));
    setCheckResult(undefined);
  };
  const patch = (): Partial<VideoProviderConfig> => ({
    runningHubSite: site,
    baseUrl: RUNNINGHUB_BASE_URLS[site],
    apiKey: draftKey.trim(),
  });
  const configured = (targetSite: RunningHubSite) => Boolean(
    targetSite === site ? draftKey.trim() : getRunningHubKey(targetSite, provider.id).trim(),
  );

  const save = () => {
    onSave(patch());
    onClose();
  };

  const saveAndCheck = async () => {
    const apiKey = draftKey.trim();
    if (!apiKey || checking) return;
    const nextProvider = { ...provider, ...patch() };
    onSave(patch());
    setChecking(true);
    setCheckResult(undefined);
    try {
      const result = await testVideoProvider(nextProvider);
      setCheckResult({ ok: result.ok, message: result.message });
    } catch (error) {
      setCheckResult({ ok: false, message: error instanceof Error ? error.message : String(error) });
    } finally {
      setChecking(false);
    }
  };

  return createPortal(
    <div
      className="runninghub-key-dialog__backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.currentTarget === event.target && !checking) onClose();
      }}
    >
      <section
        className="runninghub-key-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="runninghub-key-dialog-title"
      >
        <header className="runninghub-key-dialog__head">
          <div>
            <span>账号设置</span>
            <h2 id="runninghub-key-dialog-title">RunningHub Key</h2>
            <p>选择站点、粘贴 Key 并保存，授权画布使用你的 RunningHub 账户。</p>
          </div>
          <button type="button" className="runninghub-key-dialog__icon-button" title="关闭" onClick={onClose}>
            <X size={18} />
          </button>
        </header>

        <div className="runninghub-key-dialog__body">
          <strong className="runninghub-key-dialog__section-title">选择站点</strong>
          <div className="runninghub-key-dialog__sites" role="radiogroup" aria-label="RunningHub 站点">
            {([
              ['cn', '国内站 · cn', 'runninghub.cn'],
              ['ai', '国际站 · ai', 'runninghub.ai'],
            ] as const).map(([value, label, host]) => (
              <button
                type="button"
                key={value}
                role="radio"
                aria-checked={site === value}
                className={`runninghub-key-dialog__site ${site === value ? 'is-active' : ''}`}
                onClick={() => selectSite(value)}
              >
                <span>{label}</span>
                <strong>{host}</strong>
                <small>{configured(value) ? <><CheckCircle2 size={13} /> 已配置 Key</> : '尚未配置 Key'}</small>
              </button>
            ))}
          </div>

          <div className="runninghub-key-dialog__links">
            <button type="button" onClick={() => onOpenExternal(RUNNINGHUB_KEY_URLS.cn)}>
              获取国内站 Key <ExternalLink size={13} />
            </button>
            <button type="button" onClick={() => onOpenExternal(RUNNINGHUB_KEY_URLS.ai)}>
              获取国际站 Key <ExternalLink size={13} />
            </button>
          </div>

          <label className="runninghub-key-dialog__key-field">
            <span><KeyRound size={15} /> {site === 'cn' ? '国内站' : '国际站'} API Key</span>
            <div>
              <input
                ref={inputRef}
                type={showKey ? 'text' : 'password'}
                value={draftKey}
                placeholder={`粘贴${site === 'cn' ? '国内站' : '国际站'} API Key`}
                autoComplete="off"
                spellCheck={false}
                onChange={(event) => {
                  setDraftKey(event.target.value);
                  setCheckResult(undefined);
                }}
              />
              <button type="button" title={showKey ? '隐藏 Key' : '显示 Key'} onClick={() => setShowKey((value) => !value)}>
                {showKey ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
            <small>Key 仅保存在本机浏览器，不写入画布项目文件。H3 工作流预设安装完成后，生成费用从该 RunningHub 账户的 H 币余额扣除。</small>
          </label>

          {checkResult ? (
            <p className={`runninghub-key-dialog__result ${checkResult.ok ? 'is-success' : 'is-error'}`} role="status">
              {checkResult.message}
            </p>
          ) : null}
        </div>

        <footer className="runninghub-key-dialog__footer">
          <button type="button" className="runninghub-key-dialog__secondary" disabled={checking} onClick={onClose}>取消</button>
          <button type="button" className="runninghub-key-dialog__secondary" disabled={!draftKey.trim() || checking} onClick={saveAndCheck}>
            {checking ? <Loader2 className="runninghub-key-dialog__spinner" size={15} /> : <CheckCircle2 size={15} />}
            {checking ? '检查中' : '保存并检查余额'}
          </button>
          <button type="button" className="runninghub-key-dialog__primary" disabled={!draftKey.trim() || checking} onClick={save}>保存</button>
        </footer>
      </section>
    </div>,
    document.body,
  );
}
