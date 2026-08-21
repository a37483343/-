import { describe, expect, it } from 'vitest';
import type { CanvasGenerationHistoryItem } from '../../../types';
import {
  createImageSkillResultCleanupPlan,
  imageSkillAllDownloadTargets,
  latestImageSkillResultItems,
} from './imageSkillResultCleanup';

function historyItem({
  id,
  assetId = 'asset-' + id,
  variantId = 'variant-a',
  batchId,
  createdAt,
  status = 'success',
}: {
  id: string;
  assetId?: string;
  variantId?: string;
  batchId?: string;
  createdAt: string;
  status?: CanvasGenerationHistoryItem['status'];
}): CanvasGenerationHistoryItem {
  return {
    id,
    assetId,
    promptVariantId: variantId,
    promptVariantTitle: '方案 A',
    batchId,
    providerLabel: 'Test provider',
    model: 'gpt-image-2',
    prompt: 'Test prompt',
    aspectRatio: '1:1',
    imageSize: '1K',
    createdAt,
    startedAt: createdAt,
    endedAt: createdAt,
    durationMs: 1,
    status,
  };
}

describe('image skill result cleanup', () => {
  it('keeps every image from the latest run of each variant', () => {
    const items = [
      historyItem({ id: 'old-a', batchId: 'run-1', createdAt: '2026-08-17T00:00:00.000Z' }),
      historyItem({ id: 'new-a-1', batchId: 'run-2', createdAt: '2026-08-17T01:00:00.000Z' }),
      historyItem({ id: 'new-a-2', batchId: 'run-2', createdAt: '2026-08-17T01:00:01.000Z' }),
      historyItem({ id: 'new-b', variantId: 'variant-b', batchId: 'run-b', createdAt: '2026-08-17T02:00:00.000Z' }),
    ];

    expect(latestImageSkillResultItems(items).map((item) => item.id)).toEqual([
      'new-a-1', 'new-a-2', 'new-b',
    ]);
  });

  it('clears only the active product for the current scope', () => {
    const items = [
      historyItem({ id: 'current-a', createdAt: '2026-08-17T00:00:00.000Z' }),
      historyItem({ id: 'history-a', createdAt: '2026-08-17T01:00:00.000Z' }),
    ];
    items[0].productBatchId = 'active';
    items[1].productBatchId = 'history';

    const plan = createImageSkillResultCleanupPlan({
      items,
      activeProductBatchId: 'active',
      historicalProductBatchIds: ['history'],
      scope: 'current',
    });

    expect(plan.removedAssetIds).toEqual(['asset-current-a']);
    expect(plan.removedHistoryItemIds).toEqual(['current-a']);
    expect(plan.removedProductBatchIds).toEqual([]);
  });

  it('clears historical product batches without touching the active product', () => {
    const items = [
      historyItem({ id: 'current-a', createdAt: '2026-08-17T00:00:00.000Z' }),
      historyItem({ id: 'history-a', createdAt: '2026-08-17T01:00:00.000Z' }),
      historyItem({ id: 'history-b', createdAt: '2026-08-17T02:00:00.000Z' }),
    ];
    items[0].productBatchId = 'active';
    items[1].productBatchId = 'history-1';
    items[2].productBatchId = 'history-2';

    const plan = createImageSkillResultCleanupPlan({
      items,
      activeProductBatchId: 'active',
      historicalProductBatchIds: ['history-1', 'history-2'],
      scope: 'history',
    });

    expect(plan.removedAssetIds).toEqual(['asset-history-a', 'asset-history-b']);
    expect(plan.removedHistoryItemIds).toEqual(['history-a', 'history-b']);
    expect(plan.removedProductBatchIds).toEqual(['history-1', 'history-2']);
  });

  it('clears historical product batch records even when they have no generated images', () => {
    const plan = createImageSkillResultCleanupPlan({
      items: [],
      activeProductBatchId: 'active',
      historicalProductBatchIds: ['empty-history'],
      scope: 'history',
    });

    expect(plan.removedAssetIds).toEqual([]);
    expect(plan.removedHistoryItemIds).toEqual([]);
    expect(plan.removedProductBatchIds).toEqual(['empty-history']);
  });

  it('clears successful and failed records plus historical batches for the all-results scope', () => {
    const items = [
      historyItem({ id: 'success', createdAt: '2026-08-17T00:00:00.000Z' }),
      historyItem({
        id: 'failed',
        assetId: undefined,
        createdAt: '2026-08-17T00:00:01.000Z',
        status: 'error',
      }),
    ];
    items[0].productBatchId = 'active';
    items[1].productBatchId = 'history';

    const plan = createImageSkillResultCleanupPlan({
      items,
      activeProductBatchId: 'active',
      historicalProductBatchIds: ['history'],
      scope: 'all',
    });

    expect(plan.removedAssetIds).toEqual(['asset-success']);
    expect(plan.removedHistoryItemIds).toEqual(['success', 'failed']);
    expect(plan.removedProductBatchIds).toEqual(['history']);
  });

  it('deduplicates assets in the download package', () => {
    const items = [
      historyItem({ id: 'first', createdAt: '2026-08-17T00:00:00.000Z', assetId: 'shared' }),
      historyItem({ id: 'duplicate', createdAt: '2026-08-17T00:00:01.000Z', assetId: 'shared' }),
    ];

    expect(imageSkillAllDownloadTargets(items, 'Product').map((target) => target.assetId)).toEqual(['shared']);
  });
});
