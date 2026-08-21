import { create } from 'zustand';
import type { ConnectionStatus, ProviderConfig, ProviderType } from '../services/llm';
import {
  isKnownDefaultTextModelForAnotherProvider,
  providerTextModelPresets,
} from '../services/llm/textModels';
import {
  applyProviderSecrets,
  migrateProviderSecrets,
  PLATFORM_MANAGED_API_KEY,
  removeProviderSecret,
  setProviderSecret,
  stripProviderSecrets,
} from '../utils/localProviderSecrets';
import { readStorage, writeStorage } from '../utils/storage';

const STORE_KEY = 'dark-ai-workflow-profiles-v3';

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
    defaultModel: 'gemini-3.1-pro-preview',
    officialUrl: 'https://aistudio.google.com/app/apikey',
    docsUrl: 'https://ai.google.dev/gemini-api/docs/api-key',
  },
  anthropic: {
    apiLabel: 'Anthropic API',
    label: 'Claude',
    defaultBaseUrl: 'https://api.anthropic.com/v1',
    defaultModel: 'claude-opus-4-7',
    officialUrl: 'https://console.anthropic.com/settings/keys',
    docsUrl: 'https://platform.claude.com/docs',
  },
  qwen: {
    apiLabel: 'DashScope API',
    label: 'Qwen',
    defaultBaseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    defaultModel: 'qwen3-max',
    officialUrl: 'https://bailian.console.aliyun.com/',
    docsUrl: 'https://help.aliyun.com/zh/model-studio/',
  },
  modelscope: {
    apiLabel: 'ModelScope API-Inference',
    label: 'ModelScope Qwen3.5',
    defaultBaseUrl: 'https://api-inference.modelscope.cn/v1',
    defaultModel: 'Qwen/Qwen3.5-397B-A17B',
    officialUrl: 'https://modelscope.cn/my/myaccesstoken',
    docsUrl: 'https://modelscope.cn/docs/model-service/API-Inference/intro',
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
  runtimeModel?: string;
  embeddingModel?: string;
  modelList?: string[];
  discoveredModels?: ProviderConfig['discoveredModels'];
  modelListUpdatedAt?: string;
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

const defaultProfileIds: Partial<Record<ProviderType, string>> = {
  'openai-compatible': 'openai-main',
  anthropic: 'anthropic-main',
  gemini: 'gemini-main',
  deepseek: 'deepseek-main',
  qwen: 'qwen-main',
  modelscope: 'modelscope-qwen35-main',
};

function uniqueModels(models: string[]) {
  const seen = new Set<string>();
  return models
    .map((model) => model.trim())
    .filter(Boolean)
    .filter((model) => {
      const key = model.toLowerCase();
      if (seen.has(key)) {
        return false;
      }
      seen.add(key);
      return true;
    });
}

function isBuiltinDefaultProfileId(profile: Pick<LegacyProvider, 'id'>, providerType: ProviderType) {
  return Boolean(profile.id && profile.id === defaultProfileIds[providerType]);
}

function normalizeTextProviderModel(
  profile: LegacyProvider,
  providerType: ProviderType,
  model: string,
) {
  if (isBuiltinDefaultProfileId(profile, providerType) && isKnownDefaultTextModelForAnotherProvider(providerType, model)) {
    return PROVIDER_META[providerType].defaultModel;
  }
  return model;
}

function normalizeTextProviderModelList(
  providerType: ProviderType,
  model: string,
  modelList: string[] | undefined,
  sanitizeCrossProviderDefaults: boolean,
) {
  const legacyModels = sanitizeCrossProviderDefaults
    ? (modelList ?? []).filter((item) => !isKnownDefaultTextModelForAnotherProvider(providerType, item))
    : modelList ?? [];

  return uniqueModels([
    ...legacyModels,
    model,
    PROVIDER_META[providerType].defaultModel,
    ...providerTextModelPresets(providerType),
  ]);
}

function createProfile(
  providerType: ProviderType = 'openai-compatible',
  name?: string,
  id = `profile-${Date.now()}-${Math.random().toString(16).slice(2)}`,
): ProviderConfig {
  const meta = PROVIDER_META[providerType];
  return {
    id,
    profileName: name ?? (providerType === 'anthropic' ? 'Claude Opus' : `${meta.label} Profile`),
    providerType,
    baseUrl: meta.defaultBaseUrl,
    apiKey: '',
    model: meta.defaultModel,
    embeddingModel: providerType === 'openai-compatible' ? 'text-embedding-3-small' : '',
    modelList: normalizeTextProviderModelList(providerType, meta.defaultModel, undefined, true),
    status: 'idle',
    officialUrl: meta.officialUrl,
  };
}

const defaultProfiles: ProviderConfig[] = [
  {
    id: 'platform-managed-text',
    profileName: '平台托管语言模型',
    providerType: 'openai-compatible',
    baseUrl: '/api/managed/v1',
    apiKey: PLATFORM_MANAGED_API_KEY,
    model: 'platform-text-default',
    embeddingModel: '',
    modelList: ['platform-text-default'],
    status: 'idle',
    officialUrl: '',
  },
  createProfile('openai-compatible', 'OpenAI', 'openai-main'),
  createProfile('anthropic', 'Claude Opus', 'anthropic-main'),
  createProfile('gemini', 'Gemini 3.1 Pro', 'gemini-main'),
  createProfile('deepseek', 'DeepSeek', 'deepseek-main'),
  createProfile('qwen', 'Qwen3 Max', 'qwen-main'),
  createProfile('modelscope', 'Qwen3.5 ModelScope', 'modelscope-qwen35-main'),
];

const obsoleteDefaultProfileIds = new Set([
  'kimi-main',
  'minimax-main',
]);

const obsoleteDefaultProfileNames = new Set([
  'DeepSeek 生产',
  'Kimi K2.5',
  'MiniMax M2.5',
]);

function isObsoleteDefaultProfile(profile: LegacyProvider) {
  const profileName = profile.profileName ?? profile.providerName ?? '';
  return Boolean(
    (profile.id && obsoleteDefaultProfileIds.has(profile.id)) ||
      obsoleteDefaultProfileNames.has(profileName),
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
  const rawModel = shouldUpgradeDefaultOpenAIModel(profile)
    ? meta.defaultModel
    : profile.model ?? profile.selectedModel ?? meta.defaultModel;
  const model = normalizeTextProviderModel(profile, providerType, rawModel);
  const sanitizeCrossProviderDefaults = isBuiltinDefaultProfileId(profile, providerType);

  return {
    id: profile.id ?? `profile-${index}`,
    profileName: profile.profileName ?? profile.providerName ?? `${meta.label} Profile`,
    providerType,
    baseUrl: profile.baseUrl ?? meta.defaultBaseUrl,
    apiKey: profile.apiKey ?? '',
    model,
    runtimeModel: profile.runtimeModel,
    embeddingModel: profile.embeddingModel ?? (providerType === 'openai-compatible' ? 'text-embedding-3-small' : ''),
    modelList: normalizeTextProviderModelList(providerType, model, profile.modelList, sanitizeCrossProviderDefaults),
    discoveredModels: profile.discoveredModels,
    modelListUpdatedAt: profile.modelListUpdatedAt,
    status: profile.status ?? 'idle',
    error: profile.error,
    lastCheckedAt: profile.lastCheckedAt,
    officialUrl: profile.officialUrl ?? meta.officialUrl,
  };
}

const defaultProfileNameAliases: Partial<Record<ProviderType, string[]>> = {
  anthropic: ['claude', 'claude opus'],
  gemini: ['gemini', 'gemini 3.1 pro'],
  'openai-compatible': ['openai', 'openai profile', 'gpt5.5', 'gpt 5.5', 'gpt-5.5'],
  deepseek: ['deepseek', 'deepseek 生产'],
  qwen: ['qwen', 'qwen3 max'],
  modelscope: ['modelscope', 'modelscope qwen3.5', 'qwen3.5 modelscope', 'qwen3.5', 'qwen 3.5'],
};

function normalizeProfileText(value?: string) {
  return (value ?? '').trim().toLowerCase();
}

function normalizeProfileBaseUrl(value?: string) {
  return normalizeProfileText(value).replace(/\/+$/, '');
}

function defaultProfileForProviderType(providerType: ProviderType) {
  return defaultProfiles.find((profile) => profile.providerType === providerType);
}

function defaultProfileGroupKey(provider: ProviderConfig) {
  const meta = PROVIDER_META[provider.providerType];
  const defaultProfile = defaultProfileForProviderType(provider.providerType);
  if (!defaultProfile) {
    return undefined;
  }

  const baseUrl = normalizeProfileBaseUrl(provider.baseUrl);
  const defaultBaseUrl = normalizeProfileBaseUrl(meta.defaultBaseUrl);
  const model = normalizeProfileText(provider.model);
  const defaultModel = normalizeProfileText(meta.defaultModel);

  if (baseUrl !== defaultBaseUrl || model !== defaultModel) {
    return undefined;
  }

  return `${provider.providerType}:${baseUrl}:${model}`;
}

function isBuiltinDefaultProfile(provider: ProviderConfig) {
  const defaultProfile = defaultProfileForProviderType(provider.providerType);
  const groupKey = defaultProfileGroupKey(provider);
  if (!defaultProfile || !groupKey) {
    return false;
  }

  const profileName = normalizeProfileText(provider.profileName);
  const aliases = new Set([
    normalizeProfileText(defaultProfile.profileName),
    normalizeProfileText(PROVIDER_META[provider.providerType].label),
    ...(defaultProfileNameAliases[provider.providerType] ?? []),
  ]);

  return Boolean(
    provider.id === defaultProfile.id ||
      aliases.has(profileName) ||
      !provider.apiKey.trim(),
  );
}

function defaultProfileScore(provider: ProviderConfig) {
  return (
    (provider.apiKey.trim() ? 16 : 0) +
    (provider.status === 'success' ? 8 : 0) +
    (provider.id === defaultProfileForProviderType(provider.providerType)?.id ? 4 : 0) +
    (provider.model.trim() === PROVIDER_META[provider.providerType].defaultModel ? 2 : 0)
  );
}

function dedupeBuiltinDefaultProfiles(providers: ProviderConfig[]) {
  const defaultProfilesByGroup = new Map<string, ProviderConfig[]>();
  providers.forEach((provider) => {
    if (!isBuiltinDefaultProfile(provider)) {
      return;
    }
    const key = defaultProfileGroupKey(provider);
    if (!key) {
      return;
    }
    defaultProfilesByGroup.set(key, [...(defaultProfilesByGroup.get(key) ?? []), provider]);
  });

  if ([...defaultProfilesByGroup.values()].every((items) => items.length <= 1)) {
    return providers;
  }

  const keepers = new Set<ProviderConfig>();
  defaultProfilesByGroup.forEach((items) => {
    const keeper = items.reduce((best, provider) => (
      defaultProfileScore(provider) > defaultProfileScore(best) ? provider : best
    ));
    keepers.add(keeper);
  });

  return providers.filter((provider) => {
    if (!isBuiltinDefaultProfile(provider)) {
      return true;
    }
    const key = defaultProfileGroupKey(provider);
    return !key || keepers.has(provider);
  });
}

function createDefaultState(): PersistedState {
  return {
    providers: defaultProfiles,
    activeProviderId: defaultProfiles[0].id,
  };
}

function loadState(): PersistedState {
  const persisted = readStorage<Partial<PersistedState>>(STORE_KEY, createDefaultState());
  const persistedProviders = persisted.providers?.filter((provider) => !isObsoleteDefaultProfile(provider)) ?? [];
  migrateProviderSecrets('text', persistedProviders);
  const sourceProviders = persistedProviders.length
    ? [
      ...persistedProviders,
      ...defaultProfiles.filter((profile) => !persistedProviders.some((provider) => provider.id === profile.id)),
    ]
    : defaultProfiles;
  const providers = dedupeBuiltinDefaultProfiles(
    applyProviderSecrets('text', sourceProviders).map((provider, index) => normalizeProfile(provider, index)),
  );
  const normalizedProviders = providers.length
    ? providers
    : applyProviderSecrets('text', defaultProfiles).map((provider, index) => normalizeProfile(provider, index));

  return {
    providers: normalizedProviders,
    activeProviderId: normalizedProviders.some((provider) => provider.id === persisted.activeProviderId)
      ? persisted.activeProviderId!
      : normalizedProviders[0].id,
  };
}

function persist(state: PersistedState) {
  writeStorage(STORE_KEY, {
    providers: stripProviderSecrets(state.providers),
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
    const profileGroupKey = defaultProfileGroupKey(profile);
    const existingDefaultProfile = get().providers.find((provider) => (
      isBuiltinDefaultProfile(provider) &&
      defaultProfileGroupKey(provider) === profileGroupKey
    ));
    if (existingDefaultProfile) {
      const providers = dedupeBuiltinDefaultProfiles(get().providers);
      const activeProviderId = providers.find((provider) => defaultProfileGroupKey(provider) === profileGroupKey)?.id ??
        existingDefaultProfile.id;
      set((state) => {
        const next = { ...state, providers, activeProviderId };
        persist(next);
        return next;
      });
      return activeProviderId;
    }

    set((state) => {
      const next = {
        ...state,
        providers: dedupeBuiltinDefaultProfiles([...state.providers, profile]),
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
    removeProviderSecret('text', id);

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
    if ('apiKey' in patch) {
      setProviderSecret('text', id, patch.apiKey);
    }
    set((state) => {
      const providers = dedupeBuiltinDefaultProfiles(state.providers.map((provider) => {
        if (provider.id !== id) {
          return provider;
        }

        const providerType = patch.providerType ?? provider.providerType;
        const meta = PROVIDER_META[providerType];
        const typeChanged = patch.providerType && patch.providerType !== provider.providerType;
        const model = typeChanged ? meta.defaultModel : patch.model ?? provider.model;
        const modelList = normalizeTextProviderModelList(
          providerType,
          model,
          [
            ...(typeChanged ? [] : provider.modelList ?? []),
            ...(patch.modelList ?? []),
          ],
          typeChanged || isBuiltinDefaultProfileId(provider, providerType),
        );

        return {
          ...provider,
          ...patch,
          baseUrl: typeChanged ? meta.defaultBaseUrl : patch.baseUrl ?? provider.baseUrl,
          model,
          officialUrl: typeChanged ? meta.officialUrl : patch.officialUrl ?? provider.officialUrl,
          modelList,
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
      }));
      const next = {
        ...state,
        providers,
        activeProviderId: providers.some((provider) => provider.id === state.activeProviderId)
          ? state.activeProviderId
          : providers[0]?.id ?? state.activeProviderId,
      };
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
