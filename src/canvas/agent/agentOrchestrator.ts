import { callLLM, type ProviderConfig } from '../../services/llm';
import type { CanvasNodeData, CanvasRunContext, CanvasRunResult } from '../../types';
import { resolveAgentKnowledgeConfig } from './agentKnowledgeConfig';
import {
  countCanvasRuntimeKnowledgeRecords,
  createCanvasRuntimeKnowledgeDisabledStatus,
  prepareCanvasRuntimeKnowledgeSearch,
  saveCanvasRuntimeKnowledgeRecord,
} from '../runtime';
import {
  buildMetaInstructionPlannerMessages,
  extractRequestedBranchCount,
  parseMetaInstructionPlan,
} from '../metaInstructionNode';
import { createCanvasAgentToolRegistry } from './agentTools';
import {
  buildCanvasAgentContextPipeline,
  createCanvasRuntimeId,
  describeAgentKnowledgeSearch,
  describeAgentKnowledgeSetting,
  summarizeAgentRetrievalModes,
  toRunLogKnowledgeSources,
} from './agentContextPipeline';
import { routeAgentIntent } from './intentRouter';

const DEFAULT_AGENT_OUTPUT_TOKENS = 4096;

function shouldRunMetaInstructionCanvasTask(input: string) {
  return /电商海报|海报|分支|图片生成节点|图像生成节点|场景提示词|产品.*提示词|批量.*图|创建.*节点|生成.*节点/.test(input) &&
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
  context.throwIfCancelled?.();

  const tools = createCanvasAgentToolRegistry(node, context);
  const intent = routeAgentIntent(node.title, userInput, tools.descriptors);
  const knowledgeConfig = resolveAgentKnowledgeConfig(node.agentConfig);
  const projectKnowledgeCount = countCanvasRuntimeKnowledgeRecords(context.projectId);
  const vectorIndex = knowledgeConfig.enabled
    ? await prepareCanvasRuntimeKnowledgeSearch(context.projectId, provider)
    : createCanvasRuntimeKnowledgeDisabledStatus();
  context.throwIfCancelled?.();
  const { agentContext } = await buildCanvasAgentContextPipeline({
    node,
    context,
    userInput,
    model,
    maxTokens,
    taskType: intent.taskType,
    knowledgeConfig,
    toolContract: tools.contractText,
  });
  context.throwIfCancelled?.();
  const knowledgeSettingSummary = describeAgentKnowledgeSetting(knowledgeConfig, agentContext.sources.length);

  context.addLog({
    id: createCanvasRuntimeId('log'),
    nodeId: 'output',
    providerName: provider.profileName,
    model,
    status: 'started',
    message: `Plan: Agent task "${node.title}" (${intent.taskType}) will use ${agentContext.sources.length} knowledge source(s), ${agentContext.budget.totalTokens}/${agentContext.budget.inputBudgetTokens} input tokens. Project knowledge: ${projectKnowledgeCount} record(s). ${knowledgeSettingSummary} ${projectKnowledgeCount ? '' : 'No uploaded knowledge yet; using canvas context only. '}${knowledgeConfig.enabled ? describeAgentKnowledgeSearch(vectorIndex, agentContext.sources) : 'Knowledge search skipped.'}`,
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
      signal: context.signal,
    });
    context.throwIfCancelled?.();
    const endedAt = new Date().toISOString();

    if (!plannerResult.ok || !plannerResult.content?.trim()) {
      context.addLog({
        id: createCanvasRuntimeId('log'),
        nodeId: 'output',
        providerName: provider.profileName,
        model,
        status: 'failed',
        message: 'Agent e-commerce poster planning failed',
        startedAt,
        endedAt,
        durationMs: Date.parse(endedAt) - Date.parse(startedAt),
        error: plannerResult.error,
      });
      return { ok: false, error: plannerResult.error ?? 'Agent e-commerce poster planning failed' };
    }

    const plan = parseMetaInstructionPlan(plannerResult.content);
    if (!plan) {
      const error = 'Agent 没有返回可解析的电商海报 JSON 规划。';
      context.addLog({
        id: createCanvasRuntimeId('log'),
        nodeId: 'output',
        providerName: provider.profileName,
        model,
        status: 'failed',
        message: 'Agent e-commerce poster parse failed',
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

    saveCanvasRuntimeKnowledgeRecord({
      type: 'agent-output',
      title: `${node.title} poster branches`,
      content,
      tags: ['agent-output', 'ecommerce-poster', 'auto-save', intent.taskType],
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
      { role: 'system', content: [
        'You are a canvas Agent. Use the provided context and return a practical result for the current canvas task.',
        'Structure the answer with Plan, Action, Observation, and Result sections.',
        knowledgeConfig.enabled
          ? knowledgeConfig.showSources
            ? 'When you use knowledge-base material, cite the source titles from the context.'
            : 'Use knowledge-base material silently; do not add source citations unless the user explicitly asks.'
          : 'Knowledge-base reading is disabled for this node; rely only on the canvas context.',
        'If you recommend canvas edits, describe them explicitly; the app will only apply edits through controlled local tools.',
      ].join(' ') },
      { role: 'user', content: agentContext.contextText },
    ],
    temperature: 0.35,
    maxTokens,
    timeoutMs: 60000,
    signal: context.signal,
  });
  context.throwIfCancelled?.();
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

  saveCanvasRuntimeKnowledgeRecord({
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
    message: `Result: Agent task completed with ${agentContext.sources.length} knowledge source(s). Hits: ${summarizeAgentRetrievalModes(agentContext.sources)}. Context truncated: ${agentContext.budget.truncated ? 'yes' : 'no'}.`,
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
