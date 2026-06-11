import type { ImageGenerationSize, ProviderConfig } from '../../../../../services/llm';
import { openAIImageModelForSize } from '../../../../../services/llm/openaiImageModels';
import {
  defaultTextModelOption,
  modelForTextProvider,
} from '../../../../../services/llm/textModels';
import type { CanvasGenerationConfig, CanvasNodeData, ImageProviderConfig } from '../../../../../types';
import {
  isTextProviderConnected,
  textModelOptions,
  textProviderForOption,
} from '../../shared/providerModelOptions';

type GenerationConfig = NonNullable<CanvasNodeData['generationConfig']>;

export type GeneratorModeAction =
  | { type: 'next-phase'; label: string }
  | { type: 'patch'; patch: Partial<GenerationConfig> };

export function resolveGeneratorModeAction({
  mode,
  currentConfig,
  modeLabels,
  textProviders,
  imageProviders,
  selectedProvider,
}: {
  mode: CanvasGenerationConfig['mode'];
  currentConfig: GenerationConfig;
  modeLabels: Record<CanvasGenerationConfig['mode'], string>;
  textProviders: ProviderConfig[];
  imageProviders: ImageProviderConfig[];
  selectedProvider?: ImageProviderConfig;
}): GeneratorModeAction {
  if (mode === 'video' || mode === 'audio' || mode === 'agent') {
    return { type: 'next-phase', label: modeLabels[mode] };
  }

  if (mode === 'text') {
    const defaultOption = defaultTextModelOption();
    const option = isTextProviderConnected(textProviderForOption(textProviders, defaultOption))
      ? defaultOption
      : textModelOptions.find((item) => isTextProviderConnected(textProviderForOption(textProviders, item))) ?? defaultOption;
    const provider = textProviderForOption(textProviders, option);
    return {
      type: 'patch',
      patch: {
        mode,
        providerId: provider?.id ?? currentConfig.providerId,
        model: modelForTextProvider(provider, option.model, option.model),
      },
    };
  }

  if (mode === 'image') {
    const provider = selectedProvider ?? imageProviders[0];
    return {
      type: 'patch',
      patch: {
        mode,
        providerId: provider?.id ?? currentConfig.providerId,
        model: provider?.model ?? currentConfig.model,
      },
    };
  }

  return { type: 'patch', patch: { mode } };
}

export function resolveCodexBackendPatch({
  backend,
  currentConfig,
  selectedImageSize,
  selectedCodexOpenAIProvider,
  globalCodexModel,
}: {
  backend: NonNullable<CanvasGenerationConfig['codexImageBackend']>;
  currentConfig: GenerationConfig;
  selectedImageSize: ImageGenerationSize;
  selectedCodexOpenAIProvider?: ImageProviderConfig;
  globalCodexModel: string;
}): Partial<GenerationConfig> {
  const nextImageSize: ImageGenerationSize = backend === 'openai-image-api'
    ? selectedImageSize === '1K' ? '4K' : selectedImageSize
    : selectedImageSize;

  return {
    codexImageBackend: backend,
    openAIImageProviderId: backend === 'openai-image-api' ? selectedCodexOpenAIProvider?.id : currentConfig.openAIImageProviderId,
    imageSize: nextImageSize,
    model: backend === 'openai-image-api' ? openAIImageModelForSize(nextImageSize) : globalCodexModel,
    targetDimensions: backend === 'openai-image-api' ? undefined : currentConfig.targetDimensions,
  };
}
