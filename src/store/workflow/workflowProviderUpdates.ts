import {
  geminiImageModels,
  isTransientImageGenerationError,
  normalizeProviderImageModel,
  recommendedImageModelList,
} from './workflowImageProviders';
import {
  isTransientVideoGenerationError,
  normalizeVideoModel,
  normalizeVideoProviderProtocol,
  recommendedVideoModelList,
  videoAuthModeForProtocol,
  videoModelFamilyForProtocol,
} from './workflowVideoProviders';
import { inferVideoModelFamily } from '../../video/models/videoModelRegistry';
import type {
  ImageProviderConfig,
  VideoProviderConfig,
} from '../../types';

export function updateImageProviderConfig(
  provider: ImageProviderConfig,
  patch: Partial<ImageProviderConfig>,
): ImageProviderConfig {
  const recommendedModels = recommendedImageModelList(provider);
  const rawRequestedModel = patch.model ?? provider.model;
  const requestedModel = normalizeProviderImageModel(provider, rawRequestedModel, provider.model);
  const model = requestedModel || provider.model;
  const connectionChanged =
    (patch.baseUrl !== undefined && patch.baseUrl !== provider.baseUrl) ||
    (patch.apiKey !== undefined && patch.apiKey !== provider.apiKey) ||
    (patch.type !== undefined && patch.type !== provider.type) ||
    (patch.model !== undefined && model !== provider.model) ||
    (patch.resolutionProfileId !== undefined && patch.resolutionProfileId !== provider.resolutionProfileId);
  const syncedManagedCatalog = provider.id === 'platform-managed-image' && patch.modelList !== undefined;
  const modelList = Array.from(new Set((syncedManagedCatalog
    ? patch.modelList ?? []
    : [
      ...(provider.type === 'gemini'
        ? geminiImageModels
        : recommendedModels),
      ...(provider.modelList ?? []),
      ...(patch.modelList ?? []),
      model,
    ])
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

export function updateVideoProviderConfig(
  provider: VideoProviderConfig,
  patch: Partial<VideoProviderConfig>,
): VideoProviderConfig {
  const connectionChanged =
    patch.baseUrl !== undefined ||
    patch.apiKey !== undefined ||
    patch.model !== undefined ||
    patch.protocol !== undefined ||
    patch.secretKey !== undefined ||
    patch.authMode !== undefined ||
    patch.projectId !== undefined ||
    patch.location !== undefined;
  const uploadChanged = patch.mediaUpload !== undefined;
  const protocol = normalizeVideoProviderProtocol(patch.protocol ?? provider.protocol);
  const authMode = patch.authMode ?? (patch.protocol !== undefined
    ? videoAuthModeForProtocol(protocol)
    : provider.authMode ?? videoAuthModeForProtocol(protocol));
  const rawRequestedModel = patch.model ?? provider.model;
  const family = videoModelFamilyForProtocol(protocol) ??
    patch.family ??
    inferVideoModelFamily(rawRequestedModel) ??
    provider.family;
  const recommendedModels = recommendedVideoModelList({
    id: provider.id,
    protocol,
    family,
    model: rawRequestedModel,
    authMode,
  });
  const requestedModel = normalizeVideoModel(rawRequestedModel, provider.model);
  const requestedModelFamily = inferVideoModelFamily(requestedModel);
  const incompatibleKlingModel = family === 'kling' && !recommendedModels.includes(requestedModel);
  const model = (family && requestedModelFamily && requestedModelFamily !== family) || incompatibleKlingModel
    ? recommendedModels[0] ?? provider.model
    : requestedModel || recommendedModels[0] || provider.model;
  const modelList = Array.from(new Set([
    ...recommendedModels,
    ...(patch.protocol === undefined ? provider.modelList ?? [] : []),
    ...(patch.modelList ?? []),
    model,
  ].map((item) => normalizeVideoModel(item, model)).filter((item) => (
    Boolean(item) &&
    (!family || !inferVideoModelFamily(item) || inferVideoModelFamily(item) === family) &&
    (family !== 'kling' || recommendedModels.includes(item))
  ))));
  const shouldClearStatus = patch.status === 'error' && isTransientVideoGenerationError(patch.error);

  return {
    ...provider,
    ...patch,
    protocol,
    family,
    authMode,
    model,
    modelList,
    status: shouldClearStatus
      ? 'idle'
      : patch.status ?? (connectionChanged || uploadChanged ? 'idle' : provider.status ?? 'idle'),
    error:
      shouldClearStatus
        ? undefined
        : 'error' in patch
          ? patch.error
          : patch.status === 'success' || patch.status === 'loading'
            ? undefined
            : connectionChanged || uploadChanged
              ? undefined
              : provider.error,
    lastCheckedAt: shouldClearStatus
      ? undefined
      : patch.lastCheckedAt ?? (connectionChanged || uploadChanged ? undefined : provider.lastCheckedAt),
  };
}
