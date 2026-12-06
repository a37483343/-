import { create } from 'zustand';
import { canvasProjectRepository } from '../utils/projectRepository';
import { createWorkflowGraphSlice } from './workflow/workflowGraphSlice';
import { loadWorkflowState } from './workflow/workflowInitialState';
import { createWorkflowLogSlice } from './workflow/workflowLogSlice';
import {
  deferWorkflowPersistence,
  flushWorkflowPersistence,
  resumeWorkflowPersistence,
  suspendWorkflowPersistence,
} from './workflow/workflowPersistence';
import { createWorkflowPreferencesSlice } from './workflow/workflowPreferencesSlice';
import { createWorkflowProjectSlice } from './workflow/workflowProjectSlice';
import { createWorkflowProviderSlice } from './workflow/workflowProviderSlice';
import { createWorkflowSelectionSlice } from './workflow/workflowSelectionSlice';
import type { WorkflowStore } from './workflow/workflowStoreTypes';
import { createWorkflowViewportSlice } from './workflow/workflowViewportSlice';
import { readActiveProjectCanvasId } from '../utils/projectCanvasStorage';

export { createWorkflowId } from './workflow/workflowIds';
export {
  deferWorkflowPersistence,
  flushWorkflowPersistence,
  resumeWorkflowPersistence,
  suspendWorkflowPersistence,
};
export { createCanvasNode } from './workflow/workflowCanvasNodeFactory';

const initialProjectId = canvasProjectRepository.readCurrentProjectId();
const initialCanvasId = initialProjectId ? readActiveProjectCanvasId(initialProjectId) : undefined;
const initialState = loadWorkflowState(initialProjectId, initialCanvasId);

export const useWorkflowStore = create<WorkflowStore>((set, get, store) => ({
  ...initialState,
  currentProjectId: initialProjectId,
  currentCanvasId: initialCanvasId,
  canvasUndoStack: [],
  canvasRedoStack: [],
  ...createWorkflowProjectSlice(set, get, store),
  ...createWorkflowGraphSlice(set, get, store),
  ...createWorkflowSelectionSlice(set, get, store),
  ...createWorkflowViewportSlice(set, get, store),
  ...createWorkflowLogSlice(set, get, store),
  ...createWorkflowPreferencesSlice(set, get, store),
  ...createWorkflowProviderSlice(set, get, store),
}));
