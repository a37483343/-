import { CheckCircle2, ChevronDown, CircleAlert, Download, KeyRound, SlidersHorizontal } from 'lucide-react';
import { useState, type PointerEvent } from 'react';
import type { RunningHubVideoAppConfig, VideoProviderConfig } from '../../../../types';
import { getRunningHubKey } from '../../../../utils/localProviderSecrets';
import { RunningHubWorkflowInstallDialog } from './RunningHubWorkflowInstallDialog';

interface RunningHubH3SettingsProps {
  provider: VideoProviderConfig;
  onOpenKey: () => void;
  onOpenExternal: (url: string) => void;
  onPatch: (patch: Partial<VideoProviderConfig>) => void;
  onStopPointerDown: (event: PointerEvent<HTMLElement>) => void;
}

function hasTextPreset(apps?: RunningHubVideoAppConfig) {
  const mapping = { ...apps, ...apps?.textToVideoMapping };
  return Boolean(apps?.textToVideo?.trim() && mapping?.promptNode?.trim());
}

function hasFirstLastPreset(apps?: RunningHubVideoAppConfig) {
  const mapping = { ...apps, ...apps?.firstLastFrameMapping };
  return Boolean(
    apps?.firstLastFrame?.trim()
    && mapping?.promptNode?.trim()
    && mapping?.firstFrameNode?.trim()
    && mapping?.lastFrameNode?.trim(),
  );
}

function hasReferencePreset(apps?: RunningHubVideoAppConfig) {
  const mapping = { ...apps, ...apps?.omniReferenceMapping };
  return Boolean(
    apps?.omniReference?.trim()
    && mapping?.promptNode?.trim()
    && Boolean(mapping?.referenceImageNode?.trim() || mapping?.referenceVideoNode?.trim() || mapping?.referenceAudioNode?.trim()),
  );
}

export function RunningHubH3Settings({
  provider,
  onOpenKey,
  onOpenExternal,
  onPatch,
  onStopPointerDown,
}: RunningHubH3SettingsProps) {
  const [installOpen, setInstallOpen] = useState(false);
  const apps = provider.runningHubApps;
  const keyReady = Boolean(provider.apiKey.trim());
  const textReady = hasTextPreset(apps);
  const firstLastReady = hasFirstLastPreset(apps);
  const referenceReady = hasReferencePreset(apps);
  const presetReady = textReady || firstLastReady || referenceReady;
  const patchApps = (patch: Partial<RunningHubVideoAppConfig>) => onPatch({
    runningHubApps: { ...apps, ...patch },
  });

  return (
    <div className="runninghub-h3-settings">
      <section className={`runninghub-h3-preset ${presetReady ? 'is-ready' : 'is-missing'}`}>
        <div className="runninghub-h3-preset__icon" aria-hidden="true">
          {presetReady ? <CheckCircle2 size={18} /> : <CircleAlert size={18} />}
        </div>
        <div className="runninghub-h3-preset__copy">
          <strong>{presetReady ? 'H3 工作流预设已就绪' : 'H3 工作流预设尚未安装'}</strong>
          <p>
            {presetReady
              ? '日常使用无需再填写节点参数，选择画布中的视频模式即可生成。'
              : 'Key 只负责账号鉴权和 H 币扣费；生成还需要一套可运行的 H3 AI App。可在下方高级设置中安装一次，之后只维护 Key。'}
          </p>
          <div className="runninghub-h3-preset__modes" aria-label="H3 工作流能力">
            <span className={textReady ? 'is-ready' : ''}>文生视频 · {textReady ? '已安装' : '待安装'}</span>
            <span className={firstLastReady ? 'is-ready' : ''}>首尾帧 · {firstLastReady ? '已安装' : '待安装'}</span>
            <span className={referenceReady ? 'is-ready' : ''}>多参考 · {referenceReady ? '已安装' : '待安装'}</span>
          </div>
        </div>
        <div className="runninghub-h3-preset__actions">
          <button
            type="button"
            className="runninghub-h3-preset__key"
            onPointerDown={onStopPointerDown}
            onClick={onOpenKey}
          >
            <KeyRound size={15} />
            {keyReady ? '更换 Key' : '填写 Key'}
          </button>
          <button
            type="button"
            className="runninghub-h3-preset__install"
            onPointerDown={onStopPointerDown}
            onClick={() => setInstallOpen(true)}
          >
            <Download size={15} />
            {presetReady ? '重新安装' : '安装工作流'}
          </button>
        </div>
      </section>

      <p className="runninghub-h3-billing-note" role="status">
        {keyReady ? <CheckCircle2 size={14} /> : <CircleAlert size={14} />}
        <span>
          {keyReady ? 'RunningHub Key 已保存在本机。' : '尚未填写 RunningHub Key。'}
          生成费用直接从该 RunningHub 账户的 H 币余额扣除，不使用画布本地余额。
        </span>
      </p>

      <details className="runninghub-h3-advanced">
        <summary onPointerDown={onStopPointerDown}>
          <SlidersHorizontal size={15} />
          <span>
            <strong>高级：自定义 AI App</strong>
            <small>仅在安装或替换 H3 工作流时填写</small>
          </span>
          <ChevronDown className="runninghub-h3-advanced__chevron" size={16} />
        </summary>
        <div className="runninghub-h3-advanced__body api-platform-video-auth-grid">
          <label className="api-platform-current-model">
            <span>RunningHub 站点</span>
            <select
              value={provider.runningHubSite ?? 'cn'}
              onPointerDown={onStopPointerDown}
              onChange={(event) => {
                const nextSite = event.target.value as 'cn' | 'ai';
                onPatch({
                  runningHubSite: nextSite,
                  baseUrl: nextSite === 'ai' ? 'https://www.runninghub.ai' : 'https://www.runninghub.cn',
                  apiKey: getRunningHubKey(nextSite, provider.id),
                });
              }}
            >
              <option value="cn">国内站 · runninghub.cn</option>
              <option value="ai">国际站 · runninghub.ai</option>
            </select>
            <small>国内站和国际站 Key 分开保存在本机，切换站点时自动使用对应 Key。</small>
          </label>
          <label className="api-platform-current-model">
            <span>运行实例</span>
            <select
              value={apps?.instanceType ?? 'default'}
              onPointerDown={onStopPointerDown}
              onChange={(event) => patchApps({ instanceType: event.target.value as 'default' | 'plus' })}
            >
              <option value="default">Default</option>
              <option value="plus">Plus</option>
            </select>
          </label>
          <label className="api-platform-current-model">
            <span>文生视频 WebApp ID</span>
            <input value={apps?.textToVideo ?? ''} placeholder="RunningHub AI App 数字 ID" onPointerDown={onStopPointerDown} onChange={(event) => patchApps({ textToVideo: event.target.value })} />
          </label>
          <label className="api-platform-current-model">
            <span>首尾帧 WebApp ID</span>
            <input value={apps?.firstLastFrame ?? ''} placeholder="可选" onPointerDown={onStopPointerDown} onChange={(event) => patchApps({ firstLastFrame: event.target.value })} />
          </label>
          <label className="api-platform-current-model">
            <span>多参考 WebApp ID</span>
            <input value={apps?.omniReference ?? ''} placeholder="可选" onPointerDown={onStopPointerDown} onChange={(event) => patchApps({ omniReference: event.target.value })} />
          </label>
          <label className="api-platform-current-model">
            <span>提示词节点</span>
            <input value={apps?.promptNode ?? ''} placeholder="节点ID:字段名，例如 52:prompt" onPointerDown={onStopPointerDown} onChange={(event) => patchApps({ promptNode: event.target.value })} />
          </label>
          <label className="api-platform-current-model">
            <span>首帧 / 尾帧节点</span>
            <input
              value={`${apps?.firstFrameNode ?? ''},${apps?.lastFrameNode ?? ''}`}
              placeholder="39:image,40:image"
              onPointerDown={onStopPointerDown}
              onChange={(event) => {
                const [firstFrameNode = '', lastFrameNode = ''] = event.target.value.split(',');
                patchApps({ firstFrameNode: firstFrameNode.trim(), lastFrameNode: lastFrameNode.trim() });
              }}
            />
          </label>
          <label className="api-platform-current-model">
            <span>参考图片节点</span>
            <input value={apps?.referenceImageNode ?? ''} placeholder="39:image（多张图可用逗号填写多个节点）" onPointerDown={onStopPointerDown} onChange={(event) => patchApps({ referenceImageNode: event.target.value })} />
          </label>
          <label className="api-platform-current-model">
            <span>参考视频节点</span>
            <input value={apps?.referenceVideoNode ?? ''} placeholder="41:video" onPointerDown={onStopPointerDown} onChange={(event) => patchApps({ referenceVideoNode: event.target.value })} />
          </label>
          <label className="api-platform-current-model">
            <span>参考音频节点</span>
            <input value={apps?.referenceAudioNode ?? ''} placeholder="42:audio" onPointerDown={onStopPointerDown} onChange={(event) => patchApps({ referenceAudioNode: event.target.value })} />
          </label>
          <label className="api-platform-current-model">
            <span>时长节点</span>
            <input value={apps?.durationNode ?? ''} placeholder="节点ID:字段名（可选）" onPointerDown={onStopPointerDown} onChange={(event) => patchApps({ durationNode: event.target.value })} />
          </label>
          <label className="api-platform-current-model">
            <span>画幅节点</span>
            <input value={apps?.aspectRatioNode ?? ''} placeholder="节点ID:字段名（可选）" onPointerDown={onStopPointerDown} onChange={(event) => patchApps({ aspectRatioNode: event.target.value })} />
          </label>
          <label className="api-platform-current-model">
            <span>分辨率节点</span>
            <input value={apps?.resolutionNode ?? ''} placeholder="节点ID:字段名（可选）" onPointerDown={onStopPointerDown} onChange={(event) => patchApps({ resolutionNode: event.target.value })} />
          </label>
        </div>
      </details>

      <RunningHubWorkflowInstallDialog
        open={installOpen}
        provider={provider}
        onClose={() => setInstallOpen(false)}
        onInstall={(nextApps) => onPatch({ runningHubApps: nextApps })}
        onOpenExternal={onOpenExternal}
      />
    </div>
  );
}
