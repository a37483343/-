import { persistWorkflowState } from './workflowPersistence';
import type { WorkflowStoreSlice } from './workflowSliceTypes';

type WorkflowViewportAction = 'setViewport' | 'commitViewport' | 'resetViewport';

export const createWorkflowViewportSlice: WorkflowStoreSlice<WorkflowViewportAction> = (set) => ({
  setViewport: (viewport, options) => {
    set((state) => {
      const next = { ...state, viewport };
      if (options?.persist !== false) {
        persistWorkflowState(next);
      }
      return next;
    });
  },
  commitViewport: (viewport) => {
    set((state) => {
      const next = { ...state, viewport };
      persistWorkflowState(next);
      return next;
    });
  },
  resetViewport: () => {
    set((state) => {
      const next = { ...state, viewport: { x: 0, y: 0, zoom: 1 } };
      persistWorkflowState(next);
      return next;
    });
  },
});
