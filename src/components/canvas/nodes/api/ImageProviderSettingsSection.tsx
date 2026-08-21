import { CheckCircle2, ExternalLink, Eye, EyeOff, Image as ImageIcon, Loader2, Route, Wifi } from 'lucide-react';
import type { PointerEvent } from 'react';
import type { ConnectionStatus } from '../../../../services/llm';
import { imageProviderProtocolSummary } from '../../../../services/imageProviderProtocols';
import { IMAGE_RESOLUTION_PROFILE_OPTIONS } from '../../../../services/imageResolutionProfiles';
import type {
  ImageProviderConfig,
  ImageProviderResolutionCapability,
  ImageResolutionProfileId,
} from '../../../../types';
import { ProviderModelDiscovery, type ProviderModelDiscoveryTarget } from '../../ProviderModelDiscovery';
import { imageModelDisplayLabel } from '../shared/providerModelOptions';
import { BaseUrlInputWithSite } from './BaseUrlInputWithSite';

interface ImageProviderSettingsSectionProps {
  imageProviders: ImageProviderConfig[];
  activeProvider: ImageProviderConfig;
  modelDiscoveryTarget: ProviderModelDiscoveryTarget;
  modelOptions: string[];
  selectedModel: string;
  status: ConnectionStatus;
  showKey: boolean;
  showProviderSelector?: boolean;
  officialUrl: string;
  canTestProvider: boolean;
  canTestAllProviders: boolean;
  onStopPointerDown: (event: PointerEvent<HTMLElement>) => void;
  onSetActiveProvider: (id: string) => void;
  onUpdateProvider: (id: string, patch: Partial<ImageProviderConfig>) => void;
  onToggleShowKey: () => void;
  onOpenExternal: (url?: string) => void;
  onTestProvider: () => void;
  onTestAllProviders: () => void;
}

export function ImageProviderSettingsSection({
  imageProviders,
  activeProvider,
  modelDiscoveryTarget,
  modelOptions,
  selectedModel,
  status,
  showKey,
  showProviderSelector = true,
  officialUrl,
  canTestProvider,
  canTestAllProviders,
  onStopPointerDown,
  onSetActiveProvider,
  onUpdateProvider,
  onToggleShowKey,
  onOpenExternal,
  onTestProvider,
  onTestAllProviders,
}: ImageProviderSettingsSectionProps) {
  const protocolSummary = imageProviderProtocolSummary(activeProvider);
  const selectedModelCapability = activeProvider.resolutionCapabilities?.models?.[selectedModel] ?? {};
  const updateSelectedModelCapability = (patch: Partial<ImageProviderResolutionCapability>) => {
    const existing = activeProvider.resolutionCapabilities ?? {};
    onUpdateProvider(activeProvider.id, {
      resolutionCapabilities: {
        ...existing,
        models: {
          ...(existing.models ?? {}),
          [selectedModel]: {
            ...selectedModelCapability,
            ...patch,
          },
        },
      },
    });
  };

  return (
    <div className="api-node-section">
      <div className="api-node-title">
        <ImageIcon size={15} />
        <span>图片生成 API</span>
      </div>
      <div className="api-form-grid">
        {showProviderSelector ? (
          <label className="span-2">
            <span>服务商</span>
            <div className="inline-input-button">
              <select
                value={activeProvider.id}
                onPointerDown={onStopPointerDown}
                onChange={(event) => onSetActiveProvider(event.target.value)}
              >
                {imageProviders.map((provider) => (
                  <option key={provider.id} value={provider.id}>{provider.label}</option>
                ))}
              </select>
              <button
                type="button"
                className="icon-button"
                title={officialUrl ? `打开 ${activeProvider.label} API 配置页面` : '当前图片供应商没有官网链接'}
                disabled={!officialUrl}
                onPointerDown={onStopPointerDown}
                onClick={(event) => {
                  event.stopPropagation();
                  onOpenExternal(officialUrl);
                }}
              >
                <ExternalLink size={15} />
              </button>
            </div>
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
          <span>模型</span>
          <select
            value={selectedModel}
            onPointerDown={onStopPointerDown}
            onChange={(event) => onUpdateProvider(activeProvider.id, { model: event.target.value })}
          >
            {modelOptions.map((model) => (
              <option key={model} value={model}>{imageModelDisplayLabel(model)} / {model}</option>
            ))}
          </select>
        </label>
        {activeProvider.type === 'openai' ? (
          <label>
            <span>分辨率适配</span>
            <select
              value={activeProvider.resolutionProfileId ?? 'auto'}
              title="为当前中转站选择 size 与模型的映射规则"
              onPointerDown={onStopPointerDown}
              onChange={(event) => onUpdateProvider(activeProvider.id, {
                resolutionProfileId: event.target.value as ImageResolutionProfileId,
              })}
            >
              {IMAGE_RESOLUTION_PROFILE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </label>
        ) : null}
        {activeProvider.type === 'openai' && selectedModel ? (
          <>
            <label>
              <span>尺寸参数策略</span>
              <select
                value={selectedModelCapability.requestMode ?? 'auto'}
                title="按当前模型选择自动、省略或模型专用尺寸参数"
                onPointerDown={onStopPointerDown}
                onChange={(event) => updateSelectedModelCapability({
                  requestMode: event.target.value as ImageProviderResolutionCapability['requestMode'],
                })}
              >
                <option value="auto">自动（推荐）</option>
                <option value="omit">省略尺寸字段</option>
                <option value="quality-label">发送质量档位</option>
                <option value="pixel-size">发送像素尺寸</option>
              </select>
            </label>
            <label>
              <span>尺寸字段</span>
              <select
                value={selectedModelCapability.sizeField ?? 'size'}
                title="当前中转要求的尺寸字段名"
                onPointerDown={onStopPointerDown}
                onChange={(event) => updateSelectedModelCapability({
                  sizeField: event.target.value as ImageProviderResolutionCapability['sizeField'],
                })}
              >
                <option value="size">size</option>
                <option value="image_size">image_size</option>
                <option value="resolution">resolution</option>
              </select>
            </label>
          </>
        ) : null}
        <label className="span-2">
          <span>Base URL</span>
          <BaseUrlInputWithSite
            value={activeProvider.baseUrl}
            placeholder="https://api.example.com/v1 或中转站地址"
            fallbackSiteName={activeProvider.type === 'gemini' ? 'Google Gemini' : activeProvider.label}
            onPointerDown={onStopPointerDown}
            onChange={(event) => onUpdateProvider(activeProvider.id, { baseUrl: event.target.value })}
          />
        </label>
        <label className="span-2">
          <span>API Key</span>
          <div className="inline-input-button">
            <input
              type={showKey ? 'text' : 'password'}
              value={activeProvider.apiKey}
              placeholder="图片生成 API Key"
              onPointerDown={onStopPointerDown}
              onChange={(event) => onUpdateProvider(activeProvider.id, { apiKey: event.target.value })}
            />
            <button
              type="button"
              className="icon-button"
              title={showKey ? '隐藏图片 API Key' : '显示图片 API Key'}
              onPointerDown={onStopPointerDown}
              onClick={onToggleShowKey}
            >
              {showKey ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </div>
        </label>
      </div>
      <ProviderModelDiscovery
        provider={modelDiscoveryTarget}
        preferredCapability="image"
        title="生图模型"
        description="输入 API 中转站地址后只拉取可用于图片生成的模型。"
        emptyText="还没有生图模型，请先拉取或在上方手动填写模型。"
        onPatch={(patch) => onUpdateProvider(activeProvider.id, patch)}
      />
      <section className="image-provider-protocols" aria-label="图片 API 协议">
        <div className="image-provider-protocols__header">
          <div>
            <strong>
              <Route size={14} />
              协议 / 端点
            </strong>
            <small>{protocolSummary.siteLabel} · 请求模型 {protocolSummary.requestModel || '未选择'}</small>
          </div>
          {protocolSummary.usesLocalProxy ? (
            <span title={`本地代理前缀：${protocolSummary.localProxyPrefix}`}>本地代理</span>
          ) : null}
        </div>
        <div className="image-provider-protocols__list">
          {protocolSummary.protocols.map((protocol, index) => (
            <article className={`image-provider-protocols__row ${protocol.enabled ? 'is-enabled' : 'is-disabled'}`} key={`${protocol.id}-${index}`}>
              <div>
                <strong>{protocol.label}</strong>
                <small>{protocol.note}</small>
              </div>
              <code>{protocol.method} {protocol.endpoint}</code>
            </article>
          ))}
        </div>
        {protocolSummary.notes.length ? (
          <p className="image-provider-protocols__note">{protocolSummary.notes.join(' ')}</p>
        ) : null}
      </section>
      <span className={`api-status-dot api-status-dot--${status}`} title={status} />
      {status === 'success' ? (
        <p className="free-node-success">图片 API 连接成功，已真实生成一张测试图并丢弃。</p>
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
          title={canTestProvider ? '真实生成一张小图测试当前图片 API，会消耗一次图片生成额度。' : '请先填写当前图片 API 的 Base URL、API Key 和 Model'}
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
          title="真实生成测试所有已配置的图片 API，会按已填写的模型逐个消耗额度。"
          onPointerDown={onStopPointerDown}
          onClick={onTestAllProviders}
        >
          <CheckCircle2 size={16} />
          测试全部
        </button>
      </div>
      <p className="free-node-note">官方 Gemini 请填 v1beta API 端点；GPT/OpenAI 供应商请填兼容的 /v1 API 端点。</p>
    </div>
  );
}
