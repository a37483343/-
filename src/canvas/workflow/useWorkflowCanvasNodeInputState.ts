import { useMemo } from 'react';
import { PORTS } from '../nodeRegistry';
import {
  compareReferenceInputEdges,
  isReferenceInputHandle,
  referenceInputHandleForIndex,
  referenceInputSlotLabel,
  type ReferenceInputSlot,
} from '../referenceInputSlots';
import {
  collectGeneratorReferenceAssetIds,
  createGeneratorTextInputSource,
  type GeneratorTextInputSource,
} from '../generatorInputSources';
import { previewAssetIdsForNode } from '../features/image-preview/imagePreviewState';
import {
  imagePreviewSourceStateForNode,
  isModelCallNode,
  isNodeError,
  mergeImagePreviewSourceStates,
} from '../features/execution/nodeRunState';
import type {
  CanvasEdgeData,
  CanvasImagePreviewSourceState,
  CanvasNodeData,
} from '../../types';
import { GENERATOR_INPUT_PORTS } from './workflowCanvasConstants';

interface UseWorkflowCanvasNodeInputStateOptions {
  nodes: CanvasNodeData[];
  canvasEdges: CanvasEdgeData[];
  nodeById: Map<string, CanvasNodeData>;
}

export function useWorkflowCanvasNodeInputState({
  nodes,
  canvasEdges,
  nodeById,
}: UseWorkflowCanvasNodeInputStateOptions) {
  const inputReferenceAssetIdsByNodeId = useMemo(() => {
    const references = new Map<string, string[]>();
    nodes.forEach((node) => {
      if (!isModelCallNode(node) || node.generationConfig?.mode !== 'image') {
        return;
      }
      const assetIds = collectGeneratorReferenceAssetIds(
        node.id,
        nodes,
        canvasEdges,
        GENERATOR_INPUT_PORTS,
      );
      if (assetIds.length) {
        references.set(node.id, assetIds);
      }
    });
    return references;
  }, [canvasEdges, nodes]);

  const inputPreviewAssetIdsByNodeId = useMemo(() => {
    const previews = new Map<string, string[]>();

    canvasEdges.forEach((edge) => {
      if (edge.toPortId !== PORTS.imageIn && edge.type !== 'result') {
        return;
      }

      const target = nodeById.get(edge.toNodeId);
      const source = nodeById.get(edge.fromNodeId);
      if (target?.type !== 'image' || !source || previewAssetIdsForNode(target).length || isNodeError(target.status)) {
        return;
      }

      const current = previews.get(target.id) ?? [];
      previewAssetIdsForNode(source).forEach((assetId) => {
        if (!current.includes(assetId)) {
          current.push(assetId);
        }
      });

      if (current.length) {
        previews.set(target.id, current);
      }
    });

    return previews;
  }, [canvasEdges, nodeById]);

  const inputPreviewSourceStateByNodeId = useMemo(() => {
    const states = new Map<string, CanvasImagePreviewSourceState>();

    canvasEdges.forEach((edge) => {
      if (edge.toPortId !== PORTS.imageIn && edge.type !== 'result') {
        return;
      }

      const target = nodeById.get(edge.toNodeId);
      const source = nodeById.get(edge.fromNodeId);
      if (target?.type !== 'image' || !source || previewAssetIdsForNode(target).length || isNodeError(target.status)) {
        return;
      }

      states.set(
        target.id,
        mergeImagePreviewSourceStates(states.get(target.id), imagePreviewSourceStateForNode(source)),
      );
    });

    return states;
  }, [canvasEdges, nodeById]);

  const inputReferenceSlotsByNodeId = useMemo(() => {
    const edgeGroups = new Map<string, CanvasEdgeData[]>();
    canvasEdges.forEach((edge) => {
      if (edge.toPortId !== PORTS.generatorReferencesIn) {
        return;
      }
      const group = edgeGroups.get(edge.toNodeId) ?? [];
      group.push(edge);
      edgeGroups.set(edge.toNodeId, group);
    });

    const slotsByNodeId = new Map<string, ReferenceInputSlot[]>();
    nodes.forEach((node) => {
      if (!isModelCallNode(node) || node.generationConfig?.mode !== 'image') {
        return;
      }

      const connectedSlots = (edgeGroups.get(node.id) ?? [])
        .slice()
        .sort(compareReferenceInputEdges)
        .map((edge, index): ReferenceInputSlot => ({
          handle: isReferenceInputHandle(edge.toHandle)
            ? edge.toHandle
            : referenceInputHandleForIndex(index + 1),
          label: referenceInputSlotLabel(index + 1),
          edgeId: edge.id,
          assetIds: previewAssetIdsForNode(nodeById.get(edge.fromNodeId)),
        }));

      slotsByNodeId.set(node.id, [
        ...connectedSlots,
        {
          handle: referenceInputHandleForIndex(connectedSlots.length + 1),
          label: referenceInputSlotLabel(connectedSlots.length + 1),
          assetIds: [],
        },
      ]);
    });

    return slotsByNodeId;
  }, [canvasEdges, nodeById, nodes]);

  const inputSummaryByNodeId = useMemo(() => {
    const summaries = new Map<string, { images: number; texts: number }>();
    const directReferenceEdgeCounts = new Map<string, number>();
    const textEdgeCounts = new Map<string, number>();

    canvasEdges.forEach((edge) => {
      if (edge.toPortId === PORTS.generatorReferencesIn) {
        directReferenceEdgeCounts.set(edge.toNodeId, (directReferenceEdgeCounts.get(edge.toNodeId) ?? 0) + 1);
      }
      const isTextInputEdge =
        edge.toPortId === PORTS.generatorPromptIn ||
        edge.toPortId === 'input' ||
        edge.toPortId === PORTS.textIn ||
        edge.type === 'text-result' ||
        edge.type === 'prompt';
      if (isTextInputEdge) {
        textEdgeCounts.set(edge.toNodeId, (textEdgeCounts.get(edge.toNodeId) ?? 0) + 1);
      }
    });

    nodes.forEach((node) => {
      if (node.type === 'agent') {
        const texts = textEdgeCounts.get(node.id) ?? 0;
        if (texts) {
          summaries.set(node.id, { images: 0, texts });
        }
        return;
      }
      if (!isModelCallNode(node) || node.generationConfig?.mode !== 'image') {
        return;
      }
      const referenceAssetIds = collectGeneratorReferenceAssetIds(
        node.id,
        nodes,
        canvasEdges,
        GENERATOR_INPUT_PORTS,
      );
      const images = referenceAssetIds.length || directReferenceEdgeCounts.get(node.id) || 0;
      const texts = textEdgeCounts.get(node.id) ?? 0;
      if (images || texts) {
        summaries.set(node.id, { images, texts });
      }
    });
    return summaries;
  }, [canvasEdges, nodes]);

  const inputTextSourcesByNodeId = useMemo(() => {
    const sourcesByNodeId = new Map<string, GeneratorTextInputSource[]>();
    canvasEdges.forEach((edge) => {
      if (edge.toPortId !== PORTS.generatorPromptIn) {
        return;
      }
      const source = nodeById.get(edge.fromNodeId);
      if (!source) {
        return;
      }
      const current = sourcesByNodeId.get(edge.toNodeId) ?? [];
      current.push(createGeneratorTextInputSource(edge.id, source));
      sourcesByNodeId.set(edge.toNodeId, current);
    });
    return sourcesByNodeId;
  }, [canvasEdges, nodeById]);

  return {
    inputReferenceAssetIdsByNodeId,
    inputPreviewAssetIdsByNodeId,
    inputPreviewSourceStateByNodeId,
    inputReferenceSlotsByNodeId,
    inputSummaryByNodeId,
    inputTextSourcesByNodeId,
  };
}
