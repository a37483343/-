import { Bot, BookOpen, Check, Gauge, KeyRound, TerminalSquare, Zap } from 'lucide-react';
import { memo, type ReactNode } from 'react';
import type {
  CanvasAgentConfig,
  CanvasAgentEngine,
  CanvasCodexAuthMode,
  CanvasCodexReasoningEffort,
  CanvasCodexSpeed,
  CanvasNodeData,
} from '../../../types';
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
      <header>
        <span>Agent 设置</span>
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
