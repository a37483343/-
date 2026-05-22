import type {
  AgentContextBudgetConfig,
  AgentContextBudgetSectionUsage,
  AgentContextBudgetUsage,
} from './types';

export const DEFAULT_AGENT_CONTEXT_BUDGET: AgentContextBudgetConfig = {
  modelContextTokens: 32000,
  reservedOutputTokens: 4096,
  systemTokens: 1200,
  safetyMarginTokens: 2400,
  maxSources: 12,
  maxTokensPerSource: 900,
  userTaskTokens: 1600,
  workflowTemplateTokens: 2200,
  canvasTokens: 4500,
  knowledgeTokens: 12000,
  executionContractTokens: 1200,
};

export function createAgentContextBudgetConfig(
  input?: Partial<AgentContextBudgetConfig>,
): AgentContextBudgetConfig {
  const merged = {
    ...DEFAULT_AGENT_CONTEXT_BUDGET,
    ...input,
  };
  const inputBudgetTokens = resolveInputBudgetTokens(merged);
  const fixedBudget = merged.userTaskTokens + merged.executionContractTokens;
  const flexibleBudget = Math.max(0, inputBudgetTokens - fixedBudget);

  return {
    ...merged,
    userTaskTokens: Math.min(merged.userTaskTokens, Math.max(400, inputBudgetTokens)),
    executionContractTokens: Math.min(merged.executionContractTokens, Math.max(300, inputBudgetTokens)),
    workflowTemplateTokens: Math.min(merged.workflowTemplateTokens, Math.floor(flexibleBudget * 0.18)),
    canvasTokens: Math.min(merged.canvasTokens, Math.floor(flexibleBudget * 0.34)),
    knowledgeTokens: Math.min(merged.knowledgeTokens, Math.floor(flexibleBudget * 0.48)),
    maxSources: Math.max(1, Math.floor(merged.maxSources)),
    maxTokensPerSource: Math.max(160, Math.floor(merged.maxTokensPerSource)),
  };
}

export function resolveInputBudgetTokens(config: AgentContextBudgetConfig) {
  return Math.max(
    1024,
    config.modelContextTokens -
      config.reservedOutputTokens -
      config.systemTokens -
      config.safetyMarginTokens,
  );
}

export function createBudgetUsage(
  config: AgentContextBudgetConfig,
  sections: AgentContextBudgetSectionUsage[],
): AgentContextBudgetUsage {
  const totalTokens = sections.reduce((sum, section) => sum + section.tokens, 0);
  return {
    inputBudgetTokens: resolveInputBudgetTokens(config),
    totalTokens,
    reservedOutputTokens: config.reservedOutputTokens,
    sections,
    truncated: sections.some((section) => section.truncated) || totalTokens > resolveInputBudgetTokens(config),
  };
}
