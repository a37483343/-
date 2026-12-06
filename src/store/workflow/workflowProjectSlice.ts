import {
  createDefaultWorkflowState,
  loadWorkflowState,
} from './workflowInitialState';
import {
  flushWorkflowPersistence,
  persistWorkflowState,
} from './workflowPersistence';
import type { WorkflowStoreSlice } from './workflowSliceTypes';
import {
  ensureProjectCanvases,
  readActiveProjectCanvasId,
  writeActiveProjectCanvasId,
} from '../../utils/projectCanvasStorage';

type WorkflowProjectAction = 'loadProject' | 'loadCanvas' | 'resetForProject' | 'resetForCanvas' | 'clearProject';

export const createWorkflowProjectSlice: WorkflowStoreSlice<WorkflowProjectAction> = (set, get) => ({
  loadProject: (projectId) => {
    flushWorkflowPersistence();
    const canvasId = readActiveProjectCanvasId(projectId);
    set({
      ...loadWorkflowState(projectId, canvasId),
      currentProjectId: projectId,
      currentCanvasId: canvasId,
      canvasUndoStack: [],
      canvasRedoStack: [],
    });
  },
  loadCanvas: (projectId, canvasId) => {
    flushWorkflowPersistence();
    writeActiveProjectCanvasId(projectId, canvasId);
    set({
      ...loadWorkflowState(projectId, canvasId),
      currentProjectId: projectId,
      currentCanvasId: canvasId,
      canvasUndoStack: [],
      canvasRedoStack: [],
    });
  },
  resetForProject: (projectId) => {
    flushWorkflowPersistence();
    const [primaryCanvas] = ensureProjectCanvases(projectId);
    writeActiveProjectCanvasId(projectId, primaryCanvas.id);
    const next = {
      ...createDefaultWorkflowState(projectId),
      currentProjectId: projectId,
      currentCanvasId: primaryCanvas.id,
      canvasUndoStack: [],
      canvasRedoStack: [],
    };
    persistWorkflowState(next, { immediate: true });
    set(next);
  },
  resetForCanvas: (projectId, canvasId) => {
    flushWorkflowPersistence();
    writeActiveProjectCanvasId(projectId, canvasId);
    const current = get();
    const next = {
      ...createDefaultWorkflowState(projectId),
      canvasPrefs: current.canvasPrefs,
      imageProviders: current.imageProviders,
      activeImageProviderId: current.activeImageProviderId,
      videoProviders: current.videoProviders,
      activeVideoProviderId: current.activeVideoProviderId,
      currentProjectId: projectId,
      currentCanvasId: canvasId,
      canvasUndoStack: [],
      canvasRedoStack: [],
    };
    persistWorkflowState(next, { immediate: true });
    set(next);
  },
  clearProject: () => {
    flushWorkflowPersistence();
    set({
      ...createDefaultWorkflowState(),
      currentProjectId: undefined,
      currentCanvasId: undefined,
      canvasUndoStack: [],
      canvasRedoStack: [],
    });
  },
});
