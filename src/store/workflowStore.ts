import { create } from 'zustand';
import type {
  CanvasAgentConfig,
  CanvasGenerationConfig,
  CanvasImageAnnotation,
  CanvasImageAnnotationType,
  CanvasImageEditLayerBlendMode,
  CanvasImageEditMaskSnapshot,
  CanvasImageEditState,
  CanvasEdgeData,
  CanvasEdgeHandle,
  CanvasGenerationHistoryItem,
  CanvasMetaInstructionState,
  CanvasNodeData,
  CanvasNodeType,
  CanvasPoint,
  CanvasPrefs,
  CanvasSize,
  CanvasViewport,
  DirectorConfig,
  ImageProviderConfig,
  VideoProviderConfig,
  WorkflowNodeData,
} from '../types';
import {
  normalizeAgentKnowledgeLimit,
  normalizeAgentKnowledgeScope,
} from '../canvas/agent/agentKnowledgeConfig';
import { getPortDefinition, inferEdgePorts, PORTS } from '../canvas/nodeRegistry';
import { isReferenceInputHandle, normalizeReferenceInputHandles, referenceInputHandleForIndex } from '../canvas/referenceInputSlots';
import {
  isMetaInstructionNodeType,
} from '../canvas/metaInstructionKinds';
import { serializeImageLayerTransform } from '../canvas/imageEditing/layerTransform';
import { setProviderSecret } from '../utils/localProviderSecrets';
import {
  canvasProjectRepository,
} from '../utils/projectRepository';
import { timeCanvasPerf } from '../utils/canvasPerf';
import {
  canvasEdgeKey,
  pushCanvasUndoSnapshot,
  sameStringList,
} from './workflow/workflowCanvasHistory';
import {
  COLLAPSED_IMAGE_PREVIEW_SIZE,
  MAX_PERSISTED_CANVAS_COORDINATE,
  MAX_PERSISTED_CANVAS_ZOOM,
  MAX_PERSISTED_NODE_SIZE,
  MIN_PERSISTED_CANVAS_ZOOM,
  RECOVERY_VIEWPORT_PADDING,
  RECOVERY_VIEWPORT_SIZE,
  canvasNodeTypes,
  createDefaultDirector,
  createDefaultGenerationConfig,
  createDefaultTextGenerationConfig,
  createDefaultVideoGenerationConfig,
  defaultCanvasPrefs,
  defaultEdges,
  defaultNodes,
  nodeDefaults,
} from './workflow/workflowDefaults';
import {
  defaultImageProvider,
  defaultImageProviderIds,
  defaultImageProviders,
  geminiImageModels,
  isTransientImageGenerationError,
  normalizeGeminiImageModel,
  normalizeImageModel,
  normalizeImageProviders,
  normalizeProviderImageModel,
  normalizeRunLogs,
  recommendedImageModelList,
} from './workflow/workflowImageProviders';
import {
  normalizeSeedanceDurationSeconds,
  normalizeSeedanceVideoAspectRatio,
  normalizeSeedanceVideoReferenceMode,
} from '../services/seedanceVideoSpec';
import {
  defaultVideoProviders,
  isTransientVideoGenerationError,
  normalizeVideoModel,
  normalizeVideoProviders,
  normalizeVideoProviderProtocol,
  recommendedVideoModelList,
} from './workflow/workflowVideoProviders';
import { createWorkflowId } from './workflow/workflowIds';
import {
  deferWorkflowPersistence,
  flushWorkflowPersistence,
  persistWorkflowState as persist,
  resumeWorkflowPersistence,
  suspendWorkflowPersistence,
} from './workflow/workflowPersistence';
import type {
  PersistedWorkflowState,
  WorkflowStore,
} from './workflow/workflowStoreTypes';

export { createWorkflowId } from './workflow/workflowIds';
export {
  deferWorkflowPersistence,
  flushWorkflowPersistence,
  resumeWorkflowPersistence,
  suspendWorkflowPersistence,
} from './workflow/workflowPersistence';

function normalizeCanvasEdgeHandle(handle: unknown, fallback: CanvasEdgeHandle): CanvasEdgeHandle {
  return handle === 'left' ||
    handle === 'right' ||
    handle === 'input' ||
    handle === 'output' ||
    isReferenceInputHandle(typeof handle === 'string' ? handle : undefined)
    ? handle as CanvasEdgeHandle
    : fallback;
}

function normalizeCanvasEdgeType(type: unknown, toPortId: string): CanvasEdgeData['type'] {
  if (type === 'reference' || type === 'prompt' || type === 'result' || type === 'text-result') {
    return type;
  }
  if (toPortId === PORTS.generatorReferencesIn) {
    return 'reference';
  }
  if (toPortId === PORTS.imageIn) {
    return 'result';
  }
  if (toPortId === PORTS.textIn) {
    return 'text-result';
  }
  return 'prompt';
}

function buildCanvasEdge(
  edge: Partial<CanvasEdgeData>,
  fromNode: CanvasNodeData,
  toNode: CanvasNodeData,
  id = typeof edge.id === 'string' && edge.id.trim() ? edge.id : createWorkflowId('edge'),
) {
  const inferenceType = normalizeCanvasEdgeType(edge.type, '');
  const inferred = inferEdgePorts({ type: inferenceType }, fromNode, toNode);
  const fromPortId = typeof edge.fromPortId === 'string' && edge.fromPortId.trim()
    ? edge.fromPortId
    : inferred.fromPortId;
  const toPortId = typeof edge.toPortId === 'string' && edge.toPortId.trim()
    ? edge.toPortId
    : inferred.toPortId;
  const fromPort = getPortDefinition(fromNode, fromPortId, 'output');
  const toPort = getPortDefinition(toNode, toPortId, 'input');
  if (!fromPort || !toPort || fromPort.type !== toPort.type) {
    return undefined;
  }

  return {
    id,
    fromNodeId: fromNode.id,
    fromHandle: normalizeCanvasEdgeHandle(edge.fromHandle, 'right'),
    fromPortId,
    toNodeId: toNode.id,
    toHandle: normalizeCanvasEdgeHandle(
      edge.toHandle,
      toPortId === PORTS.generatorReferencesIn ? referenceInputHandleForIndex(1) : 'input',
    ),
    toPortId,
    type: normalizeCanvasEdgeType(edge.type, toPortId),
  } satisfies CanvasEdgeData;
}

function finiteNumber(value: unknown, fallback: number) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function clampNumber(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function finiteClampedNumber(value: unknown, fallback: number, min: number, max: number) {
  return clampNumber(finiteNumber(value, fallback), min, max);
}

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

function normalizeCanvasNodeType(type: unknown, node?: Partial<CanvasNodeData>): CanvasNodeType {
  if (type === 'generator' || type === 'codex-image') {
    return 'model-call';
  }
  if (!isCanvasNodeType(type)) {
    return node ? fallbackCanvasNodeType(node) : 'model-call';
  }
  return type;
}

function normalizeCanvasPoint(point: Partial<CanvasPoint> | undefined, fallback: CanvasPoint): CanvasPoint {
  const source = isRecord(point) ? point : {};
  return {
    x: finiteClampedNumber(source.x, fallback.x, -MAX_PERSISTED_CANVAS_COORDINATE, MAX_PERSISTED_CANVAS_COORDINATE),
    y: finiteClampedNumber(source.y, fallback.y, -MAX_PERSISTED_CANVAS_COORDINATE, MAX_PERSISTED_CANVAS_COORDINATE),
  };
}

function normalizeCanvasSize(size: Partial<CanvasSize> | undefined, fallback: CanvasSize): CanvasSize {
  const source = isRecord(size) ? size : {};
  return {
    width: finiteClampedNumber(source.width, fallback.width, 120, MAX_PERSISTED_NODE_SIZE.width),
    height: finiteClampedNumber(source.height, fallback.height, 80, MAX_PERSISTED_NODE_SIZE.height),
  };
}

function normalizeViewportState(viewport: Partial<CanvasViewport> | undefined, fallback: CanvasViewport): CanvasViewport {
  const source = isRecord(viewport) ? viewport : {};
  const zoom = finiteNumber(source.zoom, fallback.zoom);
  return {
    x: finiteClampedNumber(source.x, fallback.x, -MAX_PERSISTED_CANVAS_COORDINATE, MAX_PERSISTED_CANVAS_COORDINATE),
    y: finiteClampedNumber(source.y, fallback.y, -MAX_PERSISTED_CANVAS_COORDINATE, MAX_PERSISTED_CANVAS_COORDINATE),
    zoom: Math.min(MAX_PERSISTED_CANVAS_ZOOM, Math.max(MIN_PERSISTED_CANVAS_ZOOM, zoom)),
  };
}

function nodeRect(node: CanvasNodeData) {
  const left = node.position.x;
  const top = node.position.y;
  const width = node.size.width;
  const height = node.size.height;
  const right = left + width;
  const bottom = top + height;

  return {
    left,
    top,
    right,
    bottom,
    width,
    height,
    centerX: left + width / 2,
    centerY: top + height / 2,
  };
}

function boundsForCanvasNodes(nodes: CanvasNodeData[]) {
  if (!nodes.length) {
    return undefined;
  }

  const rects = nodes.map(nodeRect);
  const left = Math.min(...rects.map((rect) => rect.left));
  const top = Math.min(...rects.map((rect) => rect.top));
  const right = Math.max(...rects.map((rect) => rect.right));
  const bottom = Math.max(...rects.map((rect) => rect.bottom));
  const width = right - left;
  const height = bottom - top;

  return {
    left,
    top,
    right,
    bottom,
    width,
    height,
    centerX: left + width / 2,
    centerY: top + height / 2,
  };
}

function rectsIntersect(
  left: { left: number; right: number; top: number; bottom: number },
  right: { left: number; right: number; top: number; bottom: number },
) {
  return left.left <= right.right &&
    left.right >= right.left &&
    left.top <= right.bottom &&
    left.bottom >= right.top;
}

function viewportRect(viewport: CanvasViewport, padding = 0) {
  const zoom = Math.max(viewport.zoom, MIN_PERSISTED_CANVAS_ZOOM);
  const width = RECOVERY_VIEWPORT_SIZE.width / zoom;
  const height = RECOVERY_VIEWPORT_SIZE.height / zoom;
  const left = -viewport.x / zoom - padding;
  const top = -viewport.y / zoom - padding;

  return {
    left,
    top,
    right: left + width + padding * 2,
    bottom: top + height + padding * 2,
  };
}

function viewportForCanvasNodes(nodes: CanvasNodeData[], fallback: CanvasViewport): CanvasViewport {
  const bounds = boundsForCanvasNodes(nodes);
  if (!bounds) {
    return fallback;
  }

  const availableWidth = Math.max(320, RECOVERY_VIEWPORT_SIZE.width - RECOVERY_VIEWPORT_PADDING * 2);
  const availableHeight = Math.max(240, RECOVERY_VIEWPORT_SIZE.height - RECOVERY_VIEWPORT_PADDING * 2);
  const zoom = clampNumber(
    Math.min(1, availableWidth / Math.max(bounds.width, 1), availableHeight / Math.max(bounds.height, 1)),
    MIN_PERSISTED_CANVAS_ZOOM,
    1,
  );

  return normalizeViewportState({
    x: Math.round(RECOVERY_VIEWPORT_SIZE.width / 2 - bounds.centerX * zoom),
    y: Math.round(RECOVERY_VIEWPORT_SIZE.height / 2 - bounds.centerY * zoom),
    zoom,
  }, fallback);
}

function normalizeViewportForCanvas(
  viewport: Partial<CanvasViewport> | undefined,
  fallback: CanvasViewport,
  nodes: CanvasNodeData[],
) {
  const normalized = normalizeViewportState(viewport, fallback);
  const bounds = boundsForCanvasNodes(nodes);
  if (!bounds) {
    return normalized;
  }

  if (rectsIntersect(viewportRect(normalized, RECOVERY_VIEWPORT_PADDING * 2), bounds)) {
    return normalized;
  }

  return viewportForCanvasNodes(nodes, fallback);
}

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

const IMAGE_EDIT_BLEND_MODES = new Set<CanvasImageEditLayerBlendMode>([
  'normal',
  'multiply',
  'screen',
  'overlay',
  'soft-light',
  'darken',
  'lighten',
]);

function normalizeImageEditBlendMode(value: unknown) {
  return typeof value === 'string' && IMAGE_EDIT_BLEND_MODES.has(value as CanvasImageEditLayerBlendMode)
    ? value as CanvasImageEditLayerBlendMode
    : undefined;
}

function normalizeImageEditMaskSnapshot(
  snapshot: unknown,
  fallbackName: string,
): CanvasImageEditMaskSnapshot | undefined {
  if (!isRecord(snapshot) || typeof snapshot.id !== 'string' || typeof snapshot.dataUrl !== 'string') {
    return undefined;
  }

  return {
    id: snapshot.id.trim() || createWorkflowId('image-edit-mask'),
    name: typeof snapshot.name === 'string' && snapshot.name.trim()
      ? snapshot.name.trim()
      : fallbackName,
    dataUrl: snapshot.dataUrl,
    width: finiteClampedNumber(snapshot.width, 1024, 1, 20000),
    height: finiteClampedNumber(snapshot.height, 1024, 1, 20000),
    createdAt: typeof snapshot.createdAt === 'string' ? snapshot.createdAt : new Date().toISOString(),
  };
}

function isImageEditMaskSnapshot(
  snapshot: CanvasImageEditMaskSnapshot | undefined,
): snapshot is CanvasImageEditMaskSnapshot {
  return Boolean(snapshot);
}

function normalizeAnnotationPoint(point: unknown) {
  if (!isRecord(point)) {
    return undefined;
  }
  return {
    x: finiteClampedNumber(point.x, 0, -4, 4),
    y: finiteClampedNumber(point.y, 0, -4, 4),
  };
}

function normalizeCanvasImageAnnotationType(type: unknown): CanvasImageAnnotationType {
  return type === 'circle-text' ? 'circle-text' : 'arrow-text';
}

function normalizeCanvasImageAnnotation(annotation: unknown): CanvasImageAnnotation | undefined {
  if (!isRecord(annotation) || typeof annotation.id !== 'string') {
    return undefined;
  }
  const start = normalizeAnnotationPoint(annotation.start);
  const end = normalizeAnnotationPoint(annotation.end);
  const labelPosition = normalizeAnnotationPoint(annotation.labelPosition);
  if (!start || !end || !labelPosition) {
    return undefined;
  }
  const now = new Date().toISOString();
  return {
    id: annotation.id.trim() || createWorkflowId('image-annotation'),
    type: normalizeCanvasImageAnnotationType(annotation.type),
    color: typeof annotation.color === 'string' && annotation.color.trim()
      ? annotation.color.trim()
      : '#d13b3b',
    strokeWidth: finiteClampedNumber(annotation.strokeWidth, 3, 1, 16),
    start,
    end,
    label: typeof annotation.label === 'string' ? annotation.label.trim().slice(0, 240) : '',
    labelPosition,
    createdAt: typeof annotation.createdAt === 'string' ? annotation.createdAt : now,
    updatedAt: typeof annotation.updatedAt === 'string' ? annotation.updatedAt : now,
  };
}

function isCanvasImageAnnotation(
  annotation: CanvasImageAnnotation | undefined,
): annotation is CanvasImageAnnotation {
  return Boolean(annotation);
}

function normalizeCanvasImageEditState(state?: CanvasImageEditState) {
  if (!state || typeof state !== 'object') {
    return undefined;
  }

  const layers = Array.isArray(state.layers)
    ? state.layers
        .filter((layer) => layer && typeof layer.id === 'string' && typeof layer.assetId === 'string')
        .map((layer, index) => ({
          id: layer.id.trim() || createWorkflowId('image-edit-layer'),
          assetId: layer.assetId.trim(),
          name: typeof layer.name === 'string' && layer.name.trim()
            ? layer.name.trim()
            : `Layer ${index + 1}`,
          visible: typeof layer.visible === 'boolean' ? layer.visible : true,
          opacity: finiteClampedNumber(layer.opacity, 1, 0, 1),
          blendMode: normalizeImageEditBlendMode(layer.blendMode),
          transform: serializeImageLayerTransform(layer.transform),
          locked: layer.locked === true ? true : undefined,
          createdAt: typeof layer.createdAt === 'string' ? layer.createdAt : new Date().toISOString(),
        }))
        .filter((layer) => layer.assetId)
    : [];

  const activeLayerId = typeof state.activeLayerId === 'string' &&
    layers.some((layer) => layer.id === state.activeLayerId)
    ? state.activeLayerId
    : layers.at(-1)?.id;
  const resultAssetIds = normalizeNodeReferenceAssetIds(state.resultAssetIds);
  const annotations = Array.isArray(state.annotations)
    ? state.annotations
        .map(normalizeCanvasImageAnnotation)
        .filter(isCanvasImageAnnotation)
    : undefined;
  const draftMask = normalizeImageEditMaskSnapshot(state.draftMask, '蒙版草稿');
  const maskSnapshots = Array.isArray(state.maskSnapshots)
    ? state.maskSnapshots
        .map((snapshot, index) => normalizeImageEditMaskSnapshot(snapshot, `Mask ${index + 1}`))
        .filter(isImageEditMaskSnapshot)
    : undefined;
  const activeMaskSnapshotId = typeof state.activeMaskSnapshotId === 'string' &&
    maskSnapshots?.some((snapshot) => snapshot.id === state.activeMaskSnapshotId)
    ? state.activeMaskSnapshotId
    : undefined;
  const revisions = Array.isArray(state.revisions)
    ? state.revisions
        .filter((revision) => revision &&
          typeof revision.id === 'string' &&
          typeof revision.beforeAssetId === 'string' &&
          typeof revision.afterAssetId === 'string')
        .map((revision) => ({
          id: revision.id.trim() || createWorkflowId('image-edit-revision'),
          beforeAssetId: revision.beforeAssetId.trim(),
          afterAssetId: revision.afterAssetId.trim(),
          prompt: typeof revision.prompt === 'string' ? revision.prompt : '',
          editMode: revision.editMode === 'region' || revision.editMode === 'brush' ? revision.editMode : 'whole' as const,
          providerLabel: typeof revision.providerLabel === 'string' ? revision.providerLabel : undefined,
          model: typeof revision.model === 'string' ? revision.model : undefined,
          maskSnapshotId: typeof revision.maskSnapshotId === 'string' ? revision.maskSnapshotId : undefined,
          createdAt: typeof revision.createdAt === 'string' ? revision.createdAt : new Date().toISOString(),
        }))
    : undefined;
  const activeRevisionId = typeof state.activeRevisionId === 'string' &&
    revisions?.some((revision) => revision.id === state.activeRevisionId)
    ? state.activeRevisionId
    : undefined;
  if (
    !layers.length &&
    !resultAssetIds?.length &&
    !annotations?.length &&
    !draftMask &&
    !maskSnapshots?.length &&
    !revisions?.length
  ) {
    return undefined;
  }

  return {
    layers,
    activeLayerId,
    resultAssetIds,
    annotations,
    draftMask,
    maskSnapshots,
    activeMaskSnapshotId,
    revisions,
    activeRevisionId,
  } satisfies CanvasImageEditState;
}

function normalizeMetaInstructionState(state?: CanvasMetaInstructionState) {
  if (!state || typeof state !== 'object') {
    return undefined;
  }

  const branches = Array.isArray(state.branches)
    ? state.branches
        .filter((branch) => branch && branch.id && branch.prompt)
        .map((branch) => ({
          ...branch,
          title: branch.title || 'Prompt branch',
          status: branch.status ?? 'idle',
          assetIds: Array.isArray(branch.assetIds) ? branch.assetIds.filter(Boolean) : [],
        }))
    : [];

  return {
    ...state,
    status: state.status ?? 'idle',
    branchCount: Math.max(1, Math.round(state.branchCount || branches.length || 5)),
    concurrency: Math.max(1, Math.round(state.concurrency || 1)),
    branches,
  } satisfies CanvasMetaInstructionState;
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
    outputAssetIds: [],
    status: 'idle',
    createdAt: now,
    updatedAt: now,
    ...patch,
  } satisfies CanvasNodeData;
}

function defaultState(projectId?: string): PersistedWorkflowState {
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

function mergeNodes(nodes?: WorkflowNodeData[]) {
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

function normalizeDirector(director?: Partial<DirectorConfig>, projectId?: string): DirectorConfig {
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

function normalizeGenerationConfig(
  config: Partial<CanvasGenerationConfig> | undefined,
  nodeType: CanvasNodeType,
  defaultConfig?: CanvasGenerationConfig,
) {
  const nodeFallback = nodeType === 'agent'
    ? { ...createDefaultTextGenerationConfig(), mode: 'agent' as const }
    : config?.mode === 'video'
      ? createDefaultVideoGenerationConfig()
    : config?.mode === 'text' || config?.mode === 'agent'
      ? createDefaultTextGenerationConfig()
      : createDefaultGenerationConfig();
  const fallback = defaultConfig ?? nodeFallback;

  if (!config || typeof config !== 'object') {
    return defaultConfig ? { ...defaultConfig } : undefined;
  }

  const mode = ['image', 'video', 'audio', 'text', 'agent'].includes(config.mode ?? '')
    ? config.mode as CanvasGenerationConfig['mode']
    : fallback.mode;
  const providerId = typeof config.providerId === 'string' && config.providerId.trim()
    ? config.providerId
    : fallback.providerId;
  const rawModel = typeof config.model === 'string' ? config.model : fallback.model;
  const aspectRatio = ['auto', '1:1', '2:3', '3:2', '3:4', '4:3', '4:5', '5:4', '9:16', '16:9', '21:9', '2:1', '1:2', '3:1', '1:3'].includes(config.aspectRatio ?? '')
    ? config.aspectRatio as CanvasGenerationConfig['aspectRatio']
    : fallback.aspectRatio;
  const imageSize = config.imageSize === '1K' || config.imageSize === '2K' || config.imageSize === '4K'
    ? config.imageSize
    : fallback.imageSize;
  const codexImageBackend = config.codexImageBackend === 'codex-native' || config.codexImageBackend === 'openai-image-api'
    ? config.codexImageBackend
    : undefined;
  const openAIImageProviderId = typeof config.openAIImageProviderId === 'string' && config.openAIImageProviderId.trim()
    ? config.openAIImageProviderId.trim()
    : undefined;
  const rawTargetDimensions = isRecord(config.targetDimensions) ? config.targetDimensions : undefined;
  const targetWidth = rawTargetDimensions ? finiteNumber(rawTargetDimensions.width, 0) : 0;
  const targetHeight = rawTargetDimensions ? finiteNumber(rawTargetDimensions.height, 0) : 0;
  const videoDurationSeconds = normalizeSeedanceDurationSeconds(config.videoDurationSeconds ?? fallback.videoDurationSeconds ?? 5);
  const videoAspectRatio = normalizeSeedanceVideoAspectRatio(config.videoAspectRatio ?? config.aspectRatio ?? fallback.videoAspectRatio ?? fallback.aspectRatio);
  const videoResolution = config.videoResolution === '480p' || config.videoResolution === '720p' || config.videoResolution === '1080p'
    ? config.videoResolution
    : fallback.videoResolution ?? '720p';
  const videoReferenceMode = normalizeSeedanceVideoReferenceMode(config.videoReferenceMode ?? fallback.videoReferenceMode ?? 'text');

  const normalized: CanvasGenerationConfig = {
    mode,
    providerId,
    model: mode === 'image'
      ? normalizeGeminiImageModel(rawModel) || normalizeImageModel(rawModel, imageSize)
      : mode === 'video'
        ? normalizeVideoModel(rawModel, fallback.model)
        : rawModel,
    aspectRatio,
    imageSize,
    count: Math.max(1, Math.min(16, Math.round(finiteNumber(config.count, fallback.count)))),
    strength: Math.max(0, Math.min(100, Math.round(finiteNumber(config.strength, fallback.strength)))),
  };

  if (mode === 'video') {
    normalized.videoDurationSeconds = videoDurationSeconds;
    normalized.videoAspectRatio = videoAspectRatio;
    normalized.videoResolution = videoResolution;
    normalized.videoWatermark = Boolean(config.videoWatermark ?? fallback.videoWatermark ?? false);
    normalized.videoGenerateAudio = Boolean(config.videoGenerateAudio ?? fallback.videoGenerateAudio ?? false);
    normalized.videoCameraFixed = Boolean(config.videoCameraFixed ?? fallback.videoCameraFixed ?? false);
    normalized.videoEnhancePrompt = Boolean(config.videoEnhancePrompt ?? fallback.videoEnhancePrompt ?? false);
    normalized.videoUpsample = Boolean(config.videoUpsample ?? fallback.videoUpsample ?? false);
    normalized.videoReferenceMode = videoReferenceMode;
  }

  if (codexImageBackend) {
    normalized.codexImageBackend = codexImageBackend;
  }

  if (openAIImageProviderId) {
    normalized.openAIImageProviderId = openAIImageProviderId;
  }

  if (targetWidth > 0 && targetHeight > 0) {
    normalized.targetDimensions = {
      width: Math.round(targetWidth),
      height: Math.round(targetHeight),
    };
  }

  if (Array.isArray(config.referenceAssetOrder)) {
    const referenceAssetOrder = Array.from(new Set(config.referenceAssetOrder.filter((assetId) => (
      typeof assetId === 'string' && assetId.trim()
    ))));
    if (referenceAssetOrder.length) {
      normalized.referenceAssetOrder = referenceAssetOrder;
    }
  }

  if (normalized.mode === 'image' && normalized.providerId !== 'codex-sidecar' && !defaultImageProviderIds.has(normalized.providerId)) {
    normalized.providerId = defaultImageProvider.id;
    normalized.model = defaultImageProvider.model;
  }

  return normalized;
}

function normalizeAgentConfig(config: Partial<CanvasAgentConfig> | undefined) {
  if (!config || typeof config !== 'object') {
    return undefined;
  }

  const engine = config.engine === 'codex-sidecar' || config.engine === 'native'
    ? config.engine
    : undefined;
  const codexAuthMode = config.codexAuthMode === 'independent' || config.codexAuthMode === 'default'
    ? config.codexAuthMode
    : undefined;
  const codexBaseUrl = typeof config.codexBaseUrl === 'string' && config.codexBaseUrl.trim()
    ? config.codexBaseUrl.trim()
    : undefined;
  const codexApiKey = typeof config.codexApiKey === 'string' && config.codexApiKey.trim()
    ? config.codexApiKey.trim()
    : undefined;
  const codexQuotaLabel = typeof config.codexQuotaLabel === 'string' && config.codexQuotaLabel.trim()
    ? config.codexQuotaLabel.trim()
    : undefined;
  const reasoningEffort = ['low', 'medium', 'high', 'xhigh'].includes(config.reasoningEffort ?? '')
    ? config.reasoningEffort as CanvasAgentConfig['reasoningEffort']
    : undefined;
  const speed = ['balanced', 'fast', 'thorough'].includes(config.speed ?? '')
    ? config.speed as CanvasAgentConfig['speed']
    : undefined;
  const model = typeof config.model === 'string' && config.model.trim()
    ? config.model.trim()
    : undefined;
  const codexSessionId = typeof config.codexSessionId === 'string' && config.codexSessionId.trim()
    ? config.codexSessionId.trim()
    : undefined;
  const knowledgeEnabled = typeof config.knowledgeEnabled === 'boolean'
    ? config.knowledgeEnabled
    : undefined;
  const knowledgeScope = config.knowledgeScope
    ? normalizeAgentKnowledgeScope(config.knowledgeScope)
    : undefined;
  const knowledgeLimit = typeof config.knowledgeLimit === 'number'
    ? normalizeAgentKnowledgeLimit(config.knowledgeLimit)
    : undefined;
  const knowledgeShowSources = typeof config.knowledgeShowSources === 'boolean'
    ? config.knowledgeShowSources
    : undefined;

  if (
    !engine &&
    !codexAuthMode &&
    !codexBaseUrl &&
    !codexApiKey &&
    !codexQuotaLabel &&
    !reasoningEffort &&
    !speed &&
    !model &&
    !codexSessionId &&
    knowledgeEnabled === undefined &&
    !knowledgeScope &&
    knowledgeLimit === undefined &&
    knowledgeShowSources === undefined
  ) {
    return undefined;
  }

  return {
    engine,
    codexAuthMode,
    codexBaseUrl,
    codexApiKey,
    codexQuotaLabel,
    reasoningEffort,
    speed,
    model,
    codexSessionId,
    knowledgeEnabled,
    knowledgeScope,
    knowledgeLimit,
    knowledgeShowSources,
  } satisfies CanvasAgentConfig;
}

function normalizeCanvasNodes(nodes?: CanvasNodeData[]) {
  const fallback = defaultState().canvasNodes;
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

function normalizeCanvasEdges(edges?: CanvasEdgeData[], nodes?: CanvasNodeData[]) {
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

function normalizeCanvasPrefs(prefs?: Partial<CanvasPrefs>): CanvasPrefs {
  return {
    compactTopbar: prefs?.compactTopbar ?? defaultCanvasPrefs.compactTopbar,
    reduceTransparency: prefs?.reduceTransparency ?? defaultCanvasPrefs.reduceTransparency,
    showMinimap: prefs?.showMinimap ?? defaultCanvasPrefs.showMinimap,
  };
}

function loadState(projectId?: string): PersistedWorkflowState {
  const fallback = defaultState(projectId);
  const persisted = projectId
    ? canvasProjectRepository.readProjectWorkflowState<Partial<PersistedWorkflowState>>(projectId, fallback)
    : fallback;
  const shots = Array.isArray(persisted.shots) ? persisted.shots : [];
  const shotIds = new Set(shots.map((shot) => shot.id));
  const imageProviders = normalizeImageProviders(persisted.imageProviders);
  const videoProviders = normalizeVideoProviders(persisted.videoProviders);
  const canvasNodes = normalizeCanvasNodes(persisted.canvasNodes);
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

const initialProjectId = canvasProjectRepository.readCurrentProjectId();
const initialState = loadState(initialProjectId);

export const useWorkflowStore = create<WorkflowStore>((set) => ({
  ...initialState,
  currentProjectId: initialProjectId,
  canvasUndoStack: [],
  loadProject: (projectId) => {
    flushWorkflowPersistence();
    set({
      ...loadState(projectId),
      currentProjectId: projectId,
      canvasUndoStack: [],
    });
  },
  resetForProject: (projectId) => {
    flushWorkflowPersistence();
    const next = {
      ...defaultState(projectId),
      currentProjectId: projectId,
      canvasUndoStack: [],
    };
    persist(next, { immediate: true });
    set(next);
  },
  clearProject: () => {
    flushWorkflowPersistence();
    set({
      ...defaultState(),
      currentProjectId: undefined,
      canvasUndoStack: [],
    });
  },
  selectNode: (id) => {
    set((state) => {
      const next = { ...state, selectedNodeId: id };
      persist(next);
      return next;
    });
  },
  moveNode: (id, position) => {
    set((state) => {
      const nodes = state.nodes.map((node) => (node.id === id ? { ...node, position } : node));
      const next = { ...state, nodes };
      persist(next);
      return next;
    });
  },
  setViewport: (viewport, options) => {
    set((state) => {
      const next = { ...state, viewport };
      if (options?.persist !== false) {
        persist(next);
      }
      return next;
    });
  },
  commitViewport: (viewport) => {
    set((state) => {
      const next = { ...state, viewport };
      persist(next);
      return next;
    });
  },
  updateDirector: (patch) => {
    set((state) => {
      const next = { ...state, director: normalizeDirector({ ...state.director, ...patch }, state.currentProjectId) };
      persist(next);
      return next;
    });
  },
  updateModelCall: (patch) => {
    set((state) => {
      const next = { ...state, modelCall: { ...state.modelCall, ...patch } };
      persist(next);
      return next;
    });
  },
  setNodeStatus: (id, status) => {
    set((state) => {
      const nodes = state.nodes.map((node) => (node.id === id ? { ...node, status } : node));
      const next = { ...state, nodes };
      persist(next);
      return next;
    });
  },
  setShots: (shots) => {
    set((state) => {
      const selected = new Set(state.selectedShotIds);
      const next = {
        ...state,
        shots,
        selectedShotIds: shots.filter((shot) => selected.has(shot.id)).map((shot) => shot.id),
      };
      persist(next);
      return next;
    });
  },
  updateShot: (id, patch) => {
    set((state) => {
      const shots = state.shots.map((shot) =>
        shot.id === id ? { ...shot, ...patch, updatedAt: new Date().toISOString() } : shot,
      );
      const next = { ...state, shots };
      persist(next);
      return next;
    });
  },
  toggleShotSelection: (id) => {
    set((state) => {
      const selected = new Set(state.selectedShotIds);
      if (selected.has(id)) {
        selected.delete(id);
      } else {
        selected.add(id);
      }
      const next = { ...state, selectedShotIds: Array.from(selected) };
      persist(next);
      return next;
    });
  },
  selectAllShots: () => {
    set((state) => {
      const next = { ...state, selectedShotIds: state.shots.map((shot) => shot.id) };
      persist(next);
      return next;
    });
  },
  clearShotSelection: () => {
    set((state) => {
      const next = { ...state, selectedShotIds: [] };
      persist(next);
      return next;
    });
  },
  clearResults: () => {
    set((state) => {
      const nodes = state.nodes.map((node) => ({ ...node, status: 'idle' as const }));
      const next = { ...state, shots: [], selectedShotIds: [], nodes };
      persist(next);
      return next;
    });
  },
  addLog: (log, options) => {
    set((state) => {
      const next = { ...state, logs: [log, ...state.logs].slice(0, 200) };
      if (options?.persist !== false) {
        persist(next);
      }
      return next;
    });
  },
  clearLogs: () => {
    set((state) => {
      const next = { ...state, logs: [] };
      persist(next);
      return next;
    });
  },
  resetViewport: () => {
    set((state) => {
      const next = { ...state, viewport: { x: 0, y: 0, zoom: 1 } };
      persist(next);
      return next;
    });
  },
  resetNodeLayout: () => {
    set((state) => {
      const next = { ...state, nodes: defaultNodes };
      persist(next);
      return next;
    });
  },
  addCanvasNode: (type, position, patch = {}, options) => {
    const node = createCanvasNode(type, position, patch);
    set((state) => {
      const next = {
        ...state,
        canvasNodes: [...state.canvasNodes, node],
        selectedCanvasNodeId: node.id,
        selectedCanvasNodeIds: [node.id],
        selectedCanvasEdgeId: undefined,
        canvasUndoStack: options?.undo === false || options?.persist === false
          ? state.canvasUndoStack
          : pushCanvasUndoSnapshot(state),
      };
      if (options?.persist !== false) {
        persist(next);
      }
      return next;
    });
    return node;
  },
  addCanvasNodesBatch: (nodeInputs, options) => {
    if (!nodeInputs.length) {
      return [];
    }
    const createdNodes = nodeInputs.map((input) => createCanvasNode(input.type, input.position, input.patch ?? {}));
    set((state) => {
      const next = {
        ...state,
        canvasNodes: [...state.canvasNodes, ...createdNodes],
        selectedCanvasNodeId: createdNodes[0]?.id,
        selectedCanvasNodeIds: createdNodes.map((node) => node.id),
        selectedCanvasEdgeId: undefined,
        canvasUndoStack: options?.undo === false || options?.persist === false
          ? state.canvasUndoStack
          : pushCanvasUndoSnapshot(state),
      };
      if (options?.persist !== false) {
        persist(next);
      }
      return next;
    });
    return createdNodes;
  },
  updateCanvasNode: (id, patch, options) => {
    set((state) => {
      let changed = false;
      const canvasNodes = state.canvasNodes.map((node) =>
        node.id === id
          ? (() => {
            const nodeChanged = Object.entries(patch).some(([key, value]) => (
              node[key as keyof CanvasNodeData] !== value
            ));
            if (!nodeChanged) {
              return node;
            }
            changed = true;
            return { ...node, ...patch, updatedAt: new Date().toISOString() };
          })()
          : node,
      );
      if (!changed) {
        return state;
      }
      const next = { ...state, canvasNodes };
      if (options?.undo !== false && options?.persist !== false) {
        next.canvasUndoStack = pushCanvasUndoSnapshot(state);
      }
      if (options?.persist !== false) {
        persist(next);
      }
      return next;
    });
  },
  moveCanvasNodes: (positions, options) => {
    set((state) => {
      const positionById = new Map(positions.map((item) => [item.id, item.position]));
      const updatedAt = new Date().toISOString();
      let changed = false;
      const canvasNodes = state.canvasNodes.map((node) => {
        const position = positionById.get(node.id);
        if (!position || (position.x === node.position.x && position.y === node.position.y)) {
          return node;
        }
        changed = true;
        return { ...node, position, updatedAt };
      });
      if (!changed) {
        return state;
      }
      const next = { ...state, canvasNodes };
      if (options?.undo !== false && options?.persist !== false) {
        next.canvasUndoStack = pushCanvasUndoSnapshot(state);
      }
      if (options?.persist !== false) {
        persist(next);
      }
      return next;
    });
  },
  moveCanvasNodesBatch: (positions, options) => {
    useWorkflowStore.getState().moveCanvasNodes(positions, options);
  },
  updateCanvasNodesBatch: (patches, options) => {
    set((state) => {
      const patchById = new Map(patches.map((item) => [item.id, item.patch]));
      const updatedAt = new Date().toISOString();
      let changed = false;
      const canvasNodes = state.canvasNodes.map((node) => {
        const patch = patchById.get(node.id);
        if (!patch) {
          return node;
        }
        const nodeChanged = Object.entries(patch).some(([key, value]) => (
          node[key as keyof CanvasNodeData] !== value
        ));
        if (!nodeChanged) {
          return node;
        }
        changed = true;
        return { ...node, ...patch, updatedAt };
      });
      if (!changed) {
        return state;
      }
      const next = { ...state, canvasNodes };
      if (options?.undo !== false && options?.persist !== false) {
        next.canvasUndoStack = pushCanvasUndoSnapshot(state);
      }
      if (options?.persist !== false) {
        persist(next);
      }
      return next;
    });
  },
  persistCanvasState: () => {
    persist(useWorkflowStore.getState(), { immediate: true });
  },
  deleteCanvasNode: (id, options) => {
    useWorkflowStore.getState().deleteCanvasNodes([id], options);
  },
  deleteCanvasNodes: (ids, options) => {
    set((state) => {
      const idSet = new Set(ids);
      if (!idSet.size) {
        return state;
      }
      const canvasNodes = state.canvasNodes.filter((node) => !idSet.has(node.id));
      const canvasEdges = state.canvasEdges.filter((edge) => !idSet.has(edge.fromNodeId) && !idSet.has(edge.toNodeId));
      if (canvasNodes.length === state.canvasNodes.length && canvasEdges.length === state.canvasEdges.length) {
        return state;
      }
      const selectedCanvasNodeIds = state.selectedCanvasNodeIds.filter((nodeId) => !idSet.has(nodeId));
      const next = {
        ...state,
        canvasNodes,
        canvasEdges,
        selectedCanvasNodeIds,
        selectedCanvasNodeId: selectedCanvasNodeIds[0],
        selectedCanvasEdgeId: canvasEdges.some((edge) => edge.id === state.selectedCanvasEdgeId)
          ? state.selectedCanvasEdgeId
          : undefined,
        canvasUndoStack: options?.undo === false || options?.persist === false
          ? state.canvasUndoStack
          : pushCanvasUndoSnapshot(state),
      };
      if (options?.persist !== false) {
        persist(next);
      }
      return next;
    });
  },
  selectCanvasNode: (id, mode = 'replace') => {
    timeCanvasPerf('workflowStore.selectCanvasNode', () => set((state) => {
      let selectedCanvasNodeIds: string[];
      if (!id) {
        selectedCanvasNodeIds = [];
      } else if (mode === 'toggle') {
        selectedCanvasNodeIds = state.selectedCanvasNodeIds.includes(id)
          ? state.selectedCanvasNodeIds.filter((nodeId) => nodeId !== id)
          : [...state.selectedCanvasNodeIds, id];
      } else if (mode === 'add') {
        selectedCanvasNodeIds = state.selectedCanvasNodeIds.includes(id)
          ? state.selectedCanvasNodeIds
          : [...state.selectedCanvasNodeIds, id];
      } else {
        selectedCanvasNodeIds = [id];
      }

      if (
        sameStringList(selectedCanvasNodeIds, state.selectedCanvasNodeIds) &&
        state.selectedCanvasNodeId === selectedCanvasNodeIds[0] &&
        state.selectedCanvasEdgeId === undefined
      ) {
        return state;
      }

      const next = {
        ...state,
        selectedCanvasNodeIds,
        selectedCanvasNodeId: selectedCanvasNodeIds[0],
        selectedCanvasEdgeId: undefined,
      };
      return next;
    }));
  },
  selectCanvasNodes: (ids) => {
    timeCanvasPerf('workflowStore.selectCanvasNodes', () => set((state) => {
      const validIds = ids.filter((id) => state.canvasNodes.some((node) => node.id === id));
      if (
        sameStringList(validIds, state.selectedCanvasNodeIds) &&
        state.selectedCanvasNodeId === validIds[0] &&
        state.selectedCanvasEdgeId === undefined
      ) {
        return state;
      }

      const next = {
        ...state,
        selectedCanvasNodeIds: validIds,
        selectedCanvasNodeId: validIds[0],
        selectedCanvasEdgeId: undefined,
      };
      return next;
    }));
  },
  addCanvasEdge: (edge, options) => {
    let created: CanvasEdgeData | undefined;
    set((state) => {
      const fromNode = state.canvasNodes.find((node) => node.id === edge.fromNodeId);
      const toNode = state.canvasNodes.find((node) => node.id === edge.toNodeId);
      if (!fromNode || !toNode) {
        return state;
      }
      const nextEdge = buildCanvasEdge(edge, fromNode, toNode);
      if (!nextEdge) {
        return state;
      }
      const exists = state.canvasEdges.some(
        (item) =>
          item.fromNodeId === nextEdge.fromNodeId &&
          item.toNodeId === nextEdge.toNodeId &&
          item.fromPortId === nextEdge.fromPortId &&
          item.toPortId === nextEdge.toPortId &&
          item.type === nextEdge.type,
      );
      if (exists) {
        return state;
      }
      created = nextEdge;
      const next = {
        ...state,
        canvasEdges: [...state.canvasEdges, nextEdge],
        selectedCanvasEdgeId: nextEdge.id,
        selectedCanvasNodeIds: [],
        selectedCanvasNodeId: undefined,
        canvasUndoStack: options?.undo === false || options?.persist === false
          ? state.canvasUndoStack
          : pushCanvasUndoSnapshot(state),
      };
      if (options?.persist !== false) {
        persist(next);
      }
      return next;
    });
    return created;
  },
  addCanvasEdgesBatch: (edges, options) => {
    if (!edges.length) {
      return [];
    }
    let created: CanvasEdgeData[] = [];
    set((state) => {
      const nodeById = new Map(state.canvasNodes.map((node) => [node.id, node]));
      const existing = new Set(state.canvasEdges.map(canvasEdgeKey));
      const nextEdges: CanvasEdgeData[] = [];

      edges.forEach((edge) => {
        const fromNode = nodeById.get(edge.fromNodeId);
        const toNode = nodeById.get(edge.toNodeId);
        if (!fromNode || !toNode) {
          return;
        }
        const nextEdge = buildCanvasEdge(edge, fromNode, toNode, createWorkflowId('edge'));
        if (!nextEdge) {
          return;
        }
        const key = canvasEdgeKey(nextEdge);
        if (existing.has(key)) {
          return;
        }
        existing.add(key);
        nextEdges.push(nextEdge);
      });

      if (!nextEdges.length) {
        return state;
      }

      created = nextEdges;
      const next = {
        ...state,
        canvasEdges: [...state.canvasEdges, ...nextEdges],
        selectedCanvasEdgeId: nextEdges[nextEdges.length - 1]?.id,
        selectedCanvasNodeIds: [],
        selectedCanvasNodeId: undefined,
        canvasUndoStack: options?.undo === false || options?.persist === false
          ? state.canvasUndoStack
          : pushCanvasUndoSnapshot(state),
      };
      if (options?.persist !== false) {
        persist(next);
      }
      return next;
    });
    return created;
  },
  deleteCanvasEdge: (id, options) => {
    set((state) => {
      const canvasEdges = normalizeReferenceInputHandles(
        state.canvasEdges.filter((edge) => edge.id !== id),
        PORTS.generatorReferencesIn,
      );
      if (canvasEdges.length === state.canvasEdges.length) {
        return state;
      }
      const next = {
        ...state,
        canvasEdges,
        selectedCanvasEdgeId: state.selectedCanvasEdgeId === id ? undefined : state.selectedCanvasEdgeId,
        canvasUndoStack: options?.undo === false || options?.persist === false
          ? state.canvasUndoStack
          : pushCanvasUndoSnapshot(state),
      };
      if (options?.persist !== false) {
        persist(next);
      }
      return next;
    });
  },
  selectCanvasEdge: (id) => {
    set((state) => {
      if (state.selectedCanvasEdgeId === id && !state.selectedCanvasNodeIds.length && !state.selectedCanvasNodeId) {
        return state;
      }

      const next = {
        ...state,
        selectedCanvasEdgeId: id,
        selectedCanvasNodeIds: [],
        selectedCanvasNodeId: undefined,
      };
      return next;
    });
  },
  setCanvasGraph: (nodes, edges, options) => {
    set((state) => {
      const canvasNodes = normalizeCanvasNodes(nodes);
      const canvasEdges = normalizeCanvasEdges(edges, canvasNodes);
      const next = {
        ...state,
        canvasNodes,
        canvasEdges,
        selectedCanvasNodeId: undefined,
        selectedCanvasNodeIds: [],
        selectedCanvasEdgeId: undefined,
        canvasUndoStack: options?.undo === false || options?.persist === false
          ? state.canvasUndoStack
          : pushCanvasUndoSnapshot(state),
      };
      if (options?.persist !== false) {
        persist(next, { immediate: true });
      }
      return next;
    });
  },
  clearCanvasGraph: (options) => {
    set((state) => {
      if (!state.canvasNodes.length && !state.canvasEdges.length) {
        return state;
      }
      const next = {
        ...state,
        canvasNodes: [],
        canvasEdges: [],
        selectedCanvasNodeId: undefined,
        selectedCanvasNodeIds: [],
        selectedCanvasEdgeId: undefined,
        canvasUndoStack: options?.undo === false || options?.persist === false
          ? state.canvasUndoStack
          : pushCanvasUndoSnapshot(state),
      };
      if (options?.persist !== false) {
        persist(next, { immediate: true });
      }
      return next;
    });
  },
  undoCanvas: () => {
    let restored = false;
    set((state) => {
      const snapshot = state.canvasUndoStack.at(-1);
      if (!snapshot) {
        return state;
      }
      const next = {
        ...state,
        canvasNodes: snapshot.canvasNodes,
        canvasEdges: snapshot.canvasEdges,
        selectedCanvasNodeId: snapshot.selectedCanvasNodeId,
        selectedCanvasNodeIds: snapshot.selectedCanvasNodeIds,
        selectedCanvasEdgeId: snapshot.selectedCanvasEdgeId,
        canvasUndoStack: state.canvasUndoStack.slice(0, -1),
      };
      persist(next, { immediate: true });
      restored = true;
      return next;
    });
    return restored;
  },
  updateCanvasPrefs: (patch) => {
    set((state) => {
      const next = { ...state, canvasPrefs: { ...state.canvasPrefs, ...patch } };
      persist(next);
      return next;
    });
  },
  updateImageProvider: (id, patch) => {
    if ('apiKey' in patch) {
      setProviderSecret('image', id, patch.apiKey);
    }
    set((state) => {
      const imageProviders = state.imageProviders.map((provider) => (
        provider.id === id
          ? (() => {
            const connectionChanged =
              patch.baseUrl !== undefined ||
              patch.apiKey !== undefined ||
              patch.model !== undefined;
            const recommendedModels = recommendedImageModelList(provider);
            const rawRequestedModel = patch.model ?? provider.model;
            const requestedModel = normalizeProviderImageModel(provider, rawRequestedModel, provider.model);
            const model = requestedModel || provider.model;
            const modelWasNormalized = typeof rawRequestedModel === 'string' && model !== rawRequestedModel.trim();
            const modelList = Array.from(new Set([
              ...(provider.type === 'gemini' ? geminiImageModels : recommendedModels),
              ...(provider.modelList ?? []),
              ...(patch.modelList ?? []),
              model,
            ]
              .map((item) => normalizeProviderImageModel(provider, item, model))
              .filter(Boolean)));
            const shouldClearStatus = patch.status === 'error' && isTransientImageGenerationError(patch.error);
            return {
              ...provider,
              ...patch,
              model,
              modelList,
              status: shouldClearStatus
                ? 'idle'
                : patch.status ?? (connectionChanged || modelWasNormalized ? 'idle' : provider.status ?? 'idle'),
              error:
                shouldClearStatus
                  ? undefined
                  : 'error' in patch
                    ? patch.error
                    : patch.status === 'success' || patch.status === 'loading'
                      ? undefined
                      : connectionChanged || modelWasNormalized
                        ? undefined
                        : provider.error,
              lastCheckedAt: shouldClearStatus
                ? undefined
                : patch.lastCheckedAt ?? (connectionChanged || modelWasNormalized ? undefined : provider.lastCheckedAt),
            };
          })()
          : provider
      ));
      const next = { ...state, imageProviders };
      persist(next);
      return next;
    });
  },
  setActiveImageProvider: (id) => {
    set((state) => {
      const next = { ...state, activeImageProviderId: id };
      persist(next);
      return next;
    });
  },
  updateVideoProvider: (id, patch) => {
    if ('apiKey' in patch) {
      setProviderSecret('video', id, patch.apiKey);
    }
    set((state) => {
      const videoProviders = state.videoProviders.map((provider) => (
        provider.id === id
          ? (() => {
            const connectionChanged =
              patch.baseUrl !== undefined ||
              patch.apiKey !== undefined ||
              patch.model !== undefined ||
              patch.protocol !== undefined;
            const protocol = normalizeVideoProviderProtocol(patch.protocol ?? provider.protocol);
            const recommendedModels = recommendedVideoModelList({ id: provider.id, protocol });
            const rawRequestedModel = patch.model ?? provider.model;
            const model = normalizeVideoModel(rawRequestedModel, provider.model) || recommendedModels[0] || provider.model;
            const modelList = Array.from(new Set([
              ...recommendedModels,
              ...(provider.modelList ?? []),
              ...(patch.modelList ?? []),
              model,
            ].map((item) => normalizeVideoModel(item, model)).filter(Boolean)));
            const shouldClearStatus = patch.status === 'error' && isTransientVideoGenerationError(patch.error);
            return {
              ...provider,
              ...patch,
              protocol,
              model,
              modelList,
              status: shouldClearStatus
                ? 'idle'
                : patch.status ?? (connectionChanged ? 'idle' : provider.status ?? 'idle'),
              error:
                shouldClearStatus
                  ? undefined
                  : 'error' in patch
                    ? patch.error
                    : patch.status === 'success' || patch.status === 'loading'
                      ? undefined
                      : connectionChanged
                        ? undefined
                        : provider.error,
              lastCheckedAt: shouldClearStatus
                ? undefined
                : patch.lastCheckedAt ?? (connectionChanged ? undefined : provider.lastCheckedAt),
            };
          })()
          : provider
      ));
      const next = { ...state, videoProviders };
      persist(next);
      return next;
    });
  },
  setActiveVideoProvider: (id) => {
    set((state) => {
      const next = { ...state, activeVideoProviderId: id };
      persist(next);
      return next;
    });
  },
  addVideoProvider: (protocol = 'seedance-relay') => {
    const normalizedProtocol = normalizeVideoProviderProtocol(protocol);
    const fallback = defaultVideoProviders.find((provider) => provider.protocol === normalizedProtocol) ?? defaultVideoProviders[1];
    const id = createWorkflowId('video-provider');
    set((state) => {
      const provider: VideoProviderConfig = {
        ...fallback,
        id,
        label: `${fallback.label} ${state.videoProviders.filter((item) => item.protocol === normalizedProtocol).length + 1}`,
        baseUrl: normalizedProtocol === 'ark-content-generation' ? fallback.baseUrl : '',
        apiKey: '',
        status: 'idle',
        error: undefined,
        lastCheckedAt: undefined,
      };
      const next = {
        ...state,
        videoProviders: [...state.videoProviders, provider],
        activeVideoProviderId: id,
      };
      persist(next);
      return next;
    });
    return id;
  },
  deleteVideoProvider: (id) => {
    let deleted = false;
    set((state) => {
      if (state.videoProviders.length <= 1) {
        return state;
      }
      const videoProviders = state.videoProviders.filter((provider) => provider.id !== id);
      if (videoProviders.length === state.videoProviders.length) {
        return state;
      }
      setProviderSecret('video', id, '');
      const next = {
        ...state,
        videoProviders,
        activeVideoProviderId: state.activeVideoProviderId === id
          ? videoProviders[0].id
          : state.activeVideoProviderId,
      };
      persist(next);
      deleted = true;
      return next;
    });
    return deleted;
  },
}));
