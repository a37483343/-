import type {
  CanvasGenerationHistoryItem,
  CanvasImageSkillConfig,
  CanvasImageSkillDraftSnapshot,
  CanvasImageSkillProductBatch,
  CanvasImageSkillPromptVariant,
} from '../../types';
import {
  createDefaultImageSkillConfig,
  getAvailableImageSkills,
  suggestImageSkillBrief,
  type ImageSkillDefinition,
} from './imageSkillRegistry';

export function imageSkillDraftContextKey(
  draft: Pick<CanvasImageSkillConfig, 'skillId' | 'skillVersion'>,
) {
  return `${draft.skillId}@${draft.skillVersion}`;
}

function cloneImageSkillDraft(draft: CanvasImageSkillConfig): CanvasImageSkillConfig {
  return {
    ...draft,
    referenceSlots: draft.referenceSlots ? { ...draft.referenceSlots } : undefined,
    quickRequirements: draft.quickRequirements ? [...draft.quickRequirements] : undefined,
    promptVariants: draft.promptVariants?.map((variant) => ({
      ...variant,
      referenceAssetIds: variant.referenceAssetIds ? [...variant.referenceAssetIds] : undefined,
      generationAssetIds: variant.generationAssetIds ? [...variant.generationAssetIds] : undefined,
    })),
  };
}

function imageSkillDraftSnapshot(config: CanvasImageSkillConfig) {
  const {
    productBatches: _productBatches,
    activeProductBatchId: _activeProductBatchId,
    ...snapshot
  } = cloneImageSkillDraft(config);
  return snapshot;
}

function uniqueAssetIds(...groups: Array<Array<string | undefined> | undefined>) {
  return Array.from(new Set(groups.flatMap((group) => group ?? []).filter((id): id is string => Boolean(id))));
}

function pruneAssetList(assetIds: string[] | undefined, allowedAssetIds: Set<string>) {
  const pruned = uniqueAssetIds(assetIds?.filter((assetId) => allowedAssetIds.has(assetId)));
  return pruned.length ? pruned : undefined;
}

function pruneReferenceSlots(
  slots: CanvasImageSkillConfig['referenceSlots'],
  allowedAssetIds: Set<string>,
) {
  if (!slots) return undefined;
  const nextSlots: NonNullable<CanvasImageSkillConfig['referenceSlots']> = {};
  (['product', 'style', 'scene'] as const).forEach((slot) => {
    const assetId = slots[slot];
    if (assetId && allowedAssetIds.has(assetId)) {
      nextSlots[slot] = assetId;
    }
  });
  return Object.keys(nextSlots).length ? nextSlots : undefined;
}

export function pruneImageSkillDraftReferences<T extends CanvasImageSkillConfig | CanvasImageSkillDraftSnapshot>(
  draft: T,
  referenceAssetIds: string[],
): T {
  const allowedAssetIds = new Set(uniqueAssetIds(referenceAssetIds));
  const referenceSlots = pruneReferenceSlots(draft.referenceSlots, allowedAssetIds);
  const promptVariants = draft.promptVariants?.map((variant) => {
    if (!variant.referenceAssetIds?.length) return variant;
    const nextReferenceAssetIds = pruneAssetList(variant.referenceAssetIds, allowedAssetIds);
    return {
      ...variant,
      referenceAssetIds: nextReferenceAssetIds,
    };
  });
  const conversation = draft.conversation
    ? {
        ...draft.conversation,
        messages: draft.conversation.messages.map((message) => {
          if (!message.assetIds?.length) return message;
          return {
            ...message,
            assetIds: pruneAssetList(message.assetIds, allowedAssetIds),
          };
        }),
      }
    : undefined;

  return {
    ...draft,
    referenceSlots,
    ...(promptVariants ? { promptVariants } : {}),
    ...(conversation ? { conversation } : {}),
  };
}

function recoveredBatchTitle(items: CanvasGenerationHistoryItem[], index: number) {
  const createdAt = items
    .map((item) => item.createdAt)
    .filter(Boolean)
    .sort()[0];
  if (!createdAt) return `已恢复产品 ${index + 1}`;
  const date = new Date(createdAt);
  if (Number.isNaN(date.getTime())) return `已恢复产品 ${index + 1}`;
  return `已恢复产品 · ${date.toLocaleDateString('zh-CN')}`;
}

function variantsChanged(
  left: CanvasImageSkillPromptVariant[] | undefined,
  right: CanvasImageSkillPromptVariant[] | undefined,
) {
  return JSON.stringify(left ?? []) !== JSON.stringify(right ?? []);
}

interface ImageSkillHistoryIdentity {
  id: string;
  version?: number;
  title?: string;
}

function imageSkillIdentityFromPrompt(prompt: string): ImageSkillHistoryIdentity | undefined {
  const marker = prompt.match(/\[ACTIVE SKILL[^\]]*\|\s*(.+?)\s+v(\d+)\]/i)
    ?? prompt.match(/\[\u8fd0\u8425\u751f\u56fe\u6280\u80fd\u539f\u6587\uff1a(.+?)\s+v(\d+)\]/i);
  if (!marker?.[1]) return undefined;
  const title = marker[1].trim();
  const version = Number(marker[2]);
  const skill = getAvailableImageSkills().find((item) => (
    item.title === title && (!Number.isFinite(version) || item.version === version)
  )) ?? getAvailableImageSkills().find((item) => item.title === title);
  return skill ? { id: skill.id, version: skill.version, title: skill.title } : undefined;
}

function imageSkillIdentityFromHistory(
  items: CanvasGenerationHistoryItem[],
): ImageSkillHistoryIdentity | undefined {
  for (let index = items.length - 1; index >= 0; index -= 1) {
    const item = items[index];
    if (item.imageSkillId?.trim()) {
      return {
        id: item.imageSkillId.trim(),
        ...(Number.isFinite(item.imageSkillVersion)
          ? { version: Math.max(1, Math.round(item.imageSkillVersion!)) }
          : {}),
        ...(item.imageSkillTitle?.trim() ? { title: item.imageSkillTitle.trim() } : {}),
      };
    }
    const inferred = imageSkillIdentityFromPrompt(item.prompt);
    if (inferred) return inferred;
  }
  return undefined;
}

function restoreDraftSkillIdentity(
  draft: CanvasImageSkillConfig,
  history: CanvasGenerationHistoryItem[],
) {
  const identity = imageSkillIdentityFromHistory(history);
  if (!identity || (
    identity.id === draft.skillId
    && (!identity.version || identity.version === draft.skillVersion)
  )) return draft;
  return {
    ...draft,
    skillId: identity.id,
    skillVersion: identity.version ?? draft.skillVersion,
    contextSignature: undefined,
  };
}

export function restoreActiveImageSkillProductBatchDraft(
  config: CanvasImageSkillConfig,
) {
  const activeBatch = config.productBatches?.find((batch) => (
    batch.id === config.activeProductBatchId
  ));
  const sanitizedConfig = activeBatch
    ? pruneImageSkillDraftReferences(config, activeBatch.referenceAssetIds)
    : config;
  if (activeBatch && (
    activeBatch.draft.skillId !== config.skillId
    || activeBatch.draft.skillVersion !== config.skillVersion
  )) {
    return restoreImageSkillProductBatchDraft(sanitizedConfig, activeBatch.id, []);
  }
  if (!activeBatch?.draft.promptVariants?.length || sanitizedConfig.promptVariants?.length) {
    return sanitizedConfig;
  }

  const batchDraft = pruneImageSkillDraftReferences(
    cloneImageSkillDraft(activeBatch.draft),
    activeBatch.referenceAssetIds,
  );
  return {
    ...sanitizedConfig,
    brief: sanitizedConfig.brief.trim() ? sanitizedConfig.brief : batchDraft.brief,
    referenceSlots: sanitizedConfig.referenceSlots ?? batchDraft.referenceSlots,
    quickRequirements: sanitizedConfig.quickRequirements ?? batchDraft.quickRequirements,
    conversation: sanitizedConfig.conversation ?? batchDraft.conversation,
    promptVariants: batchDraft.promptVariants,
    promptPlanSignature: sanitizedConfig.promptPlanSignature ?? batchDraft.promptPlanSignature,
    outputSpec: sanitizedConfig.outputSpec ?? batchDraft.outputSpec,
  };
}

export function restoreImageSkillProductBatchDraft(
  config: CanvasImageSkillConfig,
  batchId: string,
  history: CanvasGenerationHistoryItem[],
) {
  const target = config.productBatches?.find((batch) => batch.id === batchId);
  if (!target) return config;
  const batchHistory = history.filter((item) => item.productBatchId === batchId);
  const restoredDraft = pruneImageSkillDraftReferences(
    restoreDraftSkillIdentity(cloneImageSkillDraft(target.draft), batchHistory),
    target.referenceAssetIds,
  );
  const promptVariants = restoreImageSkillPromptVariantsFromHistory(
    restoredDraft.promptVariants,
    batchId,
    history,
  );
  return {
    ...restoredDraft,
    ...(promptVariants ? { promptVariants } : {}),
    productBatches: config.productBatches,
    activeProductBatchId: batchId,
  };
}

function mergeProductBatches(
  current: CanvasImageSkillProductBatch[] | undefined,
  cached: CanvasImageSkillProductBatch[] | undefined,
) {
  const merged = new Map<string, CanvasImageSkillProductBatch>();
  cached?.forEach((batch) => merged.set(batch.id, batch));
  current?.forEach((batch) => merged.set(batch.id, batch));
  return [...merged.values()];
}

function latestBatchForSkill(
  batches: CanvasImageSkillProductBatch[],
  skill: ImageSkillDefinition,
  preferredBatchId?: string,
) {
  const preferred = batches.find((batch) => (
    batch.id === preferredBatchId && batch.draft.skillId === skill.id
  ));
  if (preferred) return preferred;
  return batches
    .filter((batch) => batch.draft.skillId === skill.id)
    .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))[0];
}

export function prepareImageSkillDraftForSwitch({
  currentDraft,
  targetSkill,
  cachedDraft,
}: {
  currentDraft: CanvasImageSkillConfig;
  targetSkill: ImageSkillDefinition;
  cachedDraft?: CanvasImageSkillConfig;
}) {
  const productBatches = mergeProductBatches(
    currentDraft.productBatches,
    cachedDraft?.productBatches,
  );
  const cachedDraftMatchesSkill = cachedDraft?.skillId === targetSkill.id;
  const targetBatch = cachedDraftMatchesSkill
    ? productBatches.find((batch) => (
      batch.id === cachedDraft.activeProductBatchId
        && batch.draft.skillId === targetSkill.id
    ))
    : latestBatchForSkill(productBatches, targetSkill);
  const restoredDraft = cachedDraftMatchesSkill
    ? cloneImageSkillDraft(cachedDraft)
    : targetBatch
      ? cloneImageSkillDraft(targetBatch.draft)
      : createDefaultImageSkillConfig(targetSkill.id, '');
  const nextDraft: CanvasImageSkillConfig = {
    ...restoredDraft,
    productBatches,
    activeProductBatchId: targetBatch?.id,
  };

  if (!cachedDraft && !targetBatch) {
    nextDraft.brief = suggestImageSkillBrief(nextDraft);
  }
  return nextDraft;
}

export function restoreImageSkillPromptVariantsFromHistory(
  existing: CanvasImageSkillPromptVariant[] | undefined,
  productBatchId: string,
  history: CanvasGenerationHistoryItem[],
) {
  const restored = new Map<string, CanvasImageSkillPromptVariant>();
  existing?.forEach((variant) => restored.set(variant.id, {
    ...variant,
    generationAssetIds: variant.generationAssetIds ? [...variant.generationAssetIds] : undefined,
  }));

  history
    .filter((item) => item.productBatchId === productBatchId || !item.productBatchId)
    .forEach((item) => {
      const id = item.promptVariantId ?? item.id;
      const current = restored.get(id);
      const assetIds = item.status === 'success' && item.assetId
        ? [...new Set([...(current?.generationAssetIds ?? []), item.assetId])]
        : current?.generationAssetIds;
      restored.set(id, {
        id,
        title: item.promptVariantTitle?.trim() || current?.title || `方案 ${restored.size + 1}`,
        prompt: item.prompt || current?.prompt || '',
        selected: current?.selected ?? true,
        ...current,
        generationStatus: item.status === 'success' ? 'success' : 'error',
        generationBatchId: item.batchId ?? current?.generationBatchId,
        generationAssetIds: assetIds,
        generationError: item.error,
      });
    });

  return restored.size ? [...restored.values()] : existing;
}

/**
 * Repairs the persisted relationship between product workspaces, prompt cards and
 * generated assets. The image binary remains in IndexedDB; this metadata is the
 * index required to make those assets visible again after a reload.
 */
export function reconcileImageSkillProductHistory(
  config: CanvasImageSkillConfig,
  history: CanvasGenerationHistoryItem[],
) {
  const sourceBatches = config.productBatches?.map((batch) => {
    const referenceAssetIds = uniqueAssetIds(batch.referenceAssetIds);
    const productAssetId = batch.productAssetId && referenceAssetIds.includes(batch.productAssetId)
      ? batch.productAssetId
      : referenceAssetIds[0];
    return {
      ...batch,
      productAssetId,
      referenceAssetIds,
      draft: pruneImageSkillDraftReferences(imageSkillDraftSnapshot(batch.draft), referenceAssetIds),
    };
  }) ?? [];
  const historyBatchIds = Array.from(new Set(history
    .map((item) => item.productBatchId?.trim())
    .filter((id): id is string => Boolean(id))));
  const hasLegacyUnscopedHistory = history.some((item) => !item.productBatchId);
  const validExplicitActiveBatchId = sourceBatches.some((batch) => (
    batch.id === config.activeProductBatchId
  )) ? config.activeProductBatchId : undefined;
  // Legacy history can still be associated with the first persisted batch, but
  // it must not implicitly reactivate a workspace that was explicitly left pending.
  let activeProductBatchId = validExplicitActiveBatchId;
  const legacyHistoryBatchId = !activeProductBatchId && hasLegacyUnscopedHistory
    ? sourceBatches[0]?.id
    : undefined;
  if (!activeProductBatchId && !sourceBatches.length && history.length) {
    activeProductBatchId = historyBatchIds[0]
      ?? config.activeProductBatchId
      ?? 'product-batch-recovered-legacy';
  } else if (!activeProductBatchId && config.activeProductBatchId && sourceBatches.length) {
    activeProductBatchId = sourceBatches[0]?.id;
  }

  const historyAssociationBatchId = activeProductBatchId ?? legacyHistoryBatchId;
  const repairedHistory = history.map((item) => (
    item.productBatchId || !historyAssociationBatchId
      ? item
      : { ...item, productBatchId: historyAssociationBatchId }
  ));
  const knownBatchIds = new Set(sourceBatches.map((batch) => batch.id));
  const orphanBatchIds = Array.from(new Set(repairedHistory
    .map((item) => item.productBatchId)
    .filter((id): id is string => typeof id === 'string' && Boolean(id) && !knownBatchIds.has(id))));
  const baseDraft = imageSkillDraftSnapshot(config);
  const recoveredBatches = orphanBatchIds.map((batchId, index): CanvasImageSkillProductBatch => {
    const batchHistory = repairedHistory.filter((item) => item.productBatchId === batchId);
    const referenceAssetIds = uniqueAssetIds(...batchHistory.map((item) => item.referenceAssetIds));
    const createdAt = batchHistory.map((item) => item.createdAt).filter(Boolean).sort()[0]
      ?? new Date(0).toISOString();
    const updatedAt = batchHistory.map((item) => item.endedAt ?? item.createdAt).filter(Boolean).sort().at(-1)
      ?? createdAt;
    return {
      id: batchId,
      title: recoveredBatchTitle(batchHistory, sourceBatches.length + index),
      ...(referenceAssetIds[0] ? { productAssetId: referenceAssetIds[0] } : {}),
      referenceAssetIds,
      createdAt,
      updatedAt,
      draft: pruneImageSkillDraftReferences(
        restoreDraftSkillIdentity({
          ...baseDraft,
          brief: '',
          conversation: undefined,
          promptVariants: restoreImageSkillPromptVariantsFromHistory(undefined, batchId, repairedHistory),
        }, batchHistory),
        referenceAssetIds,
      ),
    };
  });
  const allBatches = [...sourceBatches, ...recoveredBatches].map((batch) => {
    const batchHistory = repairedHistory.filter((item) => item.productBatchId === batch.id);
    if (!batchHistory.length) return batch;
    const recoveredDraft = pruneImageSkillDraftReferences(
      restoreDraftSkillIdentity(batch.draft, batchHistory),
      batch.referenceAssetIds,
    );
    const promptVariants = restoreImageSkillPromptVariantsFromHistory(
      recoveredDraft.promptVariants,
      batch.id,
      repairedHistory,
    );
    // History stores the inputs used by each generation, but it is a snapshot,
    // not the current product state. A user may have removed those references
    // after generating, so never rehydrate them into an existing batch.
    const referenceAssetIds = batch.referenceAssetIds;
    const productAssetId = batch.productAssetId && referenceAssetIds.includes(batch.productAssetId)
      ? batch.productAssetId
      : referenceAssetIds[0];
    if (recoveredDraft === batch.draft
      && !variantsChanged(batch.draft.promptVariants, promptVariants)
      && referenceAssetIds.length === batch.referenceAssetIds.length) {
      return batch.productAssetId === productAssetId ? batch : { ...batch, productAssetId };
    }
    return {
      ...batch,
      productAssetId,
      referenceAssetIds,
      draft: {
        ...recoveredDraft,
        ...(promptVariants ? { promptVariants } : {}),
      },
    };
  });

  if (activeProductBatchId && !allBatches.some((batch) => batch.id === activeProductBatchId)) {
    activeProductBatchId = allBatches[0]?.id;
  }
  const activeBatch = allBatches.find((batch) => batch.id === activeProductBatchId);
  const { activeProductBatchId: _activeProductBatchId, referenceSlots: _referenceSlots, ...configWithoutActiveBatch } = config;
  const repairedReferenceSlots = activeBatch
    ? pruneReferenceSlots(config.referenceSlots, new Set(activeBatch.referenceAssetIds))
    : config.referenceSlots;
  let repairedConfig: CanvasImageSkillConfig = {
    ...configWithoutActiveBatch,
    ...(repairedReferenceSlots ? { referenceSlots: repairedReferenceSlots } : {}),
    ...(allBatches.length ? { productBatches: allBatches } : {}),
    ...(activeProductBatchId ? { activeProductBatchId } : {}),
  };
  if (activeBatch) {
    const promptVariants = restoreImageSkillPromptVariantsFromHistory(
      repairedConfig.promptVariants ?? activeBatch.draft.promptVariants,
      activeBatch.id,
      repairedHistory,
    );
    repairedConfig = {
      ...repairedConfig,
      ...(promptVariants ? { promptVariants } : {}),
      productBatches: allBatches.map((batch) => (
        batch.id === activeBatch.id && variantsChanged(batch.draft.promptVariants, promptVariants)
          ? { ...batch, draft: { ...batch.draft, promptVariants } }
          : batch
      )),
    };
  }

  return {
    config: repairedConfig,
    history: repairedHistory,
    changed: JSON.stringify(repairedConfig) !== JSON.stringify(config)
      || repairedHistory.some((item, index) => item !== history[index]),
  };
}
