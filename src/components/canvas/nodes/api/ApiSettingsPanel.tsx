import {
  ArrowLeft,
  ExternalLink,
  Image as ImageIcon,
  KeyRound,
  MessageSquare,
  Plus,
  Save,
  Settings2,
  Sparkles,
  Video as VideoIcon,
  X,
} from 'lucide-react';
import type { PointerEvent, WheelEvent } from 'react';
import { useEffect, useMemo, useState } from 'react';
import { useProviderWorkspace } from '../../../../providers';
import {
  discoveredModelIdsForCapability,
  fetchProviderModels,
  mergeModelLists,
  primaryImageModelIds,
  type DiscoveredModel,
  type ProviderConfig,
  type ProviderType,
} from '../../../../services/llm';
import { useWorkflowStore } from '../../../../store/workflowStore';
import { useToastStore } from '../../../../store/toastStore';
import type { ImageProviderConfig, VideoProviderConfig } from '../../../../types';
import {
  officialUrlForImageProvider,
  officialUrlForProvider,
  openExternal,
} from './apiSettingsPanelUtils';
import { ApiPlatformWorkspace } from './ApiPlatformWorkspace';
import { useApiSettingsPanelTests } from './useApiSettingsPanelTests';
import {
  API_PROVIDER_PRESETS,
  presetCapabilities,
  type ApiProviderPreset,
} from './apiProviderPresets';
import {
  buildApiPlatformGroups,
  groupApiPlatformsByCapability,
  platformCapabilities,
  platformContainsProvider,
  type ApiPlatformCapability,
  type ApiPlatformGroup,
} from './apiPlatformGroups';

interface ApiSettingsPanelProps {
  className?: string;
  onClose?: () => void;
}

type ApiPanelTarget =
  | { kind: 'text'; id: string }
  | { kind: 'image'; id: string }
  | { kind: 'video'; id: string };

type ApiSettingsView = 'providers' | 'presets';
type PlatformTask = 'fetch-models' | 'probe-protocol';

const STATUS_LABELS: Record<NonNullable<ProviderConfig['status']>, string> = {
  idle: '待验证',
  loading: '验证中',
  success: '已连接',
  error: '异常',
};

const CAPABILITY_LABELS: Record<ApiPlatformCapability, string> = {
  text: 'LLM',
  image: '生图',
  video: '生视频',
};

const PLATFORM_CAPABILITY_SECTIONS: Array<{
  capability: ApiPlatformCapability;
  label: string;
  emptyLabel: string;
}> = [
  { capability: 'text', label: 'LLM', emptyLabel: '暂无 LLM 平台' },
  { capability: 'image', label: '生图', emptyLabel: '暂无生图平台' },
  { capability: 'video', label: '生视频', emptyLabel: '暂无生视频平台' },
];

function stopNodeInput(event: PointerEvent<HTMLElement>) {
  event.stopPropagation();
}

function stopNodeWheel(event: WheelEvent<HTMLElement>) {
  event.stopPropagation();
}

function providerStatusLabel(status?: ProviderConfig['status']) {
  return STATUS_LABELS[status ?? 'idle'];
}

function platformReady(platform: ApiPlatformGroup) {
  const hasModel = Boolean(platform.text?.model.trim() || platform.image?.model.trim() || platform.video?.model.trim());
  return Boolean(platform.baseUrl.trim() && platform.apiKey.trim() && hasModel);
}

function platformStatus(platform: ApiPlatformGroup): ProviderConfig['status'] {
  const statuses = [platform.text?.status, platform.image?.status, platform.video?.status];
  if (statuses.includes('loading')) return 'loading';
  if (statuses.includes('success')) return 'success';
  if (statuses.includes('error')) return 'error';
  return 'idle';
}

function platformCapabilityModelCount(
  platform: ApiPlatformGroup,
  capability: ApiPlatformCapability,
) {
  return platform[capability]?.modelList.length ?? 0;
}

function PlatformCapabilityIcon({ capability, size = 14 }: { capability: ApiPlatformCapability; size?: number }) {
  if (capability === 'text') return <MessageSquare size={size} />;
  if (capability === 'image') return <ImageIcon size={size} />;
  return <VideoIcon size={size} />;
}

function ApiPlatformSidebarCard({
  platform,
  capability,
  selected,
  onSelect,
}: {
  platform: ApiPlatformGroup;
  capability: ApiPlatformCapability;
  selected: boolean;
  onSelect: (platform: ApiPlatformGroup, capability: ApiPlatformCapability) => void;
}) {
  const status = platformStatus(platform);
  const modelCount = platformCapabilityModelCount(platform, capability);

  return (
    <button
      type="button"
      className={[
        'api-provider-card api-platform-sidebar-card',
        `api-platform-sidebar-card--${capability}`,
        selected ? 'is-active' : '',
        platformReady(platform) ? 'is-configured' : 'is-missing',
        status === 'success' ? 'is-connected' : '',
      ].filter(Boolean).join(' ')}
      aria-label={`${platform.name || '未命名平台'}，${CAPABILITY_LABELS[capability]}，${modelCount} 个模型`}
      onPointerDown={stopNodeInput}
      onClick={() => onSelect(platform, capability)}
    >
      <span className="api-provider-card__mark">
        <PlatformCapabilityIcon capability={capability} />
      </span>
      <span className="api-provider-card__copy">
        <strong>{platform.name || '未命名平台'}</strong>
        <small>{platform.baseUrl || '未配置请求地址'}</small>
        <span className="api-platform-sidebar-card__capabilities">
          <span className={`api-platform-sidebar-card__kind api-platform-sidebar-card__kind--${capability}`}>
            <PlatformCapabilityIcon capability={capability} size={11} />
            {CAPABILITY_LABELS[capability]}
          </span>
          <em>{modelCount} 模型</em>
        </span>
      </span>
      <span className={`api-status-dot api-status-dot--${status}`} title={providerStatusLabel(status)} />
    </button>
  );
}

function discoveryProviderType(platform: ApiPlatformGroup): ProviderType {
  if (platform.text?.providerType === 'gemini' || platform.image?.type === 'gemini') {
    return 'gemini';
  }
  return platform.text?.providerType ?? 'openai-compatible';
}

function firstModel(current: string | undefined, models: string[]) {
  return current?.trim() || models[0] || '';
}

function officialUrlForVideoProvider(provider?: VideoProviderConfig) {
  if (!provider) {
    return '';
  }
  if (provider.protocol === 'ark-content-generation') {
    return 'https://console.volcengine.com/ark';
  }
  if (provider.protocol === 'openai-compatible-video') {
    return 'https://platform.openai.com/api-keys';
  }
  return '';
}

export function ApiSettingsPanel({ className, onClose }: ApiSettingsPanelProps) {
  const {
    textProviders: providers,
    activeTextProviderId: activeProviderId,
    setActiveTextProvider: setActiveProvider,
    addTextProvider: addProfile,
    deleteTextProvider: deleteProfile,
    updateTextProvider: updateProvider,
    setTextProviderStatus: setProviderStatus,
    imageProviders,
    activeImageProviderId,
    setActiveImageProvider,
    updateImageProvider,
    addImageProvider,
    deleteImageProvider,
    videoProviders,
    activeVideoProviderId,
    setActiveVideoProvider,
    updateVideoProvider,
    addVideoProvider,
    deleteVideoProvider,
  } = useProviderWorkspace();
  const addLog = useWorkflowStore((state) => state.addLog);
  const pushToast = useToastStore((state) => state.pushToast);
  const [showKey, setShowKey] = useState(false);
  const [view, setView] = useState<ApiSettingsView>('presets');
  const [presetKeys, setPresetKeys] = useState<Record<string, string>>({});
  const [platformTask, setPlatformTask] = useState<PlatformTask>();

  const activeProvider = providers.find((provider) => provider.id === activeProviderId) ?? providers[0];
  const activeImageProvider = imageProviders.find((provider) => provider.id === activeImageProviderId) ?? imageProviders[0];
  const activeVideoProvider = videoProviders.find((provider) => provider.id === activeVideoProviderId) ?? videoProviders[0];
  const {
    testConnection,
    testImageConnection,
    testVideoConnection,
  } = useApiSettingsPanelTests({
    activeProvider,
    activeImageProvider,
    activeVideoProvider,
    imageProviders,
    videoProviders,
    setProviderStatus,
    updateImageProvider,
    updateVideoProvider,
    addLog,
    pushToast,
  });
  const [target, setTarget] = useState<ApiPanelTarget>(() => ({ kind: 'text', id: activeProviderId }));

  useEffect(() => {
    if (target.kind === 'text' && providers.some((provider) => provider.id === target.id)) {
      return;
    }
    if (target.kind === 'image' && imageProviders.some((provider) => provider.id === target.id)) {
      return;
    }
    if (target.kind === 'video' && videoProviders.some((provider) => provider.id === target.id)) {
      return;
    }

    if (target.kind === 'video' && activeVideoProvider?.id) {
      setTarget({ kind: 'video', id: activeVideoProvider.id });
      return;
    }
    if (target.kind === 'image' && activeImageProvider?.id) {
      setTarget({ kind: 'image', id: activeImageProvider.id });
      return;
    }

    if (activeProvider?.id) {
      setTarget({ kind: 'text', id: activeProvider.id });
    }
  }, [activeImageProvider?.id, activeProvider?.id, activeVideoProvider?.id, imageProviders, providers, target, videoProviders]);

  const platforms = useMemo(
    () => buildApiPlatformGroups(providers, imageProviders, videoProviders),
    [imageProviders, providers, videoProviders],
  );
  const groupedPlatforms = useMemo(
    () => groupApiPlatformsByCapability(platforms),
    [platforms],
  );
  const selectedPlatform = platforms.find((platform) => (
    platformContainsProvider(platform, target.kind, target.id)
  )) ?? platforms[0];

  useEffect(() => {
    if (!selectedPlatform) return;
    if (selectedPlatform.text && selectedPlatform.text.id !== activeProviderId) {
      setActiveProvider(selectedPlatform.text.id);
    }
    if (selectedPlatform.image && selectedPlatform.image.id !== activeImageProviderId) {
      setActiveImageProvider(selectedPlatform.image.id);
    }
    if (selectedPlatform.video && selectedPlatform.video.id !== activeVideoProviderId) {
      setActiveVideoProvider(selectedPlatform.video.id);
    }
  }, [
    activeImageProviderId,
    activeProviderId,
    activeVideoProviderId,
    selectedPlatform,
    setActiveImageProvider,
    setActiveProvider,
    setActiveVideoProvider,
  ]);

  const connectedCount = useMemo(
    () => platforms.filter((platform) => platformStatus(platform) === 'success').length,
    [platforms],
  );
  const configuredCount = useMemo(
    () => platforms.filter(platformReady).length,
    [platforms],
  );

  function selectPlatform(platform: ApiPlatformGroup, preferredCapability?: ApiPlatformCapability) {
    setView('providers');
    if (platform.text) setActiveProvider(platform.text.id);
    if (platform.image) setActiveImageProvider(platform.image.id);
    if (platform.video) setActiveVideoProvider(platform.video.id);

    if (preferredCapability === 'text' && platform.text) {
      setTarget({ kind: 'text', id: platform.text.id });
      return;
    }
    if (preferredCapability === 'image' && platform.image) {
      setTarget({ kind: 'image', id: platform.image.id });
      return;
    }
    if (preferredCapability === 'video' && platform.video) {
      setTarget({ kind: 'video', id: platform.video.id });
      return;
    }

    if (platform.text) {
      setTarget({ kind: 'text', id: platform.text.id });
    } else if (platform.image) {
      setTarget({ kind: 'image', id: platform.image.id });
    } else if (platform.video) {
      setTarget({ kind: 'video', id: platform.video.id });
    }
  }

  function addPlatform() {
    const nextId = addProfile('custom');
    updateProvider(nextId, {
      profileName: 'API',
      baseUrl: '',
      apiKey: '',
      model: '',
      modelList: [],
      officialUrl: '',
    });
    setView('providers');
    setTarget({ kind: 'text', id: nextId });
    setActiveProvider(nextId);
    pushToast({ tone: 'success', title: '已新增平台', detail: '请填写名称、请求地址、API Key 和模型。' });
  }

  function updatePlatformName(value: string) {
    if (!selectedPlatform) return;
    if (selectedPlatform.text) updateProvider(selectedPlatform.text.id, { profileName: value });
    if (selectedPlatform.image) updateImageProvider(selectedPlatform.image.id, { label: value });
    if (selectedPlatform.video) updateVideoProvider(selectedPlatform.video.id, { label: value });
  }

  function updatePlatformBaseUrl(value: string) {
    if (!selectedPlatform) return;
    if (selectedPlatform.text) updateProvider(selectedPlatform.text.id, { baseUrl: value });
    if (selectedPlatform.image) updateImageProvider(selectedPlatform.image.id, { baseUrl: value });
    if (selectedPlatform.video) updateVideoProvider(selectedPlatform.video.id, { baseUrl: value });
  }

  function updatePlatformApiKey(value: string) {
    if (!selectedPlatform) return;
    if (selectedPlatform.text) updateProvider(selectedPlatform.text.id, { apiKey: value });
    if (selectedPlatform.image) updateImageProvider(selectedPlatform.image.id, { apiKey: value });
    if (selectedPlatform.video) updateVideoProvider(selectedPlatform.video.id, { apiKey: value });
  }

  function changePlatformProtocol(protocol: 'openai' | 'gemini' | 'volcengine') {
    if (!selectedPlatform) return;
    if (selectedPlatform.text) {
      const providerType = protocol === 'gemini' ? 'gemini' : 'custom';
      if (selectedPlatform.text.providerType !== providerType) {
        updateProvider(selectedPlatform.text.id, { providerType });
        updateProvider(selectedPlatform.text.id, {
          profileName: selectedPlatform.name,
          baseUrl: selectedPlatform.baseUrl,
          apiKey: selectedPlatform.apiKey,
        });
      }
    }
    if (selectedPlatform.image) {
      updateImageProvider(selectedPlatform.image.id, {
        type: protocol === 'gemini' ? 'gemini' : 'openai',
      });
    }
    if (selectedPlatform.video) {
      updateVideoProvider(selectedPlatform.video.id, {
        protocol: protocol === 'volcengine' ? 'ark-content-generation' : 'openai-compatible-video',
      });
    }
  }

  function addPlatformCapability(capability: ApiPlatformCapability) {
    if (!selectedPlatform) return;

    if (capability === 'text' && !selectedPlatform.text) {
      const id = addProfile(selectedPlatform.image?.type === 'gemini' ? 'gemini' : 'custom');
      updateProvider(id, {
        profileName: selectedPlatform.name,
        baseUrl: selectedPlatform.baseUrl,
        apiKey: selectedPlatform.apiKey,
        officialUrl: '',
      });
      setActiveProvider(id);
      setTarget({ kind: 'text', id });
    }

    if (capability === 'image' && !selectedPlatform.image) {
      const id = addImageProvider(selectedPlatform.text?.providerType === 'gemini' ? 'gemini' : 'openai');
      updateImageProvider(id, {
        label: selectedPlatform.name,
        baseUrl: selectedPlatform.baseUrl,
        apiKey: selectedPlatform.apiKey,
      });
      setActiveImageProvider(id);
      setTarget({ kind: 'image', id });
    }

    if (capability === 'video' && !selectedPlatform.video) {
      const id = addVideoProvider('openai-compatible-video');
      updateVideoProvider(id, {
        label: selectedPlatform.name,
        baseUrl: selectedPlatform.baseUrl,
        apiKey: selectedPlatform.apiKey,
      });
      setActiveVideoProvider(id);
      setTarget({ kind: 'video', id });
    }
  }

  function saveSelectedPlatform() {
    if (!selectedPlatform) return;
    pushToast({
      tone: platformReady(selectedPlatform) ? 'success' : 'info',
      title: platformReady(selectedPlatform) ? `${selectedPlatform.name} 已保存` : '配置已保存在本机',
      detail: platformReady(selectedPlatform)
        ? `已启用 ${platformCapabilities(selectedPlatform).map((item) => CAPABILITY_LABELS[item]).join('、')}。`
        : '仍需补充请求地址、API Key 或至少一个当前模型。',
    });
  }

  function deleteSelectedPlatform() {
    if (!selectedPlatform) return;
    const nextPlatform = platforms.find((platform) => platform.id !== selectedPlatform.id);
    let removed = 0;
    if (selectedPlatform.text && deleteProfile(selectedPlatform.text.id)) removed += 1;
    if (selectedPlatform.image && deleteImageProvider(selectedPlatform.image.id)) removed += 1;
    if (selectedPlatform.video && deleteVideoProvider(selectedPlatform.video.id)) removed += 1;

    if (nextPlatform) {
      selectPlatform(nextPlatform);
    }
    pushToast({
      tone: removed ? 'success' : 'error',
      title: removed ? `已删除 ${selectedPlatform.name}` : '无法删除平台',
      detail: removed ? undefined : '文本、图片或视频列表至少需要保留一个配置。',
    });
  }

  function testSelectedPlatform() {
    if (!selectedPlatform) return;
    if (selectedPlatform.text) {
      void testConnection();
    } else if (selectedPlatform.image) {
      void testImageConnection();
    } else if (selectedPlatform.video) {
      void testVideoConnection();
    }
  }

  function applyDiscoveredPlatformModels(
    platform: ApiPlatformGroup,
    models: DiscoveredModel[],
    providerType = discoveryProviderType(platform),
  ) {
    const updatedAt = new Date().toISOString();
    const chatModels = discoveredModelIdsForCapability(models, 'chat');
    const discoveredImageModels = discoveredModelIdsForCapability(models, 'image');
    const imageModels = primaryImageModelIds(models);
    const usableImageModels = imageModels.length ? imageModels : discoveredImageModels;
    const videoModels = discoveredModelIdsForCapability(models, 'video');

    if (chatModels.length) {
      const providerId = platform.text?.id ?? addProfile(providerType === 'gemini' ? 'gemini' : 'custom');
      const modelList = mergeModelLists(platform.text?.modelList ?? [], chatModels);
      updateProvider(providerId, {
        profileName: platform.name,
        providerType: providerType === 'gemini' ? 'gemini' : platform.text?.providerType ?? 'custom',
        baseUrl: platform.baseUrl,
        apiKey: platform.apiKey,
        model: firstModel(platform.text?.model, modelList),
        modelList,
        discoveredModels: models,
        modelListUpdatedAt: updatedAt,
      });
      setActiveProvider(providerId);
    }

    if (usableImageModels.length) {
      const providerId = platform.image?.id ?? addImageProvider(providerType === 'gemini' ? 'gemini' : 'openai');
      const modelList = mergeModelLists(platform.image?.modelList ?? [], usableImageModels);
      updateImageProvider(providerId, {
        label: platform.name,
        type: providerType === 'gemini' ? 'gemini' : platform.image?.type ?? 'openai',
        baseUrl: platform.baseUrl,
        apiKey: platform.apiKey,
        model: firstModel(platform.image?.model, modelList),
        modelList,
        discoveredModels: models,
        modelListUpdatedAt: updatedAt,
      });
      setActiveImageProvider(providerId);
    }

    if (videoModels.length) {
      const protocol = platform.video?.protocol ?? 'openai-compatible-video';
      const providerId = platform.video?.id ?? addVideoProvider(protocol);
      const modelList = mergeModelLists(platform.video?.modelList ?? [], videoModels);
      updateVideoProvider(providerId, {
        label: platform.name,
        protocol,
        baseUrl: platform.baseUrl,
        apiKey: platform.apiKey,
        model: firstModel(platform.video?.model, modelList),
        modelList,
        discoveredModels: models,
        modelListUpdatedAt: updatedAt,
      });
      setActiveVideoProvider(providerId);
    }

    return {
      chat: chatModels.length,
      image: usableImageModels.length,
      video: videoModels.length,
    };
  }

  async function fetchAllPlatformModels() {
    if (!selectedPlatform) return;
    if (!selectedPlatform.baseUrl.trim()) {
      pushToast({ tone: 'error', title: '无法拉取模型', detail: '请先填写请求地址 / Base URL。' });
      return;
    }

    setPlatformTask('fetch-models');
    try {
      const result = await fetchProviderModels({
        providerType: discoveryProviderType(selectedPlatform),
        baseUrl: selectedPlatform.baseUrl,
        apiKey: selectedPlatform.apiKey,
      });
      if (!result.ok) {
        pushToast({
          tone: 'error',
          title: '拉取全部模型失败',
          detail: result.error ?? '没有找到可用的模型列表接口。',
        });
        return;
      }

      const counts = applyDiscoveredPlatformModels(selectedPlatform, result.models);
      pushToast({
        tone: 'success',
        title: `已读取 ${result.models.length} 个模型`,
        detail: `聊天 ${counts.chat} · 生图 ${counts.image} · 视频 ${counts.video}`,
      });
    } finally {
      setPlatformTask(undefined);
    }
  }

  async function probePlatformProtocol() {
    if (!selectedPlatform) return;
    if (!selectedPlatform.baseUrl.trim()) {
      pushToast({ tone: 'error', title: '无法验证协议', detail: '请先填写请求地址 / Base URL。' });
      return;
    }

    const preferredType = discoveryProviderType(selectedPlatform);
    const candidates: ProviderType[] = preferredType === 'gemini'
      ? ['gemini', 'openai-compatible']
      : ['openai-compatible', 'gemini'];
    const errors: string[] = [];

    setPlatformTask('probe-protocol');
    try {
      for (const providerType of candidates) {
        const result = await fetchProviderModels({
          providerType,
          baseUrl: selectedPlatform.baseUrl,
          apiKey: selectedPlatform.apiKey,
          timeoutMs: 12000,
        });
        if (!result.ok) {
          if (result.error) errors.push(result.error);
          continue;
        }

        const protocol = providerType === 'gemini'
          ? 'gemini'
          : selectedPlatform.video?.protocol === 'ark-content-generation' && !selectedPlatform.text && !selectedPlatform.image
            ? 'volcengine'
            : 'openai';
        changePlatformProtocol(protocol);
        const counts = applyDiscoveredPlatformModels(selectedPlatform, result.models, providerType);
        pushToast({
          tone: 'success',
          title: `协议验证成功：${protocol === 'gemini' ? 'Gemini' : protocol === 'volcengine' ? '方舟 / Ark' : 'OpenAI 兼容'}`,
          detail: `已识别聊天 ${counts.chat}、生图 ${counts.image}、视频 ${counts.video} 个模型。`,
        });
        return;
      }

      pushToast({
        tone: 'error',
        title: '协议验证失败',
        detail: errors.filter((item, index) => errors.indexOf(item) === index).join('\n') || 'OpenAI 兼容与 Gemini 模型接口均不可用。',
      });
    } finally {
      setPlatformTask(undefined);
    }
  }

  function savePreset(preset: ApiProviderPreset) {
    const apiKey = presetKeys[preset.id]?.trim() ?? '';
    let nextTarget: ApiPanelTarget | undefined;

    if (preset.textModels.length) {
      const id = addProfile(preset.textProviderType ?? 'custom');
      updateProvider(id, {
        profileName: preset.name,
        baseUrl: preset.baseUrl,
        apiKey,
        model: preset.textModels[0],
        modelList: preset.textModels,
        officialUrl: preset.registerUrl,
      });
      setActiveProvider(id);
      nextTarget = { kind: 'text', id };
    }

    if (preset.imageModels.length) {
      const id = addImageProvider(preset.imageProviderType ?? 'openai');
      updateImageProvider(id, {
        label: preset.name,
        baseUrl: preset.baseUrl,
        apiKey,
        model: preset.imageModels[0],
        modelList: preset.imageModels,
      });
      setActiveImageProvider(id);
      nextTarget ??= { kind: 'image', id };
    }

    if (preset.videoModels.length) {
      const id = addVideoProvider(preset.videoProtocol ?? 'openai-compatible-video');
      updateVideoProvider(id, {
        label: preset.name,
        baseUrl: preset.baseUrl,
        apiKey,
        model: preset.videoModels[0],
        modelList: preset.videoModels,
      });
      setActiveVideoProvider(id);
      nextTarget ??= { kind: 'video', id };
    }

    if (nextTarget) {
      setTarget(nextTarget);
      if (nextTarget.kind === 'text') setActiveProvider(nextTarget.id);
      if (nextTarget.kind === 'image') setActiveImageProvider(nextTarget.id);
      if (nextTarget.kind === 'video') setActiveVideoProvider(nextTarget.id);
    }
    setView('providers');
    pushToast({ tone: 'success', title: `${preset.name} 配置已保存` });
  }

  const selectedOfficialUrl = selectedPlatform?.text
    ? officialUrlForProvider(selectedPlatform.text)
    : selectedPlatform?.image
      ? officialUrlForImageProvider(selectedPlatform.image)
      : officialUrlForVideoProvider(selectedPlatform?.video);

  return (
    <div
      className={['api-settings-panel api-settings-center', className].filter(Boolean).join(' ')}
      onWheel={stopNodeWheel}
    >
      {onClose ? (
        <button className="node-delete-button api-settings-close-button" type="button" title="关闭 API 设置" onPointerDown={stopNodeInput} onClick={onClose}>
          <X size={15} />
        </button>
      ) : null}
      <div className="api-settings-center-head">
        <div className="node-card-header">
          <span className="node-card-icon"><Settings2 size={18} /></span>
          <div>
            <strong>API 设置</strong>
            <small>管理平台地址、模型列表和 Key，密钥仅保存在本机</small>
          </div>
        </div>
        <div className="api-settings-overview" aria-label="API 配置状态">
          <span>
            <strong>{platforms.length}</strong>
            <small>平台</small>
          </span>
          <span>
            <strong>{providers.length}</strong>
            <small>LLM</small>
          </span>
          <span>
            <strong>{imageProviders.length}</strong>
            <small>生图</small>
          </span>
          <span>
            <strong>{videoProviders.length}</strong>
            <small>生视频</small>
          </span>
          <span>
            <strong>{connectedCount}</strong>
            <small>已连</small>
          </span>
        </div>
      </div>

      <div className="api-settings-center-layout">
        <aside className="api-provider-sidebar" aria-label="API 服务商">
          <div className="api-provider-sidebar__nav" aria-label="API 设置视图">
            <button
              type="button"
              className={view === 'providers' ? 'is-active' : ''}
              onPointerDown={stopNodeInput}
              onClick={() => setView('providers')}
            >
              <Settings2 size={14} />
              平台列表
            </button>
            <button
              type="button"
              className={view === 'presets' ? 'is-active' : ''}
              onPointerDown={stopNodeInput}
              onClick={() => setView('presets')}
            >
              <Sparkles size={14} />
              API 预设
            </button>
          </div>
          <div className="api-provider-sidebar__section api-platform-sidebar-section">
            <div className="api-provider-sidebar__title">
              <KeyRound size={13} />
              <span>平台列表</span>
              <small>{configuredCount}/{platforms.length} 已配置</small>
            </div>
            <div className="api-provider-sidebar__list api-platform-sidebar-list">
              {PLATFORM_CAPABILITY_SECTIONS.map((section) => {
                const sectionPlatforms = groupedPlatforms[section.capability];
                return (
                  <section
                    key={section.capability}
                    className={`api-platform-sidebar-group api-platform-sidebar-group--${section.capability}`}
                    data-testid={`api-platform-group-${section.capability}`}
                    aria-labelledby={`api-platform-sidebar-group-${section.capability}`}
                  >
                    <div className="api-platform-sidebar-group__head" id={`api-platform-sidebar-group-${section.capability}`}>
                      <span className="api-platform-sidebar-group__icon" aria-hidden="true">
                        <PlatformCapabilityIcon capability={section.capability} size={13} />
                      </span>
                      <strong>{section.label}</strong>
                      <small>{sectionPlatforms.length}</small>
                    </div>
                    <div className="api-platform-sidebar-group__list">
                      {sectionPlatforms.length ? sectionPlatforms.map((platform) => (
                        <ApiPlatformSidebarCard
                          key={`${section.capability}:${platform.id}`}
                          platform={platform}
                          capability={section.capability}
                          selected={selectedPlatform?.id === platform.id && target.kind === section.capability}
                          onSelect={selectPlatform}
                        />
                      )) : (
                        <p className="api-platform-sidebar-group__empty">{section.emptyLabel}</p>
                      )}
                    </div>
                  </section>
                );
              })}
            </div>
            <button
              type="button"
              className="ghost-button compact-button api-provider-sidebar__add api-platform-add-button"
              onPointerDown={stopNodeInput}
              onClick={addPlatform}
            >
              <Plus size={14} />
              新增平台
            </button>
            <button
              type="button"
              className="api-platform-preset-entry"
              onPointerDown={stopNodeInput}
              onClick={() => setView('presets')}
            >
              <Sparkles size={15} />
              <span>
                <strong>API 预设</strong>
                <small>一键写入地址、Key 与三类模型</small>
              </span>
            </button>
          </div>
        </aside>

        {view === 'presets' ? (
          <main className="api-settings-workspace api-preset-workspace">
            <div className="api-settings-workspace-head api-preset-workspace__head">
              <div>
                <span className="api-settings-kind-pill api-settings-kind-pill--preset">PRESETS</span>
                <h3>预设平台</h3>
                <p>获取 Key 后保存，配置会写入对应的文本、图片和视频服务列表。</p>
              </div>
              <button
                type="button"
                className="ghost-button compact-button"
                onPointerDown={stopNodeInput}
                onClick={() => setView('providers')}
              >
                <ArrowLeft size={14} />
                返回平台
              </button>
            </div>

            {(['stable', 'optional'] as const).map((category) => (
              <section className="api-preset-section" key={category}>
                <div className="api-preset-section__title">
                  <span className={`api-preset-section__indicator api-preset-section__indicator--${category}`} />
                  <strong>{category === 'stable' ? '稳定' : '可选'}</strong>
                </div>
                <div className="api-preset-grid">
                  {API_PROVIDER_PRESETS.filter((preset) => preset.category === category).map((preset) => (
                    <article className="api-preset-card" key={preset.id}>
                      <div className="api-preset-card__head">
                        <div>
                          <strong>{preset.name}</strong>
                          <p>{preset.summary}</p>
                        </div>
                        <div className="api-preset-card__capabilities" aria-label={`${preset.name} 支持能力`}>
                          {presetCapabilities(preset).map((capability) => (
                            <span key={capability} title={capability === 'text' ? '文本模型' : capability === 'image' ? '图片模型' : '视频模型'}>
                              {capability === 'text' ? <MessageSquare size={13} /> : capability === 'image' ? <ImageIcon size={13} /> : <VideoIcon size={13} />}
                            </span>
                          ))}
                        </div>
                      </div>
                      <div className="api-preset-card__tags">
                        {preset.highlights.map((highlight) => <span key={highlight}>{highlight}</span>)}
                      </div>
                      <label className="api-preset-card__key">
                        <span>API Key</span>
                        <input
                          type="password"
                          autoComplete="off"
                          value={presetKeys[preset.id] ?? ''}
                          placeholder={`粘贴 ${preset.name} API Key`}
                          onPointerDown={stopNodeInput}
                          onChange={(event) => setPresetKeys((keys) => ({ ...keys, [preset.id]: event.target.value }))}
                        />
                      </label>
                      <div className="api-preset-card__actions">
                        <button
                          type="button"
                          className="ghost-button compact-button"
                          onPointerDown={stopNodeInput}
                          onClick={() => openExternal(preset.registerUrl)}
                        >
                          <ExternalLink size={14} />
                          获取 Key
                        </button>
                        <button
                          type="button"
                          className="primary-button compact-button"
                          onPointerDown={stopNodeInput}
                          onClick={() => savePreset(preset)}
                        >
                          <Save size={14} />
                          保存配置
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            ))}
          </main>
        ) : selectedPlatform ? (
          <ApiPlatformWorkspace
            platform={selectedPlatform}
            showKey={showKey}
            officialUrl={selectedOfficialUrl}
            onStopPointerDown={stopNodeInput}
            onToggleShowKey={() => setShowKey((value) => !value)}
            onOpenExternal={openExternal}
            onUpdatePlatformName={updatePlatformName}
            onUpdatePlatformBaseUrl={updatePlatformBaseUrl}
            onUpdatePlatformApiKey={updatePlatformApiKey}
            onChangeProtocol={changePlatformProtocol}
            onPatchText={(patch) => {
              if (selectedPlatform.text) updateProvider(selectedPlatform.text.id, patch);
            }}
            onPatchImage={(patch) => {
              if (selectedPlatform.image) updateImageProvider(selectedPlatform.image.id, patch);
            }}
            onPatchVideo={(patch) => {
              if (selectedPlatform.video) updateVideoProvider(selectedPlatform.video.id, patch);
            }}
            onAddCapability={addPlatformCapability}
            onTestText={() => void testConnection()}
            onTestImage={() => void testImageConnection()}
            onTestVideo={() => void testVideoConnection()}
            onTestPlatform={testSelectedPlatform}
            platformTask={platformTask}
            onFetchAllModels={() => void fetchAllPlatformModels()}
            onProbeProtocol={() => void probePlatformProtocol()}
            onSave={saveSelectedPlatform}
            onDelete={deleteSelectedPlatform}
          />
        ) : (
          <main className="api-settings-workspace api-platform-empty">
            <KeyRound size={24} />
            <strong>还没有 API 平台</strong>
            <p>点击左侧“新增平台”开始配置。</p>
          </main>
        )}
      </div>
    </div>
  );
}
