import {
  AlertTriangle,
  Check,
  ChevronDown,
  Copy,
  Download,
  Image as ImageIcon,
  Layers3,
  ListChecks,
  LoaderCircle,
  Maximize2,
  Pencil,
  RefreshCw,
  SlidersHorizontal,
  Timer,
  Trash2,
  WandSparkles,
  X,
} from 'lucide-react';
import { useEffect, useId, useState, type CSSProperties, type ReactNode } from 'react';
import type { ImageSkillDefinition } from '../../../canvas/imageSkills/imageSkillRegistry';
import { MAX_IMAGE_SKILL_PLAN_COUNT } from '../../../canvas/imageSkills/imageSkillOutputSpec';
import { imageSkillFreePromptTitle } from '../../../canvas/imageSkills/imageSkillPromptVariants';
import type {
  CanvasGenerationHistoryItem,
  CanvasImageSkillPromptStatus,
  CanvasImageSkillPromptVariant,
} from '../../../types';
import { CanvasAssetPreview } from '../nodes/image-preview/CanvasAssetPreview';
import { IMAGE_SKILL_GENERATION_CONCURRENCY_OPTIONS } from './imageSkillGenerationConcurrency';
import type { ImageSkillPlanMode } from './ImageSkillPromptComposer';

interface ImageSkillPlanBoardProps {
  skill: ImageSkillDefinition;
  freeGeneration?: boolean;
  variants: CanvasImageSkillPromptVariant[];
  clarificationInProgress?: boolean;
  previewAssetIds?: string[];
  previewAspectRatio?: string;
  promptStatus: 'idle' | 'running' | 'success' | 'error';
  promptError?: string;
  promptProviderLabel: string;
  generationSettings?: ReactNode;
  generationSettingsOpen: boolean;
  generationSettingsAnchor?: {
    left: number;
    top: number;
    width: number;
    placement?: 'above' | 'below';
  };
  generationSettingsSummary?: string;
  imageGenerationLabel: string;
  generationSummary?: string;
  outputMode: 'alternatives' | 'sequence';
  outputUnitLabel: string;
  expectedPlanCount: number;
  expectedImagesPerPlan: number;
  selectedPlanCount: number;
  planMode: ImageSkillPlanMode;
  supportsBatchPlans: boolean;
  allPlansRequired: boolean;
  generatingImages: boolean;
  canGenerateImages: boolean;
  canRegenerateImages: boolean;
  generationConcurrency: number;
  variantStatusById?: Record<string, CanvasImageSkillPromptStatus>;
  variantGenerationTimingById?: Record<string, ImageSkillPlanGenerationTiming>;
  variantErrorById?: Record<string, string>;
  resultItems?: CanvasGenerationHistoryItem[];
  currentOutputAssetId?: string;
  onToggleVariant: (id: string) => void;
  onPlanModeChange: (mode: ImageSkillPlanMode) => void;
  onSelectAllVariants: () => void;
  onGenerationSettingsOpenChange: (open: boolean) => void;
  onGenerateImages: () => void;
  onStopGeneration: () => void;
  onRefreshPlans: () => void;
  onClearPlans: () => void;
  onRetryFailed: () => void;
  onSelectResult: (item: CanvasGenerationHistoryItem) => void;
  onSetOutput: (item: CanvasGenerationHistoryItem) => void;
  onOpenImageEdit?: (item: CanvasGenerationHistoryItem) => void;
  onDownloadResult: (item: CanvasGenerationHistoryItem) => void;
  onOpenResult: (item: CanvasGenerationHistoryItem) => void;
  onGenerationConcurrencyChange: (value: number) => void;
  onUpdateVariant: (id: string, patch: Partial<CanvasImageSkillPromptVariant>) => void;
  onRegenerateVariant: (id: string, patch: Partial<CanvasImageSkillPromptVariant>) => void;
  onDeleteVariant: (id: string) => void;
  onDuplicateVariant: (id: string) => void;
}

function planStatusLabel(status?: CanvasImageSkillPromptStatus) {
  if (status === 'running') return '\u751f\u6210\u4e2d';
  if (status === 'success') return '\u5df2\u5b8c\u6210';
  if (status === 'error') return '\u5931\u8d25';
  if (status === 'cancelled') return '\u5df2\u505c\u6b62';
  if (status === 'queued') return '\u6392\u961f\u4e2d';
  return undefined;
}

export function canRegenerateImageSkillPlan(
  canGenerateImages: boolean,
  status?: CanvasImageSkillPromptStatus,
) {
  return canGenerateImages && status !== 'running' && status !== 'queued';
}

export interface ImageSkillPlanGenerationTiming {
  startedAt?: string;
  endedAt?: string;
  durationMs?: number;
}

export function shouldShowImageSkillPlanRegenerateAction(
  primaryVariantCard: boolean,
  status?: CanvasImageSkillPromptStatus,
) {
  return primaryVariantCard || status === 'error' || status === 'cancelled';
}

function cssAspectRatio(value?: string) {
  const [width, height] = (value ?? '').split(':').map(Number);
  return width > 0 && height > 0 ? `${width} / ${height}` : '4 / 3';
}

export function formatImageSkillGenerationDuration(item?: ImageSkillPlanGenerationTiming) {
  if (!item) return undefined;
  const durationMs = Number.isFinite(item.durationMs) && (item.durationMs ?? 0) >= 0
    ? item.durationMs
    : item.startedAt && item.endedAt
      ? Date.parse(item.endedAt) - Date.parse(item.startedAt)
      : undefined;
  if (!Number.isFinite(durationMs) || durationMs === undefined || durationMs < 0) {
    return undefined;
  }

  const seconds = Math.round(durationMs / 100) / 10;
  if (seconds < 60) {
    return `${Number.isInteger(seconds) ? seconds : seconds.toFixed(1)} 秒`;
  }

  const wholeSeconds = Math.round(seconds);
  const minutes = Math.floor(wholeSeconds / 60);
  return `${minutes} 分 ${wholeSeconds % 60} 秒`;
}

export interface ImageSkillPlanDisplayCard {
  variant: CanvasImageSkillPromptVariant;
  variantIndex: number;
  resultItem?: CanvasGenerationHistoryItem;
  resultIndex: number;
  resultSlotCount: number;
  hasResultSiblings: boolean;
  versionIndex: number;
  versionCount: number;
  versionResultIndex: number;
  versionResultCount: number;
  isPendingVersion: boolean;
}

function resultBatchesForVariant(items: CanvasGenerationHistoryItem[]) {
  const batches = new Map<string, CanvasGenerationHistoryItem[]>();
  items
    .filter((item) => item.status === 'success' && item.assetId)
    .forEach((item) => {
      const key = item.batchId?.trim() || `legacy-${item.id}`;
      const current = batches.get(key) ?? [];
      current.push(item);
      batches.set(key, current);
    });

  return Array.from(batches.values())
    .map((itemsInBatch) => itemsInBatch.slice().sort((left, right) => (
      Date.parse(left.createdAt) - Date.parse(right.createdAt)
    )))
    .sort((left, right) => (
      Date.parse(right[0]?.createdAt ?? '') - Date.parse(left[0]?.createdAt ?? '')
    ));
}

export function imageSkillPlanDisplayCards(
  variants: CanvasImageSkillPromptVariant[],
  resultItems: CanvasGenerationHistoryItem[],
  expectedImagesPerPlan: number,
  variantStatusById: Record<string, CanvasImageSkillPromptStatus> = {},
) {
  const historyByVariantId = new Map<string, CanvasGenerationHistoryItem[]>();
  resultItems.forEach((item) => {
    if (!item.promptVariantId) return;
    const existing = historyByVariantId.get(item.promptVariantId) ?? [];
    existing.push(item);
    historyByVariantId.set(item.promptVariantId, existing);
  });

  return variants.flatMap<ImageSkillPlanDisplayCard>((variant, variantIndex) => {
    const resultBatches = resultBatchesForVariant(historyByVariantId.get(variant.id) ?? []);
    const results = resultBatches.flatMap((batch) => batch.slice(0, Math.max(1, expectedImagesPerPlan)));
    const status = variantStatusById[variant.id];
    const taskInFlight = status === 'queued' || status === 'running';
    const pendingVersionSlots = taskInFlight
      ? Math.max(1, expectedImagesPerPlan)
      : 0;
    const failedVersionSlots = status === 'error' || status === 'cancelled' ? 1 : 0;
    const resultSlotCount = results.length || pendingVersionSlots || failedVersionSlots
      ? Math.max(results.length + pendingVersionSlots + failedVersionSlots, Math.max(1, expectedImagesPerPlan))
      : 1;
    const versionCount = resultBatches.length + (pendingVersionSlots ? 1 : 0);
    const versionMetaByItemId = new Map(
      resultBatches.flatMap((batch, versionIndex) => batch.map((item, versionResultIndex) => [
        item.id,
        { versionIndex, versionResultIndex, versionResultCount: batch.length },
      ] as const)),
    );
    return Array.from({ length: resultSlotCount }, (_, resultIndex) => ({
      variant,
      variantIndex,
      resultItem: results[resultIndex],
      resultIndex,
      resultSlotCount,
      hasResultSiblings: results.length > 0,
      versionIndex: results[resultIndex]
        ? versionMetaByItemId.get(results[resultIndex].id)?.versionIndex ?? 0
        : resultBatches.length,
      versionCount,
      versionResultIndex: results[resultIndex]
        ? versionMetaByItemId.get(results[resultIndex].id)?.versionResultIndex ?? 0
        : 0,
      versionResultCount: results[resultIndex]
        ? versionMetaByItemId.get(results[resultIndex].id)?.versionResultCount ?? 1
        : pendingVersionSlots,
      isPendingVersion: resultIndex >= results.length && pendingVersionSlots > 0,
    }));
  });
}

export function imageSkillPlanVariantTitle(
  variant: CanvasImageSkillPromptVariant,
  variantIndex: number,
  freeGeneration: boolean,
) {
  if (!freeGeneration || !/^\u4efb\u52a1\s*\d+$/i.test(variant.title.trim())) return variant.title;
  return imageSkillFreePromptTitle(variant.prompt, variantIndex);
}

export function imageSkillPlanEmptyStateCopy(
  promptStatus: ImageSkillPlanBoardProps['promptStatus'],
  clarificationInProgress: boolean,
  expectedPlanCount: number,
  outputUnitLabel: string,
) {
  if (promptStatus === 'running' && clarificationInProgress) {
    return {
      title: '正在重新识别并准备确认问题',
      description: '识别完成后，请先在左侧回答当前 Skill 要求的问题；确认完成前不会整理方案或开始生图。',
    };
  }
  if (promptStatus === 'running') {
    return {
      title: `正在整理 ${expectedPlanCount}${outputUnitLabel}方案`,
      description: '方案完成后会显示在右侧，可直接选择生成。',
    };
  }
  return {
    title: '方案会显示在这里',
    description: '在左侧上传素材并与 AI 助手对话，信息完整后会自动生成方案。',
  };
}

export function ImageSkillPlanBoard({
  skill,
  freeGeneration = false,
  variants,
  clarificationInProgress = false,
  previewAssetIds,
  previewAspectRatio,
  promptStatus,
  promptError,
  promptProviderLabel,
  generationSettings,
  generationSettingsOpen,
  generationSettingsAnchor,
  generationSettingsSummary,
  imageGenerationLabel,
  generationSummary,
  outputMode,
  outputUnitLabel,
  expectedPlanCount,
  expectedImagesPerPlan,
  selectedPlanCount,
  planMode,
  supportsBatchPlans,
  allPlansRequired,
  generatingImages,
  canGenerateImages,
  canRegenerateImages,
  generationConcurrency,
  variantStatusById,
  variantGenerationTimingById,
  variantErrorById,
  resultItems,
  currentOutputAssetId,
  onToggleVariant,
  onPlanModeChange,
  onSelectAllVariants,
  onGenerationSettingsOpenChange,
  onGenerateImages,
  onStopGeneration,
  onRefreshPlans,
  onClearPlans,
  onRetryFailed,
  onSelectResult,
  onSetOutput,
  onOpenImageEdit,
  onDownloadResult,
  onOpenResult,
  onGenerationConcurrencyChange,
  onUpdateVariant,
  onRegenerateVariant,
  onDeleteVariant,
  onDuplicateVariant,
}: ImageSkillPlanBoardProps) {
  const concurrencyGroupName = useId();
  const concurrencyLabelId = useId();
  const [editingVariant, setEditingVariant] = useState<{
    id: string;
    title: string;
    description: string;
    prompt: string;
  }>();

  function focusModelTrigger() {
    window.requestAnimationFrame(() => {
      document.getElementById('image-skill-vision-model-trigger')?.focus();
    });
  }

  function closeGenerationSettings() {
    onGenerationSettingsOpenChange(false);
    focusModelTrigger();
  }

  useEffect(() => {
    if (!generationSettingsOpen) return undefined;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopImmediatePropagation();
      onGenerationSettingsOpenChange(false);
      focusModelTrigger();
    };
    document.addEventListener('keydown', handleKeyDown, true);
    window.requestAnimationFrame(() => document.querySelector<HTMLButtonElement>('.image-skill-generation-sheet__close')?.focus());
    return () => document.removeEventListener('keydown', handleKeyDown, true);
  }, [generationSettingsOpen, onGenerationSettingsOpenChange]);
  useEffect(() => {
    if (!editingVariant) return undefined;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopImmediatePropagation();
      setEditingVariant(undefined);
    };
    document.addEventListener('keydown', handleKeyDown, true);
    return () => document.removeEventListener('keydown', handleKeyDown, true);
  }, [editingVariant]);
  const hasVariants = variants.some((variant) => variant.prompt.trim());
  const promptOnly = skill.defaultOutput === 'none';
  const batchMode = planMode === 'batch' || allPlansRequired;
  const sequenceOutput = outputMode === 'sequence';
  const displayCards = imageSkillPlanDisplayCards(
    variants,
    resultItems ?? [],
    sequenceOutput ? 1 : expectedImagesPerPlan,
    variantStatusById,
  );
  const resultVariantIds = new Set(displayCards.flatMap((card) => (
    card.resultItem ? [card.variant.id] : []
  )));
  const completedPlanCount = resultVariantIds.size;
  const completedImageCount = displayCards.filter((card) => Boolean(card.resultItem)).length;
  const hasExistingResults = (resultItems ?? []).some((item) => item.status === 'success' && Boolean(item.assetId));
  const failedPlanCount = variants.filter((variant) => variantStatusById?.[variant.id] === 'error').length;
  const runningPlanCount = variants.filter((variant) => (
    variantStatusById?.[variant.id] === 'running' || variantStatusById?.[variant.id] === 'queued'
  )).length;
  const editingVariantStatus = editingVariant
    ? variantStatusById?.[editingVariant.id]
    : undefined;
  const primaryLabel = generatingImages
    ? '\u6b63\u5728\u52a0\u5165\u751f\u6210\u961f\u5217'
    : selectedPlanCount > 0
      ? hasExistingResults ? '\u751f\u6210\u65b0\u7248\u672c \u00b7 ' + imageGenerationLabel : imageGenerationLabel
      : '\u8bf7\u5148\u9009\u62e9\u65b9\u6848';
  const emptyStateCopy = imageSkillPlanEmptyStateCopy(
    promptStatus,
    clarificationInProgress,
    expectedPlanCount,
    outputUnitLabel,
  );

  return (
    <section
      className="image-skill-plan-board"
      aria-label={freeGeneration ? '\u81ea\u7531\u4efb\u52a1' : sequenceOutput ? '\u9875\u9762\u65b9\u6848' : 'Skill \u65b9\u6848'}
    >
      <header className="image-skill-plan-board__header">
        <div>
          <strong>{freeGeneration ? '\u81ea\u7531\u4efb\u52a1' : sequenceOutput ? '\u9875\u9762\u65b9\u6848' : 'Skill \u65b9\u6848'}</strong>
          <span>{hasVariants
            ? freeGeneration
              ? '\u5171 ' + variants.length + '\u7ec4\u4efb\u52a1'
                + ' \u00b7 \u5df2\u5b8c\u6210 ' + completedPlanCount
                + (runningPlanCount ? ' \u00b7 \u8fdb\u884c\u4e2d ' + runningPlanCount : '')
                + (failedPlanCount ? ' \u00b7 \u5931\u8d25 ' + failedPlanCount : '')
              : sequenceOutput
              ? '\u5171 ' + expectedPlanCount + outputUnitLabel
                + ' \u00b7 \u5df2\u5b8c\u6210 ' + completedPlanCount
                + (runningPlanCount ? ' \u00b7 \u8fdb\u884c\u4e2d ' + runningPlanCount : '')
                + (failedPlanCount ? ' \u00b7 \u5931\u8d25 ' + failedPlanCount : '')
              : variants.length + ' \u4e2a\u65b9\u5411'
                + (completedImageCount
                  ? ' \u00b7 \u5df2\u751f\u6210 ' + completedImageCount + ' \u5f20'
                  : '\u5df2\u51c6\u5907')
            : '\u7b49\u5f85 AI \u6574\u7406'}</span>
        </div>
        <div>
          {failedPlanCount ? (
            <button
              type="button"
              className="image-skill-plan-board__retry-failed"
              onClick={onRetryFailed}
            >
              <RefreshCw size={14} />
              {'\u91cd\u8bd5\u5931\u8d25 ' + failedPlanCount + outputUnitLabel}
            </button>
          ) : null}
          {hasVariants && supportsBatchPlans && !allPlansRequired ? (
            <button type="button" onClick={onSelectAllVariants}>
              <ListChecks size={14} /> {'\u5168\u9009'}
            </button>
          ) : null}
          <button
            type="button"
            className="image-skill-plan-board__clear"
            disabled={!hasVariants || promptStatus === 'running'}
            onClick={onClearPlans}
          >
            <Trash2 size={14} />
            {'\u6e05\u7a7a\u65b9\u6848'}
          </button>
          <button
            type="button"
            disabled={promptStatus === 'running'}
            aria-busy={promptStatus === 'running'}
            title={promptStatus === 'running'
              ? '\u6b63\u5728\u57fa\u4e8e\u5df2\u786e\u8ba4\u4fe1\u606f\u91cd\u65b0\u6574\u7406\u65b9\u6848'
              : '\u57fa\u4e8e\u5df2\u786e\u8ba4\u4fe1\u606f\u91cd\u65b0\u6574\u7406\u65b9\u6848'}
            onClick={onRefreshPlans}
          >
            <RefreshCw size={14} className={promptStatus === 'running' ? 'is-spinning' : ''} />
            {promptStatus === 'running' ? '\u6574\u7406\u4e2d\u2026' : '\u91cd\u65b0\u6574\u7406'}
          </button>
        </div>
      </header>

      <div className="image-skill-plan-board__content">
        {hasVariants ? (
          <div className="image-skill-plan-board__grid">
            {displayCards.map(({
              variant,
              variantIndex,
              resultItem,
              resultIndex,
              resultSlotCount,
              hasResultSiblings,
              versionIndex,
              versionCount,
              versionResultIndex,
              versionResultCount,
              isPendingVersion,
            }) => {
              const variantStatus = variantStatusById?.[variant.id];
              const status = resultItem
                ? 'success'
                : isPendingVersion
                  ? variantStatus ?? (generatingImages && variant.selected ? 'queued' : undefined)
                  : variantStatus === 'error' || variantStatus === 'cancelled'
                    ? variantStatus
                    : undefined;
              const fallbackPreviewAssetId = previewAssetIds?.length
                ? previewAssetIds[variantIndex % previewAssetIds.length]
                : undefined;
              const previewAssetId = resultItem?.assetId ?? fallbackPreviewAssetId;
              const primaryVariantCard = resultIndex === 0;
              const canRecoverCard = status === 'error' || status === 'cancelled';
              const generationDuration = formatImageSkillGenerationDuration(
                resultItem ?? (canRecoverCard ? variantGenerationTimingById?.[variant.id] : undefined),
              );
              const displayVariantTitle = imageSkillPlanVariantTitle(variant, variantIndex, freeGeneration);
              const regenerateLabel = canRecoverCard || !hasResultSiblings
                ? '\u91cd\u65b0\u751f\u6210'
                : '\u751f\u6210\u65b0\u7248\u672c';
              const resultTitle = versionCount > 1
                ? `${displayVariantTitle} · \u7248\u672c ${versionIndex + 1}${versionResultCount > 1 ? ` · \u7ed3\u679c ${versionResultIndex + 1}` : ''}`
                : resultSlotCount > 1
                  ? `${displayVariantTitle} · \u7ed3\u679c ${resultIndex + 1}`
                : displayVariantTitle;
              return (
                <article className={[
                  'image-skill-plan-card',
                  variant.selected ? 'is-selected' : '',
                  resultItem ? 'has-result' : '',
                  status ? `is-${status}` : '',
                ].filter(Boolean).join(' ')} key={resultItem?.id ?? `${variant.id}:slot:${resultIndex}`}>
                  <header className="image-skill-plan-card__meta">
                    {primaryVariantCard ? <button
                      type="button"
                      className={variant.selected ? 'is-selected' : ''}
                      aria-label={(variant.selected ? 'Deselect ' : 'Select ') + displayVariantTitle}
                      aria-pressed={variant.selected}
                      aria-disabled={allPlansRequired}
                      onClick={() => onToggleVariant(variant.id)}
                    >
                    <span className="image-skill-plan-list__check">
                      {variant.selected ? <Check size={14} /> : null}
                    </span>
                    </button> : <span className="image-skill-plan-list__check" aria-hidden="true">{variant.selected ? <Check size={14} /> : null}</span>}
                    <span className="image-skill-plan-card__index">{String(variantIndex + 1).padStart(2, '0')}</span>
                    <span className="image-skill-plan-list__copy">
                      <strong>{resultTitle}</strong>
                    </span>
                    {planStatusLabel(status) ? <em className={'is-' + status}>{planStatusLabel(status)}</em> : null}
                    {generationDuration ? (
                      <span
                        className="image-skill-plan-card__duration"
                        title={`本批出图耗时 ${generationDuration}`}
                        aria-label={`本批出图耗时 ${generationDuration}`}
                      >
                        <Timer size={12} aria-hidden="true" />
                        本批 {generationDuration}
                      </span>
                    ) : null}
                  </header>

                  <button
                    type="button"
                    className="image-skill-plan-card__preview"
                    style={{
                      '--image-skill-preview-ratio': cssAspectRatio(previewAspectRatio || skill.defaultAspectRatio),
                    } as CSSProperties}
                    disabled={!resultItem}
                    aria-label={resultItem ? 'View ' + resultTitle + ' full image' : resultTitle + ' is waiting to generate'}
                    onClick={() => {
                      if (!resultItem) return;
                      onSelectResult(resultItem);
                      onOpenResult(resultItem);
                    }}
                  >
                    {previewAssetId ? (
                      <CanvasAssetPreview
                        assetId={previewAssetId}
                        alt={resultTitle}
                        imageStyle={{ width: '100%', height: '100%', objectFit: 'contain' }}
                      />
                    ) : (
                      <span><ImageIcon size={24} /></span>
                    )}
                    {resultItem ? (
                      <span className="image-skill-plan-card__open-result" aria-hidden="true"><Maximize2 size={16} /></span>
                    ) : null}
                    {status === 'running' || status === 'queued' ? (
                      <div className="image-skill-plan-card__state is-progress" role="status">
                        <LoaderCircle className="is-spinning" size={20} />
                        <strong>{status === 'running' ? '\u6b63\u5728\u751f\u6210' : '\u7b49\u5f85\u751f\u6210'}</strong>
                      </div>
                    ) : status === 'error' ? (
                      <div className="image-skill-plan-card__state is-error" role="alert">
                        <AlertTriangle size={20} />
                        <strong>{'\u751f\u6210\u5931\u8d25'}</strong>
                        <small>{variantErrorById?.[variant.id] ?? '\u56fe\u7247\u670d\u52a1\u672a\u5b8c\u6210\u672c\u9875\u4efb\u52a1'}</small>
                      </div>
                    ) : null}
                    <span className="image-skill-plan-card__preview-note" aria-hidden="true">
                      {resultItem ? '\u70b9\u51fb\u67e5\u770b\u5927\u56fe' : (previewAspectRatio || skill.defaultAspectRatio)}
                    </span>
                  </button>

                  <div className="image-skill-plan-card__actions">
                    {primaryVariantCard ? <button
                      type="button"
                      className="is-primary"
                      onClick={() => setEditingVariant({
                        id: variant.id,
                        title: displayVariantTitle,
                        description: variant.description ?? '',
                        prompt: variant.prompt,
                      })}
                    >
                      <Pencil size={15} /> {sequenceOutput ? '\u7f16\u8f91\u9875\u9762' : '\u7f16\u8f91\u65b9\u6848'}
                    </button> : null}
                    {shouldShowImageSkillPlanRegenerateAction(primaryVariantCard, status) ? (
                      <button
                        type="button"
                        className={'is-regenerate ' + (canRecoverCard ? 'is-retry' : '')}
                        disabled={!canRegenerateImageSkillPlan(canRegenerateImages, status)}
                        aria-label={regenerateLabel + ' ' + displayVariantTitle}
                        title={status === 'running' || status === 'queued'
                          ? '\u8be5\u4efb\u52a1\u5df2\u5728\u751f\u6210\u961f\u5217\u4e2d'
                          : !canRegenerateImages
                            ? '\u8bf7\u5148\u7b49\u5f85\u5f53\u524d\u751f\u6210\u7ed3\u675f\uff0c\u518d\u91cd\u65b0\u751f\u6210\u8fd9\u4e00\u9879'
                          : canRecoverCard
                            ? '\u4ec5\u91cd\u8bd5\u5f53\u524d\u5931\u8d25\u4efb\u52a1\uff0c\u5df2\u5b8c\u6210\u56fe\u7247\u4f1a\u4fdd\u7559'
                          : hasResultSiblings
                            ? '\u5c06\u57fa\u4e8e\u5f53\u524d\u65b9\u6848\u751f\u6210\u65b0\u7248\u672c\uff0c\u5df2\u6709\u56fe\u7247\u4f1a\u4fdd\u7559'
                            : '\u4ec5\u91cd\u65b0\u751f\u6210\u5f53\u524d\u4efb\u52a1\uff0c\u4e0d\u4f1a\u505c\u6b62\u5176\u4ed6\u4efb\u52a1'}
                        onClick={() => onRegenerateVariant(variant.id, {})}
                      >
                        <RefreshCw
                          className={status === 'running' || status === 'queued' ? 'is-spinning' : undefined}
                          size={14}
                        />
                        {status === 'running'
                          ? '\u751f\u6210\u4e2d'
                          : status === 'queued'
                            ? '\u5df2\u6392\u961f'
                            : regenerateLabel}
                      </button>
                    ) : null}
                    {resultItem ? (
                      <>
                        <button
                          type="button"
                          className={'is-output ' + (resultItem.assetId === currentOutputAssetId ? 'is-adopted' : '')}
                          title={resultItem.assetId === currentOutputAssetId ? '\u5f53\u524d\u8f93\u51fa' : '\u8bbe\u4e3a\u5f53\u524d\u8f93\u51fa'}
                          onClick={() => onSetOutput(resultItem)}
                        >
                          <Check size={14} /> {resultItem.assetId === currentOutputAssetId ? '\u5df2\u91c7\u7528' : '\u91c7\u7528'}
                        </button>
                        {onOpenImageEdit && (
                          <button
                            type="button"
                            title="打开图片编辑器"
                            onClick={() => onOpenImageEdit(resultItem)}
                          >
                            <SlidersHorizontal size={14} /> 图片编辑
                          </button>
                        )}
                        <button
                          type="button"
                          className="is-icon"
                          aria-label={'\u4e0b\u8f7d ' + resultTitle}
                          title={'\u4e0b\u8f7d'}
                          onClick={() => onDownloadResult(resultItem)}
                        >
                          <Download size={15} />
                        </button>
                      </>
                    ) : null}
                    {primaryVariantCard && !allPlansRequired ? (
                      <>
                        <button type="button" disabled={variants.length >= MAX_IMAGE_SKILL_PLAN_COUNT} onClick={() => onDuplicateVariant(variant.id)}>
                          <Copy size={14} /> {'\u590d\u5236'}
                        </button>
                        <button
                          type="button"
                          className="is-danger is-icon"
                          aria-label={sequenceOutput ? '\u5220\u9664\u5f53\u524d\u9875\u9762' : '\u5220\u9664\u5f53\u524d\u65b9\u6848'}
                          title={sequenceOutput ? '\u5220\u9664\u5f53\u524d\u9875\u9762' : '\u5220\u9664\u5f53\u524d\u65b9\u6848'}
                          disabled={variants.length <= 1}
                          onClick={() => onDeleteVariant(variant.id)}
                        >
                          <Trash2 size={15} />
                        </button>
                      </>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="image-skill-plan-board__empty">
            {promptStatus === 'running' ? <RefreshCw className="is-spinning" size={24} /> : <WandSparkles size={24} />}
            <strong>{emptyStateCopy.title}</strong>
            <p>{emptyStateCopy.description}</p>
            <small>{promptProviderLabel}</small>
          </div>
        )}
        {promptError ? <p className="image-skill-prompt-error" role="status">{promptError}</p> : null}
      </div>

      <footer className="image-skill-plan-board__footer">
        {hasVariants && supportsBatchPlans ? (
          <div className="image-skill-plan-board__selection">
            <div><Layers3 size={15} /><span>{sequenceOutput
              ? '\u5df2\u9009\u62e9 ' + selectedPlanCount + outputUnitLabel
              : '\u5df2\u9009\u62e9 ' + selectedPlanCount + ' \u4e2a\u65b9\u6848'}</span></div>
            <div
              className="image-skill-plan-board__concurrency"
              role="radiogroup"
              aria-labelledby={concurrencyLabelId}
            >
              <span id={concurrencyLabelId}>{'\u5e76\u53d1\u6570'}</span>
              <div className="image-skill-plan-board__concurrency-options">
                {IMAGE_SKILL_GENERATION_CONCURRENCY_OPTIONS.map((count) => (
                  <label key={count}>
                    <input
                      type="radio"
                      name={concurrencyGroupName}
                      value={count}
                      checked={generationConcurrency === count}
                      aria-label={`${'\u5e76\u53d1\u6570'} ${count}`}
                      onChange={() => onGenerationConcurrencyChange(count)}
                    />
                    <span>{count}</span>
                  </label>
                ))}
              </div>
            </div>
            {!allPlansRequired ? (
              <button type="button" className={batchMode ? 'is-active' : ''} aria-pressed={batchMode} onClick={() => onPlanModeChange(batchMode ? 'single' : 'batch')}>
                <ListChecks size={14} /> {batchMode ? '\u591a\u9009\u5df2\u5f00\u542f' : '\u5f00\u542f\u591a\u9009'}
              </button>
            ) : null}
          </div>
        ) : null}

        {generationSettings ? (
          <div className="image-skill-generation-dock">
            {generationSettingsOpen ? (
              <>
              <button
                type="button"
                className="image-skill-generation-sheet__scrim"
                aria-label={'\u5173\u95ed\u751f\u6210\u8bbe\u7f6e'}
                onClick={closeGenerationSettings}
              />
              <div
                id="image-skill-generation-settings-sheet"
                className={`image-skill-generation-sheet${generationSettingsAnchor ? ' is-anchored' : ''}${generationSettingsAnchor?.placement === 'above' ? ' is-above-anchor' : ''}`}
                role="dialog"
                aria-modal="false"
                aria-label={'\u751f\u6210\u8bbe\u7f6e'}
                style={generationSettingsAnchor ? {
                  '--image-skill-settings-left': `${generationSettingsAnchor.left}px`,
                  '--image-skill-settings-top': `${generationSettingsAnchor.top}px`,
                  '--image-skill-settings-width': `${generationSettingsAnchor.width}px`,
                } as CSSProperties : undefined}
              >
                <header>
                  <div><strong>{'\u751f\u6210\u8bbe\u7f6e'}</strong><small>{'\u53c2\u6570\u4f1a\u81ea\u52a8\u4fdd\u5b58\u5230\u5f53\u524d\u9879\u76ee'}</small></div>
                  <button type="button" className="image-skill-generation-sheet__close" aria-label={'\u5173\u95ed\u751f\u6210\u8bbe\u7f6e'} onClick={closeGenerationSettings}><X size={15} /></button>
                </header>
                {generationSettings}
              </div>
              </>
            ) : null}
            <button type="button" className="image-skill-generation-dock__toggle" aria-expanded={generationSettingsOpen} onClick={() => onGenerationSettingsOpenChange(!generationSettingsOpen)}>
              <SlidersHorizontal size={14} />
              <span><strong>{'\u751f\u6210\u8bbe\u7f6e'}</strong><small>{generationSettingsSummary}</small></span>
              <ChevronDown size={14} />
            </button>
          </div>
        ) : null}

        <button
          type="button"
          className={'image-skill-generate image-skill-generate--operations ' + (generatingImages ? 'is-stop' : '')}
          data-testid="run-image-skill"
          disabled={!generatingImages && (promptOnly || !canGenerateImages)}
          title={hasExistingResults && !generatingImages
            ? '\u5c06\u6309\u5f53\u524d\u65b9\u6848\u548c\u65b0\u53c2\u6570\u751f\u6210\u65b0\u7248\u672c\uff0c\u5df2\u6709\u56fe\u7247\u4f1a\u4fdd\u7559'
            : undefined}
          onClick={generatingImages ? onStopGeneration : onGenerateImages}
        >
          {generatingImages ? <RefreshCw className="is-spinning" size={17} /> : <WandSparkles size={18} />}
          {generatingImages ? '\u505c\u6b62\u5f53\u524d\u751f\u6210' : primaryLabel}
        </button>
        <small>
          {generationSummary ?? '\u65b9\u6848\u548c\u7ed3\u679c\u4f1a\u81ea\u52a8\u4fdd\u5b58\u5230\u5f53\u524d\u9879\u76ee'}
          {hasExistingResults ? ' · \u5df2\u6709\u56fe\u7247\u4f1a\u4fdd\u7559' : ''}
        </small>
      </footer>

      {editingVariant ? (
        <>
          <button
            type="button"
            className="image-skill-plan-editor__scrim"
            aria-label={'\u5173\u95ed\u9875\u9762\u7f16\u8f91'}
            onClick={() => setEditingVariant(undefined)}
          />
          <aside className="image-skill-plan-editor" role="dialog" aria-modal="true" aria-label={sequenceOutput ? '\u7f16\u8f91\u9875\u9762' : '\u7f16\u8f91\u65b9\u6848'}>
            <header>
              <div>
                <strong>{sequenceOutput ? '\u7f16\u8f91\u9875\u9762' : '\u7f16\u8f91\u65b9\u6848'}</strong>
                <small>{'\u4fee\u6539\u540e\u4f1a\u4fdd\u5b58\u5230\u5f53\u524d\u9879\u76ee'}</small>
              </div>
              <button type="button" aria-label={'\u5173\u95ed'} onClick={() => setEditingVariant(undefined)}><X size={18} /></button>
            </header>
            <div className="image-skill-plan-editor__body">
              <label>
                <span>{sequenceOutput ? '\u9875\u9762\u540d\u79f0' : '\u65b9\u6848\u540d\u79f0'}</span>
                <input
                  autoFocus
                  value={editingVariant.title}
                  onChange={(event) => setEditingVariant({ ...editingVariant, title: event.target.value })}
                />
              </label>
              <label>
                <span>{sequenceOutput ? '\u9875\u9762\u8bf4\u660e' : '\u65b9\u6848\u8bf4\u660e'}</span>
                <textarea
                  rows={4}
                  value={editingVariant.description}
                  onChange={(event) => setEditingVariant({ ...editingVariant, description: event.target.value })}
                />
              </label>
              <label>
                <span>{sequenceOutput ? '\u672c\u5c4f\u5b8c\u6574\u63d0\u793a\u8bcd' : '\u5b8c\u6574\u751f\u56fe\u63d0\u793a\u8bcd'}</span>
                <textarea
                  rows={10}
                  value={editingVariant.prompt}
                  onChange={(event) => setEditingVariant({ ...editingVariant, prompt: event.target.value })}
                />
                <small>{'\u8fd9\u91cc\u4fdd\u5b58\u7684\u5b8c\u6574\u63d0\u793a\u8bcd\u662f\u672c\u9875\u751f\u56fe\u7684\u4e3b\u6267\u884c\u5185\u5bb9\uff0c\u5546\u54c1\u4e3b\u4f53\u4e00\u81f4\u6027\u7ea6\u675f\u4f1a\u5728\u540e\u53f0\u81ea\u52a8\u8ffd\u52a0\u3002'}</small>
              </label>
            </div>
            <footer>
              <button type="button" onClick={() => setEditingVariant(undefined)}>{'\u53d6\u6d88'}</button>
              <button
                type="button"
                disabled={!editingVariant.title.trim() || !editingVariant.prompt.trim()}
                onClick={() => {
                  onUpdateVariant(editingVariant.id, {
                    title: editingVariant.title.trim(),
                    description: editingVariant.description.trim(),
                    prompt: editingVariant.prompt.trim(),
                  });
                  setEditingVariant(undefined);
                }}
              >
                {'\u4fdd\u5b58\u4fee\u6539'}
              </button>
              <button
                type="button"
                className="is-primary"
                disabled={!canRegenerateImageSkillPlan(canRegenerateImages, editingVariantStatus)
                  || !editingVariant.title.trim()
                  || !editingVariant.prompt.trim()}
                onClick={() => {
                  onRegenerateVariant(editingVariant.id, {
                    title: editingVariant.title.trim(),
                    description: editingVariant.description.trim(),
                    prompt: editingVariant.prompt.trim(),
                  });
                  setEditingVariant(undefined);
                }}
              >
                <WandSparkles size={16} /> {'\u4fdd\u5b58\u5e76\u91cd\u65b0\u751f\u6210'}
              </button>
            </footer>
          </aside>
        </>
      ) : null}
    </section>
  );
}
