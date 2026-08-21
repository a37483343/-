import { describe, expect, it } from 'vitest';
import { createDefaultImageSkillConfig } from '../../../canvas/imageSkills/imageSkillRegistry';
import type { CanvasImageSkillProductBatch } from '../../../types';
import {
  buildResumableImageSkillBatchTasks,
  isImageSkillReferenceRequestCurrent,
  mergeImageSkillVariantReferenceIds,
  normalizePersistedImageSkillIds,
  preserveCurrentOutputAssetIds,
  syncPersistedProductBatch,
  updateImageSkillPromptVariantGenerationState,
} from './ImageSkillWorkbench';

describe('ImageSkillWorkbench reference persistence', () => {
  it('keeps custom Skill favorites while their IndexedDB definitions are still hydrating', () => {
    expect(normalizePersistedImageSkillIds([
      'local-custom-skill',
      'prompt-diagnosis',
      'local-custom-skill',
      '',
      null,
    ], 50)).toEqual(['local-custom-skill', 'prompt-diagnosis']);
  });

  it('keeps every uploaded reference when the assistant writes back to an active product batch', () => {
    const createdAt = '2026-08-17T00:00:00.000Z';
    const batchDraft = {
      ...createDefaultImageSkillConfig('product-scene', ''),
      referenceSlots: { product: 'asset-a' },
    };
    const batch: CanvasImageSkillProductBatch = {
      id: 'product-batch-1',
      title: '当前产品',
      productAssetId: 'asset-a',
      referenceAssetIds: ['asset-a'],
      createdAt,
      updatedAt: createdAt,
      draft: batchDraft,
    };
    const currentDraft = {
      ...batchDraft,
      productBatches: [batch],
      activeProductBatchId: batch.id,
    };

    const uploadedDraft = syncPersistedProductBatch(
      currentDraft,
      ['asset-a', 'asset-b'],
    );
    const assistantDraft = syncPersistedProductBatch(
      {
        ...uploadedDraft,
        brief: '已上传新的参考图片',
      },
      ['asset-a', 'asset-b'],
    );

    expect(assistantDraft.productBatches?.find((item) => item.id === batch.id)?.referenceAssetIds)
      .toEqual(['asset-a', 'asset-b']);
    expect(assistantDraft.referenceSlots?.product).toBe('asset-a');
  });

  it('preserves the adopted output while a new generation version is appended', () => {
    expect(preserveCurrentOutputAssetIds(['asset-old'], ['asset-new-1', 'asset-new-2']))
      .toEqual(['asset-old']);
  });

  it('promotes the first generated assets when no output has been adopted yet', () => {
    expect(preserveCurrentOutputAssetIds(undefined, ['asset-new-1', 'asset-new-1', 'asset-new-2']))
      .toEqual(['asset-new-1', 'asset-new-2']);
  });

  it('keeps the product reference first and merges variant-specific references', () => {
    const draft = {
      ...createDefaultImageSkillConfig('product-scene', ''),
      referenceSlots: {
        product: 'product-main',
        style: 'style-main',
      },
    };

    expect(mergeImageSkillVariantReferenceIds(
      draft,
      ['product-main', 'style-main', 'scene-main'],
      ['scene-main', 'variant-extra'],
    )).toEqual([
      'product-main',
      'scene-main',
      'variant-extra',
      'style-main',
    ]);
  });

  it('rejects an assistant response after its reference image was removed', () => {
    expect(isImageSkillReferenceRequestCurrent(
      ['product-main', 'style-main'],
      ['style-main'],
    )).toBe(false);
    expect(isImageSkillReferenceRequestCurrent(
      ['style-main', 'product-main'],
      ['product-main', 'style-main'],
    )).toBe(true);
  });
});
