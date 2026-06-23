import { previewAssetIdsForGeneratorSource } from '../../generatorInputSources';
import type { CanvasNodeData, CanvasSize } from '../../../types';

export const IMAGE_PREVIEW_COLLAPSED_SIZE: CanvasSize = { width: 360, height: 96 };

export function previewAssetIdsForNode(node?: CanvasNodeData) {
  return previewAssetIdsForGeneratorSource(node);
}

export function uniqueImageAssetIds(assetIds: Array<string | undefined>) {
  return Array.from(new Set(assetIds.filter(Boolean) as string[]));
}

function imageEditAssetIdsForNode(node?: CanvasNodeData) {
  if (!node) {
    return [];
  }
  return [
    ...(node.generationHistory ?? []).map((item) => item.assetId),
    ...(node.imageEditState?.layers ?? []).map((layer) => layer.assetId),
    ...(node.imageEditState?.resultAssetIds ?? []),
    ...(node.imageEditState?.revisions ?? []).flatMap((revision) => [
      revision.beforeAssetId,
      revision.afterAssetId,
    ]),
  ];
}

export function effectiveImageAssetIdsForNode(node?: CanvasNodeData, inputPreviewAssetIds?: string[]) {
  return uniqueImageAssetIds([
    ...(inputPreviewAssetIds ?? []),
    ...previewAssetIdsForNode(node),
    ...imageEditAssetIdsForNode(node),
  ]);
}

export function primaryEffectiveImageAssetId(node?: CanvasNodeData, inputPreviewAssetIds?: string[]) {
  return effectiveImageAssetIdsForNode(node, inputPreviewAssetIds)[0];
}

export function isImagePreviewHidden(node?: CanvasNodeData) {
  return node?.imagePreviewMode === 'hidden';
}

export function isImagePreviewCollapsed(node?: CanvasNodeData) {
  return node?.imagePreviewMode === 'collapsed';
}

export function expandedImagePreviewMode(node: CanvasNodeData): Exclude<NonNullable<CanvasNodeData['imagePreviewMode']>, 'collapsed'> {
  if (node.imagePreviewMode === 'collapsed') {
    return node.expandedImagePreviewMode ?? 'thumbnail';
  }
  return node.imagePreviewMode === 'hidden' ? 'hidden' : 'thumbnail';
}

export function collapseImagePreviewPatch(node: CanvasNodeData): Partial<CanvasNodeData> {
  return {
    imagePreviewMode: 'collapsed',
    expandedImagePreviewMode: expandedImagePreviewMode(node),
    expandedImagePreviewSize: isImagePreviewCollapsed(node)
      ? node.expandedImagePreviewSize ?? IMAGE_PREVIEW_COLLAPSED_SIZE
      : node.size,
    size: IMAGE_PREVIEW_COLLAPSED_SIZE,
  };
}

export function restoreImagePreviewPatch(
  node: CanvasNodeData,
  mode: Exclude<NonNullable<CanvasNodeData['imagePreviewMode']>, 'collapsed'>,
): Partial<CanvasNodeData> {
  const patch: Partial<CanvasNodeData> = {
    imagePreviewMode: mode,
    expandedImagePreviewMode: undefined,
    expandedImagePreviewSize: undefined,
  };
  if (isImagePreviewCollapsed(node) && node.expandedImagePreviewSize) {
    patch.size = node.expandedImagePreviewSize;
  }
  return patch;
}

export function canToggleImagePreviewMode(node: CanvasNodeData) {
  return effectiveImageAssetIdsForNode(node).length > 0;
}
