import type { MouseEvent, PointerEvent } from 'react';
import { Gem, Image as ImageIcon, Images, Loader2, Play, RulerDimensionLine, Sparkles } from 'lucide-react';
import type { ImageGenerationSize } from '../../../../../services/llm';
import type { CanvasGenerationConfig } from '../../../../../types';
import { CanvasSelectShell } from '../../../ui';

interface GeneratorModeSelectProps {
  mode: CanvasGenerationConfig['mode'];
  modeLabels: Record<CanvasGenerationConfig['mode'], string>;
  onModeChange: (mode: CanvasGenerationConfig['mode']) => void;
  onStopPointerDown: (event: PointerEvent<HTMLElement>) => void;
}

const GENERATOR_MODE_OPTIONS: readonly CanvasGenerationConfig['mode'][] = ['image', 'video', 'audio', 'text', 'agent'];

export function GeneratorModeSelect({
  mode,
  modeLabels,
  onModeChange,
  onStopPointerDown,
}: GeneratorModeSelectProps) {
  return (
    <CanvasSelectShell
      className="generator-select-shell generator-select-shell--mode"
      title={modeLabels[mode]}
      icon={<ImageIcon size={14} />}
      displayValue={modeLabels[mode]}
      selectValue={mode}
      ariaLabel="生成模式"
      onSelectPointerDown={onStopPointerDown}
      onValueChange={(value) => onModeChange(value as CanvasGenerationConfig['mode'])}
      options={GENERATOR_MODE_OPTIONS.map((option) => ({ value: option, label: modeLabels[option] }))}
    />
  );
}

interface GeneratorCodexBackendSelectProps {
  backend: NonNullable<CanvasGenerationConfig['codexImageBackend']>;
  onBackendChange: (backend: NonNullable<CanvasGenerationConfig['codexImageBackend']>) => void;
  onStopPointerDown: (event: PointerEvent<HTMLElement>) => void;
  title: string;
}

const CODEX_IMAGE_BACKEND_LABELS: Record<NonNullable<CanvasGenerationConfig['codexImageBackend']>, string> = {
  'codex-native': 'Codex 原生',
  'openai-image-api': 'GPT Image 2 API',
  'image-provider-api': 'Image Provider API',
};

const CODEX_IMAGE_BACKEND_OPTIONS = [
  { value: 'codex-native', label: CODEX_IMAGE_BACKEND_LABELS['codex-native'] },
  { value: 'openai-image-api', label: CODEX_IMAGE_BACKEND_LABELS['openai-image-api'] },
  { value: 'image-provider-api', label: CODEX_IMAGE_BACKEND_LABELS['image-provider-api'] },
];

export function GeneratorCodexBackendSelect({
  backend,
  onBackendChange,
  onStopPointerDown,
  title,
}: GeneratorCodexBackendSelectProps) {
  return (
    <CanvasSelectShell
      className="generator-select-shell generator-select-shell--custom generator-select-shell--backend"
      title={title}
      icon={<Sparkles size={14} />}
      displayValue={CODEX_IMAGE_BACKEND_LABELS[backend]}
      selectValue={backend}
      ariaLabel="Codex 生图后端"
      onSelectPointerDown={onStopPointerDown}
      onValueChange={(value) => onBackendChange(value as NonNullable<CanvasGenerationConfig['codexImageBackend']>)}
      options={CODEX_IMAGE_BACKEND_OPTIONS}
    />
  );
}

interface GeneratorAspectRatioSelectProps {
  displayAspectRatio: CanvasGenerationConfig['aspectRatio'];
  iconClassName: string;
  iconLabel: string;
  onAspectRatioChange: (aspectRatio: CanvasGenerationConfig['aspectRatio']) => void;
  onStopPointerDown: (event: PointerEvent<HTMLElement>) => void;
  visibleAspectRatios: readonly CanvasGenerationConfig['aspectRatio'][];
}

export function GeneratorAspectRatioSelect({
  displayAspectRatio,
  iconClassName,
  iconLabel,
  onAspectRatioChange,
  onStopPointerDown,
  visibleAspectRatios,
}: GeneratorAspectRatioSelectProps) {
  return (
    <CanvasSelectShell
      className="generator-select-shell generator-select-shell--ratio"
      title={`${iconLabel} ${displayAspectRatio}`}
      icon={<span className={iconClassName} aria-hidden="true" />}
      displayValue={displayAspectRatio}
      selectValue={displayAspectRatio}
      ariaLabel="图片比例"
      onSelectPointerDown={onStopPointerDown}
      onValueChange={(value) => onAspectRatioChange(value as CanvasGenerationConfig['aspectRatio'])}
      options={visibleAspectRatios.map((ratio) => ({ value: ratio, label: ratio }))}
    />
  );
}

interface GeneratorImageSizeSelectProps {
  apiImageSize: ImageGenerationSize;
  onImageSizeChange: (imageSize: ImageGenerationSize) => void;
  onStopPointerDown: (event: PointerEvent<HTMLElement>) => void;
  sizeOptions: readonly ImageGenerationSize[];
  targetDimensionsLabel: string;
}

export function GeneratorImageSizeSelect({
  apiImageSize,
  onImageSizeChange,
  onStopPointerDown,
  sizeOptions,
  targetDimensionsLabel,
}: GeneratorImageSizeSelectProps) {
  return (
    <CanvasSelectShell
      className="generator-select-shell generator-select-shell--size"
      title={`输出分辨率 ${apiImageSize} · ${targetDimensionsLabel}`}
      icon={<RulerDimensionLine size={14} />}
      displayValue={apiImageSize}
      selectValue={apiImageSize}
      ariaLabel="图片分辨率"
      onSelectPointerDown={onStopPointerDown}
      onValueChange={(value) => onImageSizeChange(value as ImageGenerationSize)}
      options={sizeOptions.map((size) => ({ value: size, label: size }))}
    />
  );
}

interface GeneratorCountSelectProps {
  count: number;
  countOptions: readonly number[];
  onCountChange: (count: number) => void;
  onStopPointerDown: (event: PointerEvent<HTMLElement>) => void;
}

export function GeneratorCountSelect({
  count,
  countOptions,
  onCountChange,
  onStopPointerDown,
}: GeneratorCountSelectProps) {
  return (
    <CanvasSelectShell
      className="generator-select-shell generator-select-shell--count"
      title={`生成 ${count} 张，超过 4 张会自动分批并发处理`}
      icon={<Images size={14} />}
      displayValue={`${count} 张`}
      selectValue={String(count)}
      ariaLabel="生成数量"
      onSelectPointerDown={onStopPointerDown}
      onValueChange={(value) => onCountChange(Number(value))}
      options={countOptions.map((option) => ({ value: String(option), label: `${option} 张` }))}
    />
  );
}

interface GeneratorCompactParameterStripProps {
  count: number;
  countOptions: readonly number[];
  displayAspectRatio: CanvasGenerationConfig['aspectRatio'];
  iconClassName: string;
  iconLabel: string;
  onAspectRatioChange: (aspectRatio: CanvasGenerationConfig['aspectRatio']) => void;
  onCountChange: (count: number) => void;
  onImageSizeChange: (imageSize: ImageGenerationSize) => void;
  onStopPointerDown: (event: PointerEvent<HTMLElement>) => void;
  selectedApiImageSize: ImageGenerationSize;
  showImageSizeSelect: boolean;
  sizeOptions: readonly ImageGenerationSize[];
  targetDimensionsLabel: string;
  visibleAspectRatios: readonly CanvasGenerationConfig['aspectRatio'][];
}

export function GeneratorCompactParameterStrip({
  count,
  countOptions,
  displayAspectRatio,
  iconClassName,
  iconLabel,
  onAspectRatioChange,
  onCountChange,
  onImageSizeChange,
  onStopPointerDown,
  selectedApiImageSize,
  showImageSizeSelect,
  sizeOptions,
  targetDimensionsLabel,
  visibleAspectRatios,
}: GeneratorCompactParameterStripProps) {
  return (
    <div
      className={`generator-compact-params ${showImageSizeSelect ? '' : 'generator-compact-params--two'}`.trim()}
      aria-label="图片参数"
    >
      <CanvasSelectShell
        className="generator-select-shell generator-compact-param generator-compact-param--ratio"
        title={`${iconLabel} ${displayAspectRatio}`}
        icon={<span className={iconClassName} aria-hidden="true" />}
        displayValue={displayAspectRatio}
        selectValue={displayAspectRatio}
        ariaLabel="图片比例"
        onSelectPointerDown={onStopPointerDown}
        onValueChange={(value) => onAspectRatioChange(value as CanvasGenerationConfig['aspectRatio'])}
        options={visibleAspectRatios.map((ratio) => ({ value: ratio, label: ratio }))}
      />
      {showImageSizeSelect ? (
        <CanvasSelectShell
          className="generator-select-shell generator-compact-param generator-compact-param--size"
          title={`输出分辨率 ${selectedApiImageSize} · ${targetDimensionsLabel}`}
          icon={<RulerDimensionLine size={14} />}
          displayValue={selectedApiImageSize}
          selectValue={selectedApiImageSize}
          ariaLabel="图片分辨率"
          onSelectPointerDown={onStopPointerDown}
          onValueChange={(value) => onImageSizeChange(value as ImageGenerationSize)}
          options={sizeOptions.map((size) => ({ value: size, label: size }))}
        />
      ) : null}
      <CanvasSelectShell
        className="generator-select-shell generator-compact-param generator-compact-param--count"
        title={`生成 ${count} 张，超过 4 张会自动分批并发处理`}
        icon={<Images size={14} />}
        displayValue={`${count}张`}
        selectValue={String(count)}
        ariaLabel="生成数量"
        onSelectPointerDown={onStopPointerDown}
        onValueChange={(value) => onCountChange(Number(value))}
        options={countOptions.map((option) => ({ value: String(option), label: `${option} 张` }))}
      />
    </div>
  );
}

interface GeneratorOutputMetricsProps {
  creditEstimate: number;
  count: number;
}

export function GeneratorOutputMetrics({
  creditEstimate,
  count,
}: GeneratorOutputMetricsProps) {
  const normalizedCount = Math.max(1, Number(count) || 1);
  const unitCredits = Math.max(1, Math.round(creditEstimate / normalizedCount));
  const estimateLabel = `\u5355\u5f20 ${unitCredits} \u00d7 ${normalizedCount}\u5f20 = ${creditEstimate}\u79ef\u5206`;

  return (
    <div
      className="generator-output-metrics generator-credit-estimate"
      title={estimateLabel}
      aria-label={estimateLabel}
    >
      <Gem size={14} aria-hidden="true" />
      <strong>{creditEstimate}</strong>
    </div>
  );
}

interface GeneratorSubmitButtonProps {
  canGenerate: boolean;
  generateTitle: string;
  label?: string;
  mode: CanvasGenerationConfig['mode'];
  onClick: (event: MouseEvent<HTMLButtonElement>) => void;
  onStopPointerDown: (event: PointerEvent<HTMLElement>) => void;
  running: boolean;
}

export function GeneratorSubmitButton({
  canGenerate,
  generateTitle,
  label,
  mode,
  onClick,
  onStopPointerDown,
  running,
}: GeneratorSubmitButtonProps) {
  const fallbackLabel = mode === 'agent' ? '运行 Agent' : mode === 'text' ? '生成' : '运行';
  const visibleLabel = label ?? fallbackLabel;

  return (
    <button
      className={`generate-submit ${!canGenerate ? 'is-unavailable' : ''} ${running ? 'is-running' : ''}`}
      type="button"
      disabled={running || !canGenerate}
      aria-disabled={!canGenerate}
      aria-label={visibleLabel}
      title={canGenerate ? visibleLabel : generateTitle}
      onPointerDown={onStopPointerDown}
      onClick={onClick}
    >
      {running ? <Loader2 className="is-spinning" size={18} /> : <Play size={17} fill="currentColor" />}
      <span className="generate-submit__label">{visibleLabel}</span>
    </button>
  );
}
