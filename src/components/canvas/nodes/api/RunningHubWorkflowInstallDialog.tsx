import { CheckCircle2, Download, ExternalLink, Loader2, Search, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  discoverRunningHubH3Apps,
  inspectRunningHubH3App,
  type RunningHubH3AppCandidate,
  type RunningHubH3InstallMode,
} from '../../../../services/videoGeneration';
import type { RunningHubVideoAppConfig, VideoProviderConfig } from '../../../../types';

const MODE_META: Array<{
  mode: RunningHubH3InstallMode;
  appKey: 'textToVideo' | 'firstLastFrame' | 'omniReference';
  mappingKey: 'textToVideoMapping' | 'firstLastFrameMapping' | 'omniReferenceMapping';
  label: string;
  description: string;
}> = [
  { mode: 'text-to-video', appKey: 'textToVideo', mappingKey: 'textToVideoMapping', label: '文生视频', description: '纯提示词生成视频' },
  { mode: 'first-last-frame', appKey: 'firstLastFrame', mappingKey: 'firstLastFrameMapping', label: '首尾帧', description: '首帧与尾帧控制' },
  { mode: 'omni-reference', appKey: 'omniReference', mappingKey: 'omniReferenceMapping', label: '多参考', description: '图片、视频或音频参考' },
];

interface RunningHubWorkflowInstallDialogProps {
  open: boolean;
  provider: VideoProviderConfig;
  onClose: () => void;
  onInstall: (apps: RunningHubVideoAppConfig) => void;
  onOpenExternal: (url: string) => void;
}

function initialInputs(apps?: RunningHubVideoAppConfig) {
  return {
    'text-to-video': apps?.textToVideo ?? '',
    'first-last-frame': apps?.firstLastFrame ?? '',
    'omni-reference': apps?.omniReference ?? '',
  } satisfies Record<RunningHubH3InstallMode, string>;
}

export function RunningHubWorkflowInstallDialog({
  open,
  provider,
  onClose,
  onInstall,
  onOpenExternal,
}: RunningHubWorkflowInstallDialogProps) {
  const [inputs, setInputs] = useState(() => initialInputs(provider.runningHubApps));
  const [candidates, setCandidates] = useState<RunningHubH3AppCandidate[]>([]);
  const [discovering, setDiscovering] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [message, setMessage] = useState<{ tone: 'info' | 'success' | 'error'; text: string }>();
  const hasInput = useMemo(() => Object.values(inputs).some((value) => value.trim()), [inputs]);

  useEffect(() => {
    if (!open) return;
    setInputs(initialInputs(provider.runningHubApps));
    setCandidates([]);
    setMessage(undefined);
  }, [open, provider.runningHubApps]);

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !installing && !discovering) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [discovering, installing, onClose, open]);

  if (!open) return null;

  const discover = async () => {
    if (!provider.apiKey.trim() || discovering) return;
    setDiscovering(true);
    setMessage(undefined);
    try {
      const apps = await discoverRunningHubH3Apps(provider);
      setCandidates(apps);
      if (!apps.length) {
        setMessage({ tone: 'info', text: '官方推荐目录暂未找到 MiniMax H3 App。请从 RunningHub 打开你要使用的 H3 AI App，并把页面链接粘贴到下方。' });
        return;
      }
      setInputs((current) => {
        const next = { ...current };
        MODE_META.forEach(({ mode }) => {
          const match = apps.find((app) => app.modeHint === mode);
          if (match && !next[mode].trim()) next[mode] = match.webappId;
        });
        return next;
      });
      setMessage({ tone: 'success', text: `找到 ${apps.length} 个 H3 候选 App，已按能力填入；请确认后安装。` });
    } catch (error) {
      setMessage({ tone: 'error', text: error instanceof Error ? error.message : String(error) });
    } finally {
      setDiscovering(false);
    }
  };

  const install = async () => {
    if (!hasInput || installing) return;
    setInstalling(true);
    setMessage(undefined);
    try {
      const requested = MODE_META.filter(({ mode }) => inputs[mode].trim());
      const inspections = await Promise.all(requested.map(async (meta) => ({
        meta,
        inspection: await inspectRunningHubH3App(provider, inputs[meta.mode].trim(), meta.mode),
      })));
      const next: RunningHubVideoAppConfig = {
        ...provider.runningHubApps,
        instanceType: provider.runningHubApps?.instanceType ?? 'default',
      };
      const warnings: string[] = [];
      inspections.forEach(({ meta, inspection }) => {
        next[meta.appKey] = inspection.webappId;
        next[meta.mappingKey] = inspection.mapping;
        warnings.push(...inspection.warnings.map((warning) => `${meta.label}：${warning}`));
      });
      onInstall(next);
      if (warnings.length) {
        setMessage({ tone: 'info', text: `已读取并保存，但需要在高级设置中确认：${warnings.join('；')}` });
      } else {
        setMessage({ tone: 'success', text: `已安装 ${inspections.length} 个 H3 工作流，节点映射已自动保存。` });
        window.setTimeout(onClose, 700);
      }
    } catch (error) {
      setMessage({ tone: 'error', text: error instanceof Error ? error.message : String(error) });
    } finally {
      setInstalling(false);
    }
  };

  return createPortal(
    <div className="runninghub-install-dialog__backdrop" role="presentation" onMouseDown={(event) => {
      if (event.currentTarget === event.target && !installing && !discovering) onClose();
    }}>
      <section className="runninghub-install-dialog" role="dialog" aria-modal="true" aria-labelledby="runninghub-install-title">
        <header className="runninghub-install-dialog__head">
          <div>
            <span>H3 工作流</span>
            <h2 id="runninghub-install-title">安装 RunningHub AI App</h2>
            <p>安装只读取 App 的可修改节点，不会提交生成任务，也不会扣除 H 币。</p>
          </div>
          <button type="button" title="关闭" onClick={onClose}><X size={18} /></button>
        </header>

        <div className="runninghub-install-dialog__body">
          <div className="runninghub-install-dialog__discovery">
            <div>
              <strong>从官方应用目录查找</strong>
              <small>需要先保存{provider.runningHubSite === 'ai' ? '国际站' : '国内站'} Key</small>
            </div>
            <button type="button" disabled={!provider.apiKey.trim() || discovering || installing} onClick={discover}>
              {discovering ? <Loader2 className="runninghub-install-spinner" size={15} /> : <Search size={15} />}
              {discovering ? '查找中' : '自动查找 H3'}
            </button>
          </div>

          {candidates.length ? (
            <div className="runninghub-install-dialog__candidates" aria-label="H3 候选应用">
              {candidates.map((candidate) => (
                <button key={candidate.webappId} type="button" onClick={() => setInputs((current) => ({ ...current, [candidate.modeHint]: candidate.webappId }))}>
                  <CheckCircle2 size={14} />
                  <span><strong>{candidate.title}</strong><small>{candidate.webappId} · {candidate.description || 'RunningHub AI App'}</small></span>
                </button>
              ))}
            </div>
          ) : null}

          <div className="runninghub-install-dialog__manual-head">
            <div>
              <strong>粘贴 AI App 链接</strong>
              <small>至少填写一种；支持完整链接或数字 WebApp ID</small>
            </div>
            <button type="button" onClick={() => onOpenExternal('https://www.runninghub.cn/ai-apps')}>打开 RunningHub <ExternalLink size={13} /></button>
          </div>

          <div className="runninghub-install-dialog__inputs">
            {MODE_META.map(({ mode, label, description }) => (
              <label key={mode}>
                <span><strong>{label}</strong><small>{description}</small></span>
                <input
                  value={inputs[mode]}
                  placeholder="粘贴 RunningHub AI App 链接或 WebApp ID"
                  spellCheck={false}
                  onChange={(event) => setInputs((current) => ({ ...current, [mode]: event.target.value }))}
                />
              </label>
            ))}
          </div>

          {message ? <p className={`runninghub-install-dialog__message is-${message.tone}`} role="status">{message.text}</p> : null}
        </div>

        <footer className="runninghub-install-dialog__footer">
          <button type="button" className="is-secondary" disabled={installing || discovering} onClick={onClose}>取消</button>
          <button type="button" className="is-primary" disabled={!provider.apiKey.trim() || !hasInput || installing || discovering} onClick={install}>
            {installing ? <Loader2 className="runninghub-install-spinner" size={15} /> : <Download size={15} />}
            {installing ? '读取节点中' : '读取并安装'}
          </button>
        </footer>
      </section>
    </div>,
    document.body,
  );
}
