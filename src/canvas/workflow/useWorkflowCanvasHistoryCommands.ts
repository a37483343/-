import { useCallback, type Dispatch, type SetStateAction } from 'react';
import { PORTS } from '../nodeRegistry';
import { referenceInputHandleForIndex } from '../referenceInputSlots';
import type { CanvasEdgeInput, CanvasMutationOptions } from '../hooks/useCanvasCommands';
import { assetIdsForNode } from '../features/assets/nodeAssetIds';
import {
  GENERATED_IMAGE_NODE_SIZE_CONSTRAINTS,
  imagePreviewNodeSizeForAspectRatioString,
  imagePreviewNodeSizeForAsset,
} from '../imageNodeSizing';
import type { ToastMessage } from '../../store/toastStore';
import type {
  CanvasGenerationHistoryItem,
  CanvasNodeData,
  CanvasNodeType,
  CanvasPoint,
} from '../../types';
import {
  deleteImageAssets,
  ensureImageAssetPreview,
  getImageAsset,
  saveImageAsset,
  type ImageAssetRecord,
} from '../../utils/assetRepository';

type PushToast = (toast: Omit<ToastMessage, 'id'>) => void;

type AddCanvasNode = (
  type: CanvasNodeType,
  position: CanvasPoint,
  patch?: Partial<CanvasNodeData>,
) => CanvasNodeData;

type AddCanvasEdge = (edge: CanvasEdgeInput) => void;

type UpdateCanvasNode = (
  id: string,
  patch: Partial<CanvasNodeData>,
  options?: CanvasMutationOptions,
) => void;

interface UseWorkflowCanvasHistoryCommandsOptions {
  nodes: CanvasNodeData[];
  addCanvasNode: AddCanvasNode;
  addCanvasEdge: AddCanvasEdge;
  updateCanvasNode: UpdateCanvasNode;
  setExpandedHistoryNodeIds: Dispatch<SetStateAction<Set<string>>>;
  pushToast: PushToast;
}

export function useWorkflowCanvasHistoryCommands({
  nodes,
  addCanvasNode,
  addCanvasEdge,
  updateCanvasNode,
  setExpandedHistoryNodeIds,
  pushToast,
}: UseWorkflowCanvasHistoryCommandsOptions) {
  const toggleGenerationHistory = useCallback((nodeId: string) => {
    setExpandedHistoryNodeIds((current) => {
      const next = new Set(current);
      if (next.has(nodeId)) {
        next.delete(nodeId);
      } else {
        next.add(nodeId);
      }
      return next;
    });
  }, [setExpandedHistoryNodeIds]);

  const setHistoryItemAsOutput = useCallback((node: CanvasNodeData, item: CanvasGenerationHistoryItem) => {
    updateCanvasNode(node.id, { outputAssetIds: [item.assetId] });
    pushToast({ tone: 'success', title: '已设为当前输出' });
  }, [pushToast, updateCanvasNode]);

  const createHistoryImageNode = useCallback(async (
    node: CanvasNodeData,
    item: CanvasGenerationHistoryItem,
    position?: CanvasPoint,
  ) => {
    let sizedAsset: ImageAssetRecord | undefined;
    try {
      const storedAsset = await getImageAsset(item.assetId);
      sizedAsset = storedAsset ? await ensureImageAssetPreview(storedAsset) : undefined;
      if (
        storedAsset &&
        sizedAsset &&
        (
          storedAsset.width !== sizedAsset.width ||
          storedAsset.height !== sizedAsset.height ||
          storedAsset.previewGeneratedAt !== sizedAsset.previewGeneratedAt
        )
      ) {
        await saveImageAsset(sizedAsset);
      }
    } catch (error) {
      pushToast({
        tone: 'error',
        title: '图片尺寸读取失败',
        detail: error instanceof Error ? error.message : '无法读取历史图片尺寸，已使用记录中的比例创建节点。',
      });
    }
    const nodeSize = sizedAsset
      ? imagePreviewNodeSizeForAsset(sizedAsset, GENERATED_IMAGE_NODE_SIZE_CONSTRAINTS)
      : imagePreviewNodeSizeForAspectRatioString(item.aspectRatio, GENERATED_IMAGE_NODE_SIZE_CONSTRAINTS);
    const resultNode = addCanvasNode('image', position ?? {
      x: node.position.x + node.size.width + 96,
      y: node.position.y,
    }, {
      title: `${node.title} 参考结果`,
      prompt: `来源：${node.title}\n\n${item.prompt}`,
      assetId: item.assetId,
      size: nodeSize,
    });
    addCanvasEdge({
      fromNodeId: node.id,
      fromHandle: 'right',
      fromPortId: PORTS.generatorImagesOut,
      toNodeId: resultNode.id,
      toHandle: 'left',
      toPortId: PORTS.imageIn,
      type: 'result',
    });
    return resultNode;
  }, [addCanvasEdge, addCanvasNode, pushToast]);

  const createNodeFromHistoryItem = useCallback(async (
    node: CanvasNodeData,
    item: CanvasGenerationHistoryItem,
  ) => {
    await createHistoryImageNode(node, item);
    pushToast({ tone: 'success', title: '已创建参考图片节点' });
  }, [createHistoryImageNode, pushToast]);

  const createBranchFromHistoryItem = useCallback(async (
    node: CanvasNodeData,
    item: CanvasGenerationHistoryItem,
  ) => {
    const referenceNode = await createHistoryImageNode(node, item, {
      x: node.position.x + node.size.width + 96,
      y: node.position.y,
    });
    const branchType: CanvasNodeType = node.type === 'model-call' || node.type === 'generator'
      ? node.type
      : 'generator';
    const branchNode = addCanvasNode(branchType, {
      x: referenceNode.position.x,
      y: referenceNode.position.y + referenceNode.size.height + 72,
    }, {
      title: `${node.title} 分支`,
      prompt: item.prompt || node.prompt,
      size: { ...node.size },
      generationConfig: node.generationConfig ? {
        ...node.generationConfig,
        mode: 'image',
        referenceAssetOrder: [item.assetId],
      } : undefined,
      referencedAssetIds: [item.assetId],
      outputAssetIds: [],
      status: 'idle',
      error: undefined,
    });
    addCanvasEdge({
      fromNodeId: referenceNode.id,
      fromHandle: 'right',
      fromPortId: PORTS.imageOut,
      toNodeId: branchNode.id,
      toHandle: referenceInputHandleForIndex(1),
      toPortId: PORTS.generatorReferencesIn,
      type: 'reference',
    });
    pushToast({ tone: 'success', title: '已创建生成分支', detail: '所选结果已接入新节点的参考图端口。' });
  }, [addCanvasEdge, addCanvasNode, createHistoryImageNode, pushToast]);

  const deleteHistoryItem = useCallback(async (node: CanvasNodeData, item: CanvasGenerationHistoryItem) => {
    const nextHistory = (node.generationHistory ?? []).filter((entry) => entry.id !== item.id);
    const nextOutputAssetIds = (node.outputAssetIds ?? []).filter((assetId) => assetId !== item.assetId);
    const nextNodes = nodes.map((candidate) => (
      candidate.id === node.id
        ? { ...candidate, generationHistory: nextHistory, outputAssetIds: nextOutputAssetIds }
        : candidate
    ));
    const stillReferenced = nextNodes.flatMap(assetIdsForNode).includes(item.assetId);
    updateCanvasNode(node.id, {
      generationHistory: nextHistory,
      outputAssetIds: nextOutputAssetIds,
    }, { undo: false });
    if (!stillReferenced) {
      await deleteImageAssets([item.assetId]);
    }
    pushToast({ tone: 'success', title: '历史记录已删除' });
  }, [nodes, pushToast, updateCanvasNode]);

  return {
    toggleGenerationHistory,
    setHistoryItemAsOutput,
    createNodeFromHistoryItem,
    createBranchFromHistoryItem,
    deleteHistoryItem,
  };
}
