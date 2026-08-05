import type { PointerEvent } from 'react';
import { memo, useRef, useState } from 'react';
import type { CodexImageWorkflowResult } from '../../canvas/codexImageWorkflow';
import type { CanvasReferenceMentionCandidate } from '../../canvas/referenceMentions';
import {
  isMetaInstructionNodeType,
  metaInstructionNodeShortLabel,
} from '../../canvas/metaInstructionKinds';
import type { KnowledgeVectorIndexStatus } from '../../knowledge/retrieval/knowledgeRetrieval';
import type { ProviderConfig } from '../../services/llm';
import { usePointerGlow } from '../../hooks/usePointerGlow';
import { useToastStore } from '../../store/toastStore';
import {
  useCanvasDataStore,
  type CanvasDataState,
} from '../../stores/canvasDataStore';
import type {
  CanvasEdgeHandle,
  CanvasGenerationHistoryItem,
  CanvasImagePreviewSourceState,
  CanvasNodeData,
  ImageProviderConfig,
  VideoProviderConfig,
} from '../../types';
import { useCanvasRasterImageLayerEnabled } from '../../canvas/image-layer/rasterImageLayerContext';
import { useCanvasRenderDiagnostics } from '../../canvas/hooks/useCanvasRenderDiagnostics';
import { canvasStatusClass } from '../../canvas/render/canvasNodeStatus';
import { PORTS } from '../../canvas/nodes/ports';
import type { ReferenceInputSlot } from '../../canvas/referenceInputSlots';
import type { GeneratorTextInputSource } from '../../canvas/generatorInputSources';
import { selectCanvasIsPanning, useCanvasInteractionModeStore } from '../../stores/canvasInteractionModeStore';
import {
  isImagePreviewCollapsed,
  isImagePreviewHidden,
  previewAssetIdsForNode,
} from '../../canvas/features/image-preview/imagePreviewState';
import { isModelCallNode } from '../../canvas/features/execution/nodeRunState';
import { useGenerationReviewSelection } from '../../canvas/features/generation-review/useGenerationReviewSelection';
import {
  ImagePreviewNodeToolbar,
  type ImagePreviewToolbarActiveTool,
} from './nodes/image-preview/ImagePreviewNodeToolbar';
import type { ImageGridSplitSpec } from '../../canvas/features/image-preview/imageGridSplit';
import {
  type NodeResizeHandle as ResizeHandle,
} from './nodes/shared';
import { ApiCanvasNodeCard } from './nodes/api/ApiCanvasNodeCard';
import { CanvasNodeCardBody } from './nodes/CanvasNodeCardBody';
import { CanvasNodeMediaContent } from './nodes/CanvasNodeMediaContent';
import {
  createCanvasNodeControlSlots,
  DEFAULT_AGENT_TEMPLATE_ID,
} from './nodes/CanvasNodeControlSlots';
import { CanvasNodeSelectedControls } from './nodes/CanvasNodeSelectedControls';
import { getCanvasNodePluginView } from './nodes/views';
import { TextModelPicker, VideoModelPicker } from './nodes/views/image/GeneratorModelPickers';
import { GenerationReviewToolbar } from './nodes/views/image/GenerationReviewToolbar';
import { CanvasNodeMetaInstructionSection } from './nodes/CanvasNodeMetaInstructionSection';
import {
  buildCanvasNodeFrameViewModel,
  buildCanvasNodeSurfaceViewModel,
} from './nodes/hooks/canvasNodeCardViewModel';
import { useCanvasNodeTextActions } from './nodes/hooks/useCanvasNodeTextActions';
import { useCanvasNodeProviderModel } from './nodes/hooks/useCanvasNodeProviderModel';
import { useAgentNodeReadiness } from './nodes/hooks/useAgentNodeReadiness';
import { useMetaInstructionNodeActions } from './nodes/hooks/useMetaInstructionNodeActions';
import { useImagePreviewNodeActions } from './nodes/hooks/useImagePreviewNodeActions';
import { useCanvasNodeActionHandlers } from './nodes/hooks/useCanvasNodeActionHandlers';
import { buildCanvasNodeRuntimeViewModel } from './nodes/hooks/useCanvasNodeRuntimeViewModel';
import { useCanvasNodePluginSlots } from './nodes/hooks/useCanvasNodePluginSlots';
import { useCanvasNodeAgentRuntime } from './nodes/hooks/useCanvasNodeAgentRuntime';
import {
  canvasNodeTypeMeta,
  canvasStatusLabel,
  hasInputPorts,
  isResultNode,
} from './nodes/shared/canvasNodeCardMeta';
import { GenerationNodeHeaderActions } from './nodes/shared';
import { areCanvasNodePropsEqual } from './nodes/shared/canvasNodeCardEquality';
import {
  META_INSTRUCTION_IMAGE_CONCURRENCY,
  codexApiImageSizes,
  generationModeLabels,
  imageSizes,
  stopNodeInput,
  stopNodeWheel,
} from './nodes/canvasNodeCardConstants';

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
  onFocusNode?: (node: CanvasNodeData) => void;
  onCreateCodexImageWorkflow?: (content: string) => Promise<CodexImageWorkflowResult>;
  onRerunMetaInstructionBranches?: (node: CanvasNodeData, branchIds?: string[]) => void;
  onOpenImagePreview: (assetId: string, title: string) => void;
  onDownloadImage: (assetId: string, title: string) => void;
  onOpenImageEdit: (node: CanvasNodeData) => void;
  onOpenMultiAngle: (node: CanvasNodeData) => void;
  onOpenSmartLayer: (node: CanvasNodeData) => void;
  onSplitImageGrid?: (node: CanvasNodeData, spec: ImageGridSplitSpec) => void | Promise<void>;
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
  resultReviewOpen?: boolean;
  onResultReviewOpenChange?: (nodeId: string, open: boolean) => void;
  onUseHistoryAsReference?: (node: CanvasNodeData, item: CanvasGenerationHistoryItem) => void | Promise<void>;
  onCreateBranchFromHistory?: (node: CanvasNodeData, item: CanvasGenerationHistoryItem) => void | Promise<void>;
  onSetHistoryOutput?: (node: CanvasNodeData, item: CanvasGenerationHistoryItem) => void | Promise<void>;
  referenceMentionCandidates?: CanvasReferenceMentionCandidate[];
  inputPreviewAssetIds?: string[];
  inputPreviewSourceState?: CanvasImagePreviewSourceState;
  referenceInputSlots?: ReferenceInputSlot[];
}

function selectImagePreviewSourceNode(
  node: CanvasNodeData,
  sourceNodeId?: string,
) {
  return (state: CanvasDataState) => {
    if (sourceNodeId) {
      return state.nodesById[sourceNodeId];
    }

    const template = node.workflowTemplate;
    if (template?.kind !== 'video-reference' || template.stepIndex !== 3) {
      return undefined;
    }

    const sourceEdge = state.edges.find((edge) => (
      edge.toNodeId === node.id &&
      (edge.toPortId === PORTS.imageIn || edge.type === 'result')
    ));
    if (sourceEdge) {
      return state.nodesById[sourceEdge.fromNodeId];
    }

    return state.nodes.find((candidate) => (
      candidate.workflowTemplate?.id === template.id &&
      candidate.workflowTemplate?.kind === template.kind &&
      candidate.workflowTemplate?.stepIndex === 2
    ));
  };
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
  onFocusNode,
  onCreateCodexImageWorkflow,
  onRerunMetaInstructionBranches,
  onOpenImagePreview,
  onDownloadImage,
  onOpenImageEdit,
  onOpenMultiAngle,
  onOpenSmartLayer,
  onSplitImageGrid,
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
  resultReviewOpen,
  onResultReviewOpenChange,
  onUseHistoryAsReference,
  onCreateBranchFromHistory,
  onSetHistoryOutput,
  referenceMentionCandidates,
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
  const textOutputRef = useRef<HTMLTextAreaElement | null>(null);
  const [textModelMenuOpen, setTextModelMenuOpen] = useState(false);
  const [imageModelMenuOpen, setImageModelMenuOpen] = useState(false);
  const [videoModelMenuOpen, setVideoModelMenuOpen] = useState(false);
  const [selectedAgentTemplateId, setSelectedAgentTemplateId] = useState(DEFAULT_AGENT_TEMPLATE_ID);
  const rasterImageLayerEnabled = useCanvasRasterImageLayerEnabled();
  const nodePluginView = getCanvasNodePluginView(node.type);
  const nodePluginManifest = nodePluginView.manifest;
  const isAgent = node.type === 'agent';
  const isMetaInstruction = isMetaInstructionNodeType(node.type);
  const metaInstructionLabel = metaInstructionNodeShortLabel(node.type);
  const isInlineTextNode = node.type === 'text' || node.type === 'prompt';
  const lightweightCanvasRendering = useCanvasInteractionModeStore((state) => (
    isMetaInstruction ? selectCanvasIsPanning(state) : false
  ));
  const resultReviewSelection = useGenerationReviewSelection(node);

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
  const previewSourceNode = useCanvasDataStore(selectImagePreviewSourceNode(node, inputPreviewSourceState?.sourceNodeId));
  const rerunPreviewSource = previewSourceNode ? () => onGenerate(previewSourceNode) : undefined;
  const {
    isImagePreview,
    lightweightImageDragRendering,
    lightweightImageNode,
    imageSurfaceHasVisual,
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
  const imageSurfaceHasEffectiveAsset = imageSurfaceHasVisual || Boolean(inputPreviewAssetIds?.length);
  const showImageSurfaceToolbar = isImageSurfaceNode &&
    imageSurfaceHasEffectiveAsset &&
    selected &&
    !isDragging &&
    !annotationFocus;
  const showReferenceInputRail = selected &&
    ((isGenerator && config?.mode === 'image') || node.type === 'video') &&
    !annotationFocus;
  const {
    textConfig,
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
  const {
    currentProjectId,
    globalCodexModel,
    agentEngine,
    agentReasoningEffort,
    agentSpeed,
    isCodexAgent,
    agentCodexAuthMode,
    agentCodexBaseUrl,
    agentCodexQuotaLabel,
    isIndependentCodexAgent,
    codexAuthReady,
    agentModel,
    agentFastModeSupported,
  } = useCanvasNodeAgentRuntime(node, textConfig.model, isAgent);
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
  });
  const {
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
  } = buildCanvasNodeRuntimeViewModel({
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
  });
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

  const { handleImagePreviewToolbarAction } = useImagePreviewNodeActions({
    node,
    canUseImagePreviewActions: isImageSurfaceNode && imageSurfaceHasEffectiveAsset,
    inputPreviewAssetIds,
    nodePreviewAssetIds,
    onOpenImageEdit,
    onOpenMultiAngle,
    onOpenSmartLayer,
    onDownloadImage,
    onSplitImageGrid,
    onNextPhase: pushNextPhaseToast,
    pushToast,
  });

  const nodeView = nodePluginView.view;
  const renderImagePreviewToolbar = () => (
    <ImagePreviewNodeToolbar
      onAction={handleImagePreviewToolbarAction}
      onRerunSource={rerunPreviewSource}
      onAnnotate={onStartAnnotation ? () => onStartAnnotation(node) : undefined}
      onMoveScale={onStartMoveScale ? () => onStartMoveScale(node) : undefined}
      activeTool={imageToolMode}
    />
  );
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
  const workflowTemplate = node.workflowTemplate;
  const handleSelectWorkflowStep = workflowTemplate ? (stepIndex: number) => {
    const targetNode = useCanvasDataStore.getState().nodes.find((candidate) => (
      candidate.workflowTemplate?.id === workflowTemplate.id &&
      candidate.workflowTemplate?.kind === workflowTemplate.kind &&
      candidate.workflowTemplate?.stepIndex === stepIndex
    ));
    if (targetNode) {
      onSelect(targetNode.id, false);
      onFocusNode?.(targetNode);
    }
  } : undefined;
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
    onSelectWorkflowStep: handleSelectWorkflowStep,
    onRunAgent: handleAgentRunClick,
    onPatchAgentConfig: patchAgentConfig,
    onPatchAgentCodexAuthMode: patchAgentCodexAuthMode,
    onApplyAgentTemplate: applyAgentTemplate,
    onApplyKnowledgeTestPrompt: applyAgentKnowledgeTestPrompt,
    onCreateCodexImageWorkflow,
  });
  const {
    titleActions: nodeViewTitleActions,
    floatingToolbar: nodeViewFloatingToolbar,
    selectedControls: nodeViewSelectedControls,
  } = useCanvasNodePluginSlots({
    nodeView,
    node,
    selected,
    isDragging,
    lightweightImageDragRendering,
    metaLabel: meta.label,
    config,
    videoModelPicker: inlineVideoModelPicker,
    promptEditorRef: textAreaRef,
    referenceMentionCandidates,
    textModelPicker: inlineTextModelPicker,
    inlineTextLoading,
    canRunNode: node.type === 'video'
      ? canRunVideoNode
      : canGenerate,
    runNodeTitle: node.type === 'video'
      ? videoNodeGenerateTitle
      : generateTitle,
    canInlineGenerate,
    renderAgentControls,
    renderGeneratorControls,
    renderImagePreviewToolbar,
    onPatch,
    onPatchConfig: patchConfig,
    onStopPointerDown: stopNodeInput,
    onCopyText: copyNodeText,
    onFocusText: focusNodeText,
    onDownloadText: downloadNodeText,
    onRunNode: () => onGenerate(node),
    onRunInlineText: runInlineTextNode,
    onNextPhase: pushNextPhaseToast,
    onOpenImagePreview,
  });
  const nodeStatusClass = canvasStatusClass(node.status);
  const nodeStatusLabel = canvasStatusLabel(node.status);
  const showGenerationNodeHeader = (isGenerator && config?.mode === 'image') || node.type === 'video';
  const generationNodeHeaderActions = showGenerationNodeHeader ? (
    <GenerationNodeHeaderActions
      node={node}
      statusClass={nodeStatusClass}
      statusLabel={nodeStatusLabel}
    />
  ) : null;
  const workflowTemplateStageTag = workflowTemplate
    ? `${workflowTemplate.stepIndex}. ${workflowTemplate.stepLabel}`
    : undefined;
  const workflowTemplateClassName = workflowTemplate
    ? `canvas-node-card--workflow-template canvas-node-card--workflow-${workflowTemplate.kind} canvas-node-card--workflow-step-${workflowTemplate.stepIndex}`
    : undefined;
  const mediaShellClassName = [
    'node-media-shell',
    isMetaInstruction ? 'ecommerce-poster-media' : '',
    isAgent ? 'agent-node-media' : '',
  ].filter(Boolean).join(' ');
  const defaultImagePreviewToolbar = showImageSurfaceToolbar
    ? renderImagePreviewToolbar()
    : null;
  const selectedReviewItem = resultReviewSelection.selectedItem;
  const resultReviewToolbar = resultReviewOpen && selectedReviewItem &&
    onResultReviewOpenChange && onUseHistoryAsReference && onCreateBranchFromHistory && onSetHistoryOutput
    ? (
      <GenerationReviewToolbar
        node={node}
        itemCount={resultReviewSelection.itemCount}
        selectedIndex={resultReviewSelection.selectedIndex}
        selectedItem={selectedReviewItem}
        isCurrentOutput={selectedReviewItem.assetId === node.outputAssetIds?.[0]}
        onSelectRelativeItem={resultReviewSelection.selectRelativeItem}
        onClose={() => onResultReviewOpenChange(node.id, false)}
        onUseAsReference={onUseHistoryAsReference}
        onCreateBranch={onCreateBranchFromHistory}
        onSetOutput={onSetHistoryOutput}
      />
    )
    : null;
  const floatingToolbar = resultReviewToolbar ?? defaultImagePreviewToolbar ?? nodeViewFloatingToolbar;
  const reviewAwareClassName = [
    className,
    resultReviewOpen ? 'is-result-review-open' : '',
  ].filter(Boolean).join(' ');
  const mediaChildren = (
    <CanvasNodeMediaContent
      node={node}
      meta={meta}
      isResult={isResult}
      isGenerator={isGenerator}
      isImagePreview={isImagePreview}
      selected={selected}
      annotationFocus={annotationFocus}
      compactImageSurface={compactImageSurface}
      showReferenceInputRail={showReferenceInputRail}
      lightweightImageDragRendering={lightweightImageDragRendering}
      inputPreviewAssetIds={inputPreviewAssetIds}
      referenceAssetIds={referenceAssetIds}
      inputPreviewSourceState={inputPreviewSourceState}
      textEditorRef={textOutputRef}
      referenceInputSlots={referenceInputSlots}
      metaInstructionImageConcurrency={META_INSTRUCTION_IMAGE_CONCURRENCY}
      onOpenImagePreview={onOpenImagePreview}
      onDownloadImage={onDownloadImage}
      onRerunImagePreviewSource={rerunPreviewSource}
      onEditImagePreview={isImageSurfaceNode && imageSurfaceHasEffectiveAsset ? () => onOpenImageEdit(node) : undefined}
      onSelectWorkflowStep={handleSelectWorkflowStep}
      resultReviewOpen={resultReviewOpen}
      resultReviewSelection={resultReviewSelection}
      onResultReviewOpenChange={onResultReviewOpenChange ? (open) => onResultReviewOpenChange(node.id, open) : undefined}
      onPatch={onPatch}
      onConnectStart={onConnectStart}
      onReorderReferenceInputSlots={onReorderReferenceInputSlots}
    />
  );
  const metaInstructionControls = (
    <CanvasNodeMetaInstructionSection
      visible={isMetaInstruction}
      node={node}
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
  );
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
      workflowInputSummary={inputSummary}
      workflowReferenceAssetIds={referenceAssetIds}
      fallbackNote={(
        <span className="free-node-note">当前节点可编排、可连接占位；真实生成能力将在后续阶段接入。</span>
      )}
      onPatch={onPatch}
      onStopPointerDown={stopNodeInput}
      onNextPhase={pushNextPhaseToast}
      onSelectWorkflowStep={handleSelectWorkflowStep}
    />
  );

  return (
    <CanvasNodeCardBody
      node={node}
      nodeRef={nodeGlowRef}
      nodePluginManifest={nodePluginManifest}
      className={reviewAwareClassName}
      style={nodeStyle}
      hasConnectTarget={hasInputPorts(node)}
      imagePreviewCollapsed={imagePreviewCollapsed}
      compactImageSurface={compactImageSurface}
      annotationFocus={annotationFocus}
      showSelectedControls={
        selected &&
        !annotationFocus &&
        !isImagePreview &&
        !lightweightImageDragRendering
      }
      mediaShellStyle={mediaShellStyle}
      mediaShellClassName={mediaShellClassName}
      headerClassName={isMetaInstruction ? 'ecommerce-poster-header' : undefined}
      meta={meta}
      titleActions={
        nodeViewTitleActions || generationNodeHeaderActions ? (
          <>
            {nodeViewTitleActions}
            {generationNodeHeaderActions}
          </>
        ) : undefined
      }
      floatingToolbar={floatingToolbar}
      selectedControls={selectedControls}
      statusClass={nodeStatusClass}
      statusLabel={nodeStatusLabel}
      stageTag={workflowTemplateStageTag ?? (isAgentPending ? '下一阶段' : undefined)}
      templateClassName={workflowTemplateClassName}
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
