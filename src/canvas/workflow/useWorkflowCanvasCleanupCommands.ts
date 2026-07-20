import { useCallback, type Dispatch, type SetStateAction } from 'react';
import { cleanupCanvasStorage } from '../canvasCleanup';
import { useWorkflowStore } from '../../store/workflowStore';
import type { ToastMessage } from '../../store/toastStore';
import type { CanvasNodeData } from '../../types';

type PushToast = (toast: Omit<ToastMessage, 'id'>) => void;

type UpdateCanvasNodesBatch = (
  patches: Array<{ id: string; patch: Partial<CanvasNodeData> }>,
) => void;

type ClearNodeDomPreview = (options?: { resetDom?: boolean }) => void;

interface UseWorkflowCanvasCleanupCommandsOptions {
  currentProjectId: string | undefined;
  cleanupRunning: boolean;
  setCleanupRunning: Dispatch<SetStateAction<boolean>>;
  setCleanupDialogOpen: Dispatch<SetStateAction<boolean>>;
  updateCanvasNodesBatch: UpdateCanvasNodesBatch;
  closeCreateMenu: () => void;
  closeConnectionActionMenu: () => void;
  closeImagePreview: () => void;
  hideEdgeCutAction: () => void;
  setDragOver: Dispatch<SetStateAction<boolean>>;
  setLogsOpen: Dispatch<SetStateAction<boolean>>;
  setExpandedHistoryNodeIds: Dispatch<SetStateAction<Set<string>>>;
  clearSelectionPreview: () => void;
  clearConnectionDraftPreview: () => void;
  clearSnapGuidePreview: () => void;
  clearNodePreviewPositions: ClearNodeDomPreview;
  clearNodePreviewSizes: ClearNodeDomPreview;
  pushToast: PushToast;
}

export function useWorkflowCanvasCleanupCommands({
  currentProjectId,
  cleanupRunning,
  setCleanupRunning,
  setCleanupDialogOpen,
  updateCanvasNodesBatch,
  closeCreateMenu,
  closeConnectionActionMenu,
  closeImagePreview,
  hideEdgeCutAction,
  setDragOver,
  setLogsOpen,
  setExpandedHistoryNodeIds,
  clearSelectionPreview,
  clearConnectionDraftPreview,
  clearSnapGuidePreview,
  clearNodePreviewPositions,
  clearNodePreviewSizes,
  pushToast,
}: UseWorkflowCanvasCleanupCommandsOptions) {
  const openCleanupDialog = useCallback(() => {
    closeCreateMenu();
    closeConnectionActionMenu();
    setCleanupDialogOpen(true);
  }, [closeConnectionActionMenu, closeCreateMenu, setCleanupDialogOpen]);

  const cleanupCanvas = useCallback(async () => {
    if (cleanupRunning) {
      return;
    }

    setCleanupRunning(true);
    try {
      const workflowState = useWorkflowStore.getState();
      const latestNodes = workflowState.canvasNodes;
      const result = await cleanupCanvasStorage({
        currentProjectId,
        currentNodes: latestNodes,
      });
      const cleanedNodeById = new Map(result.cleanedNodes.map((node) => [node.id, node]));
      const patches = result.changedNodeIds.flatMap((id) => {
        const node = cleanedNodeById.get(id);
        return node
          ? [{
              id,
              patch: {
                assetId: node.assetId,
                referencedAssetIds: node.referencedAssetIds,
                outputAssetIds: node.outputAssetIds,
                generationHistory: node.generationHistory,
                imageEditState: node.imageEditState,
                smartLayerState: node.smartLayerState,
              },
            }]
          : [];
      });
      if (patches.length) {
        updateCanvasNodesBatch(patches);
      }

      const removedLogs = useWorkflowStore.getState().logs.length;
      useWorkflowStore.getState().clearLogs();
      closeCreateMenu();
      closeConnectionActionMenu();
      closeImagePreview();
      hideEdgeCutAction();
      setDragOver(false);
      setLogsOpen(false);
      setExpandedHistoryNodeIds(new Set());
      clearSelectionPreview();
      clearConnectionDraftPreview();
      clearSnapGuidePreview();
      clearNodePreviewPositions({ resetDom: true });
      clearNodePreviewSizes({ resetDom: true });

      const summary = [
        removedLogs ? `${removedLogs} 条运行日志` : '',
        result.removedHistoryItems ? `${result.removedHistoryItems} 条无效历史` : '',
        result.removedInvalidAssetRefs ? `${result.removedInvalidAssetRefs} 个失效图片引用` : '',
        result.deletedOrphanAssets ? `${result.deletedOrphanAssets} 个孤儿图片资产` : '',
        result.deletedOrphanSmartLayerDocuments ? `${result.deletedOrphanSmartLayerDocuments} 个孤儿分层文档` : '',
      ].filter(Boolean).join('；');

      pushToast({
        tone: 'success',
        title: summary ? '清理完成' : '清理完成，未发现可释放内容',
        detail: summary || `已检查 ${result.totalIndexedAssets} 个图片资产。`,
      });
    } catch (error) {
      pushToast({
        tone: 'error',
        title: '清理失败',
        detail: error instanceof Error ? error.message : '无法完成本地缓存清理。',
      });
    } finally {
      setCleanupRunning(false);
      setCleanupDialogOpen(false);
    }
  }, [
    cleanupRunning,
    clearConnectionDraftPreview,
    clearNodePreviewPositions,
    clearNodePreviewSizes,
    clearSelectionPreview,
    clearSnapGuidePreview,
    closeConnectionActionMenu,
    closeCreateMenu,
    closeImagePreview,
    currentProjectId,
    hideEdgeCutAction,
    pushToast,
    setCleanupDialogOpen,
    setCleanupRunning,
    setDragOver,
    setExpandedHistoryNodeIds,
    setLogsOpen,
    updateCanvasNodesBatch,
  ]);

  return {
    openCleanupDialog,
    cleanupCanvas,
  };
}
