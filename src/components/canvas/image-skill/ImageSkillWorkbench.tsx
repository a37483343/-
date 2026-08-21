import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from 'react';
import { Download, LoaderCircle, Trash2 } from 'lucide-react';
import {
  DEFAULT_PINNED_IMAGE_SKILL_IDS,
  FREE_GENERATE_IMAGE_SKILL,
  createDefaultImageSkillConfig,
  imageSkillContextSignature,
  normalizeCanvasImageSkillConfig,
  normalizeImageSkillPlatform,
  resolveImageSkill,
  useAvailableImageSkills,
  type ImageSkillDefinition,
} from '../../../canvas/imageSkills/imageSkillRegistry';
import {
  imageSkillDraftContextKey,
  pruneImageSkillDraftReferences,
  prepareImageSkillDraftForSwitch,
  reconcileImageSkillProductHistory,
  restoreActiveImageSkillProductBatchDraft,
  restoreImageSkillProductBatchDraft,
  restoreImageSkillPromptVariantsFromHistory,
} from '../../../canvas/imageSkills/imageSkillWorkspaceSessions';
import { MAX_IMAGE_GENERATION_COUNT } from '../../../canvas/imageGenerationLimits';
import { estimateImageGenerationCredits } from '../../../canvas/imageGenerationCredits';
import {
  buildImageSkillAssistantRequest,
  createFreePromptVariants,
  filterImageSkillQuickReplyGroupsBySkill,
  isImageSkillContinuationConfirmation,
  isImageSkillVisibleFactsContinuationRequest,
  parseImageSkillAssistantResponse,
} from '../../../canvas/imageSkills/imageSkillPromptVariants';
import {
  hasCurrentImageSkillRecognition,
  hasSuccessfulImageSkillVisionExchange,
  humanizeImageSkillAssistantFailure,
  IMAGE_SKILL_REFRESH_ACTION,
  type ImageSkillAssistantAction,
  imageSkillPlanningActionLabel,
  imageSkillReferenceSignature,
  isGenericImageSkillConfirmationField,
  isImageSkillPlanningStartRequest,
  isImageSkillRecognitionRetryRequest,
  isImageSkillRefreshAction,
  protectImageSkillConversationPhase,
  resolveImageSkillConversationPhase,
  shouldAutoGenerateImageSkillPlan,
  shouldOfferImageSkillPlanningAction,
  shouldSendImageSkillReferenceImages,
  stripTransientImageSkillAssistantCommands,
} from '../../../canvas/imageSkills/imageSkillConversationFlow';
import {
  inferImageSkillSequenceSpec,
  MAX_IMAGE_SKILL_PLAN_COUNT,
  resolveImageSkillRefreshOutputSpec,
  resolveImageSkillOutputSpec,
} from '../../../canvas/imageSkills/imageSkillOutputSpec';
import {
  buildImageSkillExecutionPrompt,
  imageSkillPlanSignature,
  validateImageSkillExecutionPlan,
} from '../../../canvas/imageSkills/imageSkillExecutionContract';
import { validateImageSkillProviderCapabilities } from '../../../canvas/imageSkills/imageSkillProviderCapabilities';
import {
  REFERENCE_PRODUCT_IDENTITY_RULE,
  anchorImageSkillVariantsToReference,
  imageSkillVariantsMatchReferenceFindings,
} from '../../../canvas/imageSkills/imageSkillExecutionSpec';
import {
  imageSkillBriefMigrationNotice,
  migrateLegacyImageSkillBrief,
} from '../../../canvas/imageSkills/imageSkillLegacyMigration';
import { isNodeRunning } from '../../../canvas/features/execution/nodeRunState';
import { useManagedTextProviderRuntime } from '../../../providers';
import { useBusinessAuth } from '../../../features/business/BusinessAuthContext';
import { type ProviderConfig } from '../../../services/llm';
import { callLLMWithProviderFallback } from '../../../services/llm/providerFallback';
import { managedAiPointsForModel } from '../../../services/managedAiPricing';
import { resolveImageProviderTargetDimensions } from '../../../services/imageTargetDimensions';
import type {
  CanvasGenerationHistoryItem,
  CanvasImageSkillConfig,
  CanvasImageSkillConversation,
  CanvasImageSkillConversationMessage,
  CanvasImageSkillProductBatch,
  CanvasImageSkillPromptVariant,
  CanvasNodeData,
  ImageProviderConfig,
} from '../../../types';
import {
  isImageSkillPromptTaskActive,
  runImageSkillPromptBatch,
  stopImageSkillPromptTask,
  type ImageSkillBatchTask,
  type ImageSkillBatchTaskState,
} from '../../../features/image-operations/imageSkillBatchRunner';
import { releaseImageOperationResultAssets } from '../../../features/image-operations/imageOperationsResultAssetCleanup';
import {
  createAssetId,
  ensureImageAssetPreview,
  getImageAsset,
  fileToDataUrl,
  saveImageAsset,
} from '../../../utils/assetRepository';
import { downloadImagePreviewTargetZip, type ImagePreviewDownloadTarget } from '../../../canvas/features/image-preview/imagePreviewBatchDownload';
import {
  readSessionStorage,
  readStorage,
  writeSessionStorage,
  writeStorage,
} from '../../../utils/storage';
import { useToastStore } from '../../../store/toastStore';
import { ImageSkillHistoryDrawer } from './ImageSkillHistoryDrawer';
import { normalizeImageSkillGenerationConcurrency } from './imageSkillGenerationConcurrency';
import { ImageSkillReferenceSlots } from './ImageSkillReferenceSlots';
import {
  ImageSkillPromptComposer,
  type ImageSkillPlanMode,
} from './ImageSkillPromptComposer';
import { ImageSkillPlanBoard } from './ImageSkillPlanBoard';
import { ImageSkillNavigation } from './ImageSkillNavigation';
import { ImageSkillGenerationSettings } from './ImageSkillGenerationSettings';
import { ImageSkillImageModelPicker } from './ImageSkillImageModelPicker';
import { canonicalImageModel } from '../nodes/shared/providerModelOptions';
import {
  ImageSkillCommandPalette,
  type ImageSkillDraftImpact,
} from './ImageSkillCommandPalette';
import {
  ImageSkillOperationsFooter,
  ImageSkillOperationsHeader,
} from './ImageSkillOperationsChrome';
import { useComputeCreditWallet } from './useComputeCreditWallet';
import {
  ImageSkillProductBatchSection,
  type ImageSkillProductBatchSummary,
} from './ImageSkillProductBatchSection';
import {
  createImageSkillResultCleanupPlan,
  imageSkillAllDownloadTargets,
  type ImageSkillResultCleanupScope,
} from './imageSkillResultCleanup';

const PINNED_SKILLS_STORAGE_KEY = 'canvas-image-skill-pins-v1';
const RECENT_SKILLS_STORAGE_KEY = 'canvas-image-skill-recent-v1';
const MAX_PINNED_SKILLS = 50;
const MAX_RECENT_SKILLS = 8;
const MAX_REFERENCE_ASSET_COUNT = 6;
const IMAGE_SKILL_REFRESH_ACTION_REQUEST = '请保留当前素材识别结果、对话中已经确认的答案、业务要求和输出规格，基于这些已确认信息重新整理一套完整且差异明确的新版可执行方案。不要重复询问已经确认的问题；除非确实缺少新的必填业务信息，否则请直接返回完整方案。新版方案完成前不要清空或覆盖当前旧方案，也不要自动开始生图。';
const IMAGE_SKILL_GENERATION_UNAVAILABLE_MESSAGE = '方案已整理完成，但当前生图模型或参数不可用，请检查生成设置。';

export function normalizePersistedImageSkillIds(value: unknown, maxCount: number) {
  if (!Array.isArray(value)) return [];
  return Array.from(new Set(value.flatMap((item) => (
    typeof item === 'string' && item.trim() ? [item.trim()] : []
  )))).slice(0, maxCount);
}

function readPersistedImageSkillIds(key: string, fallback: string[], maxCount: number) {
  const sessionValue = readSessionStorage<unknown | undefined>(key, undefined);
  const persistentValue = readStorage<unknown | undefined>(key, undefined);
  return normalizePersistedImageSkillIds(sessionValue ?? persistentValue ?? fallback, maxCount);
}

function writePersistedImageSkillIds(key: string, value: string[]) {
  writeSessionStorage(key, value);
  writeStorage(key, value);
}

type MobilePane = 'task' | 'results';

interface ImageSkillWorkbenchProps {
  node: CanvasNodeData;
  imageProviders: ImageProviderConfig[];
  referenceAssetIds: string[];
  onClose: () => void;
  closeLabel?: string;
  onOpenWorkspace?: () => void;
  onOpenVideoOperations?: () => void;
  onOpenPromptDiagnostic?: (seedPrompt?: string) => void;
  onPatchNode: (id: string, patch: Partial<CanvasNodeData>) => void;
  onPersistState?: () => void;
  historyRecoveryReady?: boolean;
  onArchiveHistory?: (history: CanvasGenerationHistoryItem[]) => Promise<void>;
  onReplaceHistoryArchive?: (history: CanvasGenerationHistoryItem[]) => Promise<void>;
  onRunNode: (id: string) => void | Promise<unknown>;
  onSetHistoryOutput: (item: CanvasGenerationHistoryItem) => void;
  onCreateNodeFromHistory: (item: CanvasGenerationHistoryItem) => void;
  onCreateBranchFromHistory: (item: CanvasGenerationHistoryItem) => void;
  onOpenImageEdit?: (item: CanvasGenerationHistoryItem) => void;
  onDownloadImage: (assetId: string, title: string) => void;
  onOpenImagePreview: (assetId: string, title: string) => void;
  onOpenApiSettings?: () => void;
  onOpenAccount?: () => void;
}

interface ImageSkillQueuedTask {
  id: string;
  prompt: string;
  draft: CanvasImageSkillConfig;
  generationConfig: NonNullable<CanvasNodeData['generationConfig']>;
  planningProviderLabel?: string;
  planningModel?: string;
  imageSkillTitle?: string;
  count: number;
}

interface ResumableImageSkillBatchTaskOptions {
  node: CanvasNodeData;
  draft: CanvasImageSkillConfig;
  generationConfig: NonNullable<CanvasNodeData['generationConfig']>;
  selectedSkill: ImageSkillDefinition;
  referenceAssetIds: string[];
}

/** Rebuilds client-side generation work that was persisted before a reload. */
export function buildResumableImageSkillBatchTasks({
  node,
  draft,
  generationConfig,
  selectedSkill,
  referenceAssetIds,
}: ResumableImageSkillBatchTaskOptions): ImageSkillBatchTask[] {
  const history = node.generationHistory ?? [];
  const completed = new Set(history
    .filter((item) => item.status === 'success' && item.promptVariantId)
    .map((item) => `${item.batchId ?? ''}:${item.promptVariantId}`));
  const generationCount = resolveImageSkillOutputSpec(selectedSkill, draft).mode === 'sequence'
    ? 1
    : Math.min(MAX_IMAGE_GENERATION_COUNT, Math.max(1, generationConfig.count ?? selectedSkill.defaultCount));
  const referenceAssetOrder = orderedImageSkillReferenceIds(draft, referenceAssetIds);
  const recoveredBatchId = 'image-skill-recovered-' + node.id;

  return (draft.promptVariants ?? [])
    .filter((variant) => (
      (
        variant.generationStatus === 'queued'
        || variant.generationStatus === 'running'
        || node.status === 'running' && !variant.generationStatus && variant.selected
      )
      && Boolean(variant.prompt.trim())
      && !completed.has((variant.generationBatchId ?? recoveredBatchId) + ':' + variant.id)
      && !isImageSkillPromptTaskActive(variant.generationBatchId ?? recoveredBatchId, variant.id)
    ))
    .map((variant, index) => {
      const variantReferenceAssetOrder = mergeImageSkillVariantReferenceIds(
        draft,
        referenceAssetOrder,
        variant.referenceAssetIds,
      );
      return {
        id: 'image-skill-resume-' + (variant.generationBatchId ?? recoveredBatchId) + '-' + variant.id + '-' + Date.now() + '-' + index,
        batchId: variant.generationBatchId ?? recoveredBatchId,
        productBatchId: draft.activeProductBatchId,
        variantId: variant.id,
        variantTitle: variant.title,
        prompt: buildImageSkillExecutionPrompt(
          selectedSkill,
          draft,
          variant.prompt,
          variantReferenceAssetOrder.length,
          variant.executionSpec,
        ),
        sourceNode: node,
        generationConfig: {
          ...generationConfig,
          count: generationCount,
          referenceAssetOrder: variantReferenceAssetOrder,
          imageSkill: draft,
        },
        planningProviderLabel: variant.planningProviderLabel,
        planningModel: variant.planningModel,
        imageSkillTitle: selectedSkill.title,
        count: generationCount,
      } satisfies ImageSkillBatchTask;
    });
}

export function updateImageSkillPromptVariantGenerationState(
  draft: CanvasImageSkillConfig,
  task: Pick<ImageSkillBatchTask, 'batchId' | 'variantId'>,
  status: ImageSkillBatchTaskState['status'],
  assetIds?: string[],
  error?: string,
) {
  const patchVariant = (variant: CanvasImageSkillPromptVariant) => (
    variant.id === task.variantId
      ? {
          ...variant,
          generationStatus: status,
          generationBatchId: task.batchId,
          generationAssetIds: assetIds?.length ? [...new Set(assetIds)] : variant.generationAssetIds,
          generationError: status === 'error' ? error : undefined,
        }
      : variant
  );
  const promptVariants = draft.promptVariants?.map(patchVariant);
  const productBatches = draft.productBatches?.map((batch) => (
    batch.id === draft.activeProductBatchId
      ? { ...batch, draft: { ...batch.draft, promptVariants: batch.draft.promptVariants?.map(patchVariant) } }
      : batch
  ));
  return {
    ...draft,
    ...(promptVariants ? { promptVariants } : {}),
    ...(productBatches ? { productBatches } : {}),
  };
}

function uniqueAssetIds(...groups: Array<Array<string | undefined>>) {
  return Array.from(new Set(groups.flat().filter(Boolean) as string[]));
}

/**
 * A new generation is an additional result version. Once a node already has
 * an explicitly adopted output, generation progress must never replace it.
 * The first generation still gets promoted to the default output when no
 * output has been selected yet.
 */
export function preserveCurrentOutputAssetIds(
  currentOutputAssetIds: string[] | undefined,
  generatedAssetIds: string[],
) {
  const current = uniqueAssetIds(currentOutputAssetIds ?? []);
  return current.length ? current : uniqueAssetIds(generatedAssetIds);
}

function normalizeManagedImageGenerationConfig(
  config: NonNullable<CanvasNodeData['generationConfig']> | undefined,
  provider: ImageProviderConfig | undefined,
) {
  if (!config || provider?.id !== 'platform-managed-image') return config;
  const requestedModel = config.model.trim();
  if (!requestedModel) return config;
  const canonicalRequestedModel = canonicalImageModel(requestedModel);
  const catalogModel = [provider.model, ...(provider.modelList ?? [])].find((candidate) => (
    canonicalImageModel(candidate) === canonicalRequestedModel
  ));
  return catalogModel && catalogModel !== requestedModel
    ? { ...config, model: catalogModel }
    : config;
}

function imageSkillDownloadTargets(
  items: CanvasGenerationHistoryItem[],
  fallbackTitle: string,
): ImagePreviewDownloadTarget[] {
  const grouped = new Map<string, CanvasGenerationHistoryItem[]>();
  items
    .filter((item) => item.status === 'success' && Boolean(item.assetId))
    .forEach((item) => {
      const key = item.promptVariantId ?? item.id;
      const current = grouped.get(key) ?? [];
      current.push(item);
      grouped.set(key, current);
    });

  const latestItems = Array.from(grouped.values()).flatMap((group) => {
    const ordered = [...group].sort((left, right) => left.createdAt.localeCompare(right.createdAt));
    const latest = ordered[ordered.length - 1];
    if (!latest?.batchId) return latest ? [latest] : [];
    return ordered.filter((item) => item.batchId === latest.batchId);
  }).sort((left, right) => left.createdAt.localeCompare(right.createdAt));

  return latestItems.map((item, index) => ({
    assetId: item.assetId,
    title: `${String(index + 1).padStart(2, '0')} ${item.promptVariantTitle?.trim() || fallbackTitle}`,
  }));
}

interface PendingFreeTaskConfirmation {
  variants: CanvasImageSkillPromptVariant[];
  replaceExisting: boolean;
}

interface ImageSkillResultCleanupDialogState {
  scope: ImageSkillResultCleanupScope;
  downloadStarted: boolean;
}

const PLATFORM_MANAGED_TEXT_PROVIDER_ID = 'platform-managed-text';
const IMAGE_SKILL_ASSISTANT_ID = 'image-skill-task-assistant';

function textProviderRuntimeModel(provider: ProviderConfig | undefined) {
  return provider?.runtimeModel?.trim() || provider?.model.trim() || '';
}

function isPromptTextProviderReady(provider: ProviderConfig | undefined) {
  if (!provider?.baseUrl.trim() || !provider.apiKey.trim()) return false;
  if (provider.id !== PLATFORM_MANAGED_TEXT_PROVIDER_ID) return true;
  return provider.status === 'success'
    && Boolean(provider.model.trim())
    && Boolean(textProviderRuntimeModel(provider));
}

function orderedImageSkillReferenceIds(
  draft: CanvasImageSkillConfig,
  referencedAssetIds: string[],
) {
  return uniqueAssetIds(
    [
      draft.referenceSlots?.product,
      draft.referenceSlots?.style,
      draft.referenceSlots?.scene,
    ],
    referencedAssetIds,
  );
}

export function mergeImageSkillVariantReferenceIds(
  draft: CanvasImageSkillConfig,
  baseReferenceAssetIds: string[],
  variantReferenceAssetIds?: string[],
) {
  if (!variantReferenceAssetIds?.length) {
    return [...baseReferenceAssetIds];
  }
  return uniqueAssetIds(
    [draft.referenceSlots?.product],
    variantReferenceAssetIds,
    baseReferenceAssetIds,
  );
}

export function isImageSkillReferenceRequestCurrent(
  requestedAssetIds: string[],
  currentAssetIds: string[],
) {
  return imageSkillReferenceSignature(requestedAssetIds)
    === imageSkillReferenceSignature(currentAssetIds);
}

function withCurrentImageSkillPlan(
  skill: ImageSkillDefinition,
  draft: CanvasImageSkillConfig,
  promptVariants: CanvasImageSkillPromptVariant[] | undefined,
  referenceAssetIds: string[],
): CanvasImageSkillConfig {
  if (!promptVariants?.length) {
    return {
      ...draft,
      skillVersion: skill.version,
      contextSignature: imageSkillContextSignature(skill),
      promptVariants: undefined,
      promptPlanSignature: undefined,
    };
  }
  const nextDraft: CanvasImageSkillConfig = {
    ...draft,
    skillVersion: skill.version,
    contextSignature: imageSkillContextSignature(skill),
    promptVariants,
  };
  return {
    ...nextDraft,
    promptPlanSignature: imageSkillPlanSignature(skill, nextDraft, referenceAssetIds),
  };
}

async function imageSkillAssistantAttachments(
  draft: CanvasImageSkillConfig,
  assetIds: string[],
) {
  const roleByAssetId = new Map<string, string>();
  Object.entries(draft.referenceSlots ?? {}).forEach(([role, assetId]) => {
    if (assetId) roleByAssetId.set(assetId, role);
  });
  const records = await Promise.all(assetIds.slice(0, 6).map(async (assetId) => {
    try {
      return await getImageAsset(assetId);
    } catch {
      return undefined;
    }
  }));
  return records.flatMap((asset, index) => {
    if (!asset?.dataUrl) return [];
    const role = roleByAssetId.get(asset.id) ?? `reference-${index + 1}`;
    return [{
      name: `${role}: ${asset.name}`,
      mimeType: asset.previewDataUrl ? 'image/jpeg' : asset.mimeType,
      dataUrl: asset.previewDataUrl ?? asset.dataUrl,
    }];
  });
}

function selectGeneratedPromptVariants(
  variants: CanvasImageSkillConfig['promptVariants'],
  skill: ImageSkillDefinition,
  planMode: ImageSkillPlanMode,
  sequenceOutput = false,
) {
  const selectAll = sequenceOutput
    || skill.planPolicy?.selectionMode === 'all-required'
    || (planMode === 'batch' && skill.planPolicy?.defaultSelection === 'all');
  return variants?.map((variant, index) => ({ ...variant, selected: selectAll || index === 0 }));
}

function resolvePlanModeForDraft(
  skill: ImageSkillDefinition,
  draft: CanvasImageSkillConfig,
): ImageSkillPlanMode {
  const selectedCount = draft.promptVariants?.filter((variant) => variant.selected).length ?? 0;
  return draft.outputSpec?.mode === 'sequence'
    || skill.planPolicy?.selectionMode === 'all-required'
    || skill.planPolicy?.defaultSelection === 'all'
    || selectedCount > 1
    ? 'batch'
    : 'single';
}

function initialSkillConfig(node: CanvasNodeData) {
  const config = normalizeCanvasImageSkillConfig(node.generationConfig?.imageSkill)
    ?? createDefaultImageSkillConfig(undefined, node.prompt ?? '');
  const migration = migrateLegacyImageSkillBrief(config.brief);
  const migratedConfig = migration.changed ? { ...config, brief: migration.brief } : config;
  const repaired = reconcileImageSkillProductHistory(
    migratedConfig,
    node.generationHistory ?? [],
  );
  const migrated = restoreActiveImageSkillProductBatchDraft(repaired.config);
  if (migrated.productBatches?.length && migrated.activeProductBatchId) {
    const activeBatch = migrated.productBatches.find((batch) => batch.id === migrated.activeProductBatchId);
    const clearedLegacySession = Boolean(migrated.conversation)
      && !migrated.conversation?.messages.length
      && !migrated.brief.trim()
      && !migrated.promptVariants?.length
      && !Object.values(migrated.referenceSlots ?? {}).some(Boolean)
      && !activeBatch?.referenceAssetIds.length
      && Boolean(meaningfulProductTitle(activeBatch?.title));
    if (!clearedLegacySession) return migrated;

    // Older builds cleared the active batch in place. Preserve that batch as
    // history, but keep the clean workspace pending until generation starts.
    return {
      ...migrated,
      activeProductBatchId: undefined,
    };
  }
  return migrated;
}

function createImageSkillSessionId(nodeId: string, skill: ImageSkillDefinition) {
  const nonce = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return `image-skill-session-${nodeId}-${skill.id}-${skill.version}-${nonce}`;
}

function savedDraftReferenceAssetIds(draft: CanvasImageSkillConfig) {
  const activeBatch = draft.productBatches?.find((batch) => batch.id === draft.activeProductBatchId);
  return activeBatch?.referenceAssetIds?.length
    ? [...activeBatch.referenceAssetIds]
    : uniqueAssetIds(Object.values(draft.referenceSlots ?? {}));
}

function conversationMatchesSkill(
  draft: CanvasImageSkillConfig,
  skill: ImageSkillDefinition,
) {
  return draft.conversation?.skillId === skill.id
    && draft.conversation.skillVersion === skill.version
    && (draft.conversation.assistantId ?? IMAGE_SKILL_ASSISTANT_ID) === IMAGE_SKILL_ASSISTANT_ID;
}

function withReferenceSnapshot(
  variants: CanvasImageSkillPromptVariant[],
  referenceAssetIds: string[],
) {
  return variants.map((variant) => ({
    ...variant,
    ...(referenceAssetIds.length ? { referenceAssetIds: [...referenceAssetIds] } : {}),
  }));
}

function appendFreePromptVariants(
  existing: CanvasImageSkillPromptVariant[] | undefined,
  incoming: CanvasImageSkillPromptVariant[],
) {
  const current = existing ?? [];
  const remaining = Math.max(0, MAX_IMAGE_SKILL_PLAN_COUNT - current.length);
  return [...current, ...incoming.slice(0, remaining)];
}

function stripProductBatchState(config: CanvasImageSkillConfig) {
  const { productBatches: _productBatches, activeProductBatchId: _activeProductBatchId, ...snapshot } = config;
  return snapshot;
}

function snapshotGenerationConfig(config: NonNullable<CanvasNodeData['generationConfig']>) {
  return {
    mode: config.mode,
    providerId: config.providerId,
    model: config.model,
    aspectRatio: config.aspectRatio,
    imageSize: config.imageSize,
    count: config.count,
    strength: config.strength,
  } satisfies NonNullable<CanvasImageSkillProductBatch['generation']>;
}

function detectedProductTitle(config: CanvasImageSkillConfig) {
  const messages = config.conversation?.messages ?? [];
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const title = messages[index].imageSummary?.title?.trim();
    if (title) return title.slice(0, 120);
  }
  return undefined;
}

const GENERIC_PRODUCT_BATCH_TITLES = new Set([
  '当前产品',
  '未命名产品草稿',
  '本轮商品参考图',
  '产品参考图',
]);

function meaningfulProductTitle(value: string | undefined) {
  const title = value?.trim();
  return title && !GENERIC_PRODUCT_BATCH_TITLES.has(title) ? title : undefined;
}

function productBatchContentScore(
  batch: CanvasImageSkillProductBatch,
  history: CanvasGenerationHistoryItem[],
) {
  const batchHistory = history.filter((item) => item.productBatchId === batch.id);
  const successfulResults = batchHistory.filter((item) => item.status === 'success' && item.assetId).length;
  return (batch.referenceAssetIds.length ? 100 : 0)
    + (batch.draft.promptVariants?.length ? 50 : 0)
    + (successfulResults * 10)
    + (batch.draft.brief?.trim() ? 5 : 0);
}

function syncProductBatch(
  config: CanvasImageSkillConfig,
  referenceAssetIds: string[],
  generationConfig?: NonNullable<CanvasNodeData['generationConfig']>,
) {
  const now = new Date().toISOString();
  const existing = config.productBatches ?? [];
  const active = existing.find((batch) => batch.id === config.activeProductBatchId);
  const activeId = active?.id ?? `product-batch-${Date.now()}`;
  const snapshot = pruneImageSkillDraftReferences(stripProductBatchState(config), referenceAssetIds);
  const detectedTitle = meaningfulProductTitle(detectedProductTitle(config));
  const existingTitle = meaningfulProductTitle(active?.title);
  const nextBatch: CanvasImageSkillProductBatch = {
    id: activeId,
    // A replacement upload starts a fresh conversation, so the newest valid
    // vision title is the product identity for this batch. Keep the previous
    // title only while recognition has not produced a usable title yet.
    title: detectedTitle ?? existingTitle ?? detectedProductTitle(config) ?? active?.title ?? '\u5f53\u524d\u4ea7\u54c1',
    productAssetId: config.referenceSlots?.product
      ?? (active?.productAssetId && referenceAssetIds.includes(active.productAssetId)
        ? active.productAssetId
        : undefined),
    referenceAssetIds: uniqueAssetIds(referenceAssetIds, Object.values(config.referenceSlots ?? {})),
    createdAt: active?.createdAt ?? now,
    updatedAt: now,
    draft: snapshot,
    ...(generationConfig ? { generation: snapshotGenerationConfig(generationConfig) } : active?.generation ? { generation: active.generation } : {}),
  };
  const batches = [
    ...existing.filter((batch) => batch.id !== activeId),
    nextBatch,
  ];
  return {
    ...config,
    productBatches: batches,
    activeProductBatchId: activeId,
  };
}

function hasPersistedActiveProductBatch(config: CanvasImageSkillConfig) {
  return Boolean(config.activeProductBatchId && config.productBatches?.some((batch) => (
    batch.id === config.activeProductBatchId
  )));
}

export function syncPersistedProductBatch(
  config: CanvasImageSkillConfig,
  referenceAssetIds: string[],
  generationConfig?: NonNullable<CanvasNodeData['generationConfig']>,
) {
  return hasPersistedActiveProductBatch(config)
    ? syncProductBatch(config, referenceAssetIds, generationConfig)
    : config;
}

function initialBriefMigrationNotice(node: CanvasNodeData) {
  const config = normalizeCanvasImageSkillConfig(node.generationConfig?.imageSkill)
    ?? createDefaultImageSkillConfig(undefined, node.prompt ?? '');
  return imageSkillBriefMigrationNotice(migrateLegacyImageSkillBrief(config.brief));
}

export function ImageSkillWorkbench({
  node,
  imageProviders,
  referenceAssetIds,
  onClose,
  closeLabel,
  onOpenWorkspace,
  onOpenVideoOperations,
  onOpenPromptDiagnostic,
  onPatchNode,
  onPersistState,
  historyRecoveryReady = true,
  onArchiveHistory,
  onReplaceHistoryArchive,
  onRunNode,
  onSetHistoryOutput,
  onCreateNodeFromHistory,
  onCreateBranchFromHistory,
  onOpenImageEdit,
  onDownloadImage,
  onOpenImagePreview,
  onOpenApiSettings,
  onOpenAccount,
}: ImageSkillWorkbenchProps) {
  const { user } = useBusinessAuth();
  const isAdmin = user?.role === 'admin';
  const { textProviders } = useManagedTextProviderRuntime();
  const {
    balance: computeCreditBalance,
    lastSpend: lastCreditSpend,
    loading: computeCreditLoading,
    error: computeCreditError,
  } = useComputeCreditWallet();
  const allAvailableSkills = useAvailableImageSkills();
  const availableSkills = useMemo(
    () => onOpenPromptDiagnostic
      ? allAvailableSkills
      : allAvailableSkills.filter((skill) => skill.kind !== 'prompt-diagnosis'),
    [allAvailableSkills, onOpenPromptDiagnostic],
  );
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [draft, setDraft] = useState<CanvasImageSkillConfig>(() => initialSkillConfig(node));
  const [briefMigrationNotice, setBriefMigrationNotice] = useState<string | undefined>(
    () => initialBriefMigrationNotice(node),
  );
  const [pinnedSkillIds, setPinnedSkillIds] = useState(() => readPersistedImageSkillIds(
    PINNED_SKILLS_STORAGE_KEY,
    DEFAULT_PINNED_IMAGE_SKILL_IDS,
    MAX_PINNED_SKILLS,
  ));
  const [recentSkillIds, setRecentSkillIds] = useState<string[]>(() => readPersistedImageSkillIds(
    RECENT_SKILLS_STORAGE_KEY,
    [],
    MAX_RECENT_SKILLS,
  ));
  const [planMode, setPlanMode] = useState<ImageSkillPlanMode>('single');
  const [generationSettingsOpen, setGenerationSettingsOpen] = useState(false);
  const [generationSettingsAnchor, setGenerationSettingsAnchor] = useState<{
    left: number;
    top: number;
    width: number;
    placement?: 'above' | 'below';
  }>();
  const [skillPaletteOpen, setSkillPaletteOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [selectedHistoryId, setSelectedHistoryId] = useState<string>();
  const [downloadAllBusy, setDownloadAllBusy] = useState(false);
  const [pendingDeleteBatchId, setPendingDeleteBatchId] = useState<string>();
  const [resultCleanupDialog, setResultCleanupDialog] = useState<ImageSkillResultCleanupDialogState>();
  const [resultCleanupBusy, setResultCleanupBusy] = useState(false);
  const [mobilePane, setMobilePane] = useState<MobilePane>('task');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string>();
  const [isReferenceDragActive, setIsReferenceDragActive] = useState(false);
  const referenceDragDepthRef = useRef(0);
  const [promptStatus, setPromptStatus] = useState<'idle' | 'running' | 'success' | 'error'>(
    () => initialSkillConfig(node).promptVariants?.length ? 'success' : 'idle',
  );
  const [promptError, setPromptError] = useState<string>();
  const [pendingFreeTaskConfirmation, setPendingFreeTaskConfirmation] = useState<PendingFreeTaskConfirmation>();
  const [activeTask, setActiveTask] = useState<ImageSkillQueuedTask>();
  const [queuedTasks, setQueuedTasks] = useState<ImageSkillQueuedTask[]>([]);
  const [batchTaskStates, setBatchTaskStates] = useState<ImageSkillBatchTaskState[]>([]);
  const draftRef = useRef<CanvasImageSkillConfig>(initialSkillConfig(node));
  const batchTaskStatesRef = useRef<ImageSkillBatchTaskState[]>([]);
  const resumeAttemptedRef = useRef(false);
  const batchAbortControllerRef = useRef<AbortController | undefined>(undefined);
  const assistantAbortControllerRef = useRef<AbortController | undefined>(undefined);
  const assistantReferenceRevisionRef = useRef(0);
  const currentReferenceAssetIdsRef = useRef<string[]>([]);
  const stoppedBatchTaskIdsRef = useRef<Set<string>>(new Set());
  const pendingBatchRunsRef = useRef<ImageSkillBatchTask[][]>([]);
  const generationHistoryRef = useRef<CanvasGenerationHistoryItem[]>(node.generationHistory ?? []);
  const currentOutputAssetIdsRef = useRef<string[]>(node.outputAssetIds ?? []);
  const activeTaskRef = useRef<ImageSkillQueuedTask | undefined>(undefined);
  const queuedTasksRef = useRef<ImageSkillQueuedTask[]>([]);
  const activeRunObservedRef = useRef(false);
  const wasRunningRef = useRef(false);
  const taskSequenceRef = useRef(0);
  const skillDraftsRef = useRef<Record<string, CanvasImageSkillConfig>>({});
  const pendingAutoGenerationPlanSignatureRef = useRef<string | undefined>(undefined);
  const pushToast = useToastStore((state) => state.pushToast);

  useEffect(() => {
    currentOutputAssetIdsRef.current = node.outputAssetIds ?? [];
  }, [node.outputAssetIds]);

  useEffect(() => () => {
    assistantAbortControllerRef.current?.abort();
  }, []);

  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);

  const persistedGenerationConfig = node.generationConfig;
  const persistedActiveProvider = imageProviders.find((provider) => provider.id === persistedGenerationConfig?.providerId);
  const generationConfig = normalizeManagedImageGenerationConfig(persistedGenerationConfig, persistedActiveProvider);
  const selectedSkill = allAvailableSkills.find((skill) => skill.id === draft.skillId)
    ?? resolveImageSkill(draft.skillId);
  const freeGeneration = draft.skillId === FREE_GENERATE_IMAGE_SKILL.id;
  const selectedContextSignature = imageSkillContextSignature(selectedSkill);
  const selectedSkillContextChanged = !freeGeneration
    && draft.contextSignature !== selectedContextSignature;
  const conversationContextChanged = !freeGeneration
    && Boolean(draft.conversation)
    && !conversationMatchesSkill(draft, selectedSkill);
  const currentOutputSpec = resolveImageSkillOutputSpec(selectedSkill, draft);
  const sequenceOutput = currentOutputSpec.mode === 'sequence';
  const allPlansRequired = sequenceOutput || selectedSkill.planPolicy?.selectionMode === 'all-required';
  const supportsBatchPlans = selectedSkill.defaultOutput !== 'none';
  const promptProvider = useMemo(() => {
    return textProviders.find((item) => item.id === PLATFORM_MANAGED_TEXT_PROVIDER_ID);
  }, [textProviders]);
  const promptFallbackProvider: ProviderConfig | undefined = undefined;
  const promptProviderReady = isPromptTextProviderReady(promptProvider);
  const promptRuntimeModel = textProviderRuntimeModel(promptProvider);
  const assistantCreditEstimate = managedAiPointsForModel(promptProvider?.model || 'platform-text-default') ?? 5;
  const promptModelLabel = promptRuntimeModel || promptProvider?.profileName.trim() || '\u672a\u9009\u62e9\u6a21\u578b';
  const promptModelTitle = [
    promptProvider?.profileName.trim(),
    promptRuntimeModel,
    promptProvider?.runtimeModel && promptProvider.runtimeModel !== promptProvider.model
      ? `\u8ba1\u8d39\u76ee\u5f55\uff1a${promptProvider.model}`
      : undefined,
  ]
    .filter(Boolean)
    .join(' / ') || promptModelLabel;
  const promptUsesAdminRelay = promptProvider?.profileName.startsWith('管理员专属中转') ?? false;
  const currentProductBatchId = draft.activeProductBatchId;
  const activeDraftBatch = draft.productBatches?.find((batch) => batch.id === currentProductBatchId);
  const directReferenceAssetIds = activeDraftBatch
    ? activeDraftBatch.referenceAssetIds
    : node.referencedAssetIds ?? [];
  const allReferenceAssetIds = uniqueAssetIds(referenceAssetIds, directReferenceAssetIds);
  currentReferenceAssetIdsRef.current = allReferenceAssetIds;
  const currentPlanSignature = imageSkillPlanSignature(
    selectedSkill,
    { ...draft, skillVersion: selectedSkill.version },
    allReferenceAssetIds,
  );
  const currentPlanIsValid = freeGeneration
    || !draft.promptVariants?.length
    || !selectedSkillContextChanged && draft.promptPlanSignature === currentPlanSignature;
  const selectedSkillVersionChanged = !freeGeneration
    && draft.skillVersion !== selectedSkill.version;
  const referenceSlots = draft.referenceSlots ?? {};
  const validSlotAsset = (assetId?: string) => (
    assetId && allReferenceAssetIds.includes(assetId) ? assetId : undefined
  );
  const productAssetId = validSlotAsset(referenceSlots.product) ?? allReferenceAssetIds[0];
  const styleAssetId = validSlotAsset(referenceSlots.style);
  const sceneAssetId = validSlotAsset(referenceSlots.scene);
  const referenceDropDisabled = uploading || allReferenceAssetIds.length >= MAX_REFERENCE_ASSET_COUNT;
  const activeProvider = persistedActiveProvider;
  const providerReady = generationConfig?.providerId === 'codex-sidecar' || Boolean(
    activeProvider?.baseUrl.trim()
      && activeProvider?.apiKey.trim(),
  );
  const running = isNodeRunning(node.status);
  const selectedPromptVariants = (currentPlanIsValid ? draft.promptVariants ?? [] : []).filter((variant) => (
    (allPlansRequired || variant.selected) && variant.prompt.trim()
  )).slice(0, planMode === 'single' && !allPlansRequired
    ? 1
    : MAX_IMAGE_SKILL_PLAN_COUNT);
  const providerCapabilityError = generationConfig ? validateImageSkillProviderCapabilities({
    skill: selectedSkill,
    variants: selectedPromptVariants,
    providerId: generationConfig.providerId,
    provider: activeProvider,
    model: generationConfig.model,
    referenceCount: allReferenceAssetIds.length,
  }) : undefined;
  const canGenerate = Boolean(
    selectedSkill.defaultOutput !== 'none'
      && generationConfig?.mode === 'image'
      && providerReady
      && !providerCapabilityError
      && selectedPromptVariants.length,
  );
  const regeneratablePromptVariants = (draft.promptVariants ?? []).filter((variant) => (
    variant.prompt.trim()
  ));
  const regenerationCapabilityError = generationConfig ? validateImageSkillProviderCapabilities({
    skill: selectedSkill,
    variants: regeneratablePromptVariants,
    providerId: generationConfig.providerId,
    provider: activeProvider,
    model: generationConfig.model,
    referenceCount: allReferenceAssetIds.length,
  }) : undefined;
  const canRegenerate = Boolean(
    selectedSkill.defaultOutput !== 'none'
      && generationConfig?.mode === 'image'
      && providerReady
      && !regenerationCapabilityError
      && regeneratablePromptVariants.length,
  );
  const activeBatchHasGeneratedResults = (draft.promptVariants ?? []).some((variant) => (
    Boolean(variant.generationAssetIds?.length)
  )) || Boolean(currentProductBatchId) && (node.generationHistory ?? []).some((item) => (
    (item.productBatchId === currentProductBatchId
      || !item.productBatchId && currentProductBatchId === draft.productBatches?.[0]?.id)
      && item.status === 'success'
      && Boolean(item.assetId)
  ));

  useEffect(() => {
    const stalePlan = Boolean(draft.promptVariants?.length) && !currentPlanIsValid;
    if (
      freeGeneration
      || !selectedSkillVersionChanged
        && !selectedSkillContextChanged
        && !conversationContextChanged
        && !stalePlan
    ) return;
    if (stalePlan && activeBatchHasGeneratedResults) {
      setPromptStatus('success');
      setPromptError('\u5f53\u524d Skill \u5df2\u66f4\u65b0\uff0c\u65e7\u65b9\u6848\u548c\u751f\u6210\u7ed3\u679c\u5df2\u4fdd\u7559\u3002\u5982\u9700\u7ee7\u7eed\u751f\u6210\uff0c\u8bf7\u5148\u91cd\u65b0\u6574\u7406\u65b9\u6848\u3002');
      return;
    }
    setPromptStatus('idle');
    setPromptError('当前 Skill 或版本已更新，旧需求与对话已隔离，请按当前 Skill 重新整理方案。');
    persistDraft({
      ...draft,
      skillVersion: selectedSkill.version,
      contextSignature: selectedContextSignature,
      ...(selectedSkillContextChanged ? { brief: '' } : {}),
      ...(selectedSkillContextChanged || conversationContextChanged
        ? { conversation: undefined }
        : {}),
      ...(selectedSkillVersionChanged ? {
        platform: normalizeImageSkillPlatform(selectedSkill.defaultPlatform),
        stylePreset: 'none',
      } : {}),
      promptVariants: undefined,
      promptPlanSignature: undefined,
      outputSpec: undefined,
      desiredPromptCount: selectedSkill.outputPolicy?.defaultCount
        ?? selectedSkill.assistantPolicy?.solutionCount
        ?? 1,
      desiredPromptCountMode: 'auto',
    }, selectedSkillVersionChanged && selectedSkill.defaultOutput !== 'none' ? {
      aspectRatio: selectedSkill.defaultAspectRatio,
      imageSize: selectedSkill.defaultImageSize,
      count: selectedSkill.defaultCount,
    } : {});
  }, [
    activeBatchHasGeneratedResults,
    conversationContextChanged,
    currentPlanIsValid,
    currentPlanSignature,
    draft.promptPlanSignature,
    draft.promptVariants?.length,
    draft.skillVersion,
    freeGeneration,
    selectedContextSignature,
    selectedSkill.defaultAspectRatio,
    selectedSkill.defaultCount,
    selectedSkill.defaultImageSize,
    selectedSkill.defaultOutput,
    selectedSkill.defaultPlatform,
    selectedSkill.version,
    selectedSkillContextChanged,
    selectedSkillVersionChanged,
  ]);
  const currentBatchTaskStates = batchTaskStates.filter((task) => (
    currentProductBatchId ? task.productBatchId === currentProductBatchId : !task.productBatchId
  ));
  const batchRunningTasks = batchTaskStates.filter((task) => task.status === 'running');
  const batchQueuedTasks = batchTaskStates.filter((task) => task.status === 'queued');
  const currentBatchTaskInFlight = currentBatchTaskStates.some((task) => (
    task.status === 'running' || task.status === 'queued'
  )) || running && (draft.promptVariants ?? []).some((variant) => (
    variant.generationStatus === 'running' || variant.generationStatus === 'queued'
  ));
  const taskInFlight = running || Boolean(activeTask) || batchRunningTasks.length > 0 || batchQueuedTasks.length > 0;
  const taskQueueCount = (taskInFlight ? 1 : 0) + queuedTasks.length + batchQueuedTasks.length;
  const imagesPerPlan = sequenceOutput
    ? 1
    : Math.min(MAX_IMAGE_GENERATION_COUNT, Math.max(1, generationConfig?.count ?? selectedSkill.defaultCount));
  const generationTargetDimensions = generationConfig
    ? resolveImageProviderTargetDimensions(activeProvider, {
        model: generationConfig.model,
        aspectRatio: generationConfig.aspectRatio,
        imageSize: generationConfig.imageSize,
        targetDimensions: generationConfig.targetDimensions,
      })
    : undefined;
  const generationSizeSummary = generationConfig
    ? `${generationConfig.imageSize ?? '跟随模型'}${generationTargetDimensions
      ? ` ${generationTargetDimensions.width}×${generationTargetDimensions.height}`
      : ''}`
    : undefined;
  const generationParameterSummary = generationConfig
    ? `${generationConfig.aspectRatio === 'auto' ? '自动' : generationConfig.aspectRatio} · ${generationSizeSummary} · ${imagesPerPlan}张`
    : '生成参数';
  const selectedPlanCount = selectedPromptVariants.length;
  const totalSelectedImageCount = imagesPerPlan * Math.max(1, selectedPlanCount);
  const generationCreditEstimate = estimateImageGenerationCredits({
    count: Math.max(1, totalSelectedImageCount),
    imageSize: generationConfig?.imageSize,
    model: generationConfig?.model,
    providerId: generationConfig?.providerId,
  });

  useEffect(() => {
    const pendingSignature = pendingAutoGenerationPlanSignatureRef.current;
    if (!pendingSignature || promptStatus !== 'success' || taskInFlight) return;
    if (draft.promptPlanSignature !== pendingSignature || !draft.promptVariants?.length) return;
    if (!canGenerate) {
      pendingAutoGenerationPlanSignatureRef.current = undefined;
      setPromptStatus('error');
      setPromptError(providerCapabilityError
        ?? IMAGE_SKILL_GENERATION_UNAVAILABLE_MESSAGE);
      return;
    }
    const launchTimer = window.setTimeout(() => {
      if (pendingAutoGenerationPlanSignatureRef.current !== pendingSignature) return;
      pendingAutoGenerationPlanSignatureRef.current = undefined;
      runGeneration();
    }, 0);
    return () => window.clearTimeout(launchTimer);
  }, [
    canGenerate,
    draft.promptPlanSignature,
    draft.promptVariants?.length,
    promptStatus,
    providerCapabilityError,
    taskInFlight,
  ]);

  useEffect(() => {
    if (!canGenerate || promptError !== IMAGE_SKILL_GENERATION_UNAVAILABLE_MESSAGE) return;
    setPromptError(undefined);
    setPromptStatus('success');
  }, [canGenerate, promptError]);

  const currentResultItems = useMemo(() => (
    (node.generationHistory ?? []).filter((item) => (
      currentProductBatchId
        ? item.productBatchId === currentProductBatchId
          || (!item.productBatchId && currentProductBatchId === draft.productBatches?.[0]?.id)
        : true
    ))
  ), [currentProductBatchId, draft.productBatches, node.generationHistory]);
  const currentDownloadTargets = useMemo(
    () => imageSkillDownloadTargets(currentResultItems, selectedSkill.title),
    [currentResultItems, selectedSkill.title],
  );
  const firstProductBatchId = draft.productBatches?.[0]?.id;
  const historicalProductBatchIds = useMemo(() => (
    (draft.productBatches ?? [])
      .filter((batch) => batch.id !== currentProductBatchId)
      .map((batch) => batch.id)
  ), [currentProductBatchId, draft.productBatches]);
  const currentCleanupHasTarget = currentResultItems.length > 0;
  const historyCleanupHasTarget = historicalProductBatchIds.length > 0;
  const resultCleanupPlan = useMemo(() => resultCleanupDialog
    ? createImageSkillResultCleanupPlan({
      items: node.generationHistory ?? [],
      outputAssetIds: node.outputAssetIds?.slice(0, 1),
      scope: resultCleanupDialog.scope,
      activeProductBatchId: currentProductBatchId,
      historicalProductBatchIds,
      legacyUnscopedProductBatchId: firstProductBatchId,
    })
    : undefined, [
      currentProductBatchId,
      firstProductBatchId,
      historicalProductBatchIds,
      node.generationHistory,
      node.outputAssetIds,
      resultCleanupDialog,
    ]);
  const resultCleanupDownloadTargets = useMemo(() => {
    if (!resultCleanupPlan) return [];
    const removedHistoryIds = new Set(resultCleanupPlan.removedHistoryItemIds);
    return imageSkillAllDownloadTargets(
      (node.generationHistory ?? []).filter((item) => removedHistoryIds.has(item.id)),
      selectedSkill.title,
    );
  }, [node.generationHistory, resultCleanupPlan, selectedSkill.title]);
  const productBatchSummaries = useMemo<ImageSkillProductBatchSummary[]>(() => {
    const batches = draft.productBatches ?? [];
    return batches
      .flatMap((batch) => {
        const history = (node.generationHistory ?? []).filter((item) => (
          item.productBatchId === batch.id
            || (!item.productBatchId && batch.id === currentProductBatchId)
        ));
        const hasTask = batchTaskStates.some((task) => task.productBatchId === batch.id);
        const hasStartedVariant = batch.draft.promptVariants?.some((variant) => (
          Boolean(variant.generationBatchId)
            || Boolean(variant.generationAssetIds?.length)
            || Boolean(variant.generationError)
            || Boolean(variant.generationStatus && variant.generationStatus !== 'idle')
        ));
        if (!history.length && !hasTask && !hasStartedVariant) return [];
        const completedIds = new Set(
          history.filter((item) => item.status === 'success' && item.assetId)
            .map((item) => item.promptVariantId ?? item.id),
        );
        const downloadableCount = imageSkillDownloadTargets(history, batch.title).length;
        return [{
          id: batch.id,
          title: batch.title,
          coverAssetId: batch.productAssetId ?? batch.referenceAssetIds[0],
          aspectRatio: batch.id === currentProductBatchId
            ? generationConfig?.aspectRatio ?? batch.generation?.aspectRatio
            : batch.generation?.aspectRatio,
          planCount: batch.draft.promptVariants?.length ?? 0,
          completedCount: completedIds.size,
          downloadableCount,
          referenceCount: batch.referenceAssetIds.length,
          updatedAt: batch.updatedAt,
          isActive: batch.id === currentProductBatchId,
        }];
      })
      .sort((left, right) => Number(right.isActive) - Number(left.isActive)
        || right.updatedAt.localeCompare(left.updatedAt));
  }, [batchTaskStates, currentProductBatchId, draft.productBatches, generationConfig?.aspectRatio, node.generationHistory]);

  async function downloadCurrentBatchImages() {
    if (downloadAllBusy || !currentDownloadTargets.length) return;
    setDownloadAllBusy(true);
    try {
      const productTitle = meaningfulProductTitle(draft.productBatches?.find(
        (batch) => batch.id === currentProductBatchId,
      )?.title) ?? '当前产品';
      await downloadImagePreviewTargetZip(
        currentDownloadTargets,
        `${productTitle}-图片.zip`,
        { preferTargetTitle: true },
      );
      pushToast({
        title: '图片已打包下载',
        detail: `已整理 ${currentDownloadTargets.length} 张当前批次图片。`,
        tone: 'success',
      });
    } catch (error) {
      pushToast({
        title: '批量下载失败',
        detail: error instanceof Error ? error.message : '图片资源读取失败，请稍后重试。',
        tone: 'error',
      });
    } finally {
      setDownloadAllBusy(false);
    }
  }

  function requestResultCleanup(scope?: ImageSkillResultCleanupScope) {
    if (taskInFlight) {
      pushToast({
        title: '当前任务正在运行',
        detail: '请先停止生成，完成后再清理结果。',
        tone: 'info',
      });
      return;
    }
    const nextScope = scope
      ?? (currentCleanupHasTarget ? 'current' : 'history');
    const hasCleanupTarget = nextScope === 'current'
      ? currentCleanupHasTarget
      : nextScope === 'history'
        ? historyCleanupHasTarget
        : currentCleanupHasTarget || historyCleanupHasTarget;
    if (!hasCleanupTarget) return;
    setResultCleanupDialog({ scope: nextScope, downloadStarted: false });
  }

  async function downloadAllResultsBeforeCleanup() {
    if (downloadAllBusy || !resultCleanupDialog || !resultCleanupDownloadTargets.length) return;
    setDownloadAllBusy(true);
    try {
      const productTitle = meaningfulProductTitle(draft.productBatches?.find(
        (batch) => batch.id === currentProductBatchId,
      )?.title) ?? selectedSkill.title;
      const scopeTitle = resultCleanupDialog.scope === 'history'
        ? '历史产品'
        : resultCleanupDialog.scope === 'all'
          ? '全部结果'
          : productTitle;
      await downloadImagePreviewTargetZip(
        resultCleanupDownloadTargets,
        `${scopeTitle}-生成结果.zip`,
        { preferTargetTitle: true },
      );
      setResultCleanupDialog((current) => current
        ? { ...current, downloadStarted: true }
        : current);
      pushToast({
        title: '全部结果已开始下载',
        detail: `已整理 ${resultCleanupDownloadTargets.length} 张图片，请确认浏览器已完成保存后再清理。`,
        tone: 'success',
      });
    } catch (error) {
      pushToast({
        title: '批量下载失败',
        detail: error instanceof Error ? error.message : '图片资源读取失败，请稍后重试。',
        tone: 'error',
      });
    } finally {
      setDownloadAllBusy(false);
    }
  }

  async function confirmResultCleanup() {
    if (!resultCleanupDialog || !resultCleanupPlan || resultCleanupBusy || taskInFlight || !generationConfig) return;
    if (!resultCleanupPlan.removedHistoryItemIds.length && !resultCleanupPlan.removedProductBatchIds.length) return;
    setResultCleanupBusy(true);
    try {
      const removedHistoryIds = new Set(resultCleanupPlan.removedHistoryItemIds);
      const removedAssetIds = new Set(resultCleanupPlan.removedAssetIds);
      const removedProductBatchIds = new Set(resultCleanupPlan.removedProductBatchIds);
      const nextHistory = (node.generationHistory ?? []).filter((item) => !removedHistoryIds.has(item.id));
      const nextOutputAssetIds = (node.outputAssetIds ?? []).filter((assetId) => !removedAssetIds.has(assetId));
      const shouldResetCurrentGeneration = resultCleanupDialog.scope === 'current'
        || resultCleanupDialog.scope === 'all';
      const nextVariants = (draft.promptVariants ?? []).map((variant) => {
        const generationAssetIds = (variant.generationAssetIds ?? [])
          .filter((assetId) => !removedAssetIds.has(assetId));
        const resetGeneration = shouldResetCurrentGeneration
          || generationAssetIds.length !== (variant.generationAssetIds ?? []).length;
        if (!resetGeneration) return variant;
        return {
          ...variant,
          generationAssetIds: generationAssetIds.length ? generationAssetIds : undefined,
          generationBatchId: generationAssetIds.length ? variant.generationBatchId : undefined,
          generationStatus: generationAssetIds.length ? variant.generationStatus : 'idle' as const,
          generationError: generationAssetIds.length ? variant.generationError : undefined,
        };
      });
      const nextProductBatches = (draft.productBatches ?? [])
        .filter((batch) => !removedProductBatchIds.has(batch.id));
      const nextActiveProductBatchId = nextProductBatches.some((batch) => batch.id === draft.activeProductBatchId)
        ? draft.activeProductBatchId
        : nextProductBatches[0]?.id;
      const persistedDraft = syncPersistedProductBatch(
        {
          ...draft,
          promptVariants: nextVariants,
          productBatches: nextProductBatches.length ? nextProductBatches : undefined,
          activeProductBatchId: nextActiveProductBatchId,
        },
        allReferenceAssetIds,
        generationConfig,
      );
      const nextGenerationConfig = { ...generationConfig, imageSkill: persistedDraft };
      const nextNode: CanvasNodeData = {
        ...node,
        generationHistory: nextHistory,
        outputAssetIds: nextOutputAssetIds.length ? nextOutputAssetIds : undefined,
        generationConfig: nextGenerationConfig,
      };

      generationHistoryRef.current = nextHistory;
      currentOutputAssetIdsRef.current = nextNode.outputAssetIds ?? [];
      skillDraftsRef.current[imageSkillDraftContextKey(persistedDraft)] = persistedDraft;
      setDraft(persistedDraft);
      setSelectedHistoryId((current) => current && removedHistoryIds.has(current) ? undefined : current);
      setPromptStatus(persistedDraft.promptVariants?.length ? 'success' : 'idle');
      onPatchNode(node.id, {
        generationHistory: nextHistory,
        outputAssetIds: nextNode.outputAssetIds,
        generationConfig: nextGenerationConfig,
      });
      onPersistState?.();
      await onReplaceHistoryArchive?.(nextHistory);
      const released = await releaseImageOperationResultAssets({
        nextNode,
        nextHistory,
        candidateAssetIds: resultCleanupPlan.removedAssetIds,
      });
      setResultCleanupDialog(undefined);
      const cleanupTitle = resultCleanupDialog.scope === 'history'
        ? '历史产品已清空'
        : resultCleanupDialog.scope === 'all'
          ? '全部结果已清空'
          : '当前产品结果已清空';
      const removedBatchDetail = resultCleanupPlan.removedProductBatchIds.length
        ? `，并移除 ${resultCleanupPlan.removedProductBatchIds.length} 个历史产品`
        : '';
      pushToast({
        title: cleanupTitle,
        detail: released.retainedElsewhereCount
          ? `已移除 ${resultCleanupPlan.removedAssetIds.length} 张结果${removedBatchDetail}；其中 ${released.retainedElsewhereCount} 张仍被其他位置引用，原文件已保留。`
          : `已移除 ${resultCleanupPlan.removedAssetIds.length} 张结果${removedBatchDetail}。Skill、参考图和输入内容均已保留。`,
        tone: 'success',
      });
    } catch (error) {
      pushToast({
        title: '清理失败',
        detail: error instanceof Error ? error.message : '结果清理没有完成，请稍后重试。',
        tone: 'error',
      });
    } finally {
      setResultCleanupBusy(false);
    }
  }

  useEffect(() => {
    const restoredDraft = initialSkillConfig(node);
    const repairedWorkspace = reconcileImageSkillProductHistory(
      restoredDraft,
      node.generationHistory ?? [],
    );
    const initialDraft = restoreActiveImageSkillProductBatchDraft(repairedWorkspace.config);
    const activeProductBatchId = initialDraft.activeProductBatchId;
    const migratedHistory = repairedWorkspace.history;
    const activeBatch = initialDraft.productBatches?.find((batch) => batch.id === activeProductBatchId);
    const recoveredVariants = activeBatch
      ? restoreImageSkillPromptVariantsFromHistory(initialDraft.promptVariants, activeBatch.id, migratedHistory)
      : initialDraft.promptVariants;
    const nextDraft = recoveredVariants && !initialDraft.promptVariants?.length
      ? {
        ...initialDraft,
        promptVariants: recoveredVariants,
        productBatches: initialDraft.productBatches?.map((batch) => (
          batch.id === activeProductBatchId
            ? { ...batch, draft: { ...batch.draft, promptVariants: recoveredVariants } }
            : batch
        )),
      }
      : initialDraft;
    skillDraftsRef.current = { [imageSkillDraftContextKey(nextDraft)]: nextDraft };
    draftRef.current = nextDraft;
    setDraft(nextDraft);
    setBriefMigrationNotice(initialBriefMigrationNotice(node));
    setPromptStatus(nextDraft.promptVariants?.length ? 'success' : 'idle');
    const nextSkill = resolveImageSkill(nextDraft.skillId);
    setPlanMode(resolvePlanModeForDraft(nextSkill, nextDraft));
    setGenerationSettingsOpen(false);
    setPromptError(undefined);
    setSelectedHistoryId(migratedHistory.find((item) => item.status === 'success' && item.assetId)?.id);
    setMobilePane('task');
    pendingAutoGenerationPlanSignatureRef.current = undefined;
    activeTaskRef.current = undefined;
    queuedTasksRef.current = [];
    activeRunObservedRef.current = false;
    wasRunningRef.current = isNodeRunning(node.status);
    setActiveTask(undefined);
    setQueuedTasks([]);
    batchAbortControllerRef.current?.abort();
    batchAbortControllerRef.current = undefined;
    stoppedBatchTaskIdsRef.current.clear();
    pendingBatchRunsRef.current = [];
    batchTaskStatesRef.current = [];
    generationHistoryRef.current = migratedHistory;
    setBatchTaskStates([]);
    if (generationConfig && (migratedHistory.some((item, index) => item !== node.generationHistory?.[index])
      || nextDraft !== initialDraft
      || repairedWorkspace.changed
      || JSON.stringify(nextDraft) !== JSON.stringify(node.generationConfig?.imageSkill)
      || initialDraft.activeProductBatchId !== node.generationConfig?.imageSkill?.activeProductBatchId
      || initialDraft.productBatches?.length !== node.generationConfig?.imageSkill?.productBatches?.length)) {
      onPatchNode(node.id, {
        generationConfig: {
          ...generationConfig,
          imageSkill: nextDraft,
        },
        generationHistory: migratedHistory,
      });
      onPersistState?.();
    }
    resumeAttemptedRef.current = false;
  }, [node.id]);

  useEffect(() => {
    if (!historyRecoveryReady || resumeAttemptedRef.current) return;
    const resumeTimer = window.setTimeout(() => {
      if (resumeAttemptedRef.current) return;
      resumeAttemptedRef.current = true;
      const recoveredDraft = initialSkillConfig(node);
      const recoveredSkill = allAvailableSkills.find((skill) => skill.id === recoveredDraft.skillId)
        ?? resolveImageSkill(recoveredDraft.skillId);
      const recoveredGenerationConfig = node.generationConfig;
      const resumableTasks = recoveredGenerationConfig
        ? buildResumableImageSkillBatchTasks({
            node,
            draft: recoveredDraft,
            generationConfig: recoveredGenerationConfig,
            selectedSkill: recoveredSkill,
            referenceAssetIds: uniqueAssetIds(
              referenceAssetIds,
              recoveredDraft.productBatches?.find((batch) => batch.id === recoveredDraft.activeProductBatchId)?.referenceAssetIds ?? [],
              Object.values(recoveredDraft.referenceSlots ?? {}),
            ),
          })
        : [];
      draftRef.current = recoveredDraft;
      skillDraftsRef.current[imageSkillDraftContextKey(recoveredDraft)] = recoveredDraft;
      setDraft(recoveredDraft);
      if (!resumableTasks.length) {
        const recoveredSuccess = (node.generationHistory ?? []).some((item) => item.status === 'success' && item.assetId);
        if (node.status === 'running' && recoveredSuccess && recoveredGenerationConfig) {
          onPatchNode(node.id, {
            status: 'success',
            error: undefined,
            generationConfig: { ...recoveredGenerationConfig, imageSkill: recoveredDraft },
          });
          onPersistState?.();
        }
        return;
      }
      runPromptBatch(resumableTasks, { force: true });
      setPromptError('页面已刷新，正在继续未完成的生成任务。');
    }, 0);
    return () => window.clearTimeout(resumeTimer);
  }, [historyRecoveryReady, node.generationHistory, node.id]);

  useEffect(() => {
    const active = activeTaskRef.current;
    if (running) {
      wasRunningRef.current = true;
      if (active) activeRunObservedRef.current = true;
      return;
    }

    const runJustFinished = wasRunningRef.current;
    wasRunningRef.current = false;
    if (active && (activeRunObservedRef.current || runJustFinished)) {
      completeActiveTask(active.id);
      return;
    }
    if (!active && runJustFinished) {
      launchNextQueuedTask();
    }
  }, [running]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLocaleLowerCase() === 'k') {
        event.preventDefault();
        setSkillPaletteOpen(true);
        return;
      }
      if (event.key !== 'Escape') return;
      event.preventDefault();
      if (resultCleanupDialog) {
        if (!resultCleanupBusy && !downloadAllBusy) setResultCleanupDialog(undefined);
        return;
      }
      if (skillPaletteOpen) {
        setSkillPaletteOpen(false);
        return;
      }
      if (historyOpen) {
        setHistoryOpen(false);
        return;
      }
      if (generationSettingsOpen) {
        setGenerationSettingsOpen(false);
        return;
      }
      onClose();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    downloadAllBusy,
    generationSettingsOpen,
    historyOpen,
    onClose,
    resultCleanupBusy,
    resultCleanupDialog,
    skillPaletteOpen,
  ]);

  function persistDraft(
    nextDraft: CanvasImageSkillConfig,
    generationPatch: Partial<NonNullable<CanvasNodeData['generationConfig']>> = {},
    nodePatch: Partial<CanvasNodeData> = {},
    referenceAssetIdsOverride?: string[],
  ) {
    if (!generationConfig) return undefined;
    const nextGenerationConfig = { ...generationConfig, ...generationPatch };
    const nextReferenceAssetIds = referenceAssetIdsOverride ?? allReferenceAssetIds;
    const persistedDraft = syncPersistedProductBatch(
      nextDraft,
      nextReferenceAssetIds,
      nextGenerationConfig,
    );
    skillDraftsRef.current[imageSkillDraftContextKey(persistedDraft)] = persistedDraft;
    draftRef.current = persistedDraft;
    currentReferenceAssetIdsRef.current = [...nextReferenceAssetIds];
    setDraft(persistedDraft);
    onPatchNode(node.id, {
      ...nodePatch,
      generationConfig: {
        ...nextGenerationConfig,
        ...generationPatch,
        imageSkill: persistedDraft,
      },
    });
    return persistedDraft;
  }

  function openVideoOperations() {
    if (!onOpenVideoOperations) return;
    persistDraft(draft);
    onPersistState?.();
    onOpenVideoOperations();
  }

  function selectProductBatch(batchId: string) {
    if (!generationConfig) return;
    const currentDraft = batchId === draft.activeProductBatchId
      ? draft
      : syncPersistedProductBatch(draft, allReferenceAssetIds, generationConfig);
    const target = currentDraft.productBatches?.find((batch) => batch.id === batchId);
    if (!target) return;
    invalidateAssistantReferenceRequest();
    const nextDraft = restoreImageSkillProductBatchDraft(
      currentDraft,
      batchId,
      node.generationHistory ?? [],
    );
    setPromptStatus(nextDraft.promptVariants?.length ? 'success' : 'idle');
    setPromptError(undefined);
    setPlanMode(resolvePlanModeForDraft(resolveImageSkill(nextDraft.skillId), nextDraft));
    setSelectedHistoryId((node.generationHistory ?? []).find((item) => (
      item.productBatchId === batchId && item.status === 'success' && item.assetId
    ))?.id);
    setMobilePane('task');
    persistDraft(nextDraft, target.generation ?? {}, {
      referencedAssetIds: target.referenceAssetIds,
    }, target.referenceAssetIds);
    onPersistState?.();
  }

  function createProductBatch() {
    if (taskInFlight || !generationConfig) return;
    invalidateAssistantReferenceRequest();
    const current = syncPersistedProductBatch(draft, allReferenceAssetIds, generationConfig);
    const nextDraftBase = stripProductBatchState(current);
    const nextDraft: CanvasImageSkillConfig = {
      ...nextDraftBase,
      brief: '',
      referenceSlots: undefined,
      quickRequirements: undefined,
      promptVariants: undefined,
      promptPlanSignature: undefined,
      conversation: undefined,
      productBatches: current.productBatches,
      activeProductBatchId: undefined,
    };
    setPromptStatus('idle');
    setPromptError(undefined);
    setSelectedHistoryId(undefined);
    setPlanMode(resolvePlanModeForDraft(selectedSkill, nextDraft));
    persistDraft(nextDraft, {}, { referencedAssetIds: [] }, []);
    onPersistState?.();
  }

  function renameProductBatch(batchId: string, title: string) {
    const nextBatches = (draft.productBatches ?? []).map((batch) => (
      batch.id === batchId ? { ...batch, title, updatedAt: new Date().toISOString() } : batch
    ));
    const nextDraft = { ...draft, productBatches: nextBatches };
    skillDraftsRef.current[imageSkillDraftContextKey(nextDraft)] = nextDraft;
    setDraft(nextDraft);
    onPatchNode(node.id, {
      generationConfig: generationConfig ? {
        ...generationConfig,
        imageSkill: nextDraft,
      } : generationConfig,
    });
  }

  function deleteProductBatch(batchId: string) {
    if (taskInFlight) {
      pushToast({
        title: '当前任务正在运行',
        detail: '请先停止生成，完成后再删除产品批次。',
        tone: 'info',
      });
      return;
    }
    const batches = draft.productBatches ?? [];
    if (batches.length <= 1) {
      pushToast({
        title: '至少保留一个产品批次',
        detail: '请先新建其他产品后再删除当前批次。',
        tone: 'info',
      });
      return;
    }
    const target = batches.find((batch) => batch.id === batchId);
    if (!target) return;
    setPendingDeleteBatchId(target.id);
  }

  function confirmDeleteProductBatch() {
    const batchId = pendingDeleteBatchId;
    if (!batchId) return;
    setPendingDeleteBatchId(undefined);
    const batches = draft.productBatches ?? [];
    const target = batches.find((batch) => batch.id === batchId);
    if (!target || batches.length <= 1) return;
    invalidateAssistantReferenceRequest();
    const nextBatches = batches.filter((batch) => batch.id !== batchId);
    const nextActive = [...nextBatches]
      .sort((left, right) => productBatchContentScore(right, node.generationHistory ?? [])
        - productBatchContentScore(left, node.generationHistory ?? [])
        || right.updatedAt.localeCompare(left.updatedAt))[0];
    if (!nextActive) return;
    const nextHistory = (node.generationHistory ?? []).filter((item) => item.productBatchId !== batchId);
    const recoveredVariants = restoreImageSkillPromptVariantsFromHistory(
      nextActive.draft.promptVariants,
      nextActive.id,
      nextHistory,
    );
    const nextDraft = {
      ...nextActive.draft,
      ...(recoveredVariants ? { promptVariants: recoveredVariants } : {}),
      productBatches: nextBatches,
      activeProductBatchId: nextActive.id,
    };
    skillDraftsRef.current[imageSkillDraftContextKey(nextDraft)] = nextDraft;
    setDraft(nextDraft);
    setPromptStatus(nextDraft.promptVariants?.length ? 'success' : 'idle');
    setSelectedHistoryId(undefined);
    onPatchNode(node.id, {
      generationHistory: nextHistory,
      referencedAssetIds: nextActive.referenceAssetIds,
      generationConfig: generationConfig ? {
        ...generationConfig,
        ...(nextActive.generation ?? {}),
        imageSkill: nextDraft,
      } : generationConfig,
    });
    onPersistState?.();
    void onReplaceHistoryArchive?.(nextHistory);
    pushToast({
      title: '产品批次已删除',
      detail: nextActive.referenceAssetIds.length || nextActive.draft.promptVariants?.length
        ? `已移除“${target.title}”，已切换到有内容的产品批次。`
        : `已移除“${target.title}”及其生成记录，当前没有可展示的生成内容。`,
      tone: 'success',
    });
  }

  function selectSkill(skill: ImageSkillDefinition) {
    if (skill.kind === 'prompt-diagnosis' && onOpenPromptDiagnostic) {
      onOpenPromptDiagnostic(draft.brief.trim() || node.prompt?.trim());
      return;
    }
    if (skill.id !== FREE_GENERATE_IMAGE_SKILL.id) {
      const nextRecentSkillIds = [skill.id, ...recentSkillIds.filter((id) => id !== skill.id)]
        .slice(0, MAX_RECENT_SKILLS);
      setRecentSkillIds(nextRecentSkillIds);
      writePersistedImageSkillIds(RECENT_SKILLS_STORAGE_KEY, nextRecentSkillIds);
    }
    if (skill.id === draft.skillId) return;
    invalidateAssistantReferenceRequest();

    // Pending Skill drafts stay outside product batches. Existing generated
    // batches are still synced before switching so their edits are preserved.
    const currentDraft = generationConfig
      ? syncPersistedProductBatch(draft, allReferenceAssetIds, generationConfig)
      : draft;
    skillDraftsRef.current[imageSkillDraftContextKey(currentDraft)] = currentDraft;
    const savedDraft = skillDraftsRef.current[`${skill.id}@${skill.version}`];
    const preparedDraft = prepareImageSkillDraftForSwitch({
      currentDraft,
      targetSkill: skill,
      cachedDraft: savedDraft,
    });
    const targetBatch = preparedDraft.productBatches?.find((batch) => (
      batch.id === preparedDraft.activeProductBatchId
    ));
    const recoveredVariants = targetBatch
      ? restoreImageSkillPromptVariantsFromHistory(
        preparedDraft.promptVariants,
        targetBatch.id,
        node.generationHistory ?? [],
      )
      : preparedDraft.promptVariants;
    const nextDraft = recoveredVariants === preparedDraft.promptVariants
      ? preparedDraft
      : { ...preparedDraft, promptVariants: recoveredVariants };
    setPlanMode(resolvePlanModeForDraft(skill, nextDraft));
    setGenerationSettingsOpen(false);
    const generationDefaults = targetBatch?.generation ?? (skill.defaultOutput === 'none' ? {} : {
      aspectRatio: skill.defaultAspectRatio,
      imageSize: skill.defaultImageSize,
      count: skill.defaultCount,
    });
    if (skill.id === 'conversation-edit') {
      const latestResultAssetId = node.generationHistory?.find((item) => item.status === 'success' && item.assetId)?.assetId;
      if (latestResultAssetId) {
        nextDraft.referenceSlots = {
          ...nextDraft.referenceSlots,
          product: latestResultAssetId,
        };
        persistDraft(nextDraft, generationDefaults, {
          referencedAssetIds: uniqueAssetIds(directReferenceAssetIds, [latestResultAssetId]),
        });
        onPersistState?.();
        return;
      }
    }
    const nextReferenceAssetIds = savedDraftReferenceAssetIds(nextDraft);
    persistDraft(nextDraft, generationDefaults, {
      referencedAssetIds: nextReferenceAssetIds,
    }, nextReferenceAssetIds);
    onPersistState?.();
  }

  function getSkillDraftImpact(skill: ImageSkillDefinition): ImageSkillDraftImpact {
    if (skill.id === draft.skillId) {
      return {
        brief: '保留当前需求文本',
        prompt: draft.promptVariants?.length ? '保留当前 Prompt 方案' : '尚未生成 Prompt 方案',
        references: allReferenceAssetIds.length ? '保留当前关联的参考图' : '当前没有参考图',
      };
    }
    if (skill.kind === 'prompt-diagnosis') {
      return {
        brief: '将当前需求作为待诊断内容',
        prompt: '进入诊断工作区，不改写现有 Prompt',
        references: allReferenceAssetIds.length ? '参考图保留在当前任务中' : '无需参考图',
      };
    }
    const savedDraft = skillDraftsRef.current[`${skill.id}@${skill.version}`];
    return {
      brief: savedDraft
        ? '恢复该 Skill 上次编辑的需求草稿'
        : '使用新 Skill 的独立需求，不继承当前任务文本',
      prompt: savedDraft?.promptVariants?.length
        ? '恢复该 Skill 上次生成的 Prompt'
        : draft.promptVariants?.length
          ? '现有方案不迁移，需按新 Skill 重新生成'
          : '应用后按新 Skill 生成 Prompt',
      references: savedDraft?.referenceSlots
        ? '恢复该 Skill 上次使用的参考设置'
        : allReferenceAssetIds.length
          ? '现有参考图继续保留'
          : skill.referenceRecommended
            ? '建议应用后补充参考图'
            : '参考图为可选项',
    };
  }

  function updatePinnedSkills(nextPinnedIds: string[]) {
    const normalized = normalizePersistedImageSkillIds(nextPinnedIds, MAX_PINNED_SKILLS);
    setPinnedSkillIds(normalized);
    writePersistedImageSkillIds(PINNED_SKILLS_STORAGE_KEY, normalized);
  }

  function togglePinnedSkill(skillId: string) {
    if (pinnedSkillIds.includes(skillId)) {
      updatePinnedSkills(pinnedSkillIds.filter((id) => id !== skillId));
      return;
    }
    if (pinnedSkillIds.length >= MAX_PINNED_SKILLS) return;
    updatePinnedSkills([...pinnedSkillIds, skillId]);
  }

  function hasDraggedFiles(event: DragEvent<HTMLDivElement>) {
    return Array.from(event.dataTransfer.types).includes('Files');
  }

  function handleReferenceDragEnter(event: DragEvent<HTMLDivElement>) {
    if (!hasDraggedFiles(event)) return;
    event.preventDefault();
    event.stopPropagation();
    referenceDragDepthRef.current += 1;
    if (!referenceDropDisabled) setIsReferenceDragActive(true);
  }

  function handleReferenceDragOver(event: DragEvent<HTMLDivElement>) {
    if (!hasDraggedFiles(event)) return;
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = referenceDropDisabled ? 'none' : 'copy';
  }

  function handleReferenceDragLeave(event: DragEvent<HTMLDivElement>) {
    if (!hasDraggedFiles(event)) return;
    referenceDragDepthRef.current = Math.max(0, referenceDragDepthRef.current - 1);
    if (!referenceDragDepthRef.current) setIsReferenceDragActive(false);
  }

  function handleReferenceDrop(event: DragEvent<HTMLDivElement>) {
    if (!hasDraggedFiles(event)) return;
    event.preventDefault();
    event.stopPropagation();
    referenceDragDepthRef.current = 0;
    setIsReferenceDragActive(false);
    if (referenceDropDisabled) return;
    void handleReferenceUpload({ files: Array.from(event.dataTransfer.files) });
  }

  function openReferenceUpload() {
    fileInputRef.current?.click();
  }

  function invalidateAssistantReferenceRequest() {
    assistantReferenceRevisionRef.current += 1;
    assistantAbortControllerRef.current?.abort();
    assistantAbortControllerRef.current = undefined;
    setPromptStatus('idle');
    setPromptError(undefined);
  }

  async function handleReferenceUpload(
    event: ChangeEvent<HTMLInputElement> | { files: File[] },
  ) {
    const isDropUpload = 'files' in event;
    const files = (isDropUpload ? event.files : Array.from(event.target.files ?? []))
      .filter((file) => file.type.startsWith('image/'));
    if (!isDropUpload) event.target.value = '';
    if (!files.length) return;
    const availableSlots = Math.max(0, MAX_REFERENCE_ASSET_COUNT - allReferenceAssetIds.length);
    if (!availableSlots) return;
    invalidateAssistantReferenceRequest();
    setUploading(true);
    setUploadError(undefined);
    try {
      const assets = await Promise.all(files.slice(0, availableSlots).map(async (file) => {
        const dataUrl = await fileToDataUrl(file);
        const asset = await ensureImageAssetPreview({
          id: createAssetId('skill-reference'),
          name: file.name,
          mimeType: file.type || 'image/png',
          dataUrl,
          createdAt: new Date().toISOString(),
        });
        await saveImageAsset(asset);
        return asset;
      }));
      const nextReferenceAssetIds = uniqueAssetIds(
        allReferenceAssetIds,
        assets.map((asset) => asset.id),
      );
      const assigningFirstPrimary = !productAssetId && Boolean(assets[0]);
      const replacingProductContext = assigningFirstPrimary && Boolean(draft.promptVariants?.length);
      const nextDraftBase: CanvasImageSkillConfig = {
        ...draft,
        ...(replacingProductContext ? {
          brief: '',
          quickRequirements: undefined,
          outputSpec: undefined,
          desiredPromptCount: selectedSkill.outputPolicy?.defaultCount
            ?? selectedSkill.assistantPolicy?.solutionCount
            ?? 1,
          desiredPromptCountMode: 'auto' as const,
        } : {}),
        referenceSlots: {
          ...draft.referenceSlots,
          ...(assigningFirstPrimary ? { product: assets[0].id } : {}),
        },
        ...(freeGeneration ? {} : {
          promptVariants: undefined,
          promptPlanSignature: undefined,
        }),
      };
      const nextDraft = freeGeneration
        ? replacingProductContext
          ? withConversation(nextDraftBase, [], true)
          : nextDraftBase
        : withConversation(
          nextDraftBase,
          replacingProductContext ? [] : nextDraftBase.conversation?.messages ?? [],
          replacingProductContext,
          {
            phase: 'recognizing',
            recognitionAssetSignature: imageSkillReferenceSignature(nextReferenceAssetIds),
            recognitionCompletedAt: undefined,
            recognitionAcceptedAt: undefined,
            planningStartedAt: undefined,
            visibleFactsContinuationUsed: undefined,
          },
        );
      const nextConversationDraft = freeGeneration
        ? withConversation(nextDraft, [
          ...(nextDraft.conversation?.messages ?? []),
          createConversationMessage(
            'assistant',
            '\u53c2\u8003\u56fe\u5df2\u52a0\u5165\u3002\u73b0\u5728\u53d1\u9001\u7b2c\u4e00\u7ec4\u63d0\u793a\u8bcd\uff0c\u6211\u4f1a\u7ed3\u5408\u8fd9\u4e9b\u7d20\u6750\u4e3a\u5b83\u51c6\u5907\u72ec\u7acb\u7684\u751f\u56fe\u4efb\u52a1\u3002',
            { status: 'ready', assetIds: nextReferenceAssetIds },
          ),
        ])
        : nextDraft;
      const persistedConversationDraft = persistDraft(nextConversationDraft, {}, {
        referencedAssetIds: nextReferenceAssetIds,
      }, nextReferenceAssetIds) ?? nextConversationDraft;
      onPersistState?.();
      if (!freeGeneration) {
        void sendAssistantMessage(
          '\u5df2\u4e0a\u4f20\u65b0\u7684\u53c2\u8003\u56fe\u7247\uff0c\u8bf7\u5148\u8bc6\u522b\u56fe\u7247\uff0c\u518d\u6839\u636e\u5f53\u524d Skill \u5224\u65ad\u8fd8\u9700\u8981\u786e\u8ba4\u54ea\u4e9b\u4fe1\u606f\u3002',
          {
            baseDraft: persistedConversationDraft,
            assetIds: nextReferenceAssetIds,
            preserveBrief: !replacingProductContext,
          },
        );
      }
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : '参考图上传失败，请重试。');
    } finally {
      setUploading(false);
    }
  }

  function setPrimaryReference(assetId: string) {
    if (productAssetId === assetId || !allReferenceAssetIds.includes(assetId)) return;
    invalidateAssistantReferenceRequest();
    const nextSlots = { ...draft.referenceSlots };
    (Object.keys(nextSlots) as Array<keyof typeof nextSlots>).forEach((slot) => {
      if (nextSlots[slot] === assetId) delete nextSlots[slot];
    });
    nextSlots.product = assetId;
    persistDraft({
      ...draft,
      referenceSlots: nextSlots,
      ...(freeGeneration ? {} : {
        promptVariants: undefined,
        promptPlanSignature: undefined,
      }),
    }, {}, {}, allReferenceAssetIds);
    onPersistState?.();
  }

  function removeReferenceAsset(assetId: string) {
    invalidateAssistantReferenceRequest();
    const nextSlots = { ...draft.referenceSlots };
    (Object.keys(nextSlots) as Array<keyof typeof nextSlots>).forEach((slot) => {
      if (nextSlots[slot] === assetId) delete nextSlots[slot];
    });
    const nextReferenceAssetIds = allReferenceAssetIds.filter((id) => id !== assetId);
    if (productAssetId === assetId && nextReferenceAssetIds.length) {
      nextSlots.product = nextReferenceAssetIds[0];
    }
    const removedLastReference = !nextReferenceAssetIds.length;
    const nextDraftBase: CanvasImageSkillConfig = {
      ...draft,
      ...(Object.keys(nextSlots).length ? { referenceSlots: nextSlots } : { referenceSlots: undefined }),
      ...(freeGeneration ? {} : {
        promptVariants: undefined,
        promptPlanSignature: undefined,
      }),
      ...(removedLastReference ? {
        brief: '',
        quickRequirements: undefined,
        outputSpec: undefined,
        desiredPromptCount: selectedSkill.outputPolicy?.defaultCount
          ?? selectedSkill.assistantPolicy?.solutionCount
          ?? 1,
        desiredPromptCountMode: 'auto' as const,
      } : {}),
    };
    const nextDraft = removedLastReference
      ? withConversation(nextDraftBase, [], true, { phase: 'idle' })
      : nextDraftBase;
    const sanitizedDraft = pruneImageSkillDraftReferences(nextDraft, nextReferenceAssetIds);
    let historyReferencesChanged = false;
    const nextGenerationHistory = (node.generationHistory ?? []).map((item) => {
      if (!item.referenceAssetIds?.includes(assetId)) return item;
      const belongsToCurrentBatch = currentProductBatchId
        ? item.productBatchId === currentProductBatchId
          || (!item.productBatchId && currentProductBatchId === draft.productBatches?.[0]?.id)
        : true;
      if (!belongsToCurrentBatch) return item;
      historyReferencesChanged = true;
      const referenceAssetIds = item.referenceAssetIds.filter((id) => id !== assetId);
      return {
        ...item,
        referenceAssetIds: referenceAssetIds.length ? referenceAssetIds : undefined,
      };
    });
    persistDraft(sanitizedDraft, {}, {
      referencedAssetIds: nextReferenceAssetIds,
      ...(historyReferencesChanged ? { generationHistory: nextGenerationHistory } : {}),
    }, nextReferenceAssetIds);
    if (historyReferencesChanged) {
      generationHistoryRef.current = nextGenerationHistory;
    }
    onPersistState?.();
    if (historyReferencesChanged && onReplaceHistoryArchive) {
      void onReplaceHistoryArchive(nextGenerationHistory).catch((error) => {
        console.error('Unable to remove reference image from image operations history archive', error);
      });
    }
  }

  function updatePromptInputs(nextDraft: CanvasImageSkillConfig) {
    setPromptStatus('idle');
    setPromptError(undefined);
    persistDraft({
      ...nextDraft,
      promptVariants: undefined,
      promptPlanSignature: undefined,
    });
  }

  function updateBrief(brief: string) {
    setBriefMigrationNotice(undefined);
    updatePromptInputs({
      ...draft,
      brief,
    });
  }

  function createConversationMessage(
    role: CanvasImageSkillConversationMessage['role'],
    content: string,
    metadata: Partial<Omit<CanvasImageSkillConversationMessage, 'id' | 'role' | 'content' | 'createdAt'>> = {},
  ): CanvasImageSkillConversationMessage {
    taskSequenceRef.current += 1;
    return {
      id: 'image-skill-message-' + Date.now() + '-' + taskSequenceRef.current,
      role,
      content,
      createdAt: new Date().toISOString(),
      ...metadata,
    };
  }

  function withConversation(
    base: CanvasImageSkillConfig,
    messages: CanvasImageSkillConversationMessage[],
    newSession = false,
    flowPatch: Partial<Pick<
      CanvasImageSkillConversation,
      | 'phase'
      | 'recognitionAssetSignature'
      | 'recognitionCompletedAt'
      | 'recognitionAcceptedAt'
      | 'planningStartedAt'
      | 'visibleFactsContinuationUsed'
    >> = {},
  ): CanvasImageSkillConfig {
    const contextSkill = allAvailableSkills.find((skill) => skill.id === base.skillId)
      ?? resolveImageSkill(base.skillId);
    const contextMatches = conversationMatchesSkill(base, contextSkill);
    const sessionId = !newSession && contextMatches && base.conversation
      ? base.conversation.sessionId ?? base.conversation.id
      : createImageSkillSessionId(node.id, contextSkill);
    const previousConversation = !newSession && contextMatches ? base.conversation : undefined;
    return {
      ...base,
      skillVersion: contextSkill.version,
      contextSignature: imageSkillContextSignature(contextSkill),
      conversation: {
        id: sessionId,
        sessionId,
        assistantId: IMAGE_SKILL_ASSISTANT_ID,
        skillId: contextSkill.id,
        skillVersion: contextSkill.version,
        ...(previousConversation?.phase ? { phase: previousConversation.phase } : {}),
        ...(previousConversation?.recognitionAssetSignature
          ? { recognitionAssetSignature: previousConversation.recognitionAssetSignature }
          : {}),
        ...(previousConversation?.recognitionCompletedAt
          ? { recognitionCompletedAt: previousConversation.recognitionCompletedAt }
          : {}),
        ...(previousConversation?.recognitionAcceptedAt
          ? { recognitionAcceptedAt: previousConversation.recognitionAcceptedAt }
          : {}),
        ...(previousConversation?.planningStartedAt
          ? { planningStartedAt: previousConversation.planningStartedAt }
          : {}),
        ...(previousConversation?.visibleFactsContinuationUsed
          ? { visibleFactsContinuationUsed: true }
          : {}),
        ...flowPatch,
        messages: messages.slice(-48),
        updatedAt: new Date().toISOString(),
      },
    };
  }

  function resetCurrentSkillSession() {
    if (taskInFlight || !generationConfig) return;
    invalidateAssistantReferenceRequest();
    const current = syncPersistedProductBatch(draft, allReferenceAssetIds, generationConfig);
    const sessionDraft = withConversation({
      ...stripProductBatchState(current),
      brief: '',
      referenceSlots: undefined,
      quickRequirements: undefined,
      promptVariants: undefined,
      promptPlanSignature: undefined,
      outputSpec: undefined,
      desiredPromptCount: selectedSkill.outputPolicy?.defaultCount
        ?? selectedSkill.assistantPolicy?.solutionCount
        ?? 1,
      desiredPromptCountMode: 'auto',
      conversation: undefined,
    }, [], true);
    const nextDraft: CanvasImageSkillConfig = {
      ...sessionDraft,
      productBatches: current.productBatches,
      activeProductBatchId: undefined,
    };
    persistDraft(nextDraft, {}, { referencedAssetIds: [] }, []);
    setPromptStatus('idle');
    setPromptError(undefined);
    setSelectedHistoryId(undefined);
    setPendingFreeTaskConfirmation(undefined);
    setPlanMode(resolvePlanModeForDraft(selectedSkill, nextDraft));
    setMobilePane('task');
  }

  function confirmFreeTaskPlan() {
    const pending = pendingFreeTaskConfirmation;
    if (!pending) return;
    const promptVariants = pending.replaceExisting
      ? pending.variants
      : appendFreePromptVariants(draft.promptVariants, pending.variants);
    persistDraft({
      ...draft,
      promptVariants,
      desiredPromptCount: pending.variants.length,
      outputSpec: { mode: 'alternatives', unitLabel: '组', count: pending.variants.length, countSource: 'user' },
    });
    setPendingFreeTaskConfirmation(undefined);
  }

  function cancelFreeTaskPlan() {
    setPendingFreeTaskConfirmation(undefined);
  }

  async function sendAssistantMessage(
    content: string,
    options: {
      baseDraft?: CanvasImageSkillConfig;
      assetIds?: string[];
      preserveBrief?: boolean;
      replaceFreeTasks?: boolean;
      action?: ImageSkillAssistantAction;
    } = {},
  ) {
    if (promptStatus === 'running' && assistantAbortControllerRef.current) return;
    pendingAutoGenerationPlanSignatureRef.current = undefined;
    const baseDraft = options.baseDraft ?? draft;
    const requestSkill = allAvailableSkills.find((skill) => skill.id === baseDraft.skillId)
      ?? resolveImageSkill(baseDraft.skillId);
    const freeRequest = requestSkill.id === FREE_GENERATE_IMAGE_SKILL.id;
    const refreshReferenceAndPlan = !freeRequest && isImageSkillRefreshAction(options.action);
    const requestBaseDraft = freeRequest && options.replaceFreeTasks
      ? { ...baseDraft, promptVariants: undefined }
      : freeRequest
        ? baseDraft
        : refreshReferenceAndPlan
          ? {
            ...baseDraft,
            skillVersion: requestSkill.version,
            contextSignature: imageSkillContextSignature(requestSkill),
          }
        : {
          ...baseDraft,
          skillVersion: requestSkill.version,
          contextSignature: imageSkillContextSignature(requestSkill),
          promptVariants: undefined,
          promptPlanSignature: undefined,
        };
    taskSequenceRef.current += 1;
    const requestId = 'image-skill-assistant-'
      + node.id
      + '-'
      + Date.now()
      + '-'
      + taskSequenceRef.current;
    const attachedAssetIds = uniqueAssetIds(options.assetIds ?? allReferenceAssetIds);
    assistantAbortControllerRef.current?.abort();
    const assistantAbortController = new AbortController();
    assistantAbortControllerRef.current = assistantAbortController;
    const assistantReferenceRevision = assistantReferenceRevisionRef.current;
    const requestReferencesAreCurrent = () => (
      assistantAbortControllerRef.current === assistantAbortController
      && !assistantAbortController.signal.aborted
      && assistantReferenceRevisionRef.current === assistantReferenceRevision
      && isImageSkillReferenceRequestCurrent(
        attachedAssetIds,
        currentReferenceAssetIdsRef.current,
      )
    );
    const request = refreshReferenceAndPlan
      ? IMAGE_SKILL_REFRESH_ACTION_REQUEST
      : content.trim() || '\u8bf7\u8bc6\u522b\u6211\u521a\u4e0a\u4f20\u7684\u56fe\u7247\uff0c\u5e76\u6839\u636e\u5f53\u524d Skill \u544a\u8bc9\u6211\u8fd8\u9700\u8981\u8865\u5145\u54ea\u4e9b\u4fe1\u606f\u3002';
    const referenceSignature = imageSkillReferenceSignature(attachedAssetIds);
    const currentPhase = resolveImageSkillConversationPhase(baseDraft);
    const planningRequested = !freeRequest && (
      refreshReferenceAndPlan || isImageSkillPlanningStartRequest(request)
    );
    const recognitionRetryRequested = !freeRequest
      && !refreshReferenceAndPlan
      && isImageSkillRecognitionRetryRequest(request);
    const persistAssistantDraft = (
      nextDraft: CanvasImageSkillConfig,
      generationPatch: Partial<NonNullable<CanvasNodeData['generationConfig']>> = {},
      nodePatch: Partial<CanvasNodeData> = {},
    ) => requestReferencesAreCurrent()
      ? persistDraft(nextDraft, generationPatch, nodePatch, attachedAssetIds)
      : undefined;
    let recognitionIsCurrent = hasCurrentImageSkillRecognition(baseDraft.conversation, referenceSignature);
    const referenceContextChanged = Boolean(
      attachedAssetIds.length
      && baseDraft.conversation?.recognitionAssetSignature
      && baseDraft.conversation.recognitionAssetSignature !== referenceSignature,
    );
    const visibleFactsContinuationRequested = isImageSkillVisibleFactsContinuationRequest(request);
    const visibleFactsContinuationAlreadyUsed = Boolean(
      baseDraft.conversation?.visibleFactsContinuationUsed,
    );
    const visibleFactsContinuation = visibleFactsContinuationRequested && !visibleFactsContinuationAlreadyUsed;
    const visibleFactsContinuationBlocked = visibleFactsContinuationRequested && visibleFactsContinuationAlreadyUsed;
    const visibleFactsContinuationInstruction = visibleFactsContinuation
      ? [
        '',
        'OPERATOR CONFIRMATION: The operator explicitly chose to proceed using only facts visible in the current reference image and facts already confirmed in this conversation.',
        'Do not ask for brand, model, dimensions, material, platform, official claims, or other unavailable facts again. Keep every unavailable fact unknown and do not invent it.',
        'Return the complete executable deliverable now. Preserve the attached product identity in every item and reuse the cached recognition instead of returning another recognition report.',
      ].join('\n')
      : '';
    const operatorBrief = stripTransientImageSkillAssistantCommands(baseDraft.brief);
    const nextBrief = refreshReferenceAndPlan || options.preserveBrief === false
      ? operatorBrief
      : !operatorBrief || operatorBrief === request
        ? request
        : operatorBrief + '\n' + request;
    const previousMessages = conversationMatchesSkill(baseDraft, requestSkill)
      ? baseDraft.conversation?.messages ?? []
      : [];
    // Replanning must reuse the accepted answers and constraints from the
    // existing conversation instead of reopening the recognition workflow.
    const modelContextMessages = previousMessages;
    const previousReferenceMessage = [...previousMessages]
      .reverse()
      .find((message) => message.role === 'assistant'
        && (message.findings?.length || message.imageSummary?.title));
    const previousReferenceFindings = previousReferenceMessage?.findings ?? [];
    const previousReferenceSummary = previousReferenceMessage?.imageSummary;
    const legacyRecognitionIsCurrent = Boolean(
      !recognitionIsCurrent
      && !baseDraft.conversation?.recognitionCompletedAt
      && !referenceContextChanged
      && !recognitionRetryRequested
      && referenceSignature
      && (previousReferenceMessage
        || hasSuccessfulImageSkillVisionExchange(baseDraft.conversation, referenceSignature)),
    );
    if (legacyRecognitionIsCurrent) recognitionIsCurrent = true;
    const hasReferenceAssets = attachedAssetIds.length > 0;
    const shouldSendReferenceImages = shouldSendImageSkillReferenceImages({
      hasReferenceAssets,
      freeGeneration: freeRequest,
      recognitionIsCurrent,
      recognitionRetryRequested,
      referenceContextChanged,
    });
    const recognitionContextInstruction = recognitionIsCurrent && !recognitionRetryRequested
      ? [
        '',
        '[CACHED RECOGNITION — DO NOT RESTART VISION WORKFLOW]',
        `Recognized summary: ${JSON.stringify(previousReferenceSummary ?? {})}`,
        `Verified visible findings: ${JSON.stringify(previousReferenceFindings)}`,
        'The current reference set has already been recognized. The image is intentionally not uploaded again for this follow-up. Use the cached findings as the visual evidence and product-identity boundary.',
        'Do not ask the operator to re-recognize the image. Do not return another imageSummary or repeat the recognition report.',
        '[END CACHED RECOGNITION]',
      ].join('\n')
      : '';
    const defaultOutputSpec = refreshReferenceAndPlan
      ? resolveImageSkillRefreshOutputSpec(requestSkill, requestBaseDraft)
      : resolveImageSkillOutputSpec(
        requestSkill,
        {
          ...requestBaseDraft,
          brief: nextBrief,
          ...(baseDraft.desiredPromptCountMode === 'manual'
            ? {}
            : { outputSpec: undefined }),
        },
        request,
      );
    const requestDeclaredOutputSpec = refreshReferenceAndPlan
      ? undefined
      : inferImageSkillSequenceSpec(request, 'user');
    const skillDeclaredOutputSpec = inferImageSkillSequenceSpec(
      [requestSkill.title, requestSkill.shortTitle, requestSkill.description, requestSkill.instruction].join('\n'),
      'skill',
    );
    const declaredOutputSpec = refreshReferenceAndPlan
      ? defaultOutputSpec.countSource === 'default' ? undefined : defaultOutputSpec
      : requestDeclaredOutputSpec ?? skillDeclaredOutputSpec;
    const freeFallbackVariants = freeRequest
      ? createFreePromptVariants(
        request,
        requestBaseDraft.promptVariants?.length ?? 0,
        attachedAssetIds,
      )
      : [];
    const requestedOutputSpec = freeRequest
      ? {
        mode: 'alternatives' as const,
        unitLabel: '\u7ec4',
        count: Math.max(1, freeFallbackVariants.length),
        countSource: 'user' as const,
      }
      : declaredOutputSpec ?? defaultOutputSpec;
    const enforceOutputCount = freeRequest
      || Boolean(declaredOutputSpec)
      || requestedOutputSpec.countSource === 'skill'
      || requestedOutputSpec.countSource === 'manual';
    const promptCount = requestedOutputSpec.count;
    const refreshKeepsExistingPlan = refreshReferenceAndPlan && Boolean(baseDraft.promptVariants?.length);
    const planningPhaseInstruction = refreshReferenceAndPlan
      ? [
        '',
        '[REPLAN FROM ACCEPTED CONTEXT — FORWARD-ONLY]',
        'The operator explicitly requested a new executable plan based on the current accepted context.',
        'Preserve cached image recognition, every confirmed answer, the operator brief, business constraints, product identity, and the current output contract. Do not restart recognition and do not ask the operator to reconfirm facts already present in the conversation.',
        enforceOutputCount
          ? `Replace the previous plan with a complete new ${requestedOutputSpec.count}${requestedOutputSpec.unitLabel} sequence now, with one directly usable image prompt for every item.`
          : 'Replace the previous plan with a complete new Skill deliverable now, with one directly usable image prompt for every required item.',
        'Make the new plan meaningfully different from the previous one while remaining inside the accepted facts and active Skill. Ask only when a genuinely new required business fact is absent.',
        '[END REPLAN FROM ACCEPTED CONTEXT]',
      ].join('\n')
      : planningRequested
        ? [
        '',
        '[PLANNING PHASE — FORWARD-ONLY]',
        'The operator has explicitly started the Skill deliverable planning phase.',
        'Image recognition is complete and accepted. Do not return to recognition or ask for recognition confirmation.',
        enforceOutputCount
          ? `Return the complete ${requestedOutputSpec.count}${requestedOutputSpec.unitLabel} sequence now, with one directly usable image prompt for every item.`
          : `Derive the complete deliverable structure from the active Skill now, then return one directly usable image prompt for every required item. Do not collapse multiple Skill deliverables into one generic plan.`,
        'If a genuinely required business fact is still missing, ask only that exact fact. Never suggest re-recognizing the image.',
        '[END PLANNING PHASE]',
          ].join('\n')
        : '';
    const existingPlanContractError = baseDraft.promptVariants?.length
      ? validateImageSkillExecutionPlan(requestSkill, baseDraft, attachedAssetIds)
      : undefined;
    const existingPlanIsCurrent = !existingPlanContractError
      && baseDraft.skillVersion === requestSkill.version
      && baseDraft.promptPlanSignature === imageSkillPlanSignature(
        requestSkill,
        { ...baseDraft, skillVersion: requestSkill.version },
        attachedAssetIds,
      );
    const existingPromptVariants = refreshReferenceAndPlan
      ? []
      : freeRequest
        ? requestBaseDraft.promptVariants ?? []
        : existingPlanIsCurrent
          ? baseDraft.promptVariants ?? []
          : [];
    const incompleteExistingSequence = !freeRequest
      && existingPromptVariants.length > 0
      && (!enforceOutputCount
        || requestedOutputSpec.mode === 'sequence' && existingPromptVariants.length !== promptCount);
    const userMessage = createConversationMessage('user', request, {
      ...(attachedAssetIds.length ? { assetIds: attachedAssetIds } : {}),
    });
    const requestTimestamp = new Date().toISOString();
    const requestedPhase = recognitionRetryRequested || referenceContextChanged
      ? 'recognizing'
      : planningRequested
        ? 'planning'
        : currentPhase;
    const shouldClearPromptVariantsForRequest = !freeRequest && !refreshReferenceAndPlan
      || incompleteExistingSequence;
    const nextRequestDraft = withConversation({
      ...requestBaseDraft,
      brief: nextBrief,
      desiredPromptCount: refreshKeepsExistingPlan
        ? baseDraft.desiredPromptCount ?? promptCount
        : promptCount,
      desiredPromptCountMode: baseDraft.desiredPromptCountMode ?? 'auto',
      outputSpec: refreshKeepsExistingPlan
        ? baseDraft.outputSpec ?? requestedOutputSpec
        : requestedOutputSpec,
      ...(shouldClearPromptVariantsForRequest ? {
        promptVariants: undefined,
        promptPlanSignature: undefined,
      } : {}),
    }, [...previousMessages, userMessage], false, {
      phase: requestedPhase,
      ...(referenceSignature ? { recognitionAssetSignature: referenceSignature } : {}),
      ...(legacyRecognitionIsCurrent && previousReferenceMessage
        ? { recognitionCompletedAt: previousReferenceMessage.createdAt }
        : {}),
      ...((recognitionRetryRequested || referenceContextChanged) ? {
        recognitionCompletedAt: undefined,
        recognitionAcceptedAt: undefined,
        planningStartedAt: undefined,
        visibleFactsContinuationUsed: undefined,
      } : {}),
      ...((visibleFactsContinuationRequested || planningRequested) ? {
        recognitionAcceptedAt: requestTimestamp,
      } : {}),
      ...(planningRequested ? { planningStartedAt: requestTimestamp } : {}),
      ...(visibleFactsContinuationRequested ? { visibleFactsContinuationUsed: true } : {}),
    });
    const requestDraft = nextRequestDraft;
    const assistantPlanningDraft = existingPromptVariants.length
        ? { ...requestDraft, promptVariants: existingPromptVariants }
        : requestDraft;
    const fallbackVariants = freeRequest ? freeFallbackVariants : [];
    setBriefMigrationNotice(undefined);
    setPromptStatus('running');
    setPromptError(undefined);
    persistAssistantDraft(requestDraft);

    if (visibleFactsContinuationBlocked) {
      const blockedMessage = createConversationMessage(
        'assistant',
        '已经采用当前图片中的可见信息，不需要再次确认或重新识别。请直接补充当前 Skill 明确要求的业务信息。',
        {
          status: 'needs-input',
          missingFields: ['当前 Skill 仍要求的必要信息'],
        },
      );
      persistAssistantDraft(withConversation(requestDraft, [
        ...requestDraft.conversation!.messages,
        blockedMessage,
      ]));
      setPromptStatus('success');
      return;
    }

    if (!promptProviderReady || !promptProvider) {
      const hasImages = attachedAssetIds.length > 0;
      const assistantMessage = createConversationMessage(
        'assistant',
        freeRequest
          ? '\u672a\u8fde\u63a5 AI \u52a9\u624b\uff0c\u5df2\u5c06\u672c\u7ec4\u539f\u59cb\u63d0\u793a\u8bcd\u52a0\u5165\u53f3\u4fa7\u81ea\u7531\u4efb\u52a1\u3002'
          : hasImages
          ? '\u5c1a\u672a\u8fde\u63a5\u53ef\u7528\u7684\u591a\u6a21\u6001\u8bed\u8a00\u6a21\u578b\uff0c\u6682\u65f6\u65e0\u6cd5\u8bc6\u522b\u4e0a\u4f20\u7684\u56fe\u7247\u3002\u8bf7\u5148\u5728 API \u8bbe\u7f6e\u4e2d\u914d\u7f6e\u652f\u6301\u770b\u56fe\u7684\u6a21\u578b\u3002'
          : '\u6587\u672c\u6a21\u578b\u5c1a\u672a\u8fde\u63a5\uff0c\u65e0\u6cd5\u6267\u884c\u5f53\u524d Skill\u3002\u7cfb\u7edf\u4e0d\u4f1a\u7528\u672c\u5730\u6a21\u677f\u4ee3\u66ff Skill \u7ed3\u679c\u3002',
        { status: freeRequest ? 'ready' : 'error' },
      );
      if (freeRequest) {
        const confirmationDraft = options.replaceFreeTasks
          ? { ...requestDraft, promptVariants: baseDraft.promptVariants }
          : requestDraft;
        persistAssistantDraft(withConversation(confirmationDraft, [...requestDraft.conversation!.messages, {
          ...assistantMessage,
          content: `已整理 ${fallbackVariants.length} 组任务，请确认后写入右侧方案。`,
        }]));
        setPendingFreeTaskConfirmation({ variants: fallbackVariants, replaceExisting: Boolean(options.replaceFreeTasks) });
        setPromptStatus('success');
        return;
      }
      const nextVariants = freeRequest
        ? appendFreePromptVariants(requestDraft.promptVariants, fallbackVariants)
        : undefined;
      const resultDraft: CanvasImageSkillConfig = {
        ...withConversation(requestDraft, [...requestDraft.conversation!.messages, assistantMessage]),
        ...(nextVariants?.length
          ? { promptVariants: nextVariants }
          : refreshReferenceAndPlan && requestDraft.promptVariants?.length
            ? {
              promptVariants: requestDraft.promptVariants,
              promptPlanSignature: requestDraft.promptPlanSignature,
            }
            : { promptVariants: undefined }),
      };
      persistAssistantDraft(nextVariants?.length && !freeRequest
        ? withCurrentImageSkillPlan(requestSkill, resultDraft, nextVariants, attachedAssetIds)
        : resultDraft);
      setPromptStatus(freeRequest ? 'success' : 'error');
      setPromptError(freeRequest
        ? undefined
        : hasImages
        ? '\u5f53\u524d\u8bed\u8a00\u6a21\u578b\u670d\u52a1\u672a\u8fde\u63a5\uff0c\u65e0\u6cd5\u6267\u884c\u56fe\u7247\u8bc6\u522b\u3002'
        : '\u5f53\u524d\u8bed\u8a00\u6a21\u578b\u670d\u52a1\u672a\u8fde\u63a5\uff0c\u65e0\u6cd5\u6267\u884c Skill\u3002');
      return;
    }

    try {
      const attachments = shouldSendReferenceImages
        ? await imageSkillAssistantAttachments(requestDraft, attachedAssetIds)
        : [];
      if (!requestReferencesAreCurrent()) return;
      if (shouldSendReferenceImages && attachedAssetIds.length && !attachments.length) {
        throw new Error('\u65e0\u6cd5\u4ece\u672c\u5730\u8d44\u4ea7\u5e93\u8bfb\u53d6\u56fe\u7247\uff0c\u8bf7\u91cd\u65b0\u4e0a\u4f20\u540e\u518d\u8bd5\u3002');
      }
      const response = await callLLMWithProviderFallback({
        provider: promptProvider.providerType,
        baseUrl: promptProvider.baseUrl,
        apiKey: promptProvider.apiKey,
        model: promptProvider.model,
        messages: [
          {
            role: 'system',
            content: buildImageSkillAssistantRequest(
              requestSkill,
              assistantPlanningDraft,
              attachedAssetIds.length,
              promptCount,
              requestedOutputSpec,
              enforceOutputCount,
            )
              + visibleFactsContinuationInstruction
              + recognitionContextInstruction
              + planningPhaseInstruction,
          },
          ...modelContextMessages.map((message) => ({
            role: message.role,
            content: message.content,
          })),
          {
            role: 'user' as const,
            content: request,
            ...(attachments.length ? { images: attachments } : {}),
          },
        ],
        temperature: 0.45,
        maxTokens: enforceOutputCount
          ? Math.min(18000, Math.max(7600, promptCount * 1200))
          : 18000,
        timeoutMs: 120000,
        signal: assistantAbortController.signal,
        requestId,
      }, promptFallbackProvider);
      if (!requestReferencesAreCurrent()) return;
      if (!response.ok || !response.content?.trim()) {
        throw new Error(response.error || '\u591a\u6a21\u6001\u8bed\u8a00\u6a21\u578b\u6ca1\u6709\u8fd4\u56de\u6709\u6548\u7684 Skill \u54cd\u5e94\u3002');
      }
      let parsed = parseImageSkillAssistantResponse(response.content, fallbackVariants, MAX_IMAGE_SKILL_PLAN_COUNT);
      if (hasReferenceAssets) {
        const referenceSummary = parsed.imageSummary
          ?? previousReferenceSummary;
        const summaryFinding = referenceSummary?.title
          ? `识别对象：${referenceSummary.title}${referenceSummary.subtitle ? `；${referenceSummary.subtitle}` : ''}`
          : '';
        const attachmentBoundaryFinding = attachments[0]?.name
          ? `已读取参考素材：${attachments[0].name}；未确认的品牌、规格和功能保持未知。`
          : '识别边界：仅使用当前参考图可见信息，未确认的品牌、规格和功能保持未知。';
        parsed = {
          ...parsed,
          ...(referenceSummary ? { imageSummary: referenceSummary } : {}),
          imageFindings: parsed.imageFindings.length
            ? parsed.imageFindings
            : previousReferenceFindings.length
              ? previousReferenceFindings
              : summaryFinding
                ? [summaryFinding]
                : [attachmentBoundaryFinding],
        };
      }
      if (!freeRequest && parsed.stage === 'needs-input') {
        const groundedChoices = filterImageSkillQuickReplyGroupsBySkill(
          parsed.quickReplyGroups,
          parsed.quickReplies,
          requestSkill,
        );
        parsed = {
          ...parsed,
          quickReplyGroups: groundedChoices.groups,
          quickReplies: groundedChoices.quickReplies,
        };
      }
      const assistantResolvedCount = Math.max(
        parsed.prompts.length,
        parsed.outputSpec?.count ?? 0,
        1,
      );
      let resolvedOutputSpec = parsed.stage === 'ready' && parsed.prompts.length
        ? {
          mode: parsed.outputSpec?.mode
            ?? (parsed.prompts.length > 1 ? 'sequence' : requestedOutputSpec.mode),
          unitLabel: parsed.outputSpec?.unitLabel ?? requestedOutputSpec.unitLabel,
          count: enforceOutputCount ? requestedOutputSpec.count : parsed.prompts.length,
          countSource: 'assistant' as const,
        }
        : {
          mode: parsed.outputSpec?.mode ?? requestedOutputSpec.mode,
          unitLabel: parsed.outputSpec?.unitLabel ?? requestedOutputSpec.unitLabel,
          count: enforceOutputCount ? requestedOutputSpec.count : assistantResolvedCount,
          countSource: 'assistant' as const,
        };
      if (visibleFactsContinuation && parsed.stage === 'needs-input') {
        resolvedOutputSpec = {
          ...requestedOutputSpec,
          countSource: 'assistant',
        };
      }
      const continuationConfirmation = existingPromptVariants.length > 0
        && resolvedOutputSpec.mode === 'sequence'
        && parsed.stage === 'needs-input'
        && isImageSkillContinuationConfirmation(parsed);
      if (continuationConfirmation) {
        parsed = {
          ...parsed,
          stage: 'ready',
          reply: '',
          prompts: parsed.prompts.length
            ? parsed.prompts
            : existingPromptVariants,
          missingFields: [],
          quickReplies: [],
        };
      }
      let authoritativeReferenceFindings = hasReferenceAssets
        ? parsed.imageFindings.length
          ? parsed.imageFindings
          : previousReferenceFindings.length
            ? previousReferenceFindings
            : [REFERENCE_PRODUCT_IDENTITY_RULE]
        : [];
      if (hasReferenceAssets && parsed.stage === 'ready' && parsed.prompts.length) {
        parsed = {
          ...parsed,
          prompts: anchorImageSkillVariantsToReference(
            parsed.prompts,
            authoritativeReferenceFindings,
          ),
        };
      }
      const firstCountMismatch = parsed.stage === 'ready'
        && parsed.prompts.length > 0
        && parsed.prompts.length !== resolvedOutputSpec.count;
      const firstPromptMismatch = parsed.stage === 'ready'
        && parsed.prompts.length === 0;
      const firstReferenceMismatch = hasReferenceAssets
        && parsed.stage === 'ready'
        && (!authoritativeReferenceFindings.length
          || !imageSkillVariantsMatchReferenceFindings(parsed.prompts, authoritativeReferenceFindings));
      const firstContinuationBlocked = visibleFactsContinuation && parsed.stage === 'needs-input';
      const firstPlanningBlocked = planningRequested
        && parsed.stage === 'needs-input'
        && parsed.missingFields.every(isGenericImageSkillConfirmationField);
      if (firstCountMismatch
        || firstPromptMismatch
        || firstReferenceMismatch
        || firstContinuationBlocked
        || firstPlanningBlocked) {
        const repairResponse = await callLLMWithProviderFallback({
          provider: promptProvider.providerType,
          baseUrl: promptProvider.baseUrl,
          apiKey: promptProvider.apiKey,
          model: promptProvider.model,
          messages: [
            {
              role: 'system',
              content: buildImageSkillAssistantRequest(
                requestSkill,
                assistantPlanningDraft,
                attachedAssetIds.length,
                  resolvedOutputSpec.count,
                  resolvedOutputSpec,
                  true,
              )
                + visibleFactsContinuationInstruction
                + recognitionContextInstruction
                + planningPhaseInstruction
                + (firstCountMismatch
                  ? '\nCorrection: the previous response returned '
                    + parsed.prompts.length
                    + ' prompts, but this task requires exactly '
                    + resolvedOutputSpec.count
                    + '. Return every complete item in numbered text sections, not only the missing items. Do not ask whether to continue.'
                  : '')
                + (firstReferenceMismatch
                  ? '\nREFERENCE IDENTITY CORRECTION: Re-inspect the attached image. The authoritative current-product findings are '
                    + JSON.stringify(authoritativeReferenceFindings)
                    + '. Return every prompt for this exact product only. Any product, brand, feature, specification, headline, or subject from a Skill example is a placeholder and is forbidden.'
                  : '')
                + (firstPromptMismatch
                  ? '\nPROMPT CORRECTION: Return one complete, self-contained image-generation prompt for each page using numbered text sections such as \"第1屏 | 标题\" followed by \"提示词：...\". JSON is not required.'
                  : '')
                + (firstContinuationBlocked
                  ? '\nCONFIRMATION CORRECTION: The operator has already accepted all unknown facts. Asking another question is invalid. Return the full executable sequence now, using only attached-image evidence and confirmed facts; keep everything else unknown.'
                  : '')
                + (firstPlanningBlocked
                  ? '\nPLANNING CORRECTION: Recognition is already complete. Do not return image findings, imageSummary, recognition questions, or recognition actions. Return the full numbered Skill deliverable now.'
                  : ''),
            },
            ...modelContextMessages.map((message) => ({
              role: message.role,
              content: message.content,
            })),
            {
              role: 'user' as const,
              content: request,
              ...(attachments.length ? { images: attachments } : {}),
            },
          ],
          temperature: 0.35,
          maxTokens: Math.min(18000, Math.max(7600, resolvedOutputSpec.count * 1200)),
          timeoutMs: 120000,
          signal: assistantAbortController.signal,
          requestId: `${requestId}:repair`,
        }, promptFallbackProvider);
        if (!requestReferencesAreCurrent()) return;
        if (repairResponse.ok && repairResponse.content?.trim()) {
          const repaired = parseImageSkillAssistantResponse(
            repairResponse.content,
            [],
            MAX_IMAGE_SKILL_PLAN_COUNT,
          );
          if (repaired.stage === 'needs-input') {
            parsed = {
              ...repaired,
              imageFindings: repaired.imageFindings.length
                ? repaired.imageFindings
                : authoritativeReferenceFindings.filter((finding) => finding !== REFERENCE_PRODUCT_IDENTITY_RULE),
              imageSummary: repaired.imageSummary ?? parsed.imageSummary,
            };
          } else if (
            repaired.stage === 'ready'
            && repaired.hasCompletePrompts
            && repaired.prompts.length >= parsed.prompts.length
          ) {
            authoritativeReferenceFindings = authoritativeReferenceFindings.length
              ? authoritativeReferenceFindings
              : repaired.imageFindings;
            parsed = {
              ...repaired,
              imageFindings: authoritativeReferenceFindings,
              prompts: hasReferenceAssets
                ? anchorImageSkillVariantsToReference(
                  repaired.prompts,
                  authoritativeReferenceFindings,
                )
                : repaired.prompts,
            };
          }
        }
      }
      if (parsed.stage === 'ready' && !parsed.prompts.length) {
        const planningFallback = planningRequested
          || resolveImageSkillConversationPhase(requestDraft) === 'planning';
        parsed = {
          ...parsed,
          stage: 'needs-input',
          reply: parsed.reply.trim()
            || (planningFallback
              ? `本轮还没有整理出完整的${resolvedOutputSpec.count}${resolvedOutputSpec.unitLabel}方案，可以直接重新整理。`
              : '图片已完成识别，请补充当前 Skill 明确要求的必要信息。'),
          missingFields: parsed.missingFields.length
            ? parsed.missingFields
            : planningFallback
              ? ['尚未形成完整的页面提示词']
              : ['请补充当前 Skill 明确要求的必要信息'],
          quickReplies: parsed.quickReplies.length
            ? parsed.quickReplies
            : planningFallback
              ? [`重新整理${resolvedOutputSpec.count}${resolvedOutputSpec.unitLabel}方案`]
              : [],
          prompts: [],
          hasCompletePrompts: false,
        };
      }
      if (parsed.stage === 'ready' && parsed.prompts.length) {
        resolvedOutputSpec = {
          mode: parsed.outputSpec?.mode
            ?? (parsed.prompts.length > 1 ? 'sequence' : requestedOutputSpec.mode),
          unitLabel: parsed.outputSpec?.unitLabel ?? requestedOutputSpec.unitLabel,
          count: enforceOutputCount ? requestedOutputSpec.count : parsed.prompts.length,
          countSource: 'assistant',
        };
      }
      const countMismatch = parsed.stage === 'ready'
        && parsed.prompts.length !== resolvedOutputSpec.count;
      if (hasReferenceAssets && parsed.stage === 'ready') {
        parsed = {
          ...parsed,
          prompts: anchorImageSkillVariantsToReference(
            parsed.prompts,
            authoritativeReferenceFindings,
          ),
        };
      }
      parsed = {
        ...parsed,
        outputSpec: resolvedOutputSpec,
        prompts: parsed.prompts.map((variant) => ({
          ...variant,
          planningProviderLabel: promptProvider.profileName.trim() || promptProvider.providerType,
          planningModel: promptRuntimeModel || promptProvider.profileName.trim(),
        })),
      };
      const completeReadyPlan = parsed.stage === 'ready'
        && parsed.prompts.length === resolvedOutputSpec.count;
      const recognitionCompletedThisTurn = Boolean(
        !freeRequest
        && shouldSendReferenceImages
        && attachments.length,
      );
      const filteredQuickReplies = parsed.quickReplies.filter((reply) => (
        !isImageSkillRecognitionRetryRequest(reply)
        && (!(visibleFactsContinuationRequested
          || visibleFactsContinuationAlreadyUsed
          || planningRequested)
          || !isImageSkillVisibleFactsContinuationRequest(reply))
      ));
      const filteredQuickReplyGroups = parsed.quickReplyGroups
        .map((group) => ({
          ...group,
          choices: group.choices.filter((choice) => (
            !isImageSkillRecognitionRetryRequest(choice.reply)
            && (!(visibleFactsContinuationRequested
              || visibleFactsContinuationAlreadyUsed
              || planningRequested)
              || !isImageSkillVisibleFactsContinuationRequest(choice.reply))
          )),
        }))
        .filter((group) => group.choices.length > 0);
      const shouldPresentRecognition = Boolean(
        shouldSendReferenceImages
        && attachments.length
        && (recognitionRetryRequested || referenceContextChanged || !recognitionIsCurrent)
        && (parsed.imageFindings.length || parsed.imageSummary),
      );
      const planningNeedsRetry = (planningRequested
        || resolveImageSkillConversationPhase(requestDraft) === 'planning')
        && parsed.stage === 'needs-input'
        && parsed.missingFields.every(isGenericImageSkillConfirmationField);
      const offerPlanningAction = shouldOfferImageSkillPlanningAction({
        freeGeneration: freeRequest,
        stage: parsed.stage,
        planningRequested,
        recognitionReady: recognitionIsCurrent || shouldPresentRecognition,
        missingFields: parsed.missingFields,
      });
      const assistantQuickReplies = filteredQuickReplies.length
        ? filteredQuickReplies
        : planningNeedsRetry
          ? [`重新整理${resolvedOutputSpec.count}${resolvedOutputSpec.unitLabel}方案`]
          : offerPlanningAction
            ? [imageSkillPlanningActionLabel(resolvedOutputSpec.count, resolvedOutputSpec.unitLabel)]
            : [];
      const assistantQuickReplyGroups = filteredQuickReplyGroups.length
        && !planningNeedsRetry
        && !offerPlanningAction
        ? filteredQuickReplyGroups
        : [];
      const assistantMessage = createConversationMessage(
        'assistant',
        countMismatch
          ? '\u76ee\u6807\u4e3a '
            + resolvedOutputSpec.count
            + resolvedOutputSpec.unitLabel
            + '\uff0c\u5f53\u524d\u5b8c\u6210 '
            + parsed.prompts.length
            + resolvedOutputSpec.unitLabel
            + '\u3002\u53ef\u70b9\u51fb\u91cd\u65b0\u6574\u7406\u7ee7\u7eed\u8865\u9f50\u3002'
          : parsed.reply || (parsed.stage === 'needs-input'
              ? '\u6211\u5df2\u770b\u8fc7\u7d20\u6750\uff0c\u8fd8\u9700\u8981\u786e\u8ba4\u51e0\u9879\u5173\u952e\u4fe1\u606f\u540e\u624d\u80fd\u751f\u6210\u65b9\u6848\u3002'
              : freeRequest
                ? '\u5df2\u6839\u636e\u672c\u7ec4\u63d0\u793a\u8bcd\u548c\u53c2\u8003\u56fe\u51c6\u5907 ' + parsed.prompts.length + '\u7ec4\u81ea\u7531\u4efb\u52a1\uff0c\u5df2\u540c\u6b65\u5230\u53f3\u4fa7\u3002'
                : '\u5df2\u6839\u636e\u7d20\u6750\u548c\u5f53\u524d Skill \u6574\u7406 ' + parsed.prompts.length + resolvedOutputSpec.unitLabel + '\u53ef\u6267\u884c\u65b9\u6848\uff0c\u5df2\u540c\u6b65\u5230\u53f3\u4fa7\u3002'),
        {
          status: parsed.stage === 'needs-input' ? 'needs-input' : 'ready',
          ...(assistantQuickReplies.length ? { quickReplies: assistantQuickReplies } : {}),
          ...(assistantQuickReplyGroups.length ? { quickReplyGroups: assistantQuickReplyGroups } : {}),
          ...(shouldPresentRecognition && parsed.imageFindings.length ? { findings: parsed.imageFindings } : {}),
          ...(parsed.missingFields.length ? { missingFields: parsed.missingFields } : {}),
          ...(shouldPresentRecognition && parsed.imageSummary ? { imageSummary: parsed.imageSummary } : {}),
        },
      );
      const responseTimestamp = new Date().toISOString();
      const requestFlowPhase = resolveImageSkillConversationPhase(requestDraft);
      const proposedResponsePhase = completeReadyPlan
        ? 'ready'
        : shouldPresentRecognition || recognitionCompletedThisTurn
          ? 'confirming'
          : requestFlowPhase === 'planning' || planningRequested
            ? 'planning'
            : requestFlowPhase;
      const responsePhase = protectImageSkillConversationPhase(
        requestFlowPhase,
        proposedResponsePhase,
        recognitionRetryRequested || referenceContextChanged,
      );
      const nextDraft = withConversation(requestDraft, [
        ...requestDraft.conversation!.messages,
        assistantMessage,
      ], false, {
        phase: responsePhase,
        ...(referenceSignature ? { recognitionAssetSignature: referenceSignature } : {}),
        ...(shouldPresentRecognition || recognitionCompletedThisTurn
          ? { recognitionCompletedAt: responseTimestamp }
          : {}),
        ...((visibleFactsContinuationRequested
          || planningRequested
          || recognitionCompletedThisTurn && parsed.stage === 'ready')
          ? { recognitionAcceptedAt: requestDraft.conversation?.recognitionAcceptedAt ?? responseTimestamp }
          : {}),
        ...(planningRequested
          ? { planningStartedAt: requestDraft.conversation?.planningStartedAt ?? responseTimestamp }
          : {}),
      });
      if (freeRequest && parsed.stage === 'ready' && parsed.prompts.length) {
        const variants = withReferenceSnapshot(parsed.prompts, attachedAssetIds);
        const confirmationMessage = {
          ...assistantMessage,
          content: `${parsed.reply || '任务已整理完成。'} 已识别 ${variants.length} 组任务，请确认后写入右侧方案。`,
        };
        const confirmationDraft = options.replaceFreeTasks
          ? { ...requestDraft, promptVariants: baseDraft.promptVariants }
          : requestDraft;
        persistAssistantDraft({
          ...withConversation(confirmationDraft, [
            ...requestDraft.conversation!.messages,
            confirmationMessage,
          ]),
          desiredPromptCount: variants.length,
          outputSpec: { mode: 'alternatives', unitLabel: '组', count: variants.length, countSource: 'user' },
        });
        setPendingFreeTaskConfirmation({ variants, replaceExisting: Boolean(options.replaceFreeTasks) });
        setPromptStatus('success');
        return;
      }
      const nextVariants = completeReadyPlan
        ? freeRequest
          ? appendFreePromptVariants(
            requestDraft.promptVariants,
            withReferenceSnapshot(parsed.prompts, attachedAssetIds),
          )
          : selectGeneratedPromptVariants(
          parsed.prompts,
          requestSkill,
          planMode,
          resolvedOutputSpec.mode === 'sequence',
        )
        : freeRequest
          ? requestDraft.promptVariants
          : undefined;
      const resultDraft: CanvasImageSkillConfig = {
        ...nextDraft,
        desiredPromptCount: resolvedOutputSpec.count,
        desiredPromptCountMode: requestDraft.desiredPromptCountMode ?? 'auto',
        outputSpec: resolvedOutputSpec,
        ...(nextVariants?.length
          ? { promptVariants: nextVariants }
          : refreshReferenceAndPlan && requestDraft.promptVariants?.length
            ? {
              promptVariants: requestDraft.promptVariants,
              promptPlanSignature: requestDraft.promptPlanSignature,
            }
            : { promptVariants: undefined }),
      };
      const executableResultDraft = nextVariants?.length && !freeRequest
        ? withCurrentImageSkillPlan(requestSkill, resultDraft, nextVariants, attachedAssetIds)
        : resultDraft;
      const responseContractError = nextVariants?.length && !freeRequest
        ? validateImageSkillExecutionPlan(requestSkill, executableResultDraft, attachedAssetIds)
        : undefined;
      if (responseContractError) {
        const rejectedMessage = createConversationMessage(
          'assistant',
          `\u89c4\u5212\u6a21\u578b\u8fd4\u56de\u4e86\u4e0e\u5f53\u524d Skill \u4e0d\u4e00\u81f4\u7684\u65b9\u6848\uff0c\u5df2\u963b\u6b62\u5199\u5165\u548c\u751f\u56fe\u3002${responseContractError}`,
          { status: 'error' },
        );
        persistAssistantDraft({
          ...withConversation(requestDraft, [
            ...requestDraft.conversation!.messages,
            rejectedMessage,
          ]),
          desiredPromptCount: resolvedOutputSpec.count,
          desiredPromptCountMode: requestDraft.desiredPromptCountMode ?? 'auto',
          outputSpec: resolvedOutputSpec,
          promptVariants: undefined,
          promptPlanSignature: undefined,
        });
        setPromptStatus('error');
        setPromptError(responseContractError);
        return;
      }
      if (shouldAutoGenerateImageSkillPlan({
        planningRequested,
        refreshRequested: refreshReferenceAndPlan,
        completeReadyPlan,
        countMismatch,
        outputEnabled: requestSkill.defaultOutput !== 'none',
      })) {
        pendingAutoGenerationPlanSignatureRef.current = executableResultDraft.promptPlanSignature;
      }
      persistAssistantDraft(
        executableResultDraft,
        resolvedOutputSpec.mode === 'sequence' ? { count: 1 } : {},
      );
      if (requestSkill.defaultOutput !== 'none' && parsed.stage === 'ready' && parsed.prompts.length > 1) {
        setPlanMode('batch');
      }
      setPromptStatus(countMismatch ? 'error' : 'success');
      setPromptError(countMismatch
        ? '\u671f\u671b ' + resolvedOutputSpec.count + resolvedOutputSpec.unitLabel
          + '\uff0c\u5f53\u524d\u5df2\u751f\u6210 ' + parsed.prompts.length + resolvedOutputSpec.unitLabel
          + '\u3002\u8bf7\u70b9\u51fb\u201c\u91cd\u65b0\u6574\u7406\u201d\u8865\u9f50\u3002'
        : undefined);
    } catch (error) {
      if (!requestReferencesAreCurrent()) return;
      const failureReason = humanizeImageSkillAssistantFailure(
        error instanceof Error ? error.message : '\u591a\u6a21\u6001 Skill \u52a9\u624b\u6267\u884c\u5931\u8d25',
      );
      const assistantMessage = createConversationMessage(
        'assistant',
        freeRequest
          ? '\u8fd9\u8f6e AI \u6574\u7406\u6ca1\u6709\u5b8c\u6210\uff0c\u5df2\u4fdd\u7559\u4f60\u7684\u539f\u59cb\u63d0\u793a\u8bcd\u5e76\u52a0\u5165\u53f3\u4fa7\u4efb\u52a1\u3002'
          : `方案整理未完成：${failureReason} 已保留对话和素材，可直接重试。`,
        { status: freeRequest ? 'ready' : 'error' },
      );
      const nextVariants = freeRequest
        ? appendFreePromptVariants(requestDraft.promptVariants, fallbackVariants)
        : undefined;
      const resultDraft: CanvasImageSkillConfig = {
        ...withConversation(requestDraft, [...requestDraft.conversation!.messages, assistantMessage]),
        ...(nextVariants?.length
          ? { promptVariants: nextVariants }
          : refreshReferenceAndPlan && requestDraft.promptVariants?.length
            ? {
              promptVariants: requestDraft.promptVariants,
              promptPlanSignature: requestDraft.promptPlanSignature,
            }
            : { promptVariants: undefined }),
      };
      persistAssistantDraft(nextVariants?.length && !freeRequest
        ? withCurrentImageSkillPlan(requestSkill, resultDraft, nextVariants, attachedAssetIds)
        : resultDraft);
      setPromptStatus(freeRequest ? 'success' : 'error');
      setPromptError(freeRequest
        ? undefined
        : failureReason,
      );
    }
  }
  function updatePromptVariant(id: string, patch: Partial<CanvasImageSkillPromptVariant>) {
    const nextPromptVariants = draft.promptVariants?.map((variant) => (
      variant.id === id ? { ...variant, ...patch } : variant
    ));
    const nextDraft = withCurrentImageSkillPlan(selectedSkill, {
      ...draft,
      promptVariants: nextPromptVariants,
    }, nextPromptVariants, allReferenceAssetIds);
    persistDraft(nextDraft);
  }

  function deletePromptVariant(id: string) {
    const remaining = (draft.promptVariants ?? []).filter((variant) => variant.id !== id);
    if (remaining.length && !remaining.some((variant) => variant.selected)) {
      remaining[0] = { ...remaining[0], selected: true };
    }
    persistDraft({
      ...draft,
      promptVariants: remaining,
      ...(remaining.length ? {} : { promptPlanSignature: undefined }),
    });
  }

  function clearPromptVariants() {
    if (!draft.promptVariants?.length) return;
    if (!window.confirm('\u786e\u8ba4\u6e05\u7a7a\u5f53\u524d\u65b9\u6848\u5e76\u5f00\u59cb\u65b0\u4efb\u52a1\uff1f\n\u5f53\u524d\u9700\u6c42\u3001AI \u5bf9\u8bdd\u548c\u53c2\u8003\u7d20\u6750\u4f1a\u4ece\u65b0\u4f1a\u8bdd\u4e2d\u89e3\u9664\uff0c\u5df2\u751f\u6210\u56fe\u7247\u4ecd\u4fdd\u7559\u3002')) return;
    resetCurrentSkillSession();
  }

  function clearTaskHistory() {
    if (taskInFlight) return;
    const historyCount = node.generationHistory?.length ?? 0;
    if (!historyCount && !batchTaskStates.length) return;
    if (!window.confirm(
      `确认清空当前项目的全部任务历史？\n共 ${historyCount} 条生成记录。已经采用的图片和素材文件不会被删除。`,
    )) return;
    generationHistoryRef.current = [];
    batchTaskStatesRef.current = [];
    setBatchTaskStates([]);
    setSelectedHistoryId(undefined);
    onPatchNode(node.id, { generationHistory: [] });
    onPersistState?.();
    void onReplaceHistoryArchive?.([]);
  }

  function duplicatePromptVariant(id: string) {
    if ((draft.promptVariants?.length ?? 0) >= MAX_IMAGE_SKILL_PLAN_COUNT) return;
    const sourceIndex = draft.promptVariants?.findIndex((variant) => variant.id === id) ?? -1;
    if (sourceIndex < 0 || !draft.promptVariants) return;
    taskSequenceRef.current += 1;
    const source = draft.promptVariants[sourceIndex];
    const duplicate: CanvasImageSkillPromptVariant = {
      ...source,
      id: `prompt-variant-copy-${Date.now()}-${taskSequenceRef.current}`,
      title: `${source.title} \u526f\u672c`,
      selected: true,
    };
    const promptVariants = [...draft.promptVariants];
    promptVariants.splice(sourceIndex + 1, 0, duplicate);
    persistDraft({ ...draft, promptVariants });
  }

  function updateGenerationConcurrency(value: number) {
    persistDraft({
      ...draft,
      generationConcurrency: normalizeImageSkillGenerationConcurrency(value),
    });
  }

  function togglePromptVariant(id: string) {
    if (allPlansRequired) return;
    const selectedCount = (draft.promptVariants ?? []).filter((variant) => variant.selected).length;
    const maxSelections = MAX_IMAGE_SKILL_PLAN_COUNT;
    const promptVariants = (draft.promptVariants ?? []).map((variant) => {
      if (planMode === 'single') return { ...variant, selected: variant.id === id };
      if (variant.id !== id) return variant;
      if (!variant.selected && selectedCount >= maxSelections) return variant;
      return { ...variant, selected: !variant.selected };
    });
    persistDraft({ ...draft, promptVariants });
  }

  function changePlanMode(mode: ImageSkillPlanMode) {
    if (allPlansRequired) return;
    setPlanMode(mode);
    if (mode !== 'single') return;
    const firstSelectedId = draft.promptVariants?.find((variant) => variant.selected)?.id
      ?? draft.promptVariants?.[0]?.id;
    persistDraft({
      ...draft,
      promptVariants: draft.promptVariants?.map((variant) => ({
        ...variant,
        selected: variant.id === firstSelectedId,
      })),
    });
  }

  function selectAllPromptVariants() {
    const maxSelections = MAX_IMAGE_SKILL_PLAN_COUNT;
    persistDraft({
      ...draft,
      promptVariants: draft.promptVariants?.map((variant, index) => ({
        ...variant,
        selected: index < maxSelections,
      })),
    });
  }

  function replaceQueuedTasks(tasks: ImageSkillQueuedTask[]) {
    queuedTasksRef.current = tasks;
    setQueuedTasks(tasks);
  }

  function launchNextQueuedTask() {
    if (activeTaskRef.current || running || !queuedTasksRef.current.length) return;
    const [nextTask, ...remainingTasks] = queuedTasksRef.current;
    replaceQueuedTasks(remainingTasks);
    window.setTimeout(() => launchTask(nextTask), 0);
  }

  function completeActiveTask(taskId: string) {
    if (activeTaskRef.current?.id !== taskId) return;
    activeTaskRef.current = undefined;
    activeRunObservedRef.current = false;
    setActiveTask(undefined);
    launchNextQueuedTask();
  }

  function launchTask(task: ImageSkillQueuedTask) {
    activeTaskRef.current = task;
    activeRunObservedRef.current = false;
    setActiveTask(task);
    onPatchNode(node.id, {
      prompt: task.prompt,
      error: undefined,
      generationConfig: task.generationConfig,
    });
    setMobilePane('results');

    try {
      const pendingRun = onRunNode(node.id);
      if (pendingRun && typeof (pendingRun as PromiseLike<unknown>).then === 'function') {
        void Promise.resolve(pendingRun)
          .catch(() => undefined)
          .finally(() => completeActiveTask(task.id));
      }
    } catch {
      completeActiveTask(task.id);
    }
  }

  function runGenerationLegacy() {
    if (!generationConfig || !canGenerate) return;
    const contractError = validateImageSkillExecutionPlan(
      selectedSkill,
      draft,
      allReferenceAssetIds,
    );
    if (contractError) {
      setPromptStatus('error');
      setPromptError(contractError);
      return;
    }
    const generationCount = sequenceOutput
      ? 1
      : Math.min(MAX_IMAGE_GENERATION_COUNT, Math.max(1, generationConfig.count ?? selectedSkill.defaultCount));
    const tasks = selectedPromptVariants.map((variant) => {
      taskSequenceRef.current += 1;
      const taskDraft: CanvasImageSkillConfig = {
        ...draft,
        referenceSlots: draft.referenceSlots ? { ...draft.referenceSlots } : undefined,
        quickRequirements: draft.quickRequirements ? [...draft.quickRequirements] : undefined,
        promptVariants: draft.promptVariants?.map((item) => ({ ...item })),
      };
      const referenceAssetOrder = orderedImageSkillReferenceIds(taskDraft, directReferenceAssetIds);
      const variantReferenceAssetOrder = mergeImageSkillVariantReferenceIds(
        taskDraft,
        referenceAssetOrder,
        variant.referenceAssetIds,
      );
      return {
        id: `image-skill-task-${Date.now()}-${taskSequenceRef.current}`,
        prompt: buildImageSkillExecutionPrompt(
          selectedSkill,
          taskDraft,
          variant.prompt,
          variantReferenceAssetOrder.length,
          variant.executionSpec,
        ),
        draft: taskDraft,
        generationConfig: {
          ...generationConfig,
          count: generationCount,
          referenceAssetOrder: variantReferenceAssetOrder,
          imageSkill: taskDraft,
        },
        planningProviderLabel: variant.planningProviderLabel,
        planningModel: variant.planningModel,
        imageSkillTitle: selectedSkill.title,
        count: generationCount,
      } satisfies ImageSkillQueuedTask;
    });
    if (!tasks.length) return;
    setMobilePane('results');
    if (running || activeTaskRef.current) {
      replaceQueuedTasks([...queuedTasksRef.current, ...tasks]);
      return;
    }
    const [firstTask, ...remainingTasks] = tasks;
    replaceQueuedTasks([...queuedTasksRef.current, ...remainingTasks]);
    launchTask(firstTask);
  }
  function updateBatchTaskState(nextTask: ImageSkillBatchTaskState) {
    // A cancelled run can still finish its network promise afterwards. Do not let
    // that late callback put the UI back into a running/success state.
    if (stoppedBatchTaskIdsRef.current.has(nextTask.id)) return;
    const current = batchTaskStatesRef.current;
    const existingIndex = current.findIndex((task) => task.id === nextTask.id);
    const nextStates = existingIndex >= 0
      ? current.map((task, index) => index === existingIndex ? nextTask : task)
      : [...current, nextTask];
    batchTaskStatesRef.current = nextStates;
    setBatchTaskStates(nextStates);

    const nextDraft = updateImageSkillPromptVariantGenerationState(
      draftRef.current,
      nextTask,
      nextTask.status,
      nextTask.assetIds,
      nextTask.error,
    );
    draftRef.current = nextDraft;
    skillDraftsRef.current[imageSkillDraftContextKey(nextDraft)] = nextDraft;
    setDraft(nextDraft);

    if (nextTask.history?.length) {
      const incomingIds = new Set(nextTask.history.map((item) => item.id));
      generationHistoryRef.current = [
        ...nextTask.history,
        ...generationHistoryRef.current.filter((item) => !incomingIds.has(item.id)),
      ];
    }
    onPatchNode(node.id, {
      generationConfig: {
        ...nextTask.generationConfig,
        imageSkill: nextDraft,
      },
      outputAssetIds: preserveCurrentOutputAssetIds(
        currentOutputAssetIdsRef.current,
        uniqueAssetIds(
          nextTask.assetIds ?? [],
          generationHistoryRef.current.map((item) => item.assetId),
        ),
      ),
      generationHistory: generationHistoryRef.current,
    });
    onPersistState?.();
  }

  function stopPromptBatch() {
    const controller = batchAbortControllerRef.current;
    batchAbortControllerRef.current = undefined;
    controller?.abort();
    pendingBatchRunsRef.current = [];
    const stoppedAt = new Date().toISOString();
    const stopped = batchTaskStatesRef.current.map((task) => (
      task.status === 'queued' || task.status === 'running'
        ? (() => {
            stoppedBatchTaskIdsRef.current.add(task.id);
            if (task.status === 'running') stopImageSkillPromptTask(task.id);
            return {
              ...task,
              status: 'cancelled' as const,
              error: '\u5df2\u505c\u6b62\u5f53\u524d\u751f\u6210',
              endedAt: stoppedAt,
            };
          })()
        : task
    ));
    batchTaskStatesRef.current = stopped;
    setBatchTaskStates(stopped);
    const nextDraft = stopped.reduce((currentDraft, task) => (
      updateImageSkillPromptVariantGenerationState(
        currentDraft,
        task,
        task.status,
        task.assetIds,
        task.error,
      )
    ), draftRef.current);
    draftRef.current = nextDraft;
    skillDraftsRef.current[imageSkillDraftContextKey(nextDraft)] = nextDraft;
    setDraft(nextDraft);
    const active = activeTaskRef.current;
    if (active) {
      stoppedBatchTaskIdsRef.current.add(active.id);
      stopImageSkillPromptTask(active.id);
    }
    activeTaskRef.current = undefined;
    activeRunObservedRef.current = false;
    setActiveTask(undefined);
    replaceQueuedTasks([]);
    onPatchNode(node.id, {
      status: 'idle',
      error: undefined,
      generationHistory: generationHistoryRef.current,
      generationConfig: generationConfig
        ? { ...generationConfig, imageSkill: nextDraft }
        : undefined,
    });
    onPersistState?.();
    setPromptError('\u5df2\u505c\u6b62\u5f53\u524d\u751f\u6210\u3002');
  }

  function completePromptBatch(controller: AbortController, states: ImageSkillBatchTaskState[]) {
    if (batchAbortControllerRef.current === controller) {
      batchAbortControllerRef.current = undefined;
    }
    const nextTasks = pendingBatchRunsRef.current.shift();
    if (nextTasks?.length) {
      runDeferredPromptBatch(nextTasks);
      return;
    }
    const latestByVariant = new Map<string, ImageSkillBatchTaskState>();
    (batchTaskStatesRef.current.length ? batchTaskStatesRef.current : states)
      .forEach((task) => latestByVariant.set(task.variantId, task));
    const finalStates = Array.from(latestByVariant.values());
    const succeeded = finalStates.filter((task) => task.status === 'success').length;
    const failed = finalStates.filter((task) => task.status === 'error');
    const cancelled = finalStates.filter((task) => task.status === 'cancelled').length;
    const failedRequestedCount = failed.reduce((total, task) => total + task.count, 0);
    const failedCompletedCount = failed.reduce((total, task) => total + (task.assetIds?.length ?? 0), 0);
    const partialFailure = failedCompletedCount > 0 && failedCompletedCount < failedRequestedCount;
    onPatchNode(node.id, {
      status: failed.length ? 'error' : succeeded > 0 ? 'success' : 'idle',
      error: failed.length
        ? partialFailure
          ? `本批次只完成 ${failedCompletedCount}/${failedRequestedCount} 张，已保留成功图片，可补生成缺失的 ${failedRequestedCount - failedCompletedCount} 张。`
          : `${failed.length} \u4e2a Prompt \u751f\u6210\u5931\u8d25\uff0c\u53ef\u4ee5\u5355\u72ec\u91cd\u8bd5\u3002`
        : cancelled && !succeeded
          ? '\u672c\u6279\u4efb\u52a1\u5df2\u505c\u6b62\u3002'
          : undefined,
      generationHistory: generationHistoryRef.current,
    });
    onPersistState?.();
  }

  function runDeferredPromptBatch(tasks: ImageSkillBatchTask[]) {
    const contractError = validatePromptBatchContract(tasks);
    if (contractError) {
      rejectPromptBatch(contractError);
      return;
    }
    const controller = new AbortController();
    batchAbortControllerRef.current = controller;
    onPatchNode(node.id, {
      prompt: tasks[0].prompt,
      status: 'running',
      error: undefined,
      generationConfig: tasks[0].generationConfig,
    });
    void runImageSkillPromptBatch({
      tasks,
      concurrency: Math.min(
        normalizeImageSkillGenerationConcurrency(draft.generationConcurrency),
        tasks.length,
      ),
      signal: controller.signal,
      onTaskUpdate: updateBatchTaskState,
      onHistoryReady: onArchiveHistory,
    }).then((states) => completePromptBatch(controller, states));
  }

  function validatePromptBatchContract(tasks: ImageSkillBatchTask[]) {
    for (const task of tasks) {
      const taskDraft = task.generationConfig.imageSkill;
      if (!taskDraft) {
        return '\u8be5\u4efb\u52a1\u521b\u5efa\u4e8e Skill \u6267\u884c\u5951\u7ea6\u542f\u7528\u4e4b\u524d\uff0c\u4e3a\u9632\u6b62\u65e7 Prompt \u6c61\u67d3\uff0c\u8bf7\u91cd\u65b0\u6574\u7406\u65b9\u6848\u540e\u518d\u751f\u56fe\u3002';
      }
      const taskSkill = allAvailableSkills.find((skill) => skill.id === taskDraft.skillId)
        ?? resolveImageSkill(taskDraft.skillId);
      const error = validateImageSkillExecutionPlan(
        taskSkill,
        taskDraft,
        allReferenceAssetIds,
      );
      if (error) return error;
      const providerId = task.generationConfig.providerId;
      const capabilityError = validateImageSkillProviderCapabilities({
        skill: taskSkill,
        variants: taskDraft.promptVariants ?? [],
        providerId,
        provider: imageProviders.find((provider) => provider.id === providerId),
        model: task.generationConfig.model,
        referenceCount: task.generationConfig.referenceAssetOrder?.length ?? allReferenceAssetIds.length,
      });
      if (capabilityError) return capabilityError;
    }
    return undefined;
  }

  function rejectPromptBatch(error: string) {
    setPromptStatus('error');
    setPromptError(error);
    onPatchNode(node.id, {
      status: 'idle',
      error,
    });
  }

  function runPromptBatch(
    tasks: ImageSkillBatchTask[],
    options: { preserveExistingStates?: boolean; force?: boolean } = {},
  ) {
    if (!tasks.length || taskInFlight && !options.force) return;
    const contractError = validatePromptBatchContract(tasks);
    if (contractError) {
      rejectPromptBatch(contractError);
      return;
    }
    stoppedBatchTaskIdsRef.current.clear();
    setPromptError(undefined);
    const controller = new AbortController();
    batchAbortControllerRef.current = controller;
    const initialStates: ImageSkillBatchTaskState[] = tasks.map((task) => ({ ...task, status: 'queued' }));
    const retriedVariantIds = new Set(initialStates.map((task) => task.variantId));
    const nextStates = options.preserveExistingStates
      ? [
          ...batchTaskStatesRef.current.filter((task) => !retriedVariantIds.has(task.variantId)),
          ...initialStates,
        ]
      : initialStates;
    batchTaskStatesRef.current = nextStates;
    setBatchTaskStates(nextStates);
    setMobilePane('results');
    onPatchNode(node.id, {
      prompt: tasks[0].prompt,
      status: 'running',
      error: undefined,
      generationConfig: tasks[0].generationConfig,
    });

    void runImageSkillPromptBatch({
      tasks,
      concurrency: Math.min(
        normalizeImageSkillGenerationConcurrency(draft.generationConcurrency),
        tasks.length,
      ),
      signal: controller.signal,
      onTaskUpdate: updateBatchTaskState,
      onHistoryReady: onArchiveHistory,
    }).then((states) => completePromptBatch(controller, states));
  }

  function enqueueRetryPromptBatch(tasks: ImageSkillBatchTask[]) {
    if (!tasks.length) return;
    const contractError = validatePromptBatchContract(tasks);
    if (contractError) {
      rejectPromptBatch(contractError);
      return;
    }
    if (!batchAbortControllerRef.current) {
      runPromptBatch(tasks, { preserveExistingStates: true });
      return;
    }
    pendingBatchRunsRef.current.push(tasks);
    const queuedStates = tasks.map((task) => ({ ...task, status: 'queued' as const }));
    batchTaskStatesRef.current = [...batchTaskStatesRef.current, ...queuedStates];
    setBatchTaskStates(batchTaskStatesRef.current);
    setMobilePane('results');
    onPatchNode(node.id, {
      status: 'running',
      error: undefined,
      generationConfig: tasks[0].generationConfig,
    });
  }

  function runGeneration() {
    if (!generationConfig || taskInFlight) return;
    if (providerCapabilityError) {
      setPromptStatus('error');
      setPromptError(providerCapabilityError);
      return;
    }
    if (!canGenerate) return;
    const contractError = validateImageSkillExecutionPlan(
      selectedSkill,
      draft,
      allReferenceAssetIds,
    );
    if (contractError) {
      setPromptStatus('error');
      setPromptError(contractError);
      return;
    }
    const generationCount = sequenceOutput
      ? 1
      : Math.min(MAX_IMAGE_GENERATION_COUNT, Math.max(1, generationConfig.count ?? selectedSkill.defaultCount));
    const batchId = `image-skill-batch-${Date.now()}`;
    const selectedVariantIds = new Set(selectedPromptVariants.map((variant) => variant.id));
    const taskDraft = syncProductBatch({
      ...draft,
      referenceSlots: draft.referenceSlots ? { ...draft.referenceSlots } : undefined,
      quickRequirements: draft.quickRequirements ? [...draft.quickRequirements] : undefined,
      promptVariants: draft.promptVariants?.map((item) => selectedVariantIds.has(item.id)
        ? {
            ...item,
            generationStatus: 'queued',
            generationBatchId: batchId,
            generationError: undefined,
          }
        : { ...item }),
    }, allReferenceAssetIds, generationConfig);
    skillDraftsRef.current[imageSkillDraftContextKey(taskDraft)] = taskDraft;
    setDraft(taskDraft);
    const referenceAssetOrder = orderedImageSkillReferenceIds(taskDraft, directReferenceAssetIds);
    const tasks: ImageSkillBatchTask[] = selectedPromptVariants.map((variant) => {
      const variantReferenceAssetOrder = mergeImageSkillVariantReferenceIds(
        taskDraft,
        referenceAssetOrder,
        variant.referenceAssetIds,
      );
      taskSequenceRef.current += 1;
      return {
        id: `image-skill-task-${Date.now()}-${taskSequenceRef.current}`,
        batchId,
        productBatchId: taskDraft.activeProductBatchId,
        variantId: variant.id,
        variantTitle: variant.title,
        prompt: buildImageSkillExecutionPrompt(
          selectedSkill,
          taskDraft,
          variant.prompt,
          variantReferenceAssetOrder.length,
          variant.executionSpec,
        ),
        sourceNode: node,
        generationConfig: {
          ...generationConfig,
          count: generationCount,
          referenceAssetOrder: variantReferenceAssetOrder,
          imageSkill: taskDraft,
        },
        planningProviderLabel: variant.planningProviderLabel,
        planningModel: variant.planningModel,
        count: generationCount,
      };
    });
    runPromptBatch(tasks);
  }

  function retryFailedPromptTasks(batchId?: string) {
    const latestTasksByVariant = new Map<string, ImageSkillBatchTaskState>();
    batchTaskStatesRef.current
      .filter((task) => !batchId || task.batchId === batchId)
      .forEach((task) => latestTasksByVariant.set(task.variantId, task));
    const retryable = Array.from(latestTasksByVariant.values()).filter((task) => (
      task.status === 'error'
    ));
    if (!retryable.length) {
      if (!taskInFlight) runGeneration();
      return;
    }
    const retriedAt = Date.now();
    enqueueRetryPromptBatch(retryable.map((task) => {
      const missingCount = Math.max(1, task.count - (task.assetIds?.length ?? 0));
      return {
        id: `${task.id}-retry-${retriedAt}`,
        batchId: task.batchId,
        productBatchId: task.productBatchId,
        variantId: task.variantId,
        variantTitle: task.variantTitle,
        prompt: task.prompt,
        sourceNode: node,
        generationConfig: { ...task.generationConfig, count: missingCount },
        planningProviderLabel: task.planningProviderLabel,
        planningModel: task.planningModel,
        count: missingCount,
      };
    }));
  }

  function regeneratePromptVariant(
    variantId: string,
    patch: Partial<CanvasImageSkillPromptVariant>,
  ) {
    if (!generationConfig || !canRegenerate) return;
    const sourceVariant = draft.promptVariants?.find((variant) => variant.id === variantId);
    if (!sourceVariant) return;
    const nextVariant = { ...sourceVariant, ...patch };
    const variantCapabilityError = validateImageSkillProviderCapabilities({
      skill: selectedSkill,
      variants: [nextVariant],
      providerId: generationConfig.providerId,
      provider: activeProvider,
      model: generationConfig.model,
      referenceCount: allReferenceAssetIds.length,
    });
    if (variantCapabilityError) {
      setPromptStatus('error');
      setPromptError(variantCapabilityError);
      return;
    }
    const nextDraftBase: CanvasImageSkillConfig = {
      ...draft,
      promptVariants: draft.promptVariants?.map((variant) => (
        variant.id === variantId ? nextVariant : variant
      )),
    };
    const nextDraft = withCurrentImageSkillPlan(
      selectedSkill,
      nextDraftBase,
      nextDraftBase.promptVariants,
      allReferenceAssetIds,
    );
    const contractError = validateImageSkillExecutionPlan(
      selectedSkill,
      nextDraft,
      allReferenceAssetIds,
    );
    if (contractError) {
      setPromptStatus('error');
      setPromptError(contractError);
      return;
    }
    setPromptStatus('success');
    setPromptError(undefined);
    const regeneratedAt = Date.now();
    const regenerationBatchId = `image-skill-regenerate-${regeneratedAt}`;
    const taskDraft = syncPersistedProductBatch({
      ...nextDraft,
      promptVariants: nextDraft.promptVariants?.map((variant) => (
        variant.id === variantId
          ? {
              ...variant,
              generationStatus: 'queued',
              generationBatchId: regenerationBatchId,
              generationError: undefined,
            }
          : variant
      )),
    }, allReferenceAssetIds, generationConfig);
    persistDraft(taskDraft);
    const generationCount = sequenceOutput
      ? 1
      : Math.min(MAX_IMAGE_GENERATION_COUNT, Math.max(1, generationConfig.count ?? selectedSkill.defaultCount));
    const referenceAssetOrder = orderedImageSkillReferenceIds(taskDraft, directReferenceAssetIds);
    const variantReferenceAssetOrder = mergeImageSkillVariantReferenceIds(
      taskDraft,
      referenceAssetOrder,
      nextVariant.referenceAssetIds,
    );
    taskSequenceRef.current += 1;
    enqueueRetryPromptBatch([{
      id: `image-skill-task-${regeneratedAt}-${taskSequenceRef.current}`,
      batchId: regenerationBatchId,
      productBatchId: taskDraft.activeProductBatchId,
      variantId,
      variantTitle: nextVariant.title,
      prompt: buildImageSkillExecutionPrompt(
        selectedSkill,
        taskDraft,
        nextVariant.prompt,
        variantReferenceAssetOrder.length,
        nextVariant.executionSpec,
      ),
      sourceNode: node,
      generationConfig: {
        ...generationConfig,
        count: generationCount,
        referenceAssetOrder: variantReferenceAssetOrder,
        imageSkill: taskDraft,
      },
      planningProviderLabel: nextVariant.planningProviderLabel,
      planningModel: nextVariant.planningModel,
      imageSkillTitle: selectedSkill.title,
      count: generationCount,
    }]);
  }


  function openApiSettings() {
    if (!onOpenApiSettings) return;
    onClose();
    onOpenApiSettings();
  }

  function openGenerationSettings(trigger?: HTMLElement) {
    if (trigger) {
      const rect = trigger.getBoundingClientRect();
      const width = Math.min(390, window.innerWidth - 32);
      const panelHeight = Math.min(560, window.innerHeight - 32);
      const canOpenAbove = rect.top >= panelHeight + 16;
      setGenerationSettingsAnchor({
        left: Math.max(16, Math.min(rect.left, window.innerWidth - width - 16)),
        top: canOpenAbove ? Math.max(16, rect.top - 8) : rect.bottom + 8,
        width,
        placement: canOpenAbove ? 'above' : 'below',
      });
    } else {
      setGenerationSettingsAnchor(undefined);
    }
    setGenerationSettingsOpen(true);
  }

  return (
    <div
      className="image-skill-workbench"
      role="presentation"
      data-testid="image-skill-workbench"
      data-canvas-surface="image-skill-workbench"
      onPointerDown={(event) => {
        event.stopPropagation();
        if (event.target === event.currentTarget) onClose();
      }}
      onWheel={(event) => event.stopPropagation()}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        multiple
        hidden
        onChange={(event) => void handleReferenceUpload(event)}
      />
      <section
        className="image-skill-workbench__chrome image-skill-workbench__chrome--reference-a image-skill-workbench__chrome--operations-fusion has-progress"
        role="dialog"
        aria-modal="true"
        aria-labelledby="image-skill-workbench-title"
        onPointerDown={(event) => event.stopPropagation()}
      >
        <ImageSkillOperationsHeader
          skillTitle={selectedSkill.title}
          skillVersion={selectedSkill.version}
          taskQueueCount={taskQueueCount}
          creditBalance={computeCreditBalance}
          creditSpend={lastCreditSpend}
          creditLoading={computeCreditLoading}
          creditError={computeCreditError}
          onOpenAccount={onOpenAccount}
          modelControl={(
            <div className="image-skill-header-models">
              <ImageSkillImageModelPicker
                config={generationConfig ?? { providerId: '', model: '' }}
                imageProviders={imageProviders}
                placement="header"
                providerReady={providerReady}
                onChange={(patch) => persistDraft(draft, patch)}
                onOpenApiSettings={onOpenApiSettings ? openApiSettings : undefined}
              />
              {isAdmin ? (
                <div
                  className={'image-skill-header-service ' + (promptProviderReady ? 'is-ready' : 'is-missing')}
                  aria-label={promptProviderReady
                    ? `${promptUsesAdminRelay ? '管理员专属中转' : '平台共享中转'}，文本模型：${promptModelTitle}`
                    : '文字模型服务尚未配置'}
                >
                  <i />
                  <span>{promptProviderReady ? (promptUsesAdminRelay ? '管理员专属中转' : '平台共享中转') : '文字模型未就绪'}</span>
                  <small title={promptModelTitle}>{promptProviderReady ? `文本：${promptModelLabel}` : '请到后台配置文字模型'}</small>
                </div>
              ) : null}
            </div>
          )}
          onOpenQueue={() => setMobilePane('results')}
          onOpenHistory={() => setHistoryOpen(true)}
          onReturnWorkspace={onOpenWorkspace}
          closeLabel={closeLabel}
          onClose={onClose}
        />


        <div className="image-skill-workbench__mobile-tabs" role="tablist" aria-label="工作台视图">
          <button type="button" role="tab" aria-selected={mobilePane === 'task'} className={mobilePane === 'task' ? 'is-active' : ''} onClick={() => setMobilePane('task')}>
            {'AI \u52a9\u624b'}
          </button>
          <button type="button" role="tab" aria-selected={mobilePane === 'results'} className={mobilePane === 'results' ? 'is-active' : ''} onClick={() => setMobilePane('results')}>
            {'\u65b9\u6848\u4e0e\u7ed3\u679c'}
          </button>
        </div>

        <div className={`image-skill-workbench__body mobile-pane-${mobilePane}`}>
          <ImageSkillNavigation
            skills={availableSkills}
            selectedSkill={selectedSkill}
            freeSelected={freeGeneration}
            pinnedSkillIds={pinnedSkillIds}
            recentSkillIds={recentSkillIds}
            maxPinnedSkills={MAX_PINNED_SKILLS}
            onSelectFree={() => selectSkill(FREE_GENERATE_IMAGE_SKILL)}
            onSelectSkill={selectSkill}
            onTogglePinned={togglePinnedSkill}
            onOpenVideoOperations={onOpenVideoOperations ? openVideoOperations : undefined}
          />

          <ImageSkillPromptComposer
            skill={selectedSkill}
            freeGeneration={freeGeneration}
            briefMigrationNotice={briefMigrationNotice}
            promptStatus={promptStatus}
            promptError={promptError}
            promptProviderLabel={promptProviderReady
              ? 'AI \u8bc6\u56fe \u00b7 ' + (promptProvider?.profileName ?? promptProvider?.model ?? '\u8bed\u8a00\u6a21\u578b')
              : '\u672a\u8fde\u63a5\u652f\u6301\u770b\u56fe\u7684\u8bed\u8a00\u6a21\u578b'}
            references={(
              <div
                className={'image-skill-reference-dropzone ' + (isReferenceDragActive ? 'is-dragging-files' : '')}
                data-testid="image-skill-reference-dropzone"
                onDragEnter={handleReferenceDragEnter}
                onDragOver={handleReferenceDragOver}
                onDragLeave={handleReferenceDragLeave}
                onDrop={handleReferenceDrop}
              >
                <ImageSkillReferenceSlots
                  productAssetId={productAssetId}
                  styleAssetId={styleAssetId}
                  sceneAssetId={sceneAssetId}
                  directAssetIds={directReferenceAssetIds}
                  connectedAssetIds={referenceAssetIds}
                  totalCount={allReferenceAssetIds.length}
                  maxCount={MAX_REFERENCE_ASSET_COUNT}
                  uploading={uploading}
                  onUpload={openReferenceUpload}
                  onRemoveAsset={removeReferenceAsset}
                  onSetPrimary={setPrimaryReference}
                  onPreviewAsset={(assetId, label) => onOpenImagePreview(assetId, label)}
                />
                {isReferenceDragActive ? (
                  <div className="image-skill-reference-dropzone__hint" role="status">
                    <strong>{'\u677e\u5f00\u5373\u53ef\u6279\u91cf\u6dfb\u52a0\u53c2\u8003\u56fe'}</strong>
                    <small>{'\u4f1a\u81ea\u52a8\u4fdd\u7559\u5df2\u6709\u56fe\u7247 \u00b7 \u652f\u6301 PNG\u3001JPG\u3001WebP'}</small>
                  </div>
                ) : null}
                {uploadError ? <p className="image-skill-inline-error">{uploadError}</p> : null}
              </div>
            )}
            conversationMessages={draft.conversation?.messages ?? []}
            referenceCount={allReferenceAssetIds.length}
            referenceLimit={MAX_REFERENCE_ASSET_COUNT}
            referenceUploadDisabled={referenceDropDisabled}
            aspectRatio={generationConfig?.aspectRatio}
            generationParameterSummary={generationParameterSummary}
            estimatedCredits={assistantCreditEstimate}
            usageUnit="积分"
            insufficientCredits={computeCreditBalance !== null && computeCreditBalance < assistantCreditEstimate}
            assistantBusy={promptStatus === 'running'}
            assistantActivityLabel={freeGeneration
              ? '\u6b63\u5728\u6574\u7406\u81ea\u7531\u751f\u56fe\u4efb\u52a1\u2026'
              : resolveImageSkillConversationPhase(draft) === 'recognizing'
                ? '\u6b63\u5728\u8bc6\u522b\u53c2\u8003\u56fe\u5e76\u6838\u5bf9 Skill \u5fc5\u8981\u4fe1\u606f\u2026'
                : resolveImageSkillConversationPhase(draft) === 'planning'
                  ? `\u6b63\u5728\u6267\u884c${draft.outputSpec?.count ?? draft.desiredPromptCount ?? 1}${draft.outputSpec?.unitLabel ?? '\u5c4f'}\u7b56\u5212\uff0c\u5b8c\u6210\u540e\u4f1a\u5199\u5165\u53f3\u4fa7\u5e76\u81ea\u52a8\u5f00\u59cb\u751f\u56fe\u2026`
                  : '\u6b63\u5728\u6309\u5f53\u524d Skill \u6574\u7406\u65b9\u6848\u2026'}
            existingFreeTaskCount={freeGeneration ? draft.promptVariants?.length ?? 0 : undefined}
            freeTaskConfirmation={pendingFreeTaskConfirmation ? {
              taskCount: pendingFreeTaskConfirmation.variants.length,
              replaceExisting: pendingFreeTaskConfirmation.replaceExisting,
            } : undefined}
            onSendAssistantMessage={(content, options) => {
              const replacingFreeTasks = freeGeneration
                && options?.replaceFreeTasks
                && Boolean(draft.promptVariants?.length);
              if (replacingFreeTasks && !window.confirm(
                `将用本次提示词覆盖当前 ${draft.promptVariants?.length ?? 0} 组待生成方案。对话、参考图和已生成图片会保留。是否继续？`,
              )) return false;
              void sendAssistantMessage(content, options);
              return true;
            }}
            onConfirmFreeTasks={confirmFreeTaskPlan}
            onCancelFreeTasks={cancelFreeTaskPlan}
            onOpenReferenceUpload={openReferenceUpload}
            onOpenGenerationSettings={openGenerationSettings}
            canClearConversation={Boolean(
              draft.conversation?.messages.length
              || draft.brief
              || draft.promptVariants?.length
              || allReferenceAssetIds.length
            )}
            onClearConversation={() => {
              if (!draft.conversation?.messages.length && !draft.brief && !draft.promptVariants?.length && !allReferenceAssetIds.length) return;
              if (!window.confirm('\u786e\u8ba4\u7ed3\u675f\u5f53\u524d AI \u5bf9\u8bdd\u5e76\u5f00\u59cb\u65b0\u4ea7\u54c1\uff1f\n\u5f53\u524d\u4ea7\u54c1\u4f1a\u4fdd\u7559\u5728\u5386\u53f2\u6279\u6b21\uff0c\u53f3\u4fa7\u5c06\u5207\u6362\u5230\u7b49\u5f85\u4e0a\u4f20\u7684\u7a7a\u767d\u4ea7\u54c1\u3002')) return;
              resetCurrentSkillSession();
            }}
          />

          <div className="image-skill-delivery-pane">
            <ImageSkillProductBatchSection
              batches={productBatchSummaries}
              historyCollapsed={taskInFlight}
              onSelect={selectProductBatch}
              onCreate={createProductBatch}
              onDownloadAll={downloadCurrentBatchImages}
            downloadAllBusy={downloadAllBusy}
            onRequestResultCleanup={requestResultCleanup}
            resultCleanupDisabled={taskInFlight || (!currentCleanupHasTarget && !historyCleanupHasTarget)}
            onRequestHistoryCleanup={() => requestResultCleanup('history')}
            historyCleanupDisabled={taskInFlight || !historyCleanupHasTarget}
            onRename={renameProductBatch}
            onDelete={deleteProductBatch}
          >
            <ImageSkillPlanBoard
              skill={selectedSkill}
              freeGeneration={freeGeneration}
              variants={(draft.promptVariants ?? []).map((variant) => (
                allPlansRequired ? { ...variant, selected: true } : variant
              ))}
              clarificationInProgress={!freeGeneration
                && promptStatus === 'running'
                && resolveImageSkillConversationPhase(draft) === 'recognizing'}
              previewAssetIds={allReferenceAssetIds}
              previewAspectRatio={generationConfig?.aspectRatio}
              promptStatus={promptStatus}
              promptError={promptError ?? providerCapabilityError}
              promptProviderLabel={promptProviderReady
                ? 'AI \u8bc6\u56fe \u00b7 ' + (promptProvider?.profileName ?? promptProvider?.model ?? '\u8bed\u8a00\u6a21\u578b')
                : '\u8bf7\u5148\u8fde\u63a5\u652f\u6301\u770b\u56fe\u7684\u8bed\u8a00\u6a21\u578b'}
              generationSettings={generationConfig ? (
                <ImageSkillGenerationSettings
                  config={generationConfig}
                  imageProviders={imageProviders}
                  embedded
                  showModel={false}
                  running={taskInFlight}
                  providerReady={providerReady}
                  onChange={(patch) => persistDraft(draft, patch)}
                  onOpenApiSettings={onOpenApiSettings ? openApiSettings : undefined}
                />
              ) : null}
              generationSettingsOpen={generationSettingsOpen}
              generationSettingsAnchor={generationSettingsAnchor}
              generationSettingsSummary={generationConfig
                ? generationConfig.aspectRatio
                  + ' \u00b7 ' + generationConfig.imageSize
                  + ' \u00b7 \u6bcf\u65b9\u6848 ' + imagesPerPlan + ' \u5f20'
                : undefined}
              imageGenerationLabel={(freeGeneration
                ? '\u5e76\u53d1 ' + normalizeImageSkillGenerationConcurrency(draft.generationConcurrency) + ' \u8def \u00b7 \u751f\u6210 ' + selectedPlanCount + ' \u7ec4 ' + totalSelectedImageCount + ' \u5f20\u56fe\u7247'
                : sequenceOutput
                ? '\u751f\u6210\u5b8c\u6574 ' + selectedPlanCount + currentOutputSpec.unitLabel
                  + ' \u00b7 ' + totalSelectedImageCount + ' \u5f20\u56fe\u7247'
                : selectedPlanCount > 1
                  ? '\u5e76\u53d1 ' + normalizeImageSkillGenerationConcurrency(draft.generationConcurrency) + ' \u8def \u00b7 \u751f\u6210 ' + totalSelectedImageCount + ' \u5f20\u56fe\u7247'
                  : '\u751f\u6210 ' + imagesPerPlan + ' \u5f20\u56fe\u7247')
                + ' \u00b7 ' + generationCreditEstimate.totalCredits + ' \u7b97\u529b'}
              generationSummary={(freeGeneration
                ? '\u5df2\u9009 ' + selectedPlanCount + ' \u7ec4\u4efb\u52a1'
                : sequenceOutput
                ? '\u5df2\u8bc6\u522b ' + currentOutputSpec.count + currentOutputSpec.unitLabel
                  + ' \u00b7 \u5df2\u9009 ' + selectedPlanCount + currentOutputSpec.unitLabel
                : '\u5df2\u9009 ' + selectedPlanCount + ' \u4e2a\u65b9\u6848')
                + ' \u00b7 \u9884\u8ba1\u751f\u6210 ' + totalSelectedImageCount + ' \u5f20 \u00b7 \u81ea\u52a8\u4fdd\u5b58'}
              outputMode={currentOutputSpec.mode}
              outputUnitLabel={currentOutputSpec.unitLabel}
              expectedPlanCount={freeGeneration ? (draft.promptVariants?.length ?? 0) : currentOutputSpec.count}
              expectedImagesPerPlan={imagesPerPlan}
              selectedPlanCount={selectedPlanCount}
              planMode={planMode}
              supportsBatchPlans={supportsBatchPlans}
              allPlansRequired={allPlansRequired}
              generatingImages={currentBatchTaskInFlight}
              canGenerateImages={canGenerate && !taskInFlight}
              canRegenerateImages={canRegenerate}
              generationConcurrency={normalizeImageSkillGenerationConcurrency(
                draft.generationConcurrency,
              )}
              variantStatusById={Object.fromEntries([
                ...(running ? (draft.promptVariants ?? []).flatMap((variant) => (
                  variant.generationStatus === 'running' || variant.generationStatus === 'queued'
                    ? [[variant.id, variant.generationStatus] as const]
                    : []
                )) : []),
                ...currentBatchTaskStates.map((task) => [task.variantId, task.status] as const),
              ])}
              variantGenerationTimingById={Object.fromEntries(currentBatchTaskStates.flatMap((task) => (
                task.startedAt || task.endedAt
                  ? [[task.variantId, {
                      startedAt: task.startedAt,
                      endedAt: task.endedAt,
                    }] as const]
                  : []
              )))}
              variantErrorById={Object.fromEntries(currentBatchTaskStates.flatMap((task) => (
                task.error ? [[task.variantId, task.error]] : []
              )))}
              resultItems={currentResultItems}
              currentOutputAssetId={node.outputAssetIds?.[0]}
              onToggleVariant={togglePromptVariant}
              onPlanModeChange={changePlanMode}
              onSelectAllVariants={selectAllPromptVariants}
              onGenerationSettingsOpenChange={setGenerationSettingsOpen}
              onGenerateImages={runGeneration}
              onStopGeneration={stopPromptBatch}
              onRefreshPlans={() => void sendAssistantMessage('', {
                action: IMAGE_SKILL_REFRESH_ACTION,
              })}
              onClearPlans={clearPromptVariants}
              onRetryFailed={retryFailedPromptTasks}
              onSelectResult={(item) => setSelectedHistoryId(item.id)}
              onSetOutput={onSetHistoryOutput}
              onOpenImageEdit={onOpenImageEdit}
              onDownloadResult={(item) => onDownloadImage(item.assetId, selectedSkill.title + '-' + item.id)}
              onOpenResult={(item) => onOpenImagePreview(item.assetId, selectedSkill.title + ' / ' + item.model)}
              onGenerationConcurrencyChange={updateGenerationConcurrency}
              onUpdateVariant={updatePromptVariant}
              onRegenerateVariant={regeneratePromptVariant}
              onDeleteVariant={deletePromptVariant}
              onDuplicateVariant={duplicatePromptVariant}
            />
            </ImageSkillProductBatchSection>

          </div>
        </div>

        <ImageSkillOperationsFooter
          skillTitle={selectedSkill.title}
          imageSize={generationConfig?.imageSize}
          aspectRatio={generationConfig?.aspectRatio}
          model={generationConfig?.model}
          providerId={generationConfig?.providerId}
          count={totalSelectedImageCount}
          onOpenSkill={() => setSkillPaletteOpen(true)}
          onOpenSettings={() => {
            setMobilePane('task');
            openGenerationSettings();
          }}
        />

        <ImageSkillCommandPalette
          open={skillPaletteOpen}
          skills={availableSkills}
          currentSkill={selectedSkill}
          currentCount={Math.min(MAX_IMAGE_GENERATION_COUNT, Math.max(1, generationConfig?.count ?? selectedSkill.defaultCount))}
          currentAspectRatio={generationConfig?.aspectRatio}
          currentImageSize={generationConfig?.imageSize}
          pinnedSkillIds={pinnedSkillIds}
          maxPinnedSkills={MAX_PINNED_SKILLS}
          getDraftImpact={getSkillDraftImpact}
          onTogglePinned={togglePinnedSkill}
          onRestoreDefaultPins={() => updatePinnedSkills([...DEFAULT_PINNED_IMAGE_SKILL_IDS])}
          onApply={(skill) => {
            selectSkill(skill);
            setSkillPaletteOpen(false);
          }}
          onClose={() => setSkillPaletteOpen(false)}
        />

        {resultCleanupDialog && resultCleanupPlan ? (
          <div
            className="image-skill-result-cleanup-dialog"
            role="presentation"
            onMouseDown={(event) => {
              if (
                event.target === event.currentTarget
                && !resultCleanupBusy
                && !downloadAllBusy
              ) setResultCleanupDialog(undefined);
            }}
          >
            <div
              className="image-skill-result-cleanup-dialog__panel"
              role="dialog"
              aria-modal="true"
              aria-labelledby="image-skill-result-cleanup-title"
            >
              <div className="image-skill-result-cleanup-dialog__icon" aria-hidden="true">
                <Trash2 size={19} />
              </div>
              <div className="image-skill-result-cleanup-dialog__body">
                <h2 id="image-skill-result-cleanup-title">选择要清理的范围</h2>
                <p>不会删除当前 Skill、参考图、输入内容和 AI 对话。清理历史产品时才会移除下方历史列表。</p>
              </div>

              <div className="image-skill-result-cleanup-dialog__scopes" role="radiogroup" aria-label="清理范围">
                <button
                  type="button"
                  role="radio"
                  aria-checked={resultCleanupDialog.scope === 'current'}
                  className={resultCleanupDialog.scope === 'current' ? 'is-selected' : ''}
                  disabled={!currentCleanupHasTarget}
                  onClick={() => setResultCleanupDialog((current) => current
                    ? { ...current, scope: 'current', downloadStarted: false }
                    : current)}
                >
                  <strong>清理当前产品结果</strong>
                  <span>移除当前产品的方案图、失败记录和生成状态；保留下方历史产品。</span>
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={resultCleanupDialog.scope === 'history'}
                  className={resultCleanupDialog.scope === 'history' ? 'is-selected' : ''}
                  disabled={!historyCleanupHasTarget}
                  onClick={() => setResultCleanupDialog((current) => current
                    ? { ...current, scope: 'history', downloadStarted: false }
                    : current)}
                >
                  <strong>清理历史产品</strong>
                  <span>移除下方历史产品及对应方案/生成记录；保留当前产品。</span>
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={resultCleanupDialog.scope === 'all'}
                  className={resultCleanupDialog.scope === 'all' ? 'is-selected is-danger' : 'is-danger'}
                  disabled={!currentCleanupHasTarget && !historyCleanupHasTarget}
                  onClick={() => setResultCleanupDialog((current) => current
                    ? { ...current, scope: 'all', downloadStarted: false }
                    : current)}
                >
                  <strong>清理全部结果</strong>
                  <span>当前产品结果和下方历史产品都会移除；保留 Skill、参考图和输入内容。</span>
                </button>
              </div>

              <div className={`image-skill-result-cleanup-dialog__summary${resultCleanupDialog.downloadStarted ? ' is-downloaded' : ''}`}>
                {resultCleanupDialog.downloadStarted ? (
                  <>
                    <strong>压缩包已开始下载</strong>
                    <span>浏览器无法确认文件是否真正保存，请检查下载完成后再继续。</span>
                  </>
                ) : (
                  <>
                    <strong>
                      将移除 {resultCleanupPlan.removedAssetIds.length} 张图片、
                      {resultCleanupPlan.removedHistoryItemIds.length} 条记录
                      {resultCleanupPlan.removedProductBatchIds.length
                        ? `、${resultCleanupPlan.removedProductBatchIds.length} 个历史产品`
                        : ''}
                    </strong>
                    <span>
                      {resultCleanupDownloadTargets.length
                        ? `尚未保存时，建议先下载将清理范围内的 ${resultCleanupDownloadTargets.length} 张图片。`
                        : '当前范围没有可下载图片，可直接清理记录。'}
                    </span>
                  </>
                )}
              </div>

              <div className="image-skill-result-cleanup-dialog__actions">
                <button
                  type="button"
                  className="image-skill-result-cleanup-dialog__cancel"
                  onClick={() => setResultCleanupDialog(undefined)}
                  disabled={resultCleanupBusy || downloadAllBusy}
                >
                  {resultCleanupDialog.downloadStarted ? '暂不清理' : '取消'}
                </button>
                {!resultCleanupDialog.downloadStarted ? (
                  <button
                    type="button"
                    className="image-skill-result-cleanup-dialog__download"
                    onClick={() => void downloadAllResultsBeforeCleanup()}
                    disabled={resultCleanupBusy || downloadAllBusy || !resultCleanupDownloadTargets.length}
                  >
                    {downloadAllBusy
                      ? <LoaderCircle size={15} className="is-spinning" />
                      : <Download size={15} />}
                    {downloadAllBusy ? '正在打包' : '先下载全部'}
                  </button>
                ) : null}
                <button
                  type="button"
                  className="image-skill-result-cleanup-dialog__confirm"
                  onClick={() => void confirmResultCleanup()}
                  disabled={
                    resultCleanupBusy
                    || downloadAllBusy
                    || (!resultCleanupPlan.removedHistoryItemIds.length
                      && !resultCleanupPlan.removedProductBatchIds.length)
                  }
                >
                  {resultCleanupBusy ? <LoaderCircle size={15} className="is-spinning" /> : <Trash2 size={15} />}
                  {resultCleanupBusy
                    ? '正在清理'
                    : resultCleanupDialog.downloadStarted
                      ? '已确认保存，立即清理'
                      : '直接清理'}
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {pendingDeleteBatchId ? (() => {
          const pendingBatch = (draft.productBatches ?? []).find((batch) => batch.id === pendingDeleteBatchId);
          if (!pendingBatch) return null;
          return (
            <div
              className="image-skill-product-delete-dialog"
              role="presentation"
              onMouseDown={(event) => {
                if (event.target === event.currentTarget) setPendingDeleteBatchId(undefined);
              }}
            >
              <div
                className="image-skill-product-delete-dialog__panel"
                role="dialog"
                aria-modal="true"
                aria-labelledby="image-skill-product-delete-title"
              >
                <div className="image-skill-product-delete-dialog__icon" aria-hidden="true">
                  <span>!</span>
                </div>
                <div className="image-skill-product-delete-dialog__body">
                  <h2 id="image-skill-product-delete-title">删除产品批次？</h2>
                  <p>
                    将删除“{pendingBatch.title}”及其生成记录，此操作不可撤销。
                  </p>
                </div>
                <div className="image-skill-product-delete-dialog__actions">
                  <button
                    type="button"
                    className="image-skill-product-delete-dialog__cancel"
                    onClick={() => setPendingDeleteBatchId(undefined)}
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    className="image-skill-product-delete-dialog__confirm"
                    onClick={confirmDeleteProductBatch}
                  >
                    删除产品
                  </button>
                </div>
              </div>
            </div>
          );
        })() : null}

        {historyOpen ? (
          <ImageSkillHistoryDrawer
            history={node.generationHistory ?? []}
            taskStates={batchTaskStates}
            products={(draft.productBatches ?? []).map((batch) => ({
              id: batch.id,
              title: batch.title,
              skillTitle: (allAvailableSkills.find((skill) => skill.id === batch.draft.skillId)
                ?? resolveImageSkill(batch.draft.skillId)).title,
              coverAssetId: batch.productAssetId ?? batch.referenceAssetIds[0],
            }))}
            activeProductBatchId={draft.activeProductBatchId}
            currentOutputAssetId={node.outputAssetIds?.[0]}
            openingDisabled={taskInFlight}
            onClose={() => setHistoryOpen(false)}
            onOpenBatch={(batch) => {
              if (batch.productBatchId && batch.productBatchId !== draft.activeProductBatchId) {
                selectProductBatch(batch.productBatchId);
              }
              if (batch.items[0]) setSelectedHistoryId(batch.items[0].id);
              setMobilePane('results');
              setHistoryOpen(false);
            }}
            onSetOutput={onSetHistoryOutput}
            onCreateNode={onCreateNodeFromHistory}
            onOpenImageEdit={onOpenImageEdit}
            onDownload={(item) => onDownloadImage(item.assetId, `${item.promptVariantTitle ?? selectedSkill.title}-${item.id}`)}
            onOpenPreview={(item) => onOpenImagePreview(item.assetId, `${selectedSkill.title} / ${item.model}`)}
            onRetryBatch={retryFailedPromptTasks}
            onClearHistory={clearTaskHistory}
          />
        ) : null}
      </section>
    </div>
  );
}
