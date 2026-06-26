import { useCallback, type MutableRefObject } from 'react';
import { getPortDefinition, PORTS } from '../nodeRegistry';
import type { runCanvasNode } from '../execution/canvasRunner';
import {
  expectedImageOutputCountForNode,
  imagePreviewSourceStateForNode,
} from '../features/execution/nodeRunState';
import { uniqueAssetIds } from '../features/assets/nodeAssetIds';
import { nodeRect, type CanvasRect } from '../features/viewport/viewportGeometry';
import { isMetaInstructionNodeType } from '../metaInstructionKinds';
import type { CanvasEdgeInput } from '../hooks/useCanvasCommands';
import type {
  CanvasEdgeData,
  CanvasNodeData,
  CanvasNodeType,
  CanvasPoint,
} from '../../types';
import {
  AUTO_IMAGE_PREVIEW_NODE_SIZE,
  AUTO_IMAGE_PREVIEW_OFFSET_X,
  AUTO_IMAGE_PREVIEW_OFFSET_Y,
} from './workflowCanvasConstants';
import {
  GENERATED_IMAGE_NODE_SIZE_CONSTRAINTS,
  imagePreviewNodeSizeForAsset,
} from '../imageNodeSizing';
import { getImageAsset } from '../../utils/assetRepository';

type CanvasNodeRunResult = Awaited<ReturnType<typeof runCanvasNode>>;

type AddCanvasNode = (
  type: CanvasNodeType,
  position: CanvasPoint,
  patch?: Partial<CanvasNodeData>,
) => CanvasNodeData;

type AddCanvasEdge = (edge: CanvasEdgeInput) => CanvasEdgeData | undefined;

type UpdateCanvasNode = (id: string, patch: Partial<CanvasNodeData>) => void;

interface UseWorkflowCanvasImagePreviewNodeCommandsOptions {
  nodesRef: MutableRefObject<CanvasNodeData[]>;
  canvasEdgesRef: MutableRefObject<CanvasEdgeData[]>;
  addCanvasNode: AddCanvasNode;
  addCanvasEdge: AddCanvasEdge;
  updateCanvasNode: UpdateCanvasNode;
  getLatestCanvasNodes: () => CanvasNodeData[];
}

function canvasRectsOverlap(left: CanvasRect, right: CanvasRect, padding = 0) {
  return left.left < right.right + padding &&
    left.right > right.left - padding &&
    left.top < right.bottom + padding &&
    left.bottom > right.top - padding;
}

function autoImagePreviewPosition(sourceNode: CanvasNodeData, occupiedNodes: CanvasNodeData[]) {
  let position = {
    x: sourceNode.position.x + sourceNode.size.width + AUTO_IMAGE_PREVIEW_OFFSET_X,
    y: sourceNode.position.y,
  };

  for (let attempt = 0; attempt < 18; attempt += 1) {
    const candidateRect = nodeRect({ position, size: AUTO_IMAGE_PREVIEW_NODE_SIZE });
    const hasCollision = occupiedNodes.some((node) => (
      node.id !== sourceNode.id && canvasRectsOverlap(candidateRect, nodeRect(node), 28)
    ));
    if (!hasCollision) {
      return position;
    }
    position = {
      ...position,
      y: position.y + AUTO_IMAGE_PREVIEW_OFFSET_Y,
    };
  }

  return position;
}

function shouldCreateAutoImagePreviewNode(sourceNode: CanvasNodeData) {
  return Boolean(getPortDefinition(sourceNode, PORTS.generatorImagesOut, 'output')) &&
    isMetaInstructionNodeType(sourceNode.type);
}

export function useWorkflowCanvasImagePreviewNodeCommands({
  nodesRef,
  canvasEdgesRef,
  addCanvasNode,
  addCanvasEdge,
  updateCanvasNode,
  getLatestCanvasNodes,
}: UseWorkflowCanvasImagePreviewNodeCommandsOptions) {
  const createAutoImagePreviewNode = useCallback((
    sourceNode: CanvasNodeData,
    occupiedNodes: CanvasNodeData[],
  ) => {
    if (!shouldCreateAutoImagePreviewNode(sourceNode)) {
      return undefined;
    }

    const previewIndex = canvasEdgesRef.current.filter((edge) => (
      edge.fromNodeId === sourceNode.id &&
      edge.toPortId === PORTS.imageIn &&
      edge.type === 'result'
    )).length + 1;
    const previewNode = addCanvasNode('image', autoImagePreviewPosition(sourceNode, occupiedNodes), {
      title: `图片预览 ${previewIndex} · ${sourceNode.title}`,
      prompt: sourceNode.prompt ? `来源：${sourceNode.title}\n\n${sourceNode.prompt}` : `来源：${sourceNode.title}`,
      size: AUTO_IMAGE_PREVIEW_NODE_SIZE,
      displayAspectRatio: sourceNode.metaInstructionState?.settings?.aspectRatio ?? sourceNode.generationConfig?.aspectRatio,
      generationConfig: sourceNode.generationConfig ? { ...sourceNode.generationConfig } : undefined,
      outputAssetIds: [],
      status: 'running',
      error: undefined,
    });

    addCanvasEdge({
      fromNodeId: sourceNode.id,
      fromHandle: 'right',
      fromPortId: PORTS.generatorImagesOut,
      toNodeId: previewNode.id,
      toHandle: 'input',
      toPortId: PORTS.imageIn,
      type: 'result',
    });

    return previewNode;
  }, [addCanvasEdge, addCanvasNode, canvasEdgesRef]);

  const finalizeAutoImagePreviewNode = useCallback(async (
    sourceNode: CanvasNodeData,
    previewNode: CanvasNodeData | undefined,
    result: CanvasNodeRunResult,
  ) => {
    if (!previewNode) {
      return;
    }

    const latestSourceNode = getLatestCanvasNodes().find((item) => item.id === sourceNode.id) ??
      nodesRef.current.find((item) => item.id === sourceNode.id) ??
      sourceNode;
    const sourceState = imagePreviewSourceStateForNode(latestSourceNode);
    const sourceGenerationConfig = latestSourceNode.generationConfig
      ? { ...latestSourceNode.generationConfig }
      : previewNode.generationConfig;
    const sourceAspectRatio = latestSourceNode.metaInstructionState?.settings?.aspectRatio ??
      latestSourceNode.generationConfig?.aspectRatio ??
      latestSourceNode.displayAspectRatio;
    const sourceFailureMessages = sourceState.failedMessages ?? [];
    const failureDetail = sourceFailureMessages[0] ??
      sourceState.error ??
      result.error ??
      '图片生成失败';

    if (!result.ok) {
      updateCanvasNode(previewNode.id, {
        status: 'error',
        error: failureDetail,
        displayAspectRatio: sourceAspectRatio,
        generationConfig: sourceGenerationConfig,
      });
      return;
    }

    const generatedAssetIds = uniqueAssetIds(result.outputs?.imageAssetIds ?? []);
    if (!generatedAssetIds.length) {
      updateCanvasNode(previewNode.id, {
        status: 'error',
        error: sourceFailureMessages[0] ?? '本次生成没有返回图片。',
        displayAspectRatio: sourceAspectRatio,
        generationConfig: sourceGenerationConfig,
      });
      return;
    }

    const generatedPrompt = result.outputs?.generationHistory?.[0]?.prompt ??
      latestSourceNode.prompt ??
      latestSourceNode.textOutput ??
      '';
    const expectedCount = Math.max(sourceState.expectedCount, expectedImageOutputCountForNode(latestSourceNode));
    const hasPartialFailure = generatedAssetIds.length < expectedCount;
    const partialFailureDetail = sourceFailureMessages.length
      ? sourceFailureMessages.slice(0, 5).join('\n')
      : `已生成 ${generatedAssetIds.length}/${expectedCount} 张图片，部分生成失败。`;
    const generatedAsset = await getImageAsset(generatedAssetIds[0]).catch(() => undefined);
    const previewNodeSize = generatedAsset
      ? imagePreviewNodeSizeForAsset(generatedAsset, GENERATED_IMAGE_NODE_SIZE_CONSTRAINTS)
      : undefined;
    updateCanvasNode(previewNode.id, {
      assetId: generatedAssetIds[0],
      outputAssetIds: generatedAssetIds,
      displayAspectRatio: previewNodeSize ? undefined : sourceAspectRatio,
      generationConfig: sourceGenerationConfig,
      ...(previewNodeSize ? { size: previewNodeSize } : {}),
      prompt: generatedPrompt ? `来源：${latestSourceNode.title}\n\n${generatedPrompt}` : `来源：${latestSourceNode.title}`,
      status: hasPartialFailure ? 'error' : 'success',
      error: hasPartialFailure ? partialFailureDetail : undefined,
    });
  }, [getLatestCanvasNodes, nodesRef, updateCanvasNode]);

  return {
    createAutoImagePreviewNode,
    finalizeAutoImagePreviewNode,
  };
}
