import { persistWorkflowState } from './workflowPersistence';
import type { WorkflowStoreSlice } from './workflowSliceTypes';

type WorkflowPreferencesAction = 'updateCanvasPrefs';

export const createWorkflowPreferencesSlice: WorkflowStoreSlice<WorkflowPreferencesAction> = (set) => ({
  updateCanvasPrefs: (patch) => {
    set((state) => {
      const next = { ...state, canvasPrefs: { ...state.canvasPrefs, ...patch } };
      persistWorkflowState(next);
      return next;
    });
  },
});
