import { useMemo, useRef } from 'react';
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
  textOutputForGeneratorSource,
  type GeneratorTextInputSource,
} from '../generatorInputSources';
import {
  createCanvasReferenceMentionCandidates,
  resolveMentionedReferenceAssetIds,
  uniqueReferenceMentionAssetIds,
} from '../referenceMentions';
import { previewAssetIdsForNode } from '../features/image-preview/imagePreviewState';
import {
  imagePreviewSourceStateForNode,
  isGeneratorInputNode,
  isNodeError,
  mergeImagePreviewSourceStates,
} from '../features/execution/nodeRunState';
import type {
  CanvasEdgeData,
  CanvasImagePreviewSourceState,
  CanvasNodeData,
} from '../../types';
import {
  sameGeneratorTextInputSources,
  sameImagePreviewSourceState,
  sameInputSummary,
  sameStringList,
} from '../render/canvasNodePropComparisons';
import { GENERATOR_INPUT_PORTS } from './workflowCanvasConstants';
import type { CanvasReferenceMentionCandidate } from '../referenceMentions';

interface UseWorkflowCanvasNodeInputStateOptions {
  nodes: CanvasNodeData[];
  canvasEdges: CanvasEdgeData[];
  nodeById: Map<string, CanvasNodeData>;
}

function stabilizeMapValues<T>(
  next: Map<string, T>,
  previousRef: { current: Map<string, T> },
  sameValue: (previous: T, next: T) => boolean,
) {
  const previous = previousRef.current;
  let changed = previous.size !== next.size;
  const stable = new Map<string, T>();

  next.forEach((value, key) => {
    const previousValue = previous.get(key);
    if (previousValue !== undefined && sameValue(previousValue, value)) {
      stable.set(key, previousValue);
      return;
    }
    changed = true;
    stable.set(key, value);
  });

  if (!changed) {
    return previous;
  }

  previousRef.current = stable;
  return stable;
}

function sameReferenceInputSlots(previous: ReferenceInputSlot[], next: ReferenceInputSlot[]) {
  if (previous === next) {
    return true;
  }
  if (previous.length !== next.length) {
    return false;
  }
  return previous.every((slot, index) => {
    const nextSlot = next[index];
    return slot.handle === nextSlot.handle &&
      slot.label === nextSlot.label &&
      slot.edgeId === nextSlot.edgeId &&
      slot.sourceNodeId === nextSlot.sourceNodeId &&
      slot.sourceNodeType === nextSlot.sourceNodeType &&
      slot.sourceTitle === nextSlot.sourceTitle &&
      sameStringList(slot.assetIds, nextSlot.assetIds);
  });
}

function sameReferenceMentionCandidates(
  previous: CanvasReferenceMentionCandidate[],
  next: CanvasReferenceMentionCandidate[],
) {
  if (previous === next) {
    return true;
  }
  if (previous.length !== next.length) {
    return false;
  }
  return previous.every((candidate, index) => {
    const nextCandidate = next[index];
    return candidate.assetId === nextCandidate.assetId &&
      candidate.label === nextCandidate.label &&
      candidate.name === nextCandidate.name &&
      candidate.searchText === nextCandidate.searchText &&
      candidate.sourceTitle === nextCandidate.sourceTitle &&
      candidate.sourceNodeId === nextCandidate.sourceNodeId &&
      candidate.sourceNodeType === nextCandidate.sourceNodeType;
  });
}

function collectPromptMentionReferenceAssetIds(
  targetNodeId: string,
  nodes: CanvasNodeData[],
  edges: CanvasEdgeData[],
  candidates: ReturnType<typeof createCanvasReferenceMentionCandidates>,
) {
  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  return uniqueReferenceMentionAssetIds(edges
    .filter((edge) => edge.toNodeId === targetNodeId && edge.toPortId === PORTS.generatorPromptIn)
    .flatMap((edge) => {
      const source = nodeById.get(edge.fromNodeId);
      if (!source) {
        return [];
      }
      return [
        ...(source.referencedAssetIds ?? []),
        ...resolveMentionedReferenceAssetIds(textOutputForGeneratorSource(source), candidates),
      ];
    }));
}

export function useWorkflowCanvasNodeInputState({
  nodes,
  canvasEdges,
  nodeById,
}: UseWorkflowCanvasNodeInputStateOptions) {
  const inputReferenceAssetIdsByNodeIdRef = useRef(new Map<string, string[]>());
  const inputPreviewAssetIdsByNodeIdRef = useRef(new Map<string, string[]>());
  const inputPreviewSourceStateByNodeIdRef = useRef(new Map<string, CanvasImagePreviewSourceState>());
  const inputReferenceSlotsByNodeIdRef = useRef(new Map<string, ReferenceInputSlot[]>());
  const inputSummaryByNodeIdRef = useRef(new Map<string, { images: number; texts: number; videos?: number; audios?: number }>());
  const inputTextSourcesByNodeIdRef = useRef(new Map<string, GeneratorTextInputSource[]>());
  const referenceMentionCandidatesRef = useRef<CanvasReferenceMentionCandidate[]>([]);
  const nextReferenceMentionCandidates = useMemo(
    () => createCanvasReferenceMentionCandidates(nodes),
    [nodes],
  );
  if (!sameReferenceMentionCandidates(referenceMentionCandidatesRef.current, nextReferenceMentionCandidates)) {
    referenceMentionCandidatesRef.current = nextReferenceMentionCandidates;
  }
  const referenceMentionCandidates = referenceMentionCandidatesRef.current;

  const inputReferenceAssetIdsByNodeId = useMemo(() => {
    const references = new Map<string, string[]>();
    nodes.forEach((node) => {
      if (!isGeneratorInputNode(node)) {
        return;
      }
      const assetIds = collectGeneratorReferenceAssetIds(
        node.id,
        nodes,
        canvasEdges,
        GENERATOR_INPUT_PORTS,
      );
      collectPromptMentionReferenceAssetIds(node.id, nodes, canvasEdges, referenceMentionCandidates)
        .forEach((assetId) => {
          if (!assetIds.includes(assetId)) {
            assetIds.push(assetId);
          }
        });
      if (assetIds.length) {
        references.set(node.id, assetIds);
      }
    });
    return stabilizeMapValues(references, inputReferenceAssetIdsByNodeIdRef, sameStringList);
  }, [canvasEdges, nodes, referenceMentionCandidates]);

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

    return stabilizeMapValues(previews, inputPreviewAssetIdsByNodeIdRef, sameStringList);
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

    return stabilizeMapValues(states, inputPreviewSourceStateByNodeIdRef, sameImagePreviewSourceState);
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
      if (!isGeneratorInputNode(node)) {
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
          sourceNodeId: edge.fromNodeId,
          sourceNodeType: nodeById.get(edge.fromNodeId)?.type,
          sourceTitle: nodeById.get(edge.fromNodeId)?.title,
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

    return stabilizeMapValues(slotsByNodeId, inputReferenceSlotsByNodeIdRef, sameReferenceInputSlots);
  }, [canvasEdges, nodeById, nodes]);

  const inputSummaryByNodeId = useMemo(() => {
    const summaries = new Map<string, { images: number; texts: number; videos?: number; audios?: number }>();
    const textEdgeCounts = new Map<string, number>();
    const videoEdgeCounts = new Map<string, number>();
    const audioEdgeCounts = new Map<string, number>();

    canvasEdges.forEach((edge) => {
      const isTextInputEdge =
        edge.toPortId === PORTS.generatorPromptIn ||
        edge.toPortId === 'input' ||
        edge.toPortId === PORTS.textIn ||
        edge.type === 'text-result' ||
        edge.type === 'prompt';
      if (isTextInputEdge) {
        textEdgeCounts.set(edge.toNodeId, (textEdgeCounts.get(edge.toNodeId) ?? 0) + 1);
      }
      if (edge.toPortId === PORTS.videoIn) {
        videoEdgeCounts.set(edge.toNodeId, (videoEdgeCounts.get(edge.toNodeId) ?? 0) + 1);
      }
      if (edge.toPortId === PORTS.audioIn) {
        audioEdgeCounts.set(edge.toNodeId, (audioEdgeCounts.get(edge.toNodeId) ?? 0) + 1);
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
      if (!isGeneratorInputNode(node)) {
        return;
      }
      const referenceAssetIds = collectGeneratorReferenceAssetIds(
        node.id,
        nodes,
        canvasEdges,
        GENERATOR_INPUT_PORTS,
      );
      collectPromptMentionReferenceAssetIds(node.id, nodes, canvasEdges, referenceMentionCandidates)
        .forEach((assetId) => {
          if (!referenceAssetIds.includes(assetId)) {
            referenceAssetIds.push(assetId);
          }
        });
      const images = referenceAssetIds.length;
      const texts = textEdgeCounts.get(node.id) ?? 0;
      const videos = videoEdgeCounts.get(node.id) ?? 0;
      const audios = audioEdgeCounts.get(node.id) ?? 0;
      if (images || texts || videos || audios) {
        summaries.set(node.id, { images, texts, videos, audios });
      }
    });
    return stabilizeMapValues(summaries, inputSummaryByNodeIdRef, sameInputSummary);
  }, [canvasEdges, nodes, referenceMentionCandidates]);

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
    return stabilizeMapValues(sourcesByNodeId, inputTextSourcesByNodeIdRef, sameGeneratorTextInputSources);
  }, [canvasEdges, nodeById]);

  return {
    inputReferenceAssetIdsByNodeId,
    inputPreviewAssetIdsByNodeId,
    inputPreviewSourceStateByNodeId,
    inputReferenceSlotsByNodeId,
    inputSummaryByNodeId,
    inputTextSourcesByNodeId,
    referenceMentionCandidates,
  };
}
