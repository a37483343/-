import { generateVideo, type CanvasVideoMediaInput } from '../../../services/videoGeneration';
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
} from '../../../types';
import {
  createAssetId,
  saveImageAsset,
  type ImageAssetRecord,
} from '../../../utils/assetRepository';
import { withVideoFileExtension } from '../../../utils/imageAssetNaming';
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
  if (!provider || !provider.apiKey.trim() || !provider.baseUrl.trim()) {
    return {
      ok: false,
      error: 'Please configure video API Base URL and API Key first.',
    };
  }

  const { prompt, referenceImages } = await resolveCanvasGeneratorInputs(node, context);
  context.throwIfCancelled?.();
  const promptError = canvasGeneratorPromptError(prompt, options.promptRequiredMessage);
  if (promptError) {
    return { ok: false, error: promptError };
  }

  const model = config.model || provider.model;
  const referenceMode = normalizeSeedanceVideoReferenceMode(config.videoReferenceMode ?? 'text');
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
    durationSeconds: normalizeSeedanceDurationSeconds(config.videoDurationSeconds ?? 5),
    aspectRatio: normalizeSeedanceVideoAspectRatio(config.videoAspectRatio ?? config.aspectRatio),
    resolution: config.videoResolution ?? '720p',
    referenceMode,
    media: canvasVideoMediaFromReferenceImages(referenceImages, referenceMode),
    options: {
      watermark: config.videoWatermark,
      generateAudio: config.videoGenerateAudio,
      cameraFixed: config.videoCameraFixed,
      enhancePrompt: config.videoEnhancePrompt,
      upsample: config.videoUpsample,
    },
  }, {
    signal: context.signal,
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
  try {
    assets = await Promise.all(result.videos.map((video, index) => withCanvasVideoTimeout((async () => {
      const now = new Date().toISOString();
      const asset: ImageAssetRecord = {
        id: createAssetId('video'),
        name: withVideoFileExtension(video.name, video.mimeType, `generated-video-${index + 1}`),
        mimeType: video.mimeType || 'video/mp4',
        dataUrl: video.dataUrl,
        createdAt: now,
      };
      await saveImageAsset(asset);
      return asset;
    })(), CANVAS_VIDEO_ASSET_SAVE_TIMEOUT_MS, `Generated video ${index + 1} timed out while saving to local storage.`)));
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
    message: `Video generation completed: ${assets.length} video(s).`,
    startedAt,
    endedAt,
    durationMs: Date.parse(endedAt) - Date.parse(startedAt),
  });

  return {
    ok: true,
    outputs: {
      videoAssetIds: assets.map((asset) => asset.id),
      generationHistory: historyItems,
    },
  };
}
