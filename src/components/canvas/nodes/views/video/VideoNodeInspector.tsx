import { CircleAlert, CircleCheck, Film, Link2 } from 'lucide-react';
import type { PointerEvent } from 'react';
import type { CanvasNodeData, VideoProviderConfig } from '../../../../../types';
import {
  legacyReferenceModeFromVideoOperation,
  normalizeVideoGenerationConfigV2,
} from '../../../../../video/domain/videoGenerationConfig';
import { inferVideoModelFamily } from '../../../../../video/models/videoModelRegistry';
import {
  videoModelDisplayLabel,
  videoModelOptionsForProviders,
  type VideoModelOption,
} from '../../shared/providerModelOptions';
import { CanvasVideoModelControls } from './CanvasVideoModelControls';

type GenerationConfig = NonNullable<CanvasNodeData['generationConfig']>;

interface VideoNodeInspectorProps {
  node: CanvasNodeData;
  videoProviders: VideoProviderConfig[];
  inputSummary?: { images: number; texts: number };
  referenceAssetCount?: number;
  onPatchNode: (id: string, patch: Partial<CanvasNodeData>) => void;
}

function stopInspectorInput(event: PointerEvent<HTMLElement>) {
  event.stopPropagation();
}

function providerStatusLabel(provider?: VideoProviderConfig) {
  if (!provider) return '未找到服务商';
  if (provider.status === 'success') return '连接正常';
  if (provider.status === 'error') return '连接失败';
  if (provider.status === 'loading') return '验证中';
  return '尚未验证';
}

function videoConfigPatch(config: GenerationConfig, video: NonNullable<GenerationConfig['video']>) {
  return {
    video,
    videoDurationSeconds: video.durationSeconds,
    videoAspectRatio: video.aspectRatio,
    videoResolution: video.resolution,
    videoGenerateAudio: video.generateAudio,
    videoWatermark: video.watermark,
    videoCameraFixed: video.cameraFixed,
    videoEnhancePrompt: video.enhancePrompt,
    videoReferenceMode: legacyReferenceModeFromVideoOperation(video.operation),
    aspectRatio: video.aspectRatio === 'adaptive' ? config.aspectRatio : video.aspectRatio,
  } satisfies Partial<GenerationConfig>;
}

export function VideoNodeInspector({
  node,
  videoProviders,
  inputSummary,
  referenceAssetCount = 0,
  onPatchNode,
}: VideoNodeInspectorProps) {
  const generationConfig = node.generationConfig;
  if (!generationConfig || generationConfig.mode !== 'video') return null;
  const config: GenerationConfig = generationConfig;

  const modelOptions = videoModelOptionsForProviders(videoProviders);
  const selectedProvider = videoProviders.find((provider) => provider.id === config.providerId) ??
    videoProviders.find((provider) => provider.model === config.model);
  const selectedFamily = config.video?.family ?? inferVideoModelFamily(config.model);
  const selectedOption = modelOptions.find((option) => (
    option.providerId === config.providerId &&
    (option.variantModels.includes(config.model) || option.family === selectedFamily)
  )) ?? modelOptions.find((option) => option.providerId === config.providerId);
  const providerReady = selectedProvider?.status === 'success';
  const connectedTextCount = inputSummary?.texts ?? 0;
  const connectedImageCount = Math.max(inputSummary?.images ?? 0, referenceAssetCount);

  function patchConfig(patch: Partial<GenerationConfig>) {
    const nextConfig: GenerationConfig = {
      ...config,
      ...patch,
      mode: 'video',
      providerId: patch.providerId ?? config.providerId,
      model: patch.model ?? config.model,
      aspectRatio: patch.aspectRatio ?? config.aspectRatio,
      imageSize: patch.imageSize ?? config.imageSize,
      count: patch.count ?? config.count,
      strength: patch.strength ?? config.strength,
    };
    onPatchNode(node.id, {
      generationConfig: nextConfig,
    });
  }

  function selectModel(option: VideoModelOption) {
    const video = normalizeVideoGenerationConfigV2({
      ...config.video,
      version: 2,
      family: option.family,
      variant: option.model,
      modelOptions: {
        ...config.video?.modelOptions,
        transport: option.protocol,
        available_variants: option.variantModels,
      },
    }, {
      ...config,
      model: option.model,
    });
    patchConfig({
      providerId: option.providerId,
      model: option.model,
      ...(video ? videoConfigPatch(config, video) : {}),
    });
  }

  return (
    <section className="canvas-video-inspector-editor" aria-label="视频生成参数">
      <div className="canvas-video-inspector-editor__model-row">
        <label className="canvas-video-inspector-field">
          <span>视频模型</span>
          <select
            value={selectedOption?.key ?? ''}
            aria-label="选择视频模型"
            onPointerDown={stopInspectorInput}
            onChange={(event) => {
              const option = modelOptions.find((candidate) => candidate.key === event.target.value);
              if (option) selectModel(option);
            }}
          >
            {modelOptions.map((option) => (
              <option key={option.key} value={option.key}>{option.detailLabel}</option>
            ))}
          </select>
        </label>
        <div className={`canvas-video-provider-status ${providerReady ? 'is-ready' : 'is-warning'}`}>
          {providerReady ? <CircleCheck size={16} /> : <CircleAlert size={16} />}
          <span>
            <strong>{selectedProvider?.label ?? videoModelDisplayLabel(config.model)}</strong>
            <small>{providerStatusLabel(selectedProvider)}</small>
          </span>
        </div>
      </div>

      <label className="canvas-video-inspector-prompt">
        <span>视频提示词</span>
        <textarea
          value={node.prompt ?? ''}
          placeholder="描述主体、动作、镜头、光线、场景和声音；也可以连接文本节点作为输入。"
          onPointerDown={stopInspectorInput}
          onChange={(event) => onPatchNode(node.id, { prompt: event.target.value })}
        />
      </label>

      <div className="canvas-video-inspector-inputs" aria-label="已连接输入">
        <span><Link2 size={14} />文本 {connectedTextCount}</span>
        <span><Film size={14} />图片/参考 {connectedImageCount}</span>
        <small>连接口仍保留在画布节点上，参数面板不会遮挡连线操作。</small>
      </div>

      <CanvasVideoModelControls
        config={config}
        onPatchConfig={patchConfig}
        onStopPointerDown={stopInspectorInput}
      />
    </section>
  );
}
