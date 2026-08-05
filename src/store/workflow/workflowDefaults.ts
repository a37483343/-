import type {
  CanvasGenerationConfig,
  CanvasNodeData,
  CanvasNodeType,
  CanvasPrefs,
  CanvasSize,
} from '../../types';
import {
  ECOMMERCE_POSTER_NODE_TYPE,
  ECOMMERCE_POSTER_PROMPT,
} from '../../canvas/metaInstructionKinds';
import {
  defaultImageProvider,
  defaultImageProviders,
} from './workflowImageProviders';
import {
  defaultVideoProvider,
  defaultVideoProviders,
} from './workflowVideoProviders';
import { SEEDANCE_VIDEO_DEFAULT_DURATION_SECONDS } from '../../services/seedanceVideoSpec';
import {
  createDefaultVideoGenerationConfigV2,
  legacyReferenceModeFromVideoOperation,
} from '../../video/domain/videoGenerationConfig';
import { inferVideoModelFamily } from '../../video/models/videoModelRegistry';

export const MAX_PERSISTED_CANVAS_COORDINATE = 1_000_000_000;
export const MIN_PERSISTED_CANVAS_ZOOM = 0.01;
export const MAX_PERSISTED_CANVAS_ZOOM = 1.8;
export const MAX_PERSISTED_NODE_SIZE: CanvasSize = { width: 1400, height: 1200 };
export const COLLAPSED_IMAGE_PREVIEW_SIZE: CanvasSize = { width: 360, height: 96 };
export const RECOVERY_VIEWPORT_SIZE: CanvasSize = { width: 1440, height: 900 };
export const RECOVERY_VIEWPORT_PADDING = 180;
export const MAX_CANVAS_UNDO_HISTORY = 80;

export const defaultCanvasPrefs: CanvasPrefs = {
  compactTopbar: false,
  reduceTransparency: false,
  showMinimap: true,
};

export const canvasNodeTypes = new Set<string>([
  'prompt',
  ECOMMERCE_POSTER_NODE_TYPE,
  'model-call',
  'result',
  'text-organize',
  'media-prompt',
  'api',
  'text',
  'image',
  'smart-layer',
  'shotblock',
  'video',
  'audio',
  'agent',
  'generator',
]);

export function createDefaultGenerationConfig(providerId = defaultImageProviders[0].id): CanvasGenerationConfig {
  const provider = defaultImageProviders.find((item) => item.id === providerId) ?? defaultImageProvider;
  return {
    mode: 'image',
    providerId,
    model: provider.model,
    aspectRatio: '16:9',
    imageSize: '2K',
    count: 1,
    strength: 85,
    imageInputMode: 'text',
  };
}

export function createDefaultTextGenerationConfig(providerId = 'openai-main'): CanvasGenerationConfig {
  return {
    mode: 'text',
    providerId,
    model: 'gpt-5.5',
    aspectRatio: '16:9',
    imageSize: '2K',
    count: 1,
    strength: 85,
  };
}

export function createDefaultVideoGenerationConfig(providerId = defaultVideoProviders[0].id): CanvasGenerationConfig {
  const provider = defaultVideoProviders.find((item) => item.id === providerId) ?? defaultVideoProvider;
  const family = provider.family ?? inferVideoModelFamily(provider.model) ?? 'seedance2';
  const video = createDefaultVideoGenerationConfigV2(family, provider.model);
  return {
    mode: 'video',
    providerId,
    model: provider.model,
    aspectRatio: '16:9',
    videoAspectRatio: video.aspectRatio,
    imageSize: '2K',
    count: 1,
    strength: 85,
    videoDurationSeconds: video.durationSeconds ?? SEEDANCE_VIDEO_DEFAULT_DURATION_SECONDS,
    videoResolution: video.resolution ?? '720p',
    videoWatermark: video.watermark ?? false,
    videoGenerateAudio: video.generateAudio ?? false,
    videoCameraFixed: video.cameraFixed ?? false,
    videoEnhancePrompt: video.enhancePrompt ?? false,
    videoUpsample: false,
    videoReferenceMode: legacyReferenceModeFromVideoOperation(video.operation),
    video,
  };
}

export function nodeDefaults(type: CanvasNodeType) {
  const defaults: Record<CanvasNodeType, Pick<CanvasNodeData, 'title' | 'size' | 'prompt' | 'generationConfig'>> = {
    prompt: {
      title: 'Prompt 节点',
      size: { width: 560, height: 315 },
      prompt: '在这里输入 Prompt...',
      generationConfig: createDefaultTextGenerationConfig(),
    },
    [ECOMMERCE_POSTER_NODE_TYPE]: {
      title: '电商海报通用节点',
      size: { width: 600, height: 420 },
      prompt: ECOMMERCE_POSTER_PROMPT,
      generationConfig: {
        ...createDefaultTextGenerationConfig(),
        aspectRatio: '9:16',
        count: 5,
      },
    },
    'model-call': {
      title: '模型调用节点',
      size: { width: 560, height: 315 },
      prompt: '',
      generationConfig: createDefaultGenerationConfig(),
    },
    result: {
      title: '结果节点',
      size: { width: 560, height: 315 },
      prompt: '',
    },
    'text-organize': {
      title: '文本整理节点',
      size: { width: 520, height: 292 },
      prompt: '整理、改写或结构化上游文本...',
    },
    'media-prompt': {
      title: '图片/视频提示词节点',
      size: { width: 520, height: 292 },
      prompt: '占位节点：用于沉淀图片或视频生成提示词...',
    },
    api: {
      title: 'API 设置',
      size: { width: 580, height: 660 },
      prompt: '',
    },
    text: {
      generationConfig: createDefaultTextGenerationConfig(),
      title: '文本',
      size: { width: 560, height: 315 },
      prompt: '在这里输入文本内容...',
    },
    image: {
      title: '图片预览节点',
      size: { width: 640, height: 420 },
    },
    'smart-layer': {
      title: '智能分层',
      size: { width: 640, height: 420 },
    },
    shotblock: {
      title: 'Shotblock 3D storyboard',
      size: { width: 560, height: 360 },
      prompt: '',
    },
    video: {
      title: '视频',
      size: { width: 520, height: 292 },
      prompt: '',
      generationConfig: createDefaultVideoGenerationConfig(),
    },
    audio: {
      title: '音频',
      size: { width: 460, height: 260 },
      prompt: '音频生成能力将在下一阶段接入。',
    },
    agent: {
      title: 'Agent',
      size: { width: 430, height: 236 },
      generationConfig: {
        ...createDefaultTextGenerationConfig(),
        mode: 'agent',
      },
      prompt: 'Agent 节点用于后续自动化编排。',
    },
    generator: {
      title: '图片生成',
      size: { width: 560, height: 315 },
      prompt: '',
      generationConfig: createDefaultGenerationConfig(),
    },
  };

  return defaults[type];
}
