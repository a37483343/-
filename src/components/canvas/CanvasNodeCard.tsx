import type { MouseEvent, PointerEvent, WheelEvent } from 'react';
import { memo, useMemo, useRef, useState } from 'react';
import type { CodexImageWorkflowResult } from '../../canvas/codexImageWorkflow';
import {
  ECOMMERCE_POSTER_NODE_TYPE,
  ECOMMERCE_POSTER_PROMPT,
  isMetaInstructionNodeType,
  metaInstructionNodeShortLabel,
} from '../../canvas/metaInstructionKinds';
import type { KnowledgeVectorIndexStatus } from '../../knowledge/retrieval/knowledgeRetrieval';
import { SELECTABLE_FIXED_IMAGE_ASPECT_RATIOS } from '../../services/imageAspectRatios';
import type { ImageGenerationSize, ProviderConfig } from '../../services/llm';
import { codexModelSupportsFastMode } from '../../codex/codexModels';
import { usePointerGlow } from '../../hooks/usePointerGlow';
import { useToastStore } from '../../store/toastStore';
import type {
  CanvasEdgeHandle,
  CanvasGenerationConfig,
  CanvasImagePreviewSourceState,
  CanvasNodeData,
  CanvasSize,
  ImageProviderConfig,
  VideoProviderConfig,
} from '../../types';
import { useCanvasRasterImageLayerEnabled } from '../../canvas/image-layer/rasterImageLayerContext';
import { useCanvasRenderDiagnostics } from '../../canvas/hooks/useCanvasRenderDiagnostics';
import { canvasStatusClass } from '../../canvas/render/canvasNodeStatus';
import type { ReferenceInputSlot } from '../../canvas/referenceInputSlots';
import type { GeneratorTextInputSource } from '../../canvas/generatorInputSources';
import { selectCanvasIsPanning, useCanvasInteractionModeStore } from '../../stores/canvasInteractionModeStore';
import {
  isImagePreviewCollapsed,
  isImagePreviewHidden,
  previewAssetIdsForNode,
} from '../../canvas/features/image-preview/imagePreviewState';
import { isModelCallNode, isNodeError, isNodeRunning } from '../../canvas/features/execution/nodeRunState';
import {
  ImagePreviewNodeToolbar,
  type ImagePreviewToolbarActiveTool,
} from './nodes/image-preview/ImagePreviewNodeToolbar';
import {
  NodeConnectionHandles,
  type NodeResizeHandle as ResizeHandle,
} from './nodes/shared';
import { DraggableReferenceInputRail } from './nodes/shared/DraggableReferenceInputRail';
import { NodePreviewStage } from './nodes/shared/NodePreviewStage';
import { ApiCanvasNodeCard } from './nodes/api/ApiCanvasNodeCard';
import { CanvasNodeCardShell } from './nodes/CanvasNodeCardShell';
import {
  createCanvasNodeControlSlots,
  DEFAULT_AGENT_TEMPLATE_ID,
} from './nodes/CanvasNodeControlSlots';
import { CanvasNodeSelectedControls } from './nodes/CanvasNodeSelectedControls';
import { imageModelDisplayLabel } from './nodes/shared/providerModelOptions';
import { getCanvasNodePluginView } from './nodes/views';
import { TextModelPicker, VideoModelPicker } from './nodes/views/image/GeneratorModelPickers';
import { MetaInstructionControls } from './nodes/views/meta-instruction/MetaInstructionControls';
import {
  buildCanvasNodeClassName,
  buildCanvasNodeFrameViewModel,
  buildCanvasNodeSurfaceViewModel,
} from './nodes/hooks/canvasNodeCardViewModel';
import { useCanvasNodeTextActions } from './nodes/hooks/useCanvasNodeTextActions';
import { useCanvasNodeProviderModel } from './nodes/hooks/useCanvasNodeProviderModel';
import { useAgentNodeReadiness } from './nodes/hooks/useAgentNodeReadiness';
import { useMetaInstructionNodeActions } from './nodes/hooks/useMetaInstructionNodeActions';
import { useImagePreviewNodeActions } from './nodes/hooks/useImagePreviewNodeActions';
import { useCanvasNodeActionHandlers } from './nodes/hooks/useCanvasNodeActionHandlers';
import { useCanvasNodeGlobalSettings } from './nodes/hooks/useCanvasNodeGlobalSettings';
import {
  canvasNodeTypeMeta,
  canvasStatusLabel,
  hasInputPorts,
  isResultNode,
} from './nodes/shared/canvasNodeCardMeta';
import {
  estimateImageCredits,
  generationDisabledReason,
} from './nodes/shared/canvasNodeCardGeneration';
import { areCanvasNodePropsEqual } from './nodes/shared/canvasNodeCardEquality';

const fixedAspectRatios = SELECTABLE_FIXED_IMAGE_ASPECT_RATIOS;
const imageSizes = ['1K', '2K', '4K'] as const satisfies readonly ImageGenerationSize[];
const codexApiImageSizes = ['2K', '4K'] as const satisfies readonly ImageGenerationSize[];
const metaInstructionCountOptions = [1, 2, 3, 5, 8, 10, 12] as const;
const META_INSTRUCTION_IMAGE_CONCURRENCY = 2;
const generationModeLabels: Record<CanvasGenerationConfig['mode'], string> = {
  image: '图片生成',
  video: '视频生成',
  audio: '音频生成',
  text: '文本生成',
  agent: 'Agent 模式',
};
const NEXT_PHASE_DETAIL = '将在下一阶段接入。';
const AGENT_NEXT_PHASE_MESSAGE = 'Agent 节点功能将在下一阶段接入。';

function stopNodeInput(event: PointerEvent<HTMLElement>) {
  event.stopPropagation();
}

function stopNodeDoubleClick(event: MouseEvent<HTMLElement>) {
  event.preventDefault();
  event.stopPropagation();
}

function stopNodeWheel(event: WheelEvent<HTMLElement>) {
  event.stopPropagation();
}

export interface CanvasNodeProps {
  node: CanvasNodeData;
  textProviders: ProviderConfig[];
  imageProviders: ImageProviderConfig[];
  activeImageProviderId?: string;
  videoProviders: VideoProviderConfig[];
  activeVideoProviderId?: string;
  knowledgeRecordCount: number;
  knowledgeVectorStatus?: KnowledgeVectorIndexStatus;
  selected: boolean;
  isDragging?: boolean;
  annotationFocus?: boolean;
  imageToolMode?: ImagePreviewToolbarActiveTool;
  onPointerDown: (event: PointerEvent<HTMLDivElement>, nodeId: string) => void;
  onSelect: (id: string, additive: boolean) => void;
  onDelete: (id: string) => void;
  onPatch: (id: string, patch: Partial<CanvasNodeData>, options?: { persist?: boolean; undo?: boolean }) => void;
  onGenerate: (node: CanvasNodeData) => void;
  onCreateCodexImageWorkflow?: (content: string) => Promise<CodexImageWorkflowResult>;
  onRerunMetaInstructionBranches?: (node: CanvasNodeData, branchIds?: string[]) => void;
  onOpenImagePreview: (assetId: string, title: string) => void;
  onDownloadImage: (assetId: string, title: string) => void;
  onOpenImageEdit: (node: CanvasNodeData) => void;
  onStartAnnotation?: (node: CanvasNodeData) => void;
  onStartMoveScale?: (node: CanvasNodeData) => void;
  onConnectStart: (event: PointerEvent<HTMLButtonElement>, node: CanvasNodeData, handle: CanvasEdgeHandle) => void;
  onResizeStart: (event: PointerEvent<HTMLButtonElement>, node: CanvasNodeData, handle: ResizeHandle) => void;
  onClearReferenceInputs?: (nodeId: string) => number;
  onReorderReferenceInputSlots?: (nodeId: string, edgeIds: string[]) => void;
  isConnectTarget?: boolean;
  inputSummary?: { images: number; texts: number };
  inputTextSources?: GeneratorTextInputSource[];
  referenceAssetIds?: string[];
  inputPreviewAssetIds?: string[];
  inputPreviewSourceState?: CanvasImagePreviewSourceState;
  referenceInputSlots?: ReferenceInputSlot[];
}

function CanvasNodeCard({
  node,
  textProviders,
  imageProviders,
  activeImageProviderId,
  videoProviders = [],
  activeVideoProviderId,
  knowledgeRecordCount,
  knowledgeVectorStatus,
  selected,
  isDragging = false,
  annotationFocus = false,
  imageToolMode,
  onPointerDown,
  onSelect,
  onDelete,
  onPatch,
  onGenerate,
  onCreateCodexImageWorkflow,
  onRerunMetaInstructionBranches,
  onOpenImagePreview,
  onDownloadImage,
  onOpenImageEdit,
  onStartAnnotation,
  onStartMoveScale,
  onConnectStart,
  onResizeStart,
  onClearReferenceInputs,
  onReorderReferenceInputSlots,
  isConnectTarget,
  inputSummary,
  inputTextSources,
  referenceAssetIds,
  inputPreviewAssetIds,
  inputPreviewSourceState,
  referenceInputSlots,
}: CanvasNodeProps) {
  const nodeGlowRef = useRef<HTMLDivElement | null>(null);
  const textAreaRef = useRef<HTMLTextAreaElement | null>(null);
  useCanvasRenderDiagnostics('CanvasNodeCard', {
    nodeId: node.id,
    nodeType: node.type,
    selected,
    isDragging,
  });
  usePointerGlow(nodeGlowRef);
  const pushToast = useToastStore((state) => state.pushToast);
  const {
    currentProjectId,
    defaultCodexApiBaseUrl,
    globalAgentEngine,
    globalCodexAuthMode,
    globalAgentReasoningEffort,
    globalCodexSpeed,
    globalCodexModel,
    globalCodexBaseUrl,
    globalCodexApiKey,
    globalCodexQuotaLabel,
  } = useCanvasNodeGlobalSettings();
  const textOutputRef = useRef<HTMLTextAreaElement | null>(null);
  const [textModelMenuOpen, setTextModelMenuOpen] = useState(false);
  const [imageModelMenuOpen, setImageModelMenuOpen] = useState(false);
  const [videoModelMenuOpen, setVideoModelMenuOpen] = useState(false);
  const [selectedAgentTemplateId, setSelectedAgentTemplateId] = useState(DEFAULT_AGENT_TEMPLATE_ID);
  const lightweightCanvasRendering = useCanvasInteractionModeStore(selectCanvasIsPanning);
  const rasterImageLayerEnabled = useCanvasRasterImageLayerEnabled();
  const nodePluginView = getCanvasNodePluginView(node.type);
  const nodePluginManifest = nodePluginView.manifest;

  if (node.type === 'api') {
    return (
      <ApiCanvasNodeCard
        node={node}
        selected={selected}
        nodeRef={nodeGlowRef}
        nodePluginManifest={nodePluginManifest}
        onPointerDown={onPointerDown}
        onSelect={onSelect}
        onDelete={onDelete}
      />
    );
  }

  const meta = canvasNodeTypeMeta(node.type);
  const config = node.generationConfig;
  const isGenerator = isModelCallNode(node);
  const isResult = isResultNode(node);
  const imagePreviewCollapsed = isImagePreviewCollapsed(node);
  const imagePreviewHidden = isImagePreviewHidden(node);
  const nodePreviewAssetIds = previewAssetIdsForNode(node);
  const {
    isImagePreview,
    lightweightImageDragRendering,
    lightweightImageNode,
    isImageSurfaceNode,
    compactImageSurface,
  } = buildCanvasNodeSurfaceViewModel({
    node,
    selected,
    isDragging,
    isGenerator,
    isResult,
    imagePreviewCollapsed,
    imagePreviewHidden,
    nodePreviewAssetIds,
    rasterImageLayerEnabled,
    config,
  });
  const isAgent = node.type === 'agent';
  const isMetaInstruction = isMetaInstructionNodeType(node.type);
  const metaInstructionLabel = metaInstructionNodeShortLabel(node.type);
  const isInlineTextNode = node.type === 'text' || node.type === 'prompt';
  const agentEngine = node.agentConfig?.engine ?? globalAgentEngine;
  const agentReasoningEffort = node.agentConfig?.reasoningEffort ?? globalAgentReasoningEffort;
  const agentSpeed = node.agentConfig?.speed ?? globalCodexSpeed;
  const isCodexAgent = isAgent && agentEngine === 'codex-sidecar';
  const agentCodexAuthMode = node.agentConfig?.codexAuthMode ?? globalCodexAuthMode;
  const agentCodexBaseUrl = (node.agentConfig?.codexBaseUrl || globalCodexBaseUrl || defaultCodexApiBaseUrl).trim();
  const agentCodexApiKey = (node.agentConfig?.codexApiKey || globalCodexApiKey || '').trim();
  const agentCodexQuotaLabel = (node.agentConfig?.codexQuotaLabel || globalCodexQuotaLabel || '').trim();
  const isIndependentCodexAgent = isCodexAgent && agentCodexAuthMode === 'independent';
  const codexAuthReady = !isIndependentCodexAgent || Boolean(agentCodexBaseUrl && agentCodexApiKey);
  const showReferenceInputRail = selected &&
    ((isGenerator && config?.mode === 'image') || node.type === 'video') &&
    !annotationFocus;
  const {
    textConfig,
    activeImageProvider,
    selectedProvider,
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
    showImageSizeSelect,
  } = useCanvasNodeProviderModel({
    node,
    config,
    isGenerator,
    textProviders,
    imageProviders,
    activeImageProviderId,
    videoProviders,
    activeVideoProviderId,
    codexApiImageSizes,
  });
  const agentModel = node.agentConfig?.model || (agentEngine === 'codex-sidecar' ? globalCodexModel : textConfig.model);
  const agentFastModeSupported = codexModelSupportsFastMode(agentModel);
  const {
    inlineTextLoading,
    runInlineTextNode,
    copyNodeText,
    focusNodeText,
    downloadNodeText,
  } = useCanvasNodeTextActions({
    node,
    textConfig,
    selectedTextProvider,
    selectedTextModel,
    textAreaRef,
    textOutputRef,
    onPatch,
    pushToast,
  });
  const {
    mediaShellStyle,
    nodeStyle,
  } = buildCanvasNodeFrameViewModel({
    node,
    selected,
    isAgent,
    isImagePreview,
    isGenerator,
    config,
    selectedDisplayAspectRatio,
  });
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
  const isAgentPending = config?.mode === 'agent' && !isAgent;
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
      (node.prompt?.trim() || inputSummary?.texts || inputSummary?.images) &&
      !isNodeRunning(node.status),
  );
  const canInlineGenerate = Boolean(
    isInlineTextNode &&
      selectedTextProviderReady &&
      node.prompt?.trim() &&
      !inlineTextLoading &&
      !isNodeRunning(node.status),
  );
  const canRunMetaInstruction = Boolean(
    isMetaInstruction &&
      selectedTextProviderReady &&
      hasEffectiveMetaInstructionSource &&
      !isNodeRunning(node.status),
  );
  const {
    canRunAgent,
    agentRunTitle,
    codexAgentIssue,
    readinessItems: agentReadinessItems,
  } = useAgentNodeReadiness({
    node,
    isAgent,
    isCodexAgent,
    codexAuthReady,
    isIndependentCodexAgent,
    selectedTextProviderReady,
    selectedTextProviderIssue,
    selectedTextProvider,
    selectedTextOption,
    selectedTextModel,
    agentModel,
    agentReasoningEffort,
    agentSpeed,
    agentFastModeSupported,
    agentCodexAuthMode,
    agentCodexQuotaLabel,
    knowledgeRecordCount,
    knowledgeVectorStatus,
  });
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
  const {
    canCopyMetaInstructionBranches,
    canRerunMetaInstructionBranches,
    patchMetaInstructionImageSettings,
    selectMetaInstructionImageModel,
    selectMetaInstructionImageProvider,
    copyMetaInstructionBranch,
    copyAllMetaInstructionBranches,
    handleMetaInstructionRunClick,
    handleMetaInstructionRerun,
  } = useMetaInstructionNodeActions({
    node,
    config,
    textConfig,
    imageProviders,
    selectedTextProviderId: selectedTextProvider?.id,
    selectedTextModel,
    selectedMetaAspectRatio,
    selectedMetaImageSize,
    selectedMetaBranchCount,
    selectedMetaImageProvider,
    selectedMetaImageModel,
    branches: metaInstructionBranches,
    isMetaInstruction,
    isMetaInstructionBusy,
    canRunMetaInstruction,
    metaInstructionLabel,
    hasEffectiveMetaInstructionSource,
    selectedTextProviderIssue,
    imageConcurrency: META_INSTRUCTION_IMAGE_CONCURRENCY,
    onPatch,
    onRerunMetaInstructionBranches,
    onImageModelMenuOpenChange: setImageModelMenuOpen,
    pushToast,
    onGenerate,
  });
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

  const {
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
  } = useCanvasNodeActionHandlers({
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
    modeLabels: generationModeLabels,
    setTextModelMenuOpen,
    setImageModelMenuOpen,
    setVideoModelMenuOpen,
    setSelectedAgentTemplateId,
    onClearReferenceInputs,
    onPatch,
    onGenerate,
    pushToast,
  });

  const {
    syncImagePreviewAspectRatio,
    handleImagePreviewToolbarAction,
  } = useImagePreviewNodeActions({
    node,
    isImagePreview,
    inputPreviewAssetIds,
    nodePreviewAssetIds,
    onPatch,
    onOpenImageEdit,
    onDownloadImage,
    onNextPhase: pushNextPhaseToast,
    pushToast,
  });

  const nodeView = nodePluginView.view;
  const inlineTextModelPicker = (
    <TextModelPicker
      selectedModel={selectedTextModel}
      selectedProviderType={selectedTextProvider?.providerType}
      providers={textProviders}
      open={textModelMenuOpen}
      onOpenChange={setTextModelMenuOpen}
      onSelect={selectTextModel}
      className="inline-text-model-picker"
    />
  );
  const inlineVideoModelPicker = (
    <VideoModelPicker
      selectedModel={selectedVideoModel}
      selectedProviderId={selectedVideoProvider?.id}
      options={videoModelOptions}
      open={videoModelMenuOpen}
      onOpenChange={setVideoModelMenuOpen}
      onSelect={selectVideoModel}
      className="inline-video-model-picker"
    />
  );
  const nodeViewTitleActions = nodeView?.renderTitleActions?.({
    node,
    onStopPointerDown: stopNodeInput,
    onCopyText: copyNodeText,
    onFocusText: focusNodeText,
    onDownloadText: downloadNodeText,
  });
  const nodeViewFloatingToolbar = lightweightImageDragRendering ? undefined : nodeView?.renderFloatingToolbar?.({
    node,
    selected,
    isDragging,
    slots: {
      renderImagePreviewToolbar: () => (
        !imagePreviewCollapsed ? (
          <ImagePreviewNodeToolbar
            onAction={handleImagePreviewToolbarAction}
            onAnnotate={onStartAnnotation ? () => onStartAnnotation(node) : undefined}
            onMoveScale={onStartMoveScale ? () => onStartMoveScale(node) : undefined}
            activeTool={imageToolMode}
          />
        ) : null
      ),
    },
  });
  const {
    renderAgentControls,
    renderGeneratorControls,
  } = createCanvasNodeControlSlots({
    currentProjectId,
    node,
    config,
    isGenerator,
    modeLabels: generationModeLabels,
    hasReferenceInput,
    referenceAssetIds,
    inputSummary,
    inputTextSources,
    textProviders,
    selectedTextModel,
    selectedTextProvider,
    fallbackTextModel: textConfig.model,
    textModelMenuOpen,
    imageModelMenuOpen,
    isCodexImageNode,
    codexImageBackend,
    selectedCodexOpenAIProviderLabel: selectedCodexOpenAIProvider?.label,
    selectedModel,
    selectedProviderId: selectedProvider?.id,
    imageModelOptions,
    selectedVideoModel,
    selectedVideoProviderId: selectedVideoProvider?.id,
    videoModelOptions,
    videoModelMenuOpen,
    selectedDisplayAspectRatio,
    selectedAspectRatioIcon,
    visibleAspectRatios,
    showImageSizeSelect,
    selectedApiImageSize,
    selectedTargetImageDimensionsLabel,
    imageSizeOptions: usesGptImageApiPresets ? codexApiImageSizes : imageSizes,
    creditEstimate,
    canGenerate,
    generateTitle,
    imagePreviewHidden,
    imagePreviewCollapsed,
    isCodexAgent,
    agentEngine,
    agentModel,
    agentReasoningEffort,
    agentSpeed,
    agentCodexAuthMode,
    agentCodexQuotaLabel,
    agentCodexBaseUrl,
    agentFastModeSupported,
    codexAuthReady,
    canRunAgent,
    agentRunTitle,
    agentReadinessItems,
    knowledgeRecordCount,
    selectedAgentTemplateId,
    onPatch,
    onTextToImage: switchToTextToImageMode,
    onReferenceMode: switchToReferenceMode,
    onNextPhase: pushNextPhaseToast,
    onStopPointerDown: stopNodeInput,
    onGeneratorModeChange: handleGeneratorModeChange,
    onTextModelMenuOpenChange: setTextModelMenuOpen,
    onSelectTextModel: selectTextModel,
    onCodexBackendChange: handleCodexBackendChange,
    onImageModelMenuOpenChange: setImageModelMenuOpen,
    onSelectImageModel: selectImageModel,
    onVideoModelMenuOpenChange: setVideoModelMenuOpen,
    onSelectVideoModel: selectVideoModel,
    onAspectRatioChange: patchImageAspectRatio,
    onPatchConfig: patchConfig,
    onGenerateClick: handleGenerateClick,
    onOpenImagePreview,
    onRunAgent: handleAgentRunClick,
    onPatchAgentConfig: patchAgentConfig,
    onPatchAgentCodexAuthMode: patchAgentCodexAuthMode,
    onApplyAgentTemplate: applyAgentTemplate,
    onApplyKnowledgeTestPrompt: applyAgentKnowledgeTestPrompt,
    onCreateCodexImageWorkflow,
  });
  const nodeViewSelectedControls = lightweightImageDragRendering ? undefined : nodeView?.renderSelectedControls?.({
    node,
    metaLabel: meta.label,
    config,
    videoModelPicker: inlineVideoModelPicker,
    promptEditorRef: textAreaRef,
    textModelPicker: inlineTextModelPicker,
    inlineTextLoading,
    nodeRunning: isNodeRunning(node.status),
    canRunNode: node.type === 'video' ? canRunVideoNode : canGenerate,
    runNodeTitle: node.type === 'video' ? videoNodeGenerateTitle : generateTitle,
    canInlineGenerate,
    onPatch,
    onPatchConfig: patchConfig,
    onStopPointerDown: stopNodeInput,
    onRunNode: () => onGenerate(node),
    onRunInlineText: runInlineTextNode,
    onNextPhase: pushNextPhaseToast,
    slots: {
      renderAgentControls,
      renderGeneratorControls,
    },
  });
  const nodeStatusClass = canvasStatusClass(node.status);
  const nodeStatusLabel = canvasStatusLabel(node.status);
  const mediaShellClassName = [
    'node-media-shell',
    isMetaInstruction ? 'ecommerce-poster-media' : '',
    isAgent ? 'agent-node-media' : '',
  ].filter(Boolean).join(' ');
  const floatingToolbar = nodeViewFloatingToolbar ?? (
      isImagePreview && selected && !isDragging && !imagePreviewCollapsed ? (
        <ImagePreviewNodeToolbar
          onAction={handleImagePreviewToolbarAction}
          onAnnotate={onStartAnnotation ? () => onStartAnnotation(node) : undefined}
          onMoveScale={onStartMoveScale ? () => onStartMoveScale(node) : undefined}
          activeTool={imageToolMode}
        />
      ) : null
    );
  const connectionHandles = annotationFocus
    ? null
    : (
      <NodeConnectionHandles
        node={node}
        selected={selected}
        onConnectStart={onConnectStart}
        hideLeftHandle={showReferenceInputRail}
      />
    );
  const renderConnectionHandlesInsideCard = !annotationFocus && !isImagePreview && !isResult;
  const mediaChildren = (
    <>
      <NodePreviewStage
        node={node}
        meta={meta}
        isResult={isResult}
        isGenerator={isGenerator}
        inputPreviewAssetIds={inputPreviewAssetIds}
        inputPreviewSourceState={inputPreviewSourceState}
        onOpenImagePreview={onOpenImagePreview}
        onDownloadImage={onDownloadImage}
        onImageAspectRatio={isImagePreview ? syncImagePreviewAspectRatio : undefined}
        onPatch={onPatch}
        selected={selected}
        isDragging={lightweightImageDragRendering}
        textEditorRef={textOutputRef}
        metaInstructionImageConcurrency={META_INSTRUCTION_IMAGE_CONCURRENCY}
      />
      {showReferenceInputRail && !compactImageSurface ? (
        <DraggableReferenceInputRail
          node={node}
          slots={referenceInputSlots}
          onConnectStart={onConnectStart}
          onReorderSlots={onReorderReferenceInputSlots}
        />
      ) : null}
      {renderConnectionHandlesInsideCard ? connectionHandles : null}
    </>
  );
  const metaInstructionControls = isMetaInstruction ? (
    <MetaInstructionControls
      node={node}
      imageConcurrency={META_INSTRUCTION_IMAGE_CONCURRENCY}
      imageSizeOptions={imageSizes}
      countOptions={metaInstructionCountOptions}
      fixedAspectRatios={fixedAspectRatios}
      imageSources={metaImageSourceOptions}
      selectedImageProvider={selectedMetaImageProvider}
      selectedImageModel={selectedMetaImageModel}
      imageModelOptions={metaImageModelPickerOptions}
      imageModelMenuOpen={imageModelMenuOpen}
      selectedAspectRatio={selectedMetaAspectRatio}
      selectedAspectRatioIcon={selectedMetaAspectRatioIcon}
      selectedImageSize={selectedMetaImageSize}
      targetDimensionsLabel={selectedMetaTargetDimensionsLabel}
      compactDimensionsLabel={selectedMetaCompactDimensionsLabel}
      branchCount={selectedMetaBranchCount}
      branches={metaInstructionBranches}
      failedBranches={failedMetaInstructionBranches}
      runningBranchCount={runningMetaInstructionBranchCount}
      queuedBranchCount={queuedMetaInstructionBranchCount}
      modelInfo={metaInstructionModelInfo}
      canRun={canRunMetaInstruction}
      runTitle={selectedTextProviderIssue}
      label={metaInstructionLabel}
      canCopyBranches={canCopyMetaInstructionBranches}
      canRerunBranches={canRerunMetaInstructionBranches}
      lightweight={lightweightCanvasRendering}
      onStopPointerDown={stopNodeInput}
      onImageModelMenuOpenChange={setImageModelMenuOpen}
      onSelectImageModel={selectMetaInstructionImageModel}
      onSelectImageProvider={selectMetaInstructionImageProvider}
      onPatchImageSettings={patchMetaInstructionImageSettings}
      onRun={handleMetaInstructionRunClick}
      onCopyAllBranches={() => void copyAllMetaInstructionBranches()}
      onCopyBranch={(branch) => void copyMetaInstructionBranch(branch)}
      onRerunBranches={handleMetaInstructionRerun}
      onOpenImagePreview={onOpenImagePreview}
    />
  ) : null;
  const selectedControls = (
    <CanvasNodeSelectedControls
      node={node}
      nodeViewSelectedControls={nodeViewSelectedControls}
      generatorControls={isGenerator && config ? renderGeneratorControls() : null}
      metaInstructionControls={metaInstructionControls}
      agentControls={isAgent && !nodeViewSelectedControls ? renderAgentControls() : null}
      promptEditorRef={textAreaRef}
      promptPlaceholder={`${meta.label} 节点内容...`}
      isResult={isResult}
      isGenerator={isGenerator}
      isMetaInstruction={isMetaInstruction}
      isAgent={isAgent}
      isInlineTextNode={isInlineTextNode}
      fallbackNote={(
        <span className="free-node-note">当前节点可编排、可连接占位；真实生成能力将在后续阶段接入。</span>
      )}
      onPatch={onPatch}
      onStopPointerDown={stopNodeInput}
      onNextPhase={pushNextPhaseToast}
    />
  );

  return (
    <CanvasNodeCardShell
      node={node}
      nodeRef={nodeGlowRef}
      nodePluginManifest={nodePluginManifest}
      className={className}
      style={nodeStyle}
      hasConnectTarget={hasInputPorts(node)}
      imagePreviewCollapsed={imagePreviewCollapsed}
      compactImageSurface={compactImageSurface}
      annotationFocus={annotationFocus}
      showSelectedControls={selected && !annotationFocus && !isImagePreview && !lightweightImageDragRendering}
      mediaShellStyle={mediaShellStyle}
      mediaShellClassName={mediaShellClassName}
      headerClassName={isMetaInstruction ? 'ecommerce-poster-header' : undefined}
      meta={meta}
      titleActions={nodeViewTitleActions}
      floatingToolbar={floatingToolbar}
      selectedControls={selectedControls}
      statusClass={nodeStatusClass}
      statusLabel={nodeStatusLabel}
      stageTag={isAgentPending ? '下一阶段' : undefined}
      mediaChildren={mediaChildren}
      onPointerDown={onPointerDown}
      onWheel={stopNodeWheel}
      onSelect={onSelect}
      onDelete={onDelete}
      onPatchTitle={(title) => onPatch(node.id, { title })}
      onTitlePointerDown={stopNodeInput}
      onResizeStart={onResizeStart}
    />
  );
}

export const MemoCanvasNode = memo(CanvasNodeCard, areCanvasNodePropsEqual);
