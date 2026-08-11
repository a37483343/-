import { Check, Minus, Plus, Settings2 } from 'lucide-react';
import { MAX_IMAGE_GENERATION_COUNT } from '../../../canvas/imageGenerationLimits';
import type { CanvasGenerationConfig, ImageProviderConfig } from '../../../types';
import { ImageSkillImageModelPicker } from './ImageSkillImageModelPicker';

interface ImageSkillGenerationSettingsProps {
  config: CanvasGenerationConfig;
  imageProviders: ImageProviderConfig[];
  embedded?: boolean;
  running?: boolean;
  providerReady: boolean;
  onChange: (patch: Partial<CanvasGenerationConfig>) => void;
  onOpenApiSettings: () => void;
}

const ASPECT_OPTIONS: ReadonlyArray<{
  value: CanvasGenerationConfig['aspectRatio'];
  label: string;
}> = [
  { value: 'auto', label: '自动' },
  { value: '1:1', label: '1:1' },
  { value: '3:4', label: '3:4' },
  { value: '4:3', label: '4:3' },
  { value: '16:9', label: '16:9' },
  { value: '9:16', label: '9:16' },
];

const IMAGE_SIZE_OPTIONS: ReadonlyArray<CanvasGenerationConfig['imageSize']> = ['1K', '2K', '4K'];
const COUNT_MIN = 1;
const COUNT_MAX = MAX_IMAGE_GENERATION_COUNT;

function normalizedStrength(value: number | undefined) {
  if (!Number.isFinite(value)) return 80;
  const percent = (value as number) <= 1 ? (value as number) * 100 : value as number;
  return Math.min(100, Math.max(0, Math.round(percent)));
}

function ratioClass(value: CanvasGenerationConfig['aspectRatio']) {
  return `image-skill-generation-settings__ratio-glyph image-skill-generation-settings__ratio-glyph--${String(value).replace(':', '-')}`;
}

export function ImageSkillGenerationSettings({
  config,
  imageProviders,
  embedded = false,
  running = false,
  providerReady,
  onChange,
  onOpenApiSettings,
}: ImageSkillGenerationSettingsProps) {
  const selectedAspect = ASPECT_OPTIONS.some((option) => option.value === config.aspectRatio)
    ? config.aspectRatio
    : config.aspectRatio;
  const count = Math.min(COUNT_MAX, Math.max(COUNT_MIN, Number(config.count) || COUNT_MIN));
  const strength = normalizedStrength(config.strength);

  return (
    <section
      className={`image-skill-generation-settings${embedded ? ' is-embedded' : ''}`}
      data-image-skill-settings="true"
      aria-label={embedded ? '生成设置' : undefined}
      aria-labelledby={embedded ? undefined : 'image-skill-generation-settings-title'}
    >
      {!embedded ? (
        <header className="image-skill-generation-settings__header">
          <span className="image-skill-generation-settings__step">4</span>
          <div>
            <strong id="image-skill-generation-settings-title">生成设置</strong>
            <small>{running ? '当前任务参数不变，修改将用于下一批' : '参数会自动保存到当前节点'}</small>
          </div>
          <Settings2 size={16} aria-hidden="true" />
        </header>
      ) : null}

      <div className="image-skill-generation-settings__body">
        <div className="image-skill-generation-settings__field image-skill-generation-settings__field--model">
          <label>图片生成模型</label>
          <div className="image-skill-generation-settings__model-row">
            <ImageSkillImageModelPicker
              config={config}
              imageProviders={imageProviders}
              placement="settings"
              onChange={onChange}
            />
            {!providerReady ? (
              <button
                type="button"
                className="image-skill-generation-settings__provider-link"
                onClick={onOpenApiSettings}
              >
                配置服务
              </button>
            ) : null}
          </div>
        </div>

        <fieldset className="image-skill-generation-settings__field">
          <legend>画面比例</legend>
          <div className="image-skill-generation-settings__segments" role="group" aria-label="画面比例">
            {ASPECT_OPTIONS.map((option) => {
              const selected = selectedAspect === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  className={selected ? 'is-selected' : ''}
                  aria-pressed={selected}
                  onClick={() => onChange({ aspectRatio: option.value })}
                >
                  <i className={ratioClass(option.value)} aria-hidden="true" />
                  {option.label}
                  {selected ? <Check size={12} aria-hidden="true" /> : null}
                </button>
              );
            })}
          </div>
        </fieldset>

        <div className="image-skill-generation-settings__split-fields">
          <fieldset className="image-skill-generation-settings__field">
            <legend>分辨率</legend>
            <div className="image-skill-generation-settings__segments image-skill-generation-settings__segments--compact" role="group" aria-label="图片分辨率">
              {IMAGE_SIZE_OPTIONS.map((size) => {
                const selected = config.imageSize === size;
                return (
                  <button
                    key={size}
                    type="button"
                    className={selected ? 'is-selected' : ''}
                    aria-pressed={selected}
                    onClick={() => onChange({ imageSize: size })}
                  >
                    {size}
                    {selected ? <Check size={12} aria-hidden="true" /> : null}
                  </button>
                );
              })}
            </div>
          </fieldset>

          <fieldset className="image-skill-generation-settings__field">
            <legend>生成数量</legend>
            <div className="image-skill-generation-settings__stepper" aria-label={`生成数量 ${count} 张`}>
              <button
                type="button"
                aria-label="减少生成数量"
                disabled={count <= COUNT_MIN}
                onClick={() => onChange({ count: Math.max(COUNT_MIN, count - 1) })}
              >
                <Minus size={15} aria-hidden="true" />
              </button>
              <strong>{count}<small>张</small></strong>
              <button
                type="button"
                aria-label="增加生成数量"
                disabled={count >= COUNT_MAX}
                onClick={() => onChange({ count: Math.min(COUNT_MAX, count + 1) })}
              >
                <Plus size={15} aria-hidden="true" />
              </button>
            </div>
          </fieldset>

          <label className="image-skill-generation-settings__field image-skill-generation-settings__strength">
            <span>
              <span>风格强度</span>
              <strong>{strength}%</strong>
            </span>
            <input
              type="range"
              min="0"
              max="100"
              step="5"
              value={strength}
              aria-label="风格强度"
              onChange={(event) => onChange({ strength: Number(event.target.value) / 100 })}
            />
          </label>
        </div>
      </div>
    </section>
  );
}
