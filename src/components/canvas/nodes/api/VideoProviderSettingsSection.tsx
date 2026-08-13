import { CheckCircle2, Eye, EyeOff, Loader2, Video, Wifi } from 'lucide-react';
import type { PointerEvent } from 'react';
import type { ConnectionStatus, ProviderType } from '../../../../services/llm';
import type { VideoProviderConfig, VideoProviderProtocol } from '../../../../types';
import type { ProviderModelDiscoveryTarget } from '../../ProviderModelDiscovery';
import { getVideoModelVariantByModel } from '../../../../video/models/videoModelRegistry';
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
  'minimax-h3-video': 'MiniMax H3 官方 V2',
  'kling-official-video': '可灵 Kling O3 API 2.0',
  'xai-grpc-video': 'xAI 官方 gRPC',
  'grok-relay-video': 'xAI Grok REST',
};

const VIDEO_PROTOCOLS = Object.keys(VIDEO_PROTOCOL_LABELS) as VideoProviderProtocol[];

export function providerTypeForVideoProtocol(_protocol: VideoProviderProtocol): ProviderType {
  return 'openai-compatible';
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
  void modelDiscoveryTarget;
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
            disabled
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
              : activeProvider.protocol === 'minimax-h3-video'
                ? 'https://api.minimax.io'
                : activeProvider.protocol === 'google-genai-video' || activeProvider.protocol === 'google-interactions-video'
                  ? 'https://generativelanguage.googleapis.com/v1beta'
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
        <label className="span-2">
          <span>当前模型</span>
          <select
            value={activeProvider.model}
            onPointerDown={onStopPointerDown}
            onChange={(event) => onUpdateProvider(activeProvider.id, { model: event.target.value })}
          >
            {activeProvider.modelList.map((model) => (
              <option key={model} value={model} disabled={getVideoModelVariantByModel(model)?.availability === 'pending'}>
                {getVideoModelVariantByModel(model)?.label ?? model}
              </option>
            ))}
          </select>
          {getVideoModelVariantByModel('seedance-2.5-api-pending')?.availabilityNote && activeProvider.family === 'seedance2' ? (
            <small>{getVideoModelVariantByModel('seedance-2.5-api-pending')?.availabilityNote}</small>
          ) : null}
        </label>
      </div>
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
      <p className="free-node-note">仅保留 Seedance、Kling O3、Grok Imagine Video 1.5 和 MiniMax H3。连接测试不会提交计费生成任务。</p>
    </div>
  );
}
