import type { StateCreator } from 'zustand';
import type { WorkflowStore } from './workflowStoreTypes';

export type WorkflowStoreSlice<TKey extends keyof WorkflowStore> = StateCreator<
  WorkflowStore,
  [],
  [],
  Pick<WorkflowStore, TKey>
>;
