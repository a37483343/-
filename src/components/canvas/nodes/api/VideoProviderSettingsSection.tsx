import { CheckCircle2, Eye, EyeOff, Loader2, Video, Wifi } from 'lucide-react';
import type { PointerEvent } from 'react';
import type { ConnectionStatus, ProviderType } from '../../../../services/llm';
import type { VideoProviderConfig, VideoProviderProtocol } from '../../../../types';
import { ProviderModelDiscovery, type ProviderModelDiscoveryTarget } from '../../ProviderModelDiscovery';
import { BaseUrlInputWithSite } from './BaseUrlInputWithSite';

interface VideoProviderSettingsSectionProps {
  videoProviders: VideoProviderConfig[];
  activeProvider: VideoProviderConfig;
  modelDiscoveryTarget: ProviderModelDiscoveryTarget;
  status: ConnectionStatus;
  showKey: boolean;
  showProviderSelector?: boolean;
  canTestProvider: boolean;
  canTestAllProviders: boolean;
  onStopPointerDown: (event: PointerEvent<HTMLElement>) => void;
  onSetActiveProvider: (id: string) => void;
  onUpdateProvider: (id: string, patch: Partial<VideoProviderConfig>) => void;
  onToggleShowKey: () => void;
  onTestProvider: () => void;
  onTestAllProviders: () => void;
}

const VIDEO_PROTOCOL_LABELS: Partial<Record<VideoProviderProtocol, string>> = {
  'ark-content-generation': '火山方舟 Content Generation',
  'seedance-relay': 'Seedance 中转站',
  'openai-compatible-video': 'OpenAI 兼容视频',
  'google-genai-video': 'Google GenAI / VEO3',
  'kling-official-video': '可灵官方 API',
  'xai-grpc-video': 'xAI 官方 gRPC',
  'grok-relay-video': 'Grok 中转',
};

const VIDEO_PROTOCOLS = Object.keys(VIDEO_PROTOCOL_LABELS) as VideoProviderProtocol[];
const KLING_API2_MODELS = ['kling-3.0', 'kling-3.0-turbo'];
const KLING_LEGACY_MODELS = ['kling-v2-1', 'kling-v1-6'];

export function providerTypeForVideoProtocol(_protocol: VideoProviderProtocol): ProviderType {
  return 'openai-compatible';
}

function modelListText(modelList: string[]) {
  return modelList.join('\n');
}

function parseModelList(value: string, currentModel: string) {
  const models = value
    .split(/[\n,，]/)
    .map((item) => item.trim())
    .filter(Boolean);
  const cleanCurrentModel = currentModel.trim();
  return Array.from(new Set(cleanCurrentModel ? [cleanCurrentModel, ...models] : models));
}

export function VideoProviderSettingsSection({
  videoProviders,
  activeProvider,
  modelDiscoveryTarget,
  status,
  showKey,
  showProviderSelector = true,
  canTestProvider,
  canTestAllProviders,
  onStopPointerDown,
  onSetActiveProvider,
  onUpdateProvider,
  onToggleShowKey,
  onTestProvider,
  onTestAllProviders,
}: VideoProviderSettingsSectionProps) {
  return (
    <div className="api-node-section">
      <div className="api-node-title">
        <Video size={15} />
        <span>视频生成 API</span>
      </div>
      <div className="api-form-grid">
        {showProviderSelector ? (
          <label className="span-2">
            <span>服务商</span>
            <select
              value={activeProvider.id}
              onPointerDown={onStopPointerDown}
              onChange={(event) => onSetActiveProvider(event.target.value)}
            >
              {videoProviders.map((provider) => (
                <option key={provider.id} value={provider.id}>{provider.label}</option>
              ))}
            </select>
          </label>
        ) : null}
        <label>
          <span>名称</span>
          <input
            value={activeProvider.label}
            onPointerDown={onStopPointerDown}
            onChange={(event) => onUpdateProvider(activeProvider.id, { label: event.target.value })}
          />
        </label>
        <label>
          <span>协议</span>
          <select
            value={activeProvider.protocol}
            onPointerDown={onStopPointerDown}
            onChange={(event) => onUpdateProvider(activeProvider.id, { protocol: event.target.value as VideoProviderProtocol })}
          >
            {VIDEO_PROTOCOLS.map((protocol) => (
              <option key={protocol} value={protocol}>{VIDEO_PROTOCOL_LABELS[protocol]}</option>
            ))}
          </select>
        </label>
        <label className="span-2">
          <span>Base URL</span>
          <BaseUrlInputWithSite
            value={activeProvider.baseUrl}
            placeholder={activeProvider.protocol === 'ark-content-generation'
              ? 'https://ark.cn-beijing.volces.com'
              : activeProvider.protocol === 'kling-official-video'
                ? activeProvider.authMode === 'kling-jwt'
                  ? 'https://api.klingai.com'
                  : 'https://api-singapore.klingai.com'
                : 'https://api.example.com'}
            fallbackSiteName={activeProvider.label}
            onPointerDown={onStopPointerDown}
            onChange={(event) => onUpdateProvider(activeProvider.id, { baseUrl: event.target.value })}
          />
        </label>
        {activeProvider.protocol === 'kling-official-video' ? (
          <label className="span-2">
            <span>可灵鉴权版本</span>
            <select
              value={activeProvider.authMode === 'kling-jwt' ? 'kling-jwt' : 'api-key'}
              onPointerDown={onStopPointerDown}
              onChange={(event) => {
                const authMode = event.target.value as 'api-key' | 'kling-jwt';
                const legacy = authMode === 'kling-jwt';
                onUpdateProvider(activeProvider.id, {
                  authMode,
                  baseUrl: legacy ? 'https://api.klingai.com' : 'https://api-singapore.klingai.com',
                  model: legacy ? KLING_LEGACY_MODELS[0] : KLING_API2_MODELS[0],
                  modelList: legacy ? KLING_LEGACY_MODELS : KLING_API2_MODELS,
                });
              }}
            >
              <option value="api-key">API 2.0 / API Key</option>
              <option value="kling-jwt">旧版 / Access + Secret</option>
            </select>
          </label>
        ) : null}
        <label className="span-2">
          <span>{activeProvider.protocol === 'kling-official-video' && activeProvider.authMode === 'kling-jwt' ? 'Access Key' : 'API Key'}</span>
          <div className="inline-input-button">
            <input
              type={showKey ? 'text' : 'password'}
              value={activeProvider.apiKey}
              placeholder="视频生成 API Key"
              onPointerDown={onStopPointerDown}
              onChange={(event) => onUpdateProvider(activeProvider.id, { apiKey: event.target.value })}
            />
            <button
              type="button"
              className="icon-button"
              title={showKey ? '隐藏视频 API Key' : '显示视频 API Key'}
              onPointerDown={onStopPointerDown}
              onClick={onToggleShowKey}
            >
              {showKey ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </div>
        </label>
        {activeProvider.protocol === 'kling-official-video' && activeProvider.authMode === 'kling-jwt' ? (
          <label className="span-2">
            <span>Secret Key</span>
            <input
              type={showKey ? 'text' : 'password'}
              value={activeProvider.secretKey ?? ''}
              placeholder="可灵旧版 Secret Key"
              onPointerDown={onStopPointerDown}
              onChange={(event) => onUpdateProvider(activeProvider.id, { secretKey: event.target.value })}
            />
          </label>
        ) : null}
        <label className="span-2">
          <span>当前模型</span>
          <input
            value={activeProvider.model}
            placeholder="seedance2.0"
            list={`video-provider-models-${activeProvider.id}`}
            onPointerDown={onStopPointerDown}
            onChange={(event) => onUpdateProvider(activeProvider.id, { model: event.target.value })}
          />
          <datalist id={`video-provider-models-${activeProvider.id}`}>
            {activeProvider.modelList.map((model) => (
              <option key={model} value={model} />
            ))}
          </datalist>
        </label>
        <label className="span-2">
          <span>模型列表</span>
          <textarea
            value={modelListText(activeProvider.modelList)}
            rows={4}
            placeholder="每行一个模型名，例如 seedance2.0"
            onPointerDown={onStopPointerDown}
            onChange={(event) => onUpdateProvider(activeProvider.id, {
              modelList: parseModelList(event.target.value, activeProvider.model),
            })}
          />
        </label>
      </div>
      <ProviderModelDiscovery
        provider={modelDiscoveryTarget}
        preferredCapability="video"
        title="视频模型"
        description="可尝试从 OpenAI 兼容 /v1/models 拉取视频模型；中转站不支持模型列表时可直接手动填写。"
        emptyText="还没有视频模型，请先拉取或在上方手动填写模型。"
        onPatch={(patch) => onUpdateProvider(activeProvider.id, patch)}
      />
      <span className={`api-status-dot api-status-dot--${status}`} title={status} />
      {status === 'success' ? (
        <p className="free-node-success">视频 API 连接测试成功；未提交真实生成任务。</p>
      ) : null}
      {activeProvider.error ? <p className="free-node-error">{activeProvider.error}</p> : null}
      {activeProvider.lastCheckedAt ? (
        <p className="free-node-note">上次测试：{new Date(activeProvider.lastCheckedAt).toLocaleString()}</p>
      ) : null}
      <div className="api-mini-actions api-mini-actions--image-tests">
        <button
          className="primary-button compact-button"
          type="button"
          disabled={!canTestProvider}
          title={canTestProvider ? '只测试鉴权或模型列表可达性，不会提交视频生成任务。' : '请先填写当前视频 API 的 Base URL 和 API Key'}
          onPointerDown={onStopPointerDown}
          onClick={onTestProvider}
        >
          {status === 'loading' ? <Loader2 className="is-spinning" size={16} /> : <Wifi size={16} />}
          {status === 'loading' ? '测试中...' : '测试当前'}
        </button>
        <button
          className="ghost-button compact-button"
          type="button"
          disabled={!canTestAllProviders}
          title="测试所有已填写 Base URL 和 API Key 的视频 Provider，不会提交生成任务。"
          onPointerDown={onStopPointerDown}
          onClick={onTestAllProviders}
        >
          <CheckCircle2 size={16} />
          测试全部
        </button>
      </div>
      <p className="free-node-note">火山方舟默认走 /api/v3/contents/generations/tasks；中转站优先走 /v1/videos/generations；OpenAI 兼容会尝试多个常见视频路径。</p>
    </div>
  );
}
