import { runCanvasAgent } from '../../agent/agentOrchestrator';
import { runCodexCanvasAgent } from '../../agent/codexCanvasAgent';
import { useAgentEngineStore } from '../../../store/agentEngineStore';
import type { CanvasNodeData, CanvasRunContext, CanvasRunResult } from '../../../types';
import { createCanvasRuntimeId } from '../runtimeIds';
import { resolveCanvasTextProvider } from '../../runtime';

export async function runAgent(node: CanvasNodeData, context: CanvasRunContext): Promise<CanvasRunResult> {
  const agentEngine = node.agentConfig?.engine ?? useAgentEngineStore.getState().engine;
  if (agentEngine === 'codex-sidecar') {
    return runCodexCanvasAgent(node, context);
  }

  const config = node.generationConfig;
  const { provider, model } = resolveCanvasTextProvider(context, config);
  const startedAt = new Date().toISOString();

  function failAgentPreflight(error: string): CanvasRunResult {
    const endedAt = new Date().toISOString();
    context.addLog({
      id: createCanvasRuntimeId('log'),
      nodeId: 'output',
      providerName: provider?.profileName ?? 'Text Provider',
      model: model || 'not configured',
      status: 'failed',
      message: 'Agent preflight failed',
      startedAt,
      endedAt,
      durationMs: Date.parse(endedAt) - Date.parse(startedAt),
      error,
    });
    return { ok: false, error };
  }

  if (!provider) {
    return failAgentPreflight('Please add a text model provider before running Agent.');
  }
  if (!provider.baseUrl.trim()) {
    return failAgentPreflight('Please configure text model Base URL before running Agent.');
  }
  if (!provider.apiKey.trim()) {
    return failAgentPreflight('Please configure text model API Key before running Agent.');
  }
  if (!model.trim()) {
    return failAgentPreflight('Please choose a text model before running Agent.');
  }

  return runCanvasAgent({
    node,
    context,
    provider,
    model,
  });
}
