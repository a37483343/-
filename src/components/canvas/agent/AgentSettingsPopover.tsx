import { Bot, BookOpen, Check, Database, Eye, EyeOff, Gauge, KeyRound, Link2, TerminalSquare, Zap } from 'lucide-react';
import { memo, type ReactNode } from 'react';
import type {
  CanvasAgentConfig,
  CanvasAgentEngine,
  CanvasAgentKnowledgeScope,
  CanvasCodexAuthMode,
  CanvasCodexReasoningEffort,
  CanvasCodexSpeed,
  CanvasNodeData,
} from '../../../types';
import { AGENT_KNOWLEDGE_LIMIT_OPTIONS } from '../../../canvas/agent/agentKnowledgeConfig';
import type { AgentReadinessItem } from './AgentReadinessStrip';

interface AgentTemplateOption {
  id: string;
  title: string;
  description: string;
}

const speedOptions: Array<{ value: CanvasCodexSpeed; label: string; description: string }> = [
  { value: 'balanced', label: '标准', description: '默认速度' },
  { value: 'fast', label: '快速', description: '1.5x speed, increased usage' },
];

export const AgentSettingsPopover = memo(function AgentSettingsPopover({
  open,
  engine,
  nodeAuthMode,
  reasoningEffort,
  speed,
  codexAuthMode,
  fastModeSupported,
  codexAuthReady,
  codexAuthDetail,
  selectedTemplateId,
  templates,
  readinessItems,
  knowledgeEnabled,
  knowledgeScope,
  knowledgeLimit,
  knowledgeShowSources,
  knowledgeRecordCount,
  nativeModelPicker,
  onPatchAgentConfig,
  onPatchAgentCodexAuthMode,
  onApplyTemplate,
  onApplyKnowledgeTest,
}: {
  open: boolean;
  engine: CanvasAgentEngine;
  nodeAuthMode?: CanvasCodexAuthMode;
  reasoningEffort: CanvasCodexReasoningEffort;
  speed: CanvasCodexSpeed;
  codexAuthMode: CanvasCodexAuthMode;
  fastModeSupported: boolean;
  codexAuthReady: boolean;
  codexAuthDetail: string;
  selectedTemplateId: string;
  templates: AgentTemplateOption[];
  readinessItems: AgentReadinessItem[];
  knowledgeEnabled: boolean;
  knowledgeScope: CanvasAgentKnowledgeScope;
  knowledgeLimit: number;
  knowledgeShowSources: boolean;
  knowledgeRecordCount: number;
  nativeModelPicker?: ReactNode;
  onPatchAgentConfig: (patch: NonNullable<CanvasNodeData['agentConfig']>) => void;
  onPatchAgentCodexAuthMode: (codexAuthMode?: CanvasCodexAuthMode) => void;
  onApplyTemplate: (templateId: string) => void;
  onApplyKnowledgeTest: () => void;
}) {
  if (!open) {
    return null;
  }
  const effectiveSpeed: CanvasCodexSpeed = speed === 'fast' ? 'fast' : 'balanced';

  return (
    <section className="agent-node-settings-popover" onPointerDown={(event) => event.stopPropagation()}>
      <header className="agent-node-settings-header">
        <div>
          <span>Agent 控制台</span>
          <small>运行引擎、知识库和任务模板</small>
        </div>
      </header>

      <div className="agent-node-settings-section">
        <p>运行引擎</p>
        <div className="agent-node-segmented">
          <button
            type="button"
            className={engine === 'native' ? 'is-selected' : ''}
            onClick={() => onPatchAgentConfig({ engine: 'native' })}
          >
            <Bot size={13} /> 内置
          </button>
          <button
            type="button"
            className={engine === 'codex-sidecar' ? 'is-selected' : ''}
            onClick={() => onPatchAgentConfig({ engine: 'codex-sidecar' })}
          >
            <TerminalSquare size={13} /> Codex
          </button>
        </div>
      </div>

      {engine === 'codex-sidecar' ? (
        <>
          <div className="agent-node-settings-grid">
            <label>
              <span><Gauge size={12} /> 推理</span>
              <select
                value={reasoningEffort}
                onChange={(event) => onPatchAgentConfig({
                  reasoningEffort: event.target.value as CanvasAgentConfig['reasoningEffort'],
                })}
              >
                <option value="low">低</option>
                <option value="medium">中</option>
                <option value="high">高</option>
                <option value="xhigh">超高</option>
                <option value="max">最大</option>
              </select>
            </label>
          </div>
          <div className="agent-node-settings-section">
            <p>速度</p>
            {codexAuthMode === 'default' ? (
              <div className="agent-node-segmented">
                {speedOptions.map((option) => {
                  const disabled = option.value === 'fast' && !fastModeSupported;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      className={option.value === effectiveSpeed ? 'is-selected' : ''}
                      disabled={disabled}
                      title={disabled ? '当前模型不支持 Codex 快速模式' : option.description}
                      onClick={() => {
                        if (!disabled) onPatchAgentConfig({ speed: option.value });
                      }}
                    >
                      <Zap size={13} /> {option.label}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="agent-node-auth-line is-ready">
                <Zap size={12} />
                <span>独立 API Key 模式使用标准速度，不接入 Codex 快速模式。</span>
              </div>
            )}
          </div>
          <div className="agent-node-settings-section">
            <p>额度模式</p>
            <div className="agent-node-segmented is-three">
              <button
                type="button"
                className={!nodeAuthMode ? 'is-selected' : ''}
                onClick={() => onPatchAgentCodexAuthMode(undefined)}
              >
                跟随全局
              </button>
              <button
                type="button"
                className={nodeAuthMode === 'default' ? 'is-selected' : ''}
                onClick={() => onPatchAgentCodexAuthMode('default')}
              >
                默认 CLI
              </button>
              <button
                type="button"
                className={nodeAuthMode === 'independent' ? 'is-selected' : ''}
                onClick={() => onPatchAgentCodexAuthMode('independent')}
              >
                独立 API
              </button>
            </div>
            <div className={`agent-node-auth-line ${codexAuthReady ? 'is-ready' : 'is-blocked'}`}>
              <KeyRound size={12} />
              <span>{codexAuthDetail}</span>
            </div>
          </div>
        </>
      ) : (
        <div className="agent-node-settings-section">
          <p>文本模型</p>
          {nativeModelPicker}
        </div>
      )}

      <div className="agent-node-settings-section">
        <p>知识库</p>
        <label className="agent-node-toggle-row">
          <input
            type="checkbox"
            checked={knowledgeEnabled}
            onChange={(event) => onPatchAgentConfig({ knowledgeEnabled: event.target.checked })}
          />
          <span className="agent-node-toggle-control" aria-hidden="true" />
          <span>
            <strong>读取知识库</strong>
            <small>{knowledgeEnabled ? `当前项目 ${knowledgeRecordCount} 条资料可检索` : '关闭后只使用画布上下文'}</small>
          </span>
        </label>
        <div className="agent-node-segmented">
          <button
            type="button"
            className={knowledgeScope === 'project' ? 'is-selected' : ''}
            disabled={!knowledgeEnabled}
            onClick={() => onPatchAgentConfig({ knowledgeScope: 'project' })}
          >
            <Database size={13} /> 自动项目
          </button>
          <button
            type="button"
            className={knowledgeScope === 'connected' ? 'is-selected' : ''}
            disabled={!knowledgeEnabled}
            title="只读取与连接节点关联的知识记录；后续知识库节点会复用这个入口。"
            onClick={() => onPatchAgentConfig({ knowledgeScope: 'connected' })}
          >
            <Link2 size={13} /> 连接范围
          </button>
        </div>
        <div className="agent-node-knowledge-options">
          <span>检索数量</span>
          <div className="agent-node-mini-segmented">
            {AGENT_KNOWLEDGE_LIMIT_OPTIONS.map((option) => (
              <button
                key={option}
                type="button"
                className={knowledgeLimit === option ? 'is-selected' : ''}
                disabled={!knowledgeEnabled}
                onClick={() => onPatchAgentConfig({ knowledgeLimit: option })}
              >
                {option}
              </button>
            ))}
          </div>
        </div>
        <button
          type="button"
          className={`agent-node-source-toggle ${knowledgeShowSources ? 'is-selected' : ''}`}
          disabled={!knowledgeEnabled}
          onClick={() => onPatchAgentConfig({ knowledgeShowSources: !knowledgeShowSources })}
        >
          {knowledgeShowSources ? <Eye size={13} /> : <EyeOff size={13} />}
          {knowledgeShowSources ? '结果允许引用来源' : '结果不显示来源'}
        </button>
      </div>

      <div className="agent-node-settings-section">
        <p>任务模板</p>
        <select
          value={selectedTemplateId}
          onChange={(event) => onApplyTemplate(event.target.value)}
        >
          {templates.map((template) => (
            <option key={template.id} value={template.id}>{template.title}</option>
          ))}
        </select>
        <small>{templates.find((template) => template.id === selectedTemplateId)?.description}</small>
      </div>

      <div className="agent-node-settings-section">
        <p>运行检查</p>
        <div className="agent-node-settings-checks">
          {readinessItems.map((item) => (
            <span className={`is-${item.status}`} key={item.label} title={item.detail}>
              <Check size={11} />
              {item.label}
            </span>
          ))}
        </div>
        <button type="button" className="agent-node-knowledge-test" onClick={onApplyKnowledgeTest}>
          <BookOpen size={12} />
          填入知识库测试任务
        </button>
      </div>
    </section>
  );
});
