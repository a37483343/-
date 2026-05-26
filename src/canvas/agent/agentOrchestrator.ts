import { buildAgentContext } from '../../knowledge-base/agentContextBuilder';
import type { AgentContextSource } from '../../knowledge-base/types';
import { listKnowledge, upsertKnowledge } from '../../knowledge-base/knowledgeStore';
import { prepareProjectKnowledgeVectorSearch, type KnowledgeVectorIndexStatus } from '../../knowledge-base/knowledgeVectorSearch';
import { callLLM, type ProviderConfig } from '../../services/llm';
import type { CanvasNodeData, CanvasRunContext, CanvasRunResult, RunLogKnowledgeSource } from '../../types';
import {
  buildMetaInstructionPlannerMessages,
  extractRequestedBranchCount,
  parseMetaInstructionPlan,
} from '../metaInstructionNode';
import { createCanvasAgentToolRegistry } from './agentTools';
import { routeAgentIntent } from './intentRouter';
import { createAgentBudgetForModel } from './modelContext';

const DEFAULT_AGENT_OUTPUT_TOKENS = 4096;

function createCanvasRuntimeId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function toRunLogKnowledgeSources(sources: AgentContextSource[]): RunLogKnowledgeSource[] {
  return sources.map((source) => ({
    id: source.id,
    title: source.title,
    type: source.type,
    retrievalMode: source.retrievalMode,
    score: source.score,
    tokens: source.tokens,
    matchedFields: source.matchedFields,
  }));
}

function summarizeRetrievalModes(sources: AgentContextSource[]) {
  const counts = sources.reduce<Record<string, number>>((summary, source) => {
    summary[source.retrievalMode] = (summary[source.retrievalMode] ?? 0) + 1;
    return summary;
  }, {});

  return [
    counts.hybrid ? `${counts.hybrid} hybrid` : '',
    counts.vector ? `${counts.vector} vector` : '',
    counts.keyword ? `${counts.keyword} keyword` : '',
    counts.memory ? `${counts.memory} memory` : '',
    counts.template ? `${counts.template} template` : '',
    counts.recent ? `${counts.recent} recent` : '',
    counts.feedback ? `${counts.feedback} feedback` : '',
    counts.unknown ? `${counts.unknown} unknown` : '',
  ].filter(Boolean).join(', ') || 'no matches';
}

function describeKnowledgeSearch(status: KnowledgeVectorIndexStatus, sources: AgentContextSource[]) {
  const hitSummary = summarizeRetrievalModes(sources);
  if (status.enabled) {
    return `Knowledge search: vector index ready (${status.indexedChunks} chunk(s)); hits: ${hitSummary}.`;
  }
  if (status.error) {
    return `Knowledge search: keyword fallback; vector unavailable: ${status.error}; hits: ${hitSummary}.`;
  }
  return `Knowledge search: keyword fallback; hits: ${hitSummary}.`;
}

function shouldRunMetaInstructionCanvasTask(input: string) {
  return /通用元指令|元指令|分支|图片生成节点|图像生成节点|场景提示词|产品.*提示词|批量.*图|创建.*节点|生成.*节点/.test(input) &&
    /产品|图片|图像|视觉|场景|提示词|节点|分支/.test(input);
}

function metaInstructionQuestionsText(questions?: string[], summary?: string) {
  const items = questions?.length ? questions : ['请补充产品品类、产品名称、核心功效、目标风格和生成数量。'];
  return [
    summary ? `需要补充：${summary}` : '需要补充以下信息：',
    ...items.map((question, index) => `${index + 1}. ${question}`),
  ].join('\n');
}

function metaInstructionBranchesText(summary: string | undefined, branches: Array<{ title: string; prompt: string }>) {
  return [
    summary || `已生成 ${branches.length} 条图像提示词分支。`,
    '',
    ...branches.map((branch, index) => `${index + 1}. ${branch.title}\n${branch.prompt}`),
  ].join('\n\n').trim();
}

export interface CanvasAgentRunInput {
  node: CanvasNodeData;
  context: CanvasRunContext;
  provider: ProviderConfig;
  model?: string;
  maxTokens?: number;
}

export async function runCanvasAgent({
  node,
  context,
  provider,
  model: requestedModel,
  maxTokens = DEFAULT_AGENT_OUTPUT_TOKENS,
}: CanvasAgentRunInput): Promise<CanvasRunResult> {
  const userInput = node.prompt?.trim() ?? '';
  if (!userInput) {
    const startedAt = new Date().toISOString();
    context.addLog({
      id: createCanvasRuntimeId('log'),
      nodeId: 'output',
      providerName: provider.profileName,
      model: requestedModel || provider.model,
      status: 'failed',
      message: 'Agent preflight failed',
      startedAt,
      endedAt: startedAt,
      durationMs: 0,
      error: 'Please enter an Agent task in the node prompt.',
    });
    return { ok: false, error: 'Please enter an Agent task in the node prompt.' };
  }

  const model = requestedModel || provider.model;
  const startedAt = new Date().toISOString();
  context.updateNode(node.id, { status: 'running', error: undefined });

  const tools = createCanvasAgentToolRegistry(node, context);
  const intent = routeAgentIntent(node.title, userInput, tools.descriptors);
  const projectKnowledgeCount = listKnowledge(context.projectId).length;
  const vectorIndex = await prepareProjectKnowledgeVectorSearch(context.projectId, provider);
  const agentContext = await buildAgentContext({
    projectId: context.projectId,
    currentNode: node,
    nodes: context.nodes,
    edges: context.edges,
    userInput,
    taskType: intent.taskType,
    budget: createAgentBudgetForModel(model, maxTokens),
    toolContract: tools.contractText,
  });

  context.addLog({
    id: createCanvasRuntimeId('log'),
    nodeId: 'output',
    providerName: provider.profileName,
    model,
    status: 'started',
    message: `Plan: Agent task "${node.title}" (${intent.taskType}) will use ${agentContext.sources.length} knowledge source(s), ${agentContext.budget.totalTokens}/${agentContext.budget.inputBudgetTokens} input tokens. Project knowledge: ${projectKnowledgeCount} record(s). ${projectKnowledgeCount ? '' : 'No uploaded knowledge yet; using canvas context only. '}${describeKnowledgeSearch(vectorIndex, agentContext.sources)}`,
    startedAt,
    knowledgeSources: toRunLogKnowledgeSources(agentContext.sources),
    contextUsage: {
      totalTokens: agentContext.budget.totalTokens,
      inputBudgetTokens: agentContext.budget.inputBudgetTokens,
      truncated: agentContext.budget.truncated,
    },
  });
  context.addLog({
    id: createCanvasRuntimeId('log'),
    nodeId: 'output',
    providerName: provider.profileName,
    model,
    status: 'started',
    message: `Action: routing intent through ${intent.preferredTools.join(', ') || 'model-only'} and calling model ${model}.${vectorIndex.error ? ` Vector index skipped: ${vectorIndex.error}` : ''}`,
    startedAt,
  });

  if (shouldRunMetaInstructionCanvasTask(userInput)) {
    const branchCount = extractRequestedBranchCount(userInput, node.generationConfig?.count ?? 5);
    const plannerResult = await callLLM({
      provider: provider.providerType,
      baseUrl: provider.baseUrl,
      apiKey: provider.apiKey,
      model,
      messages: buildMetaInstructionPlannerMessages({
        branchCount,
        source: [
          'Agent 任务：',
          userInput,
          '',
          '可用画布与知识库上下文：',
          agentContext.contextText,
        ].join('\n'),
      }),
      temperature: 0.42,
      maxTokens,
      timeoutMs: 60000,
    });
    const endedAt = new Date().toISOString();

    if (!plannerResult.ok || !plannerResult.content?.trim()) {
      context.addLog({
        id: createCanvasRuntimeId('log'),
        nodeId: 'output',
        providerName: provider.profileName,
        model,
        status: 'failed',
        message: 'Agent meta-instruction planning failed',
        startedAt,
        endedAt,
        durationMs: Date.parse(endedAt) - Date.parse(startedAt),
        error: plannerResult.error,
      });
      return { ok: false, error: plannerResult.error ?? 'Agent meta-instruction planning failed' };
    }

    const plan = parseMetaInstructionPlan(plannerResult.content);
    if (!plan) {
      const error = 'Agent 没有返回可解析的通用元指令 JSON 规划。';
      context.addLog({
        id: createCanvasRuntimeId('log'),
        nodeId: 'output',
        providerName: provider.profileName,
        model,
        status: 'failed',
        message: 'Agent meta-instruction parse failed',
        startedAt,
        endedAt,
        durationMs: Date.parse(endedAt) - Date.parse(startedAt),
        error,
      });
      return { ok: false, error };
    }

    if (plan.status === 'needs_clarification') {
      const content = metaInstructionQuestionsText(plan.questions, plan.summary);
      const observation = tools.canvas.createTextNode('Agent clarification', content);
      context.addLog({
        id: createCanvasRuntimeId('log'),
        nodeId: 'output',
        providerName: provider.profileName,
        model,
        status: observation.ok ? 'success' : 'failed',
        message: `Observation: ${observation.message}`,
        startedAt,
        endedAt,
        durationMs: Date.parse(endedAt) - Date.parse(startedAt),
      });
      return {
        ok: observation.ok,
        outputs: { text: [content], textOutput: content },
        createdNodeIds: observation.nodeIds ?? [],
        error: observation.ok ? undefined : observation.message,
      };
    }

    const branches = (plan.branches ?? []).slice(0, branchCount);
    if (!branches.length) {
      return { ok: false, error: 'Agent 没有返回可用的分支提示词。' };
    }

    const observation = tools.canvas.createImagePromptBranches(branches);
    const content = metaInstructionBranchesText(plan.summary, branches);
    context.addLog({
      id: createCanvasRuntimeId('log'),
      nodeId: 'output',
      providerName: provider.profileName,
      model,
      status: observation.ok ? 'success' : 'failed',
      message: `Observation: ${observation.message}`,
      startedAt,
      endedAt,
      durationMs: Date.parse(endedAt) - Date.parse(startedAt),
    });

    upsertKnowledge({
      type: 'agent-output',
      title: `${node.title} meta-instruction branches`,
      content,
      tags: ['agent-output', 'meta-instruction', 'auto-save', intent.taskType],
      summary: plan.summary || content,
      relatedNodeIds: [node.id, ...(observation.nodeIds ?? []), ...agentContext.connectedNodeIds],
      metadata: {
        source: 'agent',
        taskType: intent.taskType,
        sourceTask: userInput,
        sourceKnowledgeIds: agentContext.sources.map((source) => source.id),
      },
    }, context.projectId);

    return {
      ok: observation.ok,
      outputs: {
        text: branches.map((branch) => branch.prompt),
        textOutput: content,
      },
      createdNodeIds: observation.nodeIds ?? [],
      error: observation.ok ? undefined : observation.message,
    };
  }

  const result = await callLLM({
    provider: provider.providerType,
    baseUrl: provider.baseUrl,
    apiKey: provider.apiKey,
    model,
    messages: [
      { role: 'system', content: 'You are a canvas Agent. Use the provided knowledge-base context and return a practical result for the current canvas task. Structure the answer with Plan, Action, Observation, and Result sections. When you use knowledge-base material, cite the source titles from the context. If you recommend canvas edits, describe them explicitly; the app will only apply edits through controlled local tools.' },
      { role: 'user', content: agentContext.contextText },
    ],
    temperature: 0.35,
    maxTokens,
    timeoutMs: 60000,
  });
  const endedAt = new Date().toISOString();

  if (!result.ok || !result.content?.trim()) {
    context.addLog({
      id: createCanvasRuntimeId('log'),
      nodeId: 'output',
      providerName: provider.profileName,
      model,
      status: 'failed',
      message: 'Agent task failed',
      startedAt,
      endedAt,
      durationMs: Date.parse(endedAt) - Date.parse(startedAt),
      error: result.error,
    });
    return { ok: false, error: result.error ?? 'Agent task failed' };
  }

  const content = result.content.trim();
  const observation = tools.canvas.createTextNode('Agent output', content);

  context.addLog({
    id: createCanvasRuntimeId('log'),
    nodeId: 'output',
    providerName: provider.profileName,
    model,
    status: observation.ok ? 'success' : 'failed',
    message: `Observation: ${observation.message}`,
    startedAt,
    endedAt,
    durationMs: Date.parse(endedAt) - Date.parse(startedAt),
  });

  upsertKnowledge({
    type: 'agent-output',
    title: `${node.title} output`,
    content,
    tags: ['agent-output', 'auto-save', intent.taskType],
    summary: content,
    relatedNodeIds: [node.id, ...(observation.nodeIds ?? []), ...agentContext.connectedNodeIds],
    metadata: {
      source: 'agent',
      taskType: intent.taskType,
      sourceTask: userInput,
      sourceKnowledgeIds: agentContext.sources.map((source) => source.id),
    },
  }, context.projectId);

  context.addLog({
    id: createCanvasRuntimeId('log'),
    nodeId: 'output',
    providerName: provider.profileName,
    model,
    status: 'success',
    message: `Result: Agent task completed with ${agentContext.sources.length} knowledge source(s). Hits: ${summarizeRetrievalModes(agentContext.sources)}. Context truncated: ${agentContext.budget.truncated ? 'yes' : 'no'}.`,
    startedAt,
    endedAt,
    durationMs: Date.parse(endedAt) - Date.parse(startedAt),
    knowledgeSources: toRunLogKnowledgeSources(agentContext.sources),
    contextUsage: {
      totalTokens: agentContext.budget.totalTokens,
      inputBudgetTokens: agentContext.budget.inputBudgetTokens,
      truncated: agentContext.budget.truncated,
    },
  });

  return {
    ok: true,
    outputs: {
      text: [content],
      textOutput: content,
    },
    createdNodeIds: observation.nodeIds ?? [],
  };
}
