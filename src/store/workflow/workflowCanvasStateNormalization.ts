import type {
  CanvasEdgeData,
  CanvasGenerationHistoryItem,
  CanvasNodeData,
  CanvasPrefs,
  CanvasViewMode,
} from '../../types';
import { PORTS } from '../../canvas/nodeRegistry';
import { isMetaInstructionNodeType } from '../../canvas/metaInstructionKinds';
import { normalizeReferenceInputHandles } from '../../canvas/referenceInputSlots';
import { buildCanvasEdge } from './workflowCanvasEdgeNormalization';
import { createCanvasNode, normalizeCanvasNodeType } from './workflowCanvasNodeFactory';
import { normalizeAgentConfig, normalizeGenerationConfig } from './workflowNodeConfigNormalization';
import { normalizeCanvasImageEditState, normalizeMetaInstructionState } from './workflowImageEditStateNormalization';
import { normalizeMultiAngleState } from '../../canvas/features/multi-angle';
import { normalizeCanvasPoint, normalizeCanvasSize } from './workflowViewportNormalization';
import { createWorkflowId } from './workflowIds';
import {
  COLLAPSED_IMAGE_PREVIEW_SIZE,
  defaultCanvasPrefs,
  nodeDefaults,
} from './workflowDefaults';
import { isRecord } from './workflowStateUtils';
import { migrateLegacyCanvasNodeRecords } from './workflowLegacyCompatibility';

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
    }));
}

function normalizeNodeReferenceAssetIds(assetIds?: string[]) {
  const normalized = Array.from(new Set((Array.isArray(assetIds) ? assetIds : [])
    .map((assetId) => typeof assetId === 'string' ? assetId.trim() : '')
    .filter(Boolean)));
  return normalized.length ? normalized : undefined;
}

export function normalizeCanvasNodes(nodes: unknown, fallback: CanvasNodeData[]) {
  const rawNodes = Array.isArray(nodes) ? nodes : fallback;
  const sourceNodes = migrateLegacyCanvasNodeRecords(rawNodes);
  const normalized = sourceNodes.flatMap((sourceNode) => {
    if (!isRecord(sourceNode)) {
      return [];
    }

    const node = { ...sourceNode } as Partial<CanvasNodeData> & Record<string, unknown>;
    delete node[['smart', 'Layer', 'State'].join('')];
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
      multiAngleState: normalizeMultiAngleState(node.multiAngleState),
      metaInstructionState: isMetaInstructionNodeType(type)
        ? normalizeMetaInstructionState(node.metaInstructionState)
        : node.metaInstructionState,
      referencedAssetIds: normalizeNodeReferenceAssetIds(node.referencedAssetIds),
      status: normalizeCanvasNodeStatus(node.status),
      createdAt: typeof node.createdAt === 'string' ? node.createdAt : new Date().toISOString(),
      updatedAt: typeof node.updatedAt === 'string' ? node.updatedAt : new Date().toISOString(),
    }];
  });
  if (!normalized.length) {
    return rawNodes.length ? fallback : [];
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

function normalizeCanvasViewMode(mode?: unknown): CanvasViewMode {
  if (mode === 'Flow' || mode === 'Prototype' || mode === 'Preview') {
    return mode;
  }
  return 'Canvas';
}

export function normalizeCanvasPrefs(prefs?: Partial<CanvasPrefs>): CanvasPrefs {
  return {
    compactTopbar: prefs?.compactTopbar ?? defaultCanvasPrefs.compactTopbar,
    reduceTransparency: prefs?.reduceTransparency ?? defaultCanvasPrefs.reduceTransparency,
    showMinimap: prefs?.showMinimap ?? defaultCanvasPrefs.showMinimap,
    viewMode: normalizeCanvasViewMode(prefs?.viewMode),
  };
}
