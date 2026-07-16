import { useEffect } from 'react';
import { useCanvasEdgeCutAction } from '../features/connection/useCanvasEdgeCutAction';
import type { CanvasNodeData } from '../../types';
import type { useWorkflowCanvasModelController } from './useWorkflowCanvasModelController';
import { useWorkflowCanvasViewportController } from './useWorkflowCanvasViewportController';
import { useWorkflowCanvasViewportRenderState } from './useWorkflowCanvasViewportRenderState';
import type { useWorkflowCanvasWorkspaceController } from './useWorkflowCanvasWorkspaceController';

type ViewportOptions = Parameters<typeof useWorkflowCanvasViewportController>[0];
type EdgeCutOptions = Parameters<typeof useCanvasEdgeCutAction>[0];
type ModelController = ReturnType<typeof useWorkflowCanvasModelController>;
type WorkspaceController = ReturnType<typeof useWorkflowCanvasWorkspaceController>;

interface WorkflowCanvasViewportDomainControllerOptions {
  refs: Pick<ViewportOptions, 'canvasRef' | 'worldRef' | 'gridRef' | 'dragRef' | 'panningActiveRef'>;
  model: ModelController;
  workspace: WorkspaceController;
}

export function useWorkflowCanvasViewportDomainController({
  refs,
  model,
  workspace,
}: WorkflowCanvasViewportDomainControllerOptions) {
  const { graph, selection, stores, mutations, inputs, derived, providers } = model;
  const { floating, assistant, project } = workspace;
  const viewport = useWorkflowCanvasViewportController({
    canvasRef: refs.canvasRef,
    worldRef: refs.worldRef,
    gridRef: refs.gridRef,
    viewport: stores.viewport,
    nodes: graph.nodes,
    currentProjectId: project.currentProjectId,
    setViewport: mutations.setViewport,
    commitViewport: mutations.commitViewport,
    resetViewport: mutations.resetViewport,
    dragRef: refs.dragRef,
    panningActiveRef: refs.panningActiveRef,
    syncViewportDeps: [
      assistant.aiAssistantCollapsed,
      providers.agentEngine,
      stores.canvasPrefs.showMinimap,
      floating.logsOpen,
      graph.nodes,
    ],
  });

  useEffect(() => {
    const inspectorNode = derived.deferredInspectorNode;
    if (!inspectorNode) {
      return undefined;
    }
    const nodeId = inspectorNode.id;
    let timer = 0;
    const ensureSelectedNodeVisible = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const canvasElement = refs.canvasRef.current;
        const inspectorElement = canvasElement?.querySelector<HTMLElement>('.canvas-inspector');
        const nodeElement = Array.from(canvasElement?.querySelectorAll<HTMLElement>('[data-node-id]') ?? [])
          .find((element) => element.dataset.nodeId === nodeId && element.classList.contains('canvas-node'));
        const canvasRect = canvasElement?.getBoundingClientRect();
        if (!canvasElement || !canvasRect || !inspectorElement || !nodeElement || canvasRect.width <= 760) {
          return;
        }

        const inspectorRect = inspectorElement.getBoundingClientRect();
        const selectedNodeRect = nodeElement.getBoundingClientRect();
        const overlapsInspector = selectedNodeRect.right > inspectorRect.left - 24
          && selectedNodeRect.left < inspectorRect.right
          && selectedNodeRect.bottom > inspectorRect.top
          && selectedNodeRect.top < inspectorRect.bottom;
        if (!overlapsInspector) {
          return;
        }

        viewport.focusViewportAtWorldPoint(
          inspectorNode.position.x + inspectorNode.size.width / 2,
          inspectorNode.position.y + inspectorNode.size.height / 2,
        );
      }, 80);
    };

    ensureSelectedNodeVisible();
    window.addEventListener('resize', ensureSelectedNodeVisible);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('resize', ensureSelectedNodeVisible);
    };
  }, [
    derived.deferredInspectorNode?.id,
    derived.deferredInspectorNode?.position.x,
    derived.deferredInspectorNode?.position.y,
    derived.deferredInspectorNode?.size.height,
    derived.deferredInspectorNode?.size.width,
    refs.canvasRef,
    viewport.focusViewportAtWorldPoint,
  ]);

  const edgeCut = useCanvasEdgeCutAction({
    canvasRef: refs.canvasRef,
    viewportRef: viewport.viewportRef,
    selectedEdgeIdRef: selection.selectedCanvasEdgeIdRef,
    deleteCanvasEdge: mutations.deleteCanvasEdge,
    selectCanvasEdge: selection.selectCanvasEdge,
    setHoveredEdgeId: selection.setHoveredEdgeId,
  });
  const render = useWorkflowCanvasViewportRenderState({
    canvasPrefsShowMinimap: stores.canvasPrefs.showMinimap,
    nodes: graph.nodes,
    canvasEdges: graph.canvasEdges,
    nodeById: graph.nodeById,
    nodeOrder: graph.nodeOrder,
    inputReferenceSlotsByNodeId: inputs.inputReferenceSlotsByNodeId,
    spatialIndex: graph.spatialIndex,
    canvasSize: viewport.canvasSize,
    liveViewport: viewport.liveViewport,
    cullingViewport: viewport.cullingViewport,
    selectedCanvasNodeIds: selection.selectedCanvasNodeIds,
    selectedCanvasEdgeId: selection.selectedCanvasEdgeId,
    edgeCutActionEdgeId: edgeCut.edgeCutAction?.edgeId,
    menuNodeId: floating.menu?.nodeId,
    connectionActionFromNodeId: floating.connectionActionMenu?.fromNodeId,
    imageNodeCount: derived.imageNodeCount,
    focusViewportAtWorldPoint: viewport.focusViewportAtWorldPoint,
  });

  return {
    ...viewport,
    ...edgeCut,
    ...render,
  };
}
