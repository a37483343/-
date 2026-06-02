import { Brush, Eraser, Image as ImageIcon, Loader2, Scissors, Send, Sparkles } from 'lucide-react';
import type { CSSProperties } from 'react';
import type { CanvasGenerationConfig, ImageProviderConfig } from '../../../types';
import type { GenerateImageInput, ImageGenerationSize } from '../../../services/llm';
import { OPENAI_IMAGE_MODELS, normalizeOpenAIImageModel } from '../../../services/llm/openaiImageModels';
import type { ImageMaskTool } from './ImageMaskOverlay';

const aspectRatioOptions: CanvasGenerationConfig['aspectRatio'][] = [
  '1:1',
  '2:3',
  '3:2',
  '3:4',
  '4:3',
  '4:5',
  '5:4',
  '9:16',
  '16:9',
  '21:9',
];

const imageSizeOptions: ImageGenerationSize[] = ['1K', '2K', '4K'];
const geminiImageModels = ['nanobanana2', 'nano-banana-pro'];
const openAIImageModels = [...OPENAI_IMAGE_MODELS];

function canonicalGeminiImageModel(model?: string) {
  const cleanModel = model?.trim() ?? '';
  const compactModel = cleanModel.toLowerCase().replace(/[\s_-]+/g, '');
  if (
    compactModel === 'nanobanana2' ||
    compactModel === 'gemini3.1flashimagepreview' ||
    compactModel === 'gemini31flashimagepreview' ||
    compactModel === 'gemini2.5flashimage' ||
    compactModel === 'gemini25flashimage'
  ) {
    return 'nanobanana2';
  }
  if (compactModel === 'nanobananapro' || compactModel === 'gemini3proimagepreview') {
    return 'nano-banana-pro';
  }
  return cleanModel;
}

function canonicalImageEditModel(
  provider: ImageProviderConfig | undefined,
  model?: string,
  imageSize?: ImageGenerationSize,
) {
  if (provider?.type === 'gemini') {
    return canonicalGeminiImageModel(model);
  }
  if (provider?.type === 'openai') {
    return normalizeOpenAIImageModel(model, imageSize);
  }
  return model?.trim() ?? '';
}

function modelAllowedForProvider(provider: ImageProviderConfig, model: string) {
  if (provider.type === 'gemini') {
    return geminiImageModels.includes(model);
  }
  if (provider.type === 'openai') {
    return openAIImageModels.includes(model as (typeof openAIImageModels)[number]);
  }
  return Boolean(model);
}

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
  onProviderChange: (providerId: string) => void;
  onModelChange: (model: string) => void;
  onAspectRatioChange: (aspectRatio: CanvasGenerationConfig['aspectRatio']) => void;
  onImageSizeChange: (imageSize: ImageGenerationSize) => void;
  onEditModeChange: (mode: NonNullable<GenerateImageInput['editMode']>) => void;
  onMaskToolChange: (tool: ImageMaskTool) => void;
  onBrushSizeChange: (size: number) => void;
  onClearMask: () => void;
  onGenerate: () => void;
}

function uniqueModels(provider?: ImageProviderConfig, selectedModel?: string, imageSize?: ImageGenerationSize) {
  if (!provider) {
    return selectedModel?.trim() ? [selectedModel.trim()] : [];
  }
  const recommendedModels = provider.type === 'gemini'
    ? geminiImageModels
    : provider.type === 'openai'
      ? openAIImageModels
      : [];
  return Array.from(new Set([
    selectedModel ?? '',
    provider.model,
    ...(provider.modelList ?? []),
    ...recommendedModels,
  ]
    .map((model) => canonicalImageEditModel(provider, model, imageSize))
    .filter((model) => Boolean(model) && modelAllowedForProvider(provider, model))));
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
  const selectedProvider = providers.find((provider) => provider.id === selectedProviderId) ?? providers[0];
  const modelOptions = uniqueModels(selectedProvider, selectedModel, imageSize);
  const canonicalSelectedModel = canonicalImageEditModel(selectedProvider, selectedModel, imageSize);
  const selectedModelValue = modelOptions.includes(canonicalSelectedModel)
    ? canonicalSelectedModel
    : modelOptions[0] ?? '';

  return (
    <section className="image-edit-prompt-bar" aria-label="图片精修改图控制台">
      <div className="image-edit-tool-strip" role="toolbar" aria-label="改图模式">
        <span className="image-edit-tool-strip__mode">
          <Sparkles size={14} />
          智能改图
        </span>
        <button className={editMode === 'whole' ? 'is-active' : ''} type="button" onClick={() => onEditModeChange('whole')}>
          <ImageIcon size={14} />
          <span>整图</span>
        </button>
        <button
          className={editMode === 'region' ? 'is-active' : ''}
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
        <select
          value={selectedProvider?.id ?? ''}
          disabled={running || !providers.length}
          onChange={(event) => onProviderChange(event.target.value)}
          aria-label="图片提供商"
        >
          {providers.map((provider) => (
            <option key={provider.id} value={provider.id}>{provider.label}</option>
          ))}
        </select>
        <select
          value={selectedModelValue}
          disabled={running || !modelOptions.length}
          onChange={(event) => onModelChange(event.target.value)}
          aria-label="图片模型"
        >
          {modelOptions.map((model) => (
            <option key={model} value={model}>{model}</option>
          ))}
        </select>
        <select
          value={aspectRatio}
          disabled={running}
          onChange={(event) => onAspectRatioChange(event.target.value as CanvasGenerationConfig['aspectRatio'])}
          aria-label="画面比例"
        >
          {aspectRatioOptions.map((option) => (
            <option key={option} value={option}>{option}</option>
          ))}
        </select>
        <select
          value={imageSize}
          disabled={running}
          onChange={(event) => onImageSizeChange(event.target.value as ImageGenerationSize)}
          aria-label="图片清晰度"
        >
          {imageSizeOptions.map((option) => (
            <option key={option} value={option}>{option}</option>
          ))}
        </select>
      </div>

      <div className="image-edit-prompt-input-row">
        <textarea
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
