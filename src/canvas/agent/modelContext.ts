import type { AgentContextBudgetConfig } from '../../knowledge/domain/knowledgeTypes';

const DEFAULT_MODEL_CONTEXT_TOKENS = 32000;

function explicitContextWindow(model: string) {
  const normalized = model.toLowerCase();
  const millionMatch = normalized.match(/(?:^|[^0-9])(\d+(?:\.\d+)?)\s*m(?:[^a-z]|$)/);
  if (millionMatch?.[1]) {
    return Math.floor(Number(millionMatch[1]) * 1_000_000);
  }

  const kiloMatch = normalized.match(/(?:^|[^0-9])(\d+)\s*k(?:[^a-z]|$)/);
  if (kiloMatch?.[1]) {
    return Number(kiloMatch[1]) * 1000;
  }

  const tokenMatch = normalized.match(/(?:^|[^0-9])(8192|16384|32768|65536|131072)(?:[^0-9]|$)/);
  if (tokenMatch?.[1]) {
    return Number(tokenMatch[1]);
  }

  return undefined;
}

export function estimateModelContextTokens(model: string) {
  return explicitContextWindow(model) ?? DEFAULT_MODEL_CONTEXT_TOKENS;
}

export function createAgentBudgetForModel(
  model: string,
  reservedOutputTokens: number,
): Partial<AgentContextBudgetConfig> {
  return {
    modelContextTokens: estimateModelContextTokens(model),
    reservedOutputTokens,
  };
}
