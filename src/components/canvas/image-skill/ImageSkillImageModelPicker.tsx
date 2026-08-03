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
  const selectedLabel = selected?.shortLabel ?? imageModelDisplayLabel(config.model) ?? '选择图片模型';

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

  const menu = open ? (
    <div id={menuId} className="image-skill-image-model-picker__menu" role="menu" aria-label="图片生成模型">
      {options.map((option) => {
        const isSelected = option.key === selected?.key;
        return (
          <button
            key={option.key}
            type="button"
            role="menuitemradio"
            aria-checked={isSelected}
            className={isSelected ? 'is-selected' : ''}
            data-image-model={option.model}
            onClick={() => {
              onChange({ providerId: option.providerId, model: option.model });
              setOpen(false);
            }}
          >
            <span>
              <strong>{option.shortLabel}</strong>
              <small>{option.modelIdLabel} / {option.providerLabel}</small>
            </span>
            {isSelected ? <CheckCircle2 size={15} aria-hidden="true" /> : null}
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
        aria-label={`图片生成模型，当前 ${selectedLabel}`}
        title={selected?.detailLabel ?? config.model}
        onClick={() => setOpen((value) => !value)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            setOpen(true);
          }
        }}
      >
        {placement === 'header' ? <span>模型</span> : null}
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
