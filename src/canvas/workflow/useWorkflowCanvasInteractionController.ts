import { useCallback, useEffect, useLayoutEffect } from 'react';
import { useCanvasInteractionLayer } from '../../hooks/useCanvasInteractionLayer';
import { useLatestRef } from '../hooks/useStableCanvasValues';
import { edgePath } from './workflowCanvasGeometry';
import { useWorkflowCanvasInteractionControllers } from './useWorkflowCanvasInteractionControllers';
import { useWorkflowCanvasInteractionDom } from './useWorkflowCanvasInteractionDom';
import type { useWorkflowCanvasModelController } from './useWorkflowCanvasModelController';
import type { useWorkflowCanvasViewportDomainController } from './useWorkflowCanvasViewportDomainController';
import type { useWorkflowCanvasWorkspaceController } from './useWorkflowCanvasWorkspaceController';

type LayerOptions = Parameters<typeof useCanvasInteractionLayer>[0];
type InteractionOptions = Parameters<typeof useWorkflowCanvasInteractionControllers>[0];
type InteractionDomOptions = Parameters<typeof useWorkflowCanvasInteractionDom>[0];
type ModelController = ReturnType<typeof useWorkflowCanvasModelController>;
type ViewportController = ReturnType<typeof useWorkflowCanvasViewportDomainController>;
type WorkspaceController = ReturnType<typeof useWorkflowCanvasWorkspaceController>;

interface WorkflowCanvasInteractionControllerOptions {
  refs: Pick<
    InteractionOptions['refs'],
    | 'canvasRef'
    | 'dragRef'
    | 'selectionBoxRef'
    | 'suppressNodeClickSelectionRef'
    | 'pendingReferenceRerunNodeIdsRef'
  > & {
    worldElementRef: LayerOptions['worldRef'];
    canvasGridRef: LayerOptions['gridRef'];
    interactionActiveRef: InteractionDomOptions['interactionActiveRef'];
    panningActiveRef: InteractionDomOptions['panningActiveRef'];
  };
  model: ModelController;
  viewport: ViewportController;
  workspace: WorkspaceController;
}

export function useWorkflowCanvasInteractionController({
  refs,
  model,
  viewport,
  workspace,
}: WorkflowCanvasInteractionControllerOptions) {
  const { graph, selection, providers, stores, mutations, derived } = model;
  const { floating, preferences } = workspace;
  const interactionDom = useWorkflowCanvasInteractionDom({
    canvasRef: refs.canvasRef,
    viewportRef: viewport.viewportRef,
    interactionActiveRef: refs.interactionActiveRef,
    panningActiveRef: refs.panningActiveRef,
    beginPanViewportSync: viewport.beginPanViewportSync,
    endPanViewportSync: viewport.endPanViewportSync,
    commitViewportInteraction: viewport.commitViewportInteraction,
  });

  useEffect(() => {
    if (selection.selectedCanvasNodeIds.length <= 1) {
      interactionDom.setMarqueeSelectionDomState(false);
    }
  }, [selection.selectedCanvasNodeIds.length, interactionDom.setMarqueeSelectionDomState]);

  const handleMarqueeSelectionComplete = useCallback((ids: string[]) => {
    interactionDom.setMarqueeSelectionDomState(ids.length > 1);
  }, [interactionDom.setMarqueeSelectionDomState]);
  const previews = useCanvasInteractionLayer({
    worldRef: refs.worldElementRef,
    gridRef: refs.canvasGridRef,
    nodes: graph.nodes,
    edges: graph.canvasEdges,
    nodeHandlePoint: viewport.nodeHandlePointForEdge,
    edgePath,
  });
  const imageNodeCountRef = useLatestRef(derived.imageNodeCount);
  const interaction = useWorkflowCanvasInteractionControllers({
    refs: {
      canvasRef: refs.canvasRef,
      dragRef: refs.dragRef,
      selectionBoxRef: refs.selectionBoxRef,
      suppressNodeClickSelectionRef: refs.suppressNodeClickSelectionRef,
      previewSizesRef: previews.previewSizesRef,
      nodesRef: graph.nodesRef,
      viewportRef: viewport.viewportRef,
      spatialIndexRef: graph.spatialIndexRef,
      pendingReferenceRerunNodeIdsRef: refs.pendingReferenceRerunNodeIdsRef,
      imageNodeCountRef,
    },
    graph: {
      nodes: graph.nodes,
      canvasEdges: graph.canvasEdges,
      selectedCanvasNodeIds: selection.selectedCanvasNodeIds,
    },
    providers: {
      textProviders: providers.textProviders,
      imageProviders: providers.imageProviders,
      activeImageProviderId: providers.activeImageProviderId,
    },
    menus: {
      generatedHistoryPanelOpen: stores.generatedHistoryPanelOpen,
      setGeneratedHistoryPanelOpen: stores.setGeneratedHistoryPanelOpen,
      setMenu: floating.setMenu,
      setConnectionActionMenu: floating.setConnectionActionMenu,
    },
    panMode: {
      canvasPanModeRef: preferences.canvasPanModeRef,
      spacePanActiveRef: preferences.spacePanActiveRef,
    },
    viewport: {
      current: stores.viewport,
      normalizeCanvasViewport: viewport.normalizeCanvasViewport,
      applyViewport: viewport.applyViewport,
      syncCullingViewport: viewport.syncCullingViewport,
      maybeSyncPanCullingViewport: viewport.maybeSyncPanCullingViewport,
      commitViewportInteraction: viewport.commitViewportInteraction,
      toWorld: viewport.toWorld,
      toCanvasScreen: viewport.toCanvasScreen,
      clientToWorld: viewport.clientToWorld,
      zoomViewportAtScreenPoint: viewport.zoomViewportAtScreenPoint,
    },
    culling: {
      enabled: viewport.cullingEnabled,
      overscanScreen: viewport.cullingOverscanScreen,
    },
    interactionDom,
    selection: {
      selectCanvasNode: selection.selectCanvasNode,
      selectCanvasNodes: selection.selectCanvasNodes,
      selectCanvasEdge: selection.selectCanvasEdge,
      scheduleDeferredSelectionSync: selection.scheduleDeferredSelectionSync,
      onMarqueeSelectionComplete: handleMarqueeSelectionComplete,
    },
    previews: {
      applySelectionPreview: previews.applySelectionPreview,
      clearSelectionPreview: previews.clearSelectionPreview,
      applyNodePreviewSizes: previews.applyNodePreviewSizes,
      clearNodePreviewPositions: previews.clearNodePreviewPositions,
      clearNodePreviewSizes: previews.clearNodePreviewSizes,
      applyConnectionDraftPreview: previews.applyConnectionDraftPreview,
      clearConnectionDraftPreview: previews.clearConnectionDraftPreview,
      clearSnapGuidePreview: previews.clearSnapGuidePreview,
      markDraggingNodes: previews.markDraggingNodes,
      markMovingNodes: previews.markMovingNodes,
      clearDraggingNodes: previews.clearDraggingNodes,
      syncConnectedEdgeDomPositions: previews.syncConnectedEdgeDomPositions,
    },
    dragNodes: {
      applyNodePreviewPositions: previews.applyNodePreviewPositions,
      applySnapGuidePreview: previews.applySnapGuidePreview,
      setDraggingNodeIds: stores.setDraggingNodeIds,
      clearDraggingNodeIds: stores.clearDraggingNodeIds,
    },
    commands: {
      canvasCommands: stores.canvasCommands,
      addCanvasNode: mutations.addCanvasNode,
      pushToast: stores.pushToast,
    },
  });

  useLayoutEffect(() => {
    if (!selection.selectedCanvasNodeIds.length) {
      return;
    }
    previews.syncConnectedEdgeDomPositions(new Set(selection.selectedCanvasNodeIds));
  }, [
    selection.selectedCanvasNodeIds,
    previews.syncConnectedEdgeDomPositions,
    viewport.liveViewport,
  ]);

  useLayoutEffect(() => {
    if (!graph.nodes.length || !graph.canvasEdges.length) {
      return;
    }
    previews.syncConnectedEdgeDomPositions(new Set(graph.nodes.map((node) => node.id)));
  }, [
    graph.canvasEdges,
    graph.nodes,
    previews.syncConnectedEdgeDomPositions,
    viewport.nodeHandlePointForEdge,
  ]);

  useLayoutEffect(() => {
    const drag = refs.dragRef.current;
    if (!drag) {
      return;
    }
    viewport.applyViewportDom(viewport.viewportRef.current, {
      syncGrid: drag.kind !== 'pan',
      syncRaster: true,
    });
  });

  useEffect(() => {
    graph.nodesRef.current = graph.nodes;
  }, [graph.nodes, graph.nodesRef]);

  const handleNodeSelect = useCallback((id: string, additive: boolean) => {
    if (refs.suppressNodeClickSelectionRef.current === id) {
      refs.suppressNodeClickSelectionRef.current = null;
      return;
    }
    interactionDom.setMarqueeSelectionDomState(false);
    selection.selectCanvasNode(id, additive ? 'toggle' : 'replace');
  }, [
    interactionDom.setMarqueeSelectionDomState,
    refs.suppressNodeClickSelectionRef,
    selection.selectCanvasNode,
  ]);

  const focusWorkflowTemplateNode = useCallback((nodeId: string) => {
    const targetNode = graph.nodesRef.current.find((node) => node.id === nodeId);
    if (!targetNode) {
      return;
    }
    const template = targetNode.workflowTemplate;
    const pairedPreviewNode = template?.kind === 'video-reference' && template.stepIndex === 2
      ? graph.nodesRef.current.find((node) => (
          node.workflowTemplate?.kind === 'video-reference' &&
          node.workflowTemplate.id === template.id &&
          node.workflowTemplate.stepIndex === 3
        ))
      : undefined;
    const focusBounds = pairedPreviewNode
      ? {
          left: Math.min(targetNode.position.x, pairedPreviewNode.position.x),
          top: Math.min(targetNode.position.y, pairedPreviewNode.position.y),
          right: Math.max(
            targetNode.position.x + targetNode.size.width,
            pairedPreviewNode.position.x + pairedPreviewNode.size.width,
          ),
          bottom: Math.max(
            targetNode.position.y + targetNode.size.height,
            pairedPreviewNode.position.y + pairedPreviewNode.size.height,
          ),
        }
      : undefined;
    interactionDom.setMarqueeSelectionDomState(false);
    selection.selectCanvasNode(targetNode.id, 'replace');
    viewport.focusViewportAtWorldPoint(
      focusBounds
        ? (focusBounds.left + focusBounds.right) / 2
        : targetNode.position.x + targetNode.size.width / 2,
      focusBounds
        ? (focusBounds.top + focusBounds.bottom) / 2
        : targetNode.position.y + targetNode.size.height / 2,
      { minZoom: 0.92 },
    );
  }, [
    graph.nodesRef,
    interactionDom.setMarqueeSelectionDomState,
    selection.selectCanvasNode,
    viewport.focusViewportAtWorldPoint,
  ]);

  return {
    ...previews,
    ...interaction,
    handleNodeSelect,
    focusWorkflowTemplateNode,
  };
}
