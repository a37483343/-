import type { CodexImageWorkflowResult } from '../../../canvas/codexImageWorkflow';
import type {
  CanvasAgentEngine,
  CanvasCodexAuthMode,
  CanvasCodexReasoningEffort,
  CanvasCodexSpeed,
  CanvasNodeData,
} from '../../../types';
import type { ProviderConfig } from '../../../services/llm';
import type { TextModelOption } from '../../../services/llm/textModels';
import { codexModelLabel } from '../../../codex/codexModels';
import { AgentNodePanel } from '../agent/AgentNodePanel';
import type { AgentReadinessItem } from '../agent/AgentReadinessStrip';
import { textModelLabel } from './shared/providerModelOptions';
import { TextModelPicker } from './views/image/GeneratorModelPickers';

interface CanvasNodeAgentControlsProps {
  projectId?: string;
  node: CanvasNodeData;
  isCodexAgent: boolean;
  agentEngine: CanvasAgentEngine;
  agentModel: string;
  selectedTextModel: string;
  selectedTextProvider?: ProviderConfig;
  fallbackTextModel: string;
  agentReasoningEffort: CanvasCodexReasoningEffort;
  agentSpeed: CanvasCodexSpeed;
  agentCodexAuthMode: CanvasCodexAuthMode;
  agentCodexQuotaLabel: string;
  agentCodexBaseUrl: string;
  agentFastModeSupported: boolean;
  codexAuthReady: boolean;
  canRunAgent: boolean;
  agentRunTitle: string;
  readinessItems: AgentReadinessItem[];
  knowledgeRecordCount: number;
  inputSummary?: { images: number; texts: number };
  selectedTemplateId: string;
  templates: Array<{ id: string; title: string; description: string }>;
  textProviders: ProviderConfig[];
  textModelMenuOpen: boolean;
  onTextModelMenuOpenChange: (open: boolean) => void;
  onSelectTextModel: (option: TextModelOption) => void;
  onRunAgent: () => void;
  onPatchNode: (id: string, patch: Partial<CanvasNodeData>, options?: { persist?: boolean; undo?: boolean }) => void;
  onPatchAgentConfig: (patch: NonNullable<CanvasNodeData['agentConfig']>) => void;
  onPatchAgentCodexAuthMode: (codexAuthMode?: CanvasCodexAuthMode) => void;
  onApplyAgentTemplate: (templateId: string) => void;
  onApplyKnowledgeTestPrompt: () => void;
  onCreateCodexImageWorkflow?: (content: string) => Promise<CodexImageWorkflowResult>;
}

export function CanvasNodeAgentControls({
  projectId,
  node,
  isCodexAgent,
  agentEngine,
  agentModel,
  selectedTextModel,
  selectedTextProvider,
  fallbackTextModel,
  agentReasoningEffort,
  agentSpeed,
  agentCodexAuthMode,
  agentCodexQuotaLabel,
  agentCodexBaseUrl,
  agentFastModeSupported,
  codexAuthReady,
  canRunAgent,
  agentRunTitle,
  readinessItems,
  knowledgeRecordCount,
  inputSummary,
  selectedTemplateId,
  templates,
  textProviders,
  textModelMenuOpen,
  onTextModelMenuOpenChange,
  onSelectTextModel,
  onRunAgent,
  onPatchNode,
  onPatchAgentConfig,
  onPatchAgentCodexAuthMode,
  onApplyAgentTemplate,
  onApplyKnowledgeTestPrompt,
  onCreateCodexImageWorkflow,
}: CanvasNodeAgentControlsProps) {
  const modelLabel = isCodexAgent
    ? codexModelLabel(agentModel)
    : textModelLabel(selectedTextModel || selectedTextProvider?.model || fallbackTextModel);
  const codexAuthDetail = agentCodexAuthMode === 'independent'
    ? codexAuthReady
      ? `${agentCodexQuotaLabel || '独立 API'} / ${agentCodexBaseUrl}`
      : '独立 API 缺少 Base URL 或 Key'
    : '默认走本机 Codex CLI 登录态和额度';

  return (
    <AgentNodePanel
      projectId={projectId}
      node={node}
      engine={agentEngine}
      isCodexAgent={isCodexAgent}
      modelLabel={modelLabel}
      reasoningEffort={agentReasoningEffort}
      speed={agentSpeed}
      codexAuthMode={agentCodexAuthMode}
      nodeCodexAuthMode={node.agentConfig?.codexAuthMode}
      fastModeSupported={agentFastModeSupported}
      codexAuthReady={codexAuthReady}
      codexAuthDetail={codexAuthDetail}
      canRunAgent={canRunAgent}
      agentRunTitle={agentRunTitle}
      readinessItems={readinessItems}
      knowledgeRecordCount={knowledgeRecordCount}
      inputSummary={inputSummary}
      selectedTemplateId={selectedTemplateId}
      templates={templates}
      nativeModelPicker={(
        <TextModelPicker
          selectedModel={selectedTextModel}
          selectedProviderType={selectedTextProvider?.providerType}
          providers={textProviders}
          open={textModelMenuOpen}
          onOpenChange={onTextModelMenuOpenChange}
          onSelect={onSelectTextModel}
          className="inline-text-model-picker"
        />
      )}
      onRunAgent={onRunAgent}
      onPatchNode={onPatchNode}
      onPatchAgentConfig={onPatchAgentConfig}
      onPatchAgentCodexAuthMode={onPatchAgentCodexAuthMode}
      onApplyAgentTemplate={onApplyAgentTemplate}
      onApplyKnowledgeTestPrompt={onApplyKnowledgeTestPrompt}
      onCreateCodexImageWorkflow={onCreateCodexImageWorkflow}
    />
  );
}
