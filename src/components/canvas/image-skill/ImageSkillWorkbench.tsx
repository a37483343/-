import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from 'react';
import {
  DEFAULT_PINNED_IMAGE_SKILL_IDS,
  createDefaultImageSkillConfig,
  normalizeCanvasImageSkillConfig,
  normalizePinnedImageSkillIds,
  resolveImageSkill,
  suggestImageSkillBrief,
  useAvailableImageSkills,
  type ImageSkillDefinition,
} from '../../../canvas/imageSkills/imageSkillRegistry';
import {
  buildPromptVariantRequest,
  createFallbackPromptVariants,
  parsePromptVariants,
} from '../../../canvas/imageSkills/imageSkillPromptVariants';
import {
  imageSkillBriefMigrationNotice,
  migrateLegacyImageSkillBrief,
} from '../../../canvas/imageSkills/imageSkillLegacyMigration';
import { isNodeRunning } from '../../../canvas/features/execution/nodeRunState';
import { useTextProviderRuntime } from '../../../providers';
import { callLLM } from '../../../services/llm';
import type {
  CanvasGenerationHistoryItem,
  CanvasImageSkillConfig,
  CanvasNodeData,
  ImageProviderConfig,
} from '../../../types';
import {
  createAssetId,
  ensureImageAssetPreview,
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
  ImageSkillResultBoard,
} from './ImageSkillResultBoard';
import {
  ImageSkillPromptComposer,
  type ImageSkillPlanMode,
} from './ImageSkillPromptComposer';
import { ImageSkillNavigation } from './ImageSkillNavigation';
import { ImageSkillGenerationSettings } from './ImageSkillGenerationSettings';
import { ImageSkillImageModelPicker } from './ImageSkillImageModelPicker';
import {
  ImageSkillCommandPalette,
  type ImageSkillDraftImpact,
} from './ImageSkillCommandPalette';
import {
  ImageSkillOperationsFooter,
  ImageSkillOperationsHeader,
} from './ImageSkillOperationsChrome';

const PINNED_SKILLS_STORAGE_KEY = 'canvas-image-skill-pins-v1';
const RECENT_SKILLS_STORAGE_KEY = 'canvas-image-skill-recent-v1';
const MAX_PINNED_SKILLS = 5;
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

function selectGeneratedPromptVariants(
  variants: CanvasImageSkillConfig['promptVariants'],
  skill: ImageSkillDefinition,
  planMode: ImageSkillPlanMode,
) {
  const selectAll = skill.planPolicy?.selectionMode === 'all-required'
    || (planMode === 'batch' && skill.planPolicy?.defaultSelection === 'all');
  return variants?.map((variant, index) => ({ ...variant, selected: selectAll || index === 0 }));
}

function resolvePlanModeForDraft(
  skill: ImageSkillDefinition,
  draft: CanvasImageSkillConfig,
): ImageSkillPlanMode {
  const selectedCount = draft.promptVariants?.filter((variant) => variant.selected).length ?? 0;
  return skill.planPolicy?.selectionMode === 'all-required'
    || skill.planPolicy?.defaultSelection === 'all'
    || selectedCount > 1
    ? 'batch'
    : 'single';
}

function initialSkillConfig(node: CanvasNodeData) {
  const config = normalizeCanvasImageSkillConfig(node.generationConfig?.imageSkill)
    ?? createDefaultImageSkillConfig(undefined, node.prompt ?? '');
  const migration = migrateLegacyImageSkillBrief(config.brief);
  return migration.changed ? { ...config, brief: migration.brief } : config;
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
}: ImageSkillWorkbenchProps) {
  const { textProviders, activeTextProviderId } = useTextProviderRuntime();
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
  const [skillPaletteOpen, setSkillPaletteOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [selectedHistoryId, setSelectedHistoryId] = useState<string>();
  const [mobilePane, setMobilePane] = useState<MobilePane>('task');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string>();
  const [promptStatus, setPromptStatus] = useState<'idle' | 'running' | 'success' | 'error'>(
    () => initialSkillConfig(node).promptVariants?.length ? 'success' : 'idle',
  );
  const [promptError, setPromptError] = useState<string>();
  const [activeTask, setActiveTask] = useState<ImageSkillQueuedTask>();
  const [queuedTasks, setQueuedTasks] = useState<ImageSkillQueuedTask[]>([]);
  const activeTaskRef = useRef<ImageSkillQueuedTask | undefined>(undefined);
  const queuedTasksRef = useRef<ImageSkillQueuedTask[]>([]);
  const activeRunObservedRef = useRef(false);
  const wasRunningRef = useRef(false);
  const taskSequenceRef = useRef(0);
  const skillDraftsRef = useRef<Record<string, CanvasImageSkillConfig>>({});

  const generationConfig = node.generationConfig;
  const selectedSkill = resolveImageSkill(draft.skillId);
  const allPlansRequired = selectedSkill.planPolicy?.selectionMode === 'all-required';
  const supportsBatchPlans = selectedSkill.planPolicy?.selectionMode === 'multiple' || allPlansRequired;
  const promptProvider = useMemo(() => (
    textProviders.find((item) => item.id === activeTextProviderId)
      ?? textProviders.find((item) => item.baseUrl.trim() && item.apiKey.trim())
      ?? textProviders[0]
  ), [activeTextProviderId, textProviders]);
  const promptProviderReady = Boolean(promptProvider?.baseUrl.trim() && promptProvider.apiKey.trim());
  const directReferenceAssetIds = node.referencedAssetIds ?? [];
  const allReferenceAssetIds = uniqueAssetIds(referenceAssetIds, directReferenceAssetIds);
  const referenceSlots = draft.referenceSlots ?? {};
  const validSlotAsset = (assetId?: string) => (
    assetId && allReferenceAssetIds.includes(assetId) ? assetId : undefined
  );
  const productAssetId = validSlotAsset(referenceSlots.product) ?? allReferenceAssetIds[0];
  const styleAssetId = validSlotAsset(referenceSlots.style);
  const sceneAssetId = validSlotAsset(referenceSlots.scene);
  const activeProvider = imageProviders.find((provider) => provider.id === generationConfig?.providerId);
  const providerReady = generationConfig?.providerId === 'codex-sidecar' || Boolean(
    activeProvider?.baseUrl.trim() && activeProvider?.apiKey.trim(),
  );
  const running = isNodeRunning(node.status);
  const inputReady = Boolean(draft.brief.trim() || node.prompt?.trim() || allReferenceAssetIds.length);
  const selectedPromptVariants = (draft.promptVariants ?? []).filter((variant) => (
    (allPlansRequired || variant.selected) && variant.prompt.trim()
  )).slice(0, planMode === 'single' && !allPlansRequired
    ? 1
    : selectedSkill.planPolicy?.maxSelections ?? 4);
  const canGeneratePrompts = Boolean(draft.brief.trim());
  const canGenerate = Boolean(
    selectedSkill.defaultOutput !== 'none'
      && generationConfig?.mode === 'image'
      && providerReady
      && selectedPromptVariants.length,
  );
  const taskInFlight = running || Boolean(activeTask);
  const taskQueueCount = (taskInFlight ? 1 : 0) + queuedTasks.length;
  const queuedImageCount = queuedTasks.reduce((total, task) => total + task.count, 0);
  const imagesPerPlan = Math.max(1, generationConfig?.count ?? selectedSkill.defaultCount);
  const selectedPlanCount = selectedPromptVariants.length;
  const totalSelectedImageCount = imagesPerPlan * Math.max(1, selectedPlanCount);
  useEffect(() => {
    const nextDraft = initialSkillConfig(node);
    skillDraftsRef.current = { [nextDraft.skillId]: nextDraft };
    setDraft(nextDraft);
    setBriefMigrationNotice(initialBriefMigrationNotice(node));
    setPromptStatus(nextDraft.promptVariants?.length ? 'success' : 'idle');
    const nextSkill = resolveImageSkill(nextDraft.skillId);
    setPlanMode(resolvePlanModeForDraft(nextSkill, nextDraft));
    setGenerationSettingsOpen(false);
    setPromptError(undefined);
    setSelectedHistoryId(node.generationHistory?.find((item) => item.status === 'success' && item.assetId)?.id);
    setMobilePane('task');
    activeTaskRef.current = undefined;
    queuedTasksRef.current = [];
    activeRunObservedRef.current = false;
    wasRunningRef.current = isNodeRunning(node.status);
    setActiveTask(undefined);
    setQueuedTasks([]);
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
  ) {
    if (!generationConfig) return;
    skillDraftsRef.current[nextDraft.skillId] = nextDraft;
    setDraft(nextDraft);
    onPatchNode(node.id, {
      ...nodePatch,
      generationConfig: {
        ...generationConfig,
        ...generationPatch,
        imageSkill: nextDraft,
      },
    });
  }

  function selectSkill(skill: ImageSkillDefinition) {
    if (skill.kind === 'prompt-diagnosis' && onOpenPromptDiagnostic) {
      onOpenPromptDiagnostic(draft.brief.trim() || node.prompt?.trim());
      return;
    }
    const nextRecentSkillIds = [skill.id, ...recentSkillIds.filter((id) => id !== skill.id)]
      .slice(0, MAX_RECENT_SKILLS);
    setRecentSkillIds(nextRecentSkillIds);
    writeStorage(RECENT_SKILLS_STORAGE_KEY, nextRecentSkillIds);
    if (skill.id === draft.skillId) return;

    // Keep a local draft per Skill so switching context never destroys an
    // unfinished brief, selected Prompt variants, or its advanced options.
    skillDraftsRef.current[draft.skillId] = draft;
    const savedDraft = skillDraftsRef.current[skill.id];
    const currentBriefIsSuggested = draft.brief.trim() === suggestImageSkillBrief(draft);
    const nextDraft = savedDraft
      ? {
        ...savedDraft,
        referenceSlots: savedDraft.referenceSlots ? { ...savedDraft.referenceSlots } : undefined,
        quickRequirements: savedDraft.quickRequirements ? [...savedDraft.quickRequirements] : undefined,
        promptVariants: savedDraft.promptVariants?.map((variant) => ({ ...variant })),
      }
      : createDefaultImageSkillConfig(
        skill.id,
        currentBriefIsSuggested ? '' : draft.brief || node.prompt || '',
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

  function openReferenceUpload(slot: ImageSkillReferenceSlot) {
    pendingUploadSlotRef.current = slot;
    fileInputRef.current?.click();
  }

  async function handleReferenceUpload(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []).filter((file) => file.type.startsWith('image/'));
    event.target.value = '';
    if (!files.length) return;
    const slot = pendingUploadSlotRef.current;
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
      const nextDraft: CanvasImageSkillConfig = {
        ...draft,
        referenceSlots: {
          ...draft.referenceSlots,
          [slot]: assets[0].id,
        },
      };
      setDraft(nextDraft);
      onPatchNode(node.id, {
        referencedAssetIds: uniqueAssetIds(
          directReferenceAssetIds.filter((assetId) => assetId !== previousSlotAssetId),
          assets.map((asset) => asset.id),
        ),
        generationConfig: generationConfig ? {
          ...generationConfig,
          imageSkill: nextDraft,
        } : generationConfig,
      });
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

  function togglePromptVariant(id: string) {
    if (allPlansRequired) return;
    const selectedCount = (draft.promptVariants ?? []).filter((variant) => variant.selected).length;
    const maxSelections = selectedSkill.planPolicy?.maxSelections ?? 4;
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
    const maxSelections = selectedSkill.planPolicy?.maxSelections ?? 4;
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

  function runGeneration() {
    if (!generationConfig || !canGenerate) return;
    const generationCount = Math.max(1, generationConfig.count ?? selectedSkill.defaultCount);
    const tasks = selectedPromptVariants.map((variant) => {
      taskSequenceRef.current += 1;
      const taskDraft: CanvasImageSkillConfig = {
        ...draft,
        referenceSlots: draft.referenceSlots ? { ...draft.referenceSlots } : undefined,
        quickRequirements: draft.quickRequirements ? [...draft.quickRequirements] : undefined,
        promptVariants: draft.promptVariants?.map((item) => ({ ...item })),
      };
      return {
        id: `image-skill-task-${Date.now()}-${taskSequenceRef.current}`,
        prompt: variant.prompt.trim(),
        draft: taskDraft,
        generationConfig: {
          ...generationConfig,
          count: generationCount,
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
          taskQueueCount={taskQueueCount}
          modelControl={generationConfig ? (
            <ImageSkillImageModelPicker
              config={generationConfig}
              imageProviders={imageProviders}
              placement="header"
              providerReady={providerReady}
              onChange={(patch) => persistDraft(draft, patch)}
              onOpenApiSettings={openApiSettings}
            />
          ) : undefined}
          onOpenQueue={() => setMobilePane('results')}
          onOpenHistory={() => setHistoryOpen(true)}
          onReturnWorkspace={onOpenWorkspace}
          closeLabel={closeLabel}
          onClose={onClose}
        />

        <div className="image-skill-workbench__mobile-tabs" role="tablist" aria-label="工作台视图">
          <button type="button" role="tab" aria-selected={mobilePane === 'task'} className={mobilePane === 'task' ? 'is-active' : ''} onClick={() => setMobilePane('task')}>
            需求与 Prompt
          </button>
          <button type="button" role="tab" aria-selected={mobilePane === 'results'} className={mobilePane === 'results' ? 'is-active' : ''} onClick={() => setMobilePane('results')}>
            生成结果
          </button>
        </div>

        <div className={`image-skill-workbench__body mobile-pane-${mobilePane}`}>
          <ImageSkillNavigation
            skills={availableSkills}
            selectedSkill={selectedSkill}
            pinnedSkillIds={pinnedSkillIds}
            recentSkillIds={recentSkillIds}
            maxPinnedSkills={MAX_PINNED_SKILLS}
            onSelectSkill={selectSkill}
            onTogglePinned={togglePinnedSkill}
          />

          <ImageSkillPromptComposer
            skill={selectedSkill}
            brief={draft.brief}
            briefMigrationNotice={briefMigrationNotice}
            variants={(draft.promptVariants ?? []).map((variant) => (
              allPlansRequired ? { ...variant, selected: true } : variant
            ))}
            promptStatus={promptStatus}
            promptError={promptError}
            promptProviderLabel={promptProviderReady
              ? `AI Prompt · ${promptProvider?.profileName ?? promptProvider?.model ?? '文本模型'}`
              : '未连接文本模型时使用 Skill 模板'}
            references={(
              <>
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
                  onPreviewConnected={(assetId) => onOpenImagePreview(assetId, '画布连接素材')}
                />
                {uploadError ? <p className="image-skill-inline-error">{uploadError}</p> : null}
              </>
            )}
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
            generationSettingsSummary={generationConfig
              ? `${generationConfig.aspectRatio} · ${generationConfig.imageSize} · 每方案 ${imagesPerPlan} 张 · 强度 ${Math.round(Math.min(100, Math.max(0, (generationConfig.strength ?? 0.8) <= 1 ? (generationConfig.strength ?? 0.8) * 100 : generationConfig.strength ?? 80)))}%`
              : undefined}
            imageGenerationLabel={selectedPlanCount > 1
              ? `生成 ${totalSelectedImageCount} 张图片 · ${selectedPlanCount} 个方案`
              : `生成 ${imagesPerPlan} 张图片`}
            generationSummary={generationConfig
              ? `${selectedPlanCount ? `已选 ${selectedPlanCount} 个方案 · ` : ''}预计消耗 ${totalSelectedImageCount * 8} 积分`
              : undefined}
            generationCount={totalSelectedImageCount}
            selectedPlanCount={selectedPlanCount}
            planMode={planMode}
            supportsBatchPlans={supportsBatchPlans}
            allPlansRequired={allPlansRequired}
            generatingImages={taskInFlight}
            canGeneratePrompts={canGeneratePrompts}
            canGenerateImages={canGenerate}
            onBriefChange={updateBrief}
            onGeneratePrompts={() => void generatePromptVariants()}
            onToggleVariant={togglePromptVariant}
            onPlanModeChange={changePlanMode}
            onSelectAllVariants={selectAllPromptVariants}
            onGenerationSettingsOpenChange={setGenerationSettingsOpen}
            onGenerateImages={runGeneration}
          />

          <ImageSkillResultBoard
            node={node}
            running={taskInFlight}
            activeImageCount={activeTask?.count ?? (running ? Math.max(1, generationConfig?.count ?? 1) : 0)}
            queuedTaskCount={queuedTasks.length}
            queuedImageCount={queuedImageCount}
            inputReady={inputReady}
            providerReady={providerReady}
            selectedHistoryId={selectedHistoryId}
            onSelectHistory={(item) => setSelectedHistoryId(item.id)}
            onSetOutput={onSetHistoryOutput}
            onCreateBranch={onCreateBranchFromHistory}
            onCreateNode={onCreateNodeFromHistory}
            onDownload={(item) => onDownloadImage(item.assetId, `${selectedSkill.title}-${item.id}`)}
            onOpenPreview={(item) => onOpenImagePreview(item.assetId, `${selectedSkill.title} / ${item.model}`)}
            onRetry={runGeneration}
            onOpenSettings={openApiSettings}
            onOpenHistory={() => setHistoryOpen(true)}
            onClearQueue={() => replaceQueuedTasks([])}
          />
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
          currentCount={Math.max(1, generationConfig?.count ?? selectedSkill.defaultCount)}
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
