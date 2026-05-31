import { sendCodexTurnAndWait } from '../../services/codexSidecar';
import { resolveCodexAuthConfig, useAgentEngineStore } from '../../store/agentEngineStore';
import type { CanvasNodeData, CanvasRunContext, CanvasRunResult } from '../../types';
import { normalizeCodexModel } from '../../codex/codexModels';
import { codexCanvasAgentProjectId } from './codexAgentScope';

const CODEX_CANVAS_AGENT_TIMEOUT_MS = 240000;
const CODEX_TEXT_OUT_PORT = 'generatedText';
const CODEX_TEXT_IN_PORT = 'sourceText';

function createCanvasRuntimeId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function textOutputForNode(node: CanvasNodeData) {
  return node.textOutput?.trim() || node.prompt?.trim() || '';
}

function collectUpstreamTextInputs(node: CanvasNodeData, context: CanvasRunContext) {
  const parts = [node.prompt?.trim()].filter(Boolean) as string[];
  const incomingEdges = context.edges.filter((edge) => edge.toNodeId === node.id);

  for (const edge of incomingEdges) {
    const source = context.nodes.find((item) => item.id === edge.fromNodeId);
    if (!source) {
      continue;
    }
    const sourceText = textOutputForNode(source);
    if (sourceText) {
      parts.push(`${source.title} (${source.type})\n${sourceText}`);
    }
  }

  return parts.join('\n\n');
}

function canvasSnapshot(node: CanvasNodeData, context: CanvasRunContext) {
  const nodeLines = context.nodes.slice(0, 40).map((item) => {
    const marker = item.id === node.id ? 'current' : item.status;
    const content = textOutputForNode(item).slice(0, 240);
    return `- ${item.title} [${item.type}, ${marker}]${content ? `: ${content}` : ''}`;
  });
  const edgeLines = context.edges.slice(0, 80).map((edge) => {
    const from = context.nodes.find((item) => item.id === edge.fromNodeId)?.title ?? edge.fromNodeId;
    const to = context.nodes.find((item) => item.id === edge.toNodeId)?.title ?? edge.toNodeId;
    return `- ${from} -> ${to} (${edge.type})`;
  });

  return [
    'Canvas snapshot:',
    nodeLines.join('\n') || '- Empty canvas',
    '',
    'Canvas edges:',
    edgeLines.join('\n') || '- No edges',
  ].join('\n');
}

function buildCodexAgentPrompt(node: CanvasNodeData, context: CanvasRunContext) {
  const userInput = collectUpstreamTextInputs(node, context).trim();
  if (!userInput) {
    return '';
  }

  return [
    'You are running inside an infinite AI canvas. Complete the current Agent node task.',
    'Return a concise result that can be written back into a canvas text node.',
    'If you need to refer to the canvas, use the snapshot below. Do not assume files exist unless they are explicitly mentioned.',
    '',
    '[Agent task]',
    userInput,
    '',
    `[Current node]\n${node.title} (${node.type})`,
    '',
    canvasSnapshot(node, context),
  ].join('\n');
}

export async function runCodexCanvasAgent(
  node: CanvasNodeData,
  context: CanvasRunContext,
): Promise<CanvasRunResult> {
  const prompt = buildCodexAgentPrompt(node, context);
  const settings = useAgentEngineStore.getState();
  const auth = resolveCodexAuthConfig(node.agentConfig);
  const startedAt = new Date().toISOString();
  const model = normalizeCodexModel(node.agentConfig?.model || settings.model);
  const reasoningEffort = node.agentConfig?.reasoningEffort || settings.reasoningEffort;
  const speed = auth.authMode === 'default' ? node.agentConfig?.speed || settings.speed : undefined;
  const sidecarProjectId = codexCanvasAgentProjectId(context.projectId, node.id);
  const providerName = auth.authMode === 'independent'
    ? `Codex Independent${auth.quotaLabel ? ` (${auth.quotaLabel})` : ''}`
    : 'Codex Sidecar';

  if (!prompt) {
    const error = 'Please enter an Agent task before running Codex.';
    context.addLog({
      id: createCanvasRuntimeId('log'),
      nodeId: 'output',
      providerName,
      model,
      status: 'failed',
      message: 'Codex Agent preflight failed',
      startedAt,
      endedAt: startedAt,
      durationMs: 0,
      error,
    });
    return { ok: false, error };
  }

  if (auth.authMode === 'independent' && (!auth.apiBaseUrl?.trim() || !auth.apiKey?.trim())) {
    const error = 'Please configure the independent Codex API Base URL and API Key before running this Agent.';
    context.addLog({
      id: createCanvasRuntimeId('log'),
      nodeId: 'output',
      providerName,
      model,
      status: 'failed',
      message: 'Codex Agent preflight failed',
      startedAt,
      endedAt: startedAt,
      durationMs: 0,
      error,
    });
    return { ok: false, error };
  }

  context.updateNode(node.id, { status: 'running', error: undefined });
  context.addLog({
    id: createCanvasRuntimeId('log'),
    nodeId: 'output',
    providerName,
    model,
    status: 'started',
    message: `Codex Agent started in ${auth.authMode} mode with ${reasoningEffort} reasoning.`,
    startedAt,
  });

  try {
    settings.connectProjectEvents(sidecarProjectId);
    const result = await sendCodexTurnAndWait({
      projectId: sidecarProjectId,
      prompt,
      model,
      reasoningEffort,
      speed,
      authMode: auth.authMode,
      apiBaseUrl: auth.apiBaseUrl,
      apiKey: auth.apiKey,
      quotaLabel: auth.quotaLabel,
      baseUrl: settings.sidecarUrl,
      timeoutMs: CODEX_CANVAS_AGENT_TIMEOUT_MS,
      source: 'canvas-node',
    });
    const endedAt = new Date().toISOString();

    if (!result.ok || !result.content?.trim()) {
      const error = result.error || 'Codex returned no text output.';
      context.addLog({
        id: createCanvasRuntimeId('log'),
        nodeId: 'output',
        providerName,
        model,
        status: 'failed',
        message: 'Codex Agent failed',
        startedAt,
        endedAt,
        durationMs: Date.parse(endedAt) - Date.parse(startedAt),
        error,
      });
      return { ok: false, error };
    }

    const content = result.content.trim();
    const textNode = context.addNode('text', {
      x: node.position.x + node.size.width + 96,
      y: node.position.y,
    }, {
      title: 'Codex result',
      prompt: '',
      textOutput: content,
      size: { width: 560, height: 315 },
    });
    context.addEdge({
      fromNodeId: node.id,
      fromHandle: 'right',
      fromPortId: CODEX_TEXT_OUT_PORT,
      toNodeId: textNode.id,
      toHandle: 'left',
      toPortId: CODEX_TEXT_IN_PORT,
      type: 'text-result',
    });

    context.addLog({
      id: createCanvasRuntimeId('log'),
      nodeId: 'output',
      providerName,
      model,
      status: 'success',
      message: 'Codex Agent completed and a text node was created.',
      startedAt,
      endedAt,
      durationMs: Date.parse(endedAt) - Date.parse(startedAt),
    });

    return {
      ok: true,
      outputs: {
        text: [content],
        textOutput: content,
      },
      createdNodeIds: [textNode.id],
    };
  } catch (error) {
    const endedAt = new Date().toISOString();
    const message = error instanceof Error ? error.message : 'Codex Sidecar request failed.';
    context.addLog({
      id: createCanvasRuntimeId('log'),
      nodeId: 'output',
      providerName,
      model,
      status: 'failed',
      message: 'Codex Agent request failed',
      startedAt,
      endedAt,
      durationMs: Date.parse(endedAt) - Date.parse(startedAt),
      error: message,
    });
    return { ok: false, error: message };
  }
}
