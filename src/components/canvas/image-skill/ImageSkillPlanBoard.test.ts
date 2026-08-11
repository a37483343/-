import { describe, expect, it } from 'vitest';
import type { CanvasGenerationHistoryItem, CanvasImageSkillPromptVariant } from '../../../types';
import {
  canRegenerateImageSkillPlan,
  imageSkillPlanDisplayCards,
  imageSkillPlanVariantTitle,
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
): CanvasGenerationHistoryItem {
  return {
    id,
    assetId: `asset-${id}`,
    providerLabel: 'Image provider',
    model: 'image-model',
    prompt: 'Create a product cover.',
    aspectRatio: '3:4',
    createdAt: '2026-08-09T12:00:00.000Z',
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

  it('does not mix previous batch images into the current four-image result grid', () => {
    const results = [
      historyItem('latest-1', 'batch-new'),
      historyItem('old-1', 'batch-old'),
      historyItem('old-2', 'batch-old'),
    ];

    const cards = imageSkillPlanDisplayCards([variant], results, 4, { [variant.id]: 'error' });

    expect(cards).toHaveLength(4);
    expect(cards.filter((card) => card.resultItem)).toHaveLength(1);
    expect(cards[0].resultItem?.assetId).toBe('asset-latest-1');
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
      historyItem('regenerated-page-1', 'batch-regenerate', variant.id),
      historyItem('original-page-1', 'batch-original', variant.id),
      historyItem('original-page-2', 'batch-original', secondVariant.id),
    ];

    const cards = imageSkillPlanDisplayCards(
      [variant, secondVariant],
      results,
      1,
      { [variant.id]: 'success', [secondVariant.id]: 'success' },
    );

    expect(cards).toHaveLength(2);
    expect(cards.map((card) => card.resultItem?.assetId)).toEqual([
      'asset-regenerated-page-1',
      'asset-original-page-2',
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
  it('keeps completed and failed tasks independently regeneratable', () => {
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
