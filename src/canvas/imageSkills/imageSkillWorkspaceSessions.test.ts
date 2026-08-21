import { describe, expect, it } from 'vitest';
import type {
  CanvasGenerationHistoryItem,
  CanvasImageSkillConfig,
  CanvasImageSkillProductBatch,
} from '../../types';
import { normalizeCanvasImageSkillConfig, resolveImageSkill } from './imageSkillRegistry';
import {
  prepareImageSkillDraftForSwitch,
  reconcileImageSkillProductHistory,
  restoreActiveImageSkillProductBatchDraft,
  restoreImageSkillProductBatchDraft,
  restoreImageSkillPromptVariantsFromHistory,
} from './imageSkillWorkspaceSessions';

function draft(skillId: string, promptTitle: string): CanvasImageSkillConfig {
  const skill = resolveImageSkill(skillId);
  return {
    skillId,
    skillVersion: skill.version,
    platform: skill.defaultPlatform,
    stylePreset: 'none',
    brief: promptTitle,
    promptVariants: [{
      id: `${skillId}-variant`,
      title: promptTitle,
      prompt: `${promptTitle} prompt`,
      selected: true,
    }],
  };
}

function batch(id: string, value: CanvasImageSkillConfig, updatedAt: string): CanvasImageSkillProductBatch {
  const { productBatches: _productBatches, activeProductBatchId: _activeProductBatchId, ...snapshot } = value;
  return {
    id,
    title: value.brief,
    referenceAssetIds: [],
    createdAt: updatedAt,
    updatedAt,
    draft: snapshot,
  };
}

describe('image Skill workspace sessions', () => {
  it('keeps the previous Skill batches when opening a new Skill', () => {
    const firstDraft = draft('prompt-diagnosis', 'Prompt diagnosis');
    const firstBatch = batch('product-a', firstDraft, '2026-08-14T10:00:00.000Z');
    const currentDraft = {
      ...firstDraft,
      productBatches: [firstBatch],
      activeProductBatchId: firstBatch.id,
    };

    const nextDraft = prepareImageSkillDraftForSwitch({
      currentDraft,
      targetSkill: resolveImageSkill('free-generate'),
    });

    expect(nextDraft.skillId).toBe('free-generate');
    expect(nextDraft.activeProductBatchId).toBeUndefined();
    expect(nextDraft.productBatches?.map((item) => item.id)).toEqual(['product-a']);
  });

  it('restores an uncommitted cached Skill draft without activating an older batch', () => {
    const savedDraft = draft('free-generate', 'Generated product');
    const savedBatch = batch('product-a', savedDraft, '2026-08-14T10:00:00.000Z');
    const currentDraft = {
      ...draft('prompt-diagnosis', 'Current diagnosis'),
      productBatches: [savedBatch],
    };
    const cachedDraft = {
      ...draft('free-generate', 'Pending free generation draft'),
      productBatches: [savedBatch],
      activeProductBatchId: undefined,
    };

    const restored = prepareImageSkillDraftForSwitch({
      currentDraft,
      targetSkill: resolveImageSkill('free-generate'),
      cachedDraft,
    });

    expect(restored.activeProductBatchId).toBeUndefined();
    expect(restored.brief).toBe('Pending free generation draft');
    expect(restored.productBatches?.map((item) => item.id)).toEqual(['product-a']);
  });

  it('restores the matching persisted Skill batch after switching back', () => {
    const firstDraft = draft('prompt-diagnosis', 'Saved diagnosis plan');
    const secondDraft = draft('free-generate', 'Free generation plan');
    const firstBatch = batch('product-a', firstDraft, '2026-08-14T10:00:00.000Z');
    const secondBatch = batch('product-b', secondDraft, '2026-08-14T10:01:00.000Z');
    const currentDraft = {
      ...secondDraft,
      productBatches: [firstBatch, secondBatch],
      activeProductBatchId: secondBatch.id,
    };

    const restored = prepareImageSkillDraftForSwitch({
      currentDraft,
      targetSkill: resolveImageSkill('prompt-diagnosis'),
    });

    expect(restored.activeProductBatchId).toBe('product-a');
    expect(restored.promptVariants?.[0]?.title).toBe('Saved diagnosis plan');
    expect(restored.productBatches).toHaveLength(2);
  });

  it('restores a missing active plan from the persisted product batch snapshot', () => {
    const savedDraft = draft('free-generate', 'Saved product plan');
    const savedBatch = batch('product-a', savedDraft, '2026-08-14T10:00:00.000Z');
    const restored = restoreActiveImageSkillProductBatchDraft({
      ...savedDraft,
      promptVariants: undefined,
      productBatches: [savedBatch],
      activeProductBatchId: savedBatch.id,
    });

    expect(restored.promptVariants?.[0]?.title).toBe('Saved product plan');
    expect(restored.productBatches).toHaveLength(1);
  });

  it('restores the active product Skill instead of keeping an unrelated top-level Skill', () => {
    const productDraft = draft('free-generate', 'Saved product plan');
    const savedBatch = batch('product-a', productDraft, '2026-08-14T10:00:00.000Z');

    const restored = restoreActiveImageSkillProductBatchDraft({
      ...draft('prompt-diagnosis', 'Unrelated workspace'),
      productBatches: [savedBatch],
      activeProductBatchId: savedBatch.id,
    });

    expect(restored.skillId).toBe('free-generate');
    expect(restored.promptVariants?.[0]?.title).toBe('Saved product plan');
  });

  it('uses archived Skill metadata when a recovered product is opened', () => {
    const config = draft('prompt-diagnosis', 'Current workspace');
    config.promptVariants = undefined;
    const history = [{
      id: 'history-custom-skill',
      prompt: 'Generated prompt',
      promptVariantId: 'variant-custom',
      promptVariantTitle: 'Custom page',
      productBatchId: 'product-custom',
      imageSkillId: 'local-custom-skill',
      imageSkillVersion: 7,
      imageSkillTitle: 'Custom Skill',
      status: 'success',
      assetId: 'asset-custom',
      createdAt: '2026-08-14T10:02:00.000Z',
    }] as CanvasGenerationHistoryItem[];

    const repaired = reconcileImageSkillProductHistory(config, history);
    const restored = restoreImageSkillProductBatchDraft(
      repaired.config,
      'product-custom',
      repaired.history,
    );

    expect(restored.skillId).toBe('local-custom-skill');
    expect(restored.skillVersion).toBe(7);
    expect(restored.activeProductBatchId).toBe('product-custom');
  });

  it('infers the Skill from legacy execution prompts without metadata', () => {
    const legacySkill = resolveImageSkill('product-scene');
    const config = draft('prompt-diagnosis', 'Current workspace');
    config.promptVariants = undefined;
    const history = [{
      id: 'history-legacy-skill',
      prompt: `[ACTIVE SKILL - VERBATIM | ${legacySkill.title} v${legacySkill.version}]`,
      productBatchId: 'product-legacy-skill',
      status: 'success',
      assetId: 'asset-legacy-skill',
      createdAt: '2026-08-14T10:02:00.000Z',
    }] as CanvasGenerationHistoryItem[];

    const repaired = reconcileImageSkillProductHistory(config, history);

    expect(repaired.config.productBatches?.[0]?.draft.skillId).toBe(legacySkill.id);
  });

  it('keeps every product batch through a Skill round trip', () => {
    const firstDraft = draft('prompt-diagnosis', 'Product A');
    const secondDraft = draft('free-generate', 'Product B');
    const thirdDraft = draft('free-generate', 'Product C');
    const batches = [
      batch('product-a', firstDraft, '2026-08-14T10:00:00.000Z'),
      batch('product-b', secondDraft, '2026-08-14T10:01:00.000Z'),
      batch('product-c', thirdDraft, '2026-08-14T10:02:00.000Z'),
    ];
    const currentDraft = {
      ...thirdDraft,
      productBatches: batches,
      activeProductBatchId: 'product-c',
    };

    const switched = prepareImageSkillDraftForSwitch({
      currentDraft,
      targetSkill: resolveImageSkill('prompt-diagnosis'),
    });
    const returned = prepareImageSkillDraftForSwitch({
      currentDraft: switched,
      targetSkill: resolveImageSkill('free-generate'),
    });

    expect(returned.productBatches?.map((item) => item.id)).toEqual([
      'product-a',
      'product-b',
      'product-c',
    ]);
    expect(returned.promptVariants?.[0]?.title).toBe('Product C');
  });

  it('merges completed history into a queued prompt after remount', () => {
    const history = [{
      id: 'history-1',
      prompt: 'Generated prompt',
      promptVariantId: 'variant-1',
      promptVariantTitle: 'Page 1',
      productBatchId: 'product-a',
      batchId: 'batch-1',
      status: 'success',
      assetId: 'asset-1',
      createdAt: '2026-08-14T10:02:00.000Z',
    }] as CanvasGenerationHistoryItem[];

    const restored = restoreImageSkillPromptVariantsFromHistory([{
      id: 'variant-1',
      title: 'Page 1',
      prompt: 'Generated prompt',
      selected: true,
      generationStatus: 'queued',
    }], 'product-a', history);

    expect(restored?.[0]?.generationStatus).toBe('success');
    expect(restored?.[0]?.generationAssetIds).toEqual(['asset-1']);
    expect(restored?.[0]?.generationBatchId).toBe('batch-1');
  });

  it('keeps in-flight variant state while normalizing persisted product batches', () => {
    const persisted = draft('free-generate', 'Queued plan');
    persisted.promptVariants![0] = {
      ...persisted.promptVariants![0],
      generationStatus: 'queued',
      generationBatchId: 'batch-queued',
    };

    const normalized = normalizeCanvasImageSkillConfig(persisted);

    expect(normalized?.promptVariants?.[0]?.generationStatus).toBe('queued');
    expect(normalized?.promptVariants?.[0]?.generationBatchId).toBe('batch-queued');
  });

  it('recovers an orphaned generated result as a visible product batch', () => {
    const config = draft('free-generate', 'Current plan');
    config.promptVariants = undefined;
    const history = [{
      id: 'history-orphan',
      prompt: 'Recovered image prompt',
      promptVariantId: 'variant-orphan',
      promptVariantTitle: 'Recovered page',
      productBatchId: 'product-orphan',
      batchId: 'generation-orphan',
      status: 'success',
      assetId: 'asset-orphan',
      referenceAssetIds: ['product-reference'],
      createdAt: '2026-08-14T10:02:00.000Z',
    }] as CanvasGenerationHistoryItem[];

    const repaired = reconcileImageSkillProductHistory(config, history);

    expect(repaired.config.activeProductBatchId).toBe('product-orphan');
    expect(repaired.config.productBatches?.[0]).toMatchObject({
      id: 'product-orphan',
      productAssetId: 'product-reference',
      referenceAssetIds: ['product-reference'],
    });
    expect(repaired.config.promptVariants?.[0]).toMatchObject({
      id: 'variant-orphan',
      title: 'Recovered page',
      generationAssetIds: ['asset-orphan'],
    });
  });

  it('assigns legacy history without a product id to the active product batch', () => {
    const savedDraft = draft('free-generate', 'Saved product');
    const savedBatch = batch('product-a', savedDraft, '2026-08-14T10:00:00.000Z');
    const config = {
      ...savedDraft,
      productBatches: [savedBatch],
      activeProductBatchId: savedBatch.id,
    };
    const history = [{
      id: 'history-legacy',
      prompt: 'Legacy prompt',
      promptVariantId: 'legacy-variant',
      promptVariantTitle: 'Legacy page',
      status: 'success',
      assetId: 'legacy-asset',
      createdAt: '2026-08-14T10:02:00.000Z',
    }] as CanvasGenerationHistoryItem[];

    const repaired = reconcileImageSkillProductHistory(config, history);

    expect(repaired.history[0]?.productBatchId).toBe('product-a');
    expect(repaired.config.productBatches?.[0]?.draft.promptVariants).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: 'legacy-variant' })]),
    );
  });

  it('keeps a pending workspace inactive when legacy history has no product id', () => {
    const savedDraft = draft('free-generate', 'Saved product');
    const savedBatch = batch('product-a', savedDraft, '2026-08-14T10:00:00.000Z');
    const config = {
      ...draft('free-generate', 'Pending product'),
      productBatches: [savedBatch],
      activeProductBatchId: undefined,
    };
    const history = [{
      id: 'history-legacy-pending',
      prompt: 'Legacy prompt',
      promptVariantId: 'legacy-pending-variant',
      promptVariantTitle: 'Legacy page',
      status: 'success',
      assetId: 'legacy-asset',
      createdAt: '2026-08-14T10:02:00.000Z',
    }] as CanvasGenerationHistoryItem[];

    const repaired = reconcileImageSkillProductHistory(config, history);

    expect(repaired.config.activeProductBatchId).toBeUndefined();
    expect(repaired.history[0]?.productBatchId).toBe('product-a');
    expect(repaired.config.brief).toBe('Pending product');
  });

  it('does not rehydrate removed references from historical generation snapshots', () => {
    const currentDraft = draft('product-detail', 'Current product');
    const savedBatch = {
      ...batch('product-a', currentDraft, '2026-08-14T10:00:00.000Z'),
      referenceAssetIds: [],
      draft: {
        ...currentDraft,
        referenceSlots: undefined,
      },
    };
    const config = {
      ...currentDraft,
      referenceSlots: undefined,
      productBatches: [savedBatch],
      activeProductBatchId: savedBatch.id,
    };
    const history = [{
      id: 'history-removed-reference',
      prompt: 'Generated before reference removal',
      productBatchId: savedBatch.id,
      status: 'success',
      assetId: 'asset-result',
      referenceAssetIds: ['asset-removed'],
      createdAt: '2026-08-14T10:02:00.000Z',
    }] as CanvasGenerationHistoryItem[];

    const repaired = reconcileImageSkillProductHistory(config, history);

    expect(repaired.config.productBatches?.[0]?.referenceAssetIds).toEqual([]);
    expect(repaired.config.productBatches?.[0]?.productAssetId).toBeUndefined();
    expect(repaired.config.productBatches?.[0]?.draft.referenceSlots).toBeUndefined();
    expect(repaired.config.activeProductBatchId).toBe(savedBatch.id);
  });

  it('does not restore a removed product reference from a stale batch cover or draft snapshot', () => {
    const currentDraft = draft('product-detail', 'Current product');
    currentDraft.referenceSlots = { product: 'asset-removed' };
    const savedBatch = {
      ...batch('product-a', currentDraft, '2026-08-14T10:00:00.000Z'),
      productAssetId: 'asset-removed',
      referenceAssetIds: [],
      draft: {
        ...currentDraft,
        referenceSlots: { product: 'asset-removed' },
      },
    };
    const config = {
      ...currentDraft,
      promptVariants: undefined,
      productBatches: [savedBatch],
      activeProductBatchId: savedBatch.id,
    };

    const repaired = reconcileImageSkillProductHistory(config, []);
    const restored = restoreActiveImageSkillProductBatchDraft(repaired.config);

    expect(repaired.config.referenceSlots).toBeUndefined();
    expect(repaired.config.productBatches?.[0]?.productAssetId).toBeUndefined();
    expect(repaired.config.productBatches?.[0]?.referenceAssetIds).toEqual([]);
    expect(repaired.config.productBatches?.[0]?.draft.referenceSlots).toBeUndefined();
    expect(restored.referenceSlots).toBeUndefined();
  });

  it('preserves a pending draft when all older history already belongs to a batch', () => {
    const savedDraft = draft('free-generate', 'Generated product');
    const savedBatch = batch('product-a', savedDraft, '2026-08-14T10:00:00.000Z');
    const config = {
      ...draft('prompt-diagnosis', 'Pending diagnosis'),
      productBatches: [savedBatch],
      activeProductBatchId: undefined,
    };
    const history = [{
      id: 'history-scoped',
      prompt: 'Generated prompt',
      productBatchId: 'product-a',
      status: 'success',
      assetId: 'asset-a',
      createdAt: '2026-08-14T10:02:00.000Z',
    }] as CanvasGenerationHistoryItem[];

    const repaired = reconcileImageSkillProductHistory(config, history);

    expect(repaired.config.activeProductBatchId).toBeUndefined();
    expect(repaired.config.brief).toBe('Pending diagnosis');
    expect(repaired.config.productBatches?.map((item) => item.id)).toEqual(['product-a']);
  });

  it('does not discard older product batches during persisted config normalization', () => {
    const savedDraft = draft('free-generate', 'Saved product');
    const productBatches = Array.from({ length: 25 }, (_, index) => (
      batch(`product-${index}`, savedDraft, `2026-08-14T10:${String(index).padStart(2, '0')}:00.000Z`)
    ));

    const normalized = normalizeCanvasImageSkillConfig({
      ...savedDraft,
      productBatches,
      activeProductBatchId: 'product-24',
    });

    expect(normalized?.productBatches).toHaveLength(25);
    expect(normalized?.activeProductBatchId).toBe('product-24');
  });
});
