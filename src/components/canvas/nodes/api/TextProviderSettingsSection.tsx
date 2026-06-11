import { ExternalLink, Eye, EyeOff, KeyRound, Loader2, Plus, Trash2, Wifi } from 'lucide-react';
import type { PointerEvent } from 'react';
import type { ProviderConfig, ProviderType } from '../../../../services/llm';
import { PROVIDER_META } from '../../../../store/apiStore';
import { ProviderModelDiscovery } from '../../ProviderModelDiscovery';
import { BaseUrlInputWithSite } from './BaseUrlInputWithSite';

interface TextProviderSettingsSectionProps {
  providers: ProviderConfig[];
  activeProvider: ProviderConfig;
  providerTypes: readonly ProviderType[];
  providerTypeSiteNames: Record<ProviderType, string>;
  showKey: boolean;
  showProfileStrip?: boolean;
  statusMessage?: string;
  statusTone?: 'error' | 'success';
  testDisabled: boolean;
  onStopPointerDown: (event: PointerEvent<HTMLElement>) => void;
  onSetActiveProvider: (id: string) => void;
  onAddProfile: () => void;
  onDeleteProfile: () => void;
  onUpdateProvider: (id: string, patch: Partial<ProviderConfig>) => void;
  onToggleShowKey: () => void;
  onTestConnection: () => void;
  officialUrlForProvider: (provider: ProviderConfig) => string;
  openExternal: (url?: string) => void;
  providerTypeSelectLabel: (providerType: ProviderType) => string;
}

export function TextProviderSettingsSection({
  providers,
  activeProvider,
  providerTypes,
  providerTypeSiteNames,
  showKey,
  showProfileStrip = true,
  statusMessage,
  statusTone,
  testDisabled,
  onStopPointerDown,
  onSetActiveProvider,
  onAddProfile,
  onDeleteProfile,
  onUpdateProvider,
  onToggleShowKey,
  onTestConnection,
  officialUrlForProvider,
  openExternal,
  providerTypeSelectLabel,
}: TextProviderSettingsSectionProps) {
  return (
    <div className="api-node-section api-node-section--text-api">
      <div className="api-node-title">
        <KeyRound size={15} />
        <span>文本大模型 API</span>
      </div>
      {showProfileStrip ? (
        <>
          <div
            className="profile-strip"
            onPointerDown={onStopPointerDown}
            onWheel={(event) => event.stopPropagation()}
          >
            {providers.map((provider) => {
              const officialUrl = officialUrlForProvider(provider);

              return (
                <span
                  key={provider.id}
                  className={provider.id === activeProvider.id ? 'api-profile-pill is-active' : 'api-profile-pill'}
                >
                  <button
                    type="button"
                    className="tab-button"
                    onPointerDown={onStopPointerDown}
                    onClick={() => onSetActiveProvider(provider.id)}
                  >
                    {provider.profileName}
                  </button>
                  <button
                    type="button"
                    className="api-profile-link"
                    title={officialUrl ? `打开 ${provider.profileName} API Key 页面` : '当前 Provider 没有官网链接'}
                    disabled={!officialUrl}
                    onPointerDown={onStopPointerDown}
                    onClick={(event) => {
                      event.stopPropagation();
                      openExternal(officialUrl);
                    }}
                  >
                    <ExternalLink size={12} />
                  </button>
                </span>
              );
            })}
          </div>
          <div className="api-mini-actions">
            <button
              type="button"
              className="ghost-button compact-button"
              onPointerDown={onStopPointerDown}
              onClick={onAddProfile}
            >
              <Plus size={14} /> 新增
            </button>
            <button
              type="button"
              className="danger-button compact-button"
              onPointerDown={onStopPointerDown}
              onClick={onDeleteProfile}
            >
              <Trash2 size={14} /> 删除
            </button>
          </div>
        </>
      ) : null}
      <div className="api-form-grid">
        <label>
          <span>Profile 名称</span>
          <input
            value={activeProvider.profileName}
            onPointerDown={onStopPointerDown}
            onChange={(event) => onUpdateProvider(activeProvider.id, { profileName: event.target.value })}
          />
        </label>
        <label>
          <span>Provider</span>
          <select
            value={activeProvider.providerType}
            onPointerDown={onStopPointerDown}
            onChange={(event) => {
              const providerType = event.target.value as ProviderType;
              onUpdateProvider(activeProvider.id, {
                providerType,
                profileName: providerType === 'anthropic' ? 'Claude Opus' : PROVIDER_META[providerType].label,
              });
            }}
          >
            {providerTypes.map((type) => (
              <option key={type} value={type}>{providerTypeSelectLabel(type)}</option>
            ))}
          </select>
        </label>
        <label className="span-2">
          <span>Base URL</span>
          <BaseUrlInputWithSite
            value={activeProvider.baseUrl}
            placeholder="https://api.example.com/v1 或中转站地址"
            fallbackSiteName={providerTypeSiteNames[activeProvider.providerType] || activeProvider.profileName}
            onPointerDown={onStopPointerDown}
            onChange={(event) => onUpdateProvider(activeProvider.id, { baseUrl: event.target.value })}
          />
        </label>
        <label>
          <span>API Key</span>
          <div className="inline-input-button">
            <input
              type={showKey ? 'text' : 'password'}
              value={activeProvider.apiKey}
              placeholder="sk-..."
              onPointerDown={onStopPointerDown}
              onChange={(event) => onUpdateProvider(activeProvider.id, { apiKey: event.target.value })}
            />
            <button type="button" className="icon-button" onPointerDown={onStopPointerDown} onClick={onToggleShowKey}>
              {showKey ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </div>
        </label>
        <label>
          <span>Model</span>
          <input
            value={activeProvider.model}
            list="api-node-models"
            onPointerDown={onStopPointerDown}
            onChange={(event) => onUpdateProvider(activeProvider.id, { model: event.target.value })}
          />
          <datalist id="api-node-models">
            {activeProvider.modelList.map((model) => (
              <option key={model} value={model} />
            ))}
          </datalist>
        </label>
      </div>
      {statusMessage && statusTone ? (
        <p className={`api-status-message api-status-message--${statusTone}`}>
          {statusMessage}
        </p>
      ) : null}
      <div className="api-test-action-row">
        <button
          className="primary-button node-wide-button"
          type="button"
          disabled={testDisabled}
          onPointerDown={onStopPointerDown}
          onClick={onTestConnection}
        >
          <Wifi size={16} />
          {activeProvider.status === 'loading' ? '测试中...' : '测试接口'}
        </button>
        {activeProvider.status === 'loading' ? (
          <span className="api-test-loading-chip" role="status" aria-live="polite">
            <Loader2 className="is-spinning" size={14} />
            <span>正在测试</span>
          </span>
        ) : null}
      </div>
      <ProviderModelDiscovery
        provider={{
          id: activeProvider.id,
          label: activeProvider.profileName,
          providerType: activeProvider.providerType,
          baseUrl: activeProvider.baseUrl,
          apiKey: activeProvider.apiKey,
          model: activeProvider.model,
          modelList: activeProvider.modelList,
          discoveredModels: activeProvider.discoveredModels,
          modelListUpdatedAt: activeProvider.modelListUpdatedAt,
        }}
        preferredCapability="chat"
        title="聊天模型"
        description="拉取当前平台可用于 LLM 节点的模型。"
        emptyText="还没有聊天模型，请先拉取或在上方手动填写模型。"
        onPatch={(patch) => onUpdateProvider(activeProvider.id, patch)}
      />
    </div>
  );
}
