import { useCallback } from 'react';
import {
  LIVE_IMAGE_NODE_SIZE_CONSTRAINTS,
  imagePreviewNodeSizeForAspectRatio,
} from '../../../../canvas/imageNodeSizing';
import { sameCanvasSize } from '../../../../canvas/render/canvasPreviewViewport';
import { effectiveImageAssetIdsForNode } from '../../../../canvas/features/image-preview/imagePreviewState';
import type { CanvasNodeData } from '../../../../types';
import type { ImagePreviewToolbarActionKey } from '../image-preview/ImagePreviewNodeToolbar';

interface ImagePreviewNodeActionsInput {
  node: CanvasNodeData;
  isImagePreview: boolean;
  inputPreviewAssetIds?: string[];
  nodePreviewAssetIds: string[];
  onPatch: (id: string, patch: Partial<CanvasNodeData>, options?: { persist?: boolean; undo?: boolean }) => void;
  onOpenImageEdit: (node: CanvasNodeData) => void;
  onDownloadImage: (assetId: string, title: string) => void;
  onNextPhase: (label: string) => void;
  pushToast: (toast: { tone: 'success' | 'error' | 'info'; title: string; detail?: string }) => void;
}

export function useImagePreviewNodeActions({
  node,
  isImagePreview,
  inputPreviewAssetIds,
  nodePreviewAssetIds,
  onPatch,
  onOpenImageEdit,
  onDownloadImage,
  onNextPhase,
  pushToast,
}: ImagePreviewNodeActionsInput) {
  const syncImagePreviewAspectRatio = useCallback((ratio: number) => {
    if (!isImagePreview) {
      return;
    }
    const nextSize = imagePreviewNodeSizeForAspectRatio(ratio, node.size, LIVE_IMAGE_NODE_SIZE_CONSTRAINTS);
    const patch: Partial<CanvasNodeData> = {};
    if (!sameCanvasSize(nextSize, node.size)) {
      patch.size = nextSize;
    }
    if (node.displayAspectRatio) {
      patch.displayAspectRatio = undefined;
    }
    if (Object.keys(patch).length) {
      onPatch(node.id, patch, { undo: false });
    }
  }, [isImagePreview, node.displayAspectRatio, node.id, node.size, onPatch]);

  const imagePreviewDownloadAssetId = isImagePreview
    ? effectiveImageAssetIdsForNode(
      { ...node, outputAssetIds: nodePreviewAssetIds },
      inputPreviewAssetIds,
    )[0]
    : undefined;

  function handleImagePreviewToolbarAction(key: ImagePreviewToolbarActionKey, label: string) {
    if (key === 'retouch') {
      onOpenImageEdit(node);
      return;
    }
    if (key === 'download') {
      if (!imagePreviewDownloadAssetId) {
        pushToast({
          tone: 'error',
          title: '没有可下载图片',
          detail: '请先上传图片或生成图片结果。',
        });
        return;
      }
      onDownloadImage(imagePreviewDownloadAssetId, node.title || label);
      return;
    }
    onNextPhase(label);
  }

  return {
    syncImagePreviewAspectRatio,
    handleImagePreviewToolbarAction,
  };
}
