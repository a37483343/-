import type { RunLog, VideoProviderConfig, VideoProviderProtocol } from '../../types';
import {
  applyProviderSecrets,
  migrateProviderSecrets,
} from '../../utils/localProviderSecrets';

export const arkSeedanceVideoModels = [
  'doubao-seedance-2-0-fast-260128',
  'doubao-seedance-2-0-260128',
];

export const seedanceRelayVideoModels = [
  'seedance2.0',
  'seedance2.0-fast',
  'doubao-seedance-2-0-fast-260128',
  'doubao-seedance-2-0-260128',
];

export const openAICompatibleVideoModels = [
  'sora-2',
  'sora-2-pro',
  'seedance2.0',
];

export const defaultVideoProviders: VideoProviderConfig[] = [
  {
    id: 'volcengine-seedance',
    label: '火山方舟 Seedance',
    protocol: 'ark-content-generation',
    baseUrl: 'https://ark.cn-beijing.volces.com',
    apiKey: '',
    model: 'doubao-seedance-2-0-fast-260128',
    modelList: arkSeedanceVideoModels,
    status: 'idle',
  },
  {
    id: 'seedance-relay',
    label: 'Seedance 中转站',
    protocol: 'seedance-relay',
    baseUrl: '',
    apiKey: '',
    model: 'seedance2.0',
    modelList: seedanceRelayVideoModels,
    status: 'idle',
  },
  {
    id: 'openai-video',
    label: 'OpenAI 兼容视频',
    protocol: 'openai-compatible-video',
    baseUrl: '',
    apiKey: '',
    model: 'sora-2',
    modelList: openAICompatibleVideoModels,
    status: 'idle',
  },
];

export const defaultVideoProvider = defaultVideoProviders[0];
export const defaultVideoProviderIds = new Set(defaultVideoProviders.map((provider) => provider.id));

const supportedVideoProviderProtocols = new Set<VideoProviderProtocol>([
  'ark-content-generation',
  'seedance-relay',
  'openai-compatible-video',
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function normalizeVideoProviderProtocol(protocol?: string): VideoProviderProtocol {
  return supportedVideoProviderProtocols.has(protocol as VideoProviderProtocol)
    ? protocol as VideoProviderProtocol
    : 'seedance-relay';
}

export function normalizeVideoModel(model?: string, fallbackModel?: string) {
  return (model ?? '').trim() || (fallbackModel ?? '').trim();
}

export function recommendedVideoModelList(provider: Pick<VideoProviderConfig, 'id' | 'protocol'>) {
  if (provider.id === 'volcengine-seedance' || provider.protocol === 'ark-content-generation') {
    return arkSeedanceVideoModels;
  }
  if (provider.protocol === 'openai-compatible-video') {
    return openAICompatibleVideoModels;
  }
  return seedanceRelayVideoModels;
}

export function isTransientVideoGenerationError(error?: string) {
  return Boolean(error && /(overload|server.+busy|temporarily unavailable|try again|too many requests|rate limit|request timed out|timed out|timeout|request failed with (429|500|502|503|504)|networkerror|fetch failed)/i.test(error));
}

function normalizeVideoProvider(provider: VideoProviderConfig, fallback: VideoProviderConfig): VideoProviderConfig {
  const protocol = normalizeVideoProviderProtocol(provider.protocol ?? fallback.protocol);
  const recommendedModels = recommendedVideoModelList({ id: provider.id || fallback.id, protocol });
  const model = normalizeVideoModel(provider.model, fallback.model) || recommendedModels[0] || fallback.model;
  const modelList = Array.from(new Set([
    ...recommendedModels,
    ...(provider.modelList ?? []),
    model,
  ].map((item) => normalizeVideoModel(item, model)).filter(Boolean)));
  const shouldClearStatus = isTransientVideoGenerationError(provider.error);

  return {
    ...fallback,
    ...provider,
    id: (provider.id || fallback.id).trim(),
    label: (provider.label || fallback.label).trim(),
    protocol,
    baseUrl: (provider.baseUrl ?? fallback.baseUrl ?? '').trim(),
    apiKey: provider.apiKey ?? '',
    model,
    modelList,
    status: shouldClearStatus ? 'idle' : provider.status ?? fallback.status ?? 'idle',
    error: shouldClearStatus ? undefined : provider.error,
    lastCheckedAt: shouldClearStatus ? undefined : provider.lastCheckedAt,
  };
}

export function normalizeVideoProviders(providers?: VideoProviderConfig[]) {
  const supportedProviders = (Array.isArray(providers) ? providers : [])
    .filter((provider): provider is VideoProviderConfig => (
      isRecord(provider) &&
      typeof provider.id === 'string' &&
      typeof provider.protocol === 'string' &&
      supportedVideoProviderProtocols.has(provider.protocol as VideoProviderProtocol)
    ));
  migrateProviderSecrets('video', supportedProviders);
  const providersWithSecrets = applyProviderSecrets('video', supportedProviders);
  const byId = new Map(providersWithSecrets.map((provider) => [provider.id, provider]));
  const defaultProvidersWithSecrets = applyProviderSecrets('video', defaultVideoProviders);
  const normalizedDefaults = defaultProvidersWithSecrets.map((provider) => {
    const persisted = byId.get(provider.id);
    return normalizeVideoProvider(persisted ? { ...provider, ...persisted } : provider, provider);
  });
  const customProviders = providersWithSecrets
    .filter((provider) => !defaultVideoProviderIds.has(provider.id))
    .map((provider) => normalizeVideoProvider(provider, {
      ...defaultVideoProvider,
      id: provider.id,
      label: provider.label || '视频 Provider',
      protocol: normalizeVideoProviderProtocol(provider.protocol),
      baseUrl: '',
      model: '',
      modelList: [],
    }));

  return [...normalizedDefaults, ...customProviders];
}

export function normalizeVideoRunLogs(logs?: RunLog[]) {
  return Array.isArray(logs) ? logs : [];
}
