import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from 'react';
import { ChevronDown, Image as ImageIcon } from 'lucide-react';
import {
  DEFAULT_PINNED_IMAGE_SKILL_IDS,
  FREE_GENERATE_IMAGE_SKILL,
  createDefaultImageSkillConfig,
  imageSkillContextSignature,
  normalizeCanvasImageSkillConfig,
  normalizeImageSkillPlatform,
  normalizePinnedImageSkillIds,
  resolveImageSkill,
  suggestImageSkillBrief,
  useAvailableImageSkills,
  type ImageSkillDefinition,
} from '../../../canvas/imageSkills/imageSkillRegistry';
import { MAX_IMAGE_GENERATION_COUNT } from '../../../canvas/imageGenerationLimits';
import { estimateImageGenerationCredits } from '../../../canvas/imageGenerationCredits';
import {
  buildImageSkillAssistantRequest,
  createFreePromptVariants,
  isImageSkillContinuationConfirmation,
  isImageSkillVisibleFactsContinuationRequest,
  parseImageSkillAssistantResponse,
} from '../../../canvas/imageSkills/imageSkillPromptVariants';
import {
  hasCurrentImageSkillRecognition,
  hasSuccessfulImageSkillVisionExchange,
  humanizeImageSkillAssistantFailure,
  imageSkillPlanningActionLabel,
  imageSkillReferenceSignature,
  isGenericImageSkillConfirmationField,
  isImageSkillPlanningStartRequest,
  isImageSkillRecognitionRetryRequest,
  protectImageSkillConversationPhase,
  resolveImageSkillConversationPhase,
  shouldAutoGenerateImageSkillPlan,
  shouldOfferImageSkillPlanningAction,
  shouldSendImageSkillReferenceImages,
} from '../../../canvas/imageSkills/imageSkillConversationFlow';
import {
  inferImageSkillSequenceSpec,
  MAX_IMAGE_SKILL_PLAN_COUNT,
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
import { useTextProviderRuntime } from '../../../providers';
import { callLLM, type ProviderConfig } from '../../../services/llm';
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
  runImageSkillPromptBatch,
  stopImageSkillPromptTask,
  type ImageSkillBatchTask,
  type ImageSkillBatchTaskState,
} from '../../../features/image-operations/imageSkillBatchRunner';
import {
  createAssetId,
  ensureImageAssetPreview,
  getImageAsset,
  fileToDataUrl,
  saveImageAsset,
} from '../../../utils/assetRepository';
import { downloadImagePreviewTargetZip, type ImagePreviewDownloadTarget } from '../../../canvas/features/image-preview/imagePreviewBatchDownload';
import { readStorage, writeStorage } from '../../../utils/storage';
import { useToastStore } from '../../../store/toastStore';
import { ImageSkillHistoryDrawer } from './ImageSkillHistoryDrawer';
import {
  ImageSkillReferenceSlots,
  type ImageSkillReferenceSlot,
} from './ImageSkillReferenceSlots';
import {
  ImageSkillPromptComposer,
  type ImageSkillPlanMode,
} from './ImageSkillPromptComposer';
import { ImageSkillPlanBoard } from './ImageSkillPlanBoard';
import { ImageSkillNavigation } from './ImageSkillNavigation';
import { ImageSkillGenerationSettings } from './ImageSkillGenerationSettings';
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

const PINNED_SKILLS_STORAGE_KEY = 'canvas-image-skill-pins-v1';
const RECENT_SKILLS_STORAGE_KEY = 'canvas-image-skill-recent-v1';
const MAX_PINNED_SKILLS = 50;
const MAX_RECENT_SKILLS = 8;

type MobilePane = 'task' | 'results';

interface ImageSkillWorkbenchProps {
  node: CanvasNodeData;
  imageProviders: ImageProviderConfig[];
  referenceAssetIds: string[];
  onClose: () => void;
  closeLabel?: string;
  onOpenWorkspace?: () => void;
  onOpenPromptDiagnostic?: (seedPrompt?: string) => void;
  onPatchNode: (id: string, patch: Partial<CanvasNodeData>) => void;
  onRunNode: (id: string) => void | Promise<unknown>;
  onSetHistoryOutput: (item: CanvasGenerationHistoryItem) => void;
  onCreateNodeFromHistory: (item: CanvasGenerationHistoryItem) => void;
  onCreateBranchFromHistory: (item: CanvasGenerationHistoryItem) => void;
  onDownloadImage: (assetId: string, title: string) => void;
  onOpenImagePreview: (assetId: string, title: string) => void;
  onOpenApiSettings: () => void;
  onOpenAccount?: () => void;
}

interface ImageSkillQueuedTask {
  id: string;
  prompt: string;
  draft: CanvasImageSkillConfig;
  generationConfig: NonNullable<CanvasNodeData['generationConfig']>;
  planningProviderLabel?: string;
  planningModel?: string;
  count: number;
}

function uniqueAssetIds(...groups: Array<Array<string | undefined>>) {
  return Array.from(new Set(groups.flat().filter(Boolean) as string[]));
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

const PLATFORM_MANAGED_TEXT_PROVIDER_ID = 'platform-managed-text';
const PLATFORM_MANAGED_TEXT_MODEL_PLACEHOLDER = 'platform-text-default';
const IMAGE_SKILL_ASSISTANT_ID = 'image-skill-task-assistant';

function isPromptTextProviderReady(provider: ProviderConfig | undefined) {
  if (!provider?.baseUrl.trim() || !provider.apiKey.trim()) return false;
  if (provider.id !== PLATFORM_MANAGED_TEXT_PROVIDER_ID) return true;
  return provider.status === 'success'
    && provider.model.trim() !== PLATFORM_MANAGED_TEXT_MODEL_PLACEHOLDER;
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
  const migrated = migration.changed ? { ...config, brief: migration.brief } : config;
  if (migrated.productBatches?.length && migrated.activeProductBatchId) return migrated;
  const now = new Date().toISOString();
  const id = `product-batch-${Date.now()}`;
  const snapshot = stripProductBatchState(migrated);
  const batch: CanvasImageSkillProductBatch = {
    id,
    title: '\u5f53\u524d\u4ea7\u54c1',
    productAssetId: migrated.referenceSlots?.product,
    referenceAssetIds: uniqueAssetIds(node.referencedAssetIds ?? [], Object.values(migrated.referenceSlots ?? {})),
    createdAt: now,
    updatedAt: now,
    draft: snapshot,
    ...(node.generationConfig ? { generation: snapshotGenerationConfig(node.generationConfig) } : {}),
  };
  return {
    ...migrated,
    productBatches: [batch],
    activeProductBatchId: id,
  };
}

function skillDraftContextKey(draft: Pick<CanvasImageSkillConfig, 'skillId' | 'skillVersion'>) {
  return `${draft.skillId}@${draft.skillVersion}`;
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

function restorePromptVariantsFromHistory(
  existing: CanvasImageSkillPromptVariant[] | undefined,
  batchId: string,
  history: CanvasGenerationHistoryItem[],
) {
  if (existing?.length) return existing;
  const recovered = new Map<string, CanvasImageSkillPromptVariant>();
  history
    .filter((item) => item.productBatchId === batchId || !item.productBatchId)
    .forEach((item) => {
      const id = item.promptVariantId ?? item.id;
      const current = recovered.get(id);
      const assetIds = item.status === 'success' && item.assetId
        ? [...new Set([...(current?.generationAssetIds ?? []), item.assetId])]
        : current?.generationAssetIds;
      recovered.set(id, {
        id,
        title: item.promptVariantTitle?.trim() || current?.title || `方案 ${recovered.size + 1}`,
        prompt: item.prompt || current?.prompt || '',
        selected: true,
        generationStatus: item.status === 'success' ? 'success' : 'error',
        generationAssetIds: assetIds,
        generationError: item.error,
      });
    });
  return recovered.size ? [...recovered.values()] : existing;
}

function syncProductBatch(
  config: CanvasImageSkillConfig,
  referenceAssetIds: string[],
  generationConfig?: NonNullable<CanvasNodeData['generationConfig']>,
) {
  const now = new Date().toISOString();
  const existing = config.productBatches ?? [];
  const activeId = config.activeProductBatchId ?? existing[0]?.id ?? `product-batch-${Date.now()}`;
  const active = existing.find((batch) => batch.id === activeId);
  const snapshot = stripProductBatchState(config);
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
  onOpenPromptDiagnostic,
  onPatchNode,
  onRunNode,
  onSetHistoryOutput,
  onCreateNodeFromHistory,
  onCreateBranchFromHistory,
  onDownloadImage,
  onOpenImagePreview,
  onOpenApiSettings,
  onOpenAccount,
}: ImageSkillWorkbenchProps) {
  const { textProviders, activeTextProviderId } = useTextProviderRuntime();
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
  const pendingUploadSlotRef = useRef<ImageSkillReferenceSlot>('product');
  const [draft, setDraft] = useState<CanvasImageSkillConfig>(() => initialSkillConfig(node));
  const [briefMigrationNotice, setBriefMigrationNotice] = useState<string | undefined>(
    () => initialBriefMigrationNotice(node),
  );
  const [pinnedSkillIds, setPinnedSkillIds] = useState(() => normalizePinnedImageSkillIds(
    readStorage(PINNED_SKILLS_STORAGE_KEY, DEFAULT_PINNED_IMAGE_SKILL_IDS),
  ));
  const [recentSkillIds, setRecentSkillIds] = useState<string[]>(() => {
    const stored = readStorage<unknown>(RECENT_SKILLS_STORAGE_KEY, []);
    return Array.isArray(stored)
      ? stored.filter((item): item is string => typeof item === 'string').slice(0, MAX_RECENT_SKILLS)
      : [];
  });
  const [planMode, setPlanMode] = useState<ImageSkillPlanMode>('single');
  const [generationSettingsOpen, setGenerationSettingsOpen] = useState(false);
  const [generationSettingsAnchor, setGenerationSettingsAnchor] = useState<{ left: number; top: number; width: number }>();
  const [skillPaletteOpen, setSkillPaletteOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [selectedHistoryId, setSelectedHistoryId] = useState<string>();
  const [downloadAllBusy, setDownloadAllBusy] = useState(false);
  const [pendingDeleteBatchId, setPendingDeleteBatchId] = useState<string>();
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
  const batchTaskStatesRef = useRef<ImageSkillBatchTaskState[]>([]);
  const batchAbortControllerRef = useRef<AbortController | undefined>(undefined);
  const stoppedBatchTaskIdsRef = useRef<Set<string>>(new Set());
  const pendingBatchRunsRef = useRef<ImageSkillBatchTask[][]>([]);
  const generationHistoryRef = useRef<CanvasGenerationHistoryItem[]>(node.generationHistory ?? []);
  const activeTaskRef = useRef<ImageSkillQueuedTask | undefined>(undefined);
  const queuedTasksRef = useRef<ImageSkillQueuedTask[]>([]);
  const activeRunObservedRef = useRef(false);
  const wasRunningRef = useRef(false);
  const taskSequenceRef = useRef(0);
  const skillDraftsRef = useRef<Record<string, CanvasImageSkillConfig>>({});
  const pendingAutoGenerationPlanSignatureRef = useRef<string | undefined>(undefined);
  const pushToast = useToastStore((state) => state.pushToast);

  const generationConfig = node.generationConfig;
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
    const activeProvider = textProviders.find((item) => item.id === activeTextProviderId);
    const managedProvider = textProviders.find((item) => item.id === PLATFORM_MANAGED_TEXT_PROVIDER_ID);
    return [activeProvider, managedProvider, ...textProviders]
      .find((provider) => isPromptTextProviderReady(provider))
      ?? activeProvider
      ?? textProviders[0];
  }, [activeTextProviderId, textProviders]);
  const promptProviderReady = isPromptTextProviderReady(promptProvider);
  const readyTextServiceCount = textProviders.filter(isPromptTextProviderReady).length;
  const promptModelLabel = promptProvider?.model.trim() || promptProvider?.profileName.trim() || '\u672a\u9009\u62e9\u6a21\u578b';
  const promptModelTitle = [promptProvider?.profileName.trim(), promptProvider?.model.trim()]
    .filter(Boolean)
    .join(' / ') || promptModelLabel;
  const directReferenceAssetIds = node.referencedAssetIds ?? [];
  const allReferenceAssetIds = uniqueAssetIds(referenceAssetIds, directReferenceAssetIds);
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
  const nextReferenceDropSlot: ImageSkillReferenceSlot | undefined = !productAssetId
    ? 'product'
    : !styleAssetId
      ? 'style'
      : !sceneAssetId
        ? 'scene'
        : undefined;
  const referenceDropDisabled = uploading || allReferenceAssetIds.length >= 6 || !nextReferenceDropSlot;
  const activeProvider = imageProviders.find((provider) => provider.id === generationConfig?.providerId);
  const providerReady = generationConfig?.providerId === 'codex-sidecar' || Boolean(
    activeProvider?.baseUrl.trim() && activeProvider?.apiKey.trim(),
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

  useEffect(() => {
    const stalePlan = Boolean(draft.promptVariants?.length) && !currentPlanIsValid;
    if (
      freeGeneration
      || !selectedSkillVersionChanged
        && !selectedSkillContextChanged
        && !conversationContextChanged
        && !stalePlan
    ) return;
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
  const batchRunningTasks = batchTaskStates.filter((task) => task.status === 'running');
  const batchQueuedTasks = batchTaskStates.filter((task) => task.status === 'queued');
  const taskInFlight = running || Boolean(activeTask) || batchRunningTasks.length > 0 || batchQueuedTasks.length > 0;
  const taskQueueCount = (taskInFlight ? 1 : 0) + queuedTasks.length + batchQueuedTasks.length;
  const imagesPerPlan = sequenceOutput
    ? 1
    : Math.min(MAX_IMAGE_GENERATION_COUNT, Math.max(1, generationConfig?.count ?? selectedSkill.defaultCount));
  const selectedPlanCount = selectedPromptVariants.length;
  const totalSelectedImageCount = imagesPerPlan * Math.max(1, selectedPlanCount);
  const generationCreditEstimate = estimateImageGenerationCredits({
    count: Math.max(1, totalSelectedImageCount),
    imageSize: generationConfig?.imageSize,
    model: generationConfig?.model,
  });

  useEffect(() => {
    const pendingSignature = pendingAutoGenerationPlanSignatureRef.current;
    if (!pendingSignature || promptStatus !== 'success' || taskInFlight) return;
    if (draft.promptPlanSignature !== pendingSignature || !draft.promptVariants?.length) return;
    if (!canGenerate) {
      pendingAutoGenerationPlanSignatureRef.current = undefined;
      setPromptStatus('error');
      setPromptError(providerCapabilityError
        ?? '\u65b9\u6848\u5df2\u6574\u7406\u5b8c\u6210\uff0c\u4f46\u5f53\u524d\u751f\u56fe\u6a21\u578b\u6216\u53c2\u6570\u4e0d\u53ef\u7528\uff0c\u8bf7\u68c0\u67e5\u751f\u6210\u8bbe\u7f6e\u3002');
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
  const currentProductBatchId = draft.activeProductBatchId;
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
  const productBatchSummaries = useMemo<ImageSkillProductBatchSummary[]>(() => {
    const batches = draft.productBatches ?? [];
    return batches
      .map((batch) => {
        const history = (node.generationHistory ?? []).filter((item) => (
          item.productBatchId === batch.id
            || (!item.productBatchId && batch.id === currentProductBatchId)
        ));
        const completedIds = new Set(
          history.filter((item) => item.status === 'success' && item.assetId)
            .map((item) => item.promptVariantId ?? item.id),
        );
        const downloadableCount = imageSkillDownloadTargets(history, batch.title).length;
        return {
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
        };
      })
      .sort((left, right) => Number(right.isActive) - Number(left.isActive)
        || right.updatedAt.localeCompare(left.updatedAt));
  }, [currentProductBatchId, draft.productBatches, generationConfig?.aspectRatio, node.generationHistory]);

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

  useEffect(() => {
    const initialDraft = initialSkillConfig(node);
    const activeProductBatchId = initialDraft.activeProductBatchId;
    const migratedHistory = (node.generationHistory ?? []).map((item) => (
      item.productBatchId || !activeProductBatchId
        ? item
        : { ...item, productBatchId: activeProductBatchId }
    ));
    const activeBatch = initialDraft.productBatches?.find((batch) => batch.id === activeProductBatchId);
    const recoveredVariants = activeBatch
      ? restorePromptVariantsFromHistory(initialDraft.promptVariants, activeBatch.id, migratedHistory)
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
    skillDraftsRef.current = { [skillDraftContextKey(nextDraft)]: nextDraft };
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
      || !node.generationConfig?.imageSkill?.productBatches?.length)) {
      onPatchNode(node.id, {
        generationConfig: {
          ...generationConfig,
          imageSkill: nextDraft,
        },
        generationHistory: migratedHistory,
      });
    }
  }, [node.id]);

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
  }, [generationSettingsOpen, historyOpen, onClose, skillPaletteOpen]);

  function persistDraft(
    nextDraft: CanvasImageSkillConfig,
    generationPatch: Partial<NonNullable<CanvasNodeData['generationConfig']>> = {},
    nodePatch: Partial<CanvasNodeData> = {},
    referenceAssetIdsOverride?: string[],
  ) {
    if (!generationConfig) return;
    const nextGenerationConfig = { ...generationConfig, ...generationPatch };
    const syncedDraft = syncProductBatch(
      nextDraft,
      referenceAssetIdsOverride ?? allReferenceAssetIds,
      nextGenerationConfig,
    );
    skillDraftsRef.current[syncedDraft.skillId] = syncedDraft;
    setDraft(syncedDraft);
    onPatchNode(node.id, {
      ...nodePatch,
      generationConfig: {
        ...nextGenerationConfig,
        ...generationPatch,
        imageSkill: syncedDraft,
      },
    });
  }

  function selectProductBatch(batchId: string) {
    if (batchId === draft.activeProductBatchId || taskInFlight) return;
    const target = draft.productBatches?.find((batch) => batch.id === batchId);
    if (!target) return;
    const nextDraft: CanvasImageSkillConfig = {
      ...target.draft,
      productBatches: draft.productBatches,
      activeProductBatchId: batchId,
    };
    setPromptStatus(nextDraft.promptVariants?.length ? 'success' : 'idle');
    setPromptError(undefined);
    setPlanMode(resolvePlanModeForDraft(resolveImageSkill(nextDraft.skillId), nextDraft));
    setSelectedHistoryId((node.generationHistory ?? []).find((item) => (
      item.productBatchId === batchId && item.status === 'success' && item.assetId
    ))?.id);
    persistDraft(nextDraft, target.generation ?? {}, {
      referencedAssetIds: target.referenceAssetIds,
    }, target.referenceAssetIds);
  }

  function createProductBatch() {
    if (taskInFlight || !generationConfig) return;
    const current = syncProductBatch(draft, allReferenceAssetIds, generationConfig);
    const id = `product-batch-${Date.now()}`;
    const now = new Date().toISOString();
    const nextDraftBase = stripProductBatchState(current);
    const nextDraft: CanvasImageSkillConfig = {
      ...nextDraftBase,
      brief: '',
      referenceSlots: undefined,
      quickRequirements: undefined,
      promptVariants: undefined,
      promptPlanSignature: undefined,
      conversation: undefined,
      productBatches: [
        ...(current.productBatches ?? []),
        {
          id,
          title: '\u672a\u547d\u540d\u4ea7\u54c1\u8349\u7a3f',
          referenceAssetIds: [],
          createdAt: now,
          updatedAt: now,
          draft: nextDraftBase,
          generation: snapshotGenerationConfig(generationConfig),
        },
      ],
      activeProductBatchId: id,
    };
    setPromptStatus('idle');
    setPromptError(undefined);
    setSelectedHistoryId(undefined);
    setPlanMode(resolvePlanModeForDraft(selectedSkill, nextDraft));
    persistDraft(nextDraft, {}, { referencedAssetIds: [] }, []);
  }

  function renameProductBatch(batchId: string, title: string) {
    const nextBatches = (draft.productBatches ?? []).map((batch) => (
      batch.id === batchId ? { ...batch, title, updatedAt: new Date().toISOString() } : batch
    ));
    const nextDraft = { ...draft, productBatches: nextBatches };
    skillDraftsRef.current[nextDraft.skillId] = nextDraft;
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
    const nextBatches = batches.filter((batch) => batch.id !== batchId);
    const nextActive = [...nextBatches]
      .sort((left, right) => productBatchContentScore(right, node.generationHistory ?? [])
        - productBatchContentScore(left, node.generationHistory ?? [])
        || right.updatedAt.localeCompare(left.updatedAt))[0];
    if (!nextActive) return;
    const nextHistory = (node.generationHistory ?? []).filter((item) => item.productBatchId !== batchId);
    const recoveredVariants = restorePromptVariantsFromHistory(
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
    skillDraftsRef.current[nextDraft.skillId] = nextDraft;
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
      writeStorage(RECENT_SKILLS_STORAGE_KEY, nextRecentSkillIds);
    }
    if (skill.id === draft.skillId) return;

    // Keep a local draft per Skill so switching context never destroys an
    // unfinished brief, selected Prompt variants, or its advanced options.
    skillDraftsRef.current[skillDraftContextKey(draft)] = draft;
    const savedDraft = skillDraftsRef.current[`${skill.id}@${skill.version}`];
    const nextDraft = savedDraft
      ? {
        ...savedDraft,
        referenceSlots: savedDraft.referenceSlots ? { ...savedDraft.referenceSlots } : undefined,
        quickRequirements: savedDraft.quickRequirements ? [...savedDraft.quickRequirements] : undefined,
        promptVariants: savedDraft.promptVariants?.map((variant) => ({ ...variant })),
      }
      : createDefaultImageSkillConfig(
        skill.id,
        '',
      );
    if (!savedDraft) {
      nextDraft.brief = suggestImageSkillBrief(nextDraft);
    }
    setPlanMode(resolvePlanModeForDraft(skill, nextDraft));
    setGenerationSettingsOpen(false);
    const generationDefaults = skill.defaultOutput === 'none' ? {} : {
      aspectRatio: skill.defaultAspectRatio,
      imageSize: skill.defaultImageSize,
      count: skill.defaultCount,
    };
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
        return;
      }
    }
    const nextReferenceAssetIds = savedDraft ? savedDraftReferenceAssetIds(savedDraft) : [];
    persistDraft(nextDraft, generationDefaults, {
      referencedAssetIds: nextReferenceAssetIds,
    }, nextReferenceAssetIds);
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
    const normalized = normalizePinnedImageSkillIds(nextPinnedIds);
    setPinnedSkillIds(normalized);
    writeStorage(PINNED_SKILLS_STORAGE_KEY, normalized);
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
    if (referenceDropDisabled || !nextReferenceDropSlot) return;
    void handleReferenceUpload({ files: Array.from(event.dataTransfer.files), slot: nextReferenceDropSlot });
  }

  function openReferenceUpload(slot: ImageSkillReferenceSlot) {
    pendingUploadSlotRef.current = slot;
    fileInputRef.current?.click();
  }

  async function handleReferenceUpload(
    event: ChangeEvent<HTMLInputElement> | { files: File[]; slot: ImageSkillReferenceSlot },
  ) {
    const isDropUpload = 'files' in event;
    const files = (isDropUpload ? event.files : Array.from(event.target.files ?? []))
      .filter((file) => file.type.startsWith('image/'));
    if (!isDropUpload) event.target.value = '';
    if (!files.length) return;
    const slot = isDropUpload ? event.slot : pendingUploadSlotRef.current;
    const previousSlotAssetId = draft.referenceSlots?.[slot];
    const replacingDirectAsset = Boolean(
      previousSlotAssetId && directReferenceAssetIds.includes(previousSlotAssetId),
    );
    const availableSlots = Math.max(0, 6 - allReferenceAssetIds.length + (replacingDirectAsset ? 1 : 0));
    if (!availableSlots) return;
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
        allReferenceAssetIds.filter((assetId) => assetId !== previousSlotAssetId),
        assets.map((asset) => asset.id),
      );
      const replacingProductContext = slot === 'product' && Boolean(
        previousSlotAssetId || draft.promptVariants?.length,
      );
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
          [slot]: assets[0].id,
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
      setDraft(nextConversationDraft);
      onPatchNode(node.id, {
        referencedAssetIds: nextReferenceAssetIds,
        generationConfig: generationConfig ? {
          ...generationConfig,
          imageSkill: nextConversationDraft,
        } : generationConfig,
      });
      if (!freeGeneration) {
        void sendAssistantMessage(
          '\u5df2\u4e0a\u4f20\u65b0\u7684\u53c2\u8003\u56fe\u7247\uff0c\u8bf7\u5148\u8bc6\u522b\u56fe\u7247\uff0c\u518d\u6839\u636e\u5f53\u524d Skill \u5224\u65ad\u8fd8\u9700\u8981\u786e\u8ba4\u54ea\u4e9b\u4fe1\u606f\u3002',
          {
            baseDraft: nextDraft,
            assetIds: nextReferenceAssetIds,
            preserveBrief: false,
          },
        );
      }
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : '参考图上传失败，请重试。');
    } finally {
      setUploading(false);
    }
  }

  function removeReferenceSlot(slot: ImageSkillReferenceSlot, assetId: string) {
    const nextSlots = { ...draft.referenceSlots };
    if (nextSlots[slot] === assetId) delete nextSlots[slot];
    const nextReferenceAssetIds = allReferenceAssetIds.filter((id) => id !== assetId);
    const nextDraftBase: CanvasImageSkillConfig = {
      ...draft,
      ...(Object.keys(nextSlots).length ? { referenceSlots: nextSlots } : { referenceSlots: undefined }),
      ...(freeGeneration ? {} : {
        promptVariants: undefined,
        promptPlanSignature: undefined,
      }),
      ...(slot === 'product' ? {
        brief: '',
        quickRequirements: undefined,
        outputSpec: undefined,
        desiredPromptCount: selectedSkill.outputPolicy?.defaultCount
          ?? selectedSkill.assistantPolicy?.solutionCount
          ?? 1,
        desiredPromptCountMode: 'auto' as const,
      } : {}),
    };
    const nextDraft = slot === 'product'
      ? withConversation(nextDraftBase, [], true, { phase: 'idle' })
      : nextDraftBase;
    persistDraft(nextDraft, {}, {
      referencedAssetIds: nextReferenceAssetIds,
    }, nextReferenceAssetIds);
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
    const sessionDraft = withConversation({
      ...draft,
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
    }, [], true);
    persistDraft(sessionDraft, {}, { referencedAssetIds: [] }, []);
    setPromptStatus('idle');
    setPromptError(undefined);
    setPendingFreeTaskConfirmation(undefined);
    setPlanMode(resolvePlanModeForDraft(selectedSkill, sessionDraft));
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
    } = {},
  ) {
    if (promptStatus === 'running') return;
    pendingAutoGenerationPlanSignatureRef.current = undefined;
    const baseDraft = options.baseDraft ?? draft;
    const requestSkill = allAvailableSkills.find((skill) => skill.id === baseDraft.skillId)
      ?? resolveImageSkill(baseDraft.skillId);
    const freeRequest = requestSkill.id === FREE_GENERATE_IMAGE_SKILL.id;
    const requestBaseDraft = freeRequest && options.replaceFreeTasks
      ? { ...baseDraft, promptVariants: undefined }
      : freeRequest
        ? baseDraft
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
    const request = content.trim() || '\u8bf7\u8bc6\u522b\u6211\u521a\u4e0a\u4f20\u7684\u56fe\u7247\uff0c\u5e76\u6839\u636e\u5f53\u524d Skill \u544a\u8bc9\u6211\u8fd8\u9700\u8981\u8865\u5145\u54ea\u4e9b\u4fe1\u606f\u3002';
    const referenceSignature = imageSkillReferenceSignature(attachedAssetIds);
    const currentPhase = resolveImageSkillConversationPhase(baseDraft);
    const planningRequested = !freeRequest && isImageSkillPlanningStartRequest(request);
    const recognitionRetryRequested = !freeRequest && isImageSkillRecognitionRetryRequest(request);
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
    const nextBrief = options.preserveBrief === false
      ? baseDraft.brief
      : !baseDraft.brief.trim() || baseDraft.brief.trim() === request
        ? request
        : baseDraft.brief.trim() + '\n' + request;
    const previousMessages = conversationMatchesSkill(baseDraft, requestSkill)
      ? baseDraft.conversation?.messages ?? []
      : [];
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
    const defaultOutputSpec = resolveImageSkillOutputSpec(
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
    const requestDeclaredOutputSpec = inferImageSkillSequenceSpec(request, 'user');
    const skillDeclaredOutputSpec = inferImageSkillSequenceSpec(
      [requestSkill.title, requestSkill.shortTitle, requestSkill.description, requestSkill.instruction].join('\n'),
      'skill',
    );
    const declaredOutputSpec = requestDeclaredOutputSpec
      ?? skillDeclaredOutputSpec;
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
    const planningPhaseInstruction = planningRequested
      ? [
        '',
        '[PLANNING PHASE — FORWARD-ONLY]',
        'The operator has explicitly started the Skill deliverable planning phase.',
        'Image recognition is complete and accepted. Do not return to recognition or ask for recognition confirmation.',
        `Return the complete ${requestedOutputSpec.count}${requestedOutputSpec.unitLabel} sequence now, with one directly usable image prompt for every item.`,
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
    const existingPromptVariants = freeRequest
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
    const nextRequestDraft = withConversation({
      ...requestBaseDraft,
      brief: nextBrief,
      desiredPromptCount: promptCount,
      desiredPromptCountMode: baseDraft.desiredPromptCountMode ?? 'auto',
      outputSpec: requestedOutputSpec,
      ...(!freeRequest || incompleteExistingSequence ? {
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
    persistDraft(requestDraft);

    if (visibleFactsContinuationBlocked) {
      const blockedMessage = createConversationMessage(
        'assistant',
        '已经采用当前图片中的可见信息，不需要再次确认或重新识别。请直接补充当前 Skill 明确要求的业务信息。',
        {
          status: 'needs-input',
          missingFields: ['当前 Skill 仍要求的必要信息'],
        },
      );
      persistDraft(withConversation(requestDraft, [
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
        persistDraft(withConversation(confirmationDraft, [...requestDraft.conversation!.messages, {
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
        ...(nextVariants?.length ? { promptVariants: nextVariants } : { promptVariants: undefined }),
      };
      persistDraft(nextVariants?.length && !freeRequest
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
      if (shouldSendReferenceImages && attachedAssetIds.length && !attachments.length) {
        throw new Error('\u65e0\u6cd5\u4ece\u672c\u5730\u8d44\u4ea7\u5e93\u8bfb\u53d6\u56fe\u7247\uff0c\u8bf7\u91cd\u65b0\u4e0a\u4f20\u540e\u518d\u8bd5\u3002');
      }
      const response = await callLLM({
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
          ...previousMessages.map((message) => ({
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
        requestId,
      });
      if (!response.ok || !response.content?.trim()) {
        throw new Error(response.error || '\u591a\u6a21\u6001\u8bed\u8a00\u6a21\u578b\u6ca1\u6709\u8fd4\u56de\u6709\u6548\u7684 Skill \u54cd\u5e94\u3002');
      }
      let parsed = parseImageSkillAssistantResponse(response.content, fallbackVariants, MAX_IMAGE_SKILL_PLAN_COUNT);
      if (hasReferenceAssets) {
        const referenceSummary = parsed.imageSummary ?? previousReferenceSummary;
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
        const repairResponse = await callLLM({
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
            {
              role: 'user' as const,
              content: request,
              ...(attachments.length ? { images: attachments } : {}),
            },
          ],
          temperature: 0.35,
          maxTokens: Math.min(18000, Math.max(7600, resolvedOutputSpec.count * 1200)),
          timeoutMs: 120000,
          requestId: `${requestId}:repair`,
        });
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
          planningModel: promptProvider.model.trim() || promptProvider.profileName.trim(),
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
        ...((visibleFactsContinuationRequested || planningRequested)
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
        persistDraft({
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
        ...(nextVariants?.length ? { promptVariants: nextVariants } : { promptVariants: undefined }),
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
        persistDraft({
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
        completeReadyPlan,
        countMismatch,
        outputEnabled: requestSkill.defaultOutput !== 'none',
      })) {
        pendingAutoGenerationPlanSignatureRef.current = executableResultDraft.promptPlanSignature;
      }
      persistDraft(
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
        ...(nextVariants?.length ? { promptVariants: nextVariants } : { promptVariants: undefined }),
      };
      persistDraft(nextVariants?.length && !freeRequest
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
      generationConcurrency: Math.min(
        Math.max(1, selectedPlanCount),
        Math.max(1, Math.round(value)),
      ),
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
      const variantReferenceAssetOrder = variant.referenceAssetIds?.length
        ? [...variant.referenceAssetIds]
        : referenceAssetOrder;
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

    if (!nextTask.history?.length) return;
    const incomingIds = new Set(nextTask.history.map((item) => item.id));
    generationHistoryRef.current = [
      ...nextTask.history,
      ...generationHistoryRef.current.filter((item) => !incomingIds.has(item.id)),
    ];
    onPatchNode(node.id, {
      status: 'running',
      error: undefined,
      outputAssetIds: uniqueAssetIds(
        nextTask.assetIds ?? [],
        generationHistoryRef.current.map((item) => item.assetId),
        node.outputAssetIds ?? [],
      ),
      generationHistory: generationHistoryRef.current,
    });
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
    });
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
      concurrency: Math.min(draft.generationConcurrency ?? 2, tasks.length),
      signal: controller.signal,
      onTaskUpdate: updateBatchTaskState,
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
    options: { preserveExistingStates?: boolean } = {},
  ) {
    if (!tasks.length || taskInFlight) return;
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
      concurrency: Math.min(draft.generationConcurrency ?? 2, tasks.length),
      signal: controller.signal,
      onTaskUpdate: updateBatchTaskState,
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
    const taskDraft: CanvasImageSkillConfig = {
      ...draft,
      referenceSlots: draft.referenceSlots ? { ...draft.referenceSlots } : undefined,
      quickRequirements: draft.quickRequirements ? [...draft.quickRequirements] : undefined,
      promptVariants: draft.promptVariants?.map((item) => ({ ...item })),
    };
    const referenceAssetOrder = orderedImageSkillReferenceIds(taskDraft, directReferenceAssetIds);
    const tasks: ImageSkillBatchTask[] = selectedPromptVariants.map((variant) => {
      const variantReferenceAssetOrder = variant.referenceAssetIds?.length
        ? [...variant.referenceAssetIds]
        : referenceAssetOrder;
      taskSequenceRef.current += 1;
      return {
        id: `image-skill-task-${Date.now()}-${taskSequenceRef.current}`,
        batchId,
        productBatchId: draft.activeProductBatchId,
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
    if (!generationConfig || !canGenerate || !currentPlanIsValid) return;
    const sourceVariant = draft.promptVariants?.find((variant) => variant.id === variantId);
    if (!sourceVariant) return;
    const nextVariant = { ...sourceVariant, ...patch };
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
    persistDraft(nextDraft);
    const generationCount = sequenceOutput
      ? 1
      : Math.min(MAX_IMAGE_GENERATION_COUNT, Math.max(1, generationConfig.count ?? selectedSkill.defaultCount));
    const referenceAssetOrder = orderedImageSkillReferenceIds(nextDraft, directReferenceAssetIds);
    const variantReferenceAssetOrder = nextVariant.referenceAssetIds?.length
      ? [...nextVariant.referenceAssetIds]
      : referenceAssetOrder;
    const regeneratedAt = Date.now();
    taskSequenceRef.current += 1;
    enqueueRetryPromptBatch([{
      id: `image-skill-task-${regeneratedAt}-${taskSequenceRef.current}`,
      batchId: `image-skill-regenerate-${regeneratedAt}`,
      productBatchId: draft.activeProductBatchId,
      variantId,
      variantTitle: nextVariant.title,
      prompt: buildImageSkillExecutionPrompt(
        selectedSkill,
        nextDraft,
        nextVariant.prompt,
        variantReferenceAssetOrder.length,
        nextVariant.executionSpec,
      ),
      sourceNode: node,
      generationConfig: {
        ...generationConfig,
        count: generationCount,
        referenceAssetOrder: variantReferenceAssetOrder,
        imageSkill: nextDraft,
      },
      planningProviderLabel: nextVariant.planningProviderLabel,
      planningModel: nextVariant.planningModel,
      count: generationCount,
    }]);
  }


  function openApiSettings() {
    onClose();
    onOpenApiSettings();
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
              <button
                id="image-skill-vision-model-trigger"
                type="button"
                className={'image-skill-header-vision-model ' + (providerReady ? 'is-ready' : 'is-missing') + (generationSettingsOpen ? ' is-open' : '')}
                aria-expanded={generationSettingsOpen}
                aria-haspopup="dialog"
                aria-controls="image-skill-generation-settings-sheet"
                title={'\u751f\u56fe\u6a21\u578b\uff1a' + (generationConfig?.model ?? '\u672a\u9009\u62e9')}
                onClick={(event) => {
                  if (generationSettingsOpen) {
                    setGenerationSettingsOpen(false);
                    return;
                  }
                  const rect = event.currentTarget.getBoundingClientRect();
                  const width = Math.min(390, window.innerWidth - 32);
                  setGenerationSettingsAnchor({ left: Math.max(16, Math.min(rect.left, window.innerWidth - width - 16)), top: rect.bottom + 8, width });
                  setGenerationSettingsOpen(true);
                }}
              >
                <ImageIcon className="image-skill-header-vision-model__icon" size={15} aria-hidden="true" />
                <span>{'\u89c6\u89c9\u6a21\u578b'}</span>
                <strong>{generationConfig?.model ?? '\u672a\u9009\u62e9'}</strong>
                <ChevronDown className="image-skill-header-vision-model__chevron" size={15} aria-hidden="true" />
              </button>
              <div
                className={'image-skill-header-service ' + (promptProviderReady ? 'is-ready' : 'is-missing')}
                aria-label={promptProviderReady
                  ? `${readyTextServiceCount} \u4e2a\u6587\u672c\u670d\u52a1\u53ef\u7528\uff0c\u5f53\u524d\u6a21\u578b\uff1a${promptModelTitle}`
                  : '\u6587\u672c\u6a21\u578b\u672a\u8fde\u63a5'}
              >
                <i />
                <span>{promptProviderReady ? `${readyTextServiceCount} \u4e2a\u6587\u672c\u670d\u52a1\u53ef\u7528` : '\u6587\u672c\u6a21\u578b\u672a\u8fde\u63a5'}</span>
                <small title={promptModelTitle}>{promptProviderReady ? `\u5f53\u524d\uff1a${promptModelLabel}` : '\u8bf7\u5728\u6a21\u578b\u8bbe\u7f6e\u4e2d\u8fde\u63a5'}</small>
              </div>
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
                  uploading={uploading}
                  onUploadSlot={openReferenceUpload}
                  onRemoveSlot={removeReferenceSlot}
                  onPreviewConnected={(assetId) => onOpenImagePreview(assetId, '\u753b\u5e03\u8fde\u63a5\u7d20\u6750')}
                />
                {isReferenceDragActive && nextReferenceDropSlot ? (
                  <div className="image-skill-reference-dropzone__hint" role="status">
                    <strong>
                      {'\u677e\u5f00\u4e0a\u4f20\u4e3a'}
                      {nextReferenceDropSlot === 'product'
                        ? '\u5546\u54c1\u4e3b\u4f53\u56fe'
                        : nextReferenceDropSlot === 'style'
                          ? '\u98ce\u683c\u53c2\u8003'
                          : '\u573a\u666f\u53c2\u8003'}
                    </strong>
                    <small>{'\u652f\u6301 PNG\u3001JPG\u3001WebP'}</small>
                  </div>
                ) : null}
                {uploadError ? <p className="image-skill-inline-error">{uploadError}</p> : null}
              </div>
            )}
            conversationMessages={draft.conversation?.messages ?? []}
            referenceCount={allReferenceAssetIds.length}
            aspectRatio={generationConfig?.aspectRatio}
            estimatedCredits={1}
            usageUnit="Skill 任务"
            insufficientCredits={false}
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
            onOpenReferenceUpload={() => openReferenceUpload(nextReferenceDropSlot ?? 'product')}
            onOpenGenerationSettings={() => setGenerationSettingsOpen(true)}
            canClearConversation={Boolean(
              draft.conversation?.messages.length
              || draft.brief
              || draft.promptVariants?.length
              || allReferenceAssetIds.length
            )}
            onClearConversation={() => {
              if (!draft.conversation?.messages.length && !draft.brief && !draft.promptVariants?.length && !allReferenceAssetIds.length) return;
              if (!window.confirm('\u786e\u8ba4\u7ed3\u675f\u5f53\u524d AI \u5bf9\u8bdd\u5e76\u5f00\u59cb\u65b0\u5bf9\u8bdd\uff1f\n\u5f53\u524d\u9700\u6c42\u3001\u65b9\u6848\u548c\u53c2\u8003\u7d20\u6750\u4e0d\u4f1a\u8fdb\u5165\u65b0\u5bf9\u8bdd\uff0c\u5df2\u751f\u6210\u56fe\u7247\u4ecd\u4fdd\u7559\u3002')) return;
              resetCurrentSkillSession();
            }}
          />

          <div className="image-skill-delivery-pane">
            <ImageSkillProductBatchSection
              batches={productBatchSummaries}
              onSelect={selectProductBatch}
              onCreate={createProductBatch}
              onDownloadAll={downloadCurrentBatchImages}
              downloadAllBusy={downloadAllBusy}
              onRename={renameProductBatch}
              onDelete={deleteProductBatch}
            >
            <ImageSkillPlanBoard
              skill={selectedSkill}
              freeGeneration={freeGeneration}
              variants={(draft.promptVariants ?? []).map((variant) => (
                allPlansRequired ? { ...variant, selected: true } : variant
              ))}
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
                  running={taskInFlight}
                  providerReady={providerReady}
                  onChange={(patch) => persistDraft(draft, patch)}
                  onOpenApiSettings={openApiSettings}
                />
              ) : null}
              generationSettingsOpen={generationSettingsOpen}
              generationSettingsAnchor={generationSettingsAnchor}
              generationSettingsSummary={generationConfig
                ? generationConfig.aspectRatio
                  + ' \u00b7 ' + generationConfig.imageSize
                  + ' \u00b7 \u6bcf\u65b9\u6848 ' + imagesPerPlan + ' \u5f20'
                  + ' \u00b7 \u5f3a\u5ea6 ' + Math.round(Math.min(100, Math.max(
                    0,
                    (generationConfig.strength ?? 0.8) <= 1
                      ? (generationConfig.strength ?? 0.8) * 100
                      : generationConfig.strength ?? 80,
                  ))) + '%'
                : undefined}
              imageGenerationLabel={(freeGeneration
                ? '\u5e76\u53d1 ' + (draft.generationConcurrency ?? 2) + ' \u8def \u00b7 \u751f\u6210 ' + selectedPlanCount + ' \u7ec4 ' + totalSelectedImageCount + ' \u5f20\u56fe\u7247'
                : sequenceOutput
                ? '\u751f\u6210\u5b8c\u6574 ' + selectedPlanCount + currentOutputSpec.unitLabel
                  + ' \u00b7 ' + totalSelectedImageCount + ' \u5f20\u56fe\u7247'
                : selectedPlanCount > 1
                  ? '\u5e76\u53d1 ' + (draft.generationConcurrency ?? 2) + ' \u8def \u00b7 \u751f\u6210 ' + totalSelectedImageCount + ' \u5f20\u56fe\u7247'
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
              generatingImages={taskInFlight}
              canGenerateImages={canGenerate}
              generationConcurrency={Math.min(
                draft.generationConcurrency ?? 2,
                Math.max(1, selectedPlanCount),
              )}
              variantStatusById={Object.fromEntries(batchTaskStates.map((task) => [task.variantId, task.status]))}
              variantErrorById={Object.fromEntries(batchTaskStates.flatMap((task) => (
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
              onRefreshPlans={() => void sendAssistantMessage(
                '\u8bf7\u57fa\u4e8e\u5f53\u524d\u7d20\u6750\u548c\u5168\u90e8\u5bf9\u8bdd\uff0c\u91cd\u65b0\u6574\u7406\u4e00\u7ec4\u5dee\u5f02\u660e\u786e\u7684\u53ef\u6267\u884c\u65b9\u6848\u3002',
              )}
              onClearPlans={clearPromptVariants}
              onRetryFailed={retryFailedPromptTasks}
              onSelectResult={(item) => setSelectedHistoryId(item.id)}
              onSetOutput={onSetHistoryOutput}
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
          strength={generationConfig?.strength}
          count={totalSelectedImageCount}
          onOpenSkill={() => setSkillPaletteOpen(true)}
          onOpenSettings={() => {
            setMobilePane('task');
            setGenerationSettingsOpen(true);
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
