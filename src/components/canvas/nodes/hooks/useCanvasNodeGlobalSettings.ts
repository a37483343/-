import { useShallow } from 'zustand/react/shallow';
import {
  DEFAULT_CODEX_API_BASE_URL,
  useAgentEngineStore,
} from '../../../../store/agentEngineStore';
import { useWorkflowStore } from '../../../../store/workflowStore';
import { selectWorkflowCurrentProjectId } from '../../../../store/workflow/workflowSelectors';

export function useCanvasNodeGlobalSettings() {
  const currentProjectId = useWorkflowStore(selectWorkflowCurrentProjectId);
  const agentSettings = useAgentEngineStore(useShallow((state) => ({
    globalAgentEngine: state.engine,
    globalCodexAuthMode: state.codexAuthMode,
    globalAgentReasoningEffort: state.reasoningEffort,
    globalCodexSpeed: state.speed,
    globalCodexModel: state.model,
    globalCodexBaseUrl: state.independentBaseUrl,
    globalCodexApiKey: state.independentApiKey,
    globalCodexQuotaLabel: state.independentQuotaLabel,
  })));

  return {
    currentProjectId,
    defaultCodexApiBaseUrl: DEFAULT_CODEX_API_BASE_URL,
    ...agentSettings,
  };
}
