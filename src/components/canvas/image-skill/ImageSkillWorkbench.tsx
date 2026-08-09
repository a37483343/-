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
  normalizeCanvasImageSkillConfig,
  normalizePinnedImageSkillIds,
  resolveImageSkill,
  suggestImageSkillBrief,
  useAvailableImageSkills,
  type ImageSkillDefinition,
} from '../../../canvas/imageSkills/imageSkillRegistry';
import { MAX_IMAGE_GENERATION_COUNT } from '../../../canvas/imageGenerationLimits';
import { estimateImageGenerationCredits } from '../../../canvas/imageGenerationCredits';
import type { ComputeCreditTransactionKind } from '../../../canvas/computeCreditWallet';
import {
  buildImageSkillAssistantRequest,
  buildPromptVariantRequest,
  completeImageSkillPromptVariants,
  createFreePromptVariants,
  createImageSkillAssistantFallbackVariants,
  createFallbackPromptVariants,
  isImageSkillContinuationConfirmation,
  parseImageSkillAssistantResponse,
  parsePromptVariants,
} from '../../../canvas/imageSkills/imageSkillPromptVariants';
import {
  inferImageSkillSequenceSpec,
  MAX_IMAGE_SKILL_PLAN_COUNT,
  resolveImageSkillOutputSpec,
} from '../../../canvas/imageSkills/imageSkillOutputSpec';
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
import { readStorage, writeStorage } from '../../../utils/storage';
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
  count: number;
}

function uniqueAssetIds(...groups: Array<Array<string | undefined>>) {
  return Array.from(new Set(groups.flat().filter(Boolean) as string[]));
}

interface PendingFreeTaskConfirmation {
  variants: CanvasImageSkillPromptVariant[];
  replaceExisting: boolean;
}

const PLATFORM_MANAGED_TEXT_PROVIDER_ID = 'platform-managed-text';
const PLATFORM_MANAGED_TEXT_MODEL_PLACEHOLDER = 'platform-text-default';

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

function imageSkillExecutionPrompt(
  prompt: string,
  draft: CanvasImageSkillConfig,
  referenceCount = 0,
) {
  if (!draft.referenceSlots?.product && !referenceCount) return prompt.trim();
  return [
    'REFERENCE IMAGE 1 IS THE EXACT PRODUCT IDENTITY SOURCE.',
    'Preserve the product silhouette, physical structure, materials, colors, logo, printed text placement, component layout, and proportions. Do not redesign, replace, or invent a different product. Only change the requested composition, background, lighting, camera, and supporting graphics.',
    prompt.trim(),
  ].filter(Boolean).join('\n\n');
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
  const nextBatch: CanvasImageSkillProductBatch = {
    id: activeId,
    title: active && !['\u5f53\u524d\u4ea7\u54c1', '\u672a\u547d\u540d\u4ea7\u54c1\u8349\u7a3f'].includes(active.title)
      ? active.title
      : detectedProductTitle(config) ?? active?.title ?? '\u5f53\u524d\u4ea7\u54c1',
    productAssetId: config.referenceSlots?.product ?? active?.productAssetId,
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
    consumeCredits,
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
  const pendingBatchRunsRef = useRef<ImageSkillBatchTask[][]>([]);
  const generationHistoryRef = useRef<CanvasGenerationHistoryItem[]>(node.generationHistory ?? []);
  const activeTaskRef = useRef<ImageSkillQueuedTask | undefined>(undefined);
  const queuedTasksRef = useRef<ImageSkillQueuedTask[]>([]);
  const activeRunObservedRef = useRef(false);
  const wasRunningRef = useRef(false);
  const taskSequenceRef = useRef(0);
  const skillDraftsRef = useRef<Record<string, CanvasImageSkillConfig>>({});

  const generationConfig = node.generationConfig;
  const selectedSkill = resolveImageSkill(draft.skillId);
  const freeGeneration = draft.skillId === FREE_GENERATE_IMAGE_SKILL.id;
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
  const selectedPromptVariants = (draft.promptVariants ?? []).filter((variant) => (
    (allPlansRequired || variant.selected) && variant.prompt.trim()
  )).slice(0, planMode === 'single' && !allPlansRequired
    ? 1
    : MAX_IMAGE_SKILL_PLAN_COUNT);
  const canGeneratePrompts = Boolean(draft.brief.trim());
  const canGenerate = Boolean(
    selectedSkill.defaultOutput !== 'none'
      && generationConfig?.mode === 'image'
      && providerReady
      && selectedPromptVariants.length,
  );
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
  const currentProductBatchId = draft.activeProductBatchId;
  const currentResultItems = useMemo(() => (
    (node.generationHistory ?? []).filter((item) => (
      currentProductBatchId
        ? item.productBatchId === currentProductBatchId
          || (!item.productBatchId && currentProductBatchId === draft.productBatches?.[0]?.id)
        : true
    ))
  ), [currentProductBatchId, draft.productBatches, node.generationHistory]);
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
        return {
          id: batch.id,
          title: batch.title,
          coverAssetId: batch.productAssetId ?? batch.referenceAssetIds[0],
          aspectRatio: batch.id === currentProductBatchId
            ? generationConfig?.aspectRatio ?? batch.generation?.aspectRatio
            : batch.generation?.aspectRatio,
          planCount: batch.draft.promptVariants?.length ?? 0,
          completedCount: completedIds.size,
          referenceCount: batch.referenceAssetIds.length,
          updatedAt: batch.updatedAt,
          isActive: batch.id === currentProductBatchId,
        };
      })
      .sort((left, right) => Number(right.isActive) - Number(left.isActive)
        || right.updatedAt.localeCompare(left.updatedAt));
  }, [currentProductBatchId, draft.productBatches, generationConfig?.aspectRatio, node.generationHistory]);

  function consumeCreditsForOperation(
    credits: number,
    kind: ComputeCreditTransactionKind,
    id: string,
    label: string,
  ) {
    const result = consumeCredits({ credits, kind, id, label });
    if (result.accepted) return true;
    setPromptError(
      '\u7b97\u529b\u4f59\u989d\u4e0d\u8db3，\u672c\u6b21\u9700\u8981 '
      + credits
      + ' \u7b97\u529b，\u5f53\u524d\u5269\u4f59 '
      + result.balance
      + '\u3002',
    );
    return false;
  }
  useEffect(() => {
    const nextDraft = initialSkillConfig(node);
    const activeProductBatchId = nextDraft.activeProductBatchId;
    const migratedHistory = (node.generationHistory ?? []).map((item) => (
      item.productBatchId || !activeProductBatchId
        ? item
        : { ...item, productBatchId: activeProductBatchId }
    ));
    skillDraftsRef.current = { [nextDraft.skillId]: nextDraft };
    setDraft(nextDraft);
    setBriefMigrationNotice(initialBriefMigrationNotice(node));
    setPromptStatus(nextDraft.promptVariants?.length ? 'success' : 'idle');
    const nextSkill = resolveImageSkill(nextDraft.skillId);
    setPlanMode(resolvePlanModeForDraft(nextSkill, nextDraft));
    setGenerationSettingsOpen(false);
    setPromptError(undefined);
    setSelectedHistoryId(migratedHistory.find((item) => item.status === 'success' && item.assetId)?.id);
    setMobilePane('task');
    activeTaskRef.current = undefined;
    queuedTasksRef.current = [];
    activeRunObservedRef.current = false;
    wasRunningRef.current = isNodeRunning(node.status);
    setActiveTask(undefined);
    setQueuedTasks([]);
    batchAbortControllerRef.current?.abort();
    batchAbortControllerRef.current = undefined;
    pendingBatchRunsRef.current = [];
    batchTaskStatesRef.current = [];
    generationHistoryRef.current = migratedHistory;
    setBatchTaskStates([]);
    if (generationConfig && (migratedHistory.some((item, index) => item !== node.generationHistory?.[index])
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
    skillDraftsRef.current[draft.skillId] = draft;
    const savedDraft = skillDraftsRef.current[skill.id];
    const currentBriefIsSuggested = draft.brief.trim() === suggestImageSkillBrief(draft);
    const startingBrief = freeGeneration
      ? ''
      : currentBriefIsSuggested
        ? ''
        : draft.brief || node.prompt || '';
    const nextDraft = savedDraft
      ? {
        ...savedDraft,
        referenceSlots: savedDraft.referenceSlots ? { ...savedDraft.referenceSlots } : undefined,
        quickRequirements: savedDraft.quickRequirements ? [...savedDraft.quickRequirements] : undefined,
        promptVariants: savedDraft.promptVariants?.map((variant) => ({ ...variant })),
      }
      : createDefaultImageSkillConfig(
        skill.id,
        startingBrief,
      );
    if (!savedDraft && currentBriefIsSuggested) {
      nextDraft.brief = suggestImageSkillBrief(nextDraft);
    }
    if (!savedDraft) {
      nextDraft.referenceSlots = draft.referenceSlots;
      nextDraft.quickRequirements = draft.quickRequirements;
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
    persistDraft(nextDraft, generationDefaults);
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
    const savedDraft = skillDraftsRef.current[skill.id];
    const currentBriefIsSuggested = draft.brief.trim() === suggestImageSkillBrief(draft);
    return {
      brief: savedDraft
        ? '恢复该 Skill 上次编辑的需求草稿'
        : currentBriefIsSuggested
          ? '换成新 Skill 的建议需求'
          : '保留当前手动输入的需求',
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
        directReferenceAssetIds.filter((assetId) => assetId !== previousSlotAssetId),
        assets.map((asset) => asset.id),
      );
      const nextDraft: CanvasImageSkillConfig = {
        ...draft,
        referenceSlots: {
          ...draft.referenceSlots,
          [slot]: assets[0].id,
        },
        ...(freeGeneration ? {} : { promptVariants: undefined }),
      };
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
    const nextDraft: CanvasImageSkillConfig = {
      ...draft,
      ...(Object.keys(nextSlots).length ? { referenceSlots: nextSlots } : { referenceSlots: undefined }),
    };
    persistDraft(nextDraft, {}, {
      referencedAssetIds: directReferenceAssetIds.filter((id) => id !== assetId),
    });
  }

  function updatePromptInputs(nextDraft: CanvasImageSkillConfig) {
    setPromptStatus('idle');
    setPromptError(undefined);
    persistDraft({ ...nextDraft, promptVariants: undefined });
  }

  function updateBrief(brief: string) {
    setBriefMigrationNotice(undefined);
    updatePromptInputs({
      ...draft,
      brief,
    });
  }

  async function generatePromptVariants() {
    if (!canGeneratePrompts || promptStatus === 'running') return;
    const requestId = `prompt-variants:${node.id}:${draft.skillId}:${Date.now()}`;
    const fallbackVariants = createFallbackPromptVariants(draft, node.prompt ?? '');
    setPromptStatus('running');
    setPromptError(undefined);

    if (!promptProviderReady || !promptProvider) {
      persistDraft({
        ...draft,
        promptVariants: selectGeneratedPromptVariants(fallbackVariants, selectedSkill, planMode),
      });
      setPromptStatus('success');
      setPromptError('文本模型尚未连接，已使用当前 Skill 规则生成可执行方案。');
      return;
    }

    try {
      const response = await callLLM({
        provider: promptProvider.providerType,
        baseUrl: promptProvider.baseUrl,
        apiKey: promptProvider.apiKey,
        model: promptProvider.model,
        messages: [
          {
            role: 'system',
            content: '你是运营视觉 Prompt 策划专家。输出必须具体、可执行，并严格返回用户指定的 JSON。',
          },
          { role: 'user', content: buildPromptVariantRequest(selectedSkill, draft) },
        ],
        temperature: 0.55,
        maxTokens: 3600,
        timeoutMs: 120000,
        requestId,
      });
      if (!response.ok || !response.content?.trim()) {
        throw new Error(response.error || '文本模型没有返回 Prompt 方案。');
      }
      const variants = selectGeneratedPromptVariants(
        parsePromptVariants(response.content, fallbackVariants),
        selectedSkill,
        planMode,
      );
      persistDraft({ ...draft, promptVariants: variants });
      setPromptStatus('success');
    } catch (error) {
      persistDraft({
        ...draft,
        promptVariants: selectGeneratedPromptVariants(fallbackVariants, selectedSkill, planMode),
      });
      setPromptStatus('error');
      setPromptError(`${error instanceof Error ? error.message : 'Prompt 生成失败'} 已切换为 Skill 模板方案。`);
    }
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
  ): CanvasImageSkillConfig {
    return {
      ...base,
      conversation: {
        id: base.conversation?.id ?? 'image-skill-conversation-' + node.id,
        messages: messages.slice(-48),
        updatedAt: new Date().toISOString(),
      },
    };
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
    const baseDraft = options.baseDraft ?? draft;
    const requestSkill = resolveImageSkill(baseDraft.skillId);
    const freeRequest = requestSkill.id === FREE_GENERATE_IMAGE_SKILL.id;
    const requestBaseDraft = freeRequest && options.replaceFreeTasks
      ? { ...baseDraft, promptVariants: undefined }
      : baseDraft;
    taskSequenceRef.current += 1;
    const requestId = 'image-skill-assistant-'
      + node.id
      + '-'
      + Date.now()
      + '-'
      + taskSequenceRef.current;
    const attachedAssetIds = uniqueAssetIds(options.assetIds ?? allReferenceAssetIds);
    const request = content.trim() || '\u8bf7\u8bc6\u522b\u6211\u521a\u4e0a\u4f20\u7684\u56fe\u7247\uff0c\u5e76\u6839\u636e\u5f53\u524d Skill \u544a\u8bc9\u6211\u8fd8\u9700\u8981\u8865\u5145\u54ea\u4e9b\u4fe1\u606f\u3002';
    const nextBrief = options.preserveBrief === false
      ? baseDraft.brief
      : !baseDraft.brief.trim() || baseDraft.brief.trim() === request
        ? request
        : baseDraft.brief.trim() + '\n' + request;
    const previousMessages = baseDraft.conversation?.messages ?? [];
    const defaultOutputSpec = resolveImageSkillOutputSpec(
      requestSkill,
      { ...baseDraft, brief: nextBrief },
      request,
    );
    const requestDeclaredOutputSpec = inferImageSkillSequenceSpec(request, 'user');
    const skillDeclaredOutputSpec = inferImageSkillSequenceSpec(
      [requestSkill.title, requestSkill.shortTitle, requestSkill.description, requestSkill.instruction].join('\n'),
      'skill',
    );
    const conversationOutputSpec = inferImageSkillSequenceSpec(
      previousMessages.map((message) => message.content).join('\n'),
      'assistant',
    );
    const declaredOutputSpec = requestDeclaredOutputSpec
      ?? skillDeclaredOutputSpec
      ?? (conversationOutputSpec && conversationOutputSpec.count > defaultOutputSpec.count
        ? conversationOutputSpec
        : undefined);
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
    const enforceOutputCount = freeRequest || Boolean(declaredOutputSpec);
    const promptCount = requestedOutputSpec.count;
    const existingPromptVariants = requestBaseDraft.promptVariants ?? [];
    const incompleteExistingSequence = !freeRequest
      && existingPromptVariants.length > 0
      && (!enforceOutputCount
        || requestedOutputSpec.mode === 'sequence' && existingPromptVariants.length !== promptCount);
    const userMessage = createConversationMessage('user', request, {
      ...(attachedAssetIds.length ? { assetIds: attachedAssetIds } : {}),
    });
    const requestDraft = withConversation({
      ...requestBaseDraft,
      brief: nextBrief,
      desiredPromptCount: promptCount,
      desiredPromptCountMode: baseDraft.desiredPromptCountMode ?? 'auto',
      outputSpec: requestedOutputSpec,
      ...(incompleteExistingSequence ? { promptVariants: undefined } : {}),
    }, [...previousMessages, userMessage]);
    const fallbackVariants = freeRequest
      ? freeFallbackVariants
      : createImageSkillAssistantFallbackVariants(
        requestSkill,
        requestDraft,
        node.prompt ?? '',
        promptCount,
      );
    setBriefMigrationNotice(undefined);
    setPromptStatus('running');
    setPromptError(undefined);
    persistDraft(requestDraft);

    if (!promptProviderReady || !promptProvider) {
      const hasImages = attachedAssetIds.length > 0;
      const assistantMessage = createConversationMessage(
        'assistant',
        freeRequest
          ? '\u672a\u8fde\u63a5 AI \u52a9\u624b\uff0c\u5df2\u5c06\u672c\u7ec4\u539f\u59cb\u63d0\u793a\u8bcd\u52a0\u5165\u53f3\u4fa7\u81ea\u7531\u4efb\u52a1\u3002'
          : hasImages
          ? '\u5c1a\u672a\u8fde\u63a5\u53ef\u7528\u7684\u591a\u6a21\u6001\u8bed\u8a00\u6a21\u578b\uff0c\u6682\u65f6\u65e0\u6cd5\u8bc6\u522b\u4e0a\u4f20\u7684\u56fe\u7247\u3002\u8bf7\u5148\u5728 API \u8bbe\u7f6e\u4e2d\u914d\u7f6e\u652f\u6301\u770b\u56fe\u7684\u6a21\u578b\u3002'
          : '\u6587\u672c\u6a21\u578b\u5c1a\u672a\u8fde\u63a5\uff0c\u5df2\u6309\u5f53\u524d Skill \u89c4\u5219\u751f\u6210\u672c\u5730\u65b9\u6848\u3002',
        { status: !freeRequest && hasImages ? 'error' : 'ready' },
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
        : hasImages
          ? requestDraft.promptVariants
          : selectGeneratedPromptVariants(
          fallbackVariants,
          requestSkill,
          planMode,
          requestedOutputSpec.mode === 'sequence',
        );
      persistDraft({
        ...withConversation(requestDraft, [...requestDraft.conversation!.messages, assistantMessage]),
        ...(nextVariants?.length ? { promptVariants: nextVariants } : { promptVariants: undefined }),
      });
      setPromptStatus(!freeRequest && hasImages ? 'error' : 'success');
      setPromptError(freeRequest
        ? undefined
        : hasImages
        ? '\u5f53\u524d\u8bed\u8a00\u6a21\u578b\u670d\u52a1\u672a\u8fde\u63a5\uff0c\u65e0\u6cd5\u6267\u884c\u56fe\u7247\u8bc6\u522b\u3002'
        : '\u5df2\u4f7f\u7528 Skill \u89c4\u5219\u751f\u6210\u672c\u5730\u65b9\u6848\u3002');
      return;
    }

    try {
      const attachments = await imageSkillAssistantAttachments(requestDraft, attachedAssetIds);
      if (attachedAssetIds.length && !attachments.length) {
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
              requestDraft,
              attachments.length,
              promptCount,
              requestedOutputSpec,
              enforceOutputCount,
            ),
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
      const explicitOutputCount = enforceOutputCount;
      const assistantResolvedCount = Math.max(
        parsed.prompts.length,
        parsed.outputSpec?.count ?? 0,
        1,
      );
      const resolvedOutputSpec = explicitOutputCount
        ? requestedOutputSpec
        : {
          mode: parsed.outputSpec?.mode ?? requestedOutputSpec.mode,
          unitLabel: parsed.outputSpec?.unitLabel ?? requestedOutputSpec.unitLabel,
          count: assistantResolvedCount,
          countSource: 'assistant' as const,
        };
      let completedFromSkillFallback = false;
      const continuationConfirmation = resolvedOutputSpec.mode === 'sequence'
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
      const firstCountMismatch = parsed.stage === 'ready'
        && parsed.prompts.length > 0
        && parsed.prompts.length !== resolvedOutputSpec.count;
      if (firstCountMismatch) {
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
                requestDraft,
                attachments.length,
                  resolvedOutputSpec.count,
                  resolvedOutputSpec,
                  true,
              ) + '\nCorrection: the previous response returned '
                + parsed.prompts.length
                + ' prompts, but this task requires exactly '
                + resolvedOutputSpec.count
                + '. Return the complete corrected JSON with all items, not only the missing items. Do not ask whether to continue.',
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
          if (repaired.stage === 'ready' && repaired.prompts.length >= parsed.prompts.length) {
            parsed = repaired;
          }
        }
      }
      if (
        parsed.stage === 'ready'
        && parsed.prompts.length !== resolvedOutputSpec.count
      ) {
        const completedPrompts = completeImageSkillPromptVariants(
          parsed.prompts,
          fallbackVariants,
          resolvedOutputSpec.count,
          existingPromptVariants,
        );
        parsed = {
          ...parsed,
          prompts: completedPrompts,
        };
        completedFromSkillFallback = completedPrompts.length === resolvedOutputSpec.count;
      }
      const countMismatch = parsed.stage === 'ready'
        && parsed.prompts.length !== resolvedOutputSpec.count;
      parsed = { ...parsed, outputSpec: resolvedOutputSpec };
      const assistantMessage = createConversationMessage(
        'assistant',
        countMismatch
          ? '\u5df2\u8bc6\u522b\u4e3a '
            + resolvedOutputSpec.count
            + resolvedOutputSpec.unitLabel
            + '\uff0c\u5f53\u524d\u5b8c\u6210 '
            + parsed.prompts.length
            + resolvedOutputSpec.unitLabel
            + '\u3002\u53ef\u70b9\u51fb\u91cd\u65b0\u6574\u7406\u7ee7\u7eed\u8865\u9f50\u3002'
          : completedFromSkillFallback
            ? `已按当前 Skill 完整整理 ${resolvedOutputSpec.count}${resolvedOutputSpec.unitLabel}方案，已同步到右侧。`
            : parsed.reply || (parsed.stage === 'needs-input'
              ? '\u6211\u5df2\u770b\u8fc7\u7d20\u6750\uff0c\u8fd8\u9700\u8981\u786e\u8ba4\u51e0\u9879\u5173\u952e\u4fe1\u606f\u540e\u624d\u80fd\u751f\u6210\u65b9\u6848\u3002'
              : freeRequest
                ? '\u5df2\u6839\u636e\u672c\u7ec4\u63d0\u793a\u8bcd\u548c\u53c2\u8003\u56fe\u51c6\u5907 ' + parsed.prompts.length + '\u7ec4\u81ea\u7531\u4efb\u52a1\uff0c\u5df2\u540c\u6b65\u5230\u53f3\u4fa7\u3002'
                : '\u5df2\u6839\u636e\u7d20\u6750\u548c\u5f53\u524d Skill \u6574\u7406 ' + parsed.prompts.length + resolvedOutputSpec.unitLabel + '\u53ef\u6267\u884c\u65b9\u6848\uff0c\u5df2\u540c\u6b65\u5230\u53f3\u4fa7\u3002'),
        {
          status: parsed.stage === 'needs-input' ? 'needs-input' : 'ready',
          ...(parsed.quickReplies.length ? { quickReplies: parsed.quickReplies } : {}),
          ...(parsed.imageFindings.length ? { findings: parsed.imageFindings } : {}),
          ...(parsed.missingFields.length ? { missingFields: parsed.missingFields } : {}),
          ...(parsed.imageSummary ? { imageSummary: parsed.imageSummary } : {}),
        },
      );
      const nextDraft = withConversation(requestDraft, [
        ...requestDraft.conversation!.messages,
        assistantMessage,
      ]);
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
      const completeReadyPlan = parsed.stage === 'ready'
        && parsed.prompts.length === resolvedOutputSpec.count;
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
        : requestDraft.promptVariants;
      persistDraft({
        ...nextDraft,
        desiredPromptCount: resolvedOutputSpec.count,
        desiredPromptCountMode: requestDraft.desiredPromptCountMode ?? 'auto',
        outputSpec: resolvedOutputSpec,
        ...(nextVariants?.length ? { promptVariants: nextVariants } : { promptVariants: undefined }),
      }, resolvedOutputSpec.mode === 'sequence' ? { count: 1 } : {});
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
      const hasImages = attachedAssetIds.length > 0;
      const assistantMessage = createConversationMessage(
        'assistant',
        freeRequest
          ? '\u8fd9\u8f6e AI \u6574\u7406\u6ca1\u6709\u5b8c\u6210\uff0c\u5df2\u4fdd\u7559\u4f60\u7684\u539f\u59cb\u63d0\u793a\u8bcd\u5e76\u52a0\u5165\u53f3\u4fa7\u4efb\u52a1\u3002'
          : hasImages
          ? '\u8fd9\u8f6e\u56fe\u7247\u8bc6\u522b\u6ca1\u6709\u5b8c\u6210\uff0c\u6211\u5df2\u4fdd\u7559\u5bf9\u8bdd\u548c\u7d20\u6750\u3002\u8bf7\u91cd\u8bd5\uff0c\u6216\u5207\u6362\u652f\u6301\u770b\u56fe\u7684\u8bed\u8a00\u6a21\u578b\u3002'
          : '\u8fd9\u8f6e\u5bf9\u8bdd\u6ca1\u6709\u5b8c\u6210\uff0c\u5df2\u4fdd\u7559\u4f60\u7684\u8f93\u5165\u5e76\u751f\u6210\u672c\u5730\u5907\u7528\u65b9\u6848\u3002',
        { status: freeRequest ? 'ready' : 'error' },
      );
      const nextVariants = freeRequest
        ? appendFreePromptVariants(requestDraft.promptVariants, fallbackVariants)
        : hasImages
          ? requestDraft.promptVariants
          : selectGeneratedPromptVariants(
          fallbackVariants,
          requestSkill,
          planMode,
          requestedOutputSpec.mode === 'sequence',
        );
      persistDraft({
        ...withConversation(requestDraft, [...requestDraft.conversation!.messages, assistantMessage]),
        ...(nextVariants?.length ? { promptVariants: nextVariants } : { promptVariants: undefined }),
      });
      setPromptStatus(freeRequest ? 'success' : 'error');
      setPromptError(freeRequest
        ? undefined
        : (error instanceof Error ? error.message : '\u591a\u6a21\u6001 Skill \u52a9\u624b\u6267\u884c\u5931\u8d25')
          + (hasImages ? ' \u8bf7\u786e\u8ba4\u5f53\u524d\u8bed\u8a00\u6a21\u578b\u652f\u6301\u56fe\u7247\u8f93\u5165\u3002' : ' \u5df2\u4f7f\u7528\u672c\u5730 Skill \u89c4\u5219\u6062\u590d\u3002'),
      );
    }
  }
  function updatePromptVariant(id: string, patch: Partial<CanvasImageSkillPromptVariant>) {
    persistDraft({
      ...draft,
      promptVariants: draft.promptVariants?.map((variant) => (
        variant.id === id ? { ...variant, ...patch } : variant
      )),
    });
  }

  function deletePromptVariant(id: string) {
    const remaining = (draft.promptVariants ?? []).filter((variant) => variant.id !== id);
    if (remaining.length && !remaining.some((variant) => variant.selected)) {
      remaining[0] = { ...remaining[0], selected: true };
    }
    persistDraft({ ...draft, promptVariants: remaining });
  }

  function clearPromptVariants() {
    if (!draft.promptVariants?.length) return;
    if (!window.confirm('\u786e\u8ba4\u6e05\u7a7a\u5f53\u524d\u6240\u6709\u9875\u9762\u65b9\u6848\uff1f\n\u4e0d\u4f1a\u5220\u9664\u5df2\u4e0a\u4f20\u7684\u7d20\u6750\u3001AI \u5bf9\u8bdd\u6216\u5df2\u751f\u6210\u7684\u56fe\u7247\u3002')) return;
    persistDraft({ ...draft, promptVariants: undefined });
    setPromptStatus('idle');
    setPromptError(undefined);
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
        prompt: imageSkillExecutionPrompt(variant.prompt, taskDraft, variantReferenceAssetOrder.length),
        draft: taskDraft,
        generationConfig: {
          ...generationConfig,
          count: generationCount,
          referenceAssetOrder: variantReferenceAssetOrder,
          imageSkill: taskDraft,
        },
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
    const current = batchTaskStatesRef.current;
    const existingIndex = current.findIndex((task) => task.id === nextTask.id);
    const nextStates = existingIndex >= 0
      ? current.map((task, index) => index === existingIndex ? nextTask : task)
      : [...current, nextTask];
    batchTaskStatesRef.current = nextStates;
    setBatchTaskStates(nextStates);

    if (nextTask.status !== 'success' || !nextTask.history?.length) return;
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
    batchAbortControllerRef.current?.abort();
    pendingBatchRunsRef.current = [];
    batchTaskStatesRef.current
      .filter((task) => task.status === 'running')
      .forEach((task) => stopImageSkillPromptTask(task.id));
    const stopped = batchTaskStatesRef.current.map((task) => (
      task.status === 'queued'
        ? { ...task, status: 'cancelled' as const, error: '\u5df2\u505c\u6b62' }
        : task
    ));
    batchTaskStatesRef.current = stopped;
    setBatchTaskStates(stopped);
    replaceQueuedTasks([]);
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
    onPatchNode(node.id, {
      status: succeeded > 0 ? 'success' : failed.length ? 'error' : 'idle',
      error: failed.length
        ? `${failed.length} \u4e2a Prompt \u751f\u6210\u5931\u8d25\uff0c\u53ef\u4ee5\u5355\u72ec\u91cd\u8bd5\u3002`
        : cancelled && !succeeded
          ? '\u672c\u6279\u4efb\u52a1\u5df2\u505c\u6b62\u3002'
          : undefined,
      generationHistory: generationHistoryRef.current,
    });
  }

  function runDeferredPromptBatch(tasks: ImageSkillBatchTask[]) {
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

  function runPromptBatch(tasks: ImageSkillBatchTask[]) {
    if (!tasks.length || taskInFlight) return;
    const credits = tasks.reduce((total, task) => total + estimateImageGenerationCredits({
      count: task.count,
      imageSize: task.generationConfig.imageSize,
      model: task.generationConfig.model,
    }).totalCredits, 0);
    const creditTransactionId = 'image-skill-generation-' + (tasks[0]?.batchId ?? Date.now());
    if (!consumeCreditsForOperation(
      credits,
      'image-generation',
      creditTransactionId,
      selectedSkill.title + ' \u00b7 ' + tasks.length + ' \u4e2a\u65b9\u6848',
    )) return;
    const controller = new AbortController();
    batchAbortControllerRef.current = controller;
    const initialStates: ImageSkillBatchTaskState[] = tasks.map((task) => ({ ...task, status: 'queued' }));
    batchTaskStatesRef.current = initialStates;
    setBatchTaskStates(initialStates);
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
    if (!batchAbortControllerRef.current) {
      runPromptBatch(tasks);
      return;
    }
    const credits = tasks.reduce((total, task) => total + estimateImageGenerationCredits({
      count: task.count,
      imageSize: task.generationConfig.imageSize,
      model: task.generationConfig.model,
    }).totalCredits, 0);
    const creditTransactionId = 'image-skill-retry-' + (tasks[0]?.batchId ?? Date.now());
    if (!consumeCreditsForOperation(
      credits,
      'image-generation',
      creditTransactionId,
      selectedSkill.title + ' \u00b7 ' + tasks.length + ' \u4e2a\u91cd\u8bd5\u4efb\u52a1',
    )) return;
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
    if (!generationConfig || !canGenerate || taskInFlight) return;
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
        prompt: imageSkillExecutionPrompt(variant.prompt, taskDraft, variantReferenceAssetOrder.length),
        sourceNode: node,
        generationConfig: {
          ...generationConfig,
          count: generationCount,
          referenceAssetOrder: variantReferenceAssetOrder,
          imageSkill: taskDraft,
        },
        count: generationCount,
      };
    });
    runPromptBatch(tasks);
  }

  function retryFailedPromptTasks() {
    const latestTasksByVariant = new Map<string, ImageSkillBatchTaskState>();
    batchTaskStatesRef.current.forEach((task) => latestTasksByVariant.set(task.variantId, task));
    const retryable = Array.from(latestTasksByVariant.values()).filter((task) => task.status === 'error');
    if (!retryable.length) {
      if (!taskInFlight) runGeneration();
      return;
    }
    const batchId = `image-skill-retry-${Date.now()}`;
    enqueueRetryPromptBatch(retryable.map((task) => ({
      id: `${task.id}-retry-${Date.now()}`,
      batchId,
      productBatchId: task.productBatchId,
      variantId: task.variantId,
      variantTitle: task.variantTitle,
      prompt: task.prompt,
      sourceNode: node,
      generationConfig: task.generationConfig,
      count: task.count,
    })));
  }

  function retryPromptVariant(variantId: string) {
    const task = [...batchTaskStatesRef.current].reverse().find((item) => item.variantId === variantId);
    if (!task || task.status !== 'error') return;
    const retriedAt = Date.now();
    enqueueRetryPromptBatch([{
      id: `${task.id}-retry-${retriedAt}`,
      batchId: `image-skill-retry-${retriedAt}`,
      productBatchId: task.productBatchId,
      variantId: task.variantId,
      variantTitle: task.variantTitle,
      prompt: task.prompt,
      sourceNode: node,
      generationConfig: task.generationConfig,
      count: task.count,
    }]);
  }

  function regeneratePromptVariant(
    variantId: string,
    patch: Partial<CanvasImageSkillPromptVariant>,
  ) {
    if (!generationConfig || taskInFlight) return;
    const sourceVariant = draft.promptVariants?.find((variant) => variant.id === variantId);
    if (!sourceVariant) return;
    const nextVariant = { ...sourceVariant, ...patch };
    const nextDraft: CanvasImageSkillConfig = {
      ...draft,
      promptVariants: draft.promptVariants?.map((variant) => (
        variant.id === variantId ? nextVariant : variant
      )),
    };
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
    runPromptBatch([{
      id: `image-skill-task-${regeneratedAt}-${taskSequenceRef.current}`,
      batchId: `image-skill-regenerate-${regeneratedAt}`,
      productBatchId: draft.activeProductBatchId,
      variantId,
      variantTitle: nextVariant.title,
      prompt: imageSkillExecutionPrompt(nextVariant.prompt, nextDraft, variantReferenceAssetOrder.length),
      sourceNode: node,
      generationConfig: {
        ...generationConfig,
        count: generationCount,
        referenceAssetOrder: variantReferenceAssetOrder,
        imageSkill: nextDraft,
      },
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
          taskQueueCount={taskQueueCount}
          creditBalance={computeCreditBalance}
          creditSpend={lastCreditSpend}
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
            onClearConversation={() => {
              if (!draft.conversation?.messages.length) return;
              if (!window.confirm('\u786e\u8ba4\u6e05\u9664\u5f53\u524d AI \u5bf9\u8bdd\u8bb0\u5f55\uff1f\u4e0d\u4f1a\u5220\u9664\u7d20\u6750\u3001\u56fe\u7247\u6216\u753b\u5e03\u5185\u5bb9\u3002')) return;
              persistDraft({
                ...draft,
                conversation: {
                  id: draft.conversation.id,
                  messages: [],
                  updatedAt: new Date().toISOString(),
                },
              });
              setPromptStatus('idle');
              setPromptError(undefined);
            }}
          />

          <div className="image-skill-delivery-pane">
            <ImageSkillProductBatchSection
              batches={productBatchSummaries}
              onSelect={selectProductBatch}
              onCreate={createProductBatch}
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
              promptError={promptError}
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
              onRetryVariant={retryPromptVariant}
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

        {historyOpen ? (
          <ImageSkillHistoryDrawer
            history={node.generationHistory ?? []}
            currentOutputAssetId={node.outputAssetIds?.[0]}
            onClose={() => setHistoryOpen(false)}
            onSelect={(item) => {
              setSelectedHistoryId(item.id);
              setMobilePane('results');
            }}
            onSetOutput={onSetHistoryOutput}
            onCreateNode={onCreateNodeFromHistory}
            onOpenPreview={(item) => onOpenImagePreview(item.assetId, `${selectedSkill.title} / ${item.model}`)}
          />
        ) : null}
      </section>
    </div>
  );
}
