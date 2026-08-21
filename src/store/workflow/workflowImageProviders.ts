import type { ImageProviderConfig, RunLog } from '../../types';
import {
  OPENAI_IMAGE_DEFAULT_MODEL,
  OPENAI_IMAGE_MODELS,
  canonicalOpenAIImageModel,
} from '../../services/llm/openaiImageModels';
import {
  applyProviderSecrets,
  migrateProviderSecrets,
} from '../../utils/localProviderSecrets';

export const openAIImageModels = [...OPENAI_IMAGE_MODELS];
export const geminiImageModels = [
  'nanobanana2',
  'nano-banana-pro',
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function normalizeImageModel(model?: string, _imageSize?: string) {
  const cleanModel = (model ?? '').trim();
  return canonicalOpenAIImageModel(cleanModel);
}

function stripModelDisplaySuffix(model: string) {
  return model
    .replace(/\s*(?:\[[^\]]+\]|\([^)]*\)|（[^）]*）)\s*$/g, '')
    .trim();
}

export function normalizeGeminiImageModel(model?: string) {
  const cleanModel = (model ?? '').trim().replace(/^models\//, '');
  const compactModel = stripModelDisplaySuffix(cleanModel).toLowerCase().replace(/[\s_-]+/g, '');
  if (
    compactModel === 'nanobanana2' ||
    compactModel === 'nanobanana' ||
    compactModel === 'nanobanana2bigmodel' ||
    compactModel === 'gemini3.1flashimage' ||
    compactModel === 'gemini31flashimage' ||
    compactModel === 'gemini3.1flashimagepreview' ||
    compactModel === 'gemini31flashimagepreview'
  ) {
    return 'nanobanana2';
  }
  if (
    compactModel === 'nanobananapro' ||
    compactModel === 'nanobananaprobigmodel' ||
    compactModel === 'gemini3proimage' ||
    compactModel === 'gemini3proimagepreview'
  ) {
    return 'nano-banana-pro';
  }
  return cleanModel;
}

export function normalizeProviderImageModel(
  provider: Pick<ImageProviderConfig, 'type'> & Partial<Pick<ImageProviderConfig, 'id'>>,
  model?: string,
  fallbackModel?: string,
) {
  if (provider.id === 'platform-managed-image') {
    return (model ?? '').trim() || (fallbackModel ?? '').trim() || OPENAI_IMAGE_DEFAULT_MODEL;
  }
  if (provider.type === 'gemini') {
    return normalizeGeminiImageModel(model) || normalizeGeminiImageModel(fallbackModel) || geminiImageModels[0];
  }
  if (provider.type === 'openai') {
    const normalized = normalizeImageModel(model);
    if (openAIImageModels.includes(normalized as (typeof openAIImageModels)[number])) {
      return normalized;
    }
    const fallback = normalizeImageModel(fallbackModel);
    if (openAIImageModels.includes(fallback as (typeof openAIImageModels)[number])) {
      if (provider.id === 'openai-image' || provider.id === 'platform-managed-image') {
        return fallback;
      }
    }
    if (provider.id && provider.id !== 'openai-image' && provider.id !== 'platform-managed-image') {
      return normalized || fallback || openAIImageModels[0];
    }
    return fallback || openAIImageModels[0];
  }
  return normalizeImageModel(model) || normalizeImageModel(fallbackModel);
}

export function isTransientImageGenerationError(error?: string) {
  return Boolean(error && /(cpu.+overload|overload|server.+busy|temporarily unavailable|try again|too many requests|rate limit|request timed out|timed out|timeout|request failed with (429|500|502|503|504)|responseStreamDisconnected|stream\s+(?:error:\s*)?(?:disconnected|closed)|disconnected before completion|stream closed before response|gpt-image-2 base model is disabled|please use gpt-image-2-(2k|4k)|auth_unavailable.+providers=codex|size 4096x4096 is not allowed for gpt-image-2-4k)/i.test(error));
}

function isStaleOpenAIImageRoutingLog(log: RunLog) {
  const error = log.error ?? '';
  return log.nodeId === 'api' &&
    /(?:gpt-image-2 base model is disabled|auth_unavailable.+providers=codex.+model=gpt-image-2\b)/i.test(error) &&
    !/model=gpt-image-2-(?:2k|4k)\b/i.test(error);
}

export function normalizeRunLogs(logs?: RunLog[]) {
  return (Array.isArray(logs) ? logs : []).filter((log) => !isStaleOpenAIImageRoutingLog(log));
}

export const defaultImageProviders: ImageProviderConfig[] = [
  {
    id: 'platform-managed-image',
    label: '平台托管图片模型',
    type: 'openai',
    baseUrl: '/api/managed/v1',
    apiKey: 'managed-by-platform',
    model: OPENAI_IMAGE_DEFAULT_MODEL,
    modelList: openAIImageModels,
    capabilities: { referenceImages: true, imageEditing: true, chineseText: true, exactAspectRatio: true },
    status: 'idle',
  },
  {
    id: 'openai-image',
    label: 'OpenAI Image',
    type: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    apiKey: '',
    model: OPENAI_IMAGE_DEFAULT_MODEL,
    modelList: openAIImageModels,
    capabilities: { referenceImages: true, imageEditing: true, chineseText: true, exactAspectRatio: true },
    status: 'idle',
  },
  {
    id: 'gemini-image',
    label: 'Gemini Image',
    type: 'gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    apiKey: '',
    model: 'nanobanana2',
    modelList: geminiImageModels,
    capabilities: { referenceImages: true, imageEditing: true, chineseText: true, exactAspectRatio: true },
    status: 'idle',
  },
];

export const defaultImageProvider = defaultImageProviders[0];
export const defaultImageProviderIds = new Set(defaultImageProviders.map((provider) => provider.id));

export function imageProviderHasCredentials(
  provider?: Pick<ImageProviderConfig, 'baseUrl' | 'apiKey'>,
) {
  return Boolean(provider?.baseUrl.trim() && provider.apiKey.trim());
}

const supportedImageProviderTypes = new Set<ImageProviderConfig['type']>(['openai', 'gemini']);

function defaultImageModelList(providerId: string) {
  if (providerId === 'openai-image' || providerId === 'platform-managed-image') {
    return openAIImageModels;
  }
  if (providerId === 'gemini-image') {
    return geminiImageModels;
  }
  return undefined;
}

export function recommendedImageModelList(provider: Pick<ImageProviderConfig, 'id' | 'type'>) {
  return defaultImageModelList(provider.id) ??
    (provider.type === 'gemini'
      ? geminiImageModels
      : provider.type === 'openai'
        ? openAIImageModels
        : []);
}

export function normalizeImageProviders(providers?: ImageProviderConfig[]) {
  const supportedProviders = (Array.isArray(providers) ? providers : [])
    .filter((provider): provider is ImageProviderConfig => (
      isRecord(provider) &&
      typeof provider.id === 'string' &&
      typeof provider.type === 'string' &&
      supportedImageProviderTypes.has(provider.type as ImageProviderConfig['type'])
    ));
  migrateProviderSecrets('image', supportedProviders);
  const providersWithSecrets = applyProviderSecrets('image', supportedProviders);
  const byId = new Map(providersWithSecrets.map((provider) => [provider.id, provider]));
  const defaultProvidersWithSecrets = applyProviderSecrets('image', defaultImageProviders);
  const normalizedDefaults = defaultProvidersWithSecrets.map((provider) => {
    const persisted = byId.get(provider.id);
    const recommendedModels = recommendedImageModelList(provider);
    const rawPersistedModel = typeof persisted?.model === 'string' ? persisted.model : undefined;
    const persistedModel = normalizeProviderImageModel(provider, rawPersistedModel ?? provider.model, provider.model);
    const model = persistedModel || provider.model;
    const modelWasMigrated = Boolean(rawPersistedModel && model !== rawPersistedModel.trim());
    const modelList = Array.from(new Set([
      ...(provider.modelList ?? []),
      ...recommendedModels,
      ...(persisted?.modelList ?? []),
      model,
    ]
      .map((item) => normalizeProviderImageModel(provider, item, model))
      .filter(Boolean)));

    const shouldClearStatus = modelWasMigrated || isTransientImageGenerationError(persisted?.error);

    return {
      ...provider,
      ...persisted,
      model,
      modelList,
      status: shouldClearStatus ? 'idle' : persisted?.status ?? provider.status ?? 'idle',
      error: shouldClearStatus ? undefined : persisted?.error,
      lastCheckedAt: shouldClearStatus ? undefined : persisted?.lastCheckedAt,
    };
  });
  const customProviders = providersWithSecrets
    .filter((provider) => !defaultImageProviderIds.has(provider.id))
    .map((provider) => {
      const model = normalizeProviderImageModel(provider, provider.model);
      const modelList = Array.from(new Set([
        ...recommendedImageModelList(provider),
        ...(provider.modelList ?? []),
        model,
      ]
        .map((item) => normalizeProviderImageModel(provider, item, model))
        .filter(Boolean)));
      const shouldClearStatus = isTransientImageGenerationError(provider.error);
      return {
        ...provider,
        model,
        modelList,
        status: shouldClearStatus ? 'idle' : provider.status,
        error: shouldClearStatus ? undefined : provider.error,
        lastCheckedAt: shouldClearStatus ? undefined : provider.lastCheckedAt,
      };
    });

  return [...normalizedDefaults, ...customProviders];
}
