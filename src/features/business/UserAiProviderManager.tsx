import { CheckCircle2, FlaskConical, Plus, Save, ShieldCheck, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useApiStore } from '../../store/apiStore';
import { useWorkflowStore } from '../../store/workflowStore';
import { businessRequest, patchBusiness, postBusiness } from './businessApi';
import type { UserAiProviderConfig } from './businessTypes';

const CANVAS_CUSTOM_BASE_URL = '/api/canvas/custom/v1';

const capabilityLabel: Record<UserAiProviderConfig['capability'], string> = {
  text: '语言',
  image: '图片',
  video: '视频',
  audio: '音频',
  multimodal: '多模态',
};

const endpointByCapability: Record<UserAiProviderConfig['capability'], string> = {
  text: 'chat/completions',
  image: 'images/generations',
  video: 'videos/generations',
  audio: 'audio/speech',
  multimodal: 'chat/completions',
};

function canvasProviderToken(providerId: string) {
  return `canvas-provider:${providerId}`;
}

function syncCanvasProviderConfigs(providers: UserAiProviderConfig[]) {
  const enabledProviders = providers.filter((provider) => Boolean(provider.enabled));
  const activeTokens = new Set(enabledProviders.map((provider) => canvasProviderToken(provider.id)));
  const textStore = useApiStore.getState();
  const workflowStore = useWorkflowStore.getState();

  textStore.providers
    .filter((provider) => provider.baseUrl === CANVAS_CUSTOM_BASE_URL && provider.apiKey.startsWith('canvas-provider:') && !activeTokens.has(provider.apiKey))
    .forEach((provider) => textStore.deleteProfile(provider.id));
  workflowStore.imageProviders
    .filter((provider) => provider.baseUrl === CANVAS_CUSTOM_BASE_URL && provider.apiKey.startsWith('canvas-provider:') && !activeTokens.has(provider.apiKey))
    .forEach((provider) => workflowStore.deleteImageProvider(provider.id));
  workflowStore.videoProviders
    .filter((provider) => provider.baseUrl === CANVAS_CUSTOM_BASE_URL && provider.apiKey.startsWith('canvas-provider:') && !activeTokens.has(provider.apiKey))
    .forEach((provider) => workflowStore.deleteVideoProvider(provider.id));

  enabledProviders.forEach((provider) => {
    const token = canvasProviderToken(provider.id);
    if (provider.capability === 'text' || provider.capability === 'multimodal') {
      const current = useApiStore.getState();
      const existing = current.providers.find((item) => item.apiKey === token);
      const id = existing?.id ?? current.addProfile('custom');
      useApiStore.getState().updateProvider(id, {
        profileName: `${provider.name}（画布云端）`,
        providerType: 'custom',
        baseUrl: CANVAS_CUSTOM_BASE_URL,
        apiKey: token,
        model: provider.model_id,
        modelList: [provider.model_id],
        officialUrl: '',
      });
    }
    if (provider.capability === 'image') {
      const current = useWorkflowStore.getState();
      const existing = current.imageProviders.find((item) => item.apiKey === token);
      const id = existing?.id ?? current.addImageProvider('openai');
      useWorkflowStore.getState().updateImageProvider(id, {
        label: `${provider.name}（画布云端）`,
        type: 'openai',
        baseUrl: CANVAS_CUSTOM_BASE_URL,
        apiKey: token,
        model: provider.model_id,
        modelList: [provider.model_id],
      });
    }
    if (provider.capability === 'video') {
      const current = useWorkflowStore.getState();
      const existing = current.videoProviders.find((item) => item.apiKey === token);
      const id = existing?.id ?? current.addVideoProvider('openai-compatible-video');
      useWorkflowStore.getState().updateVideoProvider(id, {
        label: `${provider.name}（画布云端）`,
        protocol: 'openai-compatible-video',
        baseUrl: CANVAS_CUSTOM_BASE_URL,
        apiKey: token,
        model: provider.model_id,
        modelList: [provider.model_id],
      });
    }
  });
}

export function UserAiProviderManager() {
  const [providers, setProviders] = useState<UserAiProviderConfig[]>([]);
  const [name, setName] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [modelId, setModelId] = useState('');
  const [capability, setCapability] = useState<UserAiProviderConfig['capability']>('image');
  const [saving, setSaving] = useState('');
  const [tested, setTested] = useState<Record<string, number>>({});
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const result = await businessRequest<{ providers: UserAiProviderConfig[] }>('/api/canvas/ai/providers');
    setProviders(result.providers);
    syncCanvasProviderConfigs(result.providers);
  }, []);

  useEffect(() => {
    void load().catch((requestError) => setError(requestError instanceof Error ? requestError.message : '画布自定义服务加载失败。'));
  }, [load]);

  async function createProvider() {
    setSaving('new');
    setError('');
    try {
      await postBusiness('/api/canvas/ai/providers', {
        name,
        baseUrl,
        apiKey,
        modelId,
        capability,
        endpointPath: endpointByCapability[capability],
      });
      setName('');
      setBaseUrl('');
      setApiKey('');
      setModelId('');
      await load();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : '画布自定义服务保存失败。');
    } finally {
      setSaving('');
    }
  }

  async function toggleProvider(provider: UserAiProviderConfig) {
    setSaving(provider.id);
    setError('');
    try {
      await patchBusiness(`/api/canvas/ai/providers/${provider.id}`, { enabled: !provider.enabled });
      await load();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : '画布自定义服务更新失败。');
    } finally {
      setSaving('');
    }
  }

  async function deleteProvider(providerId: string) {
    setSaving(providerId);
    setError('');
    try {
      await businessRequest(`/api/canvas/ai/providers/${providerId}`, { method: 'DELETE' });
      await load();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : '画布自定义服务删除失败。');
    } finally {
      setSaving('');
    }
  }

  async function testProvider(provider: UserAiProviderConfig) {
    setSaving(`test:${provider.id}`);
    setError('');
    try {
      const result = await postBusiness<{ ok: true; latencyMs: number }>(`/api/canvas/ai/providers/${provider.id}/test`);
      setTested((current) => ({ ...current, [provider.id]: result.latencyMs }));
      syncCanvasProviderConfigs(providers);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : '画布自定义服务连接测试失败。');
    } finally {
      setSaving('');
    }
  }

  return (
    <div className="business-admin-stack canvas-cloud-provider-manager">
      <div className="canvas-cloud-provider-manager__intro">
        <span><ShieldCheck aria-hidden="true" /></span>
        <div>
          <h3>画布云端加密服务</h3>
          <p>仅供无限画布使用。真实 API Key 加密保存在服务器，调用不消耗运营积分。</p>
        </div>
      </div>
      {error ? <p className="business-error" role="alert">{error}</p> : null}
      <div className="business-inline-form canvas-cloud-provider-manager__form">
        <label><span>服务名称</span><input value={name} onChange={(event) => setName(event.target.value)} placeholder="例如：我的图片中转" /></label>
        <label><span>API Base URL</span><input inputMode="url" value={baseUrl} onChange={(event) => setBaseUrl(event.target.value)} placeholder="https://relay.example.com/v1" /></label>
        <label><span>API Key</span><input type="password" autoComplete="off" value={apiKey} onChange={(event) => setApiKey(event.target.value)} placeholder="只会加密发送到本站服务器" /></label>
        <label><span>模型 ID</span><input value={modelId} onChange={(event) => setModelId(event.target.value)} placeholder="上游实际模型 ID" /></label>
        <label><span>模型类型</span><select value={capability} onChange={(event) => setCapability(event.target.value as UserAiProviderConfig['capability'])}>
          <option value="image">图片</option>
          <option value="text">语言</option>
          <option value="video">视频</option>
          <option value="audio">音频</option>
          <option value="multimodal">多模态</option>
        </select></label>
        <button type="button" disabled={saving === 'new' || !name || !baseUrl || !apiKey || !modelId} onClick={() => void createProvider()}>
          {saving === 'new' ? <Save aria-hidden="true" /> : <Plus aria-hidden="true" />}{saving === 'new' ? '保存中' : '添加服务'}
        </button>
      </div>
      <div className="business-ai-provider-list">
        {providers.map((provider) => (
          <div className="business-ai-provider-row" key={provider.id}>
            <div className="business-ai-row-title">
              <div><strong>{provider.name}</strong><small>{provider.model_id} · {capabilityLabel[provider.capability]} · Key 已加密</small></div>
              <label className="business-switch"><input type="checkbox" checked={Boolean(provider.enabled)} disabled={saving === provider.id} onChange={() => void toggleProvider(provider)} /><span />启用</label>
            </div>
            <div className="business-ai-provider-actions">
              <span>{provider.base_url}</span>
              {tested[provider.id] !== undefined ? <small><CheckCircle2 aria-hidden="true" />{tested[provider.id]} ms</small> : null}
              <button type="button" disabled={saving === `test:${provider.id}` || !provider.enabled} onClick={() => void testProvider(provider)}><FlaskConical aria-hidden="true" />{saving === `test:${provider.id}` ? '测试中' : '测试'}</button>
              <button type="button" disabled={saving === provider.id} onClick={() => void deleteProvider(provider.id)}><Trash2 aria-hidden="true" />删除</button>
            </div>
          </div>
        ))}
        {!providers.length ? <p className="business-empty">尚未添加画布自定义服务</p> : null}
      </div>
    </div>
  );
}
