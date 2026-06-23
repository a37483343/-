import type { WorkflowStore } from './workflowStoreTypes';

export const selectWorkflowCurrentProjectId = (state: WorkflowStore) => state.currentProjectId;

export const selectWorkflowViewport = (state: WorkflowStore) => state.viewport;

export const selectWorkflowCanvasPrefs = (state: WorkflowStore) => state.canvasPrefs;

export const selectWorkflowUndoCanvas = (state: WorkflowStore) => state.undoCanvas;

export const selectWorkflowImageProviders = (state: WorkflowStore) => state.imageProviders;

export const selectWorkflowActiveImageProviderId = (state: WorkflowStore) => state.activeImageProviderId;

export const selectWorkflowVideoProviders = (state: WorkflowStore) => state.videoProviders;

export const selectWorkflowActiveVideoProviderId = (state: WorkflowStore) => state.activeVideoProviderId;

export const selectWorkflowCanvasNodes = (state: WorkflowStore) => state.canvasNodes;

export const selectWorkflowLogs = (state: WorkflowStore) => state.logs;

export const selectWorkflowLogCount = (state: WorkflowStore) => state.logs.length;

export const selectWorkflowClearLogs = (state: WorkflowStore) => state.clearLogs;

export const selectWorkflowImageProviderState = (state: WorkflowStore) => ({
  imageProviders: state.imageProviders,
  activeImageProviderId: state.activeImageProviderId,
});

export const selectWorkflowImageProviderActions = (state: WorkflowStore) => ({
  setActiveImageProvider: state.setActiveImageProvider,
  updateImageProvider: state.updateImageProvider,
});

export const selectWorkflowApiPanelState = (state: WorkflowStore) => ({
  imageProviders: state.imageProviders,
  activeImageProviderId: state.activeImageProviderId,
  setActiveImageProvider: state.setActiveImageProvider,
  updateImageProvider: state.updateImageProvider,
  videoProviders: state.videoProviders,
  activeVideoProviderId: state.activeVideoProviderId,
  setActiveVideoProvider: state.setActiveVideoProvider,
  updateVideoProvider: state.updateVideoProvider,
  addVideoProvider: state.addVideoProvider,
  deleteVideoProvider: state.deleteVideoProvider,
  addLog: state.addLog,
});

export const selectWorkflowGenerationStudioState = (state: WorkflowStore) => ({
  imageProviders: state.imageProviders,
  activeImageProviderId: state.activeImageProviderId,
  setActiveImageProvider: state.setActiveImageProvider,
  updateImageProvider: state.updateImageProvider,
  videoProviders: state.videoProviders,
  activeVideoProviderId: state.activeVideoProviderId,
  setActiveVideoProvider: state.setActiveVideoProvider,
  updateVideoProvider: state.updateVideoProvider,
  addCanvasNode: state.addCanvasNode,
  selectCanvasNode: state.selectCanvasNode,
  currentProjectId: state.currentProjectId,
  canvasNodes: state.canvasNodes,
});
