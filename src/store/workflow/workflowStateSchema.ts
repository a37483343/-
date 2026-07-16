import type { PersistedWorkflowState } from './workflowStoreTypes';
import { isRecord } from './workflowStateUtils';

export const LEGACY_WORKFLOW_STATE_SCHEMA_VERSION = 0;
export const WORKFLOW_STATE_SCHEMA_VERSION = 2;

const WORKFLOW_STATE_FIELDS = [
  'viewport',
  'logs',
  'canvasNodes',
  'selectedCanvasNodeId',
  'selectedCanvasNodeIds',
  'canvasEdges',
  'selectedCanvasEdgeId',
  'canvasPrefs',
  'imageProviders',
  'activeImageProviderId',
  'videoProviders',
  'activeVideoProviderId',
] as const satisfies ReadonlyArray<keyof PersistedWorkflowState>;

export interface DecodedWorkflowState {
  state: Partial<PersistedWorkflowState>;
  sourceVersion: number;
  migrated: boolean;
}

export class UnsupportedWorkflowStateVersionError extends Error {
  constructor(readonly sourceVersion: number) {
    super(`Workflow schema v${sourceVersion} is newer than supported v${WORKFLOW_STATE_SCHEMA_VERSION}.`);
    this.name = 'UnsupportedWorkflowStateVersionError';
  }
}

export function decodeWorkflowState(value: unknown): DecodedWorkflowState {
  if (!isRecord(value)) {
    return {
      state: {},
      sourceVersion: LEGACY_WORKFLOW_STATE_SCHEMA_VERSION,
      migrated: true,
    };
  }

  const sourceVersion = typeof value.schemaVersion === 'number' && Number.isFinite(value.schemaVersion)
    ? Math.max(LEGACY_WORKFLOW_STATE_SCHEMA_VERSION, Math.floor(value.schemaVersion))
    : LEGACY_WORKFLOW_STATE_SCHEMA_VERSION;
  if (sourceVersion > WORKFLOW_STATE_SCHEMA_VERSION) {
    throw new UnsupportedWorkflowStateVersionError(sourceVersion);
  }

  const state: Partial<PersistedWorkflowState> = { schemaVersion: WORKFLOW_STATE_SCHEMA_VERSION };
  for (const field of WORKFLOW_STATE_FIELDS) {
    if (field in value) {
      (state as Record<string, unknown>)[field] = value[field];
    }
  }

  return {
    state,
    sourceVersion,
    migrated: sourceVersion !== WORKFLOW_STATE_SCHEMA_VERSION,
  };
}
