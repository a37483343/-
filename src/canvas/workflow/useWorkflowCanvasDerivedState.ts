import { useMemo } from 'react';
import type { ProviderConfig } from '../../services/llm';
import type { CanvasEdgeData, CanvasNodeData } from '../../types';
import { useCanvasImageThumbnailBackfill } from '../hooks/useCanvasImageThumbnailBackfill';
import {
  useStableInspectorNode,
  useStableKnowledgeGraph,
  useStableSelectedNodeSummaries,
} from '../hooks/useStableCanvasValues';
import { isCanvasImageLikeNode } from '../render/canvasRenderHeuristics';
import { isImageGeneratorNode, isNodeRunning } from '../features/execution/nodeRunState';
import { boundsForNodes } from '../features/viewport/viewportGeometry';
import { timeCanvasPerf } from '../../utils/canvasPerf';
import { CANVAS_LOW_EFFECT_IMAGE_NODE_THRESHOLD } from './workflowCanvasConstants';

const EMPTY_CANVAS_NODES: CanvasNodeData[] = [];
const EMPTY_CANVAS_EDGES: CanvasEdgeData[] = [];

interface UseWorkflowCanvasDerivedStateOptions {
  nodes: CanvasNodeData[];
  canvasEdges: CanvasEdgeData[];
  nodeById: Map<string, CanvasNodeData>;
  selectedCanvasNodeIds: string[];
  deferredSelectedNodeIds: string[];
  knowledgePanelOpen: boolean;
  textProviders: ProviderConfig[];
  activeTextProviderId?: string;
}

export function useWorkflowCanvasDerivedState({
  nodes,
  canvasEdges,
  nodeById,
  selectedCanvasNodeIds,
  deferredSelectedNodeIds,
  knowledgePanelOpen,
  textProviders,
  activeTextProviderId,
}: UseWorkflowCanvasDerivedStateOptions) {
  const selectedNodes = useMemo(
    () => timeCanvasPerf('WorkflowCanvas.selectedNodes', () => (
      selectedCanvasNodeIds
        .map((id) => nodeById.get(id))
        .filter(Boolean) as CanvasNodeData[]
    )),
    [nodeById, selectedCanvasNodeIds],
  );
  const selectedNode = selectedNodes[0];

  const deferredSelectedNodes = useMemo(
    () => timeCanvasPerf('WorkflowCanvas.deferredSelectedNodes', () => (
      deferredSelectedNodeIds
        .map((id) => nodeById.get(id))
        .filter(Boolean) as CanvasNodeData[]
    )),
    [deferredSelectedNodeIds, nodeById],
  );
  const deferredSelectedNode = deferredSelectedNodes[0];
  const deferredSelectedNodeSummaries = useStableSelectedNodeSummaries(deferredSelectedNodes);
  const deferredInspectorNode = useStableInspectorNode(deferredSelectedNode);

  const deferredSelectedImageGeneratorCount = useMemo(
    () => deferredSelectedNodes.filter(isImageGeneratorNode).length,
    [deferredSelectedNodes],
  );
  const deferredSelectedImageGeneratorRunningCount = useMemo(
    () => deferredSelectedNodes.filter((node) => isImageGeneratorNode(node) && isNodeRunning(node.status)).length,
    [deferredSelectedNodes],
  );

  const knowledgeGraph = useStableKnowledgeGraph(
    knowledgePanelOpen ? nodes : EMPTY_CANVAS_NODES,
    knowledgePanelOpen ? canvasEdges : EMPTY_CANVAS_EDGES,
  );

  const imageNodeCount = useMemo(
    () => nodes.reduce((count, node) => (isCanvasImageLikeNode(node) ? count + 1 : count), 0),
    [nodes],
  );
  useCanvasImageThumbnailBackfill(nodes, imageNodeCount > 0);

  const activeTextProvider = useMemo(
    () => textProviders.find((provider) => provider.id === activeTextProviderId) ?? textProviders[0],
    [activeTextProviderId, textProviders],
  );

  const selectedBounds = useMemo(() => boundsForNodes(selectedNodes), [selectedNodes]);
  const hasRunningCanvasNode = useMemo(() => nodes.some((node) => isNodeRunning(node.status)), [nodes]);
  const lowEffects = nodes.length > 40 ||
    imageNodeCount >= CANVAS_LOW_EFFECT_IMAGE_NODE_THRESHOLD ||
    hasRunningCanvasNode;

  return {
    selectedNodes,
    selectedNode,
    deferredSelectedNodes,
    deferredInspectorNode,
    deferredSelectedNodeSummaries,
    deferredSelectedImageGeneratorCount,
    deferredSelectedImageGeneratorRunningCount,
    knowledgeGraph,
    imageNodeCount,
    activeTextProvider,
    selectedBounds,
    lowEffects,
  };
}
