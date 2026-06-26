import { useCallback, useMemo } from 'react';
import {
  effectiveImageAssetIdsForNode,
  primaryEffectiveImageAssetId,
} from '../features/image-preview/imagePreviewState';
import type { CanvasImageMoveScaleState, CanvasNodeData } from '../../types';

interface UseAnnotationEditableNodeStateOptions {
  nodes: CanvasNodeData[];
  selectedNodeIds: string[];
  activeAnnotationNodeId?: string;
  moveScalePreview: CanvasImageMoveScaleState | null;
  inputPreviewAssetIdsByNodeId: Map<string, string[]>;
}

export function useAnnotationEditableNodeState({
  nodes,
  selectedNodeIds,
  activeAnnotationNodeId,
  moveScalePreview,
  inputPreviewAssetIdsByNodeId,
}: UseAnnotationEditableNodeStateOptions) {
  const nodeById = useMemo(() => new Map(nodes.map((node) => [node.id, node])), [nodes]);
  const selectedNode = useMemo(
    () => selectedNodeIds.length === 1 ? nodeById.get(selectedNodeIds[0]) : undefined,
    [nodeById, selectedNodeIds],
  );
  const effectiveAssetIdsForNode = useCallback((node?: CanvasNodeData) => (
    effectiveImageAssetIdsForNode(node, node ? inputPreviewAssetIdsByNodeId.get(node.id) : undefined)
  ), [inputPreviewAssetIdsByNodeId]);
  const primaryAssetIdForNode = useCallback((node?: CanvasNodeData) => (
    primaryEffectiveImageAssetId(node, node ? inputPreviewAssetIdsByNodeId.get(node.id) : undefined)
  ), [inputPreviewAssetIdsByNodeId]);
  const isNodeAnnotatable = useCallback((node?: CanvasNodeData) => (
    Boolean(node && effectiveAssetIdsForNode(node).length > 0)
  ), [effectiveAssetIdsForNode]);
  const resolveEditableNode = useCallback((nodeId?: string) => {
    const node = nodeId ? nodeById.get(nodeId) : selectedNode;
    return node && isNodeAnnotatable(node) ? node : undefined;
  }, [isNodeAnnotatable, nodeById, selectedNode]);
  const activeAnnotationNode = activeAnnotationNodeId
    ? nodeById.get(activeAnnotationNodeId)
    : selectedNode;
  const activeEditableNode = activeAnnotationNode && isNodeAnnotatable(activeAnnotationNode)
    ? activeAnnotationNode
    : selectedNode;
  const selectedAnnotations = activeEditableNode?.imageEditState?.annotations ?? [];

  return {
    nodeById,
    selectedNode,
    primaryAssetIdForNode,
    isNodeAnnotatable,
    resolveEditableNode,
    activeEditableNode,
    canAnnotateSelectedNode: isNodeAnnotatable(activeEditableNode),
    selectedAnnotations,
    selectedMoveScale: moveScalePreview ?? activeEditableNode?.imageEditState?.moveScale,
  };
}
