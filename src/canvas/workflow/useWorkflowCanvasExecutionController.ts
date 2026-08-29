import { useCallback, type MutableRefObject } from 'react';
import { useWorkflowStore } from '../../store/workflowStore';
import { createWorkflowId } from '../../store/workflow/workflowIds';
import type { CanvasClipboard } from '../features/clipboard/canvasClipboard';
import { useWorkflowCanvasCleanupCommands } from './useWorkflowCanvasCleanupCommands';
import { useWorkflowCanvasClipboardCommands } from './useWorkflowCanvasClipboardCommands';
import { useWorkflowCanvasCodexImageWorkflow } from './useWorkflowCanvasCodexImageWorkflow';
import { useWorkflowCanvasDropHandlers } from './useWorkflowCanvasDropHandlers';
import { useWorkflowCanvasExecutionCommands } from './useWorkflowCanvasExecutionCommands';
import { useWorkflowCanvasFileCommands } from './useWorkflowCanvasFileCommands';
import { useWorkflowCanvasHistoryCommands } from './useWorkflowCanvasHistoryCommands';
import { useWorkflowCanvasImagePreviewNodeCommands } from './useWorkflowCanvasImagePreviewNodeCommands';
import type { useWorkflowCanvasInteractionController } from './useWorkflowCanvasInteractionController';
import { useWorkflowCanvasMetaInstructionCommands } from './useWorkflowCanvasMetaInstructionCommands';
import type { useWorkflowCanvasModelController } from './useWorkflowCanvasModelController';
import { useWorkflowCanvasNodeCommands } from './useWorkflowCanvasNodeCommands';
import { useWorkflowCanvasReferenceInputCommands } from './useWorkflowCanvasReferenceInputCommands';
import type { useWorkflowCanvasViewportDomainController } from './useWorkflowCanvasViewportDomainController';
import type { useWorkflowCanvasWorkspaceController } from './useWorkflowCanvasWorkspaceController';
import { META_INSTRUCTION_DEFAULT_IMAGE_CONCURRENCY } from './workflowCanvasGenerationConfig';

type InteractionController = ReturnType<typeof useWorkflowCanvasInteractionController>;
type ModelController = ReturnType<typeof useWorkflowCanvasModelController>;
type ViewportController = ReturnType<typeof useWorkflowCanvasViewportDomainController>;
type WorkspaceController = ReturnType<typeof useWorkflowCanvasWorkspaceController>;

interface WorkflowCanvasExecutionControllerOptions {
  canvasClipboardRef: MutableRefObject<CanvasClipboard | null>;
  interaction: InteractionController;
  model: ModelController;
  viewport: ViewportController;
  workspace: WorkspaceController;
}

export function useWorkflowCanvasExecutionController({
  canvasClipboardRef,
  interaction,
  model,
  viewport,
  workspace,
}: WorkflowCanvasExecutionControllerOptions) {
  const { graph, selection, providers, stores, mutations, derived } = model;
  const { floating, assistant, project } = workspace;
  const previewNodes = useWorkflowCanvasImagePreviewNodeCommands({
    nodesRef: graph.nodesRef,
    canvasEdgesRef: graph.canvasEdgesRef,
    addCanvasNode: mutations.addCanvasNode,
    addCanvasEdge: mutations.addCanvasEdge,
    updateCanvasNode: mutations.updateCanvasNode,
    getLatestCanvasNodes: () => useWorkflowStore.getState().canvasNodes,
  });
  const execution = useWorkflowCanvasExecutionCommands({
    nodes: graph.nodes,
    selectedNode: derived.selectedNode,
    nodesRef: graph.nodesRef,
    selectedCanvasNodeIdsRef: selection.selectedCanvasNodeIdsRef,
    selectedCanvasEdgeIdRef: selection.selectedCanvasEdgeIdRef,
    selectCanvasNode: selection.selectCanvasNode,
    selectCanvasNodes: selection.selectCanvasNodes,
    selectCanvasEdge: selection.selectCanvasEdge,
    updateCanvasNode: mutations.updateCanvasNode,
    createAutoImagePreviewNode: previewNodes.createAutoImagePreviewNode,
    finalizeAutoImagePreviewNode: previewNodes.finalizeAutoImagePreviewNode,
    metaInstructionDefaultImageConcurrency: META_INSTRUCTION_DEFAULT_IMAGE_CONCURRENCY,
    pushToast: stores.pushToast,
  });
  const nodes = useWorkflowCanvasNodeCommands({
    addCanvasNode: mutations.addCanvasNode,
    addCanvasEdge: mutations.addCanvasEdge,
    updateCanvasNodesBatch: mutations.updateCanvasNodesBatch,
    setCanvasGraph: mutations.setCanvasGraph,
    clearCanvasGraph: mutations.clearCanvasGraph,
    applyViewport: viewport.applyViewport,
    selectCanvasNodes: selection.selectCanvasNodes,
    imageProviders: providers.imageProviders,
    activeImageProviderId: providers.activeImageProviderId,
    selectedNodes: derived.selectedNodes,
    selectedBounds: derived.selectedBounds,
    defaultMenuPosition: floating.menu?.world,
    toWorld: viewport.toWorld,
    closeCreateMenu: floating.closeCreateMenu,
    closeConnectionActionMenu: floating.closeConnectionActionMenu,
    pushToast: stores.pushToast,
    allNodes: graph.nodes,
    allEdges: graph.canvasEdges,
  });
  const files = useWorkflowCanvasFileCommands({
    addImageFiles: nodes.addImageFiles,
    importCanvasFile: nodes.importCanvasFile,
    uploadPosition: floating.menu?.world ?? { x: 140, y: 140 },
  });
  const clipboard = useWorkflowCanvasClipboardCommands({
    canvasClipboardRef,
    nodesRef: graph.nodesRef,
    canvasEdgesRef: graph.canvasEdgesRef,
    selectedCanvasNodeIdsRef: selection.selectedCanvasNodeIdsRef,
    addImageFile: nodes.addImageFile,
    setCanvasGraph: mutations.setCanvasGraph,
    selectCanvasNodes: selection.selectCanvasNodes,
    createId: createWorkflowId,
    defaultMenuPosition: floating.menu?.world,
    closeCreateMenu: floating.closeCreateMenu,
    closeConnectionActionMenu: floating.closeConnectionActionMenu,
    pushToast: stores.pushToast,
  });
  const drop = useWorkflowCanvasDropHandlers({
    agentEngine: providers.agentEngine,
    toWorld: viewport.toWorld,
    addAssistantImageAsset: nodes.addAssistantImageAsset,
    addImageFiles: nodes.addImageFiles,
    pushToast: stores.pushToast,
  });
  const cleanup = useWorkflowCanvasCleanupCommands({
    currentProjectId: project.currentProjectId,
    cleanupRunning: floating.cleanupRunning,
    setCleanupRunning: floating.setCleanupRunning,
    setCleanupDialogOpen: floating.setCleanupDialogOpen,
    updateCanvasNodesBatch: mutations.updateCanvasNodesBatch,
    closeCreateMenu: floating.closeCreateMenu,
    closeConnectionActionMenu: floating.closeConnectionActionMenu,
    closeImagePreview: floating.closePreviewImage,
    hideEdgeCutAction: viewport.hideEdgeCutAction,
    setDragOver: drop.setDragOver,
    setLogsOpen: floating.setLogsOpen,
    setExpandedHistoryNodeIds: floating.setExpandedHistoryNodeIds,
    clearSelectionPreview: interaction.clearSelectionPreview,
    clearConnectionDraftPreview: interaction.clearConnectionDraftPreview,
    clearSnapGuidePreview: interaction.clearSnapGuidePreview,
    clearNodePreviewPositions: interaction.clearNodePreviewPositions,
    clearNodePreviewSizes: interaction.clearNodePreviewSizes,
    pushToast: stores.pushToast,
  });
  const references = useWorkflowCanvasReferenceInputCommands({
    deleteCanvasEdge: mutations.deleteCanvasEdge,
    setCanvasGraph: mutations.setCanvasGraph,
    selectCanvasNode: selection.selectCanvasNode,
    pushToast: stores.pushToast,
  });
  const history = useWorkflowCanvasHistoryCommands({
    nodes: graph.nodes,
    addCanvasNode: mutations.addCanvasNode,
    addCanvasEdge: mutations.addCanvasEdge,
    updateCanvasNode: mutations.updateCanvasNode,
    setExpandedHistoryNodeIds: floating.setExpandedHistoryNodeIds,
    pushToast: stores.pushToast,
  });
  const meta = useWorkflowCanvasMetaInstructionCommands({
    nodes: graph.nodes,
    nodesRef: graph.nodesRef,
    selectedCanvasNodeIdsRef: selection.selectedCanvasNodeIdsRef,
    textProviders: providers.textProviders,
    activeTextProviderId: providers.activeTextProviderId,
    imageProviders: providers.imageProviders,
    updateCanvasNode: mutations.updateCanvasNode,
    selectCanvasNodes: selection.selectCanvasNodes,
    createAutoImagePreviewNode: previewNodes.createAutoImagePreviewNode,
    runCanvasNodeWithImagePreview: execution.runCanvasNodeWithImagePreview,
    pushToast: stores.pushToast,
  });
  const codex = useWorkflowCanvasCodexImageWorkflow({
    nodesRef: graph.nodesRef,
    selectedCanvasNodeIdsRef: selection.selectedCanvasNodeIdsRef,
    currentProjectId: project.currentProjectId,
    codexMessages: project.codexMessages,
    aiAssistantCollapsed: assistant.aiAssistantCollapsed,
    addCanvasNode: mutations.addCanvasNode,
    addCanvasEdge: mutations.addCanvasEdge,
    updateCanvasNode: mutations.updateCanvasNode,
    selectCanvasNodes: selection.selectCanvasNodes,
    runCanvasNodeWithImagePreview: execution.runCanvasNodeWithImagePreview,
    toWorld: viewport.toWorld,
    updateCodexMessage: project.updateCodexMessage,
    pushToast: stores.pushToast,
  });
  const deleteNodesWithAssets = useCallback((ids: string[]) => {
    mutations.deleteCanvasNodes(Array.from(new Set(ids)));
  }, [mutations.deleteCanvasNodes]);

  return {
    ...execution,
    ...nodes,
    ...files,
    ...clipboard,
    ...drop,
    ...cleanup,
    ...references,
    ...history,
    ...meta,
    ...codex,
    deleteNodesWithAssets,
  };
}
