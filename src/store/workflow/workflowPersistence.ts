import type {
  PersistableWorkflowState,
  PersistedWorkflowState,
  PersistOptions,
} from './workflowStoreTypes';
import { stripProviderSecrets } from '../../utils/localProviderSecrets';
import { canvasProjectRepository } from '../../utils/projectRepository';
import { broadcastProjectSaved } from '../../utils/projectSync';
import { WORKFLOW_STATE_SCHEMA_VERSION } from './workflowStateSchema';
import {
  markProjectCanvasSaved,
  PRIMARY_PROJECT_CANVAS_ID,
  writeProjectCanvasWorkflowState,
} from '../../utils/projectCanvasStorage';

const PERSIST_DEBOUNCE_MS = 420;

export type WorkflowPersistencePhase = 'idle' | 'dirty' | 'saving' | 'saved' | 'error';

export interface WorkflowPersistenceStatus {
  phase: WorkflowPersistencePhase;
  projectId?: string;
  canvasId?: string;
  pending: boolean;
  saveAgain: boolean;
  revision?: number;
  updatedAt?: number;
  error?: string;
}

let pendingPersist:
  | {
      projectId: string;
      canvasId: string;
      payload: PersistedWorkflowState;
    }
  | undefined;
let pendingPersistTimer: ReturnType<typeof setTimeout> | undefined;
let persistenceSuspendDepth = 0;
let persistenceStatus: WorkflowPersistenceStatus = {
  phase: 'idle',
  pending: false,
  saveAgain: false,
};
const persistenceStatusListeners = new Set<(status: WorkflowPersistenceStatus) => void>();

function setPersistenceStatus(patch: Partial<WorkflowPersistenceStatus>) {
  persistenceStatus = {
    ...persistenceStatus,
    ...patch,
  };
  persistenceStatusListeners.forEach((listener) => listener(persistenceStatus));
}

export function getWorkflowPersistenceStatus() {
  return persistenceStatus;
}

export function subscribeWorkflowPersistenceStatus(listener: (status: WorkflowPersistenceStatus) => void) {
  persistenceStatusListeners.add(listener);
  listener(persistenceStatus);
  return () => {
    persistenceStatusListeners.delete(listener);
  };
}

export function hasPendingWorkflowPersistence(projectId?: string) {
  return Boolean(pendingPersist && (!projectId || pendingPersist.projectId === projectId));
}

function persistPayload(state: PersistableWorkflowState): PersistedWorkflowState {
  return {
    schemaVersion: WORKFLOW_STATE_SCHEMA_VERSION,
    viewport: state.viewport,
    logs: state.logs.slice(0, 200),
    canvasNodes: state.canvasNodes,
    selectedCanvasNodeId: state.selectedCanvasNodeId,
    selectedCanvasNodeIds: state.selectedCanvasNodeIds,
    canvasEdges: state.canvasEdges,
    selectedCanvasEdgeId: state.selectedCanvasEdgeId,
    canvasPrefs: state.canvasPrefs,
    imageProviders: stripProviderSecrets(state.imageProviders),
    activeImageProviderId: state.activeImageProviderId,
    videoProviders: stripProviderSecrets(state.videoProviders),
    activeVideoProviderId: state.activeVideoProviderId,
  };
}

function writePersistedProjectState(projectId: string, canvasId: string, payload: PersistedWorkflowState) {
  const written = writeProjectCanvasWorkflowState(projectId, canvasId, payload);
  if (!written) {
    throw new Error('Project data could not be written to browser storage. Storage may be full or unavailable.');
  }
  markProjectCanvasSaved(projectId, canvasId, payload);
  return canvasProjectRepository.markProjectSaved(projectId);
}

function flushPendingPersistence() {
  if (pendingPersistTimer) {
    clearTimeout(pendingPersistTimer);
    pendingPersistTimer = undefined;
  }
  const pending = pendingPersist;
  pendingPersist = undefined;
  if (pending) {
    setPersistenceStatus({
      phase: 'saving',
      projectId: pending.projectId,
      canvasId: pending.canvasId,
      pending: false,
      saveAgain: false,
      error: undefined,
    });
    try {
      const savedProject = writePersistedProjectState(pending.projectId, pending.canvasId, pending.payload);
      if (savedProject) {
        broadcastProjectSaved(savedProject);
      }
      setPersistenceStatus({
        phase: 'saved',
        projectId: pending.projectId,
        canvasId: pending.canvasId,
        pending: false,
        saveAgain: false,
        revision: savedProject?.revision,
        updatedAt: savedProject?.updatedAt ?? Date.now(),
        error: undefined,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to save canvas state.';
      setPersistenceStatus({
        phase: 'error',
        projectId: pending.projectId,
        canvasId: pending.canvasId,
        pending: false,
        saveAgain: false,
        updatedAt: Date.now(),
        error: message,
      });
      console.error('Canvas persistence failed', error);
    }
  }
}

function schedulePersistenceFlush() {
  if (persistenceSuspendDepth > 0) {
    return;
  }
  if (pendingPersistTimer) {
    clearTimeout(pendingPersistTimer);
  }
  pendingPersistTimer = setTimeout(flushPendingPersistence, PERSIST_DEBOUNCE_MS);
}

export function persistWorkflowState(state: PersistableWorkflowState, options?: PersistOptions) {
  if (!state.currentProjectId) {
    return;
  }

  const canvasId = state.currentCanvasId ?? PRIMARY_PROJECT_CANVAS_ID;
  const saveAgain = Boolean(
    pendingPersist &&
      pendingPersist.projectId === state.currentProjectId &&
      pendingPersist.canvasId === canvasId,
  );
  pendingPersist = {
    projectId: state.currentProjectId,
    canvasId,
    payload: persistPayload(state),
  };
  setPersistenceStatus({
    phase: 'dirty',
    projectId: state.currentProjectId,
    canvasId,
    pending: true,
    saveAgain,
    error: undefined,
  });
  if (options?.immediate) {
    flushPendingPersistence();
    return;
  }
  schedulePersistenceFlush();
}

export function flushWorkflowPersistence() {
  flushPendingPersistence();
}

export function deferWorkflowPersistence(delayMs = PERSIST_DEBOUNCE_MS) {
  if (!pendingPersist) {
    return;
  }
  if (persistenceSuspendDepth > 0) {
    return;
  }
  if (pendingPersistTimer) {
    clearTimeout(pendingPersistTimer);
  }
  pendingPersistTimer = setTimeout(flushPendingPersistence, delayMs);
}

export function suspendWorkflowPersistence() {
  persistenceSuspendDepth += 1;
  if (pendingPersistTimer) {
    clearTimeout(pendingPersistTimer);
    pendingPersistTimer = undefined;
  }
}

export function resumeWorkflowPersistence(delayMs = PERSIST_DEBOUNCE_MS) {
  persistenceSuspendDepth = Math.max(0, persistenceSuspendDepth - 1);
  if (persistenceSuspendDepth > 0 || !pendingPersist) {
    return;
  }
  if (pendingPersistTimer) {
    clearTimeout(pendingPersistTimer);
  }
  pendingPersistTimer = setTimeout(flushPendingPersistence, delayMs);
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', flushPendingPersistence);
  window.addEventListener('pagehide', flushPendingPersistence);
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      flushPendingPersistence();
    }
  });
}

if (import.meta.hot) {
  import.meta.hot.on('vite:beforeUpdate', flushPendingPersistence);
  import.meta.hot.dispose(flushPendingPersistence);
}
