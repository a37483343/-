import { useCallback, type Dispatch, type SetStateAction } from 'react';
import { previewAssetIdsForNode } from '../features/image-preview/imagePreviewState';
import { previewSelectionForAsset } from '../features/image-preview/imagePreviewGallery';
import { imageDownloadName } from '../runtime/canvasImageFileAssets';
import type { ToastMessage } from '../../store/toastStore';
import type { CanvasNodeData } from '../../types';
import { getImageAsset } from '../../utils/assetRepository';
import type { ImagePreviewSelection } from '../../components/canvas/nodes/image-preview/ImagePreviewModal';

type PushToast = (toast: Omit<ToastMessage, 'id'>) => void;

interface UseWorkflowCanvasImagePreviewCommandsOptions {
  nodes: CanvasNodeData[];
  setPreviewImage: Dispatch<SetStateAction<ImagePreviewSelection | null>>;
  openImageEditWorkspace: (nodeId: string) => void;
  pushToast: PushToast;
}

export function useWorkflowCanvasImagePreviewCommands({
  nodes,
  setPreviewImage,
  openImageEditWorkspace,
  pushToast,
}: UseWorkflowCanvasImagePreviewCommandsOptions) {
  const openImagePreview = useCallback((assetId: string, title: string) => {
    setPreviewImage(previewSelectionForAsset(assetId, title, nodes));
  }, [nodes, setPreviewImage]);

  const openImageEdit = useCallback((node: CanvasNodeData) => {
    if (!previewAssetIdsForNode(node).length) {
      pushToast({
        tone: 'error',
        title: '当前节点没有可精修图片',
        detail: '请先上传图片或生成图片结果。',
      });
      return;
    }
    openImageEditWorkspace(node.id);
  }, [openImageEditWorkspace, pushToast]);

  const navigateImagePreview = useCallback((index: number) => {
    setPreviewImage((current) => {
      if (!current?.items?.length) {
        return current;
      }
      const nextIndex = Math.max(0, Math.min(index, current.items.length - 1));
      const next = current.items[nextIndex];
      return next ? { ...next, items: current.items, index: nextIndex } : current;
    });
  }, [setPreviewImage]);

  const downloadImageAsset = useCallback(async (assetId: string, title: string) => {
    try {
      const asset = await getImageAsset(assetId);
      if (!asset) {
        throw new Error('资产不存在或已被清理。');
      }
      const link = document.createElement('a');
      link.href = asset.dataUrl;
      link.download = imageDownloadName(asset, title);
      link.click();
    } catch (error) {
      pushToast({
        tone: 'error',
        title: '下载失败',
        detail: error instanceof Error ? error.message : '无法读取本地资产。',
      });
    }
  }, [pushToast]);

  return {
    openImagePreview,
    openImageEdit,
    navigateImagePreview,
    downloadImageAsset,
  };
}
