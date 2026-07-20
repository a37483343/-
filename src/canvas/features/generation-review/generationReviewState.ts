import type { CanvasGenerationHistoryItem, CanvasNodeData } from '../../../types';

function fallbackHistoryItem(node: CanvasNodeData, assetId: string): CanvasGenerationHistoryItem {
  const config = node.generationConfig;
  return {
    id: `result-review-${node.id}-${assetId}`,
    assetId,
    mediaType: 'image',
    providerLabel: config?.providerId ?? '当前服务',
    model: config?.model ?? '默认模型',
    prompt: node.prompt ?? '',
    aspectRatio: config?.aspectRatio ?? 'auto',
    imageSize: config?.imageSize,
    referenceAssetIds: node.referencedAssetIds,
    createdAt: node.updatedAt,
    status: node.status === 'error' ? 'error' : 'success',
    error: node.error,
  };
}

export function generationReviewItems(node: CanvasNodeData) {
  const history = (node.generationHistory ?? []).filter((item) => (
    item.status === 'success' && (!item.mediaType || item.mediaType === 'image')
  ));
  const seenAssetIds = new Set(history.map((item) => item.assetId));
  const missingOutputItems = (node.outputAssetIds ?? [])
    .filter((assetId) => !seenAssetIds.has(assetId))
    .map((assetId) => fallbackHistoryItem(node, assetId));

  return [...missingOutputItems, ...history];
}

export function generationReviewInitialIndex(
  items: readonly CanvasGenerationHistoryItem[],
  currentOutputAssetId?: string,
) {
  if (!items.length) {
    return 0;
  }
  const outputIndex = currentOutputAssetId
    ? items.findIndex((item) => item.assetId === currentOutputAssetId)
    : -1;
  return outputIndex >= 0 ? outputIndex : 0;
}

export function generationReviewReferenceAssetId(
  item: CanvasGenerationHistoryItem | undefined,
  currentReferenceAssetIds?: readonly string[],
) {
  return item?.referenceAssetIds?.[0] ?? currentReferenceAssetIds?.[0];
}
