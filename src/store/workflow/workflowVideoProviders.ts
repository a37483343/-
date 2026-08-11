import type { RunLog, VideoProviderConfig, VideoProviderProtocol } from '../../types';
import {
  applyProviderSecrets,
  migrateProviderSecrets,
} from '../../utils/localProviderSecrets';
import { inferVideoModelFamily } from '../../video/models/videoModelRegistry';

export const arkSeedanceVideoModels = [
  'doubao-seedance-2-0-fast-260128',
  'doubao-seedance-2-0-260128',
  'doubao-seedance-2-0-mini-260615',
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

export const veo3VideoModels = [
  'veo-3.1-generate-preview',
  'veo-3.1-fast-generate-preview',
  'veo-3.1-lite-generate-preview',
];

export const klingApi2VideoModels = [
  'kling-3.0',
  'kling-3.0-turbo',
];

export const klingLegacyVideoModels = [
  'kling-v2-1',
  'kling-v1-6',
];

export const klingVideoModels = [...klingApi2VideoModels, ...klingLegacyVideoModels];

export const grokVideoModels = [
  'grok-imagine-video',
  'grok-imagine-video-1.5-preview',
];

const legacyDefaultVideoProviderIds = new Set([
  'seedance-relay',
  'openai-video',
]);

export const defaultVideoProviders: VideoProviderConfig[] = [
  {
    id: 'volcengine-seedance',
    family: 'seedance2',
    label: '火山方舟 Seedance',
    protocol: 'ark-content-generation',
    authMode: 'api-key',
    baseUrl: 'https://ark.cn-beijing.volces.com',
    apiKey: '',
    model: 'doubao-seedance-2-0-fast-260128',
    modelList: arkSeedanceVideoModels,
    status: 'idle',
  },
  {
    id: 'google-veo3',
    label: 'Google VEO3',
    protocol: 'google-genai-video',
    family: 'veo3',
    authMode: 'api-key',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    apiKey: '',
    model: 'veo-3.1-generate-preview',
    modelList: veo3VideoModels,
    status: 'idle',
  },
  {
    id: 'kling-official',
    label: '可灵官方 API',
    protocol: 'kling-official-video',
    family: 'kling',
    authMode: 'api-key',
    baseUrl: 'https://api-singapore.klingai.com',
    apiKey: '',
    model: 'kling-3.0',
    modelList: klingApi2VideoModels,
    status: 'idle',
  },
  {
    id: 'grok-relay',
    label: 'Grok Relay API',
    protocol: 'grok-relay-video',
    family: 'grok',
    authMode: 'api-key',
    baseUrl: 'https://apihost.cn/v1',
    apiKey: '',
    model: 'grok-imagine-video',
    modelList: grokVideoModels,
    status: 'idle',
  },
  {
    id: 'platform-managed-video',
    label: '平台托管视频',
    protocol: 'openai-compatible-video',
    authMode: 'api-key',
    baseUrl: '/api/managed/v1',
    apiKey: 'server-managed',
    model: 'platform-video-default',
    modelList: ['platform-video-default'],
    status: 'idle',
  },
];

export const defaultVideoProvider = defaultVideoProviders[0];
export const defaultVideoProviderIds = new Set(defaultVideoProviders.map((provider) => provider.id));

const supportedVideoProviderProtocols = new Set<VideoProviderProtocol>([
  'ark-content-generation',
  'seedance-relay',
  'openai-compatible-video',
  'google-genai-video',
  'kling-official-video',
  'xai-grpc-video',
  'grok-relay-video',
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

export function videoModelFamilyForProtocol(protocol: VideoProviderProtocol) {
  if (protocol === 'ark-content-generation' || protocol === 'seedance-relay') return 'seedance2';
  if (protocol === 'google-genai-video') return 'veo3';
  if (protocol === 'kling-official-video') return 'kling';
  if (protocol === 'xai-grpc-video' || protocol === 'grok-relay-video') return 'grok';
  return undefined;
}

export function videoAuthModeForProtocol(protocol: VideoProviderProtocol): VideoProviderConfig['authMode'] {
  if (protocol === 'xai-grpc-video') return 'xai-grpc';
  return 'api-key';
}

export function recommendedVideoModelList(
  provider: Pick<VideoProviderConfig, 'id' | 'protocol'> & Partial<Pick<VideoProviderConfig, 'family' | 'model' | 'authMode'>>,
) {
  const family = provider.family ?? inferVideoModelFamily(provider.model) ?? videoModelFamilyForProtocol(provider.protocol);
  if (family === 'veo3') return veo3VideoModels;
  if (family === 'seedance2') {
    return provider.protocol === 'ark-content-generation' ? arkSeedanceVideoModels : seedanceRelayVideoModels;
  }
  if (family === 'kling') {
    return provider.authMode === 'kling-jwt' ? klingLegacyVideoModels : klingApi2VideoModels;
  }
  if (family === 'grok') {
    return provider.protocol === 'xai-grpc-video' ? ['grok-imagine-video'] : grokVideoModels;
  }
  if (provider.protocol === 'openai-compatible-video') {
    return openAICompatibleVideoModels;
  }
  return [];
}

export function isLegacyVideoProvider(provider: Pick<VideoProviderConfig, 'id' | 'protocol' | 'legacy'>) {
  return Boolean(
    provider.legacy ||
    legacyDefaultVideoProviderIds.has(provider.id),
  );
}

export function isSelectableVideoProvider(provider: VideoProviderConfig) {
  if (provider.id === 'platform-managed-video') return true;
  return !isLegacyVideoProvider(provider) && Boolean(
    provider.family ?? inferVideoModelFamily(provider.model) ?? videoModelFamilyForProtocol(provider.protocol),
  );
}

export function defaultVideoProviderForProtocol(protocol?: string) {
  const normalizedProtocol = normalizeVideoProviderProtocol(protocol);
  const family = videoModelFamilyForProtocol(normalizedProtocol);
  return defaultVideoProviders.find((provider) => provider.protocol === normalizedProtocol) ??
    defaultVideoProviders.find((provider) => provider.family === family) ??
    defaultVideoProvider;
}

export function defaultVideoBaseUrlForProtocol(protocol: VideoProviderProtocol, fallback = '') {
  if (protocol === 'ark-content-generation') return 'https://ark.cn-beijing.volces.com';
  if (protocol === 'google-genai-video') return 'https://generativelanguage.googleapis.com/v1beta';
  if (protocol === 'kling-official-video') return 'https://api-singapore.klingai.com';
  if (protocol === 'grok-relay-video') return 'https://apihost.cn/v1';
  if (protocol === 'xai-grpc-video') return 'api.x.ai:443';
  return fallback;
}

export function isTransientVideoGenerationError(error?: string) {
  return Boolean(error && /(overload|server.+busy|temporarily unavailable|try again|too many requests|rate limit|request timed out|timed out|timeout|request failed with (429|500|502|503|504)|networkerror|fetch failed)/i.test(error));
}

function normalizeVideoProvider(provider: VideoProviderConfig, fallback: VideoProviderConfig): VideoProviderConfig {
  const protocol = normalizeVideoProviderProtocol(provider.protocol ?? fallback.protocol);
  const requestedModel = normalizeVideoModel(provider.model, fallback.model);
  const authMode = provider.authMode ?? (
    protocol === 'kling-official-video' && (
      Boolean(provider.secretKey?.trim()) ||
      /^https?:\/\/api\.klingai\.com(?:\/|$)/i.test(provider.baseUrl ?? '')
    )
      ? 'kling-jwt'
      : fallback.authMode ?? videoAuthModeForProtocol(protocol)
  );
  const family = videoModelFamilyForProtocol(protocol) ??
    provider.family ??
    inferVideoModelFamily(requestedModel) ??
    fallback.family;
  const recommendedModels = recommendedVideoModelList({
    id: provider.id || fallback.id,
    protocol,
    family,
    model: requestedModel,
    authMode,
  });
  const requestedModelFamily = inferVideoModelFamily(requestedModel);
  const incompatibleKlingModel = family === 'kling' && !recommendedModels.includes(requestedModel);
  const model = (family && requestedModelFamily && requestedModelFamily !== family) || incompatibleKlingModel
    ? recommendedModels[0] ?? fallback.model
    : requestedModel || recommendedModels[0] || fallback.model;
  const modelList = Array.from(new Set([
    ...recommendedModels,
    ...(provider.modelList ?? []),
    model,
  ].map((item) => normalizeVideoModel(item, model)).filter((item) => (
    Boolean(item) &&
    (!family || !inferVideoModelFamily(item) || inferVideoModelFamily(item) === family) &&
    (family !== 'kling' || recommendedModels.includes(item))
  ))));
  const shouldClearStatus = isTransientVideoGenerationError(provider.error);

  return {
    ...fallback,
    ...provider,
    id: (provider.id || fallback.id).trim(),
    label: (provider.label || fallback.label).trim(),
    protocol,
    family,
    authMode,
    legacy: isLegacyVideoProvider({
      id: provider.id || fallback.id,
      protocol,
      legacy: provider.legacy ?? fallback.legacy,
    }),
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
    return normalizeVideoProvider(persisted ?? provider, provider);
  });
  const customProviders = providersWithSecrets
    .filter((provider) => !defaultVideoProviderIds.has(provider.id))
    .map((provider) => normalizeVideoProvider(provider, {
      ...defaultVideoProvider,
      id: provider.id,
      label: provider.label || '视频 Provider',
      protocol: normalizeVideoProviderProtocol(provider.protocol),
      family: videoModelFamilyForProtocol(normalizeVideoProviderProtocol(provider.protocol)),
      baseUrl: '',
      model: '',
      modelList: [],
    }));

  return [...normalizedDefaults, ...customProviders];
}

export function normalizeVideoRunLogs(logs?: RunLog[]) {
  return Array.isArray(logs) ? logs : [];
}
