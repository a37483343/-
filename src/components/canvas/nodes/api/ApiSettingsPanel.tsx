import {
  CheckCircle2,
  ExternalLink,
  Image as ImageIcon,
  KeyRound,
  MessageSquare,
  Plus,
  Settings2,
  Trash2,
  Video as VideoIcon,
  X,
} from 'lucide-react';
import type { PointerEvent, WheelEvent } from 'react';
import { useEffect, useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import type { ProviderConfig } from '../../../../services/llm';
import { useApiStore } from '../../../../store/apiStore';
import { useWorkflowStore } from '../../../../store/workflowStore';
import { selectWorkflowApiPanelState } from '../../../../store/workflow/workflowSelectors';
import { useToastStore } from '../../../../store/toastStore';
import type { ImageProviderConfig, VideoProviderConfig } from '../../../../types';
import type { ProviderModelDiscoveryTarget } from '../../ProviderModelDiscovery';
import {
  canonicalImageModel,
  providerPrimaryImageModels,
} from '../shared/providerModelOptions';
import {
  DEFAULT_TEST_PROMPT,
  isSelectableProviderType,
  officialUrlForImageProvider,
  officialUrlForProvider,
  openExternal,
  providerTypeSelectLabel,
  providerTypeSiteNames,
  providerTypes,
} from './apiSettingsPanelUtils';
import { ChatTestSection } from './ChatTestSection';
import { ImageProviderSettingsSection } from './ImageProviderSettingsSection';
import { TextProviderSettingsSection } from './TextProviderSettingsSection';
import { useApiSettingsPanelTests } from './useApiSettingsPanelTests';
import { providerTypeForVideoProtocol, VideoProviderSettingsSection } from './VideoProviderSettingsSection';

interface ApiSettingsPanelProps {
  className?: string;
  onClose?: () => void;
}

type ApiPanelTarget =
  | { kind: 'text'; id: string }
  | { kind: 'image'; id: string }
  | { kind: 'video'; id: string };

const STATUS_LABELS: Record<NonNullable<ProviderConfig['status']>, string> = {
  idle: '待验证',
  loading: '验证中',
  success: '已连接',
  error: '异常',
};

function stopNodeInput(event: PointerEvent<HTMLElement>) {
  event.stopPropagation();
}

function stopNodeWheel(event: WheelEvent<HTMLElement>) {
  event.stopPropagation();
}

function textProviderReady(provider?: ProviderConfig) {
  return Boolean(provider?.baseUrl.trim() && provider.apiKey.trim() && provider.model.trim());
}

function imageProviderReady(provider?: ImageProviderConfig) {
  return Boolean(provider?.baseUrl.trim() && provider.apiKey.trim() && provider.model.trim());
}

function videoProviderReady(provider?: VideoProviderConfig) {
  return Boolean(provider?.baseUrl.trim() && provider.apiKey.trim() && provider.model.trim());
}

function modelCountText(count: number) {
  return `${count} 模型`;
}

function providerStatusLabel(status?: ProviderConfig['status']) {
  return STATUS_LABELS[status ?? 'idle'];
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
  const providers = useApiStore((state) => state.providers);
  const activeProviderId = useApiStore((state) => state.activeProviderId);
  const setActiveProvider = useApiStore((state) => state.setActiveProvider);
  const addProfile = useApiStore((state) => state.addProfile);
  const deleteProfile = useApiStore((state) => state.deleteProfile);
  const updateProvider = useApiStore((state) => state.updateProvider);
  const setProviderStatus = useApiStore((state) => state.setProviderStatus);
  const {
    imageProviders,
    activeImageProviderId,
    setActiveImageProvider,
    updateImageProvider,
    videoProviders,
    activeVideoProviderId,
    setActiveVideoProvider,
    updateVideoProvider,
    addVideoProvider,
    deleteVideoProvider,
    addLog,
  } = useWorkflowStore(useShallow(selectWorkflowApiPanelState));
  const pushToast = useToastStore((state) => state.pushToast);
  const [showKey, setShowKey] = useState(false);
  const [showImageKey, setShowImageKey] = useState(false);
  const [showVideoKey, setShowVideoKey] = useState(false);

  const activeProvider = providers.find((provider) => provider.id === activeProviderId) ?? providers[0];
  const activeImageProvider = imageProviders.find((provider) => provider.id === activeImageProviderId) ?? imageProviders[0];
  const activeVideoProvider = videoProviders.find((provider) => provider.id === activeVideoProviderId) ?? videoProviders[0];
  const activeImageProviderModelDiscoveryTarget: ProviderModelDiscoveryTarget = {
    id: activeImageProvider.id,
    label: activeImageProvider.label,
    providerType: activeImageProvider.type === 'gemini' ? 'gemini' : 'openai-compatible',
    baseUrl: activeImageProvider.baseUrl,
    apiKey: activeImageProvider.apiKey,
    model: activeImageProvider.model,
    modelList: activeImageProvider.modelList,
    discoveredModels: activeImageProvider.discoveredModels,
    modelListUpdatedAt: activeImageProvider.modelListUpdatedAt,
  };
  const activeVideoProviderModelDiscoveryTarget: ProviderModelDiscoveryTarget = {
    id: activeVideoProvider.id,
    label: activeVideoProvider.label,
    providerType: providerTypeForVideoProtocol(activeVideoProvider.protocol),
    baseUrl: activeVideoProvider.baseUrl,
    apiKey: activeVideoProvider.apiKey,
    model: activeVideoProvider.model,
    modelList: activeVideoProvider.modelList,
    discoveredModels: activeVideoProvider.discoveredModels,
    modelListUpdatedAt: activeVideoProvider.modelListUpdatedAt,
  };
  const activeImageProviderModelOptions = providerPrimaryImageModels(activeImageProvider);
  const activeImageProviderSelectedModel = canonicalImageModel(activeImageProvider.model);
  const activeImageProviderOfficialUrl = officialUrlForImageProvider(activeImageProvider);
  const activeVideoProviderOfficialUrl = officialUrlForVideoProvider(activeVideoProvider);
  const {
    chatInput,
    setChatInput,
    chatMessages,
    clearChatMessages,
    chatLoading,
    canChat,
    canTestImageProvider,
    canTestAllImageProviders,
    canTestVideoProvider,
    canTestAllVideoProviders,
    imageProviderStatus,
    videoProviderStatus,
    textProviderStatusMessage,
    textProviderStatusTone,
    warning,
    testConnection,
    sendChat,
    testImageConnection,
    testAllImageConnections,
    testVideoConnection,
    testAllVideoConnections,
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

  const selectedKind = target.kind;
  const connectedCount = useMemo(
    () => [
      ...providers.map((provider) => provider.status),
      ...imageProviders.map((provider) => provider.status),
      ...videoProviders.map((provider) => provider.status),
    ].filter((status) => status === 'success').length,
    [imageProviders, providers, videoProviders],
  );
  const configuredCount = useMemo(
    () => [
      ...providers.filter(textProviderReady),
      ...imageProviders.filter(imageProviderReady),
      ...videoProviders.filter(videoProviderReady),
    ].length,
    [imageProviders, providers, videoProviders],
  );

  function selectTextProvider(id: string) {
    setTarget({ kind: 'text', id });
    setActiveProvider(id);
  }

  function selectImageProvider(id: string) {
    setTarget({ kind: 'image', id });
    setActiveImageProvider(id);
  }

  function selectVideoProvider(id: string) {
    setTarget({ kind: 'video', id });
    setActiveVideoProvider(id);
  }

  function addTextProvider() {
    const nextId = addProfile(isSelectableProviderType(activeProvider.providerType) ? activeProvider.providerType : 'openai-compatible');
    setTarget({ kind: 'text', id: nextId });
  }

  function deleteTextProvider() {
    if (!deleteProfile(activeProvider.id)) {
      pushToast({ tone: 'error', title: '至少保留一个 API Profile' });
    }
  }

  function addVideoProviderFromSidebar(protocol: VideoProviderConfig['protocol']) {
    const nextId = addVideoProvider(protocol);
    setTarget({ kind: 'video', id: nextId });
  }

  function deleteSelectedVideoProvider() {
    if (!deleteVideoProvider(activeVideoProvider.id)) {
      pushToast({ tone: 'error', title: '至少保留一个视频 Provider' });
      return;
    }
    setTarget({ kind: 'video', id: videoProviders.find((provider) => provider.id !== activeVideoProvider.id)?.id ?? activeVideoProvider.id });
  }

  const selectedTitle = selectedKind === 'text'
    ? activeProvider.profileName
    : selectedKind === 'image'
      ? activeImageProvider.label
      : activeVideoProvider.label;
  const selectedModel = selectedKind === 'text'
    ? activeProvider.model
    : selectedKind === 'image'
      ? activeImageProvider.model
      : activeVideoProvider.model;
  const selectedStatus = selectedKind === 'text'
    ? activeProvider.status
    : selectedKind === 'image'
      ? activeImageProvider.status ?? 'idle'
      : activeVideoProvider.status ?? 'idle';
  const selectedReady = selectedKind === 'text'
    ? textProviderReady(activeProvider)
    : selectedKind === 'image'
      ? imageProviderReady(activeImageProvider)
      : videoProviderReady(activeVideoProvider);
  const selectedOfficialUrl = selectedKind === 'text'
    ? officialUrlForProvider(activeProvider)
    : selectedKind === 'image'
      ? activeImageProviderOfficialUrl
      : activeVideoProviderOfficialUrl;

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
            <strong>API 设置中心</strong>
            <small>统一管理文本模型、图片生成和视频生成服务</small>
          </div>
        </div>
        <div className="api-settings-overview" aria-label="API 配置状态">
          <span>
            <strong>{providers.length}</strong>
            <small>文本</small>
          </span>
          <span>
            <strong>{imageProviders.length}</strong>
            <small>图片</small>
          </span>
          <span>
            <strong>{videoProviders.length}</strong>
            <small>视频</small>
          </span>
          <span>
            <strong>{configuredCount}</strong>
            <small>已填</small>
          </span>
          <span>
            <strong>{connectedCount}</strong>
            <small>已连</small>
          </span>
        </div>
      </div>

      <div className="api-settings-center-layout">
        <aside className="api-provider-sidebar" aria-label="API 服务商">
          <div className="api-provider-sidebar__section">
            <div className="api-provider-sidebar__title">
              <MessageSquare size={13} />
              <span>文本大模型</span>
            </div>
            <div className="api-provider-sidebar__list">
              {providers.map((provider) => (
                <button
                  key={provider.id}
                  type="button"
                  className={[
                    'api-provider-card',
                    target.kind === 'text' && target.id === provider.id ? 'is-active' : '',
                    textProviderReady(provider) ? 'is-configured' : 'is-missing',
                    provider.status === 'success' ? 'is-connected' : '',
                  ].filter(Boolean).join(' ')}
                  onPointerDown={stopNodeInput}
                  onClick={() => selectTextProvider(provider.id)}
                >
                  <span className="api-provider-card__mark">
                    <KeyRound size={14} />
                  </span>
                  <span className="api-provider-card__copy">
                    <strong>{provider.profileName}</strong>
                    <small>{provider.model || '未选择模型'}</small>
                  </span>
                  <span className={`api-status-dot api-status-dot--${provider.status}`} title={providerStatusLabel(provider.status)} />
                </button>
              ))}
            </div>
            <button
              type="button"
              className="ghost-button compact-button api-provider-sidebar__add"
              onPointerDown={stopNodeInput}
              onClick={addTextProvider}
            >
              <Plus size={14} />
              新增文本 Profile
            </button>
          </div>

          <div className="api-provider-sidebar__section">
            <div className="api-provider-sidebar__title">
              <ImageIcon size={13} />
              <span>图片生成</span>
            </div>
            <div className="api-provider-sidebar__list">
              {imageProviders.map((provider) => (
                <button
                  key={provider.id}
                  type="button"
                  className={[
                    'api-provider-card api-provider-card--image',
                    target.kind === 'image' && target.id === provider.id ? 'is-active' : '',
                    imageProviderReady(provider) ? 'is-configured' : 'is-missing',
                    provider.status === 'success' ? 'is-connected' : '',
                  ].filter(Boolean).join(' ')}
                  onPointerDown={stopNodeInput}
                  onClick={() => selectImageProvider(provider.id)}
                >
                  <span className="api-provider-card__mark">
                    <ImageIcon size={14} />
                  </span>
                  <span className="api-provider-card__copy">
                    <strong>{provider.label}</strong>
                    <small>{provider.model || '未选择模型'}</small>
                  </span>
                  <span className={`api-status-dot api-status-dot--${provider.status ?? 'idle'}`} title={providerStatusLabel(provider.status)} />
                </button>
              ))}
            </div>
          </div>

          <div className="api-provider-sidebar__section">
            <div className="api-provider-sidebar__title">
              <VideoIcon size={13} />
              <span>视频生成</span>
            </div>
            <div className="api-provider-sidebar__list">
              {videoProviders.map((provider) => (
                <button
                  key={provider.id}
                  type="button"
                  className={[
                    'api-provider-card api-provider-card--video',
                    target.kind === 'video' && target.id === provider.id ? 'is-active' : '',
                    videoProviderReady(provider) ? 'is-configured' : 'is-missing',
                    provider.status === 'success' ? 'is-connected' : '',
                  ].filter(Boolean).join(' ')}
                  onPointerDown={stopNodeInput}
                  onClick={() => selectVideoProvider(provider.id)}
                >
                  <span className="api-provider-card__mark">
                    <VideoIcon size={14} />
                  </span>
                  <span className="api-provider-card__copy">
                    <strong>{provider.label}</strong>
                    <small>{provider.model || '未选择模型'}</small>
                  </span>
                  <span className={`api-status-dot api-status-dot--${provider.status ?? 'idle'}`} title={providerStatusLabel(provider.status)} />
                </button>
              ))}
            </div>
            <div className="api-provider-sidebar__stack-actions">
              <button
                type="button"
                className="ghost-button compact-button api-provider-sidebar__add"
                onPointerDown={stopNodeInput}
                onClick={() => addVideoProviderFromSidebar('seedance-relay')}
              >
                <Plus size={14} />
                Seedance 中转
              </button>
              <button
                type="button"
                className="ghost-button compact-button api-provider-sidebar__add"
                onPointerDown={stopNodeInput}
                onClick={() => addVideoProviderFromSidebar('ark-content-generation')}
              >
                <Plus size={14} />
                方舟
              </button>
              <button
                type="button"
                className="ghost-button compact-button api-provider-sidebar__add"
                onPointerDown={stopNodeInput}
                onClick={() => addVideoProviderFromSidebar('openai-compatible-video')}
              >
                <Plus size={14} />
                OpenAI 兼容
              </button>
            </div>
          </div>
        </aside>

        <main className="api-settings-workspace">
          <div className="api-settings-workspace-head">
            <div>
              <span className={`api-settings-kind-pill api-settings-kind-pill--${selectedKind}`}>
                {selectedKind === 'text' ? 'TEXT' : selectedKind === 'image' ? 'IMAGE' : 'VIDEO'}
              </span>
              <h3>{selectedTitle}</h3>
              <p>
                {modelCountText(
                  selectedKind === 'text'
                    ? activeProvider.modelList.length
                    : selectedKind === 'image'
                      ? activeImageProvider.modelList.length
                      : activeVideoProvider.modelList.length,
                )}
                {' · '}
                {selectedModel || '未选择模型'}
              </p>
            </div>
            <div className="api-settings-workspace-actions">
              <span className={[
                'api-settings-readiness',
                selectedReady ? 'is-ready' : 'is-missing',
                selectedStatus === 'success' ? 'is-connected' : '',
              ].filter(Boolean).join(' ')}>
                {selectedStatus === 'success' ? <CheckCircle2 size={14} /> : <span className={`api-status-dot api-status-dot--${selectedStatus}`} />}
                {selectedReady ? providerStatusLabel(selectedStatus) : '待配置'}
              </span>
              <button
                type="button"
                className="ghost-button compact-button"
                disabled={!selectedOfficialUrl}
                onPointerDown={stopNodeInput}
                onClick={() => openExternal(selectedOfficialUrl)}
              >
                <ExternalLink size={14} />
                获取 Key
              </button>
              {selectedKind === 'text' ? (
                <button
                  type="button"
                  className="danger-button compact-button"
                  onPointerDown={stopNodeInput}
                  onClick={deleteTextProvider}
                >
                  <Trash2 size={14} />
                  删除
                </button>
              ) : selectedKind === 'video' ? (
                <button
                  type="button"
                  className="danger-button compact-button"
                  onPointerDown={stopNodeInput}
                  onClick={deleteSelectedVideoProvider}
                >
                  <Trash2 size={14} />
                  删除
                </button>
              ) : null}
            </div>
          </div>

          {selectedKind === 'text' ? (
            <>
              <TextProviderSettingsSection
                providers={providers}
                activeProvider={activeProvider}
                providerTypes={providerTypes}
                providerTypeSiteNames={providerTypeSiteNames}
                showKey={showKey}
                statusMessage={textProviderStatusMessage}
                statusTone={textProviderStatusTone}
                testDisabled={activeProvider.status === 'loading' || Boolean(warning)}
                showProfileStrip={false}
                onStopPointerDown={stopNodeInput}
                onSetActiveProvider={selectTextProvider}
                onAddProfile={addTextProvider}
                onDeleteProfile={deleteTextProvider}
                onUpdateProvider={updateProvider}
                onToggleShowKey={() => setShowKey((value) => !value)}
                onTestConnection={() => void testConnection()}
                officialUrlForProvider={officialUrlForProvider}
                openExternal={openExternal}
                providerTypeSelectLabel={providerTypeSelectLabel}
              />

              <ChatTestSection
                messages={chatMessages}
                input={chatInput}
                loading={chatLoading}
                canSend={canChat}
                placeholder={DEFAULT_TEST_PROMPT}
                onInputChange={setChatInput}
                onSend={() => void sendChat()}
                onClear={clearChatMessages}
                onStopPointerDown={stopNodeInput}
              />
            </>
          ) : selectedKind === 'image' ? (
            <ImageProviderSettingsSection
              imageProviders={imageProviders}
              activeProvider={activeImageProvider}
              modelDiscoveryTarget={activeImageProviderModelDiscoveryTarget}
              modelOptions={activeImageProviderModelOptions}
              selectedModel={activeImageProviderSelectedModel}
              status={imageProviderStatus}
              showKey={showImageKey}
              officialUrl={activeImageProviderOfficialUrl}
              canTestProvider={canTestImageProvider}
              canTestAllProviders={canTestAllImageProviders}
              showProviderSelector={false}
              onStopPointerDown={stopNodeInput}
              onSetActiveProvider={selectImageProvider}
              onUpdateProvider={updateImageProvider}
              onToggleShowKey={() => setShowImageKey((value) => !value)}
              onOpenExternal={openExternal}
              onTestProvider={() => void testImageConnection()}
              onTestAllProviders={() => void testAllImageConnections()}
            />
          ) : (
            <VideoProviderSettingsSection
              videoProviders={videoProviders}
              activeProvider={activeVideoProvider}
              modelDiscoveryTarget={activeVideoProviderModelDiscoveryTarget}
              status={videoProviderStatus}
              showKey={showVideoKey}
              canTestProvider={canTestVideoProvider}
              canTestAllProviders={canTestAllVideoProviders}
              showProviderSelector={false}
              onStopPointerDown={stopNodeInput}
              onSetActiveProvider={selectVideoProvider}
              onUpdateProvider={updateVideoProvider}
              onToggleShowKey={() => setShowVideoKey((value) => !value)}
              onTestProvider={() => void testVideoConnection()}
              onTestAllProviders={() => void testAllVideoConnections()}
            />
          )}
        </main>
      </div>
    </div>
  );
}
