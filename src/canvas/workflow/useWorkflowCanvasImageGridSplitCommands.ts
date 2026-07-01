import { useCallback, type MutableRefObject } from 'react';
import {
  effectiveImageAssetIdsForNode,
} from '../features/image-preview/imagePreviewState';
import {
  splitImageAssetToGrid,
  type ImageGridSplitSpec,
} from '../features/image-preview/imageGridSplit';
import { GENERATED_IMAGE_NODE_SIZE_CONSTRAINTS, imagePreviewNodeSizeForAsset } from '../imageNodeSizing';
import type { ToastMessage } from '../../store/toastStore';
import type {
  CanvasNodeData,
  CanvasNodeType,
  CanvasPoint,
  CanvasSize,
} from '../../types';
import {
  ensureImageAssetPreview,
  getImageAsset,
  saveImageAsset,
} from '../../utils/assetRepository';

type AddCanvasNode = (
  type: CanvasNodeType,
  position: CanvasPoint,
  patch?: Partial<CanvasNodeData>,
) => CanvasNodeData;

type PushToast = (toast: Omit<ToastMessage, 'id'>) => void;

interface UseWorkflowCanvasImageGridSplitCommandsOptions {
  nodesRef: MutableRefObject<CanvasNodeData[]>;
  inputPreviewAssetIdsByNodeId: Map<string, string[]>;
  addCanvasNode: AddCanvasNode;
  selectCanvasNodes: (ids: string[]) => void;
  pushToast: PushToast;
}

const SPLIT_NODE_GAP = 24;
const SPLIT_NODE_OFFSET_X = 80;

function gridLayoutPosition(
  sourceNode: CanvasNodeData,
  sizeByIndex: CanvasSize[],
  rows: number,
  columns: number,
  index: number,
) {
  const row = Math.floor(index / columns);
  const column = index % columns;
  const columnWidths = Array.from({ length: columns }, (_, columnIndex) => (
    Math.max(...sizeByIndex.filter((_, itemIndex) => itemIndex % columns === columnIndex).map((size) => size.width), 1)
  ));
  const rowHeights = Array.from({ length: rows }, (_, rowIndex) => (
    Math.max(...sizeByIndex.slice(rowIndex * columns, rowIndex * columns + columns).map((size) => size.height), 1)
  ));
  const xOffset = columnWidths.slice(0, column).reduce((sum, width) => sum + width + SPLIT_NODE_GAP, 0);
  const yOffset = rowHeights.slice(0, row).reduce((sum, height) => sum + height + SPLIT_NODE_GAP, 0);

  return {
    x: sourceNode.position.x + sourceNode.size.width + SPLIT_NODE_OFFSET_X + xOffset,
    y: sourceNode.position.y + yOffset,
  };
}

export function useWorkflowCanvasImageGridSplitCommands({
  nodesRef,
  inputPreviewAssetIdsByNodeId,
  addCanvasNode,
  selectCanvasNodes,
  pushToast,
}: UseWorkflowCanvasImageGridSplitCommandsOptions) {
  const splitImagePreviewGrid = useCallback(async (
    node: CanvasNodeData,
    spec: ImageGridSplitSpec,
  ) => {
    const latestNode = nodesRef.current.find((item) => item.id === node.id) ?? node;
    const assetId = effectiveImageAssetIdsForNode(
      latestNode,
      inputPreviewAssetIdsByNodeId.get(latestNode.id),
    )[0];

    if (!assetId) {
      pushToast({
        tone: 'error',
        title: '没有可切分图片',
        detail: '请先上传图片或生成图片结果。',
      });
      return;
    }

    try {
      const sourceAsset = await getImageAsset(assetId);
      if (!sourceAsset) {
        throw new Error('没有找到当前图片资产。');
      }
      const splitAssets = await splitImageAssetToGrid(sourceAsset, spec);
      const assetsWithPreview = await Promise.all(splitAssets.map((asset) => ensureImageAssetPreview(asset)));
      for (const asset of assetsWithPreview) {
        await saveImageAsset(asset);
      }

      const sizes = assetsWithPreview.map((asset) => (
        imagePreviewNodeSizeForAsset(asset, GENERATED_IMAGE_NODE_SIZE_CONSTRAINTS)
      ));
      const createdNodes = assetsWithPreview.map((asset, index) => {
        const position = gridLayoutPosition(latestNode, sizes, spec.rows, spec.columns, index);
        return addCanvasNode('image', position, {
          title: `${latestNode.title || '图片'} 切分 ${index + 1}`,
          prompt: `来源：${latestNode.title || '图片'} / 宫格切分 ${spec.label}`,
          assetId: asset.id,
          outputAssetIds: [asset.id],
          size: sizes[index],
          status: 'success',
          error: undefined,
        });
      });

      selectCanvasNodes(createdNodes.map((item) => item.id));
      pushToast({
        tone: 'success',
        title: `已切分 ${createdNodes.length} 张图片`,
        detail: `规格：${spec.label}`,
      });
    } catch (error) {
      pushToast({
        tone: 'error',
        title: '宫格切分失败',
        detail: error instanceof Error ? error.message : '请检查图片数据后重试。',
      });
    }
  }, [addCanvasNode, inputPreviewAssetIdsByNodeId, nodesRef, pushToast, selectCanvasNodes]);

  return {
    splitImagePreviewGrid,
  };
}

export type WorkflowCanvasImageGridSplitCommands = ReturnType<typeof useWorkflowCanvasImageGridSplitCommands>;
