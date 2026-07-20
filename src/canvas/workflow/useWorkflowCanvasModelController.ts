import { useCallback, type MutableRefObject } from 'react';
import { useSelectedImagePreviewActions } from '../features/image-preview/useSelectedImagePreviewActions';
import { useCanvasCommands } from '../hooks/useCanvasCommands';
import { useAgentEngineStore } from '../../store/agentEngineStore';
import { useProviderRuntime } from '../../providers';
import { useGeneratedHistoryStore } from '../../store/generatedHistoryStore';
import { useToastStore } from '../../store/toastStore';
import { useWorkflowStore } from '../../store/workflowStore';
import {
  selectWorkflowCanvasPrefs,
  selectWorkflowUndoCanvas,
  selectWorkflowViewport,
} from '../../store/workflow/workflowSelectors';
import { useCanvasDragStore } from '../../stores/canvasDragStore';
import { useCanvasInteractionStore } from '../../stores/canvasInteractionStore';
import { useWorkflowCanvasAssistantContext } from './useWorkflowCanvasAssistantContext';
import { useWorkflowCanvasDerivedState } from './useWorkflowCanvasDerivedState';
import { useWorkflowCanvasGraphData } from './useWorkflowCanvasGraphData';
import { useWorkflowCanvasImageEditSession } from './useWorkflowCanvasImageEditSession';
import { useWorkflowCanvasImageGridSplitCommands } from './useWorkflowCanvasImageGridSplitCommands';
import { useWorkflowCanvasImagePreviewCommands } from './useWorkflowCanvasImagePreviewCommands';
import { useWorkflowCanvasMultiAngleCommands } from './useWorkflowCanvasMultiAngleCommands';
import { useWorkflowCanvasMultiAngleSession } from './useWorkflowCanvasMultiAngleSession';
import { useWorkflowCanvasSmartLayerCommands } from './useWorkflowCanvasSmartLayerCommands';
import { useWorkflowCanvasSmartLayerSession } from './useWorkflowCanvasSmartLayerSession';
import { useWorkflowCanvasNodeInputState } from './useWorkflowCanvasNodeInputState';
import { useWorkflowCanvasSelectionState } from './useWorkflowCanvasSelectionState';
import type { useWorkflowCanvasWorkspaceController } from './useWorkflowCanvasWorkspaceController';

type WorkspaceController = ReturnType<typeof useWorkflowCanvasWorkspaceController>;

interface WorkflowCanvasModelControllerOptions {
  interactionActiveRef: MutableRefObject<boolean>;
  workspace: WorkspaceController;
}

export function useWorkflowCanvasModelController({
  interactionActiveRef,
  workspace,
}: WorkflowCanvasModelControllerOptions) {
  const graph = useWorkflowCanvasGraphData();
  const selection = useWorkflowCanvasSelectionState({ interactionActiveRef });
  const viewport = useWorkflowStore(selectWorkflowViewport);
  const canvasPrefs = useWorkflowStore(selectWorkflowCanvasPrefs);
  const providerState = useProviderRuntime();
  const { textProviders, activeTextProviderId } = providerState;
  const agentEngine = useAgentEngineStore((state) => state.engine);
  const selectCanvasNode = useCanvasInteractionStore((state) => state.selectNode);
  const selectCanvasNodes = useCanvasInteractionStore((state) => state.selectNodes);
  const selectCanvasEdge = useCanvasInteractionStore((state) => state.selectEdge);
  const setHoveredEdgeId = useCanvasInteractionStore((state) => state.setHoveredEdgeId);
  const setDraggingNodeIds = useCanvasDragStore((state) => state.setDraggingNodeIds);
  const clearDraggingNodeIds = useCanvasDragStore((state) => state.clearDraggingNodeIds);
  const undoCanvas = useWorkflowStore(selectWorkflowUndoCanvas);
  const pushToast = useToastStore((state) => state.pushToast);
  const generatedHistoryPanelOpen = useGeneratedHistoryStore((state) => state.panelOpen);
  const setGeneratedHistoryPanelOpen = useGeneratedHistoryStore((state) => state.setPanelOpen);
  const canvasCommands = useCanvasCommands();
  const clearCanvasNodeSelection = useCallback(() => selectCanvasNodes([]), [selectCanvasNodes]);
  const mutations = {
    addCanvasNode: canvasCommands.addNode,
    updateCanvasNode: canvasCommands.patchNode,
    updateCanvasNodesBatch: canvasCommands.patchNodes,
    deleteCanvasNodes: canvasCommands.deleteNodes,
    addCanvasEdge: canvasCommands.addEdge,
    addCanvasEdgesBatch: canvasCommands.addEdges,
    deleteCanvasEdge: canvasCommands.deleteEdge,
    setCanvasGraph: canvasCommands.setGraph,
    clearCanvasGraph: canvasCommands.clearGraph,
    updateCanvasPrefs: canvasCommands.updatePrefs,
    setViewport: canvasCommands.setViewport,
    commitViewport: canvasCommands.commitViewport,
    resetViewport: canvasCommands.resetViewport,
  };
  const imageEdit = useWorkflowCanvasImageEditSession({
    currentProjectId: workspace.project.currentProjectId,
    nodeById: graph.nodeById,
    selectCanvasNode,
    closeImagePreview: workspace.floating.closePreviewImage,
  });
  const multiAngle = useWorkflowCanvasMultiAngleSession({
    currentProjectId: workspace.project.currentProjectId,
    nodeById: graph.nodeById,
    selectCanvasNode,
    closeImagePreview: workspace.floating.closePreviewImage,
  });
  const smartLayer = useWorkflowCanvasSmartLayerSession({
    currentProjectId: workspace.project.currentProjectId,
    nodeById: graph.nodeById,
    selectCanvasNode,
    closeImagePreview: workspace.floating.closePreviewImage,
  });
  const inputs = useWorkflowCanvasNodeInputState({
    nodes: graph.nodes,
    canvasEdges: graph.canvasEdges,
    nodeById: graph.nodeById,
  });
  const imagePreview = useWorkflowCanvasImagePreviewCommands({
    nodes: graph.nodes,
    inputPreviewAssetIdsByNodeId: inputs.inputPreviewAssetIdsByNodeId,
    setPreviewImage: workspace.floating.setPreviewImage,
    openImageEditWorkspace: (nodeId) => {
      multiAngle.closeMultiAngleWorkspace();
      smartLayer.closeSmartLayerWorkspace();
      imageEdit.openImageEditWorkspace(nodeId);
    },
    openMultiAngleWorkspace: (nodeId) => {
      imageEdit.closeImageEditWorkspace();
      smartLayer.closeSmartLayerWorkspace();
      multiAngle.openMultiAngleWorkspace(nodeId);
    },
    updateCanvasNode: mutations.updateCanvasNode,
    pushToast,
  });
  const imageGrid = useWorkflowCanvasImageGridSplitCommands({
    nodesRef: graph.nodesRef,
    inputPreviewAssetIdsByNodeId: inputs.inputPreviewAssetIdsByNodeId,
    addCanvasNode: mutations.addCanvasNode,
    selectCanvasNodes,
    pushToast,
  });
  const multiAngleCommands = useWorkflowCanvasMultiAngleCommands({
    nodesRef: graph.nodesRef,
    inputPreviewAssetIdsByNodeId: inputs.inputPreviewAssetIdsByNodeId,
    imageProviders: providerState.imageProviders,
    activeImageProviderId: providerState.activeImageProviderId,
    addCanvasNode: mutations.addCanvasNode,
    updateCanvasNode: mutations.updateCanvasNode,
    selectCanvasNodes,
    pushToast,
  });
  const smartLayerCommands = useWorkflowCanvasSmartLayerCommands({
    nodesRef: graph.nodesRef,
    edgesRef: graph.canvasEdgesRef,
    inputPreviewAssetIdsByNodeId: inputs.inputPreviewAssetIdsByNodeId,
    addCanvasNode: mutations.addCanvasNode,
    addCanvasEdge: mutations.addCanvasEdge,
    updateCanvasNode: mutations.updateCanvasNode,
    selectCanvasNodes,
    openSmartLayerWorkspace: smartLayer.openSmartLayerWorkspace,
    closeOtherEditors: () => {
      imageEdit.closeImageEditWorkspace();
      multiAngle.closeMultiAngleWorkspace();
    },
    pushToast,
  });
  const derived = useWorkflowCanvasDerivedState({
    nodes: graph.nodes,
    nodeById: graph.nodeById,
    selectedCanvasNodeIds: selection.selectedCanvasNodeIds,
    deferredSelectedNodeIds: selection.deferredSelectedNodeIds,
    textProviders,
    activeTextProviderId,
  });
  const assistant = useWorkflowCanvasAssistantContext({
    selectedNodes: derived.deferredSelectedNodes,
    nodes: graph.nodes,
    canvasEdges: graph.canvasEdges,
  });
  const selectedImages = useSelectedImagePreviewActions({
    selectedNodes: derived.deferredSelectedNodes,
    inputPreviewAssetIdsByNodeId: inputs.inputPreviewAssetIdsByNodeId,
    patchNodes: mutations.updateCanvasNodesBatch,
    pushToast,
    onOpenImageEdit: imagePreview.openImageEdit,
    onDownloadImage: imagePreview.downloadImageAsset,
  });

  return {
    graph,
    selection: {
      ...selection,
      selectCanvasNode,
      selectCanvasNodes,
      clearCanvasNodeSelection,
      selectCanvasEdge,
      setHoveredEdgeId,
    },
    providers: {
      agentEngine,
      ...providerState,
    },
    stores: {
      viewport,
      canvasPrefs,
      setDraggingNodeIds,
      clearDraggingNodeIds,
      undoCanvas,
      pushToast,
      generatedHistoryPanelOpen,
      setGeneratedHistoryPanelOpen,
      canvasCommands,
    },
    mutations,
    imageEdit,
    multiAngle,
    multiAngleCommands,
    smartLayer,
    smartLayerCommands,
    inputs,
    imagePreview,
    imageGrid,
    derived,
    assistant,
    selectedImages,
  };
}
