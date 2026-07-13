import type {
  CanvasImageAnnotation,
  CanvasImageAnnotationType,
  CanvasImageEditLayerBlendMode,
  CanvasImageEditMaskSnapshot,
  CanvasImageEditState,
  CanvasImageMoveScaleOperation,
  CanvasImageMoveScaleState,
  CanvasMetaInstructionState,
} from '../../types';
import { serializeImageLayerTransform } from '../../canvas/imageEditing/layerTransform';
import { createWorkflowId } from './workflowIds';
import {
  finiteClampedNumber,
  isRecord,
} from './workflowStateUtils';

const IMAGE_EDIT_BLEND_MODES = new Set<CanvasImageEditLayerBlendMode>([
  'normal',
  'multiply',
  'screen',
  'overlay',
  'soft-light',
  'darken',
  'lighten',
]);

function normalizeNodeReferenceAssetIds(assetIds?: string[]) {
  const normalized = Array.from(new Set((Array.isArray(assetIds) ? assetIds : [])
    .map((assetId) => typeof assetId === 'string' ? assetId.trim() : '')
    .filter(Boolean)));
  return normalized.length ? normalized : undefined;
}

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

function normalizeImageTransformRect(rect: unknown) {
  if (!isRecord(rect)) {
    return undefined;
  }
  const width = finiteClampedNumber(rect.width, 0, 0, 4);
  const height = finiteClampedNumber(rect.height, 0, 0, 4);
  if (width <= 0 || height <= 0) {
    return undefined;
  }
  return {
    x: finiteClampedNumber(rect.x, 0, -4, 4),
    y: finiteClampedNumber(rect.y, 0, -4, 4),
    width,
    height,
  };
}

function normalizeMoveScaleOperation(value: unknown): CanvasImageMoveScaleOperation {
  return value === 'copy' ? 'copy' : 'move';
}

function normalizeCanvasImageMoveScaleState(state: unknown): CanvasImageMoveScaleState | undefined {
  if (!isRecord(state)) {
    return undefined;
  }
  const sourceRect = normalizeImageTransformRect(state.sourceRect);
  const targetRect = normalizeImageTransformRect(state.targetRect);
  if (!sourceRect || !targetRect) {
    return undefined;
  }
  return {
    sourceRect,
    targetRect,
    operation: normalizeMoveScaleOperation(state.operation),
    strength: finiteClampedNumber(state.strength, 30, 0, 100),
    updatedAt: typeof state.updatedAt === 'string' ? state.updatedAt : new Date().toISOString(),
  };
}

export function normalizeCanvasImageEditState(state?: CanvasImageEditState) {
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
  const moveScale = normalizeCanvasImageMoveScaleState(state.moveScale);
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
    !moveScale &&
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
    moveScale,
    draftMask,
    maskSnapshots,
    activeMaskSnapshotId,
    revisions,
    activeRevisionId,
  } satisfies CanvasImageEditState;
}

export function normalizeMetaInstructionState(state?: CanvasMetaInstructionState) {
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
