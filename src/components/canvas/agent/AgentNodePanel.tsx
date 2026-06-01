import { Activity, Bot, BookOpen, FileText, Play, Settings2, Square, TerminalSquare } from 'lucide-react';
import { memo, useMemo, useState, type ReactNode, type PointerEvent } from 'react';
import type { CodexImageWorkflowResult } from '../../../canvas/codexImageWorkflow';
import type {
  CanvasAgentEngine,
  CanvasCodexAuthMode,
  CanvasCodexReasoningEffort,
  CanvasCodexSpeed,
  CanvasNodeData,
} from '../../../types';
import { resolveAgentKnowledgeConfig } from '../../../canvas/agent/agentKnowledgeConfig';
import type { AgentReadinessItem } from './AgentReadinessStrip';
import { AgentResultPopover } from './AgentResultPopover';
import { AgentSettingsPopover } from './AgentSettingsPopover';
import {
  createAgentContextSummary,
  createAgentExecutionSummary,
  createAgentReadinessSummary,
  createAgentRunBadge,
} from './agentNodeViewModel';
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
  const [resultOpen, setResultOpen] = useState(false);
  const knowledgeConfig = resolveAgentKnowledgeConfig(node.agentConfig);
  const runtime = useAgentNodeRuntime(projectId, node, { connectCodexEvents: isCodexAgent });
  const actions = useAgentNodeActions({
    projectId,
    node,
    content: runtime.content,
    onPatchNode,
    onCreateCodexImageWorkflow,
  });
  const contextSummary = useMemo(() => createAgentContextSummary({
    inputSummary,
    knowledgeConfig,
    knowledgeRecordCount,
  }), [
    inputSummary?.images,
    inputSummary?.texts,
    knowledgeConfig.enabled,
    knowledgeConfig.limit,
    knowledgeConfig.scope,
    knowledgeRecordCount,
  ]);
  const executionSummary = useMemo(() => createAgentExecutionSummary({
    engine,
    modelLabel,
    reasoningEffort,
    speed,
    codexAuthMode,
    fastModeSupported,
  }), [codexAuthMode, engine, fastModeSupported, modelLabel, reasoningEffort, speed]);
  const readinessSummary = useMemo(() => createAgentReadinessSummary(readinessItems), [readinessItems]);
  const runBadge = useMemo(
    () => createAgentRunBadge(runtime.running, node.status, readinessSummary),
    [node.status, readinessSummary, runtime.running],
  );
  const latestActivity = runtime.activities[runtime.activities.length - 1] ?? {
    id: 'idle',
    label: '待运行',
    detail: '填写任务后点击运行。',
    tone: 'idle' as const,
  };
  const canStop = isCodexAgent;
  const hasResult = actions.canUseContent || Boolean(runtime.preview);

  function stopTurn() {
    if (!canStop) {
      return;
    }
    void runtime.interruptCodexTurn(runtime.sessionProjectId);
  }

  function toggleSettings() {
    setSettingsOpen((value) => !value);
    setResultOpen(false);
  }

  function toggleResult() {
    setResultOpen((value) => !value);
    setSettingsOpen(false);
  }

  return (
    <section
      className={`agent-node-panel ${isCodexAgent ? 'is-codex' : 'is-native'}`}
      onPointerDown={stopAgentPanelPointer}
      onClick={(event) => event.stopPropagation()}
    >
      <header className="agent-node-hero">
        <div className="agent-node-identity">
          <span className={`agent-node-avatar is-${engine}`}>
            {isCodexAgent ? <TerminalSquare size={15} /> : <Bot size={15} />}
          </span>
          <div className="agent-node-identity-copy">
            <input
              className="agent-node-title-input"
              value={node.title}
              aria-label="Agent 节点名称"
              placeholder={isCodexAgent ? 'Codex Agent' : 'Agent 编排'}
              onPointerDown={stopAgentPanelPointer}
              onChange={(event) => onPatchNode(node.id, { title: event.target.value })}
            />
            <small>{executionSummary.secondary}</small>
          </div>
        </div>
        <span className={`agent-node-state-pill is-${runBadge.tone}`}>{runBadge.label}</span>
      </header>

      <section className="agent-node-task-card">
        <label>
          <span><FileText size={12} /> 任务指令</span>
          <textarea
            value={node.prompt ?? ''}
            placeholder="描述这个 Agent 节点要完成的任务..."
            rows={2}
            onPointerDown={stopAgentPanelPointer}
            onChange={(event) => onPatchNode(node.id, { prompt: event.target.value })}
          />
        </label>
      </section>

      <div className="agent-node-summary-grid" aria-label="Agent 上下文和执行摘要">
        <button type="button" className="agent-node-info-tile" onClick={toggleSettings}>
          <span><BookOpen size={12} /> 上下文</span>
          <strong>{contextSummary.primary}</strong>
          <small>{contextSummary.secondary}</small>
        </button>
        <button type="button" className="agent-node-info-tile" onClick={toggleSettings}>
          <span><Activity size={12} /> 执行</span>
          <strong>{executionSummary.primary}</strong>
          <small>{executionSummary.detail}</small>
        </button>
      </div>

      <section className={`agent-node-progress-card is-${latestActivity.tone}`}>
        <span className="agent-node-progress-dot" aria-hidden="true" />
        <div>
          <strong>{latestActivity.label}</strong>
          <small>{latestActivity.detail}</small>
        </div>
      </section>

      <footer className="agent-node-command-row">
        <span className={`agent-node-readiness-pill is-${readinessSummary.tone}`}>{readinessSummary.label}</span>
        <div className="agent-node-command-buttons">
          <button
            type="button"
            className="agent-node-icon-button"
            aria-pressed={settingsOpen}
            title="Agent 设置"
            onClick={toggleSettings}
          >
            <Settings2 size={14} />
          </button>
          <button
            type="button"
            className={`agent-node-run-button ${runtime.running ? 'is-running' : ''}`}
            disabled={runtime.running ? !canStop : !canRunAgent}
            title={agentRunTitle}
            onClick={runtime.running ? stopTurn : onRunAgent}
          >
            {runtime.running ? <Square size={14} /> : <Play size={14} />}
            {runtime.running ? (canStop ? '停止' : '运行中') : '运行'}
          </button>
          <button
            type="button"
            className={`agent-node-result-button ${resultOpen ? 'is-selected' : ''}`}
            aria-pressed={resultOpen}
            disabled={!hasResult && !runtime.running && !runtime.messages.length}
            title="查看结果与输出操作"
            onClick={toggleResult}
          >
            结果
          </button>
        </div>
      </footer>

      <AgentResultPopover
        open={resultOpen}
        running={runtime.running}
        canStop={canStop}
        canUseContent={actions.canUseContent}
        imageActionRunning={actions.imageActionRunning}
        hasMessages={runtime.messages.length > 0}
        canCreateImages={Boolean(onCreateCodexImageWorkflow)}
        preview={runtime.preview}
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
        knowledgeEnabled={knowledgeConfig.enabled}
        knowledgeScope={knowledgeConfig.scope}
        knowledgeLimit={knowledgeConfig.limit}
        knowledgeShowSources={knowledgeConfig.showSources}
        knowledgeRecordCount={knowledgeRecordCount}
        nativeModelPicker={nativeModelPicker}
        onPatchAgentConfig={onPatchAgentConfig}
        onPatchAgentCodexAuthMode={onPatchAgentCodexAuthMode}
        onApplyTemplate={onApplyAgentTemplate}
        onApplyKnowledgeTest={onApplyKnowledgeTestPrompt}
      />
    </section>
  );
});
