import { describe, expect, it } from 'vitest';
import {
  createDefaultImageSkillConfig,
  resolveImageSkill,
} from '../../../canvas/imageSkills/imageSkillRegistry';
import type { CanvasNodeData } from '../../../types';
import {
  buildResumableImageSkillBatchTasks,
  updateImageSkillPromptVariantGenerationState,
} from './ImageSkillWorkbench';

function createResumeFixture() {
  const draft = {
    ...createDefaultImageSkillConfig('product-scene', ''),
    referenceSlots: { product: 'product-main', style: 'style-main' },
    promptVariants: [{
      id: 'variant-1',
      title: '方案 1',
      prompt: 'Generate the product image.',
      selected: true,
      generationStatus: 'running' as const,
      generationBatchId: 'batch-1',
      referenceAssetIds: ['style-main'],
    }],
  };
  const generationConfig = {
    mode: 'image' as const,
    providerId: 'provider',
    model: 'model',
    aspectRatio: '1:1' as const,
    imageSize: '1K' as const,
    strength: 85,
    count: 1,
    imageSkill: draft,
  };
  return { draft, generationConfig };
}

describe('image skill refresh recovery', () => {
  it('rebuilds queued work with the saved product reference first', () => {
    const { draft, generationConfig } = createResumeFixture();
    const tasks = buildResumableImageSkillBatchTasks({
      node: {
        id: 'node-1',
        type: 'model-call',
        title: '运营生图任务',
        prompt: '',
        position: { x: 0, y: 0 },
        size: { width: 620, height: 430 },
        status: 'running',
        generationConfig,
        createdAt: '2026-08-20T00:00:00.000Z',
        updatedAt: '2026-08-20T00:00:00.000Z',
      } as CanvasNodeData,
      draft,
      generationConfig,
      selectedSkill: resolveImageSkill(draft.skillId),
      referenceAssetIds: ['product-main', 'style-main'],
    });

    expect(tasks).toHaveLength(1);
    expect(tasks[0].batchId).toBe('batch-1');
    expect(tasks[0].generationConfig.referenceAssetOrder).toEqual(['product-main', 'style-main']);
  });

  it('does not resume a variant already present in persisted success history', () => {
    const { draft, generationConfig } = createResumeFixture();
    const tasks = buildResumableImageSkillBatchTasks({
      node: {
        id: 'node-1',
        generationHistory: [{
          id: 'history-1',
          assetId: 'asset-1',
          batchId: 'batch-1',
          promptVariantId: 'variant-1',
          providerLabel: 'Provider',
          model: 'model',
          prompt: draft.promptVariants[0].prompt,
          aspectRatio: '1:1',
          createdAt: '2026-08-20T00:00:00.000Z',
          status: 'success',
        }],
      } as CanvasNodeData,
      draft,
      generationConfig,
      selectedSkill: resolveImageSkill(draft.skillId),
      referenceAssetIds: [],
    });

    expect(tasks).toEqual([]);
  });

  it('persists a success state into both the active draft and product batch', () => {
    const { draft } = createResumeFixture();
    const next = updateImageSkillPromptVariantGenerationState(
      {
        ...draft,
        activeProductBatchId: 'batch-1',
        productBatches: [{
          id: 'batch-1',
          title: '当前产品',
          referenceAssetIds: ['product-main'],
          createdAt: '2026-08-20T00:00:00.000Z',
          updatedAt: '2026-08-20T00:00:00.000Z',
          draft: { ...draft, promptVariants: draft.promptVariants?.map((item) => ({ ...item })) },
        }],
      },
      { batchId: 'batch-1', variantId: 'variant-1' },
      'success',
      ['asset-result'],
    );

    expect(next.promptVariants?.[0]).toMatchObject({
      generationStatus: 'success',
      generationBatchId: 'batch-1',
      generationAssetIds: ['asset-result'],
    });
    expect(next.productBatches?.[0].draft.promptVariants?.[0].generationStatus).toBe('success');
  });
});
