import type { ProviderConfig, ProviderType } from './types';

export interface TextModelOption {
  label: string;
  model: string;
  providerType: ProviderType;
}

export const DEFAULT_TEXT_PROVIDER_ID = 'openai-main';
export const DEFAULT_TEXT_MODEL = 'gpt-5.5';

export const TEXT_MODEL_OPTIONS: TextModelOption[] = [
  { label: 'GPT5.5', model: 'gpt-5.5', providerType: 'openai-compatible' },
  { label: 'Grok', model: 'grok-3-latest', providerType: 'grok' },
  { label: 'Claude Opus', model: 'claude-opus-4-7', providerType: 'anthropic' },
  { label: 'Gemini', model: 'gemini-3.1-pro-preview', providerType: 'gemini' },
  { label: 'DeepSeek', model: 'deepseek-v4-pro', providerType: 'deepseek' },
  { label: 'Qwen3 Max', model: 'qwen3-max', providerType: 'qwen' },
  { label: 'Qwen3.5', model: 'Qwen/Qwen3.5-397B-A17B', providerType: 'modelscope' },
];

export const PROVIDER_TEXT_MODEL_PRESETS: Record<ProviderType, string[]> = {
  'openai-compatible': ['gpt-5.5'],
  grok: ['grok-3-latest'],
  anthropic: ['claude-opus-4-7'],
  gemini: ['gemini-3.1-pro-preview'],
  deepseek: ['deepseek-v4-pro'],
  glm: ['glm-4.5'],
  qwen: ['qwen3-max'],
  modelscope: ['Qwen/Qwen3.5-397B-A17B'],
  kimi: ['kimi-k2.5'],
  minimax: ['MiniMax-M2.5'],
  custom: [],
};

const knownProviderDefaultModels = new Map<string, ProviderType>();
Object.entries(PROVIDER_TEXT_MODEL_PRESETS).forEach(([providerType, models]) => {
  models.forEach((model) => knownProviderDefaultModels.set(normalizeTextModelKey(model), providerType as ProviderType));
});

export function normalizeTextModelKey(model?: string) {
  return (model ?? '').trim().toLowerCase();
}

export function providerTextModelPresets(providerType: ProviderType) {
  return PROVIDER_TEXT_MODEL_PRESETS[providerType] ?? [];
}

export function textModelOptionsForProvider(providerType: ProviderType) {
  return TEXT_MODEL_OPTIONS.filter((option) => option.providerType === providerType);
}

export function defaultTextModelOption() {
  return TEXT_MODEL_OPTIONS.find((option) => option.model === DEFAULT_TEXT_MODEL) ?? TEXT_MODEL_OPTIONS[0];
}

export function isKnownDefaultTextModelForAnotherProvider(providerType: ProviderType, model?: string) {
  const owner = knownProviderDefaultModels.get(normalizeTextModelKey(model));
  return Boolean(owner && owner !== providerType);
}

function isUnsupportedCrossProviderDefault(providerType: ProviderType, model?: string) {
  return providerType !== 'custom' && isKnownDefaultTextModelForAnotherProvider(providerType, model);
}

export function textProviderModels(provider: Pick<ProviderConfig, 'model' | 'modelList' | 'providerType'>) {
  const seen = new Set<string>();
  return [
    provider.model,
    ...(provider.modelList ?? []),
    ...providerTextModelPresets(provider.providerType),
  ]
    .map((model) => model.trim())
    .filter(Boolean)
    .filter((model) => !isUnsupportedCrossProviderDefault(provider.providerType, model))
    .filter((model) => {
      const key = normalizeTextModelKey(model);
      if (seen.has(key)) {
        return false;
      }
      seen.add(key);
      return true;
    });
}

export function textProviderSupportsModel(
  provider: Pick<ProviderConfig, 'model' | 'modelList' | 'providerType'> | undefined,
  model?: string,
) {
  const cleanModel = normalizeTextModelKey(model);
  return Boolean(
    provider &&
      cleanModel &&
      !isUnsupportedCrossProviderDefault(provider.providerType, model) &&
      textProviderModels(provider).some((candidate) => normalizeTextModelKey(candidate) === cleanModel),
  );
}

export function modelForTextProvider(
  provider: Pick<ProviderConfig, 'model' | 'modelList' | 'providerType'> | undefined,
  preferredModel?: string,
  fallbackModel = DEFAULT_TEXT_MODEL,
) {
  if (!provider) {
    return preferredModel?.trim() || fallbackModel;
  }
  if (preferredModel?.trim() && textProviderSupportsModel(provider, preferredModel)) {
    return preferredModel.trim();
  }
  if (textProviderSupportsModel(provider, fallbackModel)) {
    return fallbackModel;
  }
  const providerModel = provider.model.trim();
  if (providerModel && !isUnsupportedCrossProviderDefault(provider.providerType, providerModel)) {
    return providerModel;
  }
  return textProviderModels(provider)[0] || preferredModel?.trim() || fallbackModel;
}

export function resolveTextProviderAndModel(
  providers: ProviderConfig[],
  config?: { providerId?: string; model?: string },
  fallbackProviderId = DEFAULT_TEXT_PROVIDER_ID,
) {
  const configuredProvider = providers.find((provider) => provider.id === config?.providerId);
  const modelProvider = providers.find((provider) => textProviderSupportsModel(provider, config?.model));
  const fallbackProvider = providers.find((provider) => provider.id === fallbackProviderId);
  const provider = configuredProvider ??
    modelProvider ??
    fallbackProvider ??
    providers[0];
  const model = modelForTextProvider(provider, provider === configuredProvider ? config?.model : config?.model && provider === modelProvider ? config.model : undefined);

  return { provider, model };
}
