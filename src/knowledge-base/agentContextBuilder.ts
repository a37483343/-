import type { CanvasEdgeData, CanvasNodeData } from '../types';
import {
  createAgentContextBudgetConfig,
  createBudgetUsage,
  resolveInputBudgetTokens,
} from './contextBudget';
import { listKnowledge } from './knowledgeStore';
import { listMemories } from './memoryStore';
import { listPromptTemplates } from './promptTemplateStore';
import { clampTextToTokenBudget, estimateTokens } from './tokenEstimate';
import type {
  AgentContextBuildInput,
  AgentContextBuildResult,
  AgentContextBudgetConfig,
  AgentContextBudgetSectionUsage,
  AgentContextRetrievalMode,
  AgentContextSource,
  AgentTaskType,
  KnowledgeSearchResult,
} from './types';
import { searchKnowledgeWithFutureVectorFallback } from './vectorSearchAdapter';
import { DEFAULT_WORKFLOW_TEMPLATES } from './workflowTemplates';

const MAX_NODE_TEXT_TOKENS = 360;

interface BudgetedText {
  text: string;
  tokens: number;
  truncated: boolean;
}

function textForNode(node: CanvasNodeData) {
  return [node.prompt, node.textOutput].filter(Boolean).join('\n\n').trim();
}

function connectedNodes(currentNode: CanvasNodeData | undefined, nodes: CanvasNodeData[], edges: CanvasEdgeData[]) {
  if (!currentNode) {
    return [];
  }
  const connectedIds = new Set<string>();
  edges.forEach((edge) => {
    if (edge.toNodeId === currentNode.id) {
      connectedIds.add(edge.fromNodeId);
    }
    if (edge.fromNodeId === currentNode.id) {
      connectedIds.add(edge.toNodeId);
    }
  });
  return nodes.filter((node) => connectedIds.has(node.id));
}

function formatSection(title: string, content: string, budget: number): BudgetedText {
  const raw = [title, content].filter(Boolean).join('\n\n');
  return clampTextToTokenBudget(raw, budget);
}

function formatNodeSection(
  currentNode: CanvasNodeData | undefined,
  adjacentNodes: CanvasNodeData[],
  budget: number,
): BudgetedText {
  const sections = [];
  if (currentNode) {
    const currentContent = textForNode(currentNode);
    const clampedContent = currentContent
      ? clampTextToTokenBudget(currentContent, MAX_NODE_TEXT_TOKENS).text
      : '';
    sections.push([
      '### Current node',
      `id: ${currentNode.id}`,
      `type: ${currentNode.type}`,
      `title: ${currentNode.title}`,
      clampedContent ? `content:\n${clampedContent}` : '',
    ].filter(Boolean).join('\n'));
  }

  if (adjacentNodes.length) {
    sections.push([
      '### Adjacent nodes',
      ...adjacentNodes.map((node) => {
        const content = textForNode(node);
        const clampedContent = content
          ? clampTextToTokenBudget(content, Math.floor(MAX_NODE_TEXT_TOKENS * 0.7)).text
          : '';
        return [
          `- ${node.title} (${node.type}, ${node.id})`,
          clampedContent ? `  ${clampedContent}` : '',
        ].filter(Boolean).join('\n');
      }),
    ].join('\n'));
  }

  return formatSection('## Canvas context', sections.join('\n\n') || 'No current node.', budget);
}

function taskTags(taskType?: AgentTaskType) {
  if (!taskType || taskType === 'custom') {
    return [];
  }
  return [taskType, 'workflow'];
}

function normalizeKnowledgeLimit(value: number | undefined, fallback: number) {
  if (!Number.isFinite(value)) {
    return fallback;
  }
  return Math.max(1, Math.min(12, Math.round(value ?? fallback)));
}

function isRelatedToNode(result: KnowledgeSearchResult, relatedNodeIds: string[]) {
  if (!relatedNodeIds.length) {
    return false;
  }
  const relatedNodeSet = new Set(relatedNodeIds);
  return result.record.relatedNodeIds.some((id) => relatedNodeSet.has(id));
}

async function buildMergedResults(
  input: AgentContextBuildInput,
  relatedNodeIds: string[],
  keyword: string,
  maxSources: number,
  options: { connectedOnly?: boolean } = {},
) {
  const [directMatches, taggedMatches] = await Promise.all([
    searchKnowledgeWithFutureVectorFallback({
      projectId: input.projectId,
      keyword,
      relatedNodeIds,
      taskType: input.taskType ?? 'all',
      limit: input.limit ?? maxSources,
    }),
    taskTags(input.taskType).length
      ? searchKnowledgeWithFutureVectorFallback({
        projectId: input.projectId,
        tags: taskTags(input.taskType),
        limit: Math.min(4, maxSources),
      })
      : Promise.resolve([]),
  ]);

  if (options.connectedOnly) {
    return directMatches
      .filter((result) => isRelatedToNode(result, relatedNodeIds))
      .map((result) => ({
        ...result,
        score: result.score + contextPriorityBonus(result, relatedNodeIds),
      }))
      .sort((a, b) => b.score - a.score || Date.parse(b.record.updatedAt) - Date.parse(a.record.updatedAt))
      .slice(0, maxSources);
  }

  const memories = [
    ...listMemories(input.projectId, 'project'),
    ...listMemories(input.projectId, 'session'),
  ].slice(0, 6).map((record) => ({ record, score: 6, matchedFields: ['memory'] }));
  const promptTemplates = listPromptTemplates(input.projectId)
    .slice(0, 4)
    .map((record) => ({ record, score: 4, matchedFields: ['template'] }));
  const knowledgeRecords = listKnowledge(input.projectId).filter((record) => !record.metadata?.obsidianDeleted);
  const recentlyIngested = knowledgeRecords
    .filter((record) => record.metadata?.lastIngestedAt)
    .slice(0, 5)
    .map((record) => ({ record, score: 5, matchedFields: ['recent-ingestion'] }));
  const acceptedCases = knowledgeRecords
    .filter((record) => record.metadata?.rating === 'positive' || record.tags.includes('accepted-case'))
    .slice(0, 4)
    .map((record) => ({ record, score: 7, matchedFields: ['accepted-case'] }));
  const avoidRules = knowledgeRecords
    .filter((record) => record.metadata?.rating === 'negative' || record.tags.includes('avoid-rule'))
    .slice(0, 4)
    .map((record) => ({ record, score: 6, matchedFields: ['avoid-rule'] }));

  const merged = new Map([...directMatches, ...taggedMatches, ...memories, ...promptTemplates, ...recentlyIngested, ...acceptedCases, ...avoidRules].map((result) => [
    result.record.id,
    result,
  ]));

  return Array.from(merged.values())
    .map((result) => ({
      ...result,
      score: result.score + contextPriorityBonus(result, relatedNodeIds),
    }))
    .sort((a, b) => b.score - a.score || Date.parse(b.record.updatedAt) - Date.parse(a.record.updatedAt))
    .slice(0, maxSources);
}

function contextPriorityBonus(result: KnowledgeSearchResult, relatedNodeIds: string[]) {
  let bonus = 0;
  const relatedNodeSet = new Set(relatedNodeIds);
  if (result.record.relatedNodeIds.some((id) => relatedNodeSet.has(id))) {
    bonus += 16;
  }
  if (result.record.metadata?.lastIngestedAt) {
    const ageHours = (Date.now() - Date.parse(result.record.metadata.lastIngestedAt)) / 36e5;
    bonus += ageHours < 24 ? 7 : ageHours < 168 ? 4 : 1;
  }
  bonus += Math.min(result.record.metadata?.ingestCount ?? 0, 5);
  if (result.record.metadata?.rating === 'positive' || result.record.tags.includes('accepted-case')) {
    bonus += 8;
  }
  if (result.record.metadata?.rating === 'negative' || result.record.tags.includes('avoid-rule')) {
    bonus += 6;
  }
  if (result.record.metadata?.source === 'obsidian') {
    bonus += 3;
    if (result.matchedFields.includes('obsidian')) {
      bonus += 6;
    }
    if (result.record.metadata.headingPath?.length) {
      bonus += 2;
    }
    if (result.record.metadata.wikilinks?.length) {
      bonus += 1;
    }
  }
  return bonus;
}

function retrievalModeForResult(result: KnowledgeSearchResult): AgentContextRetrievalMode {
  const matchedFields = new Set(result.matchedFields);
  if (matchedFields.has('vector')) {
    return matchedFields.size > 1 ? 'hybrid' : 'vector';
  }
  if (matchedFields.has('memory')) {
    return 'memory';
  }
  if (matchedFields.has('template')) {
    return 'template';
  }
  if (matchedFields.has('recent-ingestion')) {
    return 'recent';
  }
  if (matchedFields.has('accepted-case') || matchedFields.has('avoid-rule')) {
    return 'feedback';
  }
  if (matchedFields.size > 0) {
    return 'keyword';
  }
  return 'unknown';
}

function workflowTemplateSection(taskType?: AgentTaskType) {
  const templates = DEFAULT_WORKFLOW_TEMPLATES.filter((template) => !taskType || taskType === 'custom' || template.taskType === taskType);
  if (!templates.length) {
    return 'No workflow template selected.';
  }
  return templates.slice(0, 2).map((template) => [
    `### ${template.title}`,
    `taskType: ${template.taskType}`,
    template.description,
    template.taskPrompt,
  ].join('\n')).join('\n\n');
}

function formatKnowledgeResult(
  result: KnowledgeSearchResult,
  index: number,
  remainingBudget: number,
  maxTokensPerSource: number,
  showSources: boolean,
) {
  const summary = result.record.summary
    ? clampTextToTokenBudget(result.record.summary, 120).text
    : '';
  const obsidianSource = result.record.metadata?.source === 'obsidian'
    ? [
      result.record.metadata.vaultName ? `vault: ${result.record.metadata.vaultName}` : '',
      result.record.metadata.sourcePath ? `path: ${result.record.metadata.sourcePath}` : '',
      result.record.metadata.headingPath?.length ? `heading: ${result.record.metadata.headingPath.join(' / ')}` : '',
      result.record.metadata.wikilinks?.length ? `links: ${result.record.metadata.wikilinks.slice(0, 8).join(', ')}` : '',
    ].filter(Boolean).join('\n')
    : '';
  const metadata = showSources
    ? [
      `type: ${result.record.type}`,
      result.record.metadata?.source ? `source: ${result.record.metadata.source}` : '',
      obsidianSource,
      result.record.tags.length ? `tags: ${result.record.tags.join(', ')}` : '',
      result.record.metadata?.scope ? `scope: ${result.record.metadata.scope}` : '',
      result.record.metadata?.taskType ? `taskType: ${result.record.metadata.taskType}` : '',
      `score: ${result.score.toFixed(1)}`,
      result.matchedFields.length ? `matched: ${result.matchedFields.join(', ')}` : '',
      summary ? `summary: ${summary}` : '',
    ].filter(Boolean).join('\n')
    : [
      `type: ${result.record.type}`,
      result.record.metadata?.source ? `source: ${result.record.metadata.source}` : '',
      obsidianSource,
      result.record.tags.length ? `tags: ${result.record.tags.join(', ')}` : '',
      summary ? `summary: ${summary}` : '',
    ].filter(Boolean).join('\n');
  const header = `### ${index}. ${showSources ? result.record.title : `知识片段 ${index}`}\n${metadata}`;
  const headerTokens = estimateTokens(header);
  const contentBudget = Math.min(
    maxTokensPerSource,
    Math.max(80, remainingBudget - headerTokens - 12),
  );
  const content = clampTextToTokenBudget(result.record.content, contentBudget);
  const text = [header, content.text].filter(Boolean).join('\n');
  const tokens = estimateTokens(text);

  return {
    text,
    tokens,
    truncated: content.truncated,
  };
}

function formatKnowledgeSection(
  results: KnowledgeSearchResult[],
  config: AgentContextBudgetConfig,
  options: { enabled: boolean; connectedOnly: boolean; showSources: boolean },
) {
  const title = '## Knowledge and memory';
  const titleTokens = estimateTokens(title);
  let remaining = Math.max(0, config.knowledgeTokens - titleTokens);
  const blocks: string[] = [];
  const sources: AgentContextSource[] = [];
  let truncated = false;

  if (!options.enabled) {
    const text = `${title}\n\nKnowledge reading is disabled for this Agent node. Use only the canvas context.`;
    return {
      text,
      tokens: estimateTokens(text),
      sources,
      truncated: false,
    };
  }

  if (!results.length) {
    const emptyReason = options.connectedOnly
      ? 'No matching knowledge from connected nodes.'
      : 'No matching knowledge.';
    return {
      text: `${title}\n\n${emptyReason}`,
      tokens: estimateTokens(`${title}\n\n${emptyReason}`),
      sources,
      truncated: false,
    };
  }

  for (const result of results) {
    if (remaining < 120) {
      truncated = true;
      break;
    }

    const formatted = formatKnowledgeResult(
      result,
      blocks.length + 1,
      remaining,
      config.maxTokensPerSource,
      options.showSources,
    );
    if (formatted.tokens > remaining) {
      truncated = true;
      break;
    }

    blocks.push(formatted.text);
    remaining -= formatted.tokens;
    truncated = truncated || formatted.truncated;
    sources.push({
      id: result.record.id,
      title: result.record.title,
      type: result.record.type,
      score: result.score,
      retrievalMode: retrievalModeForResult(result),
      tokens: formatted.tokens,
      matchedFields: result.matchedFields,
    });
  }

  if (!blocks.length) {
    const text = `${title}\n\nKnowledge omitted because the context budget is exhausted.`;
    return {
      text,
      tokens: estimateTokens(text),
      sources,
      truncated: true,
    };
  }

  const text = `${title}\n\n${blocks.join('\n\n')}`;
  return {
    text,
    tokens: estimateTokens(text),
    sources,
    truncated,
  };
}

function executionContract(toolContract?: string) {
  return [
    'Use Plan -> Action -> Observation -> Result.',
    toolContract?.trim() || 'Use only the available canvas tools conceptually: read nodes, create text nodes, update nodes, and connect nodes.',
    'Prefer creating canvas-ready text output. Keep node IDs and source titles when referencing canvas content.',
  ].join('\n');
}

function buildSectionUsage(name: string, budget: number, result: BudgetedText): AgentContextBudgetSectionUsage {
  return {
    name,
    budget,
    tokens: result.tokens,
    truncated: result.truncated,
  };
}

export async function buildAgentContext(input: AgentContextBuildInput): Promise<AgentContextBuildResult> {
  const requestedKnowledgeLimit = normalizeKnowledgeLimit(input.knowledgeLimit, input.limit ?? 5);
  const config = createAgentContextBudgetConfig({
    ...input.budget,
    maxSources: requestedKnowledgeLimit,
  });
  const knowledgeEnabled = input.knowledgeEnabled !== false;
  const knowledgeScope = input.knowledgeScope ?? 'project';
  const connectedOnly = knowledgeScope === 'connected';
  const showKnowledgeSources = input.knowledgeShowSources !== false;
  const adjacentNodes = connectedNodes(input.currentNode, input.nodes, input.edges);
  const adjacentNodeIds = adjacentNodes.map((node) => node.id);
  const relatedNodeIds = [
    input.currentNode?.id,
    ...adjacentNodeIds,
  ].filter(Boolean) as string[];
  const nodeText = [
    input.currentNode?.title,
    input.currentNode ? textForNode(input.currentNode) : '',
    ...adjacentNodes.flatMap((node) => [node.title, textForNode(node)]),
  ].filter(Boolean).join('\n');
  const keyword = [input.userInput, nodeText].filter(Boolean).join('\n');
  const knowledgeSearchNodeIds = connectedOnly ? adjacentNodeIds : relatedNodeIds;
  const results = knowledgeEnabled
    ? await buildMergedResults(input, knowledgeSearchNodeIds, keyword, config.maxSources, {
      connectedOnly,
    })
    : [];

  const userTask = formatSection(
    '## User task',
    [input.userInput || 'No user task provided.', input.taskType ? `Task type: ${input.taskType}` : ''].filter(Boolean).join('\n'),
    config.userTaskTokens,
  );
  const workflowTemplates = formatSection(
    '## Workflow template guidance',
    workflowTemplateSection(input.taskType),
    config.workflowTemplateTokens,
  );
  const canvasContext = formatNodeSection(input.currentNode, adjacentNodes, config.canvasTokens);
  const knowledge = formatKnowledgeSection(results, config, {
    enabled: knowledgeEnabled,
    connectedOnly,
    showSources: showKnowledgeSources,
  });
  const contract = formatSection(
    '## Execution contract',
    executionContract(input.toolContract),
    config.executionContractTokens,
  );
  const sectionUsage = [
    buildSectionUsage('user-task', config.userTaskTokens, userTask),
    buildSectionUsage('workflow-template', config.workflowTemplateTokens, workflowTemplates),
    buildSectionUsage('canvas', config.canvasTokens, canvasContext),
    {
      name: 'knowledge',
      budget: config.knowledgeTokens,
      tokens: knowledge.tokens,
      truncated: knowledge.truncated,
    },
    buildSectionUsage('execution-contract', config.executionContractTokens, contract),
  ];
  const rawContextText = [
    '# Agent Context',
    userTask.text,
    workflowTemplates.text,
    canvasContext.text,
    knowledge.text,
    contract.text,
  ].join('\n\n');
  const finalContext = clampTextToTokenBudget(rawContextText, resolveInputBudgetTokens(config));
  const usage = createBudgetUsage(config, sectionUsage);

  return {
    contextText: finalContext.text,
    sources: knowledge.sources,
    connectedNodeIds: relatedNodeIds,
    budget: {
      ...usage,
      totalTokens: finalContext.tokens,
      truncated: usage.truncated || finalContext.truncated,
    },
  };
}
