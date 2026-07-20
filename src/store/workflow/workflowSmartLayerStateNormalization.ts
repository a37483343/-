import {
  SMART_LAYER_SCHEMA_VERSION,
  type CanvasSmartLayerState,
  type SmartLayerProcessingStatus,
} from '../../canvas/features/smart-layer/domain/smartLayerTypes';
import { finiteClampedNumber, isRecord } from './workflowStateUtils';

const SMART_LAYER_STATUSES = new Set<SmartLayerProcessingStatus>([
  'idle',
  'queued',
  'analyzing',
  'segmenting',
  'repairing-background',
  'composing',
  'ready',
  'needs-review',
  'error',
]);

function optionalString(value: unknown) {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function normalizedStatus(value: unknown): SmartLayerProcessingStatus {
  return typeof value === 'string' && SMART_LAYER_STATUSES.has(value as SmartLayerProcessingStatus)
    ? value as SmartLayerProcessingStatus
    : 'idle';
}

export function normalizeCanvasSmartLayerState(value: unknown): CanvasSmartLayerState | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const documentId = optionalString(value.documentId);
  const sourceAssetId = optionalString(value.sourceAssetId);
  const previewAssetId = optionalString(value.previewAssetId);
  const jobSource = isRecord(value.job) ? value.job : undefined;
  const jobId = optionalString(jobSource?.id);
  const startedAt = optionalString(jobSource?.startedAt);
  const job = jobId && startedAt ? {
    id: jobId,
    phase: normalizedStatus(jobSource?.phase),
    progress: finiteClampedNumber(jobSource?.progress, 0, 0, 1),
    message: optionalString(jobSource?.message),
    startedAt,
    updatedAt: optionalString(jobSource?.updatedAt) ?? startedAt,
    completedAt: optionalString(jobSource?.completedAt),
    error: optionalString(jobSource?.error),
  } : undefined;
  if (!documentId && !sourceAssetId && !previewAssetId && !job) {
    return undefined;
  }
  return {
    schemaVersion: SMART_LAYER_SCHEMA_VERSION,
    sourceAssetId,
    sourceHash: optionalString(value.sourceHash),
    documentId,
    previewAssetId,
    status: normalizedStatus(value.status),
    job,
    analysisProviderId: optionalString(value.analysisProviderId),
    analysisModel: optionalString(value.analysisModel),
    inpaintProviderId: optionalString(value.inpaintProviderId),
    inpaintModel: optionalString(value.inpaintModel),
    layerCount: finiteClampedNumber(value.layerCount, 0, 0, 10_000),
    textLayerCount: finiteClampedNumber(value.textLayerCount, 0, 0, 10_000),
    objectLayerCount: finiteClampedNumber(value.objectLayerCount, 0, 0, 10_000),
    needsReviewCount: finiteClampedNumber(value.needsReviewCount, 0, 0, 10_000),
    lastCompletedAt: optionalString(value.lastCompletedAt),
  };
}

