import type { CanvasEdgeData, CanvasNodeData } from '../types';
import { upsertKnowledge } from './knowledgeStore';
import type { KnowledgeRecord, KnowledgeType } from './types';

function nodeKnowledgeType(node: CanvasNodeData): KnowledgeType {
  if (node.type === 'prompt' || node.type === 'media-prompt') {
    return 'prompt-template';
  }
  if (node.type === 'result' || node.type === 'image' || node.assetId) {
    return 'asset-info';
  }
  if (node.type === 'agent') {
    return 'project-context';
  }
  return 'canvas-node';
}

function modalityForNode(node: CanvasNodeData) {
  if (node.type === 'result' || node.type === 'image' || node.assetId) {
    return 'image' as const;
  }
  if (node.type === 'audio') {
    return 'audio' as const;
  }
  if (node.type === 'video') {
    return 'video' as const;
  }
  return 'text' as const;
}

function tagsForNode(node: CanvasNodeData) {
  const tags = ['canvas-node', node.type];
  if (node.type === 'prompt' || node.type === 'media-prompt') {
    tags.push('prompt-template');
  }
  if (node.assetId || node.outputAssetIds?.length) {
    tags.push('asset', modalityForNode(node));
  }
  if (node.generationConfig?.mode) {
    tags.push(node.generationConfig.mode);
  }
  return Array.from(new Set(tags));
}

function contentForNode(node: CanvasNodeData) {
  return [
    `Node type: ${node.type}`,
    `Node title: ${node.title}`,
    node.prompt?.trim() ? `Node content:\n${node.prompt.trim()}` : '',
    node.textOutput?.trim() ? `Text output:\n${node.textOutput.trim()}` : '',
    node.assetId ? `Asset ID: ${node.assetId}` : '',
    node.outputAssetIds?.length ? `Output assets: ${node.outputAssetIds.join(', ')}` : '',
  ].filter(Boolean).join('\n\n');
}

export function canvasNodeToKnowledge(node: CanvasNodeData): KnowledgeRecord {
  const now = new Date().toISOString();
  const content = contentForNode(node);
  return {
    id: `canvas-node:${node.id}`,
    type: nodeKnowledgeType(node),
    title: node.title || node.id,
    content,
    tags: tagsForNode(node),
    summary: node.prompt?.trim() || node.textOutput?.trim() || `${node.type} node: ${node.title}`,
    relatedNodeIds: [node.id],
    createdAt: node.createdAt || now,
    updatedAt: node.updatedAt || now,
    metadata: {
      source: 'canvas-sync',
      modality: modalityForNode(node),
    },
  };
}

export function syncCanvasNodeToKnowledge(projectId: string | undefined, node: CanvasNodeData) {
  return upsertKnowledge(canvasNodeToKnowledge(node), projectId);
}

export function syncCanvasGraphToKnowledge(projectId: string | undefined, nodes: CanvasNodeData[], edges: CanvasEdgeData[]) {
  const syncedNodes = nodes.map((node) => syncCanvasNodeToKnowledge(projectId, node));
  const graphSummary = [
    `Canvas nodes: ${nodes.length}`,
    `Canvas edges: ${edges.length}`,
    ...edges.map((edge) => `${edge.fromNodeId} -> ${edge.toNodeId} (${edge.type})`),
  ].join('\n');

  upsertKnowledge({
    id: 'canvas-graph:summary',
    type: 'project-context',
    title: 'Canvas graph summary',
    content: graphSummary,
    tags: ['canvas', 'graph', 'auto-sync'],
    summary: `Current canvas has ${nodes.length} node(s) and ${edges.length} edge(s).`,
    relatedNodeIds: nodes.map((node) => node.id),
    metadata: {
      source: 'canvas-sync',
      scope: 'project',
      modality: 'mixed',
    },
  }, projectId);

  return syncedNodes;
}
