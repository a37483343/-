import { previewAssetIdsForGeneratorSource } from '../../generatorInputSources';
import type { CanvasNodeData, CanvasSize } from '../../../types';

export const IMAGE_PREVIEW_COLLAPSED_SIZE: CanvasSize = { width: 360, height: 96 };

export function previewAssetIdsForNode(node?: CanvasNodeData) {
  return previewAssetIdsForGeneratorSource(node);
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
  return previewAssetIdsForNode(node).length > 0;
}
