import { runAgent } from '../agent';
import { PORTS } from '../ports';
import { createCanvasRuntimeId } from '../runtimeIds';
import { resolveImageGenerationDimensions } from '../../../services/imageDimensions';
import {
  firstImageTargetDimensions,
  fixedAspectRatioFromDimensions,
  isAutoImageAspectRatio,
  isFixedImageAspectRatio,
} from '../../../services/imageAspectRatios';
import {
  normalizeGptImageApiAspectRatio,
  normalizeGptImageApiTargetDimensions,
} from '../../../services/imageResolutionPresets';
import { MAX_IMAGE_GENERATION_COUNT, generateImagesByCount } from '../../../services/imageGeneration';
import { callLLM } from '../../../services/llm';
import { openAIImageModelForSize } from '../../../services/llm/openaiImageModels';
import { TEXT_GENERATION_TIMEOUT_MS } from '../../../services/llm/timeouts';
import { codexImageFailureDetail, fetchCodexAssetBlob, generateCodexImageAndWait } from '../../../services/codexSidecar';
import type {
  CanvasNodeData,
  CanvasRunContext,
  CanvasRunResult,
} from '../../../types';
import {
  createAssetId,
  ensureImageAssetPreview,
  saveImageAsset,
  type ImageAssetRecord,
} from '../../../utils/assetRepository';
import { withImageFileExtension } from '../../../utils/imageAssetNaming';
import { saveGeneratedImageHistoryFromAssets } from '../../../utils/generatedHistoryStorage';
import { resolveCodexAuthConfig, useAgentEngineStore } from '../../../store/agentEngineStore';
import {
  canvasRunAbortMessage,
  canvasGeneratorPromptError,
  isCanvasRunAbortError,
  resolveCanvasCodexOpenAIImageProvider,
  resolveCanvasGeneratorInputs,
  resolveCanvasImageProvider,
  resolveCanvasTextProvider,
} from '../../runtime';
import { runCanvasVideoGeneration } from '../video/runCanvasVideoGeneration';

const CANVAS_IMAGE_ASSET_SAVE_TIMEOUT_MS = 60000;
const CANVAS_IMAGE_ASSET_SAVE_CONCURRENCY = 3;
const CODEX_IMAGE_GENERATION_TIMEOUT_MS = 600000;

function canvasErrorMessage(error: unknown) {
  if (typeof DOMException !== 'undefined' && error instanceof DOMException) {
    return `${error.name}: ${error.message || 'Local image storage failed'}`;
  }
  if (error instanceof Error) {
    return error.message || error.name;
  }
  return 'Unknown error';
}

function isDeferredManagedImageProxyUrl(dataUrl: string) {
  return /^\/api\/managed\/image-proxy\?url=/i.test(dataUrl.trim());
}

function blobToDataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('Cannot read Codex image blob.'));
    reader.readAsDataURL(blob);
  });
}

function withCanvasTimeout<T>(promise: Promise<T>, timeoutMs: number, message: string): Promise<T> {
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

async function mapWithCanvasConcurrency<T, R>(
  items: T[],
  concurrency: number,
  task: (item: T, index: number) => Promise<R>,
) {
  const results: R[] = new Array(items.length);
  let nextIndex = 0;
  const workerCount = Math.min(Math.max(1, concurrency), items.length);

  async function runNext() {
    while (nextIndex < items.length) {
      const index = nextIndex;
      nextIndex += 1;
      results[index] = await task(items[index], index);
    }
  }

  await Promise.all(Array.from({ length: workerCount }, () => runNext()));
  return results;
}

function codexImageTargetInstruction(config: NonNullable<CanvasNodeData['generationConfig']>) {
  const imageSize = config.imageSize ?? '2K';
  if (isAutoImageAspectRatio(config.aspectRatio)) {
    return config.targetDimensions
      ? `Target canvas output: match the first reference image size exactly, ${config.targetDimensions.width} x ${config.targetDimensions.height}px. Generate the image without borders or padding.`
      : 'Target canvas output: automatic size. If reference images are provided, match the first reference image pixel dimensions without borders or padding.';
  }

  const dimensions = resolveImageGenerationDimensions(config.aspectRatio, imageSize);
  return dimensions
    ? `Target canvas output: aspect ratio ${config.aspectRatio}, exact image size ${dimensions.width} x ${dimensions.height}px. Generate the image in this ratio without borders or padding.`
    : `Target canvas output: aspect ratio ${config.aspectRatio}, image size ${imageSize}. Generate the image in this ratio without borders or padding.`;
}

function codexImagePrompt(
  prompt: string,
  hasReferences: boolean,
  config: NonNullable<CanvasNodeData['generationConfig']>,
) {
  return [
    'Generate exactly one image artifact for the canvas.',
    'Use the built-in Codex image generation capability. Do not write code, do not call external APIs, and do not only describe the image.',
    'Return the generated image as an image artifact. Keep text replies minimal.',
    'If image generation is unavailable in this Codex runtime, reply exactly: IMAGE_GENERATION_UNAVAILABLE',
    codexImageTargetInstruction(config),
    hasReferences
      ? 'Use the provided reference image files as visual/product references. Preserve product shape, packaging, colors, logo/text placement, and proportions when requested.'
      : '',
    '',
    '[Image prompt]',
    prompt.trim(),
  ].filter(Boolean).join('\n');
}

function shouldFallbackFromCodexNativeImage(result: Awaited<ReturnType<typeof generateCodexImageAndWait>>) {
  const diagnostics = result.imageDiagnostics;
  if ((diagnostics?.imageGenerationStarted ?? 0) > 0 || (diagnostics?.imageGenerationCompleted ?? 0) > 0) {
    return false;
  }
  const detail = [result.error, result.content].filter(Boolean).join('\n');
  return /IMAGE_GENERATION_UNAVAILABLE|without an imageGeneration output artifact|imageGeneration started=0/i.test(detail);
}

async function runOpenAIImageApiFallbackFromCodexNative(
  node: CanvasNodeData,
  context: CanvasRunContext,
  previousError: string,
): Promise<CanvasRunResult | undefined> {
  const config = node.generationConfig;
  if (!config || config.mode !== 'image') {
    return undefined;
  }

  const imageSize: NonNullable<CanvasNodeData['generationConfig']>['imageSize'] = config.imageSize === '4K' ? '4K' : '2K';
  const fallbackConfig = {
    ...config,
    codexImageBackend: 'openai-image-api' as const,
    imageSize,
    model: openAIImageModelForSize(imageSize),
  };
  const provider = resolveCanvasCodexOpenAIImageProvider(context, fallbackConfig);
  if (!provider?.baseUrl.trim() || !provider.apiKey.trim()) {
    return undefined;
  }

  const fallbackStartedAt = new Date().toISOString();
  context.addLog({
    id: createCanvasRuntimeId('log'),
    nodeId: 'output',
    providerName: provider.label,
    model: fallbackConfig.model,
    status: 'started',
    message: 'Codex native did not return an image artifact; falling back to GPT Image 2 API.',
    startedAt: fallbackStartedAt,
    error: previousError,
  });

  return runImageGenerator({
    ...node,
    generationConfig: {
      ...fallbackConfig,
      openAIImageProviderId: provider.id,
    },
  }, context);
}

async function runCodexImageGenerator(node: CanvasNodeData, context: CanvasRunContext): Promise<CanvasRunResult> {
  const config = node.generationConfig;
  if (!config || config.mode !== 'image') {
    return { ok: false, error: 'This runner only supports image generation mode.' };
  }

  const { prompt, referenceImages, effectiveReferenceAssetIds } = await resolveCanvasGeneratorInputs(node, context);
  context.throwIfCancelled?.();
  const promptError = canvasGeneratorPromptError(
    prompt,
    'Please enter a prompt on the generator node or connected input nodes.',
  );
  if (promptError) {
    return {
      ok: false,
      error: promptError,
    };
  }

  const autoTargetDimensions = isAutoImageAspectRatio(config.aspectRatio)
    ? firstImageTargetDimensions(referenceImages) ?? config.targetDimensions
    : undefined;
  const promptConfig = autoTargetDimensions
    ? { ...config, targetDimensions: autoTargetDimensions }
    : config;
  const settings = useAgentEngineStore.getState();
  const auth = resolveCodexAuthConfig(node.agentConfig);
  const model = node.agentConfig?.model || settings.model;
  const reasoningEffort = node.agentConfig?.reasoningEffort || settings.reasoningEffort;
  const speed = auth.authMode === 'default' ? node.agentConfig?.speed || settings.speed : undefined;
  const providerName = auth.authMode === 'independent'
    ? `Codex Independent${auth.quotaLabel ? ` (${auth.quotaLabel})` : ''}`
    : 'Codex Sidecar';
  const startedAt = new Date().toISOString();

  context.updateNode(node.id, { status: 'running', error: undefined });
  context.addLog({
    id: createCanvasRuntimeId('log'),
    nodeId: 'output',
    providerName,
    model,
    status: 'started',
    message: `Starting Codex image generation: ${node.title}`,
    startedAt,
  });

  try {
    const result = await generateCodexImageAndWait({
      projectId: context.projectId || 'default',
      prompt: codexImagePrompt(prompt, referenceImages.length > 0, promptConfig),
      model,
      reasoningEffort,
      speed,
      authMode: auth.authMode,
      apiBaseUrl: auth.apiBaseUrl,
      apiKey: auth.apiKey,
      quotaLabel: auth.quotaLabel,
      baseUrl: settings.sidecarUrl,
      timeoutMs: CODEX_IMAGE_GENERATION_TIMEOUT_MS,
      signal: context.signal,
      referenceImages: referenceImages.slice(0, 6)
        .filter((asset) => Boolean(asset.dataUrl?.startsWith('data:image/')))
        .map((asset) => ({
          name: asset.name,
          mimeType: asset.mimeType,
          dataUrl: asset.dataUrl,
        })),
      source: 'canvas-node',
    });
    context.throwIfCancelled?.();
    const imagePaths = result.imagePaths?.filter(Boolean) ?? [];
    const endedAt = new Date().toISOString();
    if (!result.ok || !imagePaths.length) {
      const error = codexImageFailureDetail(result, 'Codex did not return an image artifact.');
      if (shouldFallbackFromCodexNativeImage(result)) {
        const fallbackResult = await runOpenAIImageApiFallbackFromCodexNative(node, context, error);
        if (fallbackResult) {
          return fallbackResult;
        }
      }
      context.addLog({
        id: createCanvasRuntimeId('log'),
        nodeId: 'output',
        providerName,
        model,
        status: 'failed',
        message: 'Codex image generation failed',
        startedAt,
        endedAt,
        durationMs: Date.parse(endedAt) - Date.parse(startedAt),
        error,
      });
      return {
        ok: false,
        error: `${error}\n\nCodex 原生没有触发图片生成。请切换到“GPT Image 2 API”，或先在图片 provider 中配置 OpenAI Image API。`,
      };
    }

    const assets = await mapWithCanvasConcurrency(imagePaths, CANVAS_IMAGE_ASSET_SAVE_CONCURRENCY, (imagePath, index) => (
      withCanvasTimeout((async () => {
        context.throwIfCancelled?.();
        const blob = await fetchCodexAssetBlob(imagePath, settings.sidecarUrl, context.signal);
        context.throwIfCancelled?.();
        const dataUrl = await blobToDataUrl(blob);
        const createdAt = new Date().toISOString();
        const mimeType = blob.type || 'image/png';
        const asset = await ensureImageAssetPreview({
          id: createAssetId('codex-image'),
          name: withImageFileExtension(`codex-generated-${index + 1}`, mimeType),
          mimeType,
          dataUrl,
          createdAt,
        });
        await saveImageAsset(asset);
        return asset;
      })(), CANVAS_IMAGE_ASSET_SAVE_TIMEOUT_MS, `Codex image ${index + 1} timed out while saving to local storage.`)
    ));
    context.throwIfCancelled?.();

    const historyItems = assets.map((asset) => ({
      id: createCanvasRuntimeId('history'),
      assetId: asset.id,
      providerLabel: providerName,
      model,
      requestRoute: 'codex-native' as const,
      requestedReferenceImageCount: referenceImages.length,
      sentReferenceImageCount: referenceImages.slice(0, 6)
        .filter((asset) => Boolean(asset.dataUrl?.startsWith('data:image/'))).length,
      routeFallbackUsed: false,
      prompt,
      aspectRatio: config.aspectRatio,
      imageSize: config.imageSize ?? '2K',
      referenceAssetIds: effectiveReferenceAssetIds,
      createdAt: asset.createdAt,
      startedAt,
      endedAt,
      durationMs: Date.parse(endedAt) - Date.parse(startedAt),
      status: 'success' as const,
    }));

    try {
      await saveGeneratedImageHistoryFromAssets(assets, {
        title: node.title || '生成图片',
        prompt,
        providerLabel: providerName,
        model,
        aspectRatio: config.aspectRatio,
        imageSize: config.imageSize ?? '2K',
        sourceNodeId: node.id,
        sourceNodeTitle: node.title,
      });
    } catch {
      // The project-scoped operations archive remains the primary recovery path.
    }

    context.addLog({
      id: createCanvasRuntimeId('log'),
      nodeId: 'output',
      providerName,
      model,
      status: 'success',
      message: `Codex image generation completed: ${assets.length} image(s).`,
      startedAt,
      endedAt,
      durationMs: Date.parse(endedAt) - Date.parse(startedAt),
    });

    return {
      ok: true,
      outputs: {
        imageAssetIds: assets.map((asset) => asset.id),
        generationHistory: historyItems,
      },
    };
  } catch (error) {
    const endedAt = new Date().toISOString();
    const message = isCanvasRunAbortError(error)
      ? canvasRunAbortMessage(error)
      : error instanceof Error ? error.message : 'Codex image generation failed.';
    context.addLog({
      id: createCanvasRuntimeId('log'),
      nodeId: 'output',
      providerName,
      model,
      status: 'failed',
      message: 'Codex image generation request failed',
      startedAt,
      endedAt,
      durationMs: Date.parse(endedAt) - Date.parse(startedAt),
      error: message,
    });
    return { ok: false, error: message };
  }
}

async function runImageGenerator(node: CanvasNodeData, context: CanvasRunContext): Promise<CanvasRunResult> {
  const config = node.generationConfig;
  if (!config || config.mode !== 'image') {
    return { ok: false, error: 'This runner only supports image generation mode.' };
  }

  const useCodexOpenAIImageApi = config.providerId === 'codex-sidecar' && config.codexImageBackend === 'openai-image-api';
  if (config.providerId === 'codex-sidecar' && !useCodexOpenAIImageApi) {
    return runCodexImageGenerator(node, context);
  }

  const { prompt, referenceImages, effectiveReferenceAssetIds } = await resolveCanvasGeneratorInputs(node, context);

  const provider = useCodexOpenAIImageApi
    ? resolveCanvasCodexOpenAIImageProvider(context, config)
    : resolveCanvasImageProvider(context, config);
  if (!provider || !provider.apiKey.trim() || !provider.baseUrl.trim()) {
    return {
      ok: false,
      error: useCodexOpenAIImageApi
        ? 'Please configure an OpenAI Image API provider before using GPT Image 2 API from a Codex image node.'
        : 'Please configure image API Base URL and API Key first.',
    };
  }
  context.throwIfCancelled?.();
  const promptError = canvasGeneratorPromptError(
    prompt,
    'Please enter a prompt on the generator node or connected input nodes.',
  );
  if (promptError) {
    return {
      ok: false,
      error: promptError,
    };
  }

  const orderedReferenceAssetIds = Array.from(new Set([
    ...(config.referenceAssetOrder ?? []),
    ...effectiveReferenceAssetIds,
  ]));
  const readableReferenceAssetIds = new Set(referenceImages.map((image) => image.id));
  const unreadableReferenceAssetIds = orderedReferenceAssetIds.filter((assetId) => !readableReferenceAssetIds.has(assetId));
  if (unreadableReferenceAssetIds.length) {
    return {
      ok: false,
      error: `Reference image validation failed: ${orderedReferenceAssetIds.length} planned, ${referenceImages.length} read. Missing or invalid asset(s): ${unreadableReferenceAssetIds.join(', ')}.`,
    };
  }

  const imageSize = useCodexOpenAIImageApi && config.imageSize === '1K' ? '2K' : config.imageSize ?? '2K';
  const autoTargetDimensions = isAutoImageAspectRatio(config.aspectRatio)
    ? firstImageTargetDimensions(referenceImages) ?? config.targetDimensions
    : undefined;
  const fixedAspectRatio = isAutoImageAspectRatio(config.aspectRatio)
    ? fixedAspectRatioFromDimensions(autoTargetDimensions)
    : config.aspectRatio;
  const aspectRatio = isAutoImageAspectRatio(config.aspectRatio)
    ? config.aspectRatio
    : useCodexOpenAIImageApi
      ? normalizeGptImageApiAspectRatio(fixedAspectRatio, imageSize)
      : fixedAspectRatio;
  const model = useCodexOpenAIImageApi ? openAIImageModelForSize(imageSize) : config.model || provider.model;
  const requestCount = Math.max(1, Math.min(MAX_IMAGE_GENERATION_COUNT, Math.round(config.count || 1)));
  const targetDimensions = isAutoImageAspectRatio(config.aspectRatio)
    ? autoTargetDimensions
    : useCodexOpenAIImageApi && isFixedImageAspectRatio(aspectRatio)
      ? normalizeGptImageApiTargetDimensions(aspectRatio, imageSize, config.targetDimensions) ??
        resolveImageGenerationDimensions(aspectRatio, imageSize)
      : config.targetDimensions ?? resolveImageGenerationDimensions(fixedAspectRatio, imageSize);
  const storedAspectRatio = isAutoImageAspectRatio(config.aspectRatio) ? config.aspectRatio : aspectRatio;
  const startedAt = new Date().toISOString();
  context.updateNode(node.id, {
    status: 'running',
    error: undefined,
    ...(useCodexOpenAIImageApi
      ? {
          generationConfig: {
            ...config,
            aspectRatio: storedAspectRatio,
            imageSize,
            model,
            openAIImageProviderId: provider.id,
            targetDimensions,
          },
        }
      : {}),
  });
  context.addLog({
    id: createCanvasRuntimeId('log'),
    nodeId: 'output',
    providerName: provider.label,
    model,
    status: 'started',
    message: useCodexOpenAIImageApi
      ? `Starting GPT Image 2 API generation from Codex node: ${node.title}`
      : `Starting image generation: ${node.title}`,
    startedAt,
  });

  const result = await generateImagesByCount(provider, {
    prompt,
    model,
    aspectRatio,
    count: requestCount,
    imageSize,
    targetDimensions,
    referenceImages,
    plannedReferenceImageCount: orderedReferenceAssetIds.length,
    batchConcurrency: config.imageSkill?.generationConcurrency,
    signal: context.signal,
  });
  const apiEndedAt = new Date().toISOString();
  context.throwIfCancelled?.();

  if (!result.ok) {
    context.addLog({
      id: createCanvasRuntimeId('log'),
      nodeId: 'output',
      providerName: provider.label,
      model,
      status: 'failed',
      message: 'Image generation failed',
      startedAt,
      endedAt: apiEndedAt,
      durationMs: Date.parse(apiEndedAt) - Date.parse(startedAt),
      error: result.error,
    });
    return { ok: false, error: result.error ?? 'Image generation failed' };
  }
  if ((result.sentReferenceImageCount ?? referenceImages.length) !== orderedReferenceAssetIds.length) {
    const referenceError = `Reference image delivery failed: ${orderedReferenceAssetIds.length} planned, ${result.sentReferenceImageCount ?? 0} sent.`;
    context.addLog({
      id: createCanvasRuntimeId('log'),
      nodeId: 'output',
      providerName: provider.label,
      model,
      status: 'failed',
      message: 'Reference image delivery failed',
      startedAt,
      endedAt: apiEndedAt,
      durationMs: Date.parse(apiEndedAt) - Date.parse(startedAt),
      error: referenceError,
    });
    return { ok: false, error: referenceError };
  }
  const completedModel = result.model ?? model;

  const images = result.images?.length
    ? result.images
    : result.imageDataUrl
      ? [{ dataUrl: result.imageDataUrl, mimeType: result.mimeType ?? 'image/png' }]
      : [];

  if (!images.length) {
    return { ok: false, error: 'The image generation API did not return any images.' };
  }

  let assets: ImageAssetRecord[];
  try {
    assets = await mapWithCanvasConcurrency(images, CANVAS_IMAGE_ASSET_SAVE_CONCURRENCY, (image, index) => (
      withCanvasTimeout((async () => {
        context.throwIfCancelled?.();
        const createdAt = new Date().toISOString();
        const mimeType = image.mimeType || 'image/png';
        const baseAsset: ImageAssetRecord = {
          id: createAssetId('generated'),
          name: withImageFileExtension(`generated-${index + 1}`, mimeType),
          mimeType,
          dataUrl: image.dataUrl,
          createdAt,
          width: image.width,
          height: image.height,
          // Gemini managed URLs are intentionally displayed through the
          // same-origin proxy. Do not synchronously download/decode them
          // before completing the canvas run.
          ...(isDeferredManagedImageProxyUrl(image.dataUrl)
            ? {
                thumbnailDataUrl: image.dataUrl,
                previewDataUrl: image.dataUrl,
              }
            : {}),
        };
        await saveImageAsset(baseAsset);
        void ensureImageAssetPreview(baseAsset)
          .then((previewAsset) => saveImageAsset(previewAsset))
          .catch(() => undefined);
        return baseAsset;
      })(), CANVAS_IMAGE_ASSET_SAVE_TIMEOUT_MS, `Generated image ${index + 1} timed out while saving to local storage.`)
    ));
    context.throwIfCancelled?.();
  } catch (error) {
    const endedAt = new Date().toISOString();
    const saveError = `Image generation succeeded, but saving the generated image failed: ${canvasErrorMessage(error)}`;
    context.addLog({
      id: createCanvasRuntimeId('log'),
      nodeId: 'output',
      providerName: provider.label,
      model: completedModel,
      status: 'failed',
      message: 'Image save failed',
      startedAt,
      endedAt,
      durationMs: Date.parse(endedAt) - Date.parse(startedAt),
      error: saveError,
    });
    return { ok: false, error: saveError };
  }

  const endedAt = new Date().toISOString();
  const completedCount = result.completedCount ?? assets.length;
  const incomplete = Boolean(result.partial) || completedCount < requestCount;
  const incompleteError = incomplete
    ? result.error || `Image generation completed ${completedCount} of ${requestCount} requested images.`
    : undefined;

  const historyItems = assets.map((asset, index) => {
    const image = images[index];
    return {
      id: createCanvasRuntimeId('history'),
      assetId: asset.id,
      providerLabel: provider.label,
      model: completedModel,
      requestedModel: result.requestedModel ?? model,
      routedModel: result.routedModel ?? completedModel,
      requestRoute: result.requestRoute,
      plannedReferenceImageCount: result.plannedReferenceImageCount ?? orderedReferenceAssetIds.length,
      requestedReferenceImageCount: result.requestedReferenceImageCount ?? referenceImages.length,
      sentReferenceImageCount: result.sentReferenceImageCount ?? referenceImages.length,
      routeFallbackUsed: result.routeFallbackUsed,
      prompt,
      aspectRatio: storedAspectRatio,
      imageSize,
      referenceAssetIds: orderedReferenceAssetIds,
      sourceWidth: image?.sourceWidth,
      sourceHeight: image?.sourceHeight,
      finalWidth: image?.finalWidth ?? asset.width,
      finalHeight: image?.finalHeight ?? asset.height,
      postProcessed: image?.postProcessed,
      createdAt: asset.createdAt,
      startedAt,
      endedAt,
      durationMs: Date.parse(endedAt) - Date.parse(startedAt),
      status: 'success' as const,
    };
  });

  void saveGeneratedImageHistoryFromAssets(assets, {
      title: node.title || '生成图片',
      prompt,
      providerLabel: provider.label,
      model: completedModel,
      aspectRatio: storedAspectRatio,
      imageSize,
      sourceNodeId: node.id,
      sourceNodeTitle: node.title,
    })
    .catch(() => undefined);

  context.addLog({
    id: createCanvasRuntimeId('log'),
    nodeId: 'output',
    providerName: provider.label,
    model: completedModel,
    status: incomplete ? 'failed' : 'success',
    message: incomplete
      ? `Image generation partially completed: ${assets.length} image(s) from ${requestCount} request(s).`
      : `Image generation completed: ${assets.length} image(s) from ${requestCount} request(s).`,
    startedAt,
    endedAt,
    durationMs: Date.parse(endedAt) - Date.parse(startedAt),
    error: incompleteError,
  });

  return {
    ok: !incomplete,
    outputs: {
      imageAssetIds: assets.map((asset) => asset.id),
      generationHistory: historyItems,
    },
    error: incompleteError,
  };
}

async function runVideoGenerator(node: CanvasNodeData, context: CanvasRunContext): Promise<CanvasRunResult> {
  return runCanvasVideoGeneration(node, context, {
    promptRequiredMessage: 'Please enter a video generation prompt on the generator node or connected text nodes.',
  });
}

async function runTextGenerator(node: CanvasNodeData, context: CanvasRunContext): Promise<CanvasRunResult> {
  const config = node.generationConfig;
  if (!config || config.mode !== 'text') {
    return { ok: false, error: 'This runner only supports text generation mode.' };
  }

  const { provider, model } = resolveCanvasTextProvider(context, config);
  if (!provider || !provider.apiKey.trim() || !provider.baseUrl.trim()) {
    return {
      ok: false,
      error: 'Please configure text model Base URL and API Key first.',
    };
  }

  const { prompt } = await resolveCanvasGeneratorInputs(node, context);
  context.throwIfCancelled?.();
  const promptError = canvasGeneratorPromptError(
    prompt,
    'Please enter a text generation prompt on the generator node or connected text nodes.',
  );
  if (promptError) {
    return {
      ok: false,
      error: promptError,
    };
  }

  const startedAt = new Date().toISOString();
  context.updateNode(node.id, { status: 'running', error: undefined });
  context.addLog({
    id: createCanvasRuntimeId('log'),
    nodeId: 'output',
    providerName: provider.profileName,
    model,
    status: 'started',
    message: `Starting text generation: ${node.title}`,
    startedAt,
  });

  const result = await callLLM({
    provider: provider.providerType,
    baseUrl: provider.baseUrl,
    apiKey: provider.apiKey,
    model,
    messages: [
      { role: 'system', content: 'You are a concise, reliable text generation assistant.' },
      { role: 'user', content: prompt },
    ],
    temperature: 0.35,
    maxTokens: 2048,
    timeoutMs: TEXT_GENERATION_TIMEOUT_MS,
    signal: context.signal,
  });
  const endedAt = new Date().toISOString();
  context.throwIfCancelled?.();

  if (!result.ok || !result.content?.trim()) {
    context.addLog({
      id: createCanvasRuntimeId('log'),
      nodeId: 'output',
      providerName: provider.profileName,
      model,
      status: 'failed',
      message: 'Text generation failed',
      startedAt,
      endedAt,
      durationMs: Date.parse(endedAt) - Date.parse(startedAt),
      error: result.error,
    });
    return { ok: false, error: result.error ?? 'Text generation failed' };
  }

  const content = result.content.trim();
  const textNode = context.addNode('text', {
    x: node.position.x + node.size.width + 96,
    y: node.position.y,
  }, {
    title: 'Generated text',
    prompt: '',
    textOutput: content,
    size: { width: 560, height: 315 },
  });
  context.addEdge({
    fromNodeId: node.id,
    fromHandle: 'right',
    fromPortId: PORTS.generatorTextOut,
    toNodeId: textNode.id,
    toHandle: 'left',
    toPortId: PORTS.textIn,
    type: 'text-result',
  });

  context.addLog({
    id: createCanvasRuntimeId('log'),
    nodeId: 'output',
    providerName: provider.profileName,
    model,
    status: 'success',
    message: 'Text generation completed and a text node was created.',
    startedAt,
    endedAt,
    durationMs: Date.parse(endedAt) - Date.parse(startedAt),
  });

  return {
    ok: true,
    outputs: {
      text: [content],
      textOutput: content,
    },
    createdNodeIds: [textNode.id],
  };
}

export async function runGenerator(node: CanvasNodeData, context: CanvasRunContext): Promise<CanvasRunResult> {
  if (node.generationConfig?.mode === 'agent') {
    return runAgent(node, context);
  }
  if (node.generationConfig?.mode === 'text') {
    return runTextGenerator(node, context);
  }
  if (node.generationConfig?.mode === 'video') {
    return runVideoGenerator(node, context);
  }
  return runImageGenerator(node, context);
}
