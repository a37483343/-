import {
  Bot,
  BrainCircuit,
  Clipboard,
  Code2,
  History,
  Image as ImageIcon,
  Loader2,
  RotateCcw,
  Send,
  Sparkles,
  Type,
  WandSparkles,
  Zap,
} from 'lucide-react';
import { useState } from 'react';
import type { PointerEvent, WheelEvent } from 'react';
import {
  buildPromptOptimizationMessages,
  createPromptOptimizationGenerationConfig,
  createPromptOptimizationHistoryItem,
  MAX_PROMPT_OPTIMIZATION_HISTORY,
  normalizeOptimizedPromptOutput,
  normalizePromptOptimizationType,
  optimizePromptSource,
  PROMPT_OPTIMIZATION_TYPES,
} from '../../canvas/promptOptimizer';
import { callLLM, type ProviderConfig } from '../../services/llm';
import { useApiStore } from '../../store/apiStore';
import { useToastStore } from '../../store/toastStore';
import type { CanvasNodeData, PromptOptimizationHistoryItem } from '../../types';

interface PromptOptimizerNodePanelProps {
  node: CanvasNodeData;
  selected: boolean;
  onPatch: (id: string, patch: Partial<CanvasNodeData>, options?: { persist?: boolean; undo?: boolean }) => void;
}

function stopPanelInput(event: PointerEvent<HTMLElement>) {
  event.stopPropagation();
}

function stopPanelWheel(event: WheelEvent<HTMLElement>) {
  event.stopPropagation();
}

function formatVersionTime(value: string) {
  return new Date(value).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function typeLabel(type: string) {
  return PROMPT_OPTIMIZATION_TYPES.find((item) => item.value === type)?.shortLabel ?? 'Prompt';
}

function providerLabel(provider?: ProviderConfig) {
  return provider ? provider.profileName : '未配置模型';
}

function modelOptionsForProvider(provider: ProviderConfig | undefined, currentModel: string) {
  return Array.from(new Set([
    currentModel,
    provider?.model,
    ...(provider?.modelList ?? []),
  ].map((model) => model?.trim()).filter(Boolean) as string[]));
}

function providerPreflightError(provider: ProviderConfig | undefined, model: string) {
  if (!provider) {
    return '请先在 API 节点添加文本模型 Provider。';
  }
  if (!provider.baseUrl.trim()) {
    return '请先在 API 节点填写文本模型 Base URL。';
  }
  if (!provider.apiKey.trim()) {
    return '请先在 API 节点填写文本模型 API Key。';
  }
  if (!model.trim()) {
    return '请先选择用于优化的模型。';
  }
  return undefined;
}

function versionSourceLabel(version: PromptOptimizationHistoryItem) {
  if (version.optimizer === 'llm') {
    return [version.providerLabel, version.model].filter(Boolean).join(' / ') || 'LLM';
  }
  return '本地模板';
}

export function PromptOptimizerNodePanel({ node, selected, onPatch }: PromptOptimizerNodePanelProps) {
  const pushToast = useToastStore((state) => state.pushToast);
  const providers = useApiStore((state) => state.providers);
  const activeProviderId = useApiStore((state) => state.activeProviderId);
  const [aiOptimizing, setAiOptimizing] = useState(false);

  const optimizationType = normalizePromptOptimizationType(node.promptOptimizationType);
  const history = node.promptOptimizationHistory ?? [];
  const optimizedPrompt = node.textOutput ?? '';
  const sourcePrompt = node.prompt ?? '';
  const textConfig = node.generationConfig?.mode === 'text' ? node.generationConfig : undefined;
  const selectedProvider = providers.find((provider) => provider.id === textConfig?.providerId) ??
    providers.find((provider) => provider.model === textConfig?.model) ??
    providers.find((provider) => provider.id === activeProviderId) ??
    providers[0];
  const selectedModel = textConfig?.model || selectedProvider?.model || '';
  const modelOptions = modelOptionsForProvider(selectedProvider, selectedModel);
  const isOptimizing = aiOptimizing || node.status === 'running';

  function patchGenerationConfig(provider: ProviderConfig | undefined, model: string) {
    if (!provider) {
      return;
    }
    onPatch(node.id, {
      generationConfig: createPromptOptimizationGenerationConfig(
        provider.id,
        model || provider.model,
        node.generationConfig,
      ),
    });
  }

  function patchHistory(version: PromptOptimizationHistoryItem) {
    return [
      version,
      ...history.filter((item) => item.optimized !== version.optimized || item.source !== version.source),
    ].slice(0, MAX_PROMPT_OPTIMIZATION_HISTORY);
  }

  function optimizeLocally() {
    const source = sourcePrompt.trim();
    if (!source) {
      onPatch(node.id, { status: 'error', error: '请先输入原始提示词。' }, { undo: false });
      pushToast({ tone: 'error', title: '缺少原始提示词' });
      return;
    }

    const optimized = optimizePromptSource(source, optimizationType);
    const version = createPromptOptimizationHistoryItem({
      type: optimizationType,
      source,
      optimized,
      optimizer: 'local',
    });
    onPatch(node.id, {
      textOutput: optimized,
      promptOptimizationType: optimizationType,
      promptOptimizationHistory: patchHistory(version),
      status: 'success',
      error: undefined,
    });
    pushToast({ tone: 'success', title: '已生成本地优化版本' });
  }

  async function optimizeWithLLM() {
    const source = sourcePrompt.trim();
    const model = selectedModel || selectedProvider?.model || '';
    const preflightError = providerPreflightError(selectedProvider, model);
    if (!source) {
      onPatch(node.id, { status: 'error', error: '请先输入原始提示词。' }, { undo: false });
      pushToast({ tone: 'error', title: '缺少原始提示词' });
      return;
    }
    if (preflightError) {
      onPatch(node.id, { status: 'error', error: preflightError }, { undo: false });
      pushToast({ tone: 'error', title: '模型未配置', detail: preflightError });
      return;
    }

    const generationConfig = createPromptOptimizationGenerationConfig(
      selectedProvider!.id,
      model,
      node.generationConfig,
    );

    setAiOptimizing(true);
    onPatch(node.id, {
      status: 'running',
      error: undefined,
      generationConfig,
    }, { undo: false });

    try {
      const result = await callLLM({
        provider: selectedProvider!.providerType,
        baseUrl: selectedProvider!.baseUrl,
        apiKey: selectedProvider!.apiKey,
        model,
        messages: buildPromptOptimizationMessages(source, optimizationType),
        temperature: 0.25,
        maxTokens: 2400,
        timeoutMs: 90000,
      });

      if (!result.ok || !result.content?.trim()) {
        throw new Error(result.error ?? '模型没有返回可用的优化结果。');
      }

      const optimized = normalizeOptimizedPromptOutput(result.content);
      if (!optimized) {
        throw new Error('模型返回了空的优化结果。');
      }

      const version = createPromptOptimizationHistoryItem({
        type: optimizationType,
        source,
        optimized,
        optimizer: 'llm',
        providerId: selectedProvider!.id,
        providerLabel: selectedProvider!.profileName,
        model,
      });
      onPatch(node.id, {
        textOutput: optimized,
        promptOptimizationType: optimizationType,
        promptOptimizationHistory: patchHistory(version),
        generationConfig,
        status: 'success',
        error: undefined,
      });
      pushToast({
        tone: 'success',
        title: 'AI 已优化提示词',
        detail: `${providerLabel(selectedProvider)} / ${model}`,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : '提示词优化失败。';
      onPatch(node.id, { status: 'error', error: message }, { undo: false });
      pushToast({ tone: 'error', title: 'AI 优化失败', detail: message });
    } finally {
      setAiOptimizing(false);
    }
  }

  async function copyOptimizedPrompt() {
    if (!optimizedPrompt.trim()) {
      pushToast({ tone: 'error', title: '没有可复制的优化结果' });
      return;
    }
    try {
      await navigator.clipboard.writeText(optimizedPrompt);
      pushToast({ tone: 'success', title: '优化结果已复制' });
    } catch {
      pushToast({ tone: 'error', title: '复制失败', detail: '请手动选中文本复制。' });
    }
  }

  function restoreVersion(version: PromptOptimizationHistoryItem) {
    onPatch(node.id, {
      prompt: version.source,
      textOutput: version.optimized,
      promptOptimizationType: version.type,
      generationConfig: version.optimizer === 'llm' && version.providerId && version.model
        ? createPromptOptimizationGenerationConfig(version.providerId, version.model, node.generationConfig)
        : node.generationConfig,
      status: 'success',
      error: undefined,
    });
  }

  return (
    <div className={`prompt-optimizer-panel ${selected ? 'is-expanded' : 'is-compact'}`} onWheel={stopPanelWheel}>
      <div className="prompt-optimizer-compact-row">
        <textarea
          className="prompt-optimizer-input"
          value={sourcePrompt}
          placeholder="输入原始提示词..."
          onPointerDown={stopPanelInput}
          onChange={(event) => onPatch(node.id, { prompt: event.target.value })}
        />
        <button
          className="prompt-optimizer-run"
          type="button"
          title="使用大语言模型优化提示词"
          disabled={isOptimizing}
          onPointerDown={stopPanelInput}
          onClick={(event) => {
            event.stopPropagation();
            void optimizeWithLLM();
          }}
        >
          {isOptimizing ? <Loader2 className="is-spinning" size={18} /> : <WandSparkles size={18} />}
          <span>{selected ? isOptimizing ? '优化中' : 'AI 优化' : 'AI'}</span>
        </button>
      </div>

      {!selected && optimizedPrompt ? (
        <div className="prompt-optimizer-compact-preview">
          <Sparkles size={13} />
          <span>{optimizedPrompt.slice(0, 74)}</span>
        </div>
      ) : null}

      {selected ? (
        <>
          <div className="prompt-optimizer-type-row">
            <label>
              <Sparkles size={14} />
              <select
                value={optimizationType}
                aria-label="优化类型"
                onPointerDown={stopPanelInput}
                onChange={(event) => onPatch(node.id, {
                  promptOptimizationType: normalizePromptOptimizationType(event.target.value),
                })}
              >
                {PROMPT_OPTIMIZATION_TYPES.map((item) => (
                  <option key={item.value} value={item.value}>{item.label}</option>
                ))}
              </select>
            </label>
            <button type="button" onPointerDown={stopPanelInput} onClick={() => void copyOptimizedPrompt()}>
              <Clipboard size={14} />
              复制结果
            </button>
          </div>

          <div className="prompt-optimizer-model-row">
            <label>
              <BrainCircuit size={14} />
              <select
                value={selectedProvider?.id ?? ''}
                aria-label="大语言模型服务商"
                onPointerDown={stopPanelInput}
                onChange={(event) => {
                  const provider = providers.find((item) => item.id === event.target.value);
                  patchGenerationConfig(provider, provider?.model ?? '');
                }}
              >
                {providers.map((provider) => (
                  <option key={provider.id} value={provider.id}>
                    {provider.profileName}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <Bot size={14} />
              <select
                value={selectedModel}
                aria-label="优化模型"
                onPointerDown={stopPanelInput}
                onChange={(event) => patchGenerationConfig(selectedProvider, event.target.value)}
              >
                {modelOptions.map((model) => (
                  <option key={model} value={model}>{model}</option>
                ))}
              </select>
            </label>
          </div>

          <div className="prompt-optimizer-action-row">
            <button
              type="button"
              onPointerDown={stopPanelInput}
              onClick={(event) => {
                event.stopPropagation();
                optimizeLocally();
              }}
            >
              <Zap size={14} />
              快速优化
            </button>
            <span>
              <Send size={13} />
              AI 输出写入 textOutput，可连接图像、文本或 Agent 节点
            </span>
          </div>

          <div className="prompt-optimizer-compare">
            <section>
              <header>
                <Type size={13} />
                <span>优化前</span>
              </header>
              <pre>{sourcePrompt || '暂无原始提示词'}</pre>
            </section>
            <section>
              <header>
                <WandSparkles size={13} />
                <span>优化后</span>
              </header>
              <pre>{optimizedPrompt || '点击 AI 优化后生成结构化提示词'}</pre>
            </section>
          </div>

          <div className="prompt-optimizer-send-row" aria-label="优化结果输出接口">
            <span><Send size={13} /> 输出接口</span>
            <button type="button" disabled title="通过文本输出端口连接图片生成节点">
              <ImageIcon size={13} /> 图像
            </button>
            <button type="button" disabled title="通过文本输出端口连接文本节点">
              <Type size={13} /> 文本
            </button>
            <button type="button" disabled title="通过文本输出端口连接 Agent 节点">
              <Bot size={13} /> Agent
            </button>
            <button type="button" disabled title="后续阶段接入代码任务节点">
              <Code2 size={13} /> 代码
            </button>
          </div>

          <div className="prompt-optimizer-history">
            <header>
              <span><History size={13} /> 版本历史</span>
              <small>{history.length}</small>
            </header>
            {history.length ? (
              <div className="prompt-optimizer-history-list">
                {history.map((version) => (
                  <button
                    key={version.id}
                    type="button"
                    onPointerDown={stopPanelInput}
                    onClick={() => restoreVersion(version)}
                  >
                    <span>{typeLabel(version.type)}</span>
                    <strong>{version.optimized.split('\n').find(Boolean)?.slice(0, 42) || '优化版本'}</strong>
                    <small>{versionSourceLabel(version)} · {formatVersionTime(version.createdAt)}</small>
                    <RotateCcw size={13} />
                  </button>
                ))}
              </div>
            ) : (
              <p>暂无历史版本</p>
            )}
          </div>
          {node.error ? <p className="free-node-error">{node.error}</p> : null}
        </>
      ) : null}
    </div>
  );
}
