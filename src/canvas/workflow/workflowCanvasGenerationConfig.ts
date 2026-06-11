import type { ImageGenerationSize, ProviderConfig } from '../../services/llm';
import {
  DEFAULT_TEXT_MODEL,
  DEFAULT_TEXT_PROVIDER_ID,
  modelForTextProvider,
  textProviderSupportsModel,
} from '../../services/llm/textModels';
import type { CanvasGenerationConfig, CanvasNodeData } from '../../types';

export const defaultTextProviderId = DEFAULT_TEXT_PROVIDER_ID;
export const defaultTextModel = DEFAULT_TEXT_MODEL;
export const META_INSTRUCTION_DEFAULT_IMAGE_CONCURRENCY = 2;

export interface MetaInstructionWriteOptions {
  run?: boolean;
  imageProviderId?: string;
  imageModel?: string;
  imageAspectRatio?: CanvasGenerationConfig['aspectRatio'];
  imageSize?: ImageGenerationSize;
  branchCount?: number;
  imageConcurrency?: number;
}

export function createTextGenerationConfig(
  providerId = defaultTextProviderId,
  model = defaultTextModel,
): NonNullable<CanvasNodeData['generationConfig']> {
  return {
    mode: 'text',
    providerId,
    model,
    aspectRatio: '16:9',
    imageSize: '2K',
    count: 1,
    strength: 85,
  };
}

export function normalizeMetaInstructionBranchCount(count?: number) {
  return Number.isFinite(count) ? Math.min(12, Math.max(1, Math.round(count!))) : undefined;
}

export function normalizeMetaInstructionImageConcurrency(concurrency?: number) {
  return Number.isFinite(concurrency)
    ? Math.min(4, Math.max(1, Math.round(concurrency!)))
    : META_INSTRUCTION_DEFAULT_IMAGE_CONCURRENCY;
}

function hasTextProviderConfig(provider: ProviderConfig | undefined, model?: string) {
  const selectedModel = model?.trim() || provider?.model.trim();
  return Boolean(provider?.baseUrl.trim() && provider.apiKey.trim() && selectedModel);
}

function isVerifiedTextProvider(provider: ProviderConfig | undefined, model?: string) {
  return Boolean(
    provider &&
      provider.status === 'success' &&
      hasTextProviderConfig(provider, model) &&
      (!model || textProviderSupportsModel(provider, model)),
  );
}

function canAttemptTextProvider(provider: ProviderConfig | undefined, model?: string) {
  return Boolean(
    provider &&
      provider.status !== 'error' &&
      hasTextProviderConfig(provider, model) &&
      (!model || textProviderSupportsModel(provider, model)),
  );
}

export function resolveMetaInstructionPlanningConfig(
  node: CanvasNodeData,
  textProviders: ProviderConfig[],
  activeProviderId: string,
) {
  const config = node.generationConfig?.mode === 'text' || node.generationConfig?.mode === 'agent'
    ? node.generationConfig
    : undefined;
  const currentProvider = textProviders.find((provider) => provider.id === config?.providerId);
  const currentModel = config?.model?.trim() || currentProvider?.model || defaultTextModel;
  const activeProvider = textProviders.find((provider) => provider.id === activeProviderId);
  const defaultModelProvider = textProviders.find((provider) => provider.id === defaultTextProviderId);
  const defaultModelProviders = textProviders.filter((provider) => textProviderSupportsModel(provider, defaultTextModel));

  const selectedProvider =
    (isVerifiedTextProvider(currentProvider, currentModel) ? currentProvider : undefined) ??
    defaultModelProviders.find((provider) => isVerifiedTextProvider(provider, defaultTextModel)) ??
    (isVerifiedTextProvider(activeProvider) ? activeProvider : undefined) ??
    defaultModelProviders.find((provider) => canAttemptTextProvider(provider, defaultTextModel)) ??
    (canAttemptTextProvider(activeProvider) ? activeProvider : undefined) ??
    textProviders.find((provider) => isVerifiedTextProvider(provider)) ??
    textProviders.find((provider) => canAttemptTextProvider(provider)) ??
    defaultModelProvider ??
    textProviders[0];

  const selectedModel = selectedProvider === currentProvider
    ? modelForTextProvider(selectedProvider, currentModel, defaultTextModel)
    : modelForTextProvider(
      selectedProvider,
      textProviderSupportsModel(selectedProvider, defaultTextModel) ? defaultTextModel : undefined,
      defaultTextModel,
    );

  return {
    providerId: selectedProvider?.id ?? defaultTextProviderId,
    model: selectedModel,
  };
}
