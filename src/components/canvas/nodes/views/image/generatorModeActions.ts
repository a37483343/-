import type { ImageGenerationSize, ProviderConfig } from '../../../../../services/llm';
import { openAIImageModelForSize } from '../../../../../services/llm/openaiImageModels';
import {
  defaultTextModelOption,
  modelForTextProvider,
} from '../../../../../services/llm/textModels';
import type { CanvasGenerationConfig, CanvasNodeData, ImageProviderConfig, VideoProviderConfig } from '../../../../../types';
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
  videoProviders,
  selectedProvider,
  selectedVideoProvider,
}: {
  mode: CanvasGenerationConfig['mode'];
  currentConfig: GenerationConfig;
  modeLabels: Record<CanvasGenerationConfig['mode'], string>;
  textProviders: ProviderConfig[];
  imageProviders: ImageProviderConfig[];
  videoProviders: VideoProviderConfig[];
  selectedProvider?: ImageProviderConfig;
  selectedVideoProvider?: VideoProviderConfig;
}): GeneratorModeAction {
  if (mode === 'audio' || mode === 'agent') {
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

  if (mode === 'video') {
    const provider = selectedVideoProvider ?? videoProviders[0];
    return {
      type: 'patch',
      patch: {
        mode,
        providerId: provider?.id ?? currentConfig.providerId,
        model: provider?.model ?? currentConfig.model,
        aspectRatio: currentConfig.aspectRatio === 'auto' ? '16:9' : currentConfig.aspectRatio,
        videoAspectRatio: currentConfig.videoAspectRatio ?? '16:9',
        videoDurationSeconds: currentConfig.videoDurationSeconds ?? 5,
        videoResolution: currentConfig.videoResolution ?? '720p',
        videoWatermark: currentConfig.videoWatermark ?? false,
        videoGenerateAudio: currentConfig.videoGenerateAudio ?? true,
        videoCameraFixed: currentConfig.videoCameraFixed ?? false,
        videoEnhancePrompt: currentConfig.videoEnhancePrompt ?? true,
        videoUpsample: currentConfig.videoUpsample ?? false,
        videoReferenceMode: currentConfig.videoReferenceMode ?? 'text',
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
