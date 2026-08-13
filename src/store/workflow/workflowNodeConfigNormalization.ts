import type {
  CanvasAgentConfig,
  CanvasGenerationConfig,
  CanvasNodeType,
  VideoReferenceRole,
} from '../../types';
import {
  normalizeAgentKnowledgeLimit,
  normalizeAgentKnowledgeScope,
} from '../../canvas/agent/agentKnowledgeConfig';
import {
  normalizeSeedanceDurationSeconds,
  normalizeSeedanceVideoAspectRatio,
  normalizeSeedanceVideoReferenceMode,
} from '../../services/seedanceVideoSpec';
import {
  createDefaultGenerationConfig,
  createDefaultTextGenerationConfig,
  createDefaultVideoGenerationConfig,
} from './workflowDefaults';
import {
  defaultImageProviders,
  normalizeProviderImageModel,
} from './workflowImageProviders';
import {
  normalizeVideoModel,
} from './workflowVideoProviders';
import {
  legacyReferenceModeFromVideoOperation,
  normalizeVideoGenerationConfigV2,
} from '../../video/domain/videoGenerationConfig';
import { normalizeCanvasImageSkillConfig } from '../../canvas/imageSkills/imageSkillRegistry';
import { MAX_IMAGE_GENERATION_COUNT } from '../../canvas/imageGenerationLimits';
import {
  finiteNumber,
  isRecord,
} from './workflowStateUtils';

export function normalizeGenerationConfig(
  config: Partial<CanvasGenerationConfig> | undefined,
  nodeType: CanvasNodeType,
  defaultConfig?: CanvasGenerationConfig,
) {
  const nodeFallback = nodeType === 'agent'
    ? { ...createDefaultTextGenerationConfig(), mode: 'agent' as const }
    : config?.mode === 'video'
      ? createDefaultVideoGenerationConfig()
    : config?.mode === 'text' || config?.mode === 'agent'
      ? createDefaultTextGenerationConfig()
      : createDefaultGenerationConfig();
  const fallback = defaultConfig ?? nodeFallback;

  if (!config || typeof config !== 'object') {
    return defaultConfig ? { ...defaultConfig } : undefined;
  }

  const mode = ['image', 'video', 'audio', 'text', 'agent'].includes(config.mode ?? '')
    ? config.mode as CanvasGenerationConfig['mode']
    : fallback.mode;
  const providerId = typeof config.providerId === 'string' && config.providerId.trim()
    ? config.providerId
    : fallback.providerId;
  const rawModel = typeof config.model === 'string' ? config.model : fallback.model;
  const imageProviderForModel = mode === 'image'
    ? defaultImageProviders.find((provider) => provider.id === providerId)
    : undefined;
  const aspectRatio = ['auto', '1:1', '2:3', '3:2', '3:4', '4:3', '4:5', '5:4', '9:16', '16:9', '21:9', '2:1', '1:2', '3:1', '1:3'].includes(config.aspectRatio ?? '')
    ? config.aspectRatio as CanvasGenerationConfig['aspectRatio']
    : fallback.aspectRatio;
  const imageSize = config.imageSize === '1K' || config.imageSize === '2K' || config.imageSize === '4K'
    ? config.imageSize
    : fallback.imageSize;
  const codexImageBackend = config.codexImageBackend === 'codex-native' || config.codexImageBackend === 'openai-image-api'
    ? config.codexImageBackend
    : undefined;
  const openAIImageProviderId = typeof config.openAIImageProviderId === 'string' && config.openAIImageProviderId.trim()
    ? config.openAIImageProviderId.trim()
    : undefined;
  const rawTargetDimensions = isRecord(config.targetDimensions) ? config.targetDimensions : undefined;
  const targetWidth = rawTargetDimensions ? finiteNumber(rawTargetDimensions.width, 0) : 0;
  const targetHeight = rawTargetDimensions ? finiteNumber(rawTargetDimensions.height, 0) : 0;
  const videoDurationSeconds = normalizeSeedanceDurationSeconds(config.videoDurationSeconds ?? fallback.videoDurationSeconds ?? 5);
  const videoAspectRatio = normalizeSeedanceVideoAspectRatio(config.videoAspectRatio ?? config.aspectRatio ?? fallback.videoAspectRatio ?? fallback.aspectRatio);
  const videoResolution = ['480p', '720p', '768p', '1080p', '2k', '4k'].includes(config.videoResolution ?? '')
    ? config.videoResolution
    : fallback.videoResolution ?? '720p';
  const videoReferenceMode = normalizeSeedanceVideoReferenceMode(config.videoReferenceMode ?? fallback.videoReferenceMode ?? 'text');

  const normalized: CanvasGenerationConfig = {
    mode,
    providerId,
    model: mode === 'image'
      ? imageProviderForModel
        ? normalizeProviderImageModel(imageProviderForModel, rawModel, fallback.model)
        : rawModel.trim() || fallback.model
      : mode === 'video'
        ? normalizeVideoModel(rawModel, fallback.model)
        : rawModel,
    aspectRatio,
    imageSize,
    count: Math.max(1, Math.min(MAX_IMAGE_GENERATION_COUNT, Math.round(finiteNumber(config.count, fallback.count)))),
    strength: Math.max(0, Math.min(100, Math.round(finiteNumber(config.strength, fallback.strength)))),
  };

  if (mode === 'video') {
    normalized.videoDurationSeconds = videoDurationSeconds;
    normalized.videoAspectRatio = videoAspectRatio;
    normalized.videoResolution = videoResolution;
    normalized.videoWatermark = Boolean(config.videoWatermark ?? fallback.videoWatermark ?? false);
    normalized.videoGenerateAudio = Boolean(config.videoGenerateAudio ?? fallback.videoGenerateAudio ?? false);
    normalized.videoCameraFixed = Boolean(config.videoCameraFixed ?? fallback.videoCameraFixed ?? false);
    normalized.videoEnhancePrompt = Boolean(config.videoEnhancePrompt ?? fallback.videoEnhancePrompt ?? false);
    normalized.videoUpsample = Boolean(config.videoUpsample ?? fallback.videoUpsample ?? false);
    normalized.videoReferenceMode = videoReferenceMode;
    if (isRecord(config.videoInputBindings)) {
      const supportedRoles = new Set<VideoReferenceRole>([
        'first_frame',
        'last_frame',
        'reference_image',
        'source_video',
        'reference_video',
        'source_audio',
        'reference_audio',
      ]);
      const videoInputBindings = Object.fromEntries(Object.entries(config.videoInputBindings)
        .filter((entry): entry is [string, VideoReferenceRole] => (
          Boolean(entry[0].trim()) && supportedRoles.has(entry[1] as VideoReferenceRole)
        ))
        .map(([assetId, role]) => [assetId.trim(), role]));
      if (Object.keys(videoInputBindings).length) {
        normalized.videoInputBindings = videoInputBindings;
      }
    }
    const video = normalizeVideoGenerationConfigV2(config.video, config);
    if (video) {
      normalized.video = video;
      normalized.model = video.variant;
      normalized.videoDurationSeconds = video.durationSeconds;
      normalized.videoAspectRatio = video.aspectRatio;
      normalized.videoResolution = video.resolution ?? normalized.videoResolution;
      normalized.videoWatermark = Boolean(video.watermark);
      normalized.videoGenerateAudio = Boolean(video.generateAudio);
      normalized.videoCameraFixed = Boolean(video.cameraFixed);
      normalized.videoEnhancePrompt = Boolean(video.enhancePrompt);
      normalized.videoReferenceMode = legacyReferenceModeFromVideoOperation(video.operation);
    }
  }

  if (codexImageBackend) {
    normalized.codexImageBackend = codexImageBackend;
  }

  if (openAIImageProviderId) {
    normalized.openAIImageProviderId = openAIImageProviderId;
  }

  if (mode === 'image') {
    normalized.imageInputMode = config.imageInputMode === 'reference' || config.imageInputMode === 'text'
      ? config.imageInputMode
      : fallback.imageInputMode ?? 'text';
    const imageSkill = normalizeCanvasImageSkillConfig(config.imageSkill);
    if (imageSkill) {
      normalized.imageSkill = imageSkill;
    }
  }

  if (targetWidth > 0 && targetHeight > 0) {
    normalized.targetDimensions = {
      width: Math.round(targetWidth),
      height: Math.round(targetHeight),
    };
  }

  if (Array.isArray(config.referenceAssetOrder)) {
    const referenceAssetOrder = Array.from(new Set(config.referenceAssetOrder.filter((assetId) => (
      typeof assetId === 'string' && assetId.trim()
    ))));
    if (referenceAssetOrder.length) {
      normalized.referenceAssetOrder = referenceAssetOrder;
    }
  }

  return normalized;
}

export function normalizeAgentConfig(config: Partial<CanvasAgentConfig> | undefined) {
  if (!config || typeof config !== 'object') {
    return undefined;
  }

  const engine = config.engine === 'codex-sidecar' || config.engine === 'native'
    ? config.engine
    : undefined;
  const codexAuthMode = config.codexAuthMode === 'independent' || config.codexAuthMode === 'default'
    ? config.codexAuthMode
    : undefined;
  const codexBaseUrl = typeof config.codexBaseUrl === 'string' && config.codexBaseUrl.trim()
    ? config.codexBaseUrl.trim()
    : undefined;
  const codexApiKey = typeof config.codexApiKey === 'string' && config.codexApiKey.trim()
    ? config.codexApiKey.trim()
    : undefined;
  const codexQuotaLabel = typeof config.codexQuotaLabel === 'string' && config.codexQuotaLabel.trim()
    ? config.codexQuotaLabel.trim()
    : undefined;
  const reasoningEffort = ['low', 'medium', 'high', 'xhigh', 'max'].includes(config.reasoningEffort ?? '')
    ? config.reasoningEffort as CanvasAgentConfig['reasoningEffort']
    : undefined;
  const speed = ['balanced', 'fast', 'thorough'].includes(config.speed ?? '')
    ? config.speed as CanvasAgentConfig['speed']
    : undefined;
  const model = typeof config.model === 'string' && config.model.trim()
    ? config.model.trim()
    : undefined;
  const codexSessionId = typeof config.codexSessionId === 'string' && config.codexSessionId.trim()
    ? config.codexSessionId.trim()
    : undefined;
  const knowledgeEnabled = typeof config.knowledgeEnabled === 'boolean'
    ? config.knowledgeEnabled
    : undefined;
  const knowledgeScope = config.knowledgeScope
    ? normalizeAgentKnowledgeScope(config.knowledgeScope)
    : undefined;
  const knowledgeLimit = typeof config.knowledgeLimit === 'number'
    ? normalizeAgentKnowledgeLimit(config.knowledgeLimit)
    : undefined;
  const knowledgeShowSources = typeof config.knowledgeShowSources === 'boolean'
    ? config.knowledgeShowSources
    : undefined;

  if (
    !engine &&
    !codexAuthMode &&
    !codexBaseUrl &&
    !codexApiKey &&
    !codexQuotaLabel &&
    !reasoningEffort &&
    !speed &&
    !model &&
    !codexSessionId &&
    knowledgeEnabled === undefined &&
    !knowledgeScope &&
    knowledgeLimit === undefined &&
    knowledgeShowSources === undefined
  ) {
    return undefined;
  }

  return {
    engine,
    codexAuthMode,
    codexBaseUrl,
    codexApiKey,
    codexQuotaLabel,
    reasoningEffort,
    speed,
    model,
    codexSessionId,
    knowledgeEnabled,
    knowledgeScope,
    knowledgeLimit,
    knowledgeShowSources,
  } satisfies CanvasAgentConfig;
}
