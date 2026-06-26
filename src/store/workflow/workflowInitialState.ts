import { createCanvasNode } from './workflowCanvasNodeFactory';
import { normalizeViewportForCanvas } from './workflowViewportNormalization';
import {
  mergeNodes,
  normalizeCanvasEdges,
  normalizeCanvasNodes,
  normalizeCanvasPrefs,
  normalizeDirector,
} from './workflowCanvasStateNormalization';
import {
  createDefaultDirector,
  defaultCanvasPrefs,
  defaultEdges,
  defaultNodes,
} from './workflowDefaults';
import {
  defaultImageProviders,
  normalizeImageProviders,
  normalizeRunLogs,
} from './workflowImageProviders';
import {
  defaultVideoProviders,
  normalizeVideoProviders,
} from './workflowVideoProviders';
import { canvasProjectRepository } from '../../utils/projectRepository';
import type { PersistedWorkflowState } from './workflowStoreTypes';

export function createDefaultWorkflowState(projectId?: string): PersistedWorkflowState {
  return {
    nodes: defaultNodes,
    edges: defaultEdges,
    selectedNodeId: 'api',
    viewport: { x: 0, y: 0, zoom: 1 },
    director: createDefaultDirector(projectId),
    modelCall: {
      concurrency: 1,
      retries: 1,
    },
    shots: [],
    selectedShotIds: [],
    logs: [],
    canvasNodes: [
      createCanvasNode('api', { x: -620, y: 220 }),
      createCanvasNode('prompt', { x: 120, y: 220 }),
      createCanvasNode('model-call', { x: 760, y: 210 }, {
        prompt: '\u63cf\u8ff0\u4f60\u60f3\u751f\u6210\u7684\u753b\u9762...',
      }),
      createCanvasNode('result', { x: 1400, y: 220 }),
    ],
    selectedCanvasNodeId: undefined,
    selectedCanvasNodeIds: [],
    canvasEdges: [],
    selectedCanvasEdgeId: undefined,
    canvasPrefs: defaultCanvasPrefs,
    imageProviders: defaultImageProviders,
    activeImageProviderId: defaultImageProviders[0].id,
    videoProviders: defaultVideoProviders,
    activeVideoProviderId: defaultVideoProviders[0].id,
  };
}

export function loadWorkflowState(projectId?: string): PersistedWorkflowState {
  const fallback = createDefaultWorkflowState(projectId);
  const persisted = projectId
    ? canvasProjectRepository.readProjectWorkflowState<Partial<PersistedWorkflowState>>(projectId, fallback)
    : fallback;
  const shots = Array.isArray(persisted.shots) ? persisted.shots : [];
  const shotIds = new Set(shots.map((shot) => shot.id));
  const imageProviders = normalizeImageProviders(persisted.imageProviders);
  const videoProviders = normalizeVideoProviders(persisted.videoProviders);
  const canvasNodes = normalizeCanvasNodes(persisted.canvasNodes, createDefaultWorkflowState().canvasNodes);
  const selectedCanvasNodeIds = Array.isArray(persisted.selectedCanvasNodeIds)
    ? persisted.selectedCanvasNodeIds.filter((id) => canvasNodes.some((node) => node.id === id))
    : persisted.selectedCanvasNodeId && canvasNodes.some((node) => node.id === persisted.selectedCanvasNodeId)
      ? [persisted.selectedCanvasNodeId]
      : [];
  const canvasEdges = normalizeCanvasEdges(persisted.canvasEdges, canvasNodes);

  return {
    nodes: mergeNodes(persisted.nodes),
    edges: Array.isArray(persisted.edges) && persisted.edges.length ? persisted.edges : fallback.edges,
    selectedNodeId: persisted.selectedNodeId ?? fallback.selectedNodeId,
    viewport: normalizeViewportForCanvas(persisted.viewport, fallback.viewport, canvasNodes),
    director: normalizeDirector(persisted.director, projectId),
    modelCall: { ...fallback.modelCall, ...persisted.modelCall },
    shots,
    selectedShotIds: (Array.isArray(persisted.selectedShotIds) ? persisted.selectedShotIds : []).filter((id) => shotIds.has(id)),
    logs: normalizeRunLogs(persisted.logs),
    canvasNodes,
    selectedCanvasNodeId: selectedCanvasNodeIds[0],
    selectedCanvasNodeIds,
    canvasEdges,
    selectedCanvasEdgeId: canvasEdges.some((edge) => edge.id === persisted.selectedCanvasEdgeId)
      ? persisted.selectedCanvasEdgeId
      : undefined,
    canvasPrefs: normalizeCanvasPrefs(persisted.canvasPrefs),
    imageProviders,
    activeImageProviderId: imageProviders.some((provider) => provider.id === persisted.activeImageProviderId)
      ? persisted.activeImageProviderId!
      : imageProviders[0].id,
    videoProviders,
    activeVideoProviderId: videoProviders.some((provider) => provider.id === persisted.activeVideoProviderId)
      ? persisted.activeVideoProviderId!
      : videoProviders[0].id,
  };
}
