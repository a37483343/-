import { useRef } from 'react';
import type { CanvasClipboard } from '../canvas/features/clipboard/canvasClipboard';
import type { CanvasInteractionDragState } from '../canvas/features/interaction/canvasInteractionSession';
import type { SelectionBox } from '../canvas/features/selection/selectionBox';
import { useCanvasRenderDiagnostics } from '../canvas/hooks/useCanvasRenderDiagnostics';
import { useWorkflowCanvasExecutionController } from '../canvas/workflow/useWorkflowCanvasExecutionController';
import { useWorkflowCanvasInteractionController } from '../canvas/workflow/useWorkflowCanvasInteractionController';
import { useWorkflowCanvasModelController } from '../canvas/workflow/useWorkflowCanvasModelController';
import {
  useWorkflowCanvasPresentationController,
  type WorkflowCanvasNavigationProps,
} from '../canvas/workflow/useWorkflowCanvasPresentationController';
import { useWorkflowCanvasViewportDomainController } from '../canvas/workflow/useWorkflowCanvasViewportDomainController';
import {
  useWorkflowCanvasWorkspaceController,
  type WorkflowCanvasPanelRequest,
} from '../canvas/workflow/useWorkflowCanvasWorkspaceController';
import { WorkflowCanvasRootView } from './canvas/WorkflowCanvasRootView';

interface WorkflowCanvasProps extends WorkflowCanvasNavigationProps {
  panelRequest?: WorkflowCanvasPanelRequest;
}

export function WorkflowCanvas({
  panelRequest,
  ...navigation
}: WorkflowCanvasProps) {
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const canvasGridRef = useRef<HTMLDivElement | null>(null);
  const worldElementRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<CanvasInteractionDragState | null>(null);
  const suppressNodeClickSelectionRef = useRef<string | null>(null);
  const canvasClipboardRef = useRef<CanvasClipboard | null>(null);
  const selectionBoxRef = useRef<SelectionBox | null>(null);
  const pendingReferenceRerunNodeIdsRef = useRef<Set<string>>(new Set());
  const interactionActiveRef = useRef(false);
  const panningActiveRef = useRef(false);

  const workspace = useWorkflowCanvasWorkspaceController({
    panelRequest,
    canvasClipboardRef,
    pendingReferenceRerunNodeIdsRef,
  });
  const model = useWorkflowCanvasModelController({
    interactionActiveRef,
    workspace,
  });
  useCanvasRenderDiagnostics('WorkflowCanvas', {
    nodes: model.graph.nodes.length,
    edges: model.graph.canvasEdges.length,
    selectedNodes: model.selection.selectedCanvasNodeIds.length,
    selectedEdge: Boolean(model.selection.selectedCanvasEdgeId),
    logsOpen: workspace.floating.logsOpen,
    knowledgePanelOpen: workspace.preferences.knowledgePanelOpen,
  });
  const viewport = useWorkflowCanvasViewportDomainController({
    refs: {
      canvasRef,
      worldRef: worldElementRef,
      gridRef: canvasGridRef,
      dragRef,
      panningActiveRef,
    },
    model,
    workspace,
  });
  const interaction = useWorkflowCanvasInteractionController({
    refs: {
      canvasRef,
      worldElementRef,
      canvasGridRef,
      dragRef,
      selectionBoxRef,
      suppressNodeClickSelectionRef,
      pendingReferenceRerunNodeIdsRef,
      interactionActiveRef,
      panningActiveRef,
    },
    model,
    viewport,
    workspace,
  });
  const execution = useWorkflowCanvasExecutionController({
    canvasClipboardRef,
    interaction,
    model,
    viewport,
    workspace,
  });
  const rootViewProps = useWorkflowCanvasPresentationController({
    refs: {
      canvasRef,
      canvasGridRef,
      worldElementRef,
    },
    navigation,
    execution,
    interaction,
    model,
    viewport,
    workspace,
  });

  return <WorkflowCanvasRootView {...rootViewProps} />;
}
