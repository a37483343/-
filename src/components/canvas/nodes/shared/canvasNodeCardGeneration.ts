import { isNodeRunning } from '../../../../canvas/features/execution/nodeRunState';
import { estimateImageGenerationCredits } from '../../../../canvas/imageGenerationCredits';
import { MAX_IMAGE_GENERATION_COUNT } from '../../../../services/imageGeneration';
import type { CanvasNodeData, ImageProviderConfig, VideoProviderConfig } from '../../../../types';

export function estimateImageCredits(config: NonNullable<CanvasNodeData['generationConfig']>) {
  return estimateImageGenerationCredits({
    count: config.count,
    imageSize: config.imageSize,
    model: config.model,
    providerId: config.providerId,
  }).totalCredits;
}

export function normalizeImageGenerationCount(count: number) {
  return Math.max(1, Math.min(MAX_IMAGE_GENERATION_COUNT, Math.round(count || 1)));
}

export function generationDisabledReason(
  node: CanvasNodeData,
  provider: ImageProviderConfig | undefined,
  config: CanvasNodeData['generationConfig'],
  inputSummary?: { images: number; texts: number },
  videoProvider?: VideoProviderConfig,
) {
  if (isNodeRunning(node.status)) {
    return config?.mode === 'video' ? '正在生成视频' : '正在生成图片';
  }
  if (!config || (config.mode !== 'image' && config.mode !== 'video')) {
    return '当前只支持图片或视频生成模式';
  }
  if (config.mode === 'video') {
    if (!videoProvider?.baseUrl.trim()) {
      return '请先在 API 设置中填写视频 API Base URL';
    }
    if (!videoProvider?.apiKey.trim()) {
      return '请先在 API 设置中填写视频 API Key';
    }
    if (!videoProvider?.model.trim() && !config.model.trim()) {
      return '请先选择视频生成模型';
    }
    if (!node.prompt?.trim() && !inputSummary?.texts && !inputSummary?.images) {
      return '请先填写生成描述，或连接文本/图片节点提供提示词';
    }
    return '生成视频';
  }
  const isCodexNativeImage = config.providerId === 'codex-sidecar' && config.codexImageBackend !== 'openai-image-api';
  const isCodexOpenAIImageApi = config.providerId === 'codex-sidecar' && config.codexImageBackend === 'openai-image-api';
  if (isCodexNativeImage) {
    if (!node.prompt?.trim() && !inputSummary?.texts && !inputSummary?.images) {
      return '请先填写生成描述，或连接文本/图片节点提供提示词';
    }
    return 'Codex 原生生成图片';
  }
  if (!provider?.baseUrl.trim()) {
    return config.providerId === 'codex-sidecar'
      ? '请先配置 OpenAI Image API Base URL'
      : '请先在 API 节点填写图片 API Base URL';
  }
  if (!provider?.apiKey.trim()) {
    return config.providerId === 'codex-sidecar'
      ? '请先配置 OpenAI Image API Key'
      : '请先在 API 节点填写图片 API Key';
  }
  if (!isCodexOpenAIImageApi && !provider?.model.trim() && !config.model.trim()) {
    return '请先选择图片生成模型';
  }
  if (!node.prompt?.trim() && !inputSummary?.texts && !inputSummary?.images) {
    return '请先填写生成描述，或连接文本/图片节点提供提示词';
  }
  return '生成图片';
}
