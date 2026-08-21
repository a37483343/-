import { createCanvasNode } from './workflowCanvasNodeFactory';
import { normalizeViewportForCanvas } from './workflowViewportNormalization';
import {
  normalizeCanvasEdges,
  normalizeCanvasNodes,
  normalizeCanvasPrefs,
} from './workflowCanvasStateNormalization';
import {
  defaultCanvasPrefs,
} from './workflowDefaults';
import {
  defaultImageProviders,
  normalizeImageProviders,
  normalizeRunLogs,
} from './workflowImageProviders';
import {
  defaultVideoProviders,
  isSelectableVideoProvider,
  normalizeVideoProviders,
} from './workflowVideoProviders';
import type { PersistedWorkflowState } from './workflowStoreTypes';
import { decodeWorkflowState, WORKFLOW_STATE_SCHEMA_VERSION } from './workflowStateSchema';
import {
  backupProjectCanvasWorkflowRaw,
  PRIMARY_PROJECT_CANVAS_ID,
  readProjectCanvasWorkflowRaw,
  readProjectCanvasWorkflowState,
} from '../../utils/projectCanvasStorage';

export function createDefaultWorkflowState(_projectId?: string): PersistedWorkflowState {
  return {
    schemaVersion: WORKFLOW_STATE_SCHEMA_VERSION,
    viewport: { x: 0, y: 0, zoom: 1 },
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

export function loadWorkflowState(
  projectId?: string,
  canvasId = PRIMARY_PROJECT_CANVAS_ID,
): PersistedWorkflowState {
  const fallback = createDefaultWorkflowState(projectId);
  try {
    const rawPersisted = projectId
      ? readProjectCanvasWorkflowState<unknown>(projectId, canvasId, fallback)
      : fallback;
    const decoded = decodeWorkflowState(rawPersisted);
    if (projectId && decoded.migrated) {
      const raw = readProjectCanvasWorkflowRaw(projectId, canvasId);
      if (raw) backupProjectCanvasWorkflowRaw(projectId, canvasId, raw);
    }
    const persisted = decoded.state;
    const imageProviders = normalizeImageProviders(persisted.imageProviders);
    const videoProviders = normalizeVideoProviders(persisted.videoProviders);
    const canvasNodes = normalizeCanvasNodes(persisted.canvasNodes, createDefaultWorkflowState().canvasNodes);
    const selectedCanvasNodeIds = Array.isArray(persisted.selectedCanvasNodeIds)
      ? persisted.selectedCanvasNodeIds.filter((id) => canvasNodes.some((node) => node.id === id))
      : persisted.selectedCanvasNodeId && canvasNodes.some((node) => node.id === persisted.selectedCanvasNodeId)
        ? [persisted.selectedCanvasNodeId]
        : [];
    const canvasEdges = normalizeCanvasEdges(persisted.canvasEdges, canvasNodes);
    const selectableVideoProviders = videoProviders.filter(isSelectableVideoProvider);
    const activeVideoProviderId = selectableVideoProviders.some((provider) => provider.id === persisted.activeVideoProviderId)
      ? persisted.activeVideoProviderId!
      : (selectableVideoProviders[0]?.id ?? videoProviders[0].id);

    return {
      schemaVersion: WORKFLOW_STATE_SCHEMA_VERSION,
      viewport: normalizeViewportForCanvas(persisted.viewport, fallback.viewport, canvasNodes),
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
      activeVideoProviderId,
    };
  } catch (error) {
    if (projectId) {
      const raw = readProjectCanvasWorkflowRaw(projectId, canvasId);
      if (raw) backupProjectCanvasWorkflowRaw(projectId, canvasId, raw);
    }
    console.error('Unable to load the stored canvas state; using a safe project state instead.', error);
    return fallback;
  }
}
