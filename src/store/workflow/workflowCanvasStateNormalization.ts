import type {
  CanvasEdgeData,
  CanvasGenerationHistoryItem,
  CanvasNodeData,
  CanvasPrefs,
  DirectorConfig,
  WorkflowNodeData,
} from '../../types';
import { PORTS } from '../../canvas/nodeRegistry';
import { isMetaInstructionNodeType } from '../../canvas/metaInstructionKinds';
import { normalizeReferenceInputHandles } from '../../canvas/referenceInputSlots';
import { normalizeDirectorWorkbenchProject } from '../../director/directorWorkbenchState';
import { buildCanvasEdge } from './workflowCanvasEdgeNormalization';
import { createCanvasNode, normalizeCanvasNodeType } from './workflowCanvasNodeFactory';
import { normalizeAgentConfig, normalizeGenerationConfig } from './workflowNodeConfigNormalization';
import { normalizeCanvasImageEditState, normalizeMetaInstructionState } from './workflowImageEditStateNormalization';
import { normalizeCanvasPoint, normalizeCanvasSize } from './workflowViewportNormalization';
import { createWorkflowId } from './workflowIds';
import {
  COLLAPSED_IMAGE_PREVIEW_SIZE,
  createDefaultDirector,
  defaultCanvasPrefs,
  defaultNodes,
  nodeDefaults,
} from './workflowDefaults';
import { isRecord } from './workflowStateUtils';

function normalizeCanvasNodeStatus(status?: CanvasNodeData['status']): CanvasNodeData['status'] {
  if (status === 'generating') {
    return 'running';
  }
  if (status === 'failed') {
    return 'error';
  }
  return status ?? 'idle';
}

function normalizeCanvasImagePreviewMode(mode?: CanvasNodeData['imagePreviewMode']) {
  return mode === 'thumbnail' || mode === 'hidden' || mode === 'collapsed' ? mode : undefined;
}

function normalizeExpandedImagePreviewMode(
  mode?: CanvasNodeData['expandedImagePreviewMode'],
): CanvasNodeData['expandedImagePreviewMode'] {
  return mode === 'hidden' ? 'hidden' : 'thumbnail';
}

function normalizeGenerationHistory(history?: CanvasGenerationHistoryItem[]) {
  if (!Array.isArray(history)) {
    return undefined;
  }

  return history
    .filter((item) => item && item.id && item.assetId)
    .map((item) => ({
      ...item,
      status: item.status === 'error' ? 'error' as const : 'success' as const,
    }))
    .slice(0, 30);
}

export function mergeNodes(nodes?: WorkflowNodeData[]) {
  const persisted = new Map(
    (Array.isArray(nodes) ? nodes : [])
      .filter((node): node is WorkflowNodeData => isRecord(node) && typeof node.id === 'string')
      .map((node) => [node.id, node]),
  );
  return defaultNodes.map((node) => {
    const existing = persisted.get(node.id);
    return {
      ...node,
      position: normalizeCanvasPoint(existing?.position, node.position),
      status: existing?.status ?? node.status,
    };
  });
}

export function normalizeDirector(director?: Partial<DirectorConfig>, projectId?: string): DirectorConfig {
  const fallback = createDefaultDirector(projectId);
  return {
    ...fallback,
    ...director,
    projectId: projectId ?? director?.projectId ?? fallback.projectId,
    shotCount: Math.min(Math.max(Number(director?.shotCount ?? 6), 1), 12),
  };
}

function normalizeNodeReferenceAssetIds(assetIds?: string[]) {
  const normalized = Array.from(new Set((Array.isArray(assetIds) ? assetIds : [])
    .map((assetId) => typeof assetId === 'string' ? assetId.trim() : '')
    .filter(Boolean)));
  return normalized.length ? normalized : undefined;
}

export function normalizeCanvasNodes(nodes: CanvasNodeData[] | undefined, fallback: CanvasNodeData[]) {
  const sourceNodes = Array.isArray(nodes) ? nodes : fallback;
  const normalized = sourceNodes.flatMap((sourceNode) => {
    if (!isRecord(sourceNode)) {
      return [];
    }

    const rawTypeValue = (sourceNode as { type?: unknown }).type;
    const rawType = typeof rawTypeValue === 'string' ? rawTypeValue : undefined;
    if (rawType === 'prompt-optimizer' || rawType === 'meta-instruction') {
      return [];
    }

    const node = sourceNode as Partial<CanvasNodeData>;
    const type = normalizeCanvasNodeType(node.type, node);
    const defaults = nodeDefaults(type);
    const generationConfig = normalizeGenerationConfig(node.generationConfig, type, defaults.generationConfig);

    const imagePreviewMode = normalizeCanvasImagePreviewMode(node.imagePreviewMode);
    const normalizedSize = normalizeCanvasSize(node.size, defaults.size);
    const expandedImagePreviewSize = imagePreviewMode === 'collapsed'
      ? normalizeCanvasSize(node.expandedImagePreviewSize, normalizedSize)
      : undefined;

    return [{
      ...node,
      id: typeof node.id === 'string' && node.id.trim() ? node.id : createWorkflowId(type),
      type,
      generationConfig,
      agentConfig: normalizeAgentConfig(node.agentConfig),
      title: node.title || defaults.title,
      position: normalizeCanvasPoint(node.position, { x: 0, y: 0 }),
      size: imagePreviewMode === 'collapsed' ? COLLAPSED_IMAGE_PREVIEW_SIZE : normalizedSize,
      imagePreviewMode,
      expandedImagePreviewMode: imagePreviewMode === 'collapsed'
        ? normalizeExpandedImagePreviewMode(node.expandedImagePreviewMode)
        : undefined,
      expandedImagePreviewSize,
      generationHistory: normalizeGenerationHistory(node.generationHistory),
      imageEditState: normalizeCanvasImageEditState(node.imageEditState),
      metaInstructionState: isMetaInstructionNodeType(type)
        ? normalizeMetaInstructionState(node.metaInstructionState)
        : node.metaInstructionState,
      directorWorkbenchState: type === 'director'
        ? normalizeDirectorWorkbenchProject(node.directorWorkbenchState)
        : node.directorWorkbenchState,
      referencedAssetIds: normalizeNodeReferenceAssetIds(node.referencedAssetIds),
      status: normalizeCanvasNodeStatus(node.status),
      createdAt: typeof node.createdAt === 'string' ? node.createdAt : new Date().toISOString(),
      updatedAt: typeof node.updatedAt === 'string' ? node.updatedAt : new Date().toISOString(),
    }];
  });
  if (!normalized.length) {
    return sourceNodes.length ? fallback : [];
  }
  return normalized.some((node) => node.type === 'model-call')
    ? normalized
    : [createCanvasNode('model-call', { x: 620, y: 110 }), ...normalized];
}

export function normalizeCanvasEdges(edges?: CanvasEdgeData[], nodes?: CanvasNodeData[]) {
  const nodeIds = new Set((nodes ?? []).map((node) => node.id));
  const normalized = (Array.isArray(edges) ? edges : [])
    .filter((edge): edge is CanvasEdgeData => (
      isRecord(edge) &&
      typeof edge.fromNodeId === 'string' &&
      typeof edge.toNodeId === 'string' &&
      nodeIds.has(edge.fromNodeId) &&
      nodeIds.has(edge.toNodeId)
    ))
    .flatMap((edge) => {
      const fromNode = nodes?.find((node) => node.id === edge.fromNodeId);
      const toNode = nodes?.find((node) => node.id === edge.toNodeId);
      const normalizedEdge = fromNode && toNode ? buildCanvasEdge(edge, fromNode, toNode) : undefined;
      return normalizedEdge ? [normalizedEdge] : [];
    });
  return normalizeReferenceInputHandles(normalized, PORTS.generatorReferencesIn);
}

export function normalizeCanvasPrefs(prefs?: Partial<CanvasPrefs>): CanvasPrefs {
  return {
    compactTopbar: prefs?.compactTopbar ?? defaultCanvasPrefs.compactTopbar,
    reduceTransparency: prefs?.reduceTransparency ?? defaultCanvasPrefs.reduceTransparency,
    showMinimap: prefs?.showMinimap ?? defaultCanvasPrefs.showMinimap,
  };
}
