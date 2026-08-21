import type { CanvasGenerationHistoryItem } from '../../../types';
import type { ImagePreviewDownloadTarget } from '../../../canvas/features/image-preview/imagePreviewBatchDownload';

export type ImageSkillResultCleanupScope = 'current' | 'history' | 'all';

export interface ImageSkillResultCleanupPlan {
  scope: ImageSkillResultCleanupScope;
  removedAssetIds: string[];
  removedHistoryItemIds: string[];
  removedProductBatchIds: string[];
  retainedAssetIds: string[];
}

function uniqueStrings(values: Array<string | undefined>) {
  return Array.from(new Set(values.filter(Boolean) as string[]));
}

function successItems(items: CanvasGenerationHistoryItem[]) {
  return items.filter((item) => item.status === 'success' && Boolean(item.assetId));
}

/**
 * Keeps every image emitted by the latest run of each prompt variant. A run
 * can contain more than one image, so the batch id must be retained as a unit.
 */
export function latestImageSkillResultItems(items: CanvasGenerationHistoryItem[]) {
  const grouped = new Map<string, CanvasGenerationHistoryItem[]>();
  successItems(items).forEach((item) => {
    const key = item.promptVariantId ?? item.id;
    const current = grouped.get(key) ?? [];
    current.push(item);
    grouped.set(key, current);
  });

  return Array.from(grouped.values()).flatMap((group) => {
    const ordered = [...group].sort((left, right) => left.createdAt.localeCompare(right.createdAt));
    const latest = ordered.at(-1);
    if (!latest?.batchId) return latest ? [latest] : [];
    return ordered.filter((item) => item.batchId === latest.batchId);
  }).sort((left, right) => left.createdAt.localeCompare(right.createdAt));
}

export function imageSkillAllDownloadTargets(
  items: CanvasGenerationHistoryItem[],
  fallbackTitle: string,
): ImagePreviewDownloadTarget[] {
  const seenAssetIds = new Set<string>();
  return successItems(items)
    .slice()
    .sort((left, right) => left.createdAt.localeCompare(right.createdAt))
    .filter((item) => {
      if (seenAssetIds.has(item.assetId)) return false;
      seenAssetIds.add(item.assetId);
      return true;
    })
    .map((item, index) => ({
      assetId: item.assetId,
      title: `${String(index + 1).padStart(2, '0')} ${item.promptVariantTitle?.trim() || fallbackTitle}`,
    }));
}

export function createImageSkillResultCleanupPlan({
  items,
  outputAssetIds = [],
  scope,
  activeProductBatchId,
  historicalProductBatchIds = [],
  legacyUnscopedProductBatchId,
}: {
  items: CanvasGenerationHistoryItem[];
  outputAssetIds?: string[];
  scope: ImageSkillResultCleanupScope;
  activeProductBatchId?: string;
  historicalProductBatchIds?: string[];
  legacyUnscopedProductBatchId?: string;
}): ImageSkillResultCleanupPlan {
  const historicalIds = new Set(historicalProductBatchIds);
  const belongsToCurrentProduct = (item: CanvasGenerationHistoryItem) => (
    activeProductBatchId
      ? item.productBatchId === activeProductBatchId
        || (!item.productBatchId && activeProductBatchId === legacyUnscopedProductBatchId)
      : !item.productBatchId
  );
  const belongsToHistoricalProduct = (item: CanvasGenerationHistoryItem) => (
    item.productBatchId ? historicalIds.has(item.productBatchId) : false
  );
  const removedItems = scope === 'all'
    ? items
    : scope === 'history'
      ? items.filter(belongsToHistoricalProduct)
      : items.filter(belongsToCurrentProduct);
  const removedAssetIds = uniqueStrings(removedItems
    .filter((item) => item.status === 'success')
    .map((item) => item.assetId));
  const removedProductBatchIds = scope === 'current' ? [] : historicalProductBatchIds;

  return {
    scope,
    removedAssetIds,
    removedHistoryItemIds: uniqueStrings(removedItems.map((item) => item.id)),
    removedProductBatchIds,
    retainedAssetIds: uniqueStrings(outputAssetIds.filter((assetId) => !removedAssetIds.includes(assetId))),
  };
}
