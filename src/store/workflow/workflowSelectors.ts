import type { WorkflowStore } from './workflowStoreTypes';

export const selectWorkflowCurrentProjectId = (state: WorkflowStore) => state.currentProjectId;

export const selectWorkflowViewport = (state: WorkflowStore) => state.viewport;

export const selectWorkflowCanvasPrefs = (state: WorkflowStore) => state.canvasPrefs;

export const selectWorkflowUndoCanvas = (state: WorkflowStore) => state.undoCanvas;

export const selectWorkflowRedoCanvas = (state: WorkflowStore) => state.redoCanvas;

export const selectWorkflowCanvasNodes = (state: WorkflowStore) => state.canvasNodes;

export const selectWorkflowLogs = (state: WorkflowStore) => state.logs;

export const selectWorkflowLogCount = (state: WorkflowStore) => state.logs.length;

export const selectWorkflowClearLogs = (state: WorkflowStore) => state.clearLogs;

export const selectWorkflowGenerationStudioState = (state: WorkflowStore) => ({
  addCanvasNode: state.addCanvasNode,
  selectCanvasNode: state.selectCanvasNode,
  currentProjectId: state.currentProjectId,
  canvasNodes: state.canvasNodes,
});
