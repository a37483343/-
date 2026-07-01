import { useCallback, useMemo } from 'react';
import type { CanvasNodeData } from '../../../types';
import { uniqueAssetIds } from '../assets/nodeAssetIds';
import {
  downloadImagePreviewTargetZip,
  type ImagePreviewDownloadTarget,
} from './imagePreviewBatchDownload';
import {
  canToggleImagePreviewMode,
  collapseImagePreviewPatch,
  expandedImagePreviewMode,
  isImagePreviewCollapsed,
  isImagePreviewHidden,
  effectiveImageAssetIdsForNode,
  previewAssetIdsForNode,
  restoreImagePreviewPatch,
} from './imagePreviewState';

type ImagePreviewMode = NonNullable<CanvasNodeData['imagePreviewMode']>;

type PushToast = (toast: { tone: 'success' | 'error' | 'info'; title: string; detail?: string }) => void;

type PatchCanvasNodes = (patches: Array<{ id: string; patch: Partial<CanvasNodeData> }>) => void;

interface UseSelectedImagePreviewActionsOptions {
  selectedNodes: CanvasNodeData[];
  inputPreviewAssetIdsByNodeId: Map<string, string[]>;
  patchNodes: PatchCanvasNodes;
  pushToast: PushToast;
  onOpenImageEdit: (node: CanvasNodeData) => void;
  onDownloadImage: (assetId: string, title: string) => void;
}

export function useSelectedImagePreviewActions({
  selectedNodes,
  inputPreviewAssetIdsByNodeId,
  patchNodes,
  pushToast,
  onOpenImageEdit,
  onDownloadImage,
}: UseSelectedImagePreviewActionsOptions) {
  const selectedImagePreviewNodes = useMemo(
    () => selectedNodes.filter((node) => (
      canToggleImagePreviewMode(node) ||
      Boolean(inputPreviewAssetIdsByNodeId.get(node.id)?.length)
    )),
    [inputPreviewAssetIdsByNodeId, selectedNodes],
  );

  const selectedImagePreviewEditNode = useMemo(
    () => selectedImagePreviewNodes.find((node) => (
      effectiveImageAssetIdsForNode(node, inputPreviewAssetIdsByNodeId.get(node.id)).length
    )),
    [inputPreviewAssetIdsByNodeId, selectedImagePreviewNodes],
  );

  const selectedImagePreviewDownloadTargets = useMemo<ImagePreviewDownloadTarget[]>(() => {
    const targets: ImagePreviewDownloadTarget[] = [];
    const usedAssetIds = new Set<string>();
    for (const node of selectedImagePreviewNodes) {
      const assetId = uniqueAssetIds([
        ...(inputPreviewAssetIdsByNodeId.get(node.id) ?? []),
        ...previewAssetIdsForNode(node),
      ])[0];
      if (assetId && !usedAssetIds.has(assetId)) {
        usedAssetIds.add(assetId);
        targets.push({ assetId, title: node.title });
      }
    }
    return targets;
  }, [inputPreviewAssetIdsByNodeId, selectedImagePreviewNodes]);

  const selectedImagePreviewDownloadTarget = useMemo(() => (
    selectedImagePreviewDownloadTargets[0]
  ), [selectedImagePreviewDownloadTargets]);

  const selectedHiddenImagePreviewCount = useMemo(
    () => selectedImagePreviewNodes.filter(isImagePreviewHidden).length,
    [selectedImagePreviewNodes],
  );

  const selectedCollapsedImagePreviewCount = useMemo(
    () => selectedImagePreviewNodes.filter(isImagePreviewCollapsed).length,
    [selectedImagePreviewNodes],
  );

  const setSelectedImagePreviewMode = useCallback((mode: ImagePreviewMode) => {
    if (!selectedImagePreviewNodes.length) {
      pushToast({ tone: 'info', title: '没有可切换的图片缩略图' });
      return;
    }

    patchNodes(selectedImagePreviewNodes.map((node) => ({
      id: node.id,
      patch: mode === 'collapsed'
        ? collapseImagePreviewPatch(node)
        : restoreImagePreviewPatch(node, mode),
    })));
    pushToast({
      tone: 'success',
      title: mode === 'hidden' ? '已隐藏缩略图' : mode === 'collapsed' ? '已折叠为卡片' : '已显示缩略图',
      detail: `${selectedImagePreviewNodes.length} 个图片节点已更新。`,
    });
  }, [patchNodes, pushToast, selectedImagePreviewNodes]);

  const restoreSelectedImagePreviews = useCallback(() => {
    if (!selectedImagePreviewNodes.length) {
      pushToast({ tone: 'info', title: '没有可打开的图片预览' });
      return;
    }

    patchNodes(selectedImagePreviewNodes.map((node) => ({
      id: node.id,
      patch: restoreImagePreviewPatch(
        node,
        isImagePreviewCollapsed(node) ? expandedImagePreviewMode(node) : 'thumbnail',
      ),
    })));
    pushToast({
      tone: 'success',
      title: selectedCollapsedImagePreviewCount ? '已打开图片卡片' : '已显示缩略图',
      detail: `${selectedImagePreviewNodes.length} 个图片节点已更新。`,
    });
  }, [patchNodes, pushToast, selectedCollapsedImagePreviewCount, selectedImagePreviewNodes]);

  const openSelectedImagePreviewEdit = useCallback(() => {
    if (!selectedImagePreviewEditNode) {
      pushToast({ tone: 'error', title: '当前选中节点没有可精修图片', detail: '请选择有本地图片资产的图片预览节点。' });
      return;
    }
    onOpenImageEdit(selectedImagePreviewEditNode);
  }, [onOpenImageEdit, pushToast, selectedImagePreviewEditNode]);

  const downloadSelectedImagePreview = useCallback(() => {
    if (!selectedImagePreviewDownloadTargets.length) {
      pushToast({ tone: 'error', title: '没有可下载图片', detail: '请选择已有图片结果的预览节点。' });
      return;
    }
    if (selectedImagePreviewDownloadTargets.length === 1) {
      const target = selectedImagePreviewDownloadTargets[0];
      onDownloadImage(target.assetId, target.title);
      return;
    }
    void downloadImagePreviewTargetZip(
      selectedImagePreviewDownloadTargets,
      `selected-images-${selectedImagePreviewDownloadTargets.length}.zip`,
    )
      .then(() => {
        pushToast({
          tone: 'success',
          title: `已打包 ${selectedImagePreviewDownloadTargets.length} 张图片`,
        });
      })
      .catch((error) => {
        pushToast({
          tone: 'error',
          title: '批量下载失败',
          detail: error instanceof Error ? error.message : '无法读取本地图片资产。',
        });
      });
  }, [onDownloadImage, pushToast, selectedImagePreviewDownloadTargets]);

  return {
    selectedImagePreviewNodes,
    selectedImagePreviewEditNode,
    selectedImagePreviewDownloadTarget,
    selectedImagePreviewDownloadTargets,
    selectedHiddenImagePreviewCount,
    selectedCollapsedImagePreviewCount,
    setSelectedImagePreviewMode,
    restoreSelectedImagePreviews,
    openSelectedImagePreviewEdit,
    downloadSelectedImagePreview,
  };
}
