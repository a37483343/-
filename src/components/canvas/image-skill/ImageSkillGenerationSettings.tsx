import { Check, Minus, Plus, Settings2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { MAX_IMAGE_GENERATION_COUNT } from '../../../canvas/imageGenerationLimits';
import {
  imageResolutionProfileAspectRatios,
  imageResolutionProfileForProvider,
  imageResolutionProfileSupportsAspectRatio,
} from '../../../services/imageResolutionProfiles';
import { resolveImageProviderTargetDimensions } from '../../../services/imageTargetDimensions';
import type { CanvasGenerationConfig, ImageProviderConfig } from '../../../types';
import { ImageSkillImageModelPicker } from './ImageSkillImageModelPicker';

interface ImageSkillGenerationSettingsProps {
  config: CanvasGenerationConfig;
  imageProviders: ImageProviderConfig[];
  embedded?: boolean;
  showModel?: boolean;
  running?: boolean;
  providerReady: boolean;
  onChange: (patch: Partial<CanvasGenerationConfig>) => void;
  onOpenApiSettings?: () => void;
}

const ASPECT_OPTIONS: ReadonlyArray<{
  value: CanvasGenerationConfig['aspectRatio'];
  label: string;
}> = [
  { value: 'auto', label: '自动' },
  { value: '1:1', label: '1:1' },
  { value: '2:3', label: '2:3' },
  { value: '3:4', label: '3:4' },
  { value: '4:3', label: '4:3' },
  { value: '16:9', label: '16:9' },
  { value: '9:16', label: '9:16' },
];

const COUNT_MIN = 1;
const COUNT_MAX = MAX_IMAGE_GENERATION_COUNT;

function normalizeCount(value: number) {
  if (!Number.isFinite(value)) return COUNT_MIN;
  return Math.min(COUNT_MAX, Math.max(COUNT_MIN, Math.round(value)));
}

function ratioClass(value: CanvasGenerationConfig['aspectRatio']) {
  return `image-skill-generation-settings__ratio-glyph image-skill-generation-settings__ratio-glyph--${String(value).replace(':', '-')}`;
}

export function ImageSkillGenerationSettings({
  config,
  imageProviders,
  embedded = false,
  showModel = true,
  running = false,
  providerReady,
  onChange,
  onOpenApiSettings,
}: ImageSkillGenerationSettingsProps) {
  const selectedAspect = ASPECT_OPTIONS.some((option) => option.value === config.aspectRatio)
    ? config.aspectRatio
    : config.aspectRatio;
  const selectedProvider = imageProviders.find((provider) => provider.id === config.providerId) ??
    imageProviders.find((provider) => [provider.model, ...(provider.modelList ?? [])].includes(config.model)) ??
    imageProviders[0];
  const selectedModel = config.model || selectedProvider?.model || '';
  const resolutionProfile = imageResolutionProfileForProvider(selectedProvider);
  const aspectOptions = [
    ...ASPECT_OPTIONS,
    ...imageResolutionProfileAspectRatios(resolutionProfile, selectedModel)
      .filter((value) => !ASPECT_OPTIONS.some((option) => option.value === value))
      .map((value) => ({ value, label: value })),
  ].filter((option) => imageResolutionProfileSupportsAspectRatio(resolutionProfile, option.value, selectedModel));
  const imageSizeOptions = resolutionProfile.supportedSizes;
  const targetDimensions = resolveImageProviderTargetDimensions(selectedProvider, {
    model: selectedModel,
    aspectRatio: config.aspectRatio,
    imageSize: config.imageSize,
    targetDimensions: config.targetDimensions,
  });
  const count = normalizeCount(Number(config.count) || COUNT_MIN);
  const [countDraft, setCountDraft] = useState(String(count));

  useEffect(() => {
    setCountDraft(String(count));
  }, [count]);

  const commitCount = (rawValue = countDraft) => {
    const nextCount = normalizeCount(Number(rawValue));
    setCountDraft(String(nextCount));
    if (nextCount !== count) onChange({ count: nextCount });
  };

  const stepCount = (offset: number) => {
    const draftValue = countDraft.trim() ? Number(countDraft) : count;
    const nextCount = normalizeCount((Number.isFinite(draftValue) ? draftValue : count) + offset);
    setCountDraft(String(nextCount));
    if (nextCount !== count) onChange({ count: nextCount });
  };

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
        {showModel ? (
          <div className="image-skill-generation-settings__field image-skill-generation-settings__field--model">
            <label>图片生成模型</label>
            <div className="image-skill-generation-settings__model-row">
              <ImageSkillImageModelPicker
                config={config}
                imageProviders={imageProviders}
                placement="settings"
                onChange={onChange}
              />
              {!providerReady && onOpenApiSettings ? (
                <button
                  type="button"
                  className="image-skill-generation-settings__provider-link"
                  onClick={onOpenApiSettings}
                >
                  配置服务
                </button>
              ) : !providerReady ? <span className="image-skill-generation-settings__provider-status">平台图片服务暂不可用</span> : null}
            </div>
          </div>
        ) : null}

        <fieldset className="image-skill-generation-settings__field">
          <legend>画面比例</legend>
          <div className="image-skill-generation-settings__segments" role="group" aria-label="画面比例">
            {aspectOptions.map((option) => {
              const selected = selectedAspect === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  className={selected ? 'is-selected' : ''}
                  aria-pressed={selected}
                  onClick={() => onChange({ aspectRatio: option.value, targetDimensions: undefined })}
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
              {imageSizeOptions.map((size) => {
                const selected = config.imageSize === size;
                return (
                  <button
                    key={size}
                    type="button"
                    className={selected ? 'is-selected' : ''}
                    aria-pressed={selected}
                    onClick={() => onChange({ imageSize: size, targetDimensions: undefined })}
                  >
                    {size}
                    {selected ? <Check size={12} aria-hidden="true" /> : null}
                  </button>
                );
              })}
            </div>
            <small className="image-skill-generation-settings__resolution-output" aria-live="polite">
              {targetDimensions ? (
                <>请求尺寸 <strong>{targetDimensions.width} × {targetDimensions.height} px</strong></>
              ) : (
                <>实际尺寸由当前模型和中转决定</>
              )}
            </small>
          </fieldset>

          <fieldset className="image-skill-generation-settings__field">
            <legend>生成数量</legend>
            <div className="image-skill-generation-settings__stepper" aria-label={`生成数量 ${count} 张`}>
              <button
                type="button"
                aria-label="减少生成数量"
                disabled={count <= COUNT_MIN}
                onClick={() => stepCount(-1)}
              >
                <Minus size={15} aria-hidden="true" />
              </button>
              <label className="image-skill-generation-settings__count-input">
                <input
                  type="number"
                  inputMode="numeric"
                  min={COUNT_MIN}
                  max={COUNT_MAX}
                  step="1"
                  value={countDraft}
                  aria-label={`手动输入生成数量，最多 ${COUNT_MAX} 张`}
                  title={`支持手动输入 ${COUNT_MIN}-${COUNT_MAX} 张`}
                  onChange={(event) => {
                    const rawValue = event.target.value;
                    setCountDraft(rawValue);
                    if (!rawValue.trim()) return;
                    const parsed = Number(rawValue);
                    if (Number.isFinite(parsed) && parsed >= COUNT_MIN && parsed <= COUNT_MAX) {
                      const nextCount = normalizeCount(parsed);
                      if (nextCount !== count) onChange({ count: nextCount });
                    }
                  }}
                  onBlur={() => commitCount()}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') event.currentTarget.blur();
                    if (event.key === 'Escape') {
                      setCountDraft(String(count));
                      event.currentTarget.blur();
                    }
                  }}
                />
                <small>张</small>
              </label>
              <button
                type="button"
                aria-label="增加生成数量"
                disabled={count >= COUNT_MAX}
                onClick={() => stepCount(1)}
              >
                <Plus size={15} aria-hidden="true" />
              </button>
            </div>
          </fieldset>

        </div>
      </div>
    </section>
  );
}
