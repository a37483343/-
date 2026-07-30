import {
  CheckCircle2,
  ChevronDown,
  Image as ImageIcon,
  Type,
  Video,
} from 'lucide-react';
import type { PointerEvent } from 'react';
import { useEffect, useRef } from 'react';
import type { ProviderConfig, ProviderType } from '../../../../../services/llm';
import { modelForTextProvider, type TextModelOption } from '../../../../../services/llm/textModels';
import {
  canonicalImageModel,
  imageModelDisplayLabel,
  isTextProviderConnected,
  textModelLabel,
  textModelOptionForSelection,
  textModelOptions,
  textProviderForOption,
  textProviderUnavailableMessage,
  videoModelDisplayLabel,
  type ImageModelOption,
  type VideoModelOption,
} from '../../shared/providerModelOptions';

function stopPickerPointerDown(event: PointerEvent<HTMLElement>) {
  event.stopPropagation();
}

export function TextModelPicker({
  selectedModel,
  selectedProviderType,
  providers,
  open,
  onOpenChange,
  onSelect,
  className = '',
}: {
  selectedModel: string;
  selectedProviderType?: ProviderType;
  providers: ProviderConfig[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: (option: TextModelOption) => void;
  className?: string;
}) {
  const pickerRef = useRef<HTMLDivElement | null>(null);
  const selectedOption = textModelOptionForSelection(selectedModel, selectedProviderType);
  const selectedProvider = selectedOption ? textProviderForOption(providers, selectedOption) : undefined;
  const selectedProviderModel = selectedOption
    ? modelForTextProvider(selectedProvider, selectedOption.model, selectedOption.model)
    : selectedProvider?.model;
  const selectedLabel = selectedOption?.label ?? textModelLabel(selectedModel);
  const selectedTitle = selectedOption
    ? `${selectedOption.label}${selectedProvider?.profileName ? ` / ${selectedProvider.profileName}` : ''}${selectedProviderModel ? ` / ${selectedProviderModel}` : ''}`
    : textModelLabel(selectedModel);

  useEffect(() => {
    if (!open) {
      return undefined;
    }

    function handlePointerDown(event: globalThis.PointerEvent) {
      if (!pickerRef.current?.contains(event.target as Node)) {
        onOpenChange(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onOpenChange(false);
      }
    }

    window.addEventListener('pointerdown', handlePointerDown, true);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown, true);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onOpenChange]);

  return (
    <div
      ref={pickerRef}
      className={`generator-select-shell generator-select-shell--model generator-select-shell--custom ${open ? 'is-open' : ''} ${className}`.trim()}
      title={selectedTitle}
      onPointerDown={stopPickerPointerDown}
    >
      <button
        type="button"
        className={`generator-model-trigger ${open ? 'is-open' : ''}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="选择大模型语言"
        onClick={() => onOpenChange(!open)}
      >
        <Type size={14} />
        <span className="generator-select-value">{selectedLabel}</span>
        <span className="select-caret" aria-hidden="true">
          <ChevronDown size={14} />
        </span>
      </button>
      {open ? (
        <div className="generator-model-menu" role="menu">
          {textModelOptions.map((option) => {
            const provider = textProviderForOption(providers, option);
            const connected = isTextProviderConnected(provider);
            const selected = option.model === selectedOption?.model || option.providerType === selectedOption?.providerType;
            return (
              <button
                key={option.providerType}
                type="button"
                role="menuitemradio"
                aria-checked={selected}
                aria-disabled={!connected}
                className={`${selected ? 'is-selected' : ''} ${connected ? '' : 'is-unavailable'}`.trim()}
                title={connected
                  ? `${provider?.profileName ?? option.label} / ${provider?.model ?? option.model}`
                  : textProviderUnavailableMessage(option, provider)}
                onClick={() => onSelect(option)}
              >
                <span className="generator-model-option-text">
                  <strong>{option.label}</strong>
                  <small>{connected ? modelForTextProvider(provider, option.model, option.model) : '未连接 API'}</small>
                </span>
                {selected ? <CheckCircle2 size={13} aria-hidden="true" /> : null}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

export function ImageModelPicker({
  selectedModel,
  selectedProviderId,
  options,
  open,
  onOpenChange,
  onSelect,
  className,
}: {
  selectedModel: string;
  selectedProviderId?: string;
  options: ImageModelOption[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: (option: ImageModelOption) => void;
  className?: string;
}) {
  const pickerRef = useRef<HTMLDivElement | null>(null);
  const canonicalSelectedModel = canonicalImageModel(selectedModel);
  const selectedOption = options.find((option) => (
    option.providerId === selectedProviderId && canonicalImageModel(option.model) === canonicalSelectedModel
  )) ?? options.find((option) => canonicalImageModel(option.model) === canonicalSelectedModel);

  useEffect(() => {
    if (!open) {
      return undefined;
    }

    function handlePointerDown(event: globalThis.PointerEvent) {
      if (!pickerRef.current?.contains(event.target as Node)) {
        onOpenChange(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onOpenChange(false);
      }
    }

    window.addEventListener('pointerdown', handlePointerDown, true);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown, true);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onOpenChange]);

  return (
    <div
      ref={pickerRef}
      className={`generator-select-shell generator-select-shell--model generator-select-shell--custom ${className ?? ''} ${open ? 'is-open' : ''}`.trim()}
      title={selectedOption?.detailLabel ?? `${imageModelDisplayLabel(selectedModel)} / ${canonicalSelectedModel}`}
      onPointerDown={stopPickerPointerDown}
    >
      <button
        type="button"
        className={`generator-model-trigger ${open ? 'is-open' : ''}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="图片模型"
        onClick={() => onOpenChange(!open)}
      >
        <ImageIcon size={14} />
        <span className="generator-select-value">{selectedOption?.shortLabel ?? imageModelDisplayLabel(selectedModel)}</span>
        <span className="select-caret" aria-hidden="true">
          <ChevronDown size={14} />
        </span>
      </button>
      {open ? (
        <div className="generator-model-menu generator-model-menu--image" role="menu">
          {options.map((option) => {
            const selected = option.key === selectedOption?.key;
            return (
              <button
                key={option.key}
                type="button"
                role="menuitemradio"
                aria-checked={selected}
                className={selected ? 'is-selected' : ''}
                onClick={() => onSelect(option)}
              >
                <span className="generator-model-option-text">
                  <strong>{option.shortLabel}</strong>
                  <small>{option.detailLabel}</small>
                </span>
                {selected ? <CheckCircle2 size={13} aria-hidden="true" /> : null}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

export function VideoModelPicker({
  selectedModel,
  selectedProviderId,
  options,
  open,
  onOpenChange,
  onSelect,
  className,
}: {
  selectedModel: string;
  selectedProviderId?: string;
  options: VideoModelOption[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: (option: VideoModelOption) => void;
  className?: string;
}) {
  const pickerRef = useRef<HTMLDivElement | null>(null);
  const selectedOption = options.find((option) => (
    option.providerId === selectedProviderId && option.variantModels.includes(selectedModel)
  )) ?? options.find((option) => option.variantModels.includes(selectedModel));

  useEffect(() => {
    if (!open) {
      return undefined;
    }

    function handlePointerDown(event: globalThis.PointerEvent) {
      if (!pickerRef.current?.contains(event.target as Node)) {
        onOpenChange(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onOpenChange(false);
      }
    }

    window.addEventListener('pointerdown', handlePointerDown, true);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown, true);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onOpenChange]);

  return (
    <div
      ref={pickerRef}
      className={`generator-select-shell generator-select-shell--model generator-select-shell--custom ${className ?? ''} ${open ? 'is-open' : ''}`.trim()}
      title={selectedOption?.detailLabel ?? selectedModel}
      onPointerDown={stopPickerPointerDown}
    >
      <button
        type="button"
        className={`generator-model-trigger ${open ? 'is-open' : ''}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="视频模型"
        onClick={() => onOpenChange(!open)}
      >
        <Video size={14} />
        <span className="generator-select-value">{selectedOption?.shortLabel ?? videoModelDisplayLabel(selectedModel)}</span>
        <span className="select-caret" aria-hidden="true">
          <ChevronDown size={14} />
        </span>
      </button>
      {open ? (
        <div className="generator-model-menu generator-model-menu--video" role="menu">
          {options.map((option) => {
            const selected = option.key === selectedOption?.key;
            return (
              <button
                key={option.key}
                type="button"
                role="menuitemradio"
                aria-checked={selected}
                className={selected ? 'is-selected' : ''}
                onClick={() => onSelect(option)}
              >
                <span className="generator-model-option-text">
                  <strong>{option.shortLabel}</strong>
                  <small>{option.detailLabel}</small>
                </span>
                {selected ? <CheckCircle2 size={13} aria-hidden="true" /> : null}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
