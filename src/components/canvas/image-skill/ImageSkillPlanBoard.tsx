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
  Trash2,
  WandSparkles,
  X,
} from 'lucide-react';
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import type { ImageSkillDefinition } from '../../../canvas/imageSkills/imageSkillRegistry';
import { MAX_IMAGE_SKILL_PLAN_COUNT } from '../../../canvas/imageSkills/imageSkillOutputSpec';
import type {
  CanvasGenerationHistoryItem,
  CanvasImageSkillPromptStatus,
  CanvasImageSkillPromptVariant,
} from '../../../types';
import { CanvasAssetPreview } from '../nodes/image-preview/CanvasAssetPreview';
import type { ImageSkillPlanMode } from './ImageSkillPromptComposer';

interface ImageSkillPlanBoardProps {
  skill: ImageSkillDefinition;
  freeGeneration?: boolean;
  variants: CanvasImageSkillPromptVariant[];
  previewAssetIds?: string[];
  previewAspectRatio?: string;
  promptStatus: 'idle' | 'running' | 'success' | 'error';
  promptError?: string;
  promptProviderLabel: string;
  generationSettings?: ReactNode;
  generationSettingsOpen: boolean;
  generationSettingsAnchor?: { left: number; top: number; width: number };
  generationSettingsSummary?: string;
  imageGenerationLabel: string;
  generationSummary?: string;
  outputMode: 'alternatives' | 'sequence';
  outputUnitLabel: string;
  expectedPlanCount: number;
  selectedPlanCount: number;
  planMode: ImageSkillPlanMode;
  supportsBatchPlans: boolean;
  allPlansRequired: boolean;
  generatingImages: boolean;
  canGenerateImages: boolean;
  generationConcurrency: number;
  variantStatusById?: Record<string, CanvasImageSkillPromptStatus>;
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
  onRetryVariant: (id: string) => void;
  onSelectResult: (item: CanvasGenerationHistoryItem) => void;
  onSetOutput: (item: CanvasGenerationHistoryItem) => void;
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

function cssAspectRatio(value?: string) {
  const [width, height] = (value ?? '').split(':').map(Number);
  return width > 0 && height > 0 ? `${width} / ${height}` : '4 / 3';
}

export function ImageSkillPlanBoard({
  skill,
  freeGeneration = false,
  variants,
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
  selectedPlanCount,
  planMode,
  supportsBatchPlans,
  allPlansRequired,
  generatingImages,
  canGenerateImages,
  generationConcurrency,
  variantStatusById,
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
  onRetryVariant,
  onSelectResult,
  onSetOutput,
  onDownloadResult,
  onOpenResult,
  onGenerationConcurrencyChange,
  onUpdateVariant,
  onRegenerateVariant,
  onDeleteVariant,
  onDuplicateVariant,
}: ImageSkillPlanBoardProps) {
  const concurrencyOptions = Array.from(
    { length: Math.max(1, selectedPlanCount) },
    (_, index) => index + 1,
  );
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
  const resultByVariantId = new Map<string, CanvasGenerationHistoryItem>();
  (resultItems ?? []).forEach((item) => {
    if (item.promptVariantId && !resultByVariantId.has(item.promptVariantId)) {
      resultByVariantId.set(item.promptVariantId, item);
    }
  });
  const completedPlanCount = variants.filter((variant) => resultByVariantId.has(variant.id)).length;
  const failedPlanCount = variants.filter((variant) => variantStatusById?.[variant.id] === 'error').length;
  const runningPlanCount = variants.filter((variant) => (
    variantStatusById?.[variant.id] === 'running' || variantStatusById?.[variant.id] === 'queued'
  )).length;
  const primaryLabel = generatingImages
    ? '\u6b63\u5728\u52a0\u5165\u751f\u6210\u961f\u5217'
    : selectedPlanCount > 0
      ? imageGenerationLabel
      : '\u8bf7\u5148\u9009\u62e9\u65b9\u6848';

  return (
    <section className="image-skill-plan-board" aria-label={freeGeneration ? '\u81ea\u7531\u4efb\u52a1' : sequenceOutput ? '\u9875\u9762\u65b9\u6848' : 'Skill \u65b9\u6848'}>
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
              : variants.length + ' \u4e2a\u65b9\u5411\u5df2\u51c6\u5907'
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
          <button type="button" disabled={promptStatus === 'running'} onClick={onRefreshPlans}>
            <RefreshCw size={14} className={promptStatus === 'running' ? 'is-spinning' : ''} />
            {'\u91cd\u65b0\u6574\u7406'}
          </button>
        </div>
      </header>

      <div className="image-skill-plan-board__content">
        {hasVariants ? (
          <div className="image-skill-plan-board__grid">
            {variants.map((variant, index) => {
              const resultItem = resultByVariantId.get(variant.id);
              const status = variantStatusById?.[variant.id] ?? (resultItem ? 'success' : undefined);
              const fallbackPreviewAssetId = previewAssetIds?.length
                ? previewAssetIds[index % previewAssetIds.length]
                : undefined;
              const previewAssetId = resultItem?.assetId ?? fallbackPreviewAssetId;
              return (
                <article className={[
                  'image-skill-plan-card',
                  variant.selected ? 'is-selected' : '',
                  resultItem ? 'has-result' : '',
                  status ? `is-${status}` : '',
                ].filter(Boolean).join(' ')} key={variant.id}>
                  <header className="image-skill-plan-card__meta">
                    <button
                      type="button"
                      className={variant.selected ? 'is-selected' : ''}
                      aria-label={(variant.selected ? 'Deselect ' : 'Select ') + variant.title}
                      aria-pressed={variant.selected}
                      aria-disabled={allPlansRequired}
                      onClick={() => onToggleVariant(variant.id)}
                    >
                    <span className="image-skill-plan-list__check">
                      {variant.selected ? <Check size={14} /> : null}
                    </span>
                    </button>
                    <span className="image-skill-plan-card__index">{String(index + 1).padStart(2, '0')}</span>
                    <span className="image-skill-plan-list__copy">
                      <strong>{variant.title}</strong>
                    </span>
                    {planStatusLabel(status) ? <em className={'is-' + status}>{planStatusLabel(status)}</em> : null}
                  </header>

                  <button
                    type="button"
                    className="image-skill-plan-card__preview"
                    style={{
                      '--image-skill-preview-ratio': cssAspectRatio(previewAspectRatio || skill.defaultAspectRatio),
                    } as CSSProperties}
                    disabled={!resultItem}
                    aria-label={resultItem ? 'View ' + variant.title + ' full image' : variant.title + ' is waiting to generate'}
                    onClick={() => {
                      if (!resultItem) return;
                      onSelectResult(resultItem);
                      onOpenResult(resultItem);
                    }}
                  >
                    {previewAssetId ? (
                      <CanvasAssetPreview
                        assetId={previewAssetId}
                        alt={variant.title}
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
                    <button
                      type="button"
                      className="is-primary"
                      onClick={() => setEditingVariant({
                        id: variant.id,
                        title: variant.title,
                        description: variant.description ?? '',
                        prompt: variant.prompt,
                      })}
                    >
                      <Pencil size={15} /> {sequenceOutput ? '\u7f16\u8f91\u9875\u9762' : '\u7f16\u8f91\u65b9\u6848'}
                    </button>
                    {status === 'error' ? (
                      <button
                        type="button"
                        className="is-retry"
                        onClick={() => onRetryVariant(variant.id)}
                      >
                        <RefreshCw size={14} />
                        {'\u91cd\u65b0\u751f\u6210'}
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
                        <button
                          type="button"
                          className="is-icon"
                          aria-label={'\u4e0b\u8f7d ' + variant.title}
                          title={'\u4e0b\u8f7d'}
                          onClick={() => onDownloadResult(resultItem)}
                        >
                          <Download size={15} />
                        </button>
                      </>
                    ) : null}
                    {!allPlansRequired ? (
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
            <strong>{promptStatus === 'running' ? '\u6b63\u5728\u770b\u56fe\u5e76\u6574\u7406\u65b9\u6848' : '\u65b9\u6848\u4f1a\u663e\u793a\u5728\u8fd9\u91cc'}</strong>
            <p>{promptStatus === 'running'
              ? '\u8bf7\u7a0d\u5019\uff0cAI \u53ef\u80fd\u4f1a\u5148\u8be2\u95ee\u4f60\u51e0\u4e2a\u5173\u952e\u95ee\u9898\u3002'
              : '\u5728\u5de6\u4fa7\u4e0a\u4f20\u7d20\u6750\u5e76\u4e0e AI \u52a9\u624b\u5bf9\u8bdd\uff0c\u4fe1\u606f\u5b8c\u6574\u540e\u4f1a\u81ea\u52a8\u751f\u6210\u65b9\u6848\u3002'}</p>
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
            <label>
              <span>{'\u5e76\u53d1\u6570'}</span>
              <select value={generationConcurrency} aria-label={'\u5e76\u53d1\u751f\u6210\u4efb\u52a1\u6570'} onChange={(event) => onGenerationConcurrencyChange(Number(event.target.value))}>
                {concurrencyOptions.map((count) => <option key={count} value={count}>{count}</option>)}
              </select>
            </label>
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
                className="image-skill-generation-sheet"
                role="dialog"
                aria-modal="false"
                aria-label={'\u751f\u6210\u8bbe\u7f6e'}
                style={generationSettingsAnchor ? { '--image-skill-settings-left': `${generationSettingsAnchor.left}px`, '--image-skill-settings-top': `${generationSettingsAnchor.top}px`, '--image-skill-settings-width': `${generationSettingsAnchor.width}px` } as CSSProperties : undefined}>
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
          onClick={generatingImages ? onStopGeneration : onGenerateImages}
        >
          {generatingImages ? <RefreshCw className="is-spinning" size={17} /> : <WandSparkles size={18} />}
          {generatingImages ? '\u505c\u6b62\u5f53\u524d\u751f\u6210' : primaryLabel}
        </button>
        <small>{generationSummary ?? '\u65b9\u6848\u548c\u7ed3\u679c\u4f1a\u81ea\u52a8\u4fdd\u5b58\u5230\u5f53\u524d\u9879\u76ee'}</small>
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
                <span>{'\u753b\u9762\u6267\u884c\u8981\u6c42'}</span>
                <textarea
                  rows={10}
                  value={editingVariant.prompt}
                  onChange={(event) => setEditingVariant({ ...editingVariant, prompt: event.target.value })}
                />
                <small>{'\u8fd9\u91cc\u7684\u5185\u5bb9\u4f1a\u76f4\u63a5\u7528\u4e8e\u672c\u9875\u751f\u56fe\uff0c\u5546\u54c1\u4e3b\u4f53\u4e00\u81f4\u6027\u7ea6\u675f\u4f1a\u81ea\u52a8\u8ffd\u52a0\u3002'}</small>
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
                disabled={generatingImages || !canGenerateImages || !editingVariant.title.trim() || !editingVariant.prompt.trim()}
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
