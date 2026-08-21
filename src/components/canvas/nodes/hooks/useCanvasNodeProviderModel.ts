import { useMemo } from 'react';
import { ECOMMERCE_POSTER_NODE_TYPE } from '../../../../canvas/metaInstructionKinds';
import { imageGenerationDimensionsLabel } from '../../../../services/imageDimensions';
import {
  imageResolutionProfileAspectRatios,
  imageResolutionProfileForProvider,
  imageResolutionProfileSupportsAspectRatio,
  resolveImageProviderRequest,
} from '../../../../services/imageResolutionProfiles';
import {
  IMAGE_ASPECT_RATIO_OPTIONS,
  imageTargetDimensionsLabel,
  isAutoImageAspectRatio,
  isFixedImageAspectRatio,
} from '../../../../services/imageAspectRatios';
import {
  gptImageApiResolutionPresets,
  imageResolutionDimensionsLabel,
  normalizeGptImageApiAspectRatio,
} from '../../../../services/imageResolutionPresets';
import type { ImageGenerationSize, ProviderConfig } from '../../../../services/llm';
import { isOpenAIImageModel } from '../../../../services/llm/openaiImageModels';
import { selectCodexOpenAIImageProvider } from '../../../../canvas/runtime/providerAdapters';
import { imageProviderHasCredentials } from '../../../../store/workflow/workflowImageProviders';
import {
  modelForTextProvider,
  textProviderSupportsModel,
} from '../../../../services/llm/textModels';
import {
  createTextGenerationConfig,
  defaultTextModel,
} from '../../../../canvas/workflow/workflowCanvasGenerationConfig';
import type { CanvasGenerationConfig, CanvasNodeData, ImageProviderConfig, VideoProviderConfig } from '../../../../types';
import {
  imageModelOptionsForProviders,
  imageProviderSupportsModel,
  isTextProviderConnected,
  textModelOptionForSelection,
  textProviderForOption,
  textProviderUnavailableMessage,
  videoModelOptionsForProviders,
} from '../shared/providerModelOptions';

const aspectRatios = IMAGE_ASPECT_RATIO_OPTIONS;

export { createTextGenerationConfig };

export function aspectRatioIconMeta(ratio: string) {
  if (isAutoImageAspectRatio(ratio)) {
    return { className: 'ratio-icon ratio-icon--square', label: '自动尺寸' };
  }

  const [width = 1, height = 1] = ratio.split(':').map((part) => Number(part) || 1);
  if (width === height) {
    return { className: 'ratio-icon ratio-icon--square', label: '方形比例' };
  }
  if (width > height) {
    return { className: 'ratio-icon ratio-icon--landscape', label: '横向比例' };
  }
  return { className: 'ratio-icon ratio-icon--portrait', label: '竖向比例' };
}

interface CanvasNodeProviderModelInput {
  node: CanvasNodeData;
  config?: CanvasNodeData['generationConfig'];
  isGenerator: boolean;
  textProviders: ProviderConfig[];
  imageProviders: ImageProviderConfig[];
  activeImageProviderId?: string;
  videoProviders?: VideoProviderConfig[];
  activeVideoProviderId?: string;
  codexApiImageSizes: readonly ImageGenerationSize[];
}

export function useCanvasNodeProviderModel({
  node,
  config,
  isGenerator,
  textProviders,
  imageProviders,
  activeImageProviderId,
  videoProviders = [],
  activeVideoProviderId,
  codexApiImageSizes,
}: CanvasNodeProviderModelInput) {
  return useMemo(() => {
    const textConfig = config?.mode === 'text' || config?.mode === 'agent'
      ? config
      : createTextGenerationConfig();
    const activeImageProvider = imageProviders.find((provider) => provider.id === activeImageProviderId);
    const configuredImageProvider = imageProviders.find((provider) => provider.id === config?.providerId);
    const modelMatchedImageProvider = imageProviders.find((provider) => imageProviderSupportsModel(provider, config?.model));
    const readyActiveImageProvider = activeImageProvider &&
      imageProviderSupportsModel(activeImageProvider, config?.model) &&
      imageProviderHasCredentials(activeImageProvider)
      ? activeImageProvider
      : undefined;
    const readyModelMatchedImageProvider = imageProviders.find((provider) => (
      imageProviderSupportsModel(provider, config?.model) && imageProviderHasCredentials(provider)
    ));
    const selectedProvider = configuredImageProvider &&
      (imageProviderSupportsModel(configuredImageProvider, config?.model) &&
        (imageProviderHasCredentials(configuredImageProvider) || (!readyActiveImageProvider && !readyModelMatchedImageProvider)))
      ? configuredImageProvider
      : readyActiveImageProvider ?? readyModelMatchedImageProvider ?? modelMatchedImageProvider ?? activeImageProvider ?? configuredImageProvider ?? imageProviders[0];
    const activeVideoProvider = videoProviders.find((provider) => provider.id === activeVideoProviderId);
    const configuredVideoProvider = videoProviders.find((provider) => provider.id === config?.providerId);
    const modelMatchedVideoProvider = videoProviders.find((provider) => (
      [provider.model, ...(provider.modelList ?? [])].some((model) => model.trim() === config?.model?.trim())
    ));
    const selectedVideoProvider = configuredVideoProvider &&
      ([configuredVideoProvider.model, ...(configuredVideoProvider.modelList ?? [])].some((model) => model.trim() === config?.model?.trim()) || !modelMatchedVideoProvider)
      ? configuredVideoProvider
      : modelMatchedVideoProvider ?? activeVideoProvider ?? configuredVideoProvider ?? videoProviders[0];
    const isCodexImageNode = isGenerator && config?.mode === 'image' && config.providerId === 'codex-sidecar';
    const codexImageBackend = config?.codexImageBackend ?? 'codex-native';
    const selectedCodexOpenAIProvider = selectCodexOpenAIImageProvider(
      imageProviders,
      config?.openAIImageProviderId,
      config?.model,
    );
    const configuredTextProvider = textProviders.find((provider) => provider.id === textConfig.providerId);
    const selectedTextOption = textModelOptionForSelection(textConfig.model, configuredTextProvider?.providerType);
    const optionMatchedTextProvider = selectedTextOption ? textProviderForOption(textProviders, selectedTextOption) : undefined;
    const selectedTextProvider =
      configuredTextProvider && (!selectedTextOption || configuredTextProvider.providerType === selectedTextOption.providerType)
        ? configuredTextProvider
        : optionMatchedTextProvider ?? configuredTextProvider ?? textProviders.find((provider) => provider.model === textConfig.model) ?? textProviders[0];
    const selectedTextModel = modelForTextProvider(selectedTextProvider, textConfig.model, defaultTextModel);
    const selectedTextProviderReady = Boolean(
      selectedTextOption &&
        isTextProviderConnected(selectedTextProvider) &&
        textProviderSupportsModel(selectedTextProvider, selectedTextOption.model),
    );
    const selectedTextProviderIssue = selectedTextOption
      ? textProviderUnavailableMessage(selectedTextOption, selectedTextProvider)
      : '当前文本模型不在可用列表内，请在 API 设置中选择 Gemini、GPT 或 DeepSeek 并测试连接。';
    const selectedModel = config?.model || selectedProvider?.model || '';
    const selectedVideoModel = config?.mode === 'video'
      ? config.model || selectedVideoProvider?.model || ''
      : selectedVideoProvider?.model || '';
    const imageModelOptions = imageModelOptionsForProviders(imageProviders);
    const videoModelOptions = videoModelOptionsForProviders(videoProviders);
    const selectedAspectRatio = config?.aspectRatio ?? '16:9';
    const selectedImageSize: ImageGenerationSize = config?.imageSize ?? '2K';
    const selectedResolutionProfile = imageResolutionProfileForProvider(selectedProvider);
    const usesConfiguredResolutionProfile = selectedResolutionProfile.id !== 'auto';
    const usesGptImageApiPresets = !usesConfiguredResolutionProfile && (
      (isCodexImageNode && codexImageBackend === 'openai-image-api') ||
      Boolean(config?.mode === 'image' && selectedProvider?.type === 'openai' && isOpenAIImageModel(selectedModel))
    );
    const selectedApiImageSize: ImageGenerationSize = usesGptImageApiPresets && selectedImageSize === '1K'
      ? '2K'
      : selectedImageSize;
    const selectedAutoTargetDimensions = isAutoImageAspectRatio(selectedAspectRatio)
      ? config?.targetDimensions
      : undefined;
    const selectedDisplayAspectRatio = usesGptImageApiPresets && isFixedImageAspectRatio(selectedAspectRatio)
      ? normalizeGptImageApiAspectRatio(selectedAspectRatio, selectedApiImageSize)
      : selectedAspectRatio;
    const configuredAspectRatios: ReadonlyArray<CanvasGenerationConfig['aspectRatio']> = [
      'auto',
      ...imageResolutionProfileAspectRatios(selectedResolutionProfile, selectedModel),
    ];
    const visibleAspectRatios = usesConfiguredResolutionProfile
      ? configuredAspectRatios.filter((ratio) => imageResolutionProfileSupportsAspectRatio(selectedResolutionProfile, ratio, selectedModel))
      : usesGptImageApiPresets
        ? aspectRatios.filter((ratio) => (
          isAutoImageAspectRatio(ratio) ||
          (isFixedImageAspectRatio(ratio) && gptImageApiResolutionPresets(ratio, selectedApiImageSize).length)
        ))
        : aspectRatios;
    const selectedProfileRequest = usesConfiguredResolutionProfile && selectedProvider
      ? resolveImageProviderRequest(selectedProvider, {
          model: selectedModel,
          aspectRatio: selectedDisplayAspectRatio,
          imageSize: selectedApiImageSize,
          targetDimensions: config?.targetDimensions,
        })
      : undefined;
    const selectedTargetImageDimensionsLabel = isAutoImageAspectRatio(selectedDisplayAspectRatio)
      ? imageTargetDimensionsLabel(selectedAutoTargetDimensions)
      : selectedProfileRequest?.targetDimensions
        ? imageResolutionDimensionsLabel(selectedProfileRequest.targetDimensions)
        : selectedResolutionProfile.id !== 'auto'
          ? '自动（由中转决定）'
          : usesGptImageApiPresets
            ? '自动（由中转决定）'
            : imageGenerationDimensionsLabel(selectedDisplayAspectRatio, selectedImageSize);
    const selectedAspectRatioIcon = aspectRatioIconMeta(selectedDisplayAspectRatio);
    const imageGenerationReadinessProvider = isCodexImageNode && codexImageBackend === 'openai-image-api'
      ? selectedCodexOpenAIProvider
      : selectedProvider;
    const metaImageSettings = node.metaInstructionState?.settings;
    const configuredMetaImageProvider = imageProviders.find((provider) => provider.id === metaImageSettings?.imageProviderId);
    const modelMatchedMetaImageProvider = imageProviders.find((provider) => imageProviderSupportsModel(provider, metaImageSettings?.model));
    const selectedMetaImageProvider = configuredMetaImageProvider &&
      (imageProviderSupportsModel(configuredMetaImageProvider, metaImageSettings?.model) || !modelMatchedMetaImageProvider)
      ? configuredMetaImageProvider
      : modelMatchedMetaImageProvider ?? configuredMetaImageProvider ?? activeImageProvider ?? imageProviders[0];
    const selectedMetaImageModel = metaImageSettings?.model || selectedMetaImageProvider?.model || '';
    const rawMetaAspectRatio = metaImageSettings?.aspectRatio ?? textConfig.aspectRatio ?? (node.type === ECOMMERCE_POSTER_NODE_TYPE ? '9:16' : '16:9');
    const selectedMetaAspectRatio = isAutoImageAspectRatio(rawMetaAspectRatio)
      ? node.type === ECOMMERCE_POSTER_NODE_TYPE ? '9:16' : '16:9'
      : rawMetaAspectRatio;
    const selectedMetaImageSize: ImageGenerationSize = metaImageSettings?.imageSize ?? textConfig.imageSize ?? '2K';
    const selectedMetaProfileRequest = selectedMetaImageProvider
      ? resolveImageProviderRequest(selectedMetaImageProvider, {
          model: selectedMetaImageModel,
          aspectRatio: selectedMetaAspectRatio,
          imageSize: selectedMetaImageSize,
        })
      : undefined;
    const selectedMetaTargetDimensionsLabel = selectedMetaProfileRequest?.targetDimensions
      ? imageResolutionDimensionsLabel(selectedMetaProfileRequest.targetDimensions)
      : selectedMetaProfileRequest?.profile.id !== 'auto'
        ? '自动（由中转决定）'
        : imageGenerationDimensionsLabel(selectedMetaAspectRatio, selectedMetaImageSize);
    const selectedMetaCompactDimensionsLabel = selectedMetaTargetDimensionsLabel.replace(/\s+x\s+/i, 'x');
    const selectedMetaAspectRatioIcon = aspectRatioIconMeta(selectedMetaAspectRatio);
    const selectedMetaBranchCount = textConfig.count || node.metaInstructionState?.branchCount || 5;
    const metaImageSourceOptions = imageProviders.map((provider) => ({
      key: provider.id,
      label: provider.label,
      provider,
    }));
    const scopedMetaImageModelOptions = imageModelOptions.filter((option) => option.providerId === selectedMetaImageProvider?.id);
    const metaImageModelPickerOptions = scopedMetaImageModelOptions.length ? scopedMetaImageModelOptions : imageModelOptions;

    return {
      textConfig,
      activeImageProvider,
      selectedProvider,
      activeVideoProvider,
      selectedVideoProvider,
      isCodexImageNode,
      codexImageBackend,
      selectedCodexOpenAIProvider,
      selectedTextOption,
      selectedTextProvider,
      selectedTextProviderReady,
      selectedTextProviderIssue,
      selectedModel,
      selectedVideoModel,
      imageModelOptions,
      videoModelOptions,
      selectedTextModel,
      selectedAspectRatio,
      selectedImageSize,
      usesGptImageApiPresets,
      selectedApiImageSize,
      selectedDisplayAspectRatio,
      visibleAspectRatios,
      selectedTargetImageDimensionsLabel,
      selectedAspectRatioIcon,
      imageGenerationReadinessProvider,
      selectedMetaImageProvider,
      selectedMetaImageModel,
      selectedMetaAspectRatio,
      selectedMetaImageSize,
      selectedMetaTargetDimensionsLabel,
      selectedMetaCompactDimensionsLabel,
      selectedMetaAspectRatioIcon,
      selectedMetaBranchCount,
      metaImageSourceOptions,
      metaImageModelPickerOptions,
      showImageSizeSelect: config?.mode === 'image',
      imageSizeOptions: usesConfiguredResolutionProfile
        ? selectedResolutionProfile.supportedSizes
        : usesGptImageApiPresets
          ? codexApiImageSizes
          : undefined,
    };
  }, [activeImageProviderId, activeVideoProviderId, codexApiImageSizes, config, imageProviders, isGenerator, node.metaInstructionState, node.type, textProviders, videoProviders]);
}
