import {
  ECOMMERCE_POSTER_NODE_TYPE,
  ECOMMERCE_POSTER_PROMPT,
} from '../../../../canvas/metaInstructionKinds';
import { isNodeRunning } from '../../../../canvas/features/execution/nodeRunState';
import type { ProviderConfig } from '../../../../services/llm';
import type {
  CanvasCodexImageBackend,
  CanvasNodeData,
  ImageProviderConfig,
  VideoProviderConfig,
} from '../../../../types';
import { AGENT_NEXT_PHASE_MESSAGE } from '../canvasNodeCardConstants';
import {
  estimateImageCredits,
  generationDisabledReason,
} from '../shared/canvasNodeCardGeneration';
import { imageModelDisplayLabel } from '../shared/providerModelOptions';
import { buildCanvasNodeClassName } from './canvasNodeCardViewModel';

interface CanvasNodeRuntimeViewModelInput {
  node: CanvasNodeData;
  selected: boolean;
  isDragging: boolean;
  annotationFocus: boolean;
  isConnectTarget?: boolean;
  isGenerator: boolean;
  isMetaInstruction: boolean;
  isInlineTextNode: boolean;
  isCodexImageNode: boolean;
  codexImageBackend: CanvasCodexImageBackend;
  isCodexAgent: boolean;
  config?: CanvasNodeData['generationConfig'];
  inputSummary?: { images: number; texts: number };
  referenceAssetIds?: string[];
  selectedProvider?: ImageProviderConfig;
  selectedVideoProvider?: VideoProviderConfig;
  selectedCodexOpenAIProvider?: ImageProviderConfig;
  selectedTextProvider?: ProviderConfig;
  selectedTextProviderReady: boolean;
  selectedTextProviderIssue: string;
  selectedTextModel: string;
  imageGenerationReadinessProvider?: ImageProviderConfig;
  inlineTextLoading: boolean;
  nodePreviewAssetIds: string[];
  imagePreviewHidden: boolean;
  imagePreviewCollapsed: boolean;
  rasterImageLayerEnabled: boolean;
  isImageSurfaceNode: boolean;
  compactImageSurface: boolean;
  lightweightImageNode: boolean;
  lightweightImageDragRendering: boolean;
}

export function buildCanvasNodeRuntimeViewModel({
  node,
  selected,
  isDragging,
  annotationFocus,
  isConnectTarget,
  isGenerator,
  isMetaInstruction,
  isInlineTextNode,
  isCodexImageNode,
  codexImageBackend,
  isCodexAgent,
  config,
  inputSummary,
  referenceAssetIds,
  selectedProvider,
  selectedVideoProvider,
  selectedCodexOpenAIProvider,
  selectedTextProvider,
  selectedTextProviderReady,
  selectedTextProviderIssue,
  selectedTextModel,
  imageGenerationReadinessProvider,
  inlineTextLoading,
  nodePreviewAssetIds,
  imagePreviewHidden,
  imagePreviewCollapsed,
  rasterImageLayerEnabled,
  isImageSurfaceNode,
  compactImageSurface,
  lightweightImageNode,
  lightweightImageDragRendering,
}: CanvasNodeRuntimeViewModelInput) {
  const creditEstimate = config ? estimateImageCredits(config) : 0;
  const nodePromptText = node.prompt?.trim() ?? '';
  const hasPromptSource = Boolean(nodePromptText || inputSummary?.texts || inputSummary?.images);
  const hasEffectiveMetaInstructionSource = Boolean(
    isMetaInstruction &&
      (
        (
          nodePromptText &&
          (node.type !== ECOMMERCE_POSTER_NODE_TYPE || nodePromptText !== ECOMMERCE_POSTER_PROMPT.trim())
        ) ||
        inputSummary?.texts ||
        inputSummary?.images
      ),
  );
  const hasReferenceInput = Boolean((inputSummary?.images ?? 0) > 0 || referenceAssetIds?.length);
  const isAgentPending = config?.mode === 'agent' && node.type !== 'agent';
  const generateTitle = config?.mode === 'text' || config?.mode === 'agent'
    ? !selectedTextProviderReady
      ? selectedTextProviderIssue
      : !hasPromptSource
        ? '请先填写生成描述，或连接文本节点提供提示词'
        : config.mode === 'agent' ? AGENT_NEXT_PHASE_MESSAGE : '生成文本'
    : generationDisabledReason(node, imageGenerationReadinessProvider, config, inputSummary, selectedVideoProvider);
  const canGenerate = Boolean(
    isGenerator &&
      config &&
      config.mode !== 'agent' &&
      (
        config.mode === 'image'
          ? isCodexImageNode
            ? codexImageBackend === 'openai-image-api'
              ? selectedCodexOpenAIProvider?.baseUrl.trim() &&
                selectedCodexOpenAIProvider.apiKey.trim()
              : true
            : selectedProvider?.baseUrl.trim() &&
              selectedProvider?.apiKey.trim() &&
              (config.model.trim() || selectedProvider.model.trim())
          : config.mode === 'text'
            ? selectedTextProviderReady
            : config.mode === 'video'
              ? selectedVideoProvider?.baseUrl.trim() &&
                selectedVideoProvider.apiKey.trim() &&
                (config.model.trim() || selectedVideoProvider.model.trim())
              : false
      ) &&
      hasPromptSource &&
      !isNodeRunning(node.status),
  );
  const videoConfig = config?.mode === 'video' ? config : undefined;
  const videoNodeGenerateTitle = generationDisabledReason(
    node,
    imageGenerationReadinessProvider,
    videoConfig,
    inputSummary,
    selectedVideoProvider,
  );
  const canRunVideoNode = Boolean(
    node.type === 'video' &&
      videoConfig &&
      selectedVideoProvider?.baseUrl.trim() &&
      selectedVideoProvider.apiKey.trim() &&
      (videoConfig.model.trim() || selectedVideoProvider.model.trim()) &&
      (nodePromptText || inputSummary?.texts || inputSummary?.images) &&
      !isNodeRunning(node.status),
  );
  const canInlineGenerate = Boolean(
    isInlineTextNode &&
      selectedTextProviderReady &&
      nodePromptText &&
      !inlineTextLoading &&
      !isNodeRunning(node.status),
  );
  const canRunMetaInstruction = Boolean(
    isMetaInstruction &&
      selectedTextProviderReady &&
      hasEffectiveMetaInstructionSource &&
      !isNodeRunning(node.status),
  );
  const metaInstructionBranches = node.metaInstructionState?.branches ?? [];
  const failedMetaInstructionBranches = metaInstructionBranches.filter((branch) => branch.status === 'error');
  const runningMetaInstructionBranchCount = metaInstructionBranches.filter((branch) => branch.status === 'running').length;
  const queuedMetaInstructionBranchCount = metaInstructionBranches.filter((branch) => branch.status === 'queued').length;
  const metaInstructionModelInfo = node.metaInstructionState?.settings?.imageProviderLabel
    ? `规划模型：${selectedTextProvider?.profileName ?? '文本模型'} / ${selectedTextModel || selectedTextProvider?.model || '未选择模型'} · 生图模型：${node.metaInstructionState.settings.imageProviderLabel} / ${imageModelDisplayLabel(node.metaInstructionState.settings.model ?? '未选择模型')} · ${node.metaInstructionState.settings.aspectRatio} / ${node.metaInstructionState.settings.imageSize}`
    : '';
  const isMetaInstructionBusy = Boolean(
    isMetaInstruction &&
      isNodeRunning(node.status),
  );
  const generatedPreviewRootAssetId = isGenerator ? nodePreviewAssetIds[0] : undefined;
  const hasGeneratedPreviewFullBleed = Boolean(
    isGenerator &&
      config?.mode === 'image' &&
      generatedPreviewRootAssetId &&
      !imagePreviewHidden &&
      !imagePreviewCollapsed &&
      !isNodeRunning(node.status),
  );
  const className = [
    buildCanvasNodeClassName({
      node,
      selected,
      isDragging,
      isConnectTarget,
      isMetaInstruction,
      isGenerator,
      config,
      hasGeneratedPreviewFullBleed,
      isCodexAgent,
      rasterImageLayerEnabled,
      isImageSurfaceNode,
      compactImageSurface,
      lightweightImageNode,
      lightweightImageDragRendering,
      imagePreviewHidden,
      imagePreviewCollapsed,
    }),
    annotationFocus ? 'is-annotation-focus' : '',
  ].filter(Boolean).join(' ');

  return {
    creditEstimate,
    hasReferenceInput,
    isAgentPending,
    generateTitle,
    canGenerate,
    videoNodeGenerateTitle,
    canRunVideoNode,
    canInlineGenerate,
    canRunMetaInstruction,
    hasEffectiveMetaInstructionSource,
    metaInstructionBranches,
    failedMetaInstructionBranches,
    runningMetaInstructionBranchCount,
    queuedMetaInstructionBranchCount,
    metaInstructionModelInfo,
    isMetaInstructionBusy,
    className,
  };
}
