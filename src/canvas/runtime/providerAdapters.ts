import type { CanvasNodeData, CanvasRunContext, ImageProviderConfig, VideoProviderConfig } from '../../types';
import { resolveTextProviderAndModel } from '../../services/llm/textModels';
import { canonicalOpenAIImageModel } from '../../services/llm/openaiImageModels';
import {
  midjourneyImageModels,
  normalizeGeminiImageModel,
  normalizeProviderImageModel,
} from '../../store/workflow/workflowImageProviders';

export interface CanvasImageProviderSettings {
  imageProviderId?: string;
  model?: string;
}

export function resolveCanvasTextProvider(
  context: CanvasRunContext,
  config: CanvasNodeData['generationConfig'],
) {
  return resolveTextProviderAndModel(context.textProviders, config);
}

export function resolveCanvasTextProviderForNode(context: CanvasRunContext, node: CanvasNodeData) {
  const config = node.generationConfig?.mode === 'text' || node.generationConfig?.mode === 'agent'
    ? node.generationConfig
    : undefined;
  return resolveCanvasTextProvider(context, config);
}

export function canvasImageProviderModels(provider: ImageProviderConfig) {
  return Array.from(new Set([
    provider.model,
    ...(provider.modelList ?? []),
  ].map((model) => normalizeProviderImageModel(provider, model, provider.model)).filter(Boolean)));
}

function requestedImageModelForProvider(provider: ImageProviderConfig, model?: string) {
  const cleanModel = (model ?? '').trim();
  if (!cleanModel) {
    return '';
  }
  if (provider.type === 'gemini') {
    return normalizeGeminiImageModel(cleanModel);
  }
  if (provider.type === 'midjourney') {
    const compactModel = cleanModel.toLowerCase().replace(/[\s_-]+/g, '');
    if (compactModel === 'midjourneyimagine' || compactModel === 'mj' || compactModel === 'imagine') {
      return 'midjourney-imagine';
    }
    if (compactModel === 'midjourneyv6' || compactModel === 'mjv6') {
      return 'midjourney-v6';
    }
    if (compactModel === 'midjourneyv6.1' || compactModel === 'midjourneyv61' || compactModel === 'mjv61') {
      return 'midjourney-v6.1';
    }
    if (compactModel === 'nijiv6') {
      return 'niji-v6';
    }
    return cleanModel;
  }
  return canonicalOpenAIImageModel(cleanModel);
}

export function canvasImageProviderSupportsModel(provider: ImageProviderConfig | undefined, model?: string) {
  const cleanModel = provider ? requestedImageModelForProvider(provider, model) : '';
  return Boolean(provider && cleanModel && canvasImageProviderModels(provider).includes(cleanModel));
}

export function resolveCanvasImageProvider(
  context: CanvasRunContext,
  config: CanvasNodeData['generationConfig'],
) {
  const configuredProvider = context.imageProviders.find((item) => item.id === config?.providerId);
  const modelProvider = context.imageProviders.find((item) => canvasImageProviderSupportsModel(item, config?.model));
  return configuredProvider &&
    (canvasImageProviderSupportsModel(configuredProvider, config?.model) || !modelProvider)
    ? configuredProvider
    : modelProvider ?? configuredProvider;
}

export function resolveCanvasCodexOpenAIImageProvider(
  context: CanvasRunContext,
  config: NonNullable<CanvasNodeData['generationConfig']>,
) {
  const configuredProvider = config.openAIImageProviderId
    ? context.imageProviders.find((item) => item.id === config.openAIImageProviderId && item.type === 'openai')
    : undefined;
  return configuredProvider ??
    context.imageProviders.find((item) => item.id === 'openai-image' && item.type === 'openai') ??
    context.imageProviders.find((item) => item.type === 'openai');
}

export function resolveCanvasImageProviderFromSettings(
  context: CanvasRunContext,
  settings?: CanvasImageProviderSettings,
) {
  const configuredProvider = context.imageProviders.find((item) => item.id === settings?.imageProviderId);
  const modelProvider = context.imageProviders.find((item) => canvasImageProviderSupportsModel(item, settings?.model));
  return configuredProvider &&
    (canvasImageProviderSupportsModel(configuredProvider, settings?.model) || !modelProvider)
    ? configuredProvider
    : modelProvider ?? configuredProvider ?? context.imageProviders[0];
}

export function canvasVideoProviderModels(provider: VideoProviderConfig) {
  return Array.from(new Set([
    provider.model,
    ...(provider.modelList ?? []),
  ].map((model) => model.trim()).filter(Boolean)));
}

export function canvasVideoProviderSupportsModel(provider: VideoProviderConfig | undefined, model?: string) {
  const cleanModel = (model ?? '').trim();
  return Boolean(provider && cleanModel && canvasVideoProviderModels(provider).includes(cleanModel));
}

export function resolveCanvasVideoProvider(
  context: CanvasRunContext,
  config: CanvasNodeData['generationConfig'],
) {
  const configuredProvider = context.videoProviders.find((item) => item.id === config?.providerId);
  const modelProvider = context.videoProviders.find((item) => canvasVideoProviderSupportsModel(item, config?.model));
  return configuredProvider &&
    (canvasVideoProviderSupportsModel(configuredProvider, config?.model) || !modelProvider)
    ? configuredProvider
    : modelProvider ?? configuredProvider ?? context.videoProviders[0];
}
