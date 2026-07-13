import { useCallback } from 'react';
import {
  LIVE_IMAGE_NODE_SIZE_CONSTRAINTS,
  imagePreviewNodeSizeForAspectRatio,
  imagePreviewNodeSizeForAsset,
} from '../../../../canvas/imageNodeSizing';
import { sameCanvasSize } from '../../../../canvas/render/canvasPreviewViewport';
import { effectiveImageAssetIdsForNode } from '../../../../canvas/features/image-preview/imagePreviewState';
import type { CanvasNodeData } from '../../../../types';
import type { ImageAssetRecord } from '../../../../utils/assetRepository';
import type { ImageGridSplitSpec } from '../../../../canvas/features/image-preview/imageGridSplit';
import type {
  ImagePreviewToolbarActionKey,
  ImagePreviewToolbarActionOptions,
} from '../image-preview/ImagePreviewNodeToolbar';

interface ImagePreviewNodeActionsInput {
  node: CanvasNodeData;
  canUseImagePreviewActions: boolean;
  inputPreviewAssetIds?: string[];
  nodePreviewAssetIds: string[];
  onPatch: (id: string, patch: Partial<CanvasNodeData>, options?: { persist?: boolean; undo?: boolean }) => void;
  onOpenImageEdit: (node: CanvasNodeData) => void;
  onDownloadImage: (assetId: string, title: string) => void;
  onSplitImageGrid?: (node: CanvasNodeData, spec: ImageGridSplitSpec) => void | Promise<void>;
  onNextPhase: (label: string) => void;
  pushToast: (toast: { tone: 'success' | 'error' | 'info'; title: string; detail?: string }) => void;
}

export function useImagePreviewNodeActions({
  node,
  canUseImagePreviewActions,
  inputPreviewAssetIds,
  nodePreviewAssetIds,
  onPatch,
  onOpenImageEdit,
  onDownloadImage,
  onSplitImageGrid,
  onNextPhase,
  pushToast,
}: ImagePreviewNodeActionsInput) {
  const syncImagePreviewAspectRatio = useCallback((
    ratio: number,
    asset?: Pick<ImageAssetRecord, 'width' | 'height'>,
  ) => {
    if (!canUseImagePreviewActions) {
      return;
    }
    const currentRatio = node.size.width > 0 && node.size.height > 0
      ? node.size.width / node.size.height
      : undefined;
    const ratioMismatch = currentRatio ? Math.abs(currentRatio - ratio) / ratio > 0.02 : true;
    const shouldUseAssetSize = Boolean(asset && (node.generationConfig || node.displayAspectRatio || ratioMismatch));
    const nextSize = shouldUseAssetSize
      ? imagePreviewNodeSizeForAsset(asset, LIVE_IMAGE_NODE_SIZE_CONSTRAINTS)
      : imagePreviewNodeSizeForAspectRatio(ratio, node.size, LIVE_IMAGE_NODE_SIZE_CONSTRAINTS);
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
  }, [canUseImagePreviewActions, node.displayAspectRatio, node.id, node.size, onPatch]);

  const imagePreviewDownloadAssetId = canUseImagePreviewActions
    ? effectiveImageAssetIdsForNode(
      { ...node, outputAssetIds: nodePreviewAssetIds },
      inputPreviewAssetIds,
    )[0]
    : undefined;

  function handleImagePreviewToolbarAction(
    key: ImagePreviewToolbarActionKey,
    label: string,
    options?: ImagePreviewToolbarActionOptions,
  ) {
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
    if (key === 'split') {
      if (!options?.splitSpec || !onSplitImageGrid) {
        onNextPhase(label);
        return;
      }
      void onSplitImageGrid(node, options.splitSpec);
      return;
    }
    onNextPhase(label);
  }

  return {
    syncImagePreviewAspectRatio,
    handleImagePreviewToolbarAction,
  };
}
