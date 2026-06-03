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
  const compactModel = cleanModel.toLowerCase().replace(/[\s_-]+/g, '');
  if (
    compactModel === 'nanobanana2' ||
    compactModel === 'gemini3.1flashimagepreview' ||
    compactModel === 'gemini31flashimagepreview' ||
    compactModel === 'gemini2.5flashimage' ||
    compactModel === 'gemini25flashimage'
  ) {
    return 'nanobanana2';
  }
  if (compactModel === 'nanobananapro' || compactModel === 'gemini3proimagepreview') {
    return 'nano-banana-pro';
  }
  return cleanModel;
}

export function canonicalImageEditModel(
  provider: ImageProviderConfig | undefined,
  model?: string,
  imageSize?: ImageGenerationSize,
) {
  if (provider?.type === 'gemini') {
    return canonicalGeminiImageModel(model);
  }
  if (provider?.type === 'openai') {
    const normalized = normalizeOpenAIImageModel(model, imageSize);
    return OPENAI_IMAGE_MODELS.includes(normalized as (typeof OPENAI_IMAGE_MODELS)[number])
      ? normalized
      : OPENAI_IMAGE_MODELS[0];
  }
  return model?.trim() ?? '';
}

export type ImageEditMode = NonNullable<GenerateImageInput['editMode']>;
