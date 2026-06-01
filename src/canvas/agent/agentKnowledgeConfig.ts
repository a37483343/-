import type { CanvasAgentConfig, CanvasAgentKnowledgeScope } from '../../types';

export const AGENT_KNOWLEDGE_LIMIT_OPTIONS = [3, 5, 10] as const;
export const DEFAULT_AGENT_KNOWLEDGE_LIMIT = 5;
export const DEFAULT_AGENT_KNOWLEDGE_SCOPE: CanvasAgentKnowledgeScope = 'project';

export interface ResolvedAgentKnowledgeConfig {
  enabled: boolean;
  scope: CanvasAgentKnowledgeScope;
  limit: number;
  showSources: boolean;
}

export function normalizeAgentKnowledgeLimit(value: unknown) {
  const numeric = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numeric)) {
    return DEFAULT_AGENT_KNOWLEDGE_LIMIT;
  }
  const rounded = Math.round(numeric);
  return AGENT_KNOWLEDGE_LIMIT_OPTIONS.reduce((closest, option) => (
    Math.abs(option - rounded) < Math.abs(closest - rounded) ? option : closest
  ), DEFAULT_AGENT_KNOWLEDGE_LIMIT);
}

export function normalizeAgentKnowledgeScope(value: unknown): CanvasAgentKnowledgeScope {
  return value === 'connected' ? 'connected' : DEFAULT_AGENT_KNOWLEDGE_SCOPE;
}

export function resolveAgentKnowledgeConfig(config?: CanvasAgentConfig): ResolvedAgentKnowledgeConfig {
  return {
    enabled: config?.knowledgeEnabled !== false,
    scope: normalizeAgentKnowledgeScope(config?.knowledgeScope),
    limit: normalizeAgentKnowledgeLimit(config?.knowledgeLimit),
    showSources: config?.knowledgeShowSources !== false,
  };
}

export function agentKnowledgeScopeLabel(scope: CanvasAgentKnowledgeScope) {
  return scope === 'connected' ? '连接范围' : '自动项目';
}
