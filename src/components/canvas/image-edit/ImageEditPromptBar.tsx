import { Brush, ChevronDown, Eraser, Image as ImageIcon, Loader2, Scissors, Send, Sparkles } from 'lucide-react';
import type { CSSProperties } from 'react';
import type { CanvasGenerationConfig, ImageProviderConfig } from '../../../types';
import type { GenerateImageInput, ImageGenerationSize } from '../../../services/llm';
import { SELECTABLE_FIXED_IMAGE_ASPECT_RATIOS } from '../../../services/imageAspectRatios';
import type { ImageMaskTool } from './ImageMaskOverlay';
import { imageEditModelSelection, imageEditProviderChoices } from './imageEditModelChoices';

const aspectRatioOptions = SELECTABLE_FIXED_IMAGE_ASPECT_RATIOS;

const imageSizeOptions: ImageGenerationSize[] = ['1K', '2K', '4K'];
interface ImageEditPromptBarProps {
  prompt: string;
  running: boolean;
  disabled: boolean;
  disabledReason?: string;
  providers: ImageProviderConfig[];
  selectedProviderId?: string;
  selectedModel: string;
  aspectRatio: CanvasGenerationConfig['aspectRatio'];
  imageSize: ImageGenerationSize;
  editMode: NonNullable<GenerateImageInput['editMode']>;
  maskTool: ImageMaskTool;
  brushSize: number;
  hasMask: boolean;
  onPromptChange: (prompt: string) => void;
  onProviderChange: (providerId: string, model: string) => void;
  onModelChange: (model: string) => void;
  onAspectRatioChange: (aspectRatio: CanvasGenerationConfig['aspectRatio']) => void;
  onImageSizeChange: (imageSize: ImageGenerationSize) => void;
  onEditModeChange: (mode: NonNullable<GenerateImageInput['editMode']>) => void;
  onMaskToolChange: (tool: ImageMaskTool) => void;
  onBrushSizeChange: (size: number) => void;
  onClearMask: () => void;
  onGenerate: () => void;
}

function rangeProgressStyle(value: number, min: number, max: number): CSSProperties {
  const progress = ((value - min) / (max - min)) * 100;
  return { '--range-progress': `${Math.min(100, Math.max(0, progress))}%` } as CSSProperties;
}

export function ImageEditPromptBar({
  prompt,
  running,
  disabled,
  disabledReason,
  providers,
  selectedProviderId,
  selectedModel,
  aspectRatio,
  imageSize,
  editMode,
  maskTool,
  brushSize,
  hasMask,
  onPromptChange,
  onProviderChange,
  onModelChange,
  onAspectRatioChange,
  onImageSizeChange,
  onEditModeChange,
  onMaskToolChange,
  onBrushSizeChange,
  onClearMask,
  onGenerate,
}: ImageEditPromptBarProps) {
  const providerChoices = imageEditProviderChoices(providers);
  const selection = imageEditModelSelection(providerChoices, selectedProviderId, selectedModel);

  return (
    <section className="image-edit-prompt-bar" data-testid="image-edit-prompt-bar" aria-label="图片精修改图控制台">
      <div className="image-edit-tool-strip" role="toolbar" aria-label="改图模式">
        <span className="image-edit-tool-strip__mode">
          <Sparkles size={14} />
          智能改图
        </span>
        <button className={editMode === 'whole' ? 'is-active' : ''} data-testid="image-edit-mode-whole" type="button" onClick={() => onEditModeChange('whole')}>
          <ImageIcon size={14} />
          <span>整图</span>
        </button>
        <button
          className={editMode === 'region' ? 'is-active' : ''}
          data-testid="image-edit-mode-region"
          type="button"
          title="用画笔标出局部改图区域"
          onClick={() => {
            onEditModeChange('region');
            onMaskToolChange('brush');
          }}
        >
          <Scissors size={14} />
          <span>局部</span>
        </button>
        <button
          className={editMode === 'brush' && maskTool === 'brush' ? 'is-active' : ''}
          data-testid="image-edit-mode-brush"
          type="button"
          title="绘制蒙版区域"
          onClick={() => {
            onEditModeChange('brush');
            onMaskToolChange('brush');
          }}
        >
          <Brush size={14} />
          <span>画笔</span>
        </button>
        <button
          className={editMode !== 'whole' && maskTool === 'eraser' ? 'is-active' : ''}
          data-testid="image-edit-mode-eraser"
          type="button"
          title="擦除蒙版区域"
          onClick={() => {
            onEditModeChange(editMode === 'whole' ? 'brush' : editMode);
            onMaskToolChange('eraser');
          }}
        >
          <Eraser size={14} />
          <span>橡皮</span>
        </button>
        {editMode !== 'whole' ? (
          <label className="image-edit-brush-size">
            <span>笔刷</span>
            <input
              type="range"
              min={8}
              max={120}
              value={brushSize}
              style={rangeProgressStyle(brushSize, 8, 120)}
              onChange={(event) => onBrushSizeChange(Number(event.target.value))}
            />
            <strong>{brushSize}</strong>
          </label>
        ) : null}
        {editMode !== 'whole' ? (
          <button type="button" disabled={!hasMask} onClick={onClearMask}>
            清空蒙版
          </button>
        ) : null}
        <small>{editMode === 'whole' ? '当前先输出新节点图层，不覆盖原图' : hasMask ? '只改蒙版区域，结果保存为新图层' : '请在画面上涂出需要修改的区域'}</small>
      </div>

      <div className="image-edit-control-row">
        <label className="image-edit-select image-edit-select--wide">
          <select
            data-testid="image-edit-provider-select"
            value={selection.provider?.key ?? ''}
            disabled={running || !providerChoices.length}
            onChange={(event) => {
              const provider = providerChoices.find((choice) => choice.key === event.target.value);
              const model = provider?.models[0];
              if (provider && model) onProviderChange(provider.providerId, model.model);
            }}
            aria-label="图片中转服务"
          >
            {providerChoices.map((provider) => (
              <option key={provider.key} value={provider.key}>{provider.label}</option>
            ))}
          </select>
          <ChevronDown size={14} aria-hidden="true" />
        </label>
        <label className="image-edit-select image-edit-select--wide">
          <select
            data-testid="image-edit-model-select"
            value={selection.model?.key ?? ''}
            disabled={running || !selection.provider?.models.length}
            onChange={(event) => {
              const model = selection.provider?.models.find((choice) => choice.key === event.target.value);
              if (model) onModelChange(model.model);
            }}
            aria-label="图片模型"
          >
            {selection.provider?.models.map((model) => (
              <option key={model.key} value={model.key}>
                {model.label} / {model.modelIdLabel}{model.ready ? '' : '（未就绪）'}
              </option>
            ))}
          </select>
          <ChevronDown size={14} aria-hidden="true" />
        </label>
        <label className="image-edit-select image-edit-select--compact">
          <select
            data-testid="image-edit-aspect-ratio-select"
            value={aspectRatio}
            disabled={running}
            onChange={(event) => onAspectRatioChange(event.target.value as CanvasGenerationConfig['aspectRatio'])}
            aria-label="画面比例"
          >
            {aspectRatioOptions.map((option) => (
              <option key={option} value={option}>{option}</option>
            ))}
          </select>
          <ChevronDown size={14} aria-hidden="true" />
        </label>
        <label className="image-edit-select image-edit-select--compact">
          <select
            data-testid="image-edit-size-select"
            value={imageSize}
            disabled={running}
            onChange={(event) => onImageSizeChange(event.target.value as ImageGenerationSize)}
            aria-label="图片清晰度"
          >
            {imageSizeOptions.map((option) => (
              <option key={option} value={option}>{option}</option>
            ))}
          </select>
          <ChevronDown size={14} aria-hidden="true" />
        </label>
      </div>

      <div className="image-edit-prompt-input-row">
        <textarea
          data-testid="image-edit-prompt-input"
          value={prompt}
          disabled={running}
          rows={2}
          placeholder="描述你想怎么改这张图..."
          onChange={(event) => onPromptChange(event.target.value)}
          onKeyDown={(event) => {
            if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
              event.preventDefault();
              onGenerate();
            }
          }}
        />
        <button
          className="image-edit-submit"
          data-testid="image-edit-generate"
          type="button"
          disabled={disabled || running}
          title={running ? '正在生成，请稍候' : disabledReason ?? (editMode === 'whole' ? '开始整图参考改图' : '开始局部蒙版改图')}
          onClick={onGenerate}
        >
          {running ? <Loader2 className="is-spinning" size={18} /> : <Send size={18} />}
        </button>
      </div>
    </section>
  );
}
