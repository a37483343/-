import { useMemo } from 'react';
import { agentKnowledgeScopeLabel, resolveAgentKnowledgeConfig } from '../../../../canvas/agent/agentKnowledgeConfig';
import { isNodeRunning } from '../../../../canvas/features/execution/nodeRunState';
import { codexModelLabel } from '../../../../codex/codexModels';
import {
  getEmbeddingProviderIssue,
  knowledgeVectorModelLabel,
  type KnowledgeVectorIndexStatus,
} from '../../../../knowledge/retrieval/knowledgeRetrieval';
import type { CanvasCodexAuthMode, CanvasCodexReasoningEffort, CanvasCodexSpeed, CanvasNodeData } from '../../../../types';
import type { ProviderConfig } from '../../../../services/llm';
import type { TextModelOption } from '../../../../services/llm/textModels';
import type { AgentReadinessItem } from '../../agent/AgentReadinessStrip';

interface AgentNodeReadinessInput {
  node: CanvasNodeData;
  isAgent: boolean;
  isCodexAgent: boolean;
  codexAuthReady: boolean;
  isIndependentCodexAgent: boolean;
  selectedTextProviderReady: boolean;
  selectedTextProviderIssue: string;
  selectedTextProvider?: ProviderConfig;
  selectedTextOption?: TextModelOption;
  selectedTextModel: string;
  agentModel: string;
  agentReasoningEffort: CanvasCodexReasoningEffort;
  agentSpeed: CanvasCodexSpeed;
  agentFastModeSupported: boolean;
  agentCodexAuthMode: CanvasCodexAuthMode;
  agentCodexQuotaLabel: string;
  knowledgeRecordCount: number;
  knowledgeVectorStatus?: KnowledgeVectorIndexStatus;
}

export function useAgentNodeReadiness({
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
}: AgentNodeReadinessInput) {
  return useMemo(() => {
    if (!isAgent) {
      return {
        canRunAgent: false,
        agentRunTitle: '',
        codexAgentIssue: '',
        readinessItems: [] as AgentReadinessItem[],
      };
    }

    const agentKnowledgeConfig = resolveAgentKnowledgeConfig(node.agentConfig);
    const agentEmbeddingIssue = selectedTextProvider ? getEmbeddingProviderIssue(selectedTextProvider) : '请先配置文本 Provider。';
    const codexAgentIssue = isIndependentCodexAgent && !codexAuthReady
      ? '请先在 Codex 独立模式里填写 API Base URL 和 API Key。'
      : '请先填写 Agent 任务。';
    const canRunAgent = Boolean(
      isAgent &&
        node.prompt?.trim() &&
        !isNodeRunning(node.status),
    ) && (isCodexAgent ? codexAuthReady : selectedTextProviderReady);
    const agentRunTitle = canRunAgent
      ? '运行 Agent'
      : isCodexAgent
        ? codexAgentIssue
        : selectedTextProviderIssue;
    const readinessItems: AgentReadinessItem[] = [
      {
        label: isCodexAgent ? 'Codex Sidecar' : '文本模型',
        status: isCodexAgent
          ? codexAuthReady ? 'ready' : 'blocked'
          : selectedTextProviderReady
            ? 'ready'
            : 'blocked',
        detail: isCodexAgent
          ? `${codexModelLabel(agentModel)} / ${agentReasoningEffort} / ${agentCodexAuthMode === 'independent' ? agentCodexQuotaLabel || '独立 API' : `本机 Codex / ${agentSpeed === 'fast' && agentFastModeSupported ? '快速' : '标准'}速度`}`
          : selectedTextProviderReady
            ? `${selectedTextProvider?.profileName ?? selectedTextOption?.label ?? '文本模型'} / ${selectedTextModel || selectedTextProvider?.model || '未选择模型'}`
            : selectedTextProviderIssue,
      },
      {
        label: 'Agent 任务',
        status: node.prompt?.trim() ? 'ready' : 'blocked',
        detail: node.prompt?.trim() ? '已填写任务，可运行。' : '请填写任务，或使用下方测试任务。',
      },
      {
        label: '知识库',
        status: !agentKnowledgeConfig.enabled
          ? 'warning'
          : knowledgeRecordCount > 0
            ? 'ready'
            : 'warning',
        detail: !agentKnowledgeConfig.enabled
          ? '已关闭知识库读取，只使用画布上下文。'
          : agentKnowledgeConfig.scope === 'connected'
            ? `${agentKnowledgeScopeLabel(agentKnowledgeConfig.scope)}：最多命中 ${agentKnowledgeConfig.limit} 条资料。`
            : knowledgeRecordCount > 0
              ? `${agentKnowledgeScopeLabel(agentKnowledgeConfig.scope)}：最多命中 ${agentKnowledgeConfig.limit} / 共 ${knowledgeRecordCount} 条。`
              : '还没有上传资料，Agent 会主要依赖当前画布上下文。',
      },
      {
        label: '检索模式',
        status: !agentKnowledgeConfig.enabled
          ? 'warning'
          : knowledgeVectorStatus?.enabled
            ? 'ready'
            : 'warning',
        detail: !agentKnowledgeConfig.enabled
          ? '知识库读取关闭，跳过检索。'
          : knowledgeVectorStatus?.enabled
            ? `向量索引 ${knowledgeVectorStatus.indexedChunks} 个分块${knowledgeVectorStatus.model ? ` / ${knowledgeVectorModelLabel(knowledgeVectorStatus.model)}` : ''}`
            : agentEmbeddingIssue
              ? `向量不可用，将回退关键词检索：${agentEmbeddingIssue}`
              : knowledgeVectorStatus?.error
                ? `向量索引不可用，将回退关键词检索：${knowledgeVectorStatus.error}`
                : '尚未建立向量索引，将回退关键词检索。',
      },
    ];

    return {
      canRunAgent,
      agentRunTitle,
      codexAgentIssue,
      readinessItems,
    };
  }, [
    agentCodexAuthMode,
    agentCodexQuotaLabel,
    agentFastModeSupported,
    agentModel,
    agentReasoningEffort,
    agentSpeed,
    codexAuthReady,
    isAgent,
    isCodexAgent,
    isIndependentCodexAgent,
    knowledgeRecordCount,
    knowledgeVectorStatus,
    node.agentConfig,
    node.prompt,
    node.status,
    selectedTextModel,
    selectedTextOption,
    selectedTextProvider,
    selectedTextProviderIssue,
    selectedTextProviderReady,
  ]);
}
