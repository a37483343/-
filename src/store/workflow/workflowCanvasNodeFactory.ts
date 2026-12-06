import type { CanvasNodeData, CanvasNodeType, CanvasPoint } from '../../types';
import { createWorkflowId } from './workflowIds';
import { canvasNodeTypes, nodeDefaults } from './workflowDefaults';

function isCanvasNodeType(type: unknown): type is CanvasNodeType {
  return typeof type === 'string' && canvasNodeTypes.has(type);
}

function fallbackCanvasNodeType(node: Partial<CanvasNodeData>): CanvasNodeType {
  if (node.assetId || node.outputAssetIds?.length) {
    return 'image';
  }
  if (node.textOutput || node.prompt) {
    return 'text';
  }
  return 'model-call';
}

export function normalizeCanvasNodeType(type: unknown, node?: Partial<CanvasNodeData>): CanvasNodeType {
  if (type === 'generator' || type === 'codex-image') {
    return 'model-call';
  }
  if (!isCanvasNodeType(type)) {
    return node ? fallbackCanvasNodeType(node) : 'model-call';
  }
  return type;
}

export function createCanvasNode(type: CanvasNodeType, position: CanvasPoint, patch: Partial<CanvasNodeData> = {}) {
  const now = new Date().toISOString();
  const normalizedType = normalizeCanvasNodeType(type);
  const defaults = nodeDefaults(normalizedType);
  return {
    id: createWorkflowId(normalizedType),
    type: normalizedType,
    title: defaults.title,
    position,
    size: defaults.size,
    prompt: defaults.prompt,
    generationConfig: defaults.generationConfig,
    loopState: normalizedType === 'loop' ? {
      count: 3,
      mode: 'serial',
      enableImage: true,
      enablePrompt: true,
      loopStart: 1,
      batchSize: 1,
      variablePrompt: '',
      ...patch.loopState,
    } : undefined,
    outputAssetIds: [],
    status: 'idle',
    createdAt: now,
    updatedAt: now,
    ...patch,
  } satisfies CanvasNodeData;
}
