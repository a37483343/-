import { create } from 'zustand';
import type { ConnectionStatus, ProviderConfig, ProviderType } from '../services/llm';
import { readStorage, writeStorage } from '../utils/storage';

const STORE_KEY = 'dark-ai-workflow-profiles-v3';

export const MODEL_PRESETS = [
  'gpt-5.2',
  'gpt-4o',
  'gpt-4o-mini',
  'gpt-5.5',
  'gemini-3-pro-preview',
  'gemini-3.1-pro',
  'gemini-3.0-pro',
  'deepseek-v4-pro',
  'deepseek-v3.2',
  'deepseek-chat',
  'deepseek-reasoner',
  'qwen3-max',
  'kimi-k2.5',
  'MiniMax-M2.5',
  'glm-4.5',
  'gemini-2.5-pro',
  'gemini-2.5-flash',
  'gemini-3-pro-image-preview',
];

export const PROVIDER_META: Record<
  ProviderType,
  {
    apiLabel: string;
    label: string;
    defaultBaseUrl: string;
    defaultModel: string;
    officialUrl: string;
    docsUrl?: string;
  }
> = {
  'openai-compatible': {
    apiLabel: 'OpenAI API',
    label: 'OpenAI',
    defaultBaseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-5.5',
    officialUrl: 'https://platform.openai.com/api-keys',
    docsUrl: 'https://platform.openai.com/docs',
  },
  deepseek: {
    apiLabel: 'DeepSeek API',
    label: 'DeepSeek',
    defaultBaseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-v4-pro',
    officialUrl: 'https://platform.deepseek.com/api_keys',
    docsUrl: 'https://api-docs.deepseek.com/',
  },
  glm: {
    apiLabel: '智谱 GLM API',
    label: '智谱 GLM',
    defaultBaseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    defaultModel: 'glm-4.5',
    officialUrl: 'https://bigmodel.cn/usercenter/proj-mgmt/apikeys',
    docsUrl: 'https://docs.bigmodel.cn/',
  },
  gemini: {
    apiLabel: 'Gemini API',
    label: 'Gemini',
    defaultBaseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    defaultModel: 'gemini-3-pro-preview',
    officialUrl: 'https://aistudio.google.com/app/apikey',
    docsUrl: 'https://ai.google.dev/gemini-api/docs/api-key',
  },
  qwen: {
    apiLabel: 'DashScope API',
    label: 'Qwen',
    defaultBaseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    defaultModel: 'qwen3-max',
    officialUrl: 'https://bailian.console.aliyun.com/',
    docsUrl: 'https://help.aliyun.com/zh/model-studio/',
  },
  kimi: {
    apiLabel: 'Moonshot API',
    label: 'Kimi',
    defaultBaseUrl: 'https://api.moonshot.cn/v1',
    defaultModel: 'kimi-k2.5',
    officialUrl: 'https://platform.moonshot.cn/console/api-keys',
    docsUrl: 'https://platform.moonshot.cn/docs',
  },
  minimax: {
    apiLabel: 'MiniMax API',
    label: 'MiniMax',
    defaultBaseUrl: 'https://api.minimax.io/v1',
    defaultModel: 'MiniMax-M2.5',
    officialUrl: 'https://platform.minimaxi.com/user-center/basic-information/interface-key',
    docsUrl: 'https://www.minimax.io/models/text',
  },
  custom: {
    apiLabel: '自定义 API',
    label: 'Custom',
    defaultBaseUrl: '',
    defaultModel: 'gpt-4o',
    officialUrl: '',
  },
};

interface LegacyProvider {
  id?: string;
  providerName?: string;
  profileName?: string;
  providerType?: ProviderType;
  baseUrl?: string;
  apiKey?: string;
  selectedModel?: string;
  model?: string;
  modelList?: string[];
  status?: ConnectionStatus;
  error?: string;
  lastCheckedAt?: string;
  officialUrl?: string;
}

interface PersistedState {
  providers: ProviderConfig[];
  activeProviderId: string;
}

interface ApiStore extends PersistedState {
  setActiveProvider: (id: string) => void;
  addProfile: (providerType?: ProviderType) => string;
  deleteProfile: (id: string) => boolean;
  updateProvider: (id: string, patch: Partial<ProviderConfig>) => void;
  setProviderStatus: (id: string, status: ConnectionStatus, error?: string) => void;
  addModelToProvider: (id: string, model: string) => void;
}

function createProfile(
  providerType: ProviderType = 'openai-compatible',
  name?: string,
  id = `profile-${Date.now()}-${Math.random().toString(16).slice(2)}`,
): ProviderConfig {
  const meta = PROVIDER_META[providerType];
  return {
    id,
    profileName: name ?? `${meta.label} Profile`,
    providerType,
    baseUrl: meta.defaultBaseUrl,
    apiKey: '',
    model: meta.defaultModel,
    modelList: Array.from(new Set([meta.defaultModel, ...MODEL_PRESETS])),
    status: 'idle',
    officialUrl: meta.officialUrl,
  };
}

const defaultProfiles: ProviderConfig[] = [
  createProfile('openai-compatible', 'OpenAI 主账号', 'openai-main'),
  createProfile('deepseek', 'DeepSeek 生产', 'deepseek-main'),
  createProfile('glm', '智谱 GLM', 'glm-main'),
  createProfile('qwen', 'Qwen3 Max', 'qwen-main'),
  createProfile('kimi', 'Kimi K2.5', 'kimi-main'),
  createProfile('minimax', 'MiniMax M2.5', 'minimax-main'),
];

function isUnmodifiedDefaultGeminiProfile(profile: LegacyProvider) {
  const providerType = profile.providerType ?? 'gemini';
  const model = profile.model ?? profile.selectedModel ?? PROVIDER_META.gemini.defaultModel;
  const profileName = profile.profileName ?? profile.providerName ?? 'Gemini Studio';
  const baseUrl = profile.baseUrl ?? PROVIDER_META.gemini.defaultBaseUrl;

  return (
    profile.id === 'gemini-main' &&
    providerType === 'gemini' &&
    profileName === 'Gemini Studio' &&
    !profile.apiKey?.trim() &&
    baseUrl === PROVIDER_META.gemini.defaultBaseUrl &&
    model === PROVIDER_META.gemini.defaultModel
  );
}

function shouldUpgradeDefaultOpenAIModel(profile: LegacyProvider) {
  const providerType = profile.providerType ?? 'openai-compatible';
  const model = profile.model ?? profile.selectedModel;
  const baseUrl = profile.baseUrl ?? PROVIDER_META['openai-compatible'].defaultBaseUrl;

  return (
    profile.id === 'openai-main' &&
    providerType === 'openai-compatible' &&
    !profile.apiKey?.trim() &&
    baseUrl === PROVIDER_META['openai-compatible'].defaultBaseUrl &&
    (!model || model === 'gpt-4o')
  );
}

function normalizeProfile(profile: LegacyProvider, index: number): ProviderConfig {
  const providerType = profile.providerType && PROVIDER_META[profile.providerType]
    ? profile.providerType
    : 'openai-compatible';
  const meta = PROVIDER_META[providerType];
  const model = shouldUpgradeDefaultOpenAIModel(profile)
    ? meta.defaultModel
    : profile.model ?? profile.selectedModel ?? meta.defaultModel;

  return {
    id: profile.id ?? `profile-${index}`,
    profileName: profile.profileName ?? profile.providerName ?? `${meta.label} Profile`,
    providerType,
    baseUrl: profile.baseUrl ?? meta.defaultBaseUrl,
    apiKey: profile.apiKey ?? '',
    model,
    modelList: Array.from(new Set([...(profile.modelList ?? []), model, meta.defaultModel, ...MODEL_PRESETS])),
    status: profile.status ?? 'idle',
    error: profile.error,
    lastCheckedAt: profile.lastCheckedAt,
    officialUrl: profile.officialUrl ?? meta.officialUrl,
  };
}

function createDefaultState(): PersistedState {
  return {
    providers: defaultProfiles,
    activeProviderId: defaultProfiles[0].id,
  };
}

function loadState(): PersistedState {
  const persisted = readStorage<Partial<PersistedState>>(STORE_KEY, createDefaultState());
  const sourceProviders = persisted.providers?.length
    ? [
      ...persisted.providers,
      ...defaultProfiles.filter((profile) => !persisted.providers?.some((provider) => provider.id === profile.id)),
    ]
    : defaultProfiles;
  const providers = sourceProviders.filter((provider) => !isUnmodifiedDefaultGeminiProfile(provider)).map(
    (provider, index) => normalizeProfile(provider, index),
  );
  const normalizedProviders = providers.length
    ? providers
    : defaultProfiles.map((provider, index) => normalizeProfile(provider, index));

  return {
    providers: normalizedProviders,
    activeProviderId: normalizedProviders.some((provider) => provider.id === persisted.activeProviderId)
      ? persisted.activeProviderId!
      : normalizedProviders[0].id,
  };
}

function persist(state: PersistedState) {
  writeStorage(STORE_KEY, {
    providers: state.providers,
    activeProviderId: state.activeProviderId,
  });
}

const initialState = loadState();

export const useApiStore = create<ApiStore>((set, get) => ({
  ...initialState,
  setActiveProvider: (id) => {
    set((state) => {
      const next = { ...state, activeProviderId: id };
      persist(next);
      return next;
    });
  },
  addProfile: (providerType = 'openai-compatible') => {
    const profile = createProfile(providerType);
    set((state) => {
      const next = {
        ...state,
        providers: [...state.providers, profile],
        activeProviderId: profile.id,
      };
      persist(next);
      return next;
    });
    return profile.id;
  },
  deleteProfile: (id) => {
    if (get().providers.length <= 1) {
      return false;
    }

    set((state) => {
      const providers = state.providers.filter((provider) => provider.id !== id);
      const next = {
        ...state,
        providers,
        activeProviderId: state.activeProviderId === id ? providers[0].id : state.activeProviderId,
      };
      persist(next);
      return next;
    });
    return true;
  },
  updateProvider: (id, patch) => {
    set((state) => {
      const providers = state.providers.map((provider) => {
        if (provider.id !== id) {
          return provider;
        }

        const providerType = patch.providerType ?? provider.providerType;
        const meta = PROVIDER_META[providerType];
        const typeChanged = patch.providerType && patch.providerType !== provider.providerType;

        return {
          ...provider,
          ...patch,
          baseUrl: typeChanged ? meta.defaultBaseUrl : patch.baseUrl ?? provider.baseUrl,
          model: typeChanged ? meta.defaultModel : patch.model ?? provider.model,
          officialUrl: typeChanged ? meta.officialUrl : patch.officialUrl ?? provider.officialUrl,
          modelList: Array.from(
            new Set([
              ...(provider.modelList ?? []),
              ...(patch.modelList ?? []),
              typeChanged ? meta.defaultModel : patch.model ?? provider.model,
              ...MODEL_PRESETS,
            ]),
          ),
          status:
            patch.status ??
            (typeChanged || patch.baseUrl !== undefined || patch.apiKey !== undefined || patch.model !== undefined
              ? 'idle'
              : provider.status),
          error:
            'error' in patch
              ? patch.error
              : patch.status === 'success' || patch.status === 'loading'
                ? undefined
                : typeChanged || patch.baseUrl !== undefined || patch.apiKey !== undefined || patch.model !== undefined
                  ? undefined
                  : provider.error,
        };
      });
      const next = { ...state, providers };
      persist(next);
      return next;
    });
  },
  setProviderStatus: (id, status, error) => {
    get().updateProvider(id, {
      status,
      error,
      lastCheckedAt: new Date().toISOString(),
    });
  },
  addModelToProvider: (id, model) => {
    const cleanModel = model.trim();
    if (!cleanModel) {
      return;
    }

    set((state) => {
      const providers = state.providers.map((provider) => {
        if (provider.id !== id || provider.modelList.includes(cleanModel)) {
          return provider;
        }
        return { ...provider, modelList: [...provider.modelList, cleanModel] };
      });
      const next = { ...state, providers };
      persist(next);
      return next;
    });
  },
}));

export function providerTypeLabel(providerType: ProviderType) {
  return PROVIDER_META[providerType].label;
}

export function isProviderRunnable(provider?: ProviderConfig) {
  return Boolean(
    provider &&
      provider.status === 'success' &&
      provider.apiKey.trim() &&
      provider.baseUrl.trim() &&
      provider.model.trim(),
  );
}
