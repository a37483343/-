import {
  CheckCircle2,
  ChevronDown,
  CircleAlert,
  Image as ImageIcon,
} from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import type { CanvasGenerationConfig, ImageProviderConfig } from '../../../types';
import {
  canonicalImageModel,
  imageModelDisplayLabel,
  imageModelOptionsForProviders,
  type ImageModelOption,
} from '../nodes/shared/providerModelOptions';

interface ImageSkillImageModelPickerProps {
  config: Pick<CanvasGenerationConfig, 'providerId' | 'model'>;
  imageProviders: ImageProviderConfig[];
  placement: 'header' | 'settings';
  providerReady?: boolean;
  onChange: (patch: Pick<CanvasGenerationConfig, 'providerId' | 'model'>) => void;
  onOpenApiSettings?: () => void;
}

type ModelAvailability = 'ready' | 'checking' | 'unavailable';

function modelAvailability(option?: ImageModelOption): ModelAvailability {
  if (option?.route?.ready === true) return 'ready';
  if (option?.route?.ready === false) return 'unavailable';
  if (option?.providerStatus === 'success') return 'ready';
  if (option?.providerStatus === 'error') return 'unavailable';
  return 'checking';
}

function modelAvailabilityLabel(availability: ModelAvailability) {
  if (availability === 'ready') return '可用';
  if (availability === 'checking') return '检查中';
  return '暂不可用';
}

function modelOptionIsSelectable(option?: ImageModelOption) {
  return modelAvailability(option) === 'ready';
}

function currentModelOption(
  config: ImageSkillImageModelPickerProps['config'],
  imageProviders: ImageProviderConfig[],
) {
  const options = imageModelOptionsForProviders(imageProviders);
  const canonicalModel = canonicalImageModel(config.model);
  const selected = options.find((option) => (
    option.providerId === config.providerId && canonicalImageModel(option.model) === canonicalModel
  )) ?? options.find((option) => canonicalImageModel(option.model) === canonicalModel);

  if (selected || !config.model.trim()) return { options, selected };

  const provider = imageProviders.find((item) => item.id === config.providerId);
  if (provider?.id === 'platform-managed-image') {
    return { options, selected: options[0] };
  }
  const fallback: ImageModelOption = {
    key: `${config.providerId}:${config.model}`,
    providerId: config.providerId,
    providerLabel: provider?.label ?? '当前图片服务',
    providerStatus: provider?.status,
    model: config.model,
    label: imageModelDisplayLabel(config.model),
    shortLabel: imageModelDisplayLabel(config.model),
    familyLabel: imageModelDisplayLabel(config.model),
    modelIdLabel: config.model,
    detailLabel: `${config.model} / ${provider?.label ?? '当前图片服务'}`,
  };
  return { options: [fallback, ...options], selected: fallback };
}

export function ImageSkillImageModelPicker({
  config,
  imageProviders,
  placement,
  providerReady = true,
  onChange,
  onOpenApiSettings,
}: ImageSkillImageModelPickerProps) {
  const pickerRef = useRef<HTMLDivElement | null>(null);
  const menuId = useId();
  const [open, setOpen] = useState(false);
  const { options, selected } = currentModelOption(config, imageProviders);
  const hasOptions = options.length > 0;
  const selectedLabel = selected?.shortLabel
    ?? (hasOptions ? imageModelDisplayLabel(config.model) : '暂无可用模型');
  const selectedAvailability = modelAvailability(selected);

  useEffect(() => {
    if (!open) return undefined;

    function handlePointerDown(event: PointerEvent) {
      if (!pickerRef.current?.contains(event.target as Node)) setOpen(false);
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false);
    }

    window.addEventListener('pointerdown', handlePointerDown, true);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown, true);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const menu = open && hasOptions ? (
    <div id={menuId} className="image-skill-image-model-picker__menu" role="menu" aria-label="图片生成模型">
      {options.map((option) => {
        const isSelected = option.key === selected?.key;
        const availability = modelAvailability(option);
        const selectable = modelOptionIsSelectable(option);
        return (
          <button
            key={option.key}
            type="button"
            role="menuitemradio"
            aria-checked={isSelected}
            aria-disabled={!selectable}
            disabled={!selectable}
            className={isSelected ? 'is-selected' : ''}
            data-image-model={option.model}
            onClick={() => {
              if (!selectable) return;
              onChange({ providerId: option.providerId, model: option.model });
              setOpen(false);
            }}
          >
            <span className="image-skill-image-model-picker__option-copy">
              <strong>{option.shortLabel}</strong>
              <small>{option.modelIdLabel}</small>
              <small className="image-skill-image-model-picker__route">中转：{option.providerLabel}</small>
            </span>
            <span className="image-skill-image-model-picker__option-meta">
              <small className={`is-${availability}`}>{modelAvailabilityLabel(availability)}</small>
              {isSelected ? <CheckCircle2 size={15} aria-hidden="true" /> : null}
            </span>
          </button>
        );
      })}
    </div>
  ) : null;

  return (
    <div
      ref={pickerRef}
      className={`image-skill-image-model-picker image-skill-image-model-picker--${placement} ${open ? 'is-open' : ''}`}
      data-testid={`image-skill-${placement}-model-picker`}
    >
      {placement === 'settings' ? menu : null}
      <button
        type="button"
        className="image-skill-image-model-picker__trigger"
        aria-haspopup="menu"
        aria-controls={menuId}
        aria-expanded={open}
        aria-label={hasOptions
          ? `图片生成模型，当前 ${selectedLabel}，中转 ${selected?.providerLabel ?? '图片生成服务'}，${modelAvailabilityLabel(selectedAvailability)}`
          : '暂无可用图片生成模型'}
        title={hasOptions
          ? `${selected?.detailLabel ?? config.model} · ${modelAvailabilityLabel(selectedAvailability)}`
          : '后台尚未开启可用的图片生成模型'}
        disabled={!hasOptions}
        onClick={() => setOpen((value) => !value)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            setOpen(true);
          }
        }}
      >
        {placement === 'header' ? <span>视觉模型</span> : null}
        <ImageIcon size={15} aria-hidden="true" />
        <strong>{selectedLabel}</strong>
        {placement === 'settings' ? <small>{selected?.providerLabel ?? '图片生成服务'}</small> : null}
        <ChevronDown size={15} aria-hidden="true" />
      </button>
      {placement === 'header' && !providerReady && onOpenApiSettings ? (
        <button
          type="button"
          className="image-skill-image-model-picker__service"
          onClick={onOpenApiSettings}
        >
          <CircleAlert size={14} aria-hidden="true" />
          图片服务未连接 · 去设置
        </button>
      ) : null}
      {placement === 'header' ? menu : null}
    </div>
  );
}
