import { useMemo } from 'react';
import { codexModelSupportsFastMode } from '../../../../codex/codexModels';
import type { CanvasNodeData } from '../../../../types';
import { useCanvasNodeGlobalSettings } from './useCanvasNodeGlobalSettings';

export function useCanvasNodeAgentRuntime(node: CanvasNodeData, textModel: string, isAgent: boolean) {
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

  return useMemo(() => {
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
    const agentModel = node.agentConfig?.model || (agentEngine === 'codex-sidecar' ? globalCodexModel : textModel);

    return {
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
      agentFastModeSupported: codexModelSupportsFastMode(agentModel),
    };
  }, [
    currentProjectId,
    defaultCodexApiBaseUrl,
    globalAgentEngine,
    globalAgentReasoningEffort,
    globalCodexApiKey,
    globalCodexAuthMode,
    globalCodexBaseUrl,
    globalCodexModel,
    globalCodexQuotaLabel,
    globalCodexSpeed,
    isAgent,
    node.agentConfig,
    textModel,
  ]);
}
