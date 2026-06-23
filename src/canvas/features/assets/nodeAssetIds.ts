import { previewAssetIdsForNode } from '../image-preview/imagePreviewState';
import type { CanvasNodeData } from '../../../types';

export function uniqueAssetIds(assetIds: Array<string | undefined>) {
  return Array.from(new Set(assetIds.filter(Boolean) as string[]));
}

export function assetIdsForNode(node?: CanvasNodeData) {
  if (!node) {
    return [];
  }
  return [
    node.assetId,
    ...(node.outputAssetIds ?? []),
    ...(node.generationHistory ?? []).map((item) => item.assetId),
    ...(node.imageEditState?.layers ?? []).map((layer) => layer.assetId),
    ...(node.imageEditState?.resultAssetIds ?? []),
    ...(node.imageEditState?.revisions ?? []).flatMap((revision) => [
      revision.beforeAssetId,
      revision.afterAssetId,
    ]),
  ];
}

export function assistantContextAssetIdsForNode(node?: CanvasNodeData) {
  if (!node) {
    return [];
  }

  const currentAssetIds = previewAssetIdsForNode(node);
  if (currentAssetIds.length) {
    return currentAssetIds;
  }

  const imageEditResultAssetIds = node.imageEditState?.resultAssetIds ?? [];
  if (imageEditResultAssetIds.length) {
    return uniqueAssetIds(imageEditResultAssetIds);
  }

  const visibleLayerAssetIds = (node.imageEditState?.layers ?? [])
    .filter((layer) => layer.visible !== false)
    .map((layer) => layer.assetId);
  if (visibleLayerAssetIds.length) {
    return uniqueAssetIds(visibleLayerAssetIds);
  }

  const latestHistoryAssetId = (node.generationHistory ?? [])
    .find((item) => item.status !== 'error')?.assetId;
  return latestHistoryAssetId ? [latestHistoryAssetId] : [];
}
