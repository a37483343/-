import {
  CheckCircle2,
  CloudDownload,
  ExternalLink,
  Eye,
  EyeOff,
  Image as ImageIcon,
  KeyRound,
  Loader2,
  MessageSquare,
  Plus,
  Radar,
  Save,
  ServerCog,
  Trash2,
  Video,
  Wifi,
} from 'lucide-react';
import type { PointerEvent } from 'react';
import type { ProviderConfig } from '../../../../services/llm';
import type { ImageProviderConfig, VideoProviderConfig } from '../../../../types';
import { ProviderModelDiscovery, type ProviderModelDiscoveryTarget } from '../../ProviderModelDiscovery';
import type { ApiPlatformCapability, ApiPlatformGroup } from './apiPlatformGroups';
import { platformCapabilities } from './apiPlatformGroups';
import { BaseUrlInputWithSite } from './BaseUrlInputWithSite';

type PlatformProtocol = 'openai' | 'gemini' | 'volcengine';

interface ApiPlatformWorkspaceProps {
  platform: ApiPlatformGroup;
  showKey: boolean;
  officialUrl?: string;
  onStopPointerDown: (event: PointerEvent<HTMLElement>) => void;
  onToggleShowKey: () => void;
  onOpenExternal: (url?: string) => void;
  onUpdatePlatformName: (value: string) => void;
  onUpdatePlatformBaseUrl: (value: string) => void;
  onUpdatePlatformApiKey: (value: string) => void;
  onChangeProtocol: (protocol: PlatformProtocol) => void;
  onPatchText: (patch: Partial<ProviderConfig>) => void;
  onPatchImage: (patch: Partial<ImageProviderConfig>) => void;
  onPatchVideo: (patch: Partial<VideoProviderConfig>) => void;
  onAddCapability: (capability: ApiPlatformCapability) => void;
  onTestText: () => void;
  onTestImage: () => void;
  onTestVideo: () => void;
  onTestPlatform: () => void;
  platformTask?: 'fetch-models' | 'probe-protocol';
  onFetchAllModels: () => void;
  onProbeProtocol: () => void;
  onSave: () => void;
  onDelete: () => void;
}

const CAPABILITY_LABELS: Record<ApiPlatformCapability, string> = {
  text: '聊天模型',
  image: '生图模型',
  video: '视频模型',
};

function providerStatus(
  provider?: ProviderConfig | ImageProviderConfig | VideoProviderConfig,
) {
  return provider?.status ?? 'idle';
}

function statusLabel(status: ReturnType<typeof providerStatus>) {
  if (status === 'success') return '已连接';
  if (status === 'loading') return '验证中';
  if (status === 'error') return '异常';
  return '待验证';
}

function platformProtocol(platform: ApiPlatformGroup): PlatformProtocol {
  if (platform.text?.providerType === 'gemini' || platform.image?.type === 'gemini') {
    return 'gemini';
  }
  if (platform.video?.protocol === 'ark-content-generation' && !platform.text && !platform.image) {
    return 'volcengine';
  }
  return 'openai';
}

function textDiscoveryTarget(provider: ProviderConfig): ProviderModelDiscoveryTarget {
  return {
    id: provider.id,
    label: provider.profileName,
    providerType: provider.providerType,
    baseUrl: provider.baseUrl,
    apiKey: provider.apiKey,
    model: provider.model,
    modelList: provider.modelList,
    discoveredModels: provider.discoveredModels,
    modelListUpdatedAt: provider.modelListUpdatedAt,
  };
}

function imageDiscoveryTarget(provider: ImageProviderConfig): ProviderModelDiscoveryTarget {
  return {
    id: provider.id,
    label: provider.label,
    providerType: provider.type === 'gemini' ? 'gemini' : 'openai-compatible',
    baseUrl: provider.baseUrl,
    apiKey: provider.apiKey,
    model: provider.model,
    modelList: provider.modelList,
    discoveredModels: provider.discoveredModels,
    modelListUpdatedAt: provider.modelListUpdatedAt,
  };
}

function videoDiscoveryTarget(provider: VideoProviderConfig): ProviderModelDiscoveryTarget {
  return {
    id: provider.id,
    label: provider.label,
    providerType: 'openai-compatible',
    baseUrl: provider.baseUrl,
    apiKey: provider.apiKey,
    model: provider.model,
    modelList: provider.modelList,
    discoveredModels: provider.discoveredModels,
    modelListUpdatedAt: provider.modelListUpdatedAt,
  };
}

export function ApiPlatformWorkspace({
  platform,
  showKey,
  officialUrl,
  onStopPointerDown,
  onToggleShowKey,
  onOpenExternal,
  onUpdatePlatformName,
  onUpdatePlatformBaseUrl,
  onUpdatePlatformApiKey,
  onChangeProtocol,
  onPatchText,
  onPatchImage,
  onPatchVideo,
  onAddCapability,
  onTestText,
  onTestImage,
  onTestVideo,
  onTestPlatform,
  platformTask,
  onFetchAllModels,
  onProbeProtocol,
  onSave,
  onDelete,
}: ApiPlatformWorkspaceProps) {
  const capabilities = platformCapabilities(platform);
  const statuses = [platform.text, platform.image, platform.video]
    .filter(Boolean)
    .map((provider) => providerStatus(provider));
  const connectedCount = statuses.filter((status) => status === 'success').length;
  const hasError = statuses.includes('error');
  const isLoading = statuses.includes('loading');
  const ready = Boolean(platform.baseUrl.trim() && platform.apiKey.trim());

  return (
    <main className="api-settings-workspace api-platform-workspace">
      <div className="api-settings-workspace-head api-platform-workspace__head">
        <div>
          <span className="api-settings-kind-pill api-settings-kind-pill--platform">PLATFORM</span>
          <h3>{platform.name || '未命名平台'}</h3>
          <p>
            {capabilities.map((capability) => CAPABILITY_LABELS[capability]).join(' · ')}
            {' · '}
            {connectedCount}/{capabilities.length} 已连接
          </p>
        </div>
        <div className="api-settings-workspace-actions">
          <span className={[
            'api-settings-readiness',
            ready ? 'is-ready' : 'is-missing',
            connectedCount > 0 ? 'is-connected' : '',
            hasError ? 'is-error' : '',
          ].filter(Boolean).join(' ')}>
            {connectedCount > 0 ? <CheckCircle2 size={14} /> : <ServerCog size={14} />}
            {isLoading ? '验证中' : hasError ? '存在异常' : ready ? '已填写' : '待配置'}
          </span>
          <button
            type="button"
            className="ghost-button compact-button"
            disabled={!officialUrl}
            onPointerDown={onStopPointerDown}
            onClick={() => onOpenExternal(officialUrl)}
          >
            <ExternalLink size={14} />
            获取 Key
          </button>
          <button
            type="button"
            className="primary-button compact-button api-platform-save-button"
            onPointerDown={onStopPointerDown}
            onClick={onSave}
          >
            <Save size={14} />
            保存
          </button>
          <button
            type="button"
            className="danger-button compact-button"
            onPointerDown={onStopPointerDown}
            onClick={onDelete}
          >
            <Trash2 size={14} />
            删除
          </button>
        </div>
      </div>

      <section className="api-platform-block api-platform-basic">
        <div className="api-platform-block__head">
          <div>
            <strong>基本信息</strong>
            <small>平台名称、请求地址、协议和 API Key 会同步到该平台的全部能力。</small>
          </div>
        </div>
        <div className="api-platform-form">
          <label>
            <span>平台名称</span>
            <input
              value={platform.name}
              placeholder="例如 FHL / APIMART"
              onPointerDown={onStopPointerDown}
              onChange={(event) => onUpdatePlatformName(event.target.value)}
            />
            <small>平台 ID：{platform.id}</small>
          </label>
          <label>
            <span>平台协议</span>
            <select
              value={platformProtocol(platform)}
              onPointerDown={onStopPointerDown}
              onChange={(event) => onChangeProtocol(event.target.value as PlatformProtocol)}
            >
              <option value="openai">OpenAI 兼容</option>
              <option value="gemini">Gemini 协议</option>
              <option value="volcengine">方舟 / Ark 视频</option>
            </select>
            <small>不同模型能力仍可在下方单独调整。</small>
          </label>
          <label className="span-2">
            <span>请求地址 / Base URL</span>
            <BaseUrlInputWithSite
              value={platform.baseUrl}
              placeholder="https://api.example.com/v1"
              fallbackSiteName={platform.name}
              onPointerDown={onStopPointerDown}
              onChange={(event) => onUpdatePlatformBaseUrl(event.target.value)}
            />
          </label>
          <label className="span-2">
            <span>API Key</span>
            <div className="api-platform-key-row">
              <input
                type={showKey ? 'text' : 'password'}
                value={platform.apiKey}
                placeholder="粘贴 API Key，密钥仅保存在本机"
                autoComplete="off"
                onPointerDown={onStopPointerDown}
                onChange={(event) => onUpdatePlatformApiKey(event.target.value)}
              />
              <button
                type="button"
                className="icon-button"
                title={showKey ? '隐藏 API Key' : '显示 API Key'}
                onPointerDown={onStopPointerDown}
                onClick={onToggleShowKey}
              >
                {showKey ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
              <button
                type="button"
                className="icon-button api-platform-key-clear"
                title="清除 API Key"
                disabled={!platform.apiKey}
                onPointerDown={onStopPointerDown}
                onClick={() => onUpdatePlatformApiKey('')}
              >
                <Trash2 size={15} />
              </button>
            </div>
          </label>
        </div>
        <div className="api-platform-verify-row">
          <div className="api-platform-verify-actions">
            <button
              type="button"
              className="primary-button compact-button"
              disabled={!ready || isLoading || Boolean(platformTask)}
              onPointerDown={onStopPointerDown}
              onClick={onTestPlatform}
            >
              <Wifi size={15} />
              {isLoading ? '验证中…' : '验证地址'}
            </button>
            <button
              type="button"
              className="ghost-button compact-button api-platform-probe-button"
              disabled={!platform.baseUrl.trim() || Boolean(platformTask)}
              onPointerDown={onStopPointerDown}
              onClick={onProbeProtocol}
            >
              {platformTask === 'probe-protocol' ? <Loader2 className="api-platform-spinner" size={15} /> : <Radar size={15} />}
              {platformTask === 'probe-protocol' ? '识别中…' : '验证协议'}
            </button>
          </div>
          <span>
            验证协议会自动识别 OpenAI 兼容或 Gemini，并同步分类模型；验证地址会发起一次实际请求。
          </span>
        </div>
      </section>

      <section className="api-platform-block api-platform-models">
        <div className="api-platform-block__head api-platform-models__head">
          <div>
            <strong>模型列表</strong>
            <small>与参考项目一致，按生图、聊天、视频分类管理；支持自动拉取、搜索选择、手动切换和删除。</small>
          </div>
          <button
            type="button"
            className="primary-button compact-button api-platform-fetch-all"
            disabled={!platform.baseUrl.trim() || Boolean(platformTask)}
            onPointerDown={onStopPointerDown}
            onClick={onFetchAllModels}
          >
            {platformTask === 'fetch-models' ? <Loader2 className="api-platform-spinner" size={15} /> : <CloudDownload size={15} />}
            {platformTask === 'fetch-models' ? '拉取中…' : '拉取全部模型'}
          </button>
        </div>
        <div className="api-platform-model-grid">
          <section className="api-platform-model-card api-platform-model-card--image">
            <div className="api-platform-model-card__head">
              <div>
                <span><ImageIcon size={15} /></span>
                <div>
                  <strong>生图模型</strong>
                  <small>{platform.image ? `${platform.image.modelList.length} 个模型` : '尚未启用'}</small>
                </div>
              </div>
              {platform.image ? (
                <button
                  type="button"
                  className="ghost-button compact-button"
                  disabled={providerStatus(platform.image) === 'loading'}
                  onPointerDown={onStopPointerDown}
                  onClick={onTestImage}
                >
                  <Wifi size={14} />
                  {statusLabel(providerStatus(platform.image))}
                </button>
              ) : null}
            </div>
            {platform.image ? (
              <>
                <label className="api-platform-current-model">
                  <span>当前模型</span>
                  <input
                    value={platform.image.model}
                    list={`api-platform-image-models-${platform.image.id}`}
                    onPointerDown={onStopPointerDown}
                    onChange={(event) => onPatchImage({ model: event.target.value })}
                  />
                  <datalist id={`api-platform-image-models-${platform.image.id}`}>
                    {platform.image.modelList.map((model) => <option key={model} value={model} />)}
                  </datalist>
                </label>
                <ProviderModelDiscovery
                  provider={imageDiscoveryTarget(platform.image)}
                  preferredCapability="image"
                  title="生图模型"
                  description="从上游模型接口拉取并筛选图片模型。"
                  emptyText="还没有生图模型，可先拉取或手动填写当前模型。"
                  onPatch={onPatchImage}
                />
              </>
            ) : (
              <button
                type="button"
                className="api-platform-enable-capability"
                onPointerDown={onStopPointerDown}
                onClick={() => onAddCapability('image')}
              >
                <Plus size={16} />
                启用图片能力
              </button>
            )}
          </section>

          <section className="api-platform-model-card api-platform-model-card--text">
            <div className="api-platform-model-card__head">
              <div>
                <span><MessageSquare size={15} /></span>
                <div>
                  <strong>聊天模型</strong>
                  <small>{platform.text ? `${platform.text.modelList.length} 个模型` : '尚未启用'}</small>
                </div>
              </div>
              {platform.text ? (
                <button
                  type="button"
                  className="ghost-button compact-button"
                  disabled={providerStatus(platform.text) === 'loading'}
                  onPointerDown={onStopPointerDown}
                  onClick={onTestText}
                >
                  <Wifi size={14} />
                  {statusLabel(providerStatus(platform.text))}
                </button>
              ) : null}
            </div>
            {platform.text ? (
              <>
                <label className="api-platform-current-model">
                  <span>当前模型</span>
                  <input
                    value={platform.text.model}
                    list={`api-platform-text-models-${platform.text.id}`}
                    onPointerDown={onStopPointerDown}
                    onChange={(event) => onPatchText({ model: event.target.value })}
                  />
                  <datalist id={`api-platform-text-models-${platform.text.id}`}>
                    {platform.text.modelList.map((model) => <option key={model} value={model} />)}
                  </datalist>
                </label>
                <ProviderModelDiscovery
                  provider={textDiscoveryTarget(platform.text)}
                  preferredCapability="chat"
                  title="聊天模型"
                  description="从上游模型接口拉取并筛选文本模型。"
                  emptyText="还没有聊天模型，可先拉取或手动填写当前模型。"
                  onPatch={onPatchText}
                />
              </>
            ) : (
              <button
                type="button"
                className="api-platform-enable-capability"
                onPointerDown={onStopPointerDown}
                onClick={() => onAddCapability('text')}
              >
                <Plus size={16} />
                启用文本能力
              </button>
            )}
          </section>

          <section className="api-platform-model-card api-platform-model-card--video">
            <div className="api-platform-model-card__head">
              <div>
                <span><Video size={15} /></span>
                <div>
                  <strong>视频模型</strong>
                  <small>{platform.video ? `${platform.video.modelList.length} 个模型` : '尚未启用'}</small>
                </div>
              </div>
              {platform.video ? (
                <button
                  type="button"
                  className="ghost-button compact-button"
                  disabled={providerStatus(platform.video) === 'loading'}
                  onPointerDown={onStopPointerDown}
                  onClick={onTestVideo}
                >
                  <Wifi size={14} />
                  {statusLabel(providerStatus(platform.video))}
                </button>
              ) : null}
            </div>
            {platform.video ? (
              <>
                <label className="api-platform-current-model">
                  <span>当前模型</span>
                  <input
                    value={platform.video.model}
                    list={`api-platform-video-models-${platform.video.id}`}
                    onPointerDown={onStopPointerDown}
                    onChange={(event) => onPatchVideo({ model: event.target.value })}
                  />
                  <datalist id={`api-platform-video-models-${platform.video.id}`}>
                    {platform.video.modelList.map((model) => <option key={model} value={model} />)}
                  </datalist>
                </label>
                <ProviderModelDiscovery
                  provider={videoDiscoveryTarget(platform.video)}
                  preferredCapability="video"
                  title="视频模型"
                  description="从上游模型接口拉取并筛选视频模型。"
                  emptyText="还没有视频模型，可先拉取或手动填写当前模型。"
                  onPatch={onPatchVideo}
                />
              </>
            ) : (
              <button
                type="button"
                className="api-platform-enable-capability"
                onPointerDown={onStopPointerDown}
                onClick={() => onAddCapability('video')}
              >
                <Plus size={16} />
                启用视频能力
              </button>
            )}
          </section>
        </div>
      </section>

      <section className="api-platform-security-note">
        <KeyRound size={15} />
        <span>配置会立即写入本机存储；“保存”按钮用于明确确认当前平台已配置完成。</span>
      </section>
    </main>
  );
}
