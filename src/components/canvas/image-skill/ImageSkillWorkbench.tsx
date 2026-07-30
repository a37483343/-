import {
  Check,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  Clock3,
  ListPlus,
  LayoutDashboard,
  LoaderCircle,
  Pin,
  RotateCcw,
  Search,
  Settings2,
  SlidersHorizontal,
  WandSparkles,
  Workflow,
  X,
} from 'lucide-react';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from 'react';
import {
  DEFAULT_PINNED_IMAGE_SKILL_IDS,
  IMAGE_SKILL_PLATFORMS,
  IMAGE_SKILL_QUICK_REQUIREMENTS,
  IMAGE_SKILL_STYLES,
  compileImageSkillPrompt,
  createDefaultImageSkillConfig,
  normalizeCanvasImageSkillConfig,
  normalizePinnedImageSkillIds,
  resolveImageSkill,
  suggestImageSkillBrief,
  useAvailableImageSkills,
  type ImageSkillCategory,
  type ImageSkillDefinition,
} from '../../../canvas/imageSkills/imageSkillRegistry';
import { isNodeRunning } from '../../../canvas/features/execution/nodeRunState';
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
import { ImageSkillIcon, ImageSkillLauncher } from './ImageSkillLauncher';
import { ImageSkillHistoryDrawer } from './ImageSkillHistoryDrawer';
import {
  ImageSkillReferenceSlots,
  type ImageSkillReferenceSlot,
} from './ImageSkillReferenceSlots';
import {
  ImageSkillResultBoard,
  type ImageSkillResultView,
} from './ImageSkillResultBoard';
import { ImageSkillTaskProgress } from './ImageSkillTaskProgress';
import { ImageModelPicker } from '../nodes/views/image/GeneratorModelPickers';
import {
  canonicalImageModel,
  imageModelDisplayLabel,
  imageModelOptionsForProviders,
  type ImageModelOption,
} from '../nodes/shared/providerModelOptions';

const PINNED_SKILLS_STORAGE_KEY = 'canvas-image-skill-pins-v1';
const MAX_PINNED_SKILLS = 5;

type MobilePane = 'task' | 'results';
type SkillLibraryCategory = 'all' | ImageSkillCategory;

interface ImageSkillWorkbenchProps {
  node: CanvasNodeData;
  imageProviders: ImageProviderConfig[];
  referenceAssetIds: string[];
  onClose: () => void;
  closeLabel?: string;
  onOpenWorkspace?: () => void;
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

const categoryOptions: Array<{ id: SkillLibraryCategory; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'ecommerce', label: '电商' },
  { id: 'social', label: '社媒' },
  { id: 'brand', label: '品牌' },
  { id: 'creative', label: '创意与处理' },
];

function uniqueAssetIds(...groups: Array<Array<string | undefined>>) {
  return Array.from(new Set(groups.flat().filter(Boolean) as string[]));
}

function initialSkillConfig(node: CanvasNodeData) {
  return normalizeCanvasImageSkillConfig(node.generationConfig?.imageSkill)
    ?? createDefaultImageSkillConfig(undefined, node.prompt ?? '');
}

function pinnedSkillsForLauncher(
  pinnedIds: string[],
  selectedSkill: ImageSkillDefinition,
  availableSkills: ImageSkillDefinition[],
) {
  const pinned = pinnedIds
    .map((skillId) => availableSkills.find((skill) => skill.id === skillId))
    .filter(Boolean) as ImageSkillDefinition[];
  if (pinned.some((skill) => skill.id === selectedSkill.id)) {
    return pinned.slice(0, MAX_PINNED_SKILLS);
  }
  return [selectedSkill, ...pinned].slice(0, MAX_PINNED_SKILLS);
}

export function ImageSkillWorkbench({
  node,
  imageProviders,
  referenceAssetIds,
  onClose,
  closeLabel,
  onOpenWorkspace,
  onPatchNode,
  onRunNode,
  onSetHistoryOutput,
  onCreateNodeFromHistory,
  onCreateBranchFromHistory,
  onDownloadImage,
  onOpenImagePreview,
  onOpenApiSettings,
}: ImageSkillWorkbenchProps) {
  const availableSkills = useAvailableImageSkills();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pendingUploadSlotRef = useRef<ImageSkillReferenceSlot>('product');
  const [draft, setDraft] = useState<CanvasImageSkillConfig>(() => initialSkillConfig(node));
  const [pinnedSkillIds, setPinnedSkillIds] = useState(() => normalizePinnedImageSkillIds(
    readStorage(PINNED_SKILLS_STORAGE_KEY, DEFAULT_PINNED_IMAGE_SKILL_IDS),
  ));
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [librarySearch, setLibrarySearch] = useState('');
  const [libraryCategory, setLibraryCategory] = useState<SkillLibraryCategory>('all');
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [resultView, setResultView] = useState<ImageSkillResultView>('grid');
  const [selectedHistoryId, setSelectedHistoryId] = useState<string>();
  const [mobilePane, setMobilePane] = useState<MobilePane>('task');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string>();
  const [headerModelOpen, setHeaderModelOpen] = useState(false);
  const [formModelOpen, setFormModelOpen] = useState(false);
  const [activeTask, setActiveTask] = useState<ImageSkillQueuedTask>();
  const [queuedTasks, setQueuedTasks] = useState<ImageSkillQueuedTask[]>([]);
  const activeTaskRef = useRef<ImageSkillQueuedTask | undefined>(undefined);
  const queuedTasksRef = useRef<ImageSkillQueuedTask[]>([]);
  const activeRunObservedRef = useRef(false);
  const wasRunningRef = useRef(false);
  const taskSequenceRef = useRef(0);

  const generationConfig = node.generationConfig;
  const selectedSkill = resolveImageSkill(draft.skillId);
  const directReferenceAssetIds = node.referencedAssetIds ?? [];
  const allReferenceAssetIds = uniqueAssetIds(referenceAssetIds, directReferenceAssetIds);
  const referenceSlots = draft.referenceSlots ?? {};
  const validSlotAsset = (assetId?: string) => (
    assetId && allReferenceAssetIds.includes(assetId) ? assetId : undefined
  );
  const productAssetId = validSlotAsset(referenceSlots.product) ?? allReferenceAssetIds[0];
  const styleAssetId = validSlotAsset(referenceSlots.style);
  const sceneAssetId = validSlotAsset(referenceSlots.scene);
  const pinnedSkills = pinnedSkillsForLauncher(pinnedSkillIds, selectedSkill, availableSkills);
  const activeProvider = imageProviders.find((provider) => provider.id === generationConfig?.providerId);
  const imageModelOptions = useMemo<ImageModelOption[]>(() => {
    const options = imageModelOptionsForProviders(imageProviders);
    if (!generationConfig?.model?.trim()) {
      return options;
    }

    const selectedModel = generationConfig.model.trim();
    const selectedProviderId = generationConfig.providerId;
    const hasSelectedOption = options.some((option) => (
      option.providerId === selectedProviderId &&
      canonicalImageModel(option.model) === canonicalImageModel(selectedModel)
    ));
    if (hasSelectedOption) {
      return options;
    }

    const providerLabel = activeProvider?.label ?? selectedProviderId ?? '当前服务商';
    return [
      {
        key: `current:${selectedProviderId}:${selectedModel}`,
        providerId: selectedProviderId,
        providerLabel,
        providerStatus: activeProvider?.status,
        model: selectedModel,
        label: `${imageModelDisplayLabel(selectedModel)} / ${providerLabel}`,
        shortLabel: imageModelDisplayLabel(selectedModel),
        familyLabel: imageModelDisplayLabel(selectedModel),
        modelIdLabel: selectedModel,
        detailLabel: `${selectedModel} / ${providerLabel}`,
      },
      ...options,
    ];
  }, [activeProvider?.label, activeProvider?.status, generationConfig?.model, generationConfig?.providerId, imageProviders]);
  const providerReady = generationConfig?.providerId === 'codex-sidecar' || Boolean(
    activeProvider?.baseUrl.trim() && activeProvider?.apiKey.trim(),
  );
  const running = isNodeRunning(node.status);
  const resultCount = (node.generationHistory ?? []).filter((item) => item.status === 'success' && item.assetId).length;
  const inputReady = Boolean(draft.brief.trim() || node.prompt?.trim() || allReferenceAssetIds.length);
  const canGenerate = Boolean(generationConfig?.mode === 'image' && providerReady && inputReady);
  const taskInFlight = running || Boolean(activeTask);
  const queuedImageCount = queuedTasks.reduce((total, task) => total + task.count, 0);
  const compiledPrompt = useMemo(
    () => compileImageSkillPrompt(draft, node.prompt ?? ''),
    [draft, node.prompt],
  );

  const filteredSkills = useMemo(() => {
    const query = librarySearch.trim().toLocaleLowerCase();
    return availableSkills.filter((skill) => (
      (libraryCategory === 'all' || skill.category === libraryCategory) &&
      (!query || `${skill.title} ${skill.description} ${skill.categoryLabel}`.toLocaleLowerCase().includes(query))
    ));
  }, [availableSkills, libraryCategory, librarySearch]);

  useEffect(() => {
    setDraft(initialSkillConfig(node));
    setSelectedHistoryId(node.generationHistory?.find((item) => item.status === 'success' && item.assetId)?.id);
    setMobilePane('task');
    setHeaderModelOpen(false);
    setFormModelOpen(false);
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
      if (event.key !== 'Escape') return;
      event.preventDefault();
      if (libraryOpen) {
        setLibraryOpen(false);
        return;
      }
      if (historyOpen) {
        setHistoryOpen(false);
        return;
      }
      onClose();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [historyOpen, libraryOpen, onClose]);

  function persistDraft(
    nextDraft: CanvasImageSkillConfig,
    generationPatch: Partial<NonNullable<CanvasNodeData['generationConfig']>> = {},
    nodePatch: Partial<CanvasNodeData> = {},
  ) {
    if (!generationConfig) return;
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

  function selectImageModel(optionKey: string) {
    const option = imageModelOptions.find((item) => item.key === optionKey);
    if (!option) return;
    persistDraft(draft, {
      providerId: option.providerId,
      model: option.model,
    });
  }

  function selectImageModelOption(option: ImageModelOption) {
    selectImageModel(option.key);
    setHeaderModelOpen(false);
    setFormModelOpen(false);
  }

  function selectSkill(skill: ImageSkillDefinition) {
    const currentBriefIsSuggested = draft.brief.trim() === suggestImageSkillBrief(draft);
    const nextDraft = createDefaultImageSkillConfig(
      skill.id,
      currentBriefIsSuggested ? '' : draft.brief || node.prompt || '',
    );
    if (currentBriefIsSuggested) {
      nextDraft.brief = suggestImageSkillBrief(nextDraft);
    }
    nextDraft.referenceSlots = draft.referenceSlots;
    nextDraft.quickRequirements = draft.quickRequirements;
    persistDraft(nextDraft, {
      aspectRatio: skill.defaultAspectRatio,
      imageSize: skill.defaultImageSize,
      count: skill.defaultCount,
    });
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

  function toggleQuickRequirement(requirement: string) {
    const selected = draft.quickRequirements ?? [];
    const nextRequirements = selected.includes(requirement)
      ? selected.filter((item) => item !== requirement)
      : [...selected, requirement];
    persistDraft({
      ...draft,
      quickRequirements: nextRequirements.length ? nextRequirements : undefined,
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
    taskSequenceRef.current += 1;
    const task: ImageSkillQueuedTask = {
      id: `image-skill-task-${Date.now()}-${taskSequenceRef.current}`,
      prompt: compiledPrompt,
      draft: {
        ...draft,
        referenceSlots: draft.referenceSlots ? { ...draft.referenceSlots } : undefined,
        quickRequirements: draft.quickRequirements ? [...draft.quickRequirements] : undefined,
      },
      generationConfig: {
        ...generationConfig,
        imageSkill: {
          ...draft,
          referenceSlots: draft.referenceSlots ? { ...draft.referenceSlots } : undefined,
          quickRequirements: draft.quickRequirements ? [...draft.quickRequirements] : undefined,
        },
      },
      count: Math.max(1, generationConfig.count ?? 1),
    };
    setMobilePane('results');
    if (running || activeTaskRef.current) {
      replaceQueuedTasks([...queuedTasksRef.current, task]);
      return;
    }
    launchTask(task);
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
        className="image-skill-workbench__chrome"
        role="dialog"
        aria-modal="true"
        aria-labelledby="image-skill-workbench-title"
        onPointerDown={(event) => event.stopPropagation()}
      >
        <header className="image-skill-workbench__header">
          <div className="image-skill-workbench__title">
            <span><WandSparkles size={19} /></span>
            <div>
              <strong id="image-skill-workbench-title">运营生图工作台 / {selectedSkill.title}</strong>
              <small>{node.title} · 任务自动保存 <span className="image-skill-autosave">已保存</span></small>
            </div>
          </div>
          <div className="image-skill-workbench__header-actions">
            {generationConfig ? (
              <div className="image-skill-header-model">
                <span>模型</span>
                <ImageModelPicker
                  selectedModel={generationConfig.model}
                  selectedProviderId={generationConfig.providerId}
                  options={imageModelOptions}
                  open={headerModelOpen}
                  onOpenChange={(open) => {
                    setHeaderModelOpen(open);
                    if (open) setFormModelOpen(false);
                  }}
                  onSelect={selectImageModelOption}
                  className="image-skill-header-model__picker"
                />
              </div>
            ) : null}
            <button
              className={`image-skill-provider-state ${providerReady ? 'is-ready' : 'is-blocked'}`}
              type="button"
              aria-label={providerReady
                ? `图片服务可用：${activeProvider?.label ?? 'Codex'}`
                : '图片服务未连接，打开设置'}
              onClick={openApiSettings}
            >
              {providerReady
                ? <CircleCheck size={15} aria-hidden="true" />
                : <CircleAlert size={15} aria-hidden="true" />}
              <span className="image-skill-provider-state__label">
                {providerReady ? `图片服务可用 · ${activeProvider?.label ?? 'Codex'}` : '图片服务未连接 · 去设置'}
              </span>
            </button>
            <button type="button" data-testid="open-image-skill-history" onClick={() => setHistoryOpen(true)}>
              <Clock3 size={15} /> 任务历史
            </button>
            {onOpenWorkspace ? (
              <button
                className="image-skill-return-workspace"
                data-testid="return-project-workspace"
                type="button"
                onClick={onOpenWorkspace}
              >
                <LayoutDashboard size={15} /> 返回工作台
              </button>
            ) : null}
            {closeLabel ? (
              <button className="image-skill-return-canvas" type="button" onClick={onClose}>
                <Workflow size={15} /> {closeLabel}
              </button>
            ) : null}
            <button className="is-icon" type="button" title="关闭" aria-label="关闭生图工作台" onClick={onClose}>
              <X size={17} />
            </button>
          </div>
        </header>

        <ImageSkillLauncher
          skills={pinnedSkills}
          selectedSkillId={selectedSkill.id}
          onSelectSkill={selectSkill}
          onOpenLibrary={() => setLibraryOpen(true)}
        />

        <ImageSkillTaskProgress
          inputReady={inputReady}
          running={taskInFlight}
          resultCount={resultCount}
        />

        <div className="image-skill-workbench__mobile-tabs" role="tablist" aria-label="工作台视图">
          <button type="button" role="tab" aria-selected={mobilePane === 'task'} className={mobilePane === 'task' ? 'is-active' : ''} onClick={() => setMobilePane('task')}>
            素材与要求
          </button>
          <button type="button" role="tab" aria-selected={mobilePane === 'results'} className={mobilePane === 'results' ? 'is-active' : ''} onClick={() => setMobilePane('results')}>
            生成结果
          </button>
        </div>

        <div className={`image-skill-workbench__body mobile-pane-${mobilePane}`}>
          <aside className="image-skill-task-panel">
            <div className="image-skill-task-panel__scroll">
              <section className="image-skill-form-section">
                <header>
                  <strong><span>1</span>商品与参考素材</strong>
                  <small>商品图必填 · 最多 6 张</small>
                </header>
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
                {!allReferenceAssetIds.length && selectedSkill.referenceRecommended ? (
                  <p className="image-skill-inline-hint">建议添加商品参考图，以便稳定保持产品外观和包装文字。</p>
                ) : null}
              </section>

              <section className="image-skill-form-section">
                <header>
                  <strong><span>2</span>画面要求</strong>
                  <small>无需编写专业 Prompt</small>
                </header>
                <fieldset>
                  <legend>投放平台</legend>
                  <div className="image-skill-segmented">
                    {IMAGE_SKILL_PLATFORMS.map((option) => (
                      <button
                        key={option.id}
                        type="button"
                        className={draft.platform === option.id ? 'is-selected' : ''}
                        onClick={() => persistDraft({ ...draft, platform: option.id })}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                </fieldset>
                <fieldset>
                  <legend>场景风格</legend>
                  <div className="image-skill-segmented">
                    {IMAGE_SKILL_STYLES.map((option) => (
                      <button
                        key={option.id}
                        type="button"
                        className={draft.stylePreset === option.id ? 'is-selected' : ''}
                        onClick={() => persistDraft({ ...draft, stylePreset: option.id })}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                </fieldset>
                <div className="image-skill-brief-field__heading">
                  <span>{selectedSkill.briefLabel}<small>可选</small></span>
                  <button type="button" onClick={() => persistDraft({ ...draft, brief: suggestImageSkillBrief(draft) })}>
                    <WandSparkles size={13} /> AI 帮我写
                  </button>
                </div>
                <label className="image-skill-brief-field">
                  <textarea
                    value={draft.brief}
                    placeholder={selectedSkill.briefPlaceholder}
                    onChange={(event) => persistDraft({ ...draft, brief: event.target.value })}
                  />
                </label>
                <div className="image-skill-quick-requirements" aria-label="常用补充要求">
                  {IMAGE_SKILL_QUICK_REQUIREMENTS.map((requirement) => {
                    const selected = draft.quickRequirements?.includes(requirement) ?? false;
                    return (
                      <button
                        key={requirement}
                        type="button"
                        className={selected ? 'is-selected' : ''}
                        aria-pressed={selected}
                        onClick={() => toggleQuickRequirement(requirement)}
                      >
                        {selected ? <Check size={11} /> : null}{requirement}
                      </button>
                    );
                  })}
                </div>
              </section>

              {generationConfig ? (
                <section className="image-skill-form-section">
                  <header>
                    <strong><span>3</span>输出规格</strong>
                    <small>已按技能推荐</small>
                  </header>
                  <div className="image-skill-model-picker">
                    <span className="image-skill-model-picker__label">生图模型</span>
                    {imageModelOptions.length ? (
                      <ImageModelPicker
                        selectedModel={generationConfig.model}
                        selectedProviderId={generationConfig.providerId}
                        options={imageModelOptions}
                        open={formModelOpen}
                        onOpenChange={(open) => {
                          setFormModelOpen(open);
                          if (open) setHeaderModelOpen(false);
                        }}
                        onSelect={selectImageModelOption}
                        className="image-skill-form-model__picker"
                      />
                    ) : (
                      <div className="image-skill-model-picker__empty">暂无可用生图模型</div>
                    )}
                  </div>
                  <div className="image-skill-specs">
                    <label>
                      <span>比例{generationConfig.aspectRatio === selectedSkill.defaultAspectRatio ? <em>推荐</em> : null}</span>
                      <select value={generationConfig.aspectRatio} onChange={(event) => persistDraft(draft, { aspectRatio: event.target.value as typeof generationConfig.aspectRatio })}>
                        <option value="1:1">1:1</option>
                        <option value="3:4">3:4</option>
                        <option value="4:3">4:3</option>
                        <option value="9:16">9:16</option>
                        <option value="16:9">16:9</option>
                      </select>
                    </label>
                    <label>
                      <span>清晰度{generationConfig.imageSize === selectedSkill.defaultImageSize ? <em>推荐</em> : null}</span>
                      <select value={generationConfig.imageSize} onChange={(event) => persistDraft(draft, { imageSize: event.target.value as typeof generationConfig.imageSize })}>
                        <option value="1K">1K</option>
                        <option value="2K">2K</option>
                        <option value="4K">4K</option>
                      </select>
                    </label>
                    <label>
                      <span>数量</span>
                      <select value={generationConfig.count} onChange={(event) => persistDraft(draft, { count: Number(event.target.value) })}>
                        <option value={1}>1 张</option>
                        <option value={2}>2 张</option>
                        <option value={4}>4 张</option>
                      </select>
                    </label>
                  </div>
                </section>
              ) : null}

              <section className={`image-skill-advanced ${advancedOpen ? 'is-open' : ''}`}>
                <button type="button" onClick={() => setAdvancedOpen((open) => !open)}>
                  <span><SlidersHorizontal size={14} /> 高级设置</span>
                  <span>{activeProvider?.label ?? generationConfig?.providerId ?? '未配置'} · 一致性优先 <ChevronRight size={14} /></span>
                </button>
                {advancedOpen ? (
                  <div>
                    <label><span>执行模型</span><input value={`${activeProvider?.label ?? generationConfig?.providerId ?? '未配置'} / ${generationConfig?.model ?? ''}`} readOnly /></label>
                    <label><span>最终 Prompt 预览</span><textarea value={compiledPrompt} readOnly /></label>
                  </div>
                ) : null}
              </section>
            </div>

            <footer className="image-skill-task-panel__footer">
              <div className={`image-skill-readiness ${canGenerate ? 'is-ready' : 'is-blocked'}`}>
                <span>{canGenerate ? <Check size={13} /> : <Settings2 size={13} />}{canGenerate
                  ? taskInFlight ? '生成进行中，可继续提交' : '生成检查通过'
                  : !providerReady ? '图片服务尚未连接' : '请添加素材或填写画面要求'}</span>
                <small>{queuedTasks.length ? `${queuedTasks.length} 个批次排队 · ${queuedImageCount} 张` : '预计 1–2 分钟'}</small>
              </div>
              <button className="image-skill-generate" data-testid="run-image-skill" type="button" disabled={!canGenerate} onClick={runGeneration}>
                {taskInFlight ? <ListPlus size={18} /> : <WandSparkles size={18} />}
                {taskInFlight ? `追加生成 ${generationConfig?.count ?? 1} 张` : `开始生成 ${generationConfig?.count ?? 1} 张`}
              </button>
            </footer>
          </aside>

          <ImageSkillResultBoard
            node={node}
            running={taskInFlight}
            activeImageCount={activeTask?.count ?? (running ? Math.max(1, generationConfig?.count ?? 1) : 0)}
            queuedTaskCount={queuedTasks.length}
            queuedImageCount={queuedImageCount}
            inputReady={inputReady}
            providerReady={providerReady}
            resultView={resultView}
            selectedHistoryId={selectedHistoryId}
            onResultViewChange={setResultView}
            onSelectHistory={(item) => setSelectedHistoryId(item.id)}
            onSetOutput={onSetHistoryOutput}
            onCreateBranch={onCreateBranchFromHistory}
            onCreateNode={onCreateNodeFromHistory}
            onDownload={(item) => onDownloadImage(item.assetId, `${selectedSkill.title}-${item.id}`)}
            onOpenPreview={(item) => onOpenImagePreview(item.assetId, `${selectedSkill.title} / ${item.model}`)}
            onRetry={runGeneration}
            onOpenSettings={openApiSettings}
          />
        </div>

        {libraryOpen ? (
          <div className="image-skill-library-backdrop" role="presentation" onPointerDown={(event) => { if (event.target === event.currentTarget) setLibraryOpen(false); }}>
            <aside className="image-skill-library" role="dialog" aria-modal="true" aria-labelledby="image-skill-library-title" data-testid="image-skill-library">
              <header>
                <div><strong id="image-skill-library-title">生图技能库</strong><small>{availableSkills.length} 个已发布 Skill</small></div>
                <button type="button" title="关闭" aria-label="关闭技能库" onClick={() => setLibraryOpen(false)}><X size={17} /></button>
              </header>
              <label className="image-skill-library-search">
                <Search size={15} />
                <input value={librarySearch} placeholder="搜索技能名称或用途" onChange={(event) => setLibrarySearch(event.target.value)} />
              </label>
              <div className="image-skill-library-categories" role="tablist" aria-label="技能分类">
                {categoryOptions.map((category) => (
                  <button key={category.id} type="button" className={libraryCategory === category.id ? 'is-active' : ''} onClick={() => setLibraryCategory(category.id)}>{category.label}</button>
                ))}
              </div>
              <div className="image-skill-library-grid">
                {filteredSkills.map((skill) => {
                  const pinned = pinnedSkillIds.includes(skill.id);
                  const pinDisabled = !pinned && pinnedSkillIds.length >= MAX_PINNED_SKILLS;
                  return (
                    <article className={skill.id === selectedSkill.id ? 'is-selected' : ''} key={skill.id}>
                      <button className="image-skill-library-card-main" data-skill-id={skill.id} type="button" onClick={() => { selectSkill(skill); setLibraryOpen(false); }}>
                        <span><ImageSkillIcon skill={skill} size={19} /></span>
                        <div><strong>{skill.title}</strong><small>{skill.description}</small><em>{skill.categoryLabel}{skill.badge ? ` · ${skill.badge}` : ''}</em></div>
                      </button>
                      <button
                        className={`image-skill-library-pin ${pinned ? 'is-pinned' : ''}`}
                        type="button"
                        disabled={pinDisabled}
                        title={pinDisabled ? '最多固定 5 个技能，请先取消一个常用技能' : pinned ? '取消固定' : '固定到常用技能'}
                        aria-label={pinned ? `取消固定 ${skill.title}` : `固定 ${skill.title}`}
                        onClick={() => togglePinnedSkill(skill.id)}
                      >
                        <Pin size={14} fill={pinned ? 'currentColor' : 'none'} />
                      </button>
                    </article>
                  );
                })}
              </div>
              {!filteredSkills.length ? <p className="image-skill-library-empty">没有找到匹配的技能。</p> : null}
              <footer>
                <span>最多固定 {MAX_PINNED_SKILLS} 个常用技能</span>
                <button type="button" onClick={() => updatePinnedSkills([...DEFAULT_PINNED_IMAGE_SKILL_IDS])}>
                  <RotateCcw size={13} /> 恢复默认
                </button>
              </footer>
            </aside>
          </div>
        ) : null}

        {historyOpen ? (
          <ImageSkillHistoryDrawer
            history={node.generationHistory ?? []}
            currentOutputAssetId={node.outputAssetIds?.[0]}
            onClose={() => setHistoryOpen(false)}
            onSelect={(item) => {
              setSelectedHistoryId(item.id);
              setResultView('grid');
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
