import {
  generateVideo,
  videoProviderConfigurationIssue,
  type CanvasVideoMediaInput,
} from '../../../services/videoGeneration';
import {
  SEEDANCE_VIDEO_REFERENCE_LIMITS,
  normalizeSeedanceDurationSeconds,
  normalizeSeedanceVideoAspectRatio,
  normalizeSeedanceVideoReferenceMode,
} from '../../../services/seedanceVideoSpec';
import type {
  CanvasNodeData,
  CanvasRunContext,
  CanvasRunResult,
  VideoGenerationOperation,
} from '../../../types';
import {
  createAssetId,
  saveImageAsset,
  type ImageAssetRecord,
} from '../../../utils/assetRepository';
import { withVideoFileExtension } from '../../../utils/imageAssetNaming';
import { normalizeVideoGenerationConfigV2 } from '../../../video/domain/videoGenerationConfig';
import { validateVideoGenerationInputs } from '../../../video/domain/videoInputValidation';
import { createCanvasRuntimeId } from '../runtimeIds';
import {
  canvasGeneratorPromptError,
  resolveCanvasGeneratorInputs,
  resolveCanvasVideoProvider,
} from '../../runtime';

const CANVAS_VIDEO_ASSET_SAVE_TIMEOUT_MS = 60000;

function canvasVideoErrorMessage(error: unknown) {
  if (typeof DOMException !== 'undefined' && error instanceof DOMException) {
    return `${error.name}: ${error.message || 'Local video storage failed'}`;
  }
  if (error instanceof Error) {
    return error.message || error.name;
  }
  return 'Unknown error';
}

function withCanvasVideoTimeout<T>(promise: Promise<T>, timeoutMs: number, message: string): Promise<T> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timeoutId = globalThis.setTimeout(() => {
      if (settled) {
        return;
      }
      settled = true;
      reject(new Error(message));
    }, timeoutMs);

    promise.then(
      (value) => {
        if (settled) {
          return;
        }
        settled = true;
        globalThis.clearTimeout(timeoutId);
        resolve(value);
      },
      (error) => {
        if (settled) {
          return;
        }
        settled = true;
        globalThis.clearTimeout(timeoutId);
        reject(error);
      },
    );
  });
}

export function canvasVideoMediaFromReferenceImages(
  referenceImages: ImageAssetRecord[],
  mode: NonNullable<CanvasNodeData['generationConfig']>['videoReferenceMode'] = 'text',
): CanvasVideoMediaInput[] {
  const referenceMode = normalizeSeedanceVideoReferenceMode(mode);
  if (referenceMode === 'text') {
    return [];
  }
  const images = referenceImages
    .filter((asset) => asset.mimeType.startsWith('image/') && asset.dataUrl.startsWith('data:image/'))
    .slice(0, referenceMode === 'omni-reference' ? SEEDANCE_VIDEO_REFERENCE_LIMITS.images : 2);

  if (referenceMode === 'omni-reference') {
    return images.map((asset) => ({
      kind: 'image',
      url: asset.dataUrl,
      role: 'reference_image',
      name: asset.name,
      mimeType: asset.mimeType,
    }));
  }

  return images.map((asset, index) => ({
    kind: 'image',
    url: asset.dataUrl,
    role: index === 0 ? 'first_frame' : 'last_frame',
    name: asset.name,
    mimeType: asset.mimeType,
  }));
}

export function canvasVideoMediaFromInputs(
  inputs: {
    referenceImages: ImageAssetRecord[];
    referenceVideos: ImageAssetRecord[];
    referenceAudios: ImageAssetRecord[];
  },
  operation: VideoGenerationOperation,
  legacyMode: NonNullable<CanvasNodeData['generationConfig']>['videoReferenceMode'] = 'text',
  options: { preferSourceVideoUrl?: boolean; sourceProviderId?: string } = {},
): CanvasVideoMediaInput[] {
  const imageMode = operation === 'first-last-frame'
    ? 'first-last'
    : operation === 'image-to-video' || operation === 'reference-to-video' || operation === 'motion-control'
      ? 'omni-reference'
      : legacyMode;
  const images = canvasVideoMediaFromReferenceImages(inputs.referenceImages, imageMode);
  if (operation === 'image-to-video' && images[0]) {
    images[0] = { ...images[0], role: 'first_frame' };
  }
  const videos = inputs.referenceVideos.slice(0, 3).map((asset) => ({
    kind: 'video' as const,
    url: options.preferSourceVideoUrl &&
      asset.sourceUrl &&
      (!options.sourceProviderId || asset.sourceProviderId === options.sourceProviderId)
      ? asset.sourceUrl
      : asset.dataUrl,
    role: operation === 'video-edit' || operation === 'video-extend' || operation === 'motion-control' || operation === 'lip-sync'
      ? 'source_video' as const
      : 'reference_video' as const,
    name: asset.name,
    mimeType: asset.mimeType,
  }));
  const audios = inputs.referenceAudios.slice(0, 3).map((asset) => ({
    kind: 'audio' as const,
    url: asset.dataUrl,
    role: operation === 'lip-sync' ? 'source_audio' as const : 'reference_audio' as const,
    name: asset.name,
    mimeType: asset.mimeType,
  }));
  return [...images, ...videos, ...audios];
}

interface RunCanvasVideoGenerationOptions {
  promptRequiredMessage: string;
  startedMessage?: string;
}

export async function runCanvasVideoGeneration(
  node: CanvasNodeData,
  context: CanvasRunContext,
  options: RunCanvasVideoGenerationOptions,
): Promise<CanvasRunResult> {
  const config = node.generationConfig;
  if (!config || config.mode !== 'video') {
    return { ok: false, error: 'This runner only supports video generation mode.' };
  }

  const provider = resolveCanvasVideoProvider(context, config);
  const providerIssue = videoProviderConfigurationIssue(provider);
  if (providerIssue) {
    return {
      ok: false,
      error: providerIssue,
    };
  }

  const { prompt, referenceImages, referenceVideos, referenceAudios } = await resolveCanvasGeneratorInputs(node, context);
  context.throwIfCancelled?.();

  const model = config.model || provider.model;
  const referenceMode = normalizeSeedanceVideoReferenceMode(config.videoReferenceMode ?? 'text');
  const videoConfig = normalizeVideoGenerationConfigV2(config.video, { ...config, model });
  if (!videoConfig) {
    return { ok: false, error: `Unsupported video model: ${model}. Only VEO3, Seedance 2.0, Kling, and Grok are available.` };
  }
  const operation = videoConfig.operation;
  if (videoConfig.family === 'veo3' && operation === 'video-extend') {
    const sourceVideo = referenceVideos[0];
    if (
      !sourceVideo?.sourceUrl ||
      sourceVideo.sourceProviderId !== provider.id ||
      !sourceVideo.sourceModel?.toLowerCase().startsWith('veo-3')
    ) {
      return {
        ok: false,
        error: 'VEO extension requires a video generated earlier by the same Google VEO provider. Uploaded or third-party videos cannot be extended.',
      };
    }
  }
  const media = canvasVideoMediaFromInputs(
    { referenceImages, referenceVideos, referenceAudios },
    operation,
    referenceMode,
    {
      preferSourceVideoUrl: videoConfig.family === 'veo3' && operation === 'video-extend',
      sourceProviderId: provider.id,
    },
  );
  const inputValidation = validateVideoGenerationInputs(videoConfig, {
    images: media.filter((item) => item.kind === 'image').length,
    videos: media.filter((item) => item.kind === 'video').length,
    audios: media.filter((item) => item.kind === 'audio').length,
  });
  if (!inputValidation.ok) {
    return { ok: false, error: inputValidation.errors.join(' ') };
  }
  if (operation === 'text-to-video') {
    const promptError = canvasGeneratorPromptError(prompt, options.promptRequiredMessage);
    if (promptError) {
      return { ok: false, error: promptError };
    }
  }
  const startedAt = new Date().toISOString();
  context.updateNode(node.id, { status: 'running', error: undefined });
  context.addLog({
    id: createCanvasRuntimeId('log'),
    nodeId: 'output',
    providerName: provider.label,
    model,
    status: 'started',
    message: options.startedMessage ?? `Starting video generation: ${node.title}`,
    startedAt,
  });

  const result = await generateVideo(provider, {
    prompt,
    model,
    seed: videoConfig.seed,
    operation,
    durationSeconds: videoConfig.durationSeconds ?? normalizeSeedanceDurationSeconds(config.videoDurationSeconds ?? 5),
    aspectRatio: videoConfig.aspectRatio ?? normalizeSeedanceVideoAspectRatio(config.videoAspectRatio ?? config.aspectRatio),
    resolution: videoConfig.resolution ?? config.videoResolution ?? '720p',
    qualityMode: videoConfig.qualityMode,
    referenceMode,
    media,
    options: {
      watermark: config.videoWatermark,
      generateAudio: config.videoGenerateAudio,
      cameraFixed: config.videoCameraFixed,
      enhancePrompt: config.videoEnhancePrompt,
      upsample: config.videoUpsample,
      webSearch: videoConfig.webSearch,
      negativePrompt: videoConfig.negativePrompt,
      modelOptions: videoConfig.modelOptions,
    },
  }, {
    signal: context.signal,
    projectId: context.projectId,
    nodeId: node.id,
  });
  context.throwIfCancelled?.();

  const endedAt = new Date().toISOString();
  if (!result.ok || !result.videos?.length) {
    const error = result.error ?? 'Video generation failed.';
    context.addLog({
      id: createCanvasRuntimeId('log'),
      nodeId: 'output',
      providerName: provider.label,
      model,
      status: 'failed',
      message: 'Video generation failed',
      startedAt,
      endedAt,
      durationMs: Date.parse(endedAt) - Date.parse(startedAt),
      error,
    });
    return { ok: false, error };
  }

  let assets: ImageAssetRecord[];
  let lastFrameAssets: ImageAssetRecord[] = [];
  try {
    assets = await Promise.all(result.videos.map((video, index) => withCanvasVideoTimeout((async () => {
      const now = new Date().toISOString();
      const asset: ImageAssetRecord = {
        id: createAssetId('video'),
        name: withVideoFileExtension(video.name, video.mimeType, `generated-video-${index + 1}`),
        mimeType: video.mimeType || 'video/mp4',
        dataUrl: video.dataUrl,
        sourceUrl: video.url,
        sourceProviderId: provider.id,
        sourceModel: model,
        sourceTaskId: result.taskId,
        createdAt: now,
      };
      await saveImageAsset(asset);
      return asset;
    })(), CANVAS_VIDEO_ASSET_SAVE_TIMEOUT_MS, `Generated video ${index + 1} timed out while saving to local storage.`)));
    lastFrameAssets = await Promise.all((result.lastFrames ?? []).map((frame, index) => withCanvasVideoTimeout((async () => {
      const now = new Date().toISOString();
      const asset: ImageAssetRecord = {
        id: createAssetId('video-last-frame'),
        name: frame.name || `generated-last-frame-${index + 1}.png`,
        mimeType: frame.mimeType || 'image/png',
        dataUrl: frame.dataUrl,
        sourceUrl: frame.url,
        sourceProviderId: provider.id,
        sourceModel: model,
        sourceTaskId: result.taskId,
        createdAt: now,
      };
      await saveImageAsset(asset);
      return asset;
    })(), CANVAS_VIDEO_ASSET_SAVE_TIMEOUT_MS, `Generated last frame ${index + 1} timed out while saving to local storage.`)));
    context.throwIfCancelled?.();
  } catch (error) {
    const saveError = `Video generation succeeded, but saving the generated video failed: ${canvasVideoErrorMessage(error)}`;
    context.addLog({
      id: createCanvasRuntimeId('log'),
      nodeId: 'output',
      providerName: provider.label,
      model,
      status: 'failed',
      message: 'Video save failed',
      startedAt,
      endedAt,
      durationMs: Date.parse(endedAt) - Date.parse(startedAt),
      error: saveError,
    });
    return { ok: false, error: saveError };
  }

  const historyItems = assets.map((asset) => ({
    id: createCanvasRuntimeId('history'),
    assetId: asset.id,
    mediaType: 'video' as const,
    providerLabel: provider.label,
    model,
    requestedModel: config.model,
    routedModel: model,
    prompt,
    aspectRatio: config.aspectRatio,
    imageSize: config.imageSize,
    createdAt: asset.createdAt,
    startedAt,
    endedAt,
    durationMs: Date.parse(endedAt) - Date.parse(startedAt),
    status: 'success' as const,
  }));

  context.addLog({
    id: createCanvasRuntimeId('log'),
    nodeId: 'output',
    providerName: provider.label,
    model,
    status: 'success',
    message: `Video generation completed: ${assets.length} video(s)${lastFrameAssets.length ? ` and ${lastFrameAssets.length} last frame(s)` : ''}.`,
    startedAt,
    endedAt,
    durationMs: Date.parse(endedAt) - Date.parse(startedAt),
  });

  return {
    ok: true,
    outputs: {
      videoAssetIds: assets.map((asset) => asset.id),
      lastFrameAssetIds: lastFrameAssets.map((asset) => asset.id),
      generationHistory: historyItems,
    },
  };
}
