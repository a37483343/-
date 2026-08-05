import type { Dispatch, MouseEvent, SetStateAction } from 'react';
import {
  DEFAULT_WORKFLOW_TEMPLATES,
} from '../../../../knowledge/templates/workflowTemplateService';
import {
  isAutoImageAspectRatio,
} from '../../../../services/imageAspectRatios';
import {
  normalizeGptImageApiAspectRatio,
  normalizeGptImageApiTargetDimensions,
} from '../../../../services/imageResolutionPresets';
import type { ImageGenerationSize, ProviderConfig } from '../../../../services/llm';
import { openAIImageModelForSize } from '../../../../services/llm/openaiImageModels';
import {
  modelForTextProvider,
  type TextModelOption,
} from '../../../../services/llm/textModels';
import { sizeForDisplayAspectRatio } from '../../../../canvas/render/canvasNodeGeometry';
import {
  sameCanvasSize,
} from '../../../../canvas/render/canvasPreviewViewport';
import { isNodeRunning } from '../../../../canvas/features/execution/nodeRunState';
import type { ToastMessage } from '../../../../store/toastStore';
import type {
  CanvasCodexAuthMode,
  CanvasGenerationConfig,
  CanvasNodeData,
  ImageProviderConfig,
  VideoProviderConfig,
} from '../../../../types';
import {
  resolveCodexBackendPatch,
  resolveGeneratorModeAction,
} from '../views/image/generatorModeActions';
import {
  createTextGenerationConfig,
} from './useCanvasNodeProviderModel';
import {
  AGENT_KNOWLEDGE_TEST_PROMPT,
} from '../shared/canvasNodeCardMeta';
import {
  isTextProviderConnected,
  textProviderForOption,
  textProviderUnavailableMessage,
  type ImageModelOption,
  type VideoModelOption,
} from '../shared/providerModelOptions';
import {
  normalizeImageGenerationCount,
} from '../shared/canvasNodeCardGeneration';
import { inferVideoModelFamily } from '../../../../video/models/videoModelRegistry';
import { normalizeVideoGenerationConfigV2 } from '../../../../video/domain/videoGenerationConfig';

const NEXT_PHASE_DETAIL = '将在下一阶段接入。';
const AGENT_NEXT_PHASE_MESSAGE = 'Agent 节点功能将在下一阶段接入。';

type PushToast = (toast: Omit<ToastMessage, 'id'>) => void;

type PatchCanvasNode = (
  id: string,
  patch: Partial<CanvasNodeData>,
  options?: { persist?: boolean; undo?: boolean },
) => void;

interface UseCanvasNodeActionHandlersOptions {
  node: CanvasNodeData;
  config: CanvasNodeData['generationConfig'] | undefined;
  textConfig: NonNullable<CanvasNodeData['generationConfig']>;
  isGenerator: boolean;
  isCodexAgent: boolean;
  hasReferenceInput: boolean;
  selectedCodexOpenAIProvider: ImageProviderConfig | undefined;
  globalCodexModel: string;
  textProviders: ProviderConfig[];
  imageProviders: ImageProviderConfig[];
  videoProviders: VideoProviderConfig[];
  selectedProvider: ImageProviderConfig | undefined;
  selectedVideoProvider: VideoProviderConfig | undefined;
  selectedTextProvider: ProviderConfig | undefined;
  selectedTextModel: string;
  selectedTextProviderIssue: string | undefined;
  selectedImageSize: ImageGenerationSize;
  canGenerate: boolean;
  generateTitle: string | undefined;
  canRunAgent: boolean;
  codexAgentIssue: string | undefined;
  modeLabels: Record<CanvasGenerationConfig['mode'], string>;
  setTextModelMenuOpen: Dispatch<SetStateAction<boolean>>;
  setImageModelMenuOpen: Dispatch<SetStateAction<boolean>>;
  setVideoModelMenuOpen: Dispatch<SetStateAction<boolean>>;
  setSelectedAgentTemplateId: Dispatch<SetStateAction<string>>;
  onClearReferenceInputs?: (nodeId: string) => number;
  onPatch: PatchCanvasNode;
  onGenerate: (node: CanvasNodeData) => void;
  pushToast: PushToast;
}

export function useCanvasNodeActionHandlers({
  node,
  config,
  textConfig,
  isGenerator,
  isCodexAgent,
  hasReferenceInput,
  selectedCodexOpenAIProvider,
  globalCodexModel,
  textProviders,
  imageProviders,
  videoProviders,
  selectedProvider,
  selectedVideoProvider,
  selectedTextProvider,
  selectedTextModel,
  selectedTextProviderIssue,
  selectedImageSize,
  canGenerate,
  generateTitle,
  canRunAgent,
  codexAgentIssue,
  modeLabels,
  setTextModelMenuOpen,
  setImageModelMenuOpen,
  setVideoModelMenuOpen,
  setSelectedAgentTemplateId,
  onClearReferenceInputs,
  onPatch,
  onGenerate,
  pushToast,
}: UseCanvasNodeActionHandlersOptions) {
  function withCodexImageApiDefaults(nextConfig: NonNullable<CanvasNodeData['generationConfig']>) {
    if (nextConfig.mode !== 'image' || nextConfig.providerId !== 'codex-sidecar') {
      return nextConfig;
    }

    if (nextConfig.codexImageBackend === 'openai-image-api') {
      const nextImageSize = nextConfig.imageSize === '1K' ? '2K' : nextConfig.imageSize;
      if (isAutoImageAspectRatio(nextConfig.aspectRatio)) {
        return {
          ...nextConfig,
          imageSize: nextImageSize,
          model: openAIImageModelForSize(nextImageSize),
          openAIImageProviderId: nextConfig.openAIImageProviderId ?? selectedCodexOpenAIProvider?.id,
        };
      }
      const nextAspectRatio = normalizeGptImageApiAspectRatio(nextConfig.aspectRatio, nextImageSize);
      const targetDimensions = normalizeGptImageApiTargetDimensions(nextAspectRatio, nextImageSize, nextConfig.targetDimensions);
      return {
        ...nextConfig,
        aspectRatio: nextAspectRatio,
        imageSize: nextImageSize,
        model: openAIImageModelForSize(nextImageSize),
        openAIImageProviderId: nextConfig.openAIImageProviderId ?? selectedCodexOpenAIProvider?.id,
        targetDimensions: targetDimensions
          ? { width: targetDimensions.width, height: targetDimensions.height }
          : undefined,
      };
    }

    return {
      ...nextConfig,
      model: nextConfig.model || globalCodexModel,
    };
  }

  function patchConfig(patch: Partial<NonNullable<CanvasNodeData['generationConfig']>>) {
    if (!config) {
      return;
    }
    let nextConfig = { ...config, ...patch };
    if (nextConfig.mode === 'image') {
      nextConfig.count = normalizeImageGenerationCount(nextConfig.count);
    }
    nextConfig = withCodexImageApiDefaults(nextConfig);
    onPatch(node.id, { generationConfig: nextConfig });
  }

  function patchImageAspectRatio(aspectRatio: CanvasGenerationConfig['aspectRatio']) {
    if (!config) {
      return;
    }

    const nextPatch: Partial<CanvasNodeData> = {
      generationConfig: withCodexImageApiDefaults({ ...config, aspectRatio, targetDimensions: undefined }),
    };
    if (isGenerator && config.mode === 'image') {
      const nextSize = sizeForDisplayAspectRatio(aspectRatio);
      if (!sameCanvasSize(nextSize, node.size)) {
        nextPatch.size = nextSize;
      }
    }
    onPatch(node.id, nextPatch);
  }

  function selectTextModel(option: TextModelOption) {
    const provider = textProviderForOption(textProviders, option);
    if (!provider || !isTextProviderConnected(provider)) {
      pushToast({
        tone: 'error',
        title: 'API 未连接',
        detail: textProviderUnavailableMessage(option, provider),
      });
      setTextModelMenuOpen(false);
      return;
    }

    const model = modelForTextProvider(provider, option.model, option.model);
    if (config) {
      patchConfig({ mode: config.mode === 'agent' ? 'agent' : 'text', providerId: provider.id, model });
    } else {
      onPatch(node.id, { generationConfig: createTextGenerationConfig(provider.id, model) });
    }
    setTextModelMenuOpen(false);
  }

  function selectImageModel(option: ImageModelOption) {
    patchConfig({ providerId: option.providerId, model: option.model });
    setImageModelMenuOpen(false);
  }

  function selectVideoModel(option: VideoModelOption) {
    const family = option.family ?? inferVideoModelFamily(option.model);
    const video = family
      ? normalizeVideoGenerationConfigV2({
          ...config?.video,
          version: 2,
          family,
          variant: option.model,
          modelOptions: {
            ...config?.video?.modelOptions,
            transport: option.protocol,
            available_variants: option.variantModels,
          },
        }, {
          ...config,
          model: option.model,
        })
      : undefined;
    patchConfig({ providerId: option.providerId, model: option.model, video });
    setVideoModelMenuOpen(false);
  }

  function patchAgentConfig(patch: NonNullable<CanvasNodeData['agentConfig']>) {
    onPatch(node.id, {
      agentConfig: {
        ...node.agentConfig,
        ...patch,
      },
      generationConfig: {
        ...textConfig,
        mode: 'agent',
      },
    });
  }

  function patchAgentCodexAuthMode(codexAuthMode?: CanvasCodexAuthMode) {
    patchAgentConfig({
      codexAuthMode,
      codexBaseUrl: undefined,
      codexApiKey: undefined,
      codexQuotaLabel: undefined,
    });
  }

  function applyAgentTemplate(templateId: string) {
    const template = DEFAULT_WORKFLOW_TEMPLATES.find((item) => item.id === templateId);
    if (!template) {
      return;
    }
    setSelectedAgentTemplateId(template.id);
    onPatch(node.id, {
      title: template.title,
      prompt: template.taskPrompt,
      generationConfig: {
        ...textConfig,
        mode: 'agent',
      },
    });
  }

  function handleGenerateClick(event: MouseEvent<HTMLButtonElement>) {
    event.stopPropagation();
    if (isNodeRunning(node.status)) {
      return;
    }
    if (config?.mode === 'agent') {
      pushNextPhaseToast('Agent');
      return;
    }
    if (!canGenerate) {
      const title = config?.mode === 'image'
        ? '暂不能生成图片'
        : config?.mode === 'video'
          ? '暂不能生成视频'
          : '暂不能生成内容';
      pushToast({ tone: 'error', title, detail: generateTitle });
      onPatch(node.id, { status: 'error', error: generateTitle }, { undo: false });
      return;
    }
    onGenerate(node);
  }

  function applyAgentKnowledgeTestPrompt() {
    onPatch(node.id, {
      prompt: AGENT_KNOWLEDGE_TEST_PROMPT,
      generationConfig: {
        ...textConfig,
        mode: 'agent',
        providerId: selectedTextProvider?.id ?? textConfig.providerId,
        model: selectedTextModel || selectedTextProvider?.model || textConfig.model,
      },
    });
  }

  function handleAgentRunClick() {
    if (isNodeRunning(node.status)) {
      return;
    }
    if (!canRunAgent) {
      pushToast({
        tone: 'error',
        title: 'Agent 暂不能运行',
        detail: !node.prompt?.trim()
          ? '请先填写 Agent 任务。'
          : isCodexAgent
            ? codexAgentIssue
            : selectedTextProviderIssue,
      });
      return;
    }
    onGenerate(node);
  }

  function pushNextPhaseToast(label: string) {
    pushToast({
      tone: 'info',
      title: `${label} ${NEXT_PHASE_DETAIL}`,
      detail: label === 'Agent' || label === 'Agent模式'
        ? AGENT_NEXT_PHASE_MESSAGE
        : '当前节点会保留配置占位，真实能力将在后续阶段开放。',
    });
  }

  function switchToTextToImageMode() {
    if (!isGenerator || config?.mode !== 'image') {
      return;
    }
    const removedCount = onClearReferenceInputs?.(node.id) ?? 0;
    onPatch(node.id, {
      referencedAssetIds: undefined,
      generationConfig: { ...config, imageInputMode: 'text' },
    });
    pushToast({
      tone: 'info',
      title: removedCount ? '已切换为文生图' : '当前已是文生图',
      detail: removedCount ? `已断开 ${removedCount} 条参考图连接。` : '未发现参考图连接。',
    });
  }

  function switchToReferenceMode() {
    if (!isGenerator || config?.mode !== 'image') {
      return;
    }
    if (config.imageInputMode !== 'reference') {
      onPatch(node.id, {
        generationConfig: { ...config, imageInputMode: 'reference' },
      });
    }
    if (hasReferenceInput) {
      pushToast({ tone: 'info', title: '已切换为参考图', detail: '当前节点会使用已连接图片作为参考图。' });
      return;
    }
    pushToast({ tone: 'info', title: '参考图模式', detail: '从图片节点拖线到左侧参考图槽后会自动切换。' });
  }

  function handleGeneratorModeChange(mode: CanvasGenerationConfig['mode']) {
    if (!config) {
      return;
    }
    const action = resolveGeneratorModeAction({
      mode,
      currentConfig: config,
      modeLabels,
      textProviders,
      imageProviders,
      videoProviders,
      selectedProvider,
      selectedVideoProvider,
    });
    if (action.type === 'next-phase') {
      pushNextPhaseToast(action.label);
      return;
    }
    patchConfig(action.patch);
  }

  function handleCodexBackendChange(backend: NonNullable<CanvasGenerationConfig['codexImageBackend']>) {
    if (!config) {
      return;
    }
    patchConfig(resolveCodexBackendPatch({
      backend,
      currentConfig: config,
      selectedImageSize,
      selectedCodexOpenAIProvider,
      globalCodexModel,
    }));
  }

  return {
    patchConfig,
    patchImageAspectRatio,
    selectTextModel,
    selectImageModel,
    selectVideoModel,
    patchAgentConfig,
    patchAgentCodexAuthMode,
    applyAgentTemplate,
    handleGenerateClick,
    applyAgentKnowledgeTestPrompt,
    handleAgentRunClick,
    pushNextPhaseToast,
    switchToTextToImageMode,
    switchToReferenceMode,
    handleGeneratorModeChange,
    handleCodexBackendChange,
  };
}
