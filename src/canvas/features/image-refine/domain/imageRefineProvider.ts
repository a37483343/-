import type { GenerateImageInput, ImageGenerationSize } from '../../../../services/llm';
import { OPENAI_IMAGE_MODELS, normalizeOpenAIImageModel } from '../../../../services/llm/openaiImageModels';
import type { CanvasNodeData, ImageProviderConfig } from '../../../../types';

export function selectedProviderForNode(
  node: CanvasNodeData,
  imageProviders: ImageProviderConfig[],
  activeImageProviderId?: string,
) {
  return imageProviders.find((provider) => provider.id === node.generationConfig?.providerId) ??
    imageProviders.find((provider) => provider.id === activeImageProviderId) ??
    imageProviders[0];
}

export function providerReady(provider?: ImageProviderConfig) {
  return Boolean(provider?.baseUrl.trim() && provider.apiKey.trim() && provider.model.trim());
}

export function canonicalGeminiImageModel(model?: string) {
  const cleanModel = model?.trim() ?? '';
  const displaySuffixStripped = cleanModel
    .replace(/\s*(?:\[[^\]]+\]|\([^)]*\)|（[^）]*）)\s*$/g, '')
    .trim();
  const compactModel = displaySuffixStripped.toLowerCase().replace(/[\s_-]+/g, '');
  if (
    compactModel === 'nanobanana' ||
    compactModel === 'gemini2.5flashimage' ||
    compactModel === 'gemini25flashimage'
  ) {
    return 'gemini-2.5-flash-image';
  }
  if (
    compactModel === 'nanobanana2'
  ) {
    return 'nanobanana2';
  }
  if (compactModel === 'nanobananapro') {
    return 'nano-banana-pro';
  }
  return cleanModel;
}

export function canonicalImageEditModel(
  provider: ImageProviderConfig | undefined,
  model?: string,
  imageSize?: ImageGenerationSize,
) {
  const cleanModel = model?.trim() ?? '';
  const routedCatalogModel = provider?.modelRoutes
    ? Object.entries(provider.modelRoutes).find(([catalogModel, route]) => (
        catalogModel === cleanModel || route.upstreamModelId?.trim() === cleanModel
      ))?.[0]
    : undefined;
  if (routedCatalogModel) {
    return routedCatalogModel;
  }
  if (provider?.type === 'gemini') {
    return canonicalGeminiImageModel(cleanModel);
  }
  if (provider?.type === 'openai') {
    const normalized = normalizeOpenAIImageModel(cleanModel, imageSize);
    return OPENAI_IMAGE_MODELS.includes(normalized as (typeof OPENAI_IMAGE_MODELS)[number])
      ? normalized
      : OPENAI_IMAGE_MODELS[0];
  }
  return cleanModel;
}

export type ImageEditMode = NonNullable<GenerateImageInput['editMode']>;
