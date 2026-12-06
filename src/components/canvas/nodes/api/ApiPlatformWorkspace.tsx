import {
  CheckCircle2,
  ChevronRight,
  CircleAlert,
  CloudDownload,
  ExternalLink,
  Eye,
  EyeOff,
  Image as ImageIcon,
  KeyRound,
  ListChecks,
  Loader2,
  MessageSquare,
  Plus,
  Radar,
  Trash2,
  Video,
  Wifi,
} from 'lucide-react';
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import type { ProviderConfig } from '../../../../services/llm';
import type { ImageProviderConfig, VideoProviderConfig, VideoProviderProtocol } from '../../../../types';
import { videoProviderConfigurationIssue } from '../../../../services/videoGeneration';
import { ProviderModelDiscovery, type ProviderModelDiscoveryTarget } from '../../ProviderModelDiscovery';
import type { ApiPlatformCapability, ApiPlatformGroup } from './apiPlatformGroups';
import { platformCapabilities } from './apiPlatformGroups';
import { BaseUrlInputWithSite } from './BaseUrlInputWithSite';
import { RunningHubH3Settings } from './RunningHubH3Settings';
import { RunningHubKeyDialog } from './RunningHubKeyDialog';
import { VideoMediaUploadSettings } from './VideoMediaUploadSettings';

type PlatformProtocol = 'openai' | 'grok' | 'gemini' | 'volcengine';

interface ApiPlatformWorkspaceProps {
  platform: ApiPlatformGroup;
  initialCapability: ApiPlatformCapability;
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
  onDelete: () => void;
}

const CAPABILITY_LABELS: Record<ApiPlatformCapability, string> = {
  text: '聊天模型',
  image: '生图模型',
  video: '视频模型',
};

const CAPABILITY_DESCRIPTIONS: Record<ApiPlatformCapability, string> = {
  text: '文本与多模态对话',
  image: '文本生成图片与参考图编辑',
  video: '视频生成、编辑与续写',
};

const CAPABILITY_EDITOR_LABELS: Record<ApiPlatformCapability, string> = {
  text: '聊天模型设置',
  image: '生图模型设置',
  video: '视频模型设置',
};

const MODEL_CAPABILITY_ORDER: ApiPlatformCapability[] = ['image', 'text', 'video'];

const VIDEO_PROTOCOL_LABELS: Partial<Record<VideoProviderProtocol, string>> = {
  'minimax-h3-video': 'MiniMax H3 官方 API',
  'google-interactions-video': 'Google Interactions / Omni',
  'ark-content-generation': '方舟 / Seedance 官方',
  'seedance-relay': 'Seedance 中转',
  'google-genai-video': 'Google GenAI / VEO3',
  'kling-official-video': '可灵官方 API',
  'grok-relay-video': 'Grok 中转',
  'xai-grpc-video': 'xAI 官方 gRPC',
  'openai-compatible-video': 'OpenAI 兼容（旧）',
};

VIDEO_PROTOCOL_LABELS['runninghub-ai-app'] = 'RunningHub AI App / H3';

const VIDEO_PROTOCOL_OPTIONS: VideoProviderProtocol[] = [
  'runninghub-ai-app',
  'minimax-h3-video',
  'google-interactions-video',
  'ark-content-generation',
  'seedance-relay',
  'google-genai-video',
  'kling-official-video',
  'grok-relay-video',
  'xai-grpc-video',
  'openai-compatible-video',
];

const KLING_API2_MODELS = ['kling-3.0', 'kling-3.0-turbo'];
const KLING_LEGACY_MODELS = ['kling-v2-1', 'kling-v1-6'];

function providerStatus(
  provider?: ProviderConfig | ImageProviderConfig | VideoProviderConfig,
) {
  return provider?.status ?? 'idle';
}

function statusLabel(status: ReturnType<typeof providerStatus>) {
  if (status === 'success') return '正常';
  if (status === 'loading') return '验证中';
  if (status === 'error') return '异常';
  return '待验证';
}

function CapabilityValidationStatus({
  provider,
  protocol,
  credentialsReady = true,
}: {
  provider: ProviderConfig | ImageProviderConfig | VideoProviderConfig;
  protocol: string;
  credentialsReady?: boolean;
}) {
  const rawStatus = providerStatus(provider);
  const status = rawStatus === 'success' && !credentialsReady ? 'error' : rawStatus;
  return (
    <div className={`api-platform-model-validation is-${status}`} role="status">
      {status === 'error'
        ? <CircleAlert size={15} />
        : status === 'loading'
          ? <Loader2 className="api-platform-spinner" size={15} />
          : <CheckCircle2 size={15} />}
      <strong>{status === 'success' ? '最近验证成功' : statusLabel(status)}</strong>
      <span>
        {status === 'success'
          ? `地址可访问 · 鉴权成功 · ${protocol}`
          : provider.error || '尚未验证当前能力'}
      </span>
      <span className="api-platform-model-validation__autosave">修改会自动保存到本机</span>
    </div>
  );
}

function CapabilityHealthSummary({
  provider,
  protocol,
  baseUrl,
  apiKey,
}: {
  provider: ProviderConfig | ImageProviderConfig | VideoProviderConfig;
  protocol: string;
  baseUrl: string;
  apiKey: string;
}) {
  const rawStatus = providerStatus(provider);
  const credentialsReady = Boolean(baseUrl.trim() && apiKey.trim());
  const status = rawStatus === 'success' && !credentialsReady ? 'error' : rawStatus;
  const success = status === 'success';
  const failed = status === 'error';
  const stateLabel = success ? '已验证' : failed ? '验证失败' : status === 'loading' ? '验证中' : '待验证';
  const StateIcon = failed ? CircleAlert : status === 'loading' ? Loader2 : CheckCircle2;

  return (
    <div className={`api-platform-validation-grid is-${status}`} aria-label="当前能力验证摘要">
      <div className="api-platform-validation-item">
        <span><StateIcon className={status === 'loading' ? 'api-platform-spinner' : undefined} size={13} />地址</span>
        <strong>{success ? '访问正常' : baseUrl.trim() ? stateLabel : '尚未配置'}</strong>
        <small>{baseUrl.trim() ? 'Base URL 已填写' : '请先填写 Base URL'}</small>
      </div>
      <div className="api-platform-validation-item">
        <span><StateIcon className={status === 'loading' ? 'api-platform-spinner' : undefined} size={13} />鉴权</span>
        <strong>{success ? '鉴权成功' : apiKey.trim() ? stateLabel : '尚未配置'}</strong>
        <small>{apiKey.trim() ? 'API Key 已填写' : '请先填写 API Key'}</small>
      </div>
      <div className="api-platform-validation-item">
        <span><StateIcon className={status === 'loading' ? 'api-platform-spinner' : undefined} size={13} />协议</span>
        <strong>{protocol}</strong>
        <small>{success ? '协议识别完成' : '随连接验证确认'}</small>
      </div>
    </div>
  );
}

function platformProtocol(platform: ApiPlatformGroup): PlatformProtocol {
  if (platform.text?.providerType === 'gemini' || platform.image?.type === 'gemini') {
    return 'gemini';
  }
  if (platform.text?.providerType === 'grok' || /api\.x\.ai/i.test(platform.baseUrl) || /grok/i.test(platform.name)) {
    return 'grok';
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
    providerType: provider.protocol === 'google-genai-video' ? 'gemini' : 'openai-compatible',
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
  initialCapability,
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
  onDelete,
}: ApiPlatformWorkspaceProps) {
  const capabilities = platformCapabilities(platform);
  const [activeCapability, setActiveCapability] = useState<ApiPlatformCapability>(
    () => platform[initialCapability]
      ? initialCapability
      : MODEL_CAPABILITY_ORDER.find((capability) => Boolean(platform[capability])) ?? 'text',
  );
  const [modelPickerOpen, setModelPickerOpen] = useState(false);
  const [runningHubKeyOpen, setRunningHubKeyOpen] = useState(false);
  const [connectionExpanded, setConnectionExpanded] = useState(
    () => platform.video?.protocol !== 'runninghub-ai-app'
      && (!platform.baseUrl.trim() || !platform.apiKey.trim()),
  );
  const platformValidationWasLoading = useRef(false);
  const statuses = [platform.text, platform.image, platform.video]
    .filter(Boolean)
    .map((provider) => providerStatus(provider));
  const connectedCount = statuses.filter((status) => status === 'success').length;
  const hasError = statuses.includes('error');
  const isLoading = statuses.includes('loading');
  const sharedCredentialsReady = !(platform.text || platform.image) || Boolean(platform.baseUrl.trim() && platform.apiKey.trim());
  const videoIssue = platform.video ? videoProviderConfigurationIssue(platform.video) : undefined;
  const ready = Boolean(sharedCredentialsReady && !videoIssue);
  const videoOnlyKling = Boolean(platform.video?.protocol === 'kling-official-video' && !platform.text && !platform.image);
  const videoOnlyRunningHub = Boolean(platform.video?.protocol === 'runninghub-ai-app' && !platform.text && !platform.image);
  const primaryCredentialLabel = videoOnlyRunningHub
    ? 'RunningHub API Key'
    : videoOnlyKling
    ? platform.video?.authMode === 'kling-jwt' ? '可灵 Access Key' : '可灵 API Key'
    : 'API Key';
  const supportsPlatformModelDiscovery = Boolean(
    platform.text ||
    platform.image ||
    (platform.video
      && platform.video.protocol !== 'runninghub-ai-app'
      && platform.video.protocol !== 'kling-official-video'
      && platform.video.protocol !== 'xai-grpc-video'),
  );
  const platformErrors = [...new Set([
    platform.text?.error,
    platform.image?.error,
    platform.video?.error,
  ].filter((error): error is string => Boolean(error?.trim())))];
  const activeProvider = platform[activeCapability];
  const canOpenModelPicker = Boolean(activeProvider?.discoveredModels?.length);
  const protocolLabel = platform.video?.protocol === 'runninghub-ai-app' && !platform.text && !platform.image
    ? 'RunningHub AI App'
    : platformProtocol(platform) === 'gemini'
    ? 'Gemini 协议'
    : platformProtocol(platform) === 'grok'
      ? 'Grok / xAI 协议'
    : platformProtocol(platform) === 'volcengine'
      ? '方舟 / Ark 视频'
      : 'OpenAI 兼容';

  useEffect(() => {
    if (platform[initialCapability]) {
      setActiveCapability(initialCapability);
    }
  }, [initialCapability, platform.id]);

  useEffect(() => {
    setModelPickerOpen(false);
  }, [activeCapability]);

  useEffect(() => {
    if ((hasError || !ready) && !videoOnlyRunningHub) {
      setConnectionExpanded(true);
    }
  }, [hasError, ready, videoOnlyRunningHub]);

  useEffect(() => {
    if (isLoading) {
      platformValidationWasLoading.current = true;
      return;
    }

    if (
      platformValidationWasLoading.current &&
      capabilities.length > 0 &&
      connectedCount === capabilities.length &&
      !hasError
    ) {
      setConnectionExpanded(false);
    }
    platformValidationWasLoading.current = false;
  }, [capabilities.length, connectedCount, hasError, isLoading]);

  function selectCapability(
    capability: ApiPlatformCapability,
    provider?: ProviderConfig | ImageProviderConfig | VideoProviderConfig,
  ) {
    setModelPickerOpen(false);
    setActiveCapability(capability);
    if (!provider) onAddCapability(capability);
  }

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
          <span className="api-platform-autosave" title="修改会自动保存到本机">
            <CheckCircle2 size={13} />
            已保存到本机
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
          {platform.video?.protocol === 'runninghub-ai-app' ? (
            <button
              type="button"
              className="ghost-button compact-button"
              onPointerDown={onStopPointerDown}
              onClick={() => setRunningHubKeyOpen(true)}
            >
              <KeyRound size={14} />
              Key 设置
            </button>
          ) : null}
          <button
            type="button"
            className="danger-button compact-button"
            onPointerDown={onStopPointerDown}
            onClick={onDelete}
          >
            <Trash2 size={14} />
            删除平台
          </button>
        </div>
      </div>

      <section className={`api-platform-connection ${connectionExpanded ? 'is-expanded' : ''}`}>
        <div className="api-platform-connection__summary">
          <div className="api-platform-connection__identity">
            <span className={hasError ? 'is-error' : connectedCount > 0 ? 'is-success' : ''}>
              {hasError ? <CircleAlert size={15} /> : <CheckCircle2 size={15} />}
            </span>
            <div>
              <strong>连接配置</strong>
              <small>{isLoading ? '正在验证' : hasError ? '连接异常' : connectedCount > 0 ? '连接正常' : '尚未验证'}</small>
            </div>
          </div>
          <div className="api-platform-connection__value">
            <small>平台协议</small>
            <strong>{protocolLabel}</strong>
          </div>
          <div className="api-platform-connection__value api-platform-connection__url">
            <small>请求地址 / Base URL</small>
            <strong title={platform.baseUrl}>{platform.baseUrl || '未配置'}</strong>
          </div>
          <div className="api-platform-connection__value">
            <small>{primaryCredentialLabel}</small>
            <strong>{platform.apiKey ? '••••••••••••••••' : '未配置'}</strong>
          </div>
          <div className="api-platform-connection__actions">
            {videoOnlyRunningHub ? (
              <button
                type="button"
                className="ghost-button compact-button"
                onPointerDown={onStopPointerDown}
                onClick={() => setRunningHubKeyOpen(true)}
              >
                <KeyRound size={14} />
                {platform.apiKey ? '更换 Key' : '填写 Key'}
              </button>
            ) : (
              <button
                type="button"
                className="ghost-button compact-button"
                aria-expanded={connectionExpanded}
                onPointerDown={onStopPointerDown}
                onClick={() => setConnectionExpanded((value) => !value)}
              >
                {connectionExpanded ? '收起编辑' : '编辑连接'}
              </button>
            )}
            <button
              type="button"
              className="primary-button compact-button"
              disabled={!ready || isLoading || Boolean(platformTask)}
              onPointerDown={onStopPointerDown}
              onClick={onTestPlatform}
            >
              <Wifi size={15} />
              {isLoading ? '验证中…' : '验证连接'}
            </button>
          </div>
        </div>
        {connectionExpanded && !videoOnlyRunningHub ? (
          <div className="api-platform-connection__editor">
            <div className="api-platform-form">
              <label className="api-platform-form__field api-platform-form__field--name">
                <span>平台名称</span>
                <input
                  value={platform.name}
                  placeholder="例如 FHL / APIMART"
                  onPointerDown={onStopPointerDown}
                  onChange={(event) => onUpdatePlatformName(event.target.value)}
                />
              </label>
              <label className="api-platform-form__field api-platform-form__field--protocol">
                <span>平台协议</span>
                <select
                  value={platformProtocol(platform)}
                  onPointerDown={onStopPointerDown}
                  onChange={(event) => onChangeProtocol(event.target.value as PlatformProtocol)}
                >
                  <option value="openai">OpenAI 兼容</option>
                  <option value="grok">Grok / xAI</option>
                  <option value="gemini">Gemini 协议</option>
                  <option value="volcengine">方舟 / Ark 视频</option>
                </select>
              </label>
              <label className="api-platform-form__field api-platform-form__field--url">
                <span>请求地址 / Base URL</span>
                <BaseUrlInputWithSite
                  value={platform.baseUrl}
                  placeholder="https://api.example.com/v1"
                  fallbackSiteName={platform.name}
                  onPointerDown={onStopPointerDown}
                  onChange={(event) => onUpdatePlatformBaseUrl(event.target.value)}
                />
              </label>
              <label className="api-platform-form__field api-platform-form__field--key">
                <span>{primaryCredentialLabel}</span>
                <div className="api-platform-key-row">
                  <input
                    type={showKey ? 'text' : 'password'}
                    value={platform.apiKey}
                    placeholder={videoOnlyKling ? '粘贴 Kling Access Key' : '粘贴 API Key，密钥仅保存在本机'}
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
            <div className="api-platform-connection__editor-footer">
              <button
                type="button"
                className="ghost-button compact-button api-platform-probe-button"
                disabled={!platform.baseUrl.trim() || Boolean(platformTask)}
                onPointerDown={onStopPointerDown}
                onClick={onProbeProtocol}
              >
                {platformTask === 'probe-protocol' ? <Loader2 className="api-platform-spinner" size={15} /> : <Radar size={15} />}
                {platformTask === 'probe-protocol' ? '识别中…' : '识别协议'}
              </button>
              <span className={[
                'api-platform-connection-summary',
                hasError ? 'is-error' : connectedCount > 0 ? 'is-success' : isLoading ? 'is-loading' : '',
              ].filter(Boolean).join(' ')} role="status">
                {connectedCount > 0
                  ? `地址可访问 · 鉴权成功 · ${protocolLabel}`
                  : ready
                    ? `配置已填写 · ${protocolLabel}`
                    : '请先填写地址和鉴权信息'}
              </span>
            </div>
          </div>
        ) : null}
        {platformErrors.length ? (
          <div className="api-platform-inline-error" role="alert">
            <CircleAlert size={16} />
            <div>
              <strong>验证未通过</strong>
              {platformErrors.map((error) => <span key={error}>{error}</span>)}
            </div>
          </div>
        ) : null}
      </section>

      <section className="api-platform-block api-platform-models">
        <aside className="api-platform-capability-pane" aria-label="能力与模型导航">
          <div className="api-platform-block__head api-platform-models__head">
            <div>
              <strong>能力与模型</strong>
              <small>选择要管理的能力</small>
            </div>
          </div>
          <div className="api-platform-capability-list" role="list" aria-label="模型能力">
            {MODEL_CAPABILITY_ORDER.map((capability) => {
              const provider = platform[capability];
              const status = providerStatus(provider);
              const count = provider?.modelList.length ?? 0;
              return (
                <div
                  key={capability}
                  role="listitem"
                  className={[
                    'api-platform-capability-row',
                    `api-platform-capability-row--${capability}`,
                    activeCapability === capability ? 'is-active' : '',
                    provider ? 'is-enabled' : 'is-unconfigured',
                  ].filter(Boolean).join(' ')}
                >
                  <button
                    type="button"
                    className="api-platform-capability-row__select"
                    aria-current={activeCapability === capability ? 'page' : undefined}
                    aria-controls={`api-platform-model-panel-${capability}`}
                    title={provider ? `管理${CAPABILITY_LABELS[capability]}` : `启用${CAPABILITY_LABELS[capability]}`}
                    onPointerDown={onStopPointerDown}
                    onClick={() => selectCapability(capability, provider)}
                  >
                    <div className="api-platform-capability-row__label">
                      <span>
                        {capability === 'image'
                          ? <ImageIcon size={16} />
                          : capability === 'text'
                            ? <MessageSquare size={16} />
                            : <Video size={16} />}
                      </span>
                      <div>
                        <strong>{CAPABILITY_LABELS[capability]}</strong>
                        <small>{activeCapability === capability ? '当前正在管理' : CAPABILITY_DESCRIPTIONS[capability]}</small>
                      </div>
                    </div>
                    <div className="api-platform-capability-row__model">
                      <small>当前模型</small>
                      <strong title={provider?.model}>{provider?.model || '尚未选择'}</strong>
                    </div>
                    <span className="api-platform-capability-row__count">
                      {provider ? `${count} 个模型` : '未启用'}
                    </span>
                    <span className={`api-platform-capability-row__status is-${status}`}>
                      <i className={`api-status-dot api-status-dot--${status}`} />
                      {provider ? statusLabel(status) : '未启用'}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="ghost-button compact-button api-platform-capability-row__manage"
                    aria-current={activeCapability === capability ? 'page' : undefined}
                    aria-controls={`api-platform-model-panel-${capability}`}
                    title={provider ? `管理${CAPABILITY_LABELS[capability]}` : `启用${CAPABILITY_LABELS[capability]}`}
                    aria-label={provider ? `管理${CAPABILITY_LABELS[capability]}` : undefined}
                    onPointerDown={onStopPointerDown}
                    onClick={() => selectCapability(capability, provider)}
                  >
                    {provider ? <ChevronRight size={16} /> : '启用'}
                  </button>
                </div>
              );
            })}
          </div>
          <div className={[
            'api-platform-capability-pane__footer',
            hasError ? 'is-error' : connectedCount > 0 ? 'is-success' : '',
          ].filter(Boolean).join(' ')}>
            {hasError ? <CircleAlert size={13} /> : <CheckCircle2 size={13} />}
            <span>
              {connectedCount === capabilities.length && capabilities.length > 0
                ? '全部能力均已通过验证'
                : `${connectedCount}/${capabilities.length} 项能力已通过验证`}
            </span>
          </div>
        </aside>

        <section
          className={`api-platform-model-detail api-platform-model-detail--${activeCapability}`}
          aria-label={CAPABILITY_EDITOR_LABELS[activeCapability]}
        >
          <header className="api-platform-model-detail__head">
            <div className="api-platform-model-detail__identity">
              <span>
                {activeCapability === 'image'
                  ? <ImageIcon size={17} />
                  : activeCapability === 'text'
                    ? <MessageSquare size={17} />
                    : <Video size={17} />}
              </span>
              <div>
                <strong>{CAPABILITY_EDITOR_LABELS[activeCapability]}</strong>
                <small>{CAPABILITY_DESCRIPTIONS[activeCapability]}</small>
              </div>
            </div>
            {activeProvider ? (
              <div className="api-platform-model-detail__actions">
                <button
                  type="button"
                  className="ghost-button compact-button"
                  disabled={!supportsPlatformModelDiscovery || !platform.baseUrl.trim() || Boolean(platformTask)}
                  title={supportsPlatformModelDiscovery ? '从模型目录读取可用模型' : '当前官方协议不提供 OpenAI 兼容模型目录'}
                  onPointerDown={onStopPointerDown}
                  onClick={onFetchAllModels}
                >
                  {platformTask === 'fetch-models' ? <Loader2 className="api-platform-spinner" size={14} /> : <CloudDownload size={14} />}
                  {platformTask === 'fetch-models' ? '同步中…' : '同步模型'}
                </button>
                <button
                  type="button"
                  className="ghost-button compact-button"
                  disabled={!canOpenModelPicker}
                  title={canOpenModelPicker ? '搜索并选择已同步的模型' : '请先同步模型'}
                  onPointerDown={onStopPointerDown}
                  onClick={() => setModelPickerOpen(true)}
                >
                  <ListChecks size={14} />
                  选择模型
                </button>
              </div>
            ) : null}
          </header>
          <div className="api-platform-model-grid">
          {activeCapability === 'image' ? (
          <section
            className="api-platform-model-card api-platform-model-card--image"
            id="api-platform-model-panel-image"
            role="tabpanel"
            aria-label="生图模型设置"
          >
            {platform.image ? (
              <div className="api-platform-model-editor">
                <div className="api-platform-model-editor__current">
                  <div className="api-platform-model-editor__current-row">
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
                    <button
                      type="button"
                      className="ghost-button compact-button api-platform-model-test"
                      disabled={providerStatus(platform.image) === 'loading'}
                      onPointerDown={onStopPointerDown}
                      onClick={onTestImage}
                    >
                      <Wifi size={14} />
                      {providerStatus(platform.image) === 'loading' ? '测试中…' : '测试能力'}
                    </button>
                  </div>
                  <small>模型配置会自动保存到本机，测试仅验证当前能力。</small>
                  <CapabilityHealthSummary
                    provider={platform.image}
                    protocol={protocolLabel}
                    baseUrl={platform.image.baseUrl}
                    apiKey={platform.image.apiKey}
                  />
                </div>
                <ProviderModelDiscovery
                  provider={imageDiscoveryTarget(platform.image)}
                  preferredCapability="image"
                  title="生图模型"
                  description="从上游模型接口拉取并筛选图片模型。"
                  emptyText="还没有生图模型，可先拉取或手动填写当前模型。"
                  compact
                  hideHeader
                  pickerOpen={modelPickerOpen}
                  onPickerOpenChange={setModelPickerOpen}
                  onPatch={onPatchImage}
                />
              </div>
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
          ) : null}

          {activeCapability === 'text' ? (
          <section
            className="api-platform-model-card api-platform-model-card--text"
            id="api-platform-model-panel-text"
            role="tabpanel"
            aria-label="聊天模型设置"
          >
            {platform.text ? (
              <div className="api-platform-model-editor">
                <div className="api-platform-model-editor__current">
                  <div className="api-platform-model-editor__current-row">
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
                    <button
                      type="button"
                      className="ghost-button compact-button api-platform-model-test"
                      disabled={providerStatus(platform.text) === 'loading'}
                      onPointerDown={onStopPointerDown}
                      onClick={onTestText}
                    >
                      <Wifi size={14} />
                      {providerStatus(platform.text) === 'loading' ? '测试中…' : '测试能力'}
                    </button>
                  </div>
                  <small>模型配置会自动保存到本机，测试仅验证当前能力。</small>
                  <CapabilityHealthSummary
                    provider={platform.text}
                    protocol={protocolLabel}
                    baseUrl={platform.text.baseUrl}
                    apiKey={platform.text.apiKey}
                  />
                </div>
                <ProviderModelDiscovery
                  provider={textDiscoveryTarget(platform.text)}
                  preferredCapability="chat"
                  title="聊天模型"
                  description="从上游模型接口拉取并筛选文本模型。"
                  emptyText="还没有聊天模型，可先拉取或手动填写当前模型。"
                  compact
                  hideHeader
                  pickerOpen={modelPickerOpen}
                  onPickerOpenChange={setModelPickerOpen}
                  onPatch={onPatchText}
                />
              </div>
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
          ) : null}

          {activeCapability === 'video' ? (
          <section
            className="api-platform-model-card api-platform-model-card--video"
            id="api-platform-model-panel-video"
            role="tabpanel"
            aria-label="视频模型设置"
          >
            {platform.video ? (
              <>
                <div className="api-platform-video-test-row">
                  <span>{platform.video.modelList.length} 个视频模型</span>
                <button
                  type="button"
                  className="ghost-button compact-button"
                  disabled={providerStatus(platform.video) === 'loading'}
                  onPointerDown={onStopPointerDown}
                  onClick={onTestVideo}
                >
                  <Wifi size={14} />
                  {providerStatus(platform.video) === 'loading' ? '测试中…' : '测试能力'}
                </button>
                </div>
                <label className="api-platform-current-model">
                  <span>视频协议</span>
                  <select
                    aria-label="视频提供商协议"
                    value={platform.video.protocol}
                    onPointerDown={onStopPointerDown}
                    onChange={(event) => {
                      const protocol = event.target.value as VideoProviderProtocol;
                      const endpointDefaults: Partial<Record<VideoProviderProtocol, string>> = {
                        'ark-content-generation': 'https://ark.cn-beijing.volces.com',
                        'runninghub-ai-app': 'https://www.runninghub.cn',
                        'google-genai-video': 'https://generativelanguage.googleapis.com/v1beta',
                        'kling-official-video': 'https://api-singapore.klingai.com',
                        'grok-relay-video': 'https://apihost.cn/v1',
                        'xai-grpc-video': 'api.x.ai:443',
                      };
                      onPatchVideo({
                        protocol,
                        baseUrl: endpointDefaults[protocol] ?? platform.video?.baseUrl ?? '',
                        authMode: protocol === 'xai-grpc-video'
                            ? 'xai-grpc'
                            : protocol === 'google-genai-video'
                              ? 'api-key'
                              : 'api-key',
                      });
                    }}
                  >
                    {VIDEO_PROTOCOL_OPTIONS.map((protocol) => (
                      <option key={protocol} value={protocol}>{VIDEO_PROTOCOL_LABELS[protocol]}</option>
                    ))}
                  </select>
                  <small>协议决定鉴权方式、任务端点和可用参数，不会再统一按 Seedance 提交。</small>
                </label>

                {platform.video.protocol === 'google-genai-video' ? (
                  <div className="api-platform-video-auth-grid">
                    <label className="api-platform-current-model">
                      <span>Google 鉴权</span>
                      <select
                        value={platform.video.authMode === 'vertex-ai' ? 'vertex-ai' : 'api-key'}
                        onPointerDown={onStopPointerDown}
                        onChange={(event) => onPatchVideo({
                          authMode: event.target.value as NonNullable<VideoProviderConfig['authMode']>,
                        })}
                      >
                        <option value="api-key">Gemini API Key</option>
                        <option value="vertex-ai">Vertex AI / ADC</option>
                      </select>
                    </label>
                    {platform.video.authMode === 'vertex-ai' ? (
                      <>
                        <label className="api-platform-current-model">
                          <span>Google Cloud Project</span>
                          <input
                            value={platform.video.projectId ?? ''}
                            placeholder="my-gcp-project"
                            onPointerDown={onStopPointerDown}
                            onChange={(event) => onPatchVideo({ projectId: event.target.value })}
                          />
                        </label>
                        <label className="api-platform-current-model">
                          <span>Vertex Location</span>
                          <input
                            value={platform.video.location ?? 'us-central1'}
                            placeholder="us-central1"
                            onPointerDown={onStopPointerDown}
                            onChange={(event) => onPatchVideo({ location: event.target.value })}
                          />
                        </label>
                      </>
                    ) : null}
                  </div>
                ) : null}

                {platform.video.protocol === 'kling-official-video' ? (
                  <div className="api-platform-video-auth-grid">
                    <label className="api-platform-current-model">
                      <span>可灵鉴权版本</span>
                      <select
                        aria-label="可灵鉴权版本"
                        value={platform.video.authMode === 'kling-jwt' ? 'kling-jwt' : 'api-key'}
                        onPointerDown={onStopPointerDown}
                        onChange={(event) => {
                          const authMode = event.target.value as 'api-key' | 'kling-jwt';
                          const legacy = authMode === 'kling-jwt';
                          onPatchVideo({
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
                      <small>新配置默认使用 API 2.0；旧 JWT 配置继续兼容。</small>
                    </label>
                    {platform.video.authMode === 'kling-jwt' ? (
                      <label className="api-platform-current-model">
                        <span>可灵 Secret Key</span>
                        <input
                          type={showKey ? 'text' : 'password'}
                          value={platform.video.secretKey ?? ''}
                          placeholder="Secret Key（Access Key 填在上方）"
                          autoComplete="off"
                          onPointerDown={onStopPointerDown}
                          onChange={(event) => onPatchVideo({ secretKey: event.target.value })}
                        />
                        <small>Access Key 与 Secret Key 仅保存在本机密钥存储，调用时动态签发短时 JWT。</small>
                      </label>
                    ) : (
                      <p className="free-node-note" role="status">
                        API 2.0 使用原始 Bearer API Key，默认地址为 `https://api-singapore.klingai.com`。
                      </p>
                    )}
                  </div>
                ) : null}

                {platform.video.protocol === 'xai-grpc-video' ? (
                  <p className="free-node-note" role="status">
                    xAI 官方视频通过 `api.x.ai:443` 的 gRPC 服务调用，支持文生、首帧图生、多参考图、视频编辑和续写，并返回进度、审核状态与费用。
                  </p>
                ) : null}

                {platform.video.protocol === 'runninghub-ai-app' ? (
                  <RunningHubH3Settings
                    provider={platform.video}
                    onOpenKey={() => setRunningHubKeyOpen(true)}
                    onOpenExternal={(url) => onOpenExternal(url)}
                    onPatch={onPatchVideo}
                    onStopPointerDown={onStopPointerDown}
                  />
                ) : null}

                {[
                  'ark-content-generation',
                  'seedance-relay',
                  'kling-official-video',
                ].includes(platform.video.protocol) ? (
                  <VideoMediaUploadSettings
                    provider={platform.video}
                    showKey={showKey}
                    onStopPointerDown={onStopPointerDown}
                    onPatch={onPatchVideo}
                  />
                ) : null}

                {platform.video.protocol === 'runninghub-ai-app' ? (
                  <div className="runninghub-h3-model-summary">
                    <span>内置模型</span>
                    <strong>MiniMax H3</strong>
                    <small>模型与协议由 H3 工作流预设管理，无需手动填写。</small>
                  </div>
                ) : (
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
                )}
                {platform.video.protocol === 'runninghub-ai-app' || platform.video.protocol === 'kling-official-video' || platform.video.protocol === 'xai-grpc-video' ? (
                  <p className="free-node-note">
                    该协议不提供 OpenAI `/v1/models` 目录；模型版本由上方当前模型和本地能力注册表管理。
                  </p>
                ) : (
                  <ProviderModelDiscovery
                    provider={videoDiscoveryTarget(platform.video)}
                    preferredCapability="video"
                    title="视频模型"
                    description={platform.video.protocol === 'google-genai-video'
                      ? 'Google 模型目录可用于确认 VEO 模型权限。'
                      : '从上游模型接口拉取并筛选视频模型。'}
                    emptyText="还没有视频模型，可先拉取或手动填写当前模型。"
                    compact
                    hideHeader
                    pickerOpen={modelPickerOpen}
                    onPickerOpenChange={setModelPickerOpen}
                    onPatch={onPatchVideo}
                  />
                )}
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
          ) : null}
          </div>
          {activeProvider ? (
            <footer className="api-platform-model-detail__footer">
              <CapabilityValidationStatus
                provider={activeProvider}
                protocol={protocolLabel}
                credentialsReady={activeCapability === 'video' || Boolean(activeProvider.baseUrl.trim() && activeProvider.apiKey.trim())}
              />
            </footer>
          ) : null}
        </section>
      </section>

      {platform.video?.protocol === 'runninghub-ai-app' ? (
        <RunningHubKeyDialog
          open={runningHubKeyOpen}
          provider={platform.video}
          onClose={() => setRunningHubKeyOpen(false)}
          onOpenExternal={(url) => onOpenExternal(url)}
          onSave={onPatchVideo}
        />
      ) : null}

    </main>
  );
}
