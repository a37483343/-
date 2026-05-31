import { Bot, TerminalSquare } from 'lucide-react';
import { memo, useMemo, useState, type ReactNode, type PointerEvent } from 'react';
import type { CodexImageWorkflowResult } from '../../../canvas/codexImageWorkflow';
import type {
  CanvasAgentEngine,
  CanvasCodexAuthMode,
  CanvasCodexReasoningEffort,
  CanvasCodexSpeed,
  CanvasNodeData,
} from '../../../types';
import { AgentActionBar } from './AgentActionBar';
import { AgentLiveConsole } from './AgentLiveConsole';
import { AgentReadinessStrip, type AgentReadinessItem } from './AgentReadinessStrip';
import { AgentRuntimeBar } from './AgentRuntimeBar';
import { AgentSettingsPopover } from './AgentSettingsPopover';
import { AgentTaskBox } from './AgentTaskBox';
import { useAgentNodeActions } from './useAgentNodeActions';
import { useAgentNodeRuntime } from './useAgentNodeRuntime';

interface AgentTemplateOption {
  id: string;
  title: string;
  description: string;
}

function stopAgentPanelPointer(event: PointerEvent<HTMLElement>) {
  event.stopPropagation();
}

export const AgentNodePanel = memo(function AgentNodePanel({
  projectId,
  node,
  engine,
  isCodexAgent,
  modelLabel,
  reasoningEffort,
  speed,
  codexAuthMode,
  nodeCodexAuthMode,
  fastModeSupported,
  codexAuthReady,
  codexAuthDetail,
  canRunAgent,
  agentRunTitle,
  readinessItems,
  knowledgeRecordCount,
  inputSummary,
  selectedTemplateId,
  templates,
  nativeModelPicker,
  onRunAgent,
  onPatchNode,
  onPatchAgentConfig,
  onPatchAgentCodexAuthMode,
  onApplyAgentTemplate,
  onApplyKnowledgeTestPrompt,
  onCreateCodexImageWorkflow,
}: {
  projectId?: string;
  node: CanvasNodeData;
  engine: CanvasAgentEngine;
  isCodexAgent: boolean;
  modelLabel: string;
  reasoningEffort: CanvasCodexReasoningEffort;
  speed: CanvasCodexSpeed;
  codexAuthMode: CanvasCodexAuthMode;
  nodeCodexAuthMode?: CanvasCodexAuthMode;
  fastModeSupported: boolean;
  codexAuthReady: boolean;
  codexAuthDetail: string;
  canRunAgent: boolean;
  agentRunTitle: string;
  readinessItems: AgentReadinessItem[];
  knowledgeRecordCount: number;
  inputSummary?: { images: number; texts: number };
  selectedTemplateId: string;
  templates: AgentTemplateOption[];
  nativeModelPicker?: ReactNode;
  onRunAgent: () => void;
  onPatchNode: (id: string, patch: Partial<CanvasNodeData>, options?: { persist?: boolean; undo?: boolean }) => void;
  onPatchAgentConfig: (patch: NonNullable<CanvasNodeData['agentConfig']>) => void;
  onPatchAgentCodexAuthMode: (codexAuthMode?: CanvasCodexAuthMode) => void;
  onApplyAgentTemplate: (templateId: string) => void;
  onApplyKnowledgeTestPrompt: () => void;
  onCreateCodexImageWorkflow?: (content: string) => Promise<CodexImageWorkflowResult>;
}) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const runtime = useAgentNodeRuntime(projectId, node, { connectCodexEvents: isCodexAgent });
  const actions = useAgentNodeActions({
    projectId,
    node,
    content: runtime.content,
    onPatchNode,
    onCreateCodexImageWorkflow,
  });
  const contextChips = useMemo(() => [
    inputSummary?.texts ? `${inputSummary.texts}段文本` : '',
    inputSummary?.images ? `${inputSummary.images}张图片` : '',
    knowledgeRecordCount ? `知识库 ${knowledgeRecordCount}` : '画布上下文',
  ].filter(Boolean), [inputSummary?.images, inputSummary?.texts, knowledgeRecordCount]);
  const canStop = isCodexAgent;

  function stopTurn() {
    if (!canStop) {
      return;
    }
    void runtime.interruptCodexTurn(runtime.sessionProjectId);
  }

  return (
    <section
      className={`agent-node-panel ${isCodexAgent ? 'is-codex' : 'is-native'}`}
      onPointerDown={stopAgentPanelPointer}
      onClick={(event) => event.stopPropagation()}
    >
      <header className="agent-node-panel-header">
        <span>
          {isCodexAgent ? <TerminalSquare size={14} /> : <Bot size={14} />}
          {isCodexAgent ? 'Codex Agent' : 'Agent 编排'}
        </span>
        <strong>{runtime.running ? '运行中' : node.status === 'success' ? '已完成' : '就绪'}</strong>
      </header>

      <AgentTaskBox
        node={node}
        contextChips={contextChips}
        onPatchNode={onPatchNode}
      />

      <AgentRuntimeBar
        engine={engine}
        modelLabel={modelLabel}
        reasoningEffort={reasoningEffort}
        speed={speed}
        authMode={codexAuthMode}
        fastModeSupported={fastModeSupported}
        running={runtime.running}
        canStop={canStop}
        canRun={canRunAgent}
        runTitle={agentRunTitle}
        settingsOpen={settingsOpen}
        onRun={onRunAgent}
        onStop={stopTurn}
        onToggleSettings={() => setSettingsOpen((value) => !value)}
      />

      <AgentReadinessStrip items={readinessItems} />

      <AgentLiveConsole
        isCodexAgent={isCodexAgent}
        running={runtime.running}
        activities={runtime.activities}
        preview={runtime.preview}
      />

      <AgentActionBar
        running={runtime.running}
        canStop={canStop}
        canUseContent={actions.canUseContent}
        imageActionRunning={actions.imageActionRunning}
        hasMessages={runtime.messages.length > 0}
        canCreateImages={Boolean(onCreateCodexImageWorkflow)}
        onStop={stopTurn}
        onWriteBack={actions.writeBack}
        onCreateText={actions.createTextNode}
        onCreateImages={() => void actions.createImageWorkflow()}
        onSaveMemory={actions.saveMemory}
        onClear={() => runtime.clearCodexMessages(runtime.sessionProjectId)}
      />

      <AgentSettingsPopover
        open={settingsOpen}
        engine={engine}
        nodeAuthMode={nodeCodexAuthMode}
        reasoningEffort={reasoningEffort}
        speed={speed}
        codexAuthMode={codexAuthMode}
        fastModeSupported={fastModeSupported}
        codexAuthReady={codexAuthReady}
        codexAuthDetail={codexAuthDetail}
        selectedTemplateId={selectedTemplateId}
        templates={templates}
        readinessItems={readinessItems}
        nativeModelPicker={nativeModelPicker}
        onPatchAgentConfig={onPatchAgentConfig}
        onPatchAgentCodexAuthMode={onPatchAgentCodexAuthMode}
        onApplyTemplate={onApplyAgentTemplate}
        onApplyKnowledgeTest={onApplyKnowledgeTestPrompt}
      />
    </section>
  );
});
