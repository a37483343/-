import { describe, expect, it } from 'vitest';
import type { CanvasGenerationHistoryItem, CanvasImageSkillPromptVariant } from '../../../types';
import {
  canRegenerateImageSkillPlan,
  formatImageSkillGenerationDuration,
  imageSkillPlanEmptyStateCopy,
  imageSkillPlanDisplayCards,
  imageSkillPlanVariantTitle,
  shouldShowImageSkillPlanRegenerateAction,
} from './ImageSkillPlanBoard';

const variant: CanvasImageSkillPromptVariant = {
  id: 'variant-1',
  title: 'Product cover',
  prompt: 'Create a product cover.',
  selected: true,
};

const secondVariant: CanvasImageSkillPromptVariant = {
  id: 'variant-2',
  title: 'Product detail',
  prompt: 'Create a product detail image.',
  selected: true,
};

function historyItem(
  id: string,
  batchId: string,
  promptVariantId = variant.id,
  createdAt = '2026-08-09T12:00:00.000Z',
): CanvasGenerationHistoryItem {
  return {
    id,
    assetId: `asset-${id}`,
    providerLabel: 'Image provider',
    model: 'image-model',
    prompt: 'Create a product cover.',
    aspectRatio: '3:4',
    createdAt,
    status: 'success',
    batchId,
    promptVariantId,
  };
}

describe('imageSkillPlanDisplayCards', () => {
  it('renders every generated image from one Skill plan as an independent card', () => {
    const results = Array.from({ length: 4 }, (_, index) => historyItem(`result-${index + 1}`, 'batch-new'));

    const cards = imageSkillPlanDisplayCards([variant], results, 4, { [variant.id]: 'success' });

    expect(cards).toHaveLength(4);
    expect(cards.map((card) => card.resultItem?.assetId)).toEqual([
      'asset-result-1',
      'asset-result-2',
      'asset-result-3',
      'asset-result-4',
    ]);
  });

  it('keeps previous batch images visible as separate versions', () => {
    const results = [
      historyItem('latest-1', 'batch-new', variant.id, '2026-08-11T12:00:00.000Z'),
      historyItem('old-1', 'batch-old', variant.id, '2026-08-09T12:00:00.000Z'),
      historyItem('old-2', 'batch-old', variant.id, '2026-08-09T12:01:00.000Z'),
    ];

    const cards = imageSkillPlanDisplayCards([variant], results, 4, { [variant.id]: 'error' });

    expect(cards).toHaveLength(4);
    expect(cards.filter((card) => card.resultItem)).toHaveLength(3);
    expect(cards.map((card) => card.resultItem?.assetId)).toEqual([
      'asset-latest-1',
      'asset-old-1',
      'asset-old-2',
      undefined,
    ]);
  });

  it('does not create an extra page when a single-image plan has duplicate history results', () => {
    const results = [
      historyItem('provider-result-1', 'batch-new'),
      historyItem('provider-result-2', 'batch-new'),
    ];

    const cards = imageSkillPlanDisplayCards([variant], results, 1, { [variant.id]: 'success' });

    expect(cards).toHaveLength(1);
    expect(cards[0].resultItem?.assetId).toBe('asset-provider-result-1');
    expect(cards[0].resultSlotCount).toBe(1);
  });

  it('keeps sibling page results visible when one page is regenerated in a newer batch', () => {
    const results = [
      historyItem('regenerated-page-1', 'batch-regenerate', variant.id, '2026-08-11T12:00:00.000Z'),
      historyItem('original-page-1', 'batch-original', variant.id, '2026-08-09T12:00:00.000Z'),
      historyItem('original-page-2', 'batch-original', secondVariant.id, '2026-08-09T12:01:00.000Z'),
    ];

    const cards = imageSkillPlanDisplayCards(
      [variant, secondVariant],
      results,
      1,
      { [variant.id]: 'success', [secondVariant.id]: 'success' },
    );

    expect(cards).toHaveLength(3);
    expect(cards.map((card) => card.resultItem?.assetId)).toEqual([
      'asset-regenerated-page-1',
      'asset-original-page-1',
      'asset-original-page-2',
    ]);
  });

  it('adds a pending card beside an existing result while a new version is generating', () => {
    const cards = imageSkillPlanDisplayCards(
      [variant],
      [historyItem('original-1', 'batch-original')],
      1,
      { [variant.id]: 'running' },
    );

    expect(cards).toHaveLength(2);
    expect(cards[0].resultItem?.assetId).toBe('asset-original-1');
    expect(cards[0].isPendingVersion).toBe(false);
    expect(cards[1].resultItem).toBeUndefined();
    expect(cards[1].isPendingVersion).toBe(true);
    expect(cards[1].versionIndex).toBe(1);
  });

  it('keeps a failed card visible even when previous results fill the expected count', () => {
    const cards = imageSkillPlanDisplayCards(
      [variant],
      [historyItem('original-1', 'batch-original')],
      1,
      { [variant.id]: 'error' },
    );

    expect(cards).toHaveLength(2);
    expect(cards[0].resultItem?.assetId).toBe('asset-original-1');
    expect(cards[1].resultItem).toBeUndefined();
    expect(cards[1].isPendingVersion).toBe(false);
  });

  it('keeps multiple images from each batch in version order', () => {
    const cards = imageSkillPlanDisplayCards(
      [variant],
      [
        historyItem('old-1', 'batch-old', variant.id, '2026-08-09T12:00:00.000Z'),
        historyItem('old-2', 'batch-old', variant.id, '2026-08-09T12:01:00.000Z'),
        historyItem('new-1', 'batch-new', variant.id, '2026-08-11T12:00:00.000Z'),
      ],
      2,
      { [variant.id]: 'success' },
    );

    expect(cards.map((card) => card.resultItem?.assetId)).toEqual([
      'asset-new-1',
      'asset-old-1',
      'asset-old-2',
    ]);
  });
});

describe('imageSkillPlanVariantTitle', () => {
  it('restores an authored screen title for an existing generic free task', () => {
    expect(imageSkillPlanVariantTitle({
      ...variant,
      title: '\u4efb\u52a1 6',
      prompt: '**\u7b2c6\u5c4f | \u6750\u8d28\u4e0e\u5e95\u90e8\u7ed3\u6784**\n\u5c55\u793a\u4ea7\u54c1\u6750\u8d28\u548c\u9632\u6ed1\u7ed3\u6784\u3002',
    }, 5, true)).toBe('\u6750\u8d28\u4e0e\u5e95\u90e8\u7ed3\u6784');
  });

  it('preserves deliberate titles and non-free Skill titles', () => {
    expect(imageSkillPlanVariantTitle(variant, 0, true)).toBe('Product cover');
    expect(imageSkillPlanVariantTitle({
      ...variant,
      title: '\u4efb\u52a1 1',
      prompt: '\u7b2c1\u5c4f | Amazon\u7eaf\u767d\u4e3b\u56fe',
    }, 0, false)).toBe('\u4efb\u52a1 1');
  });
});

describe('canRegenerateImageSkillPlan', () => {
  it('keeps completed and failed tasks regeneratable while sibling tasks continue running', () => {
    expect(canRegenerateImageSkillPlan(true, 'success')).toBe(true);
    expect(canRegenerateImageSkillPlan(true, 'error')).toBe(true);
    expect(canRegenerateImageSkillPlan(true, undefined)).toBe(true);
  });

  it('only locks the task that is already queued or running', () => {
    expect(canRegenerateImageSkillPlan(true, 'queued')).toBe(false);
    expect(canRegenerateImageSkillPlan(true, 'running')).toBe(false);
    expect(canRegenerateImageSkillPlan(false, 'success')).toBe(false);
  });
});

describe('formatImageSkillGenerationDuration', () => {
  it('formats task timing when a failed card has no result item', () => {
    expect(formatImageSkillGenerationDuration({
      startedAt: '2026-08-20T10:00:00.000Z',
      endedAt: '2026-08-20T10:05:23.000Z',
    })).toBe('5 分 23 秒');
  });

  it('does not show a duration for an unfinished task', () => {
    expect(formatImageSkillGenerationDuration({
      startedAt: '2026-08-20T10:00:00.000Z',
    })).toBeUndefined();
  });
});

describe('shouldShowImageSkillPlanRegenerateAction', () => {
  it('keeps a retry action on failed secondary result cards', () => {
    expect(shouldShowImageSkillPlanRegenerateAction(false, 'error')).toBe(true);
    expect(shouldShowImageSkillPlanRegenerateAction(false, 'cancelled')).toBe(true);
  });

  it('keeps the normal action on the primary card only', () => {
    expect(shouldShowImageSkillPlanRegenerateAction(true, 'success')).toBe(true);
    expect(shouldShowImageSkillPlanRegenerateAction(false, 'success')).toBe(false);
  });
});

describe('imageSkillPlanEmptyStateCopy', () => {
  it('does not promise planning or auto-generation during re-confirmation', () => {
    const copy = imageSkillPlanEmptyStateCopy('running', true, 10, '屏');

    expect(copy.title).toBe('正在重新识别并准备确认问题');
    expect(copy.description).toContain('先在左侧回答');
    expect(copy.description).toContain('确认完成前不会整理方案或开始生图');
  });

  it('keeps the normal planning progress copy outside clarification', () => {
    expect(imageSkillPlanEmptyStateCopy('running', false, 10, '屏').title)
      .toBe('正在整理 10屏方案');
  });
});
