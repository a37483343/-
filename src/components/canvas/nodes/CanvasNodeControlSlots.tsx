import type { MouseEvent, PointerEvent, ReactNode } from 'react';
import type { CodexImageWorkflowResult } from '../../../canvas/codexImageWorkflow';
import type { GeneratorTextInputSource } from '../../../canvas/generatorInputSources';
import { DEFAULT_WORKFLOW_TEMPLATES } from '../../../knowledge/templates/workflowTemplateService';
import { MAX_IMAGE_GENERATION_COUNT } from '../../../services/imageGeneration';
import type { ImageGenerationSize, ProviderConfig, ProviderType } from '../../../services/llm';
import type { TextModelOption } from '../../../services/llm/textModels';
import type {
  CanvasAgentConfig,
  CanvasAgentEngine,
  CanvasCodexAuthMode,
  CanvasCodexReasoningEffort,
  CanvasCodexSpeed,
  CanvasGenerationConfig,
  CanvasNodeData,
} from '../../../types';
import { isNodeRunning } from '../../../canvas/features/execution/nodeRunState';
import type { AgentReadinessItem } from '../agent/AgentReadinessStrip';
import { CanvasNodeAgentControls } from './CanvasNodeAgentControls';
import type { CanvasNodePatchHandler } from './views/types';
import { GeneratorControls } from './views/image/GeneratorControls';
import type { ImageModelOption, VideoModelOption } from './shared/providerModelOptions';

const imageGenerationCountOptions = [1, 2, 3, 4, 8, 12, 16, MAX_IMAGE_GENERATION_COUNT] as const;

export const DEFAULT_AGENT_TEMPLATE_ID = DEFAULT_WORKFLOW_TEMPLATES[0]?.id ?? '';

interface CanvasNodeControlSlotsContext {
  currentProjectId?: string;
  node: CanvasNodeData;
  config?: CanvasNodeData['generationConfig'];
  isGenerator: boolean;
  modeLabels: Record<CanvasGenerationConfig['mode'], string>;
  hasReferenceInput: boolean;
  referenceAssetIds?: string[];
  inputSummary?: { images: number; texts: number };
  inputTextSources?: GeneratorTextInputSource[];
  textProviders: ProviderConfig[];
  selectedTextModel: string;
  selectedTextProvider?: ProviderConfig;
  fallbackTextModel: string;
  textModelMenuOpen: boolean;
  imageModelMenuOpen: boolean;
  videoModelMenuOpen: boolean;
  isCodexImageNode: boolean;
  codexImageBackend: NonNullable<CanvasGenerationConfig['codexImageBackend']>;
  selectedCodexOpenAIProviderLabel?: string;
  selectedModel: string;
  selectedProviderId?: string;
  imageModelOptions: ImageModelOption[];
  selectedVideoModel: string;
  selectedVideoProviderId?: string;
  videoModelOptions: VideoModelOption[];
  selectedDisplayAspectRatio: CanvasGenerationConfig['aspectRatio'];
  selectedAspectRatioIcon: { className: string; label: string };
  visibleAspectRatios: readonly CanvasGenerationConfig['aspectRatio'][];
  showImageSizeSelect: boolean;
  selectedApiImageSize: ImageGenerationSize;
  selectedTargetImageDimensionsLabel: string;
  imageSizeOptions: readonly ImageGenerationSize[];
  creditEstimate: number;
  canGenerate: boolean;
  generateTitle: string;
  imagePreviewHidden: boolean;
  imagePreviewCollapsed: boolean;
  isCodexAgent: boolean;
  agentEngine: CanvasAgentEngine;
  agentModel: string;
  agentReasoningEffort: CanvasCodexReasoningEffort;
  agentSpeed: CanvasCodexSpeed;
  agentCodexAuthMode: CanvasCodexAuthMode;
  agentCodexQuotaLabel: string;
  agentCodexBaseUrl: string;
  agentFastModeSupported: boolean;
  codexAuthReady: boolean;
  canRunAgent: boolean;
  agentRunTitle: string;
  agentReadinessItems: AgentReadinessItem[];
  knowledgeRecordCount: number;
  selectedAgentTemplateId: string;
  onPatch: CanvasNodePatchHandler;
  onTextToImage: () => void;
  onReferenceMode: () => void;
  onNextPhase: (label: string) => void;
  onStopPointerDown: (event: PointerEvent<HTMLElement>) => void;
  onGeneratorModeChange: (mode: CanvasGenerationConfig['mode']) => void;
  onTextModelMenuOpenChange: (open: boolean) => void;
  onSelectTextModel: (option: TextModelOption) => void;
  onCodexBackendChange: (backend: NonNullable<CanvasGenerationConfig['codexImageBackend']>) => void;
  onImageModelMenuOpenChange: (open: boolean) => void;
  onSelectImageModel: (option: ImageModelOption) => void;
  onVideoModelMenuOpenChange: (open: boolean) => void;
  onSelectVideoModel: (option: VideoModelOption) => void;
  onAspectRatioChange: (aspectRatio: CanvasGenerationConfig['aspectRatio']) => void;
  onPatchConfig: (patch: Partial<NonNullable<CanvasNodeData['generationConfig']>>) => void;
  onGenerateClick: (event: MouseEvent<HTMLButtonElement>) => void;
  onOpenImagePreview: (assetId: string, title: string) => void;
  onSelectWorkflowStep?: (stepIndex: number) => void;
  onRunAgent: () => void;
  onPatchAgentConfig: (patch: CanvasAgentConfig) => void;
  onPatchAgentCodexAuthMode: (codexAuthMode?: CanvasCodexAuthMode) => void;
  onApplyAgentTemplate: (templateId: string) => void;
  onApplyKnowledgeTestPrompt: () => void;
  onCreateCodexImageWorkflow?: (content: string) => Promise<CodexImageWorkflowResult>;
}

export interface CanvasNodeControlSlots {
  renderAgentControls: () => ReactNode;
  renderGeneratorControls: () => ReactNode;
}

export function createCanvasNodeControlSlots(context: CanvasNodeControlSlotsContext): CanvasNodeControlSlots {
  const renderAgentControls = () => (
    <CanvasNodeAgentControls
      projectId={context.currentProjectId ?? 'default'}
      node={context.node}
      isCodexAgent={context.isCodexAgent}
      agentEngine={context.agentEngine}
      agentModel={context.agentModel}
      selectedTextModel={context.selectedTextModel}
      selectedTextProvider={context.selectedTextProvider}
      fallbackTextModel={context.fallbackTextModel}
      agentReasoningEffort={context.agentReasoningEffort}
      agentSpeed={context.agentSpeed}
      agentCodexAuthMode={context.agentCodexAuthMode}
      agentCodexQuotaLabel={context.agentCodexQuotaLabel}
      agentCodexBaseUrl={context.agentCodexBaseUrl}
      agentFastModeSupported={context.agentFastModeSupported}
      codexAuthReady={context.codexAuthReady}
      canRunAgent={context.canRunAgent}
      agentRunTitle={context.agentRunTitle}
      readinessItems={context.agentReadinessItems}
      knowledgeRecordCount={context.knowledgeRecordCount}
      inputSummary={context.inputSummary}
      selectedTemplateId={context.selectedAgentTemplateId}
      templates={DEFAULT_WORKFLOW_TEMPLATES}
      textProviders={context.textProviders}
      textModelMenuOpen={context.textModelMenuOpen}
      onTextModelMenuOpenChange={context.onTextModelMenuOpenChange}
      onSelectTextModel={context.onSelectTextModel}
      onRunAgent={context.onRunAgent}
      onPatchNode={context.onPatch}
      onPatchAgentConfig={context.onPatchAgentConfig}
      onPatchAgentCodexAuthMode={context.onPatchAgentCodexAuthMode}
      onApplyAgentTemplate={context.onApplyAgentTemplate}
      onApplyKnowledgeTestPrompt={context.onApplyKnowledgeTestPrompt}
      onCreateCodexImageWorkflow={context.onCreateCodexImageWorkflow}
    />
  );

  const renderGeneratorControls = () => {
    if (!context.isGenerator || !context.config) {
      return null;
    }

    const codexBackendTitle = context.codexImageBackend === 'openai-image-api'
      ? `GPT Image 2 API / ${context.selectedCodexOpenAIProviderLabel ?? '未配置 OpenAI Image Provider'} / 消耗 OpenAI API 额度`
      : 'Codex 原生出图，真实像素由 Codex 返回决定';

    return (
      <GeneratorControls
        state={{
          node: context.node,
          config: context.config,
          modeLabels: context.modeLabels,
          hasReferenceInput: context.hasReferenceInput,
          referenceAssetIds: context.referenceAssetIds,
          inputSummary: context.inputSummary,
          inputTextSources: context.inputTextSources,
          textProviders: context.textProviders,
          selectedTextModel: context.selectedTextModel,
          selectedTextProviderType: context.selectedTextProvider?.providerType as ProviderType | undefined,
          textModelMenuOpen: context.textModelMenuOpen,
          isCodexImageNode: context.isCodexImageNode,
          codexImageBackend: context.codexImageBackend,
          codexBackendTitle,
          selectedModel: context.selectedModel,
          selectedProviderId: context.selectedProviderId,
          imageModelOptions: context.imageModelOptions,
          imageModelMenuOpen: context.imageModelMenuOpen,
          selectedVideoModel: context.selectedVideoModel,
          selectedVideoProviderId: context.selectedVideoProviderId,
          videoModelOptions: context.videoModelOptions,
          videoModelMenuOpen: context.videoModelMenuOpen,
          selectedDisplayAspectRatio: context.selectedDisplayAspectRatio,
          selectedAspectRatioIcon: context.selectedAspectRatioIcon,
          visibleAspectRatios: context.visibleAspectRatios,
          showImageSizeSelect: context.showImageSizeSelect,
          selectedApiImageSize: context.selectedApiImageSize,
          targetDimensionsLabel: context.selectedTargetImageDimensionsLabel,
          imageSizeOptions: context.imageSizeOptions,
          countOptions: imageGenerationCountOptions,
          creditEstimate: context.creditEstimate,
          isOpenAIQuota: context.isCodexImageNode && context.codexImageBackend === 'openai-image-api',
          canGenerate: context.canGenerate,
          generateTitle: context.generateTitle,
          running: isNodeRunning(context.node.status),
          imagePreviewHidden: context.imagePreviewHidden,
          imagePreviewCollapsed: context.imagePreviewCollapsed,
        }}
        actions={{
          onPatch: context.onPatch,
          onTextToImage: context.onTextToImage,
          onReferenceMode: context.onReferenceMode,
          onNextPhase: context.onNextPhase,
          onStopPointerDown: context.onStopPointerDown,
          onModeChange: context.onGeneratorModeChange,
          onTextModelMenuOpenChange: context.onTextModelMenuOpenChange,
          onSelectTextModel: context.onSelectTextModel,
          onCodexBackendChange: context.onCodexBackendChange,
          onImageModelMenuOpenChange: context.onImageModelMenuOpenChange,
          onSelectImageModel: context.onSelectImageModel,
          onVideoModelMenuOpenChange: context.onVideoModelMenuOpenChange,
          onSelectVideoModel: context.onSelectVideoModel,
          onAspectRatioChange: context.onAspectRatioChange,
          onImageSizeChange: (imageSize) => context.onPatchConfig({
            imageSize,
            targetDimensions: undefined,
          }),
          onCountChange: (count) => context.onPatchConfig({ count }),
          onGenerateClick: context.onGenerateClick,
          onOpenImagePreview: context.onOpenImagePreview,
          onSelectWorkflowStep: context.onSelectWorkflowStep,
        }}
      />
    );
  };

  return {
    renderAgentControls,
    renderGeneratorControls,
  };
}
