import {
  geminiImageModels,
  isTransientImageGenerationError,
  midjourneyImageModels,
  normalizeProviderImageModel,
  recommendedImageModelList,
} from './workflowImageProviders';
import {
  isTransientVideoGenerationError,
  normalizeVideoModel,
  normalizeVideoProviderProtocol,
  recommendedVideoModelList,
} from './workflowVideoProviders';
import type {
  ImageProviderConfig,
  VideoProviderConfig,
} from '../../types';

export function updateImageProviderConfig(
  provider: ImageProviderConfig,
  patch: Partial<ImageProviderConfig>,
): ImageProviderConfig {
  const connectionChanged =
    patch.baseUrl !== undefined ||
    patch.apiKey !== undefined ||
    patch.model !== undefined;
  const recommendedModels = recommendedImageModelList(provider);
  const rawRequestedModel = patch.model ?? provider.model;
  const requestedModel = normalizeProviderImageModel(provider, rawRequestedModel, provider.model);
  const model = requestedModel || provider.model;
  const modelWasNormalized = typeof rawRequestedModel === 'string' && model !== rawRequestedModel.trim();
  const modelList = Array.from(new Set([
    ...(provider.type === 'gemini'
      ? geminiImageModels
      : provider.type === 'midjourney'
        ? midjourneyImageModels
        : recommendedModels),
    ...(provider.modelList ?? []),
    ...(patch.modelList ?? []),
    model,
  ]
    .map((item) => normalizeProviderImageModel(provider, item, model))
    .filter(Boolean)));
  const shouldClearStatus = patch.status === 'error' && isTransientImageGenerationError(patch.error);

  return {
    ...provider,
    ...patch,
    model,
    modelList,
    status: shouldClearStatus
      ? 'idle'
      : patch.status ?? (connectionChanged || modelWasNormalized ? 'idle' : provider.status ?? 'idle'),
    error:
      shouldClearStatus
        ? undefined
        : 'error' in patch
          ? patch.error
          : patch.status === 'success' || patch.status === 'loading'
            ? undefined
            : connectionChanged || modelWasNormalized
              ? undefined
              : provider.error,
    lastCheckedAt: shouldClearStatus
      ? undefined
      : patch.lastCheckedAt ?? (connectionChanged || modelWasNormalized ? undefined : provider.lastCheckedAt),
  };
}

export function updateVideoProviderConfig(
  provider: VideoProviderConfig,
  patch: Partial<VideoProviderConfig>,
): VideoProviderConfig {
  const connectionChanged =
    patch.baseUrl !== undefined ||
    patch.apiKey !== undefined ||
    patch.model !== undefined ||
    patch.protocol !== undefined;
  const protocol = normalizeVideoProviderProtocol(patch.protocol ?? provider.protocol);
  const recommendedModels = recommendedVideoModelList({ id: provider.id, protocol });
  const rawRequestedModel = patch.model ?? provider.model;
  const model = normalizeVideoModel(rawRequestedModel, provider.model) || recommendedModels[0] || provider.model;
  const modelList = Array.from(new Set([
    ...recommendedModels,
    ...(provider.modelList ?? []),
    ...(patch.modelList ?? []),
    model,
  ].map((item) => normalizeVideoModel(item, model)).filter(Boolean)));
  const shouldClearStatus = patch.status === 'error' && isTransientVideoGenerationError(patch.error);

  return {
    ...provider,
    ...patch,
    protocol,
    model,
    modelList,
    status: shouldClearStatus
      ? 'idle'
      : patch.status ?? (connectionChanged ? 'idle' : provider.status ?? 'idle'),
    error:
      shouldClearStatus
        ? undefined
        : 'error' in patch
          ? patch.error
          : patch.status === 'success' || patch.status === 'loading'
            ? undefined
            : connectionChanged
              ? undefined
              : provider.error,
    lastCheckedAt: shouldClearStatus
      ? undefined
      : patch.lastCheckedAt ?? (connectionChanged ? undefined : provider.lastCheckedAt),
  };
}
