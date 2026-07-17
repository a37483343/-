import { useCallback, type MutableRefObject } from 'react';
import type { CanvasMultiAngleState, CanvasNodeData, ImageProviderConfig } from '../../types';
import { effectiveImageAssetIdsForNode } from '../features/image-preview/imagePreviewState';
import { runMultiAngleGeneration } from '../features/multi-angle';
import type { ToastMessage } from '../../store/toastStore';

interface UseWorkflowCanvasMultiAngleCommandsOptions {
  nodesRef: MutableRefObject<CanvasNodeData[]>;
  inputPreviewAssetIdsByNodeId: Map<string, string[]>;
  imageProviders: ImageProviderConfig[];
  activeImageProviderId?: string;
  addCanvasNode: Parameters<typeof runMultiAngleGeneration>[0]['addNode'];
  updateCanvasNode: Parameters<typeof runMultiAngleGeneration>[0]['updateNode'];
  selectCanvasNodes: (ids: string[]) => void;
  pushToast: (toast: Omit<ToastMessage, 'id'>) => void;
}

export function useWorkflowCanvasMultiAngleCommands({
  nodesRef,
  inputPreviewAssetIdsByNodeId,
  imageProviders,
  activeImageProviderId,
  addCanvasNode,
  updateCanvasNode,
  selectCanvasNodes,
  pushToast,
}: UseWorkflowCanvasMultiAngleCommandsOptions) {
  const generateMultiAngleImages = useCallback(async (
    node: CanvasNodeData,
    settings: CanvasMultiAngleState,
    signal?: AbortSignal,
    onProgress?: (completed: number, total: number) => void,
  ) => {
    const latestNode = nodesRef.current.find((candidate) => candidate.id === node.id) ?? node;
    const assetId = effectiveImageAssetIdsForNode(
      latestNode,
      inputPreviewAssetIdsByNodeId.get(latestNode.id),
    )[0];
    if (!assetId) {
      throw new Error('当前节点没有可用于多角度生成的图片。');
    }
    updateCanvasNode(latestNode.id, { multiAngleState: settings }, { undo: false });
    const result = await runMultiAngleGeneration({
      sourceNode: latestNode,
      sourceAssetId: assetId,
      settings,
      imageProviders,
      activeImageProviderId,
      addNode: addCanvasNode,
      updateNode: updateCanvasNode,
      selectNodes: selectCanvasNodes,
      signal,
      onProgress,
    });
    pushToast({
      tone: result.failedCount ? (result.successCount ? 'info' : 'error') : 'success',
      title: result.failedCount
        ? `多角度生成完成 ${result.successCount}/${result.total}`
        : `已生成 ${result.successCount} 张多角度图片`,
      detail: result.errors[0],
    });
    return result;
  }, [
    activeImageProviderId,
    addCanvasNode,
    imageProviders,
    inputPreviewAssetIdsByNodeId,
    nodesRef,
    pushToast,
    selectCanvasNodes,
    updateCanvasNode,
  ]);

  return { generateMultiAngleImages };
}
