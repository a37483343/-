import {
  Check,
  ChevronDown,
  Info,
  Layers3,
  ListChecks,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  WandSparkles,
  X,
} from 'lucide-react';
import type { ReactNode } from 'react';
import type { ImageSkillDefinition } from '../../../canvas/imageSkills/imageSkillRegistry';
import type { CanvasImageSkillPromptVariant } from '../../../types';

export type ImageSkillPlanMode = 'single' | 'batch';

interface ImageSkillPromptComposerProps {
  skill: ImageSkillDefinition;
  brief: string;
  briefMigrationNotice?: string;
  variants: CanvasImageSkillPromptVariant[];
  promptStatus: 'idle' | 'running' | 'success' | 'error';
  promptError?: string;
  promptProviderLabel: string;
  references: ReactNode;
  generationSettings?: ReactNode;
  generationSettingsOpen: boolean;
  generationSettingsSummary?: string;
  imageGenerationLabel?: string;
  generationSummary?: string;
  generationCount: number;
  selectedPlanCount: number;
  planMode: ImageSkillPlanMode;
  supportsBatchPlans: boolean;
  allPlansRequired: boolean;
  generatingImages: boolean;
  canGeneratePrompts: boolean;
  canGenerateImages: boolean;
  onBriefChange: (value: string) => void;
  onGeneratePrompts: () => void;
  onToggleVariant: (id: string) => void;
  onPlanModeChange: (mode: ImageSkillPlanMode) => void;
  onSelectAllVariants: () => void;
  onGenerationSettingsOpenChange: (open: boolean) => void;
  onGenerateImages: () => void;
}

const requirementHints = ['主体', '场景', '光线', '用途'];

export function ImageSkillPromptComposer({
  skill,
  brief,
  briefMigrationNotice,
  variants,
  promptStatus,
  promptError,
  promptProviderLabel,
  references,
  generationSettings,
  generationSettingsOpen,
  generationSettingsSummary,
  imageGenerationLabel = '生成图片',
  generationSummary,
  generationCount,
  selectedPlanCount,
  planMode,
  supportsBatchPlans,
  allPlansRequired,
  generatingImages,
  canGeneratePrompts,
  canGenerateImages,
  onBriefChange,
  onGeneratePrompts,
  onToggleVariant,
  onPlanModeChange,
  onSelectAllVariants,
  onGenerationSettingsOpenChange,
  onGenerateImages,
}: ImageSkillPromptComposerProps) {
  const promptOnly = skill.defaultOutput === 'none';
  const hasVariants = variants.some((variant) => variant.prompt.trim());
  const primaryAction = promptOnly || !hasVariants ? onGeneratePrompts : onGenerateImages;
  const primaryActionDisabled = promptOnly || !hasVariants
    ? !canGeneratePrompts || promptStatus === 'running'
    : !canGenerateImages;
  const primaryActionLabel = promptStatus === 'running'
    ? 'Skill 正在生成方案'
    : generatingImages && hasVariants
      ? `加入队列 · ${selectedPlanCount} 个方案`
      : hasVariants && !promptOnly
        ? imageGenerationLabel
        : canGeneratePrompts
          ? `运行「${skill.title}」`
          : '填写需求后继续';

  return (
    <aside className="image-skill-task-panel image-skill-prompt-flow image-skill-operations-task" aria-label="Skill 任务配置">
      <div className="image-skill-operations-task__scroll">
        <section className="image-skill-current-summary">
          <header>
            <span>当前 Skill</span>
            <em>已发布 · v{skill.version}</em>
          </header>
          <strong>{skill.title}</strong>
          <p>{skill.description}</p>
        </section>

        <section className="image-skill-operations-section">
          <header>
            <strong>业务需求</strong>
            <span>必填</span>
          </header>
          <label className="image-skill-operations-brief">
            <textarea
              value={brief}
              maxLength={1000}
              placeholder={skill.briefPlaceholder}
              onChange={(event) => onBriefChange(event.target.value)}
            />
            <small>{brief.length}/1000</small>
          </label>
          {briefMigrationNotice ? (
            <p className="image-skill-reference-a-legacy-notice" role="status">{briefMigrationNotice}</p>
          ) : null}
          <div className="image-skill-operations-hints" aria-label="需求描述维度">
            {requirementHints.map((hint) => <span key={hint}>{hint}</span>)}
          </div>
        </section>

        <section className="image-skill-operations-section">
          <header>
            <strong>参考素材</strong>
            <Info size={14} aria-label="上传主体图可提高生成一致性" />
          </header>
          <div className="image-skill-reference-a-references">{references}</div>
          <details className="image-skill-reference-a-material-advice">
            <summary>素材建议 <ChevronDown size={14} /></summary>
            <p>主体图锁定商品，风格图和场景图补充画面方向。</p>
          </details>
        </section>

        <section className="image-skill-operations-section image-skill-plan-section">
          <header>
            <div>
              <strong>Skill 方案</strong>
              <span>{variants.length ? `${selectedPlanCount}/${variants.length} 已选` : '等待生成'}</span>
            </div>
            {hasVariants ? (
              <div className="image-skill-plan-section__actions">
                {supportsBatchPlans ? (
                  allPlansRequired ? (
                    <span className="image-skill-plan-required"><ListChecks size={13} /> 全部必选</span>
                  ) : (
                    <button
                      type="button"
                      className={planMode === 'batch' ? 'image-skill-plan-multi is-active' : 'image-skill-plan-multi'}
                      aria-pressed={planMode === 'batch'}
                      onClick={() => onPlanModeChange(planMode === 'batch' ? 'single' : 'batch')}
                    >
                      <ListChecks size={13} /> {planMode === 'batch' ? '退出多选' : '多选'}
                    </button>
                  )
                ) : null}
                <button type="button" disabled={promptStatus === 'running'} onClick={onGeneratePrompts}>
                  <RefreshCw size={13} className={promptStatus === 'running' ? 'is-spinning' : ''} /> 更新
                </button>
              </div>
            ) : null}
          </header>

          {supportsBatchPlans && hasVariants && (planMode === 'batch' || allPlansRequired) ? (
            <div className="image-skill-plan-batch-toolbar" role="group" aria-label="多选方案操作">
              <span><Layers3 size={13} /> 已选 {selectedPlanCount} 个方案</span>
              {!allPlansRequired ? (
                <button type="button" onClick={onSelectAllVariants}>全选</button>
              ) : null}
            </div>
          ) : null}

          {hasVariants ? (
            <div className="image-skill-plan-list">
              {variants.map((variant, index) => (
                <button
                  key={variant.id}
                  type="button"
                  className={variant.selected ? 'is-selected' : ''}
                  aria-pressed={variant.selected}
                  onClick={() => onToggleVariant(variant.id)}
                >
                  <span className="image-skill-plan-list__check">
                    {variant.selected ? <Check size={13} /> : String(index + 1).padStart(2, '0')}
                  </span>
                  <span className="image-skill-plan-list__copy">
                    <strong>{variant.title}</strong>
                    <small>{variant.description || '根据当前业务需求生成的画面方向'}</small>
                  </span>
                  {index === 0 ? <em>推荐</em> : null}
                </button>
              ))}
            </div>
          ) : (
            <button
              type="button"
              className="image-skill-plan-empty"
              disabled={!canGeneratePrompts || promptStatus === 'running'}
              onClick={onGeneratePrompts}
            >
              {promptStatus === 'running' ? <RefreshCw className="is-spinning" size={18} /> : <Sparkles size={18} />}
              <span>
                <strong>{promptStatus === 'running' ? '正在生成方案' : '生成可选方案'}</strong>
                <small>{promptProviderLabel}</small>
              </span>
            </button>
          )}

          {hasVariants ? (
            <p className="image-skill-plan-section__meta"><Layers3 size={13} /> 每个选中方案创建独立生成任务</p>
          ) : null}
        </section>

        {promptError ? <p className="image-skill-prompt-error" role="status">{promptError}</p> : null}
      </div>

      <footer className="image-skill-operations-task__footer">
        {generationSettings ? (
          <div className="image-skill-generation-dock">
            {generationSettingsOpen ? (
              <div
                id="image-skill-generation-settings-sheet"
                className="image-skill-generation-sheet"
                role="region"
                aria-labelledby="image-skill-generation-sheet-title"
              >
                <header>
                  <div>
                    <strong id="image-skill-generation-sheet-title">生成设置</strong>
                    <small>{generatingImages ? '当前任务参数不变，修改将用于下一批' : '参数会自动保存到当前节点'}</small>
                  </div>
                  <button
                    type="button"
                    aria-label="关闭生成设置"
                    onClick={() => onGenerationSettingsOpenChange(false)}
                  >
                    <X size={15} />
                  </button>
                </header>
                {generationSettings}
              </div>
            ) : null}
            <button
              type="button"
              className={generationSettingsOpen ? 'image-skill-generation-summary is-open' : 'image-skill-generation-summary'}
              aria-expanded={generationSettingsOpen}
              aria-controls="image-skill-generation-settings-sheet"
              onClick={() => onGenerationSettingsOpenChange(!generationSettingsOpen)}
            >
              <span className="image-skill-generation-summary__icon"><SlidersHorizontal size={15} /></span>
              <span className="image-skill-generation-summary__copy">
                <strong>生成设置</strong>
                <small>{generationSettingsSummary ?? '使用当前 Skill 推荐参数'}</small>
              </span>
              <span className="image-skill-generation-summary__action">
                {generationSettingsOpen ? '收起' : '调整'}
                <ChevronDown size={13} aria-hidden="true" />
              </span>
            </button>
          </div>
        ) : null}
        <button
          className="image-skill-generate image-skill-generate--operations"
          data-testid={hasVariants && !promptOnly ? 'run-image-skill' : 'generate-image-skill-prompts'}
          type="button"
          disabled={primaryActionDisabled}
          onClick={primaryAction}
        >
          {promptStatus === 'running' || generatingImages
            ? <RefreshCw className="is-spinning" size={17} />
            : <WandSparkles size={18} />}
          {primaryActionLabel}
        </button>
        <small>{generationSummary ?? `预计生成 ${generationCount} 张 · 自动保存`}</small>
      </footer>
    </aside>
  );
}
