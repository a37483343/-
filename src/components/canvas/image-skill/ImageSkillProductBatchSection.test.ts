import { describe, expect, it } from 'vitest';
import {
  imageSkillProductBatchHistorySummary,
  type ImageSkillProductBatchSummary,
} from './ImageSkillProductBatchSection';

function createBatch(patch: Partial<ImageSkillProductBatchSummary>): ImageSkillProductBatchSummary {
  return {
    id: 'batch-1',
    title: '历史产品',
    planCount: 0,
    completedCount: 0,
    downloadableCount: 0,
    referenceCount: 1,
    updatedAt: '2026-08-21T01:00:00.000Z',
    isActive: false,
    ...patch,
  };
}

describe('imageSkillProductBatchHistorySummary', () => {
  it('summarizes historical product batches for the compact drawer trigger', () => {
    const summary = imageSkillProductBatchHistorySummary([
      createBatch({
        id: 'new',
        title: '最新产品',
        coverAssetId: 'asset-new',
        planCount: 8,
        completedCount: 6,
      }),
      createBatch({
        id: 'old',
        coverAssetId: 'asset-old',
        planCount: 4,
        completedCount: 4,
      }),
    ]);

    expect(summary).toMatchObject({
      count: 2,
      totalPlanCount: 12,
      totalCompletedCount: 10,
      coverAssetIds: ['asset-new', 'asset-old'],
    });
    expect(summary.latest?.id).toBe('new');
  });
});
