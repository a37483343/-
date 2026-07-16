import {
  createDefaultWorkflowState,
  loadWorkflowState,
} from './workflowInitialState';
import {
  flushWorkflowPersistence,
  persistWorkflowState,
} from './workflowPersistence';
import type { WorkflowStoreSlice } from './workflowSliceTypes';

type WorkflowProjectAction = 'loadProject' | 'resetForProject' | 'clearProject';

export const createWorkflowProjectSlice: WorkflowStoreSlice<WorkflowProjectAction> = (set) => ({
  loadProject: (projectId) => {
    flushWorkflowPersistence();
    set({
      ...loadWorkflowState(projectId),
      currentProjectId: projectId,
      canvasUndoStack: [],
    });
  },
  resetForProject: (projectId) => {
    flushWorkflowPersistence();
    const next = {
      ...createDefaultWorkflowState(projectId),
      currentProjectId: projectId,
      canvasUndoStack: [],
    };
    persistWorkflowState(next, { immediate: true });
    set(next);
  },
  clearProject: () => {
    flushWorkflowPersistence();
    set({
      ...createDefaultWorkflowState(),
      currentProjectId: undefined,
      canvasUndoStack: [],
    });
  },
});
