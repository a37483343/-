import { effectiveImageAssetIdsForNode } from '../../../../canvas/features/image-preview/imagePreviewState';
import type { CanvasNodeData } from '../../../../types';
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
  onOpenImageEdit: (node: CanvasNodeData) => void;
  onOpenMultiAngle: (node: CanvasNodeData) => void;
  onOpenSmartLayer: (node: CanvasNodeData) => void;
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
  onOpenImageEdit,
  onOpenMultiAngle,
  onOpenSmartLayer,
  onDownloadImage,
  onSplitImageGrid,
  onNextPhase,
  pushToast,
}: ImagePreviewNodeActionsInput) {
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
    if (key === 'multi-angle') {
      onOpenMultiAngle(node);
      return;
    }
    if (key === 'smart-layer') {
      onOpenSmartLayer(node);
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
    handleImagePreviewToolbarAction,
  };
}
