import { isPrimaryImageGenerationModel, type ProviderConfig, type ProviderType } from '../../../../services/llm';
import {
  OPENAI_IMAGE_MODELS,
  canonicalOpenAIImageModel,
  openAIImageModelLabel,
} from '../../../../services/llm/openaiImageModels';
import {
  TEXT_MODEL_OPTIONS,
  textProviderSupportsModel,
  type TextModelOption,
} from '../../../../services/llm/textModels';
import type {
  ImageProviderConfig,
  ImageProviderModelRoute,
  VideoModelFamily,
  VideoProviderConfig,
  VideoProviderProtocol,
} from '../../../../types';
import { isSelectableVideoProvider } from '../../../../store/workflow/workflowVideoProviders';
import {
  getVideoModelVariantByModel,
  getVideoModelFamilyDefinition,
  inferVideoModelFamily,
  SUPPORTED_VIDEO_MODEL_FAMILIES,
} from '../../../../video/models/videoModelRegistry';

const imageModelLabels: Record<string, string> = {
  image2: 'GPT Image 2',
  nanobanana2: 'Nano Banana 2 / Gemini',
  'nano-banana-2': 'Nano Banana 2 / Gemini',
  'nano-banana-pro': 'Nano Banana Pro / Gemini',
  'gemini-3.1-flash-image': 'Nano Banana 2 / Gemini',
  'gemini-3.1-flash-image-preview': 'Nano Banana 2 / Gemini',
  'gemini-2.5-flash-image': 'Nano Banana 2 / Gemini',
  'gemini-3-pro-image': 'Nano Banana Pro / Gemini',
  'gemini-3-pro-image-preview': 'Nano Banana Pro / Gemini',
};

const GEMINI_IMAGE_MODELS = [
  'nanobanana2',
  'nano-banana-pro',
];

export interface ImageModelOption {
  key: string;
  providerId: string;
  providerLabel: string;
  providerStatus?: ImageProviderConfig['status'];
  model: string;
  label: string;
  shortLabel: string;
  familyLabel: string;
  modelIdLabel: string;
  detailLabel: string;
  route?: ImageProviderModelRoute;
}

export interface VideoModelOption {
  key: string;
  providerId: string;
  model: string;
  family: VideoModelFamily;
  protocol: VideoProviderProtocol;
  variantModels: string[];
  shortLabel: string;
  detailLabel: string;
  route?: ImageProviderModelRoute;
}

export const textModelOptions = TEXT_MODEL_OPTIONS;

export function fullImageModelLabel(model: string) {
  return imageModelLabels[model] ?? openAIImageModelLabel(model);
}

export function shortImageModelLabel(model: string) {
  return fullImageModelLabel(model).split('/')[0].trim();
}

export function imageModelVariantLabel(model: string) {
  const cleanModel = model.trim();
  switch (cleanModel.toLowerCase()) {
    case 'nanobanana2':
    case 'nano-banana-2':
      return 'Nano Banana 2';
    case 'gemini-2.5-flash-image':
      return 'Gemini 2.5 Flash';
    case 'gemini-3.1-flash-image':
      return 'Gemini 3.1 Flash';
    case 'gemini-3.1-flash-image-preview':
      return 'Gemini 3.1 Flash Preview';
    case 'nano-banana-pro':
      return 'Nano Banana Pro';
    case 'gemini-3-pro-image':
      return 'Gemini 3 Pro';
    case 'gemini-3-pro-image-preview':
      return 'Gemini 3 Pro Preview';
    case 'gpt-image-2':
    case 'image2':
      return 'GPT Image 2';
    default:
      return cleanModel;
  }
}

export function imageModelDisplayLabel(model: string) {
  const familyLabel = shortImageModelLabel(model);
  const variantLabel = imageModelVariantLabel(model);
  return variantLabel && variantLabel !== familyLabel
    ? `${familyLabel} - ${variantLabel}`
    : familyLabel;
}

export function canonicalImageModel(model: string) {
  const cleanModel = canonicalOpenAIImageModel(model).trim().replace(/^models\//, '');
  const compactModel = cleanModel.toLowerCase().replace(/\s*(?:\[[^\]]+\]|\([^)]*\)|（[^）]*）)\s*$/g, '').replace(/[\s_-]+/g, '');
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

export function isNanoBananaGeminiImageModel(model: string) {
  const canonical = canonicalImageModel(model);
  return canonical === 'nanobanana2' || canonical === 'nano-banana-pro';
}

export function recommendedImageModels(provider: ImageProviderConfig) {
  if (provider.type === 'gemini') {
    return GEMINI_IMAGE_MODELS;
  }
  if (provider.type === 'openai') {
    return [...OPENAI_IMAGE_MODELS];
  }
  return [];
}

export function providerImageModels(provider: ImageProviderConfig) {
  const recommendedModels = recommendedImageModels(provider);
  const seen = new Set<string>();
  return [
    provider.model,
    ...(provider.modelList ?? []),
    ...recommendedModels,
  ]
    .map((model) => canonicalImageModel(model))
    .filter(Boolean)
    .filter((model) => provider.type !== 'gemini' || isNanoBananaGeminiImageModel(model))
    .filter((model) => {
      const key = model.toLowerCase();
      if (seen.has(key)) {
        return false;
      }
      seen.add(key);
      return true;
    });
}

export function providerPrimaryImageModels(provider: ImageProviderConfig) {
  if (provider.id === 'platform-managed-image') {
    const routeEntries = Object.entries(provider.modelRoutes ?? {});
    const managedModels = routeEntries.length
      ? Array.from(new Set([
        ...(provider.modelList ?? []),
        ...routeEntries.map(([model]) => model),
      ]))
      : provider.modelList ?? [];
    return Array.from(new Set(managedModels.map(canonicalImageModel).filter(Boolean)))
      .filter((model) => isPrimaryImageGenerationModel(model));
  }
  const allModels = providerImageModels(provider);
  return allModels.filter((model) => {
    const cleanModel = canonicalImageModel(model);
    return isPrimaryImageGenerationModel(cleanModel);
  });
}

export function imageProviderModelRoute(provider: ImageProviderConfig | undefined, model: string) {
  if (!provider?.modelRoutes) return undefined;
  const direct = provider.modelRoutes[model];
  if (direct) return direct;
  const canonical = canonicalImageModel(model);
  return Object.entries(provider.modelRoutes).find(([candidate]) => (
    canonicalImageModel(candidate) === canonical
  ))?.[1];
}

export function imageProviderSupportsModel(provider: ImageProviderConfig | undefined, model?: string) {
  const cleanModel = model ? canonicalImageModel(model) : '';
  if (!provider || !cleanModel) {
    return false;
  }
  return providerImageModels(provider).some((candidate) => canonicalImageModel(candidate) === cleanModel);
}

export function textProviderForOption(providers: ProviderConfig[], option: TextModelOption) {
  return providers.find((provider) => (
    provider.providerType === option.providerType &&
      isTextProviderConnected(provider) &&
      textProviderSupportsModel(provider, option.model)
  )) ??
    providers.find((provider) => provider.providerType === option.providerType && textProviderSupportsModel(provider, option.model)) ??
    providers.find((provider) => provider.providerType === option.providerType);
}

export function isTextProviderConnected(provider?: ProviderConfig) {
  return Boolean(
    provider?.baseUrl.trim() &&
      provider.apiKey.trim() &&
      provider.model.trim() &&
      provider.status === 'success',
  );
}

export function textProviderUnavailableMessage(option: TextModelOption, provider?: ProviderConfig) {
  const providerName = option.label;
  if (!provider) {
    return `未找到 ${providerName} 的 API Profile，请先在 API 设置中新增并连接。`;
  }
  if (!provider.baseUrl.trim()) {
    return `${providerName} API 缺少 Base URL，请先在 API 设置中补全。`;
  }
  if (!provider.apiKey.trim()) {
    return `${providerName} API 未配置 API Key，请先在 API 设置中填写并测试连接。`;
  }
  if (!provider.model.trim()) {
    return `${providerName} API 未选择模型，请先在 API 设置中填写模型名称。`;
  }
  if (!textProviderSupportsModel(provider, option.model)) {
    return `${providerName} API 当前模型与该 Provider 不匹配，请在 API 设置中改为 ${option.model} 或重新测试连接。`;
  }
  if (provider.status !== 'success') {
    return `${providerName} API 尚未连接成功，请先在 API 设置中点击测试连接。`;
  }
  return `${providerName} API 暂不可用，请检查 API 设置。`;
}

export function imageModelOptionsForProviders(providers: ImageProviderConfig[]): ImageModelOption[] {
  return providers.flatMap((provider) => (
    providerPrimaryImageModels(provider).map((model) => {
      const familyLabel = shortImageModelLabel(model);
      const shortLabel = imageModelDisplayLabel(model);
      const modelIdLabel = model.trim();
      const route = imageProviderModelRoute(provider, model);
      const providerLabel = route?.providerName?.trim() || provider.label;
      return {
        key: `${provider.id}:${model}`,
        providerId: provider.id,
        providerLabel,
        providerStatus: provider.status,
        model,
        label: `${shortLabel} / ${providerLabel}`,
        shortLabel,
        familyLabel,
        modelIdLabel,
        detailLabel: route?.upstreamModelId && route.upstreamModelId !== modelIdLabel
          ? `${modelIdLabel} / ${providerLabel} · 上游 ${route.upstreamModelId}`
          : `${modelIdLabel} / ${providerLabel}`,
        route,
      };
    })
  ));
}

export function textModelLabel(model: string) {
  return textModelOptions.find((option) => option.model === model)?.label ?? '选择大模型';
}

export function textModelOptionForSelection(selectedModel: string, selectedProviderType?: ProviderType) {
  const modelOption = textModelOptions.find((option) => option.model === selectedModel);
  const providerOption = textModelOptions.find((option) => option.providerType === selectedProviderType);
  if (providerOption && (!modelOption || modelOption.providerType !== selectedProviderType)) {
    return providerOption;
  }
  return modelOption ?? providerOption;
}

export function videoModelDisplayLabel(model?: string) {
  const clean = (model ?? '').trim();
  const compact = clean.toLowerCase().replace(/[_\s.]+/g, '-');
  if (!clean) {
    return 'Video';
  }
  const variant = getVideoModelVariantByModel(clean);
  if (variant) {
    return variant.label;
  }
  if (compact.includes('seedance-2-0-fast') || compact.includes('seedance2-0-fast')) {
    return 'Seedance 2.0 Fast';
  }
  if (compact.includes('seedance-2-0') || compact.includes('seedance2-0')) {
    return 'Seedance 2.0';
  }
  return clean;
}

export function videoModelOptionsForProviders(providers: VideoProviderConfig[]): VideoModelOption[] {
  return providers.filter(isSelectableVideoProvider).flatMap((provider) => {
    const models = Array.from(new Set([
      provider.model,
      ...(provider.modelList ?? []),
    ].map((model) => model.trim()).filter((model) => Boolean(model) && Boolean(inferVideoModelFamily(model)))));
    const familyOrder = new Map(SUPPORTED_VIDEO_MODEL_FAMILIES.map((family, index) => [family, index]));
    models.sort((left, right) => (
      (familyOrder.get(inferVideoModelFamily(left) ?? 'grok') ?? Number.MAX_SAFE_INTEGER) -
      (familyOrder.get(inferVideoModelFamily(right) ?? 'grok') ?? Number.MAX_SAFE_INTEGER)
    ));
    const grouped = new Map<VideoModelFamily, string[]>();
    models.forEach((model) => {
      const family = inferVideoModelFamily(model);
      if (!family) return;
      grouped.set(family, [...(grouped.get(family) ?? []), model]);
    });
    return SUPPORTED_VIDEO_MODEL_FAMILIES.flatMap((family) => {
      const variantModels = grouped.get(family);
      if (!variantModels?.length) return [];
      const familyDefinition = getVideoModelFamilyDefinition(family);
      const currentModel = inferVideoModelFamily(provider.model) === family ? provider.model : undefined;
      const model = currentModel && variantModels.includes(currentModel) ? currentModel : variantModels[0];
      const familyLabel = familyDefinition?.label ?? videoModelDisplayLabel(model);
      return [{
        key: `${provider.id}:${family}`,
        providerId: provider.id,
        model,
        family,
        protocol: provider.protocol,
        variantModels,
        shortLabel: familyLabel,
        detailLabel: `${familyLabel} / ${provider.label}`,
      }];
    });
  });
}
