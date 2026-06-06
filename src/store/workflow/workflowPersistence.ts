import type {
  PersistableWorkflowState,
  PersistedWorkflowState,
  PersistOptions,
} from './workflowStoreTypes';
import { stripProviderSecrets } from '../../utils/localProviderSecrets';
import { writeStorage } from '../../utils/storage';
import {
  projectWorkflowStorageKey,
  touchProjectUpdatedAt,
} from '../../utils/projectRepository';

const PERSIST_DEBOUNCE_MS = 420;

let pendingPersist:
  | {
      projectId: string;
      payload: PersistedWorkflowState;
    }
  | undefined;
let pendingPersistTimer: ReturnType<typeof setTimeout> | undefined;
let persistenceSuspendDepth = 0;

function persistPayload(state: PersistableWorkflowState): PersistedWorkflowState {
  return {
    nodes: state.nodes,
    edges: state.edges,
    selectedNodeId: state.selectedNodeId,
    viewport: state.viewport,
    director: state.director,
    modelCall: state.modelCall,
    shots: state.shots,
    selectedShotIds: state.selectedShotIds,
    logs: state.logs.slice(0, 200),
    canvasNodes: state.canvasNodes,
    selectedCanvasNodeId: state.selectedCanvasNodeId,
    selectedCanvasNodeIds: state.selectedCanvasNodeIds,
    canvasEdges: state.canvasEdges,
    selectedCanvasEdgeId: state.selectedCanvasEdgeId,
    canvasPrefs: state.canvasPrefs,
    imageProviders: stripProviderSecrets(state.imageProviders),
    activeImageProviderId: state.activeImageProviderId,
  };
}

function writePersistedProjectState(projectId: string, payload: PersistedWorkflowState) {
  writeStorage(projectWorkflowStorageKey(projectId), payload);
  touchProjectUpdatedAt(projectId);
}

function flushPendingPersistence() {
  if (pendingPersistTimer) {
    clearTimeout(pendingPersistTimer);
    pendingPersistTimer = undefined;
  }
  const pending = pendingPersist;
  pendingPersist = undefined;
  if (pending) {
    writePersistedProjectState(pending.projectId, pending.payload);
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

  pendingPersist = {
    projectId: state.currentProjectId,
    payload: persistPayload(state),
  };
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
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      flushPendingPersistence();
    }
  });
}
