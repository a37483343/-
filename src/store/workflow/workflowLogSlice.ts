import { persistWorkflowState } from './workflowPersistence';
import type { WorkflowStoreSlice } from './workflowSliceTypes';

type WorkflowLogAction = 'addLog' | 'clearLogs';

export const createWorkflowLogSlice: WorkflowStoreSlice<WorkflowLogAction> = (set) => ({
  addLog: (log, options) => {
    set((state) => {
      const next = { ...state, logs: [log, ...state.logs].slice(0, 200) };
      if (options?.persist !== false) {
        persistWorkflowState(next);
      }
      return next;
    });
  },
  clearLogs: () => {
    set((state) => {
      const next = { ...state, logs: [] };
      persistWorkflowState(next);
      return next;
    });
  },
});
