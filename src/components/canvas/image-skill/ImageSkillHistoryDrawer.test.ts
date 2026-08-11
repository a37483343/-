import { describe, expect, it } from 'vitest';
import type { ImageSkillBatchTaskState } from '../../../features/image-operations/imageSkillBatchRunner';
import type { CanvasGenerationHistoryItem } from '../../../types';
import {
  buildImageSkillHistoryBatches,
  filterImageSkillHistoryBatches,
  groupImageSkillHistoryBatches,
  resolveImageSkillHistoryBatchTitle,
} from './ImageSkillHistoryDrawer';

function historyItem(
  id: string,
  batchId: string,
  productBatchId: string,
  overrides: Partial<CanvasGenerationHistoryItem> = {},
): CanvasGenerationHistoryItem {
  return {
    id,
    assetId: `asset-${id}`,
    providerLabel: 'Image provider',
    model: 'gpt-image-2',
    prompt: `Prompt ${id}`,
    aspectRatio: '1:1',
    imageSize: '2K',
    createdAt: '2026-08-11T02:00:00.000Z',
    status: 'success',
    batchId,
    productBatchId,
    promptVariantId: `variant-${id}`,
    promptVariantTitle: `Page ${id}`,
    ...overrides,
  };
}

function taskState(overrides: Partial<ImageSkillBatchTaskState>): ImageSkillBatchTaskState {
  return {
    id: 'task-error',
    batchId: 'batch-error',
    variantId: 'variant-error',
    variantTitle: 'Failed page',
    prompt: 'Failed prompt',
    sourceNode: { id: 'node-1' } as unknown as ImageSkillBatchTaskState['sourceNode'],
    generationConfig: {
      mode: 'image',
      providerId: 'provider-1',
      model: 'gpt-image-2',
      aspectRatio: '1:1',
      imageSize: '2K',
      count: 1,
      strength: 0.8,
    },
    count: 1,
    productBatchId: 'product-1',
    status: 'error',
    error: 'Network failed',
    startedAt: '2026-08-11T03:00:00.000Z',
    ...overrides,
  };
}

describe('buildImageSkillHistoryBatches', () => {
  it('groups generated images by product and generation batch', () => {
    const batches = buildImageSkillHistoryBatches({
      history: [
        historyItem('01', 'batch-1', 'product-1'),
        historyItem('02', 'batch-1', 'product-1'),
        historyItem('03', 'batch-2', 'product-2', { createdAt: '2026-08-11T04:00:00.000Z' }),
      ],
      products: [
        { id: 'product-1', title: 'Blue tumbler', skillTitle: 'Listing Skill' },
        { id: 'product-2', title: 'Milk powder', skillTitle: 'Poster Skill' },
      ],
    });

    expect(batches).toHaveLength(2);
    expect(batches[0]).toMatchObject({
      id: 'batch-2',
      productBatchId: 'product-2',
      productTitle: 'Milk powder',
      completedCount: 1,
    });
    expect(batches[1]).toMatchObject({
      id: 'batch-1',
      productTitle: 'Blue tumbler',
      completedCount: 2,
    });
  });

  it('keeps failed task batches visible even when they have no successful image', () => {
    const batches = buildImageSkillHistoryBatches({
      history: [],
      taskStates: [taskState({})],
      products: [{ id: 'product-1', title: 'Blue tumbler', skillTitle: 'Listing Skill' }],
    });

    expect(batches).toHaveLength(1);
    expect(batches[0]).toMatchObject({
      id: 'batch-error',
      completedCount: 0,
      failedCount: 1,
      totalCount: 1,
    });
  });

  it('marks the batch containing the current output as adopted', () => {
    const batches = buildImageSkillHistoryBatches({
      history: [historyItem('01', 'batch-1', 'product-1')],
      currentOutputAssetId: 'asset-01',
    });

    expect(batches[0].adopted).toBe(true);
  });

  it('does not invent product or Skill labels when legacy metadata is missing', () => {
    const batches = buildImageSkillHistoryBatches({
      history: [
        historyItem('01', 'batch-1', 'deleted-product-1'),
        historyItem('02', 'batch-2', 'deleted-product-2'),
      ],
    });

    expect(batches.every((batch) => batch.hasKnownProduct === false)).toBe(true);
    expect(batches.every((batch) => batch.productTitle === undefined)).toBe(true);
    expect(batches.every((batch) => batch.skillTitle === undefined)).toBe(true);
    expect(batches.some((batch) => batch.searchText.includes('历史产品'))).toBe(false);
  });
});

describe('history display hierarchy', () => {
  it('groups unknown legacy product ids into one date section instead of repeated fake product cards', () => {
    const batches = buildImageSkillHistoryBatches({
      history: [
        historyItem('01', 'batch-1', 'deleted-product-1'),
        historyItem('02', 'batch-2', 'deleted-product-2'),
      ],
    });
    const sections = groupImageSkillHistoryBatches(batches);

    expect(sections).toHaveLength(1);
    expect(sections[0]).toMatchObject({ kind: 'date' });
    expect(sections[0].batches).toHaveLength(2);
  });

  it('keeps real product metadata as one product section', () => {
    const batches = buildImageSkillHistoryBatches({
      history: [
        historyItem('01', 'batch-1', 'product-1'),
        historyItem('02', 'batch-2', 'product-1'),
      ],
      products: [{ id: 'product-1', title: 'Blue tumbler', skillTitle: 'Listing Skill' }],
    });
    const sections = groupImageSkillHistoryBatches(batches, 'product-1');

    expect(sections).toHaveLength(1);
    expect(sections[0]).toMatchObject({
      kind: 'product',
      title: 'Blue tumbler',
      subtitle: 'Listing Skill',
      active: true,
    });
    expect(sections[0].batches).toHaveLength(2);
  });

  it('uses a meaningful page title instead of a generic batch number', () => {
    expect(resolveImageSkillHistoryBatchTitle({
      variantTitles: ['Amazon纯白主图'],
      totalCount: 1,
    })).toBe('Amazon纯白主图');
    expect(resolveImageSkillHistoryBatchTitle({
      skillTitle: '跨境电商视觉策划师',
      variantTitles: ['Amazon纯白主图', '核心价值主视觉'],
      totalCount: 10,
    })).toBe('跨境电商视觉策划师 · 10张');
  });
});

describe('filterImageSkillHistoryBatches', () => {
  it('filters by status and searchable product content', () => {
    const batches = buildImageSkillHistoryBatches({
      history: [historyItem('01', 'batch-1', 'product-1')],
      taskStates: [taskState({})],
      products: [{ id: 'product-1', title: 'Blue tumbler', skillTitle: 'Listing Skill' }],
    });

    expect(filterImageSkillHistoryBatches(batches, 'error', '')).toHaveLength(1);
    expect(filterImageSkillHistoryBatches(batches, 'all', 'tumbler')).toHaveLength(2);
    expect(filterImageSkillHistoryBatches(batches, 'all', 'milk powder')).toHaveLength(0);
  });
});
