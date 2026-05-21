import type { CanvasEdgeData, CanvasNodeData } from '../types';
import { searchKnowledge } from './knowledgeSearch';
import { listMemories } from './memoryStore';
import { listPromptTemplates } from './promptTemplateStore';
import { DEFAULT_WORKFLOW_TEMPLATES } from './workflowTemplates';
import type { AgentContextBuildInput, AgentContextBuildResult, AgentTaskType } from './types';

const MAX_CONTEXT_CHARS = 12000;
const MAX_NODE_TEXT_CHARS = 700;
const MAX_KNOWLEDGE_CHARS = 1200;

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

function truncate(value: string, max = MAX_KNOWLEDGE_CHARS) {
  if (value.length <= max) {
    return value;
  }
  return `${value.slice(0, max)}\n...`;
}

function formatKnowledgeSection(results: ReturnType<typeof searchKnowledge>) {
  if (!results.length) {
    return 'No matching knowledge.';
  }
  return results.map(({ record }, index) => [
    `### ${index + 1}. ${record.title}`,
    `type: ${record.type}`,
    record.tags.length ? `tags: ${record.tags.join(', ')}` : '',
    record.metadata?.scope ? `scope: ${record.metadata.scope}` : '',
    record.metadata?.taskType ? `taskType: ${record.metadata.taskType}` : '',
    record.summary ? `summary: ${record.summary}` : '',
    truncate(record.content),
  ].filter(Boolean).join('\n')).join('\n\n');
}

function formatNodeSection(currentNode: CanvasNodeData | undefined, adjacentNodes: CanvasNodeData[]) {
  const sections = [];
  if (currentNode) {
    sections.push([
      '### Current node',
      `id: ${currentNode.id}`,
      `type: ${currentNode.type}`,
      `title: ${currentNode.title}`,
      textForNode(currentNode) ? `content:\n${truncate(textForNode(currentNode), MAX_NODE_TEXT_CHARS)}` : '',
    ].filter(Boolean).join('\n'));
  }

  if (adjacentNodes.length) {
    sections.push([
      '### Adjacent nodes',
      ...adjacentNodes.map((node) => [
        `- ${node.title} (${node.type}, ${node.id})`,
        textForNode(node) ? `  ${truncate(textForNode(node), MAX_NODE_TEXT_CHARS)}` : '',
      ].filter(Boolean).join('\n')),
    ].join('\n'));
  }

  return sections.join('\n\n') || 'No current node.';
}

function taskTags(taskType?: AgentTaskType) {
  if (!taskType || taskType === 'custom') {
    return [];
  }
  return [taskType, 'workflow'];
}

function buildMergedResults(input: AgentContextBuildInput, relatedNodeIds: string[], keyword: string) {
  const directMatches = searchKnowledge({
    projectId: input.projectId,
    keyword,
    relatedNodeIds,
    taskType: input.taskType ?? 'all',
    limit: input.limit ?? 8,
  });
  const taggedMatches = taskTags(input.taskType).length
    ? searchKnowledge({
      projectId: input.projectId,
      tags: taskTags(input.taskType),
      limit: 4,
    })
    : [];
  const memories = [
    ...listMemories(input.projectId, 'project'),
    ...listMemories(input.projectId, 'session'),
  ].slice(0, 6).map((record) => ({ record, score: 6, matchedFields: ['memory'] }));
  const promptTemplates = listPromptTemplates(input.projectId)
    .slice(0, 4)
    .map((record) => ({ record, score: 4, matchedFields: ['type'] }));

  const merged = new Map([...directMatches, ...taggedMatches, ...memories, ...promptTemplates].map((result) => [
    result.record.id,
    result,
  ]));

  return Array.from(merged.values())
    .sort((a, b) => b.score - a.score || Date.parse(b.record.updatedAt) - Date.parse(a.record.updatedAt))
    .slice(0, input.limit ?? 12);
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

export function buildAgentContext(input: AgentContextBuildInput): AgentContextBuildResult {
  const adjacentNodes = connectedNodes(input.currentNode, input.nodes, input.edges);
  const relatedNodeIds = [
    input.currentNode?.id,
    ...adjacentNodes.map((node) => node.id),
  ].filter(Boolean) as string[];
  const nodeText = [
    input.currentNode?.title,
    input.currentNode ? textForNode(input.currentNode) : '',
    ...adjacentNodes.flatMap((node) => [node.title, textForNode(node)]),
  ].filter(Boolean).join('\n');
  const keyword = [input.userInput, nodeText].filter(Boolean).join('\n');
  const results = buildMergedResults(input, relatedNodeIds, keyword);
  const contextText = [
    '# Agent Context',
    '## User task',
    input.userInput || 'No user task provided.',
    input.taskType ? `Task type: ${input.taskType}` : '',
    '## Workflow template guidance',
    workflowTemplateSection(input.taskType),
    '## Canvas context',
    formatNodeSection(input.currentNode, adjacentNodes),
    '## Knowledge and memory',
    formatKnowledgeSection(results),
    '## Execution contract',
    'Use Plan -> Action -> Observation -> Result. Use only the available canvas tools conceptually: read nodes, create text nodes, update nodes, and connect nodes. Prefer creating canvas-ready text output. Keep node IDs and source titles when referencing canvas content.',
  ].filter(Boolean).join('\n\n');

  return {
    contextText: truncate(contextText, MAX_CONTEXT_CHARS),
    sources: results.map((result) => ({
      id: result.record.id,
      title: result.record.title,
      type: result.record.type,
      score: result.score,
    })),
    connectedNodeIds: relatedNodeIds,
  };
}
