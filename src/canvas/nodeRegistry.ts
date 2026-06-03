import { runCanvasAgent } from './agent/agentOrchestrator';
import { runCodexCanvasAgent } from './agent/codexCanvasAgent';
import { runMetaInstructionNode } from './metaInstructionNode';
import { resolveImageGenerationDimensions } from '../services/imageDimensions';
import {
  firstImageTargetDimensions,
  fixedAspectRatioFromDimensions,
  isAutoImageAspectRatio,
  isFixedImageAspectRatio,
} from '../services/imageAspectRatios';
import {
  normalizeGptImageApiAspectRatio,
  normalizeGptImageApiTargetDimensions,
} from '../services/imageResolutionPresets';
import { MAX_IMAGE_GENERATION_COUNT, generateImagesByCount } from '../services/imageGeneration';
import { callLLM } from '../services/llm';
import { canonicalOpenAIImageModel, openAIImageModelForSize } from '../services/llm/openaiImageModels';
import { resolveTextProviderAndModel } from '../services/llm/textModels';
import { TEXT_GENERATION_TIMEOUT_MS } from '../services/llm/timeouts';
import { codexImageFailureDetail, fetchCodexAssetBlob, generateCodexImageAndWait } from '../services/codexSidecar';
import type {
  CanvasEdgeData,
  CanvasNodeData,
  CanvasNodeDefinition,
  CanvasNodeType,
  CanvasPortDefinition,
  CanvasRunContext,
  CanvasRunResult,
  ImageProviderConfig,
} from '../types';
import { compareReferenceInputEdges } from './referenceInputSlots';
import {
  createAssetId,
  ensureImageAssetPreview,
  getImageAsset,
  saveImageAsset,
  withImageDimensions,
  type ImageAssetRecord,
} from '../utils/assetRepository';
import {
  collectGeneratorReferenceAssetIds,
} from './generatorInputSources';
import { ECOMMERCE_POSTER_NODE_TYPE } from './metaInstructionKinds';
import { saveGeneratedImageHistoryFromAssets } from '../utils/generatedHistoryStorage';
import { resolveCodexAuthConfig, useAgentEngineStore } from '../store/agentEngineStore';

export const PORTS = {
  textOut: 'text',
  imageIn: 'source',
  imageOut: 'image',
  generatorPromptIn: 'prompt',
  generatorReferencesIn: 'references',
  generatorImagesOut: 'generatedImages',
  generatorTextOut: 'generatedText',
  optimizerInput: 'input',
  textIn: 'sourceText',
} as const;

const GENERATOR_INPUT_PORTS = {
  generatorPromptIn: PORTS.generatorPromptIn,
  generatorReferencesIn: PORTS.generatorReferencesIn,
  imageIn: PORTS.imageIn,
} as const;

function createCanvasRuntimeId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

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

function imageProviderModels(provider: ImageProviderConfig) {
  return Array.from(new Set([
    provider.model,
    ...(provider.modelList ?? []),
  ].map((model) => canonicalOpenAIImageModel(model)).filter(Boolean)));
}

function imageProviderSupportsModel(provider: ImageProviderConfig, model?: string) {
  const cleanModel = canonicalOpenAIImageModel(model);
  return Boolean(cleanModel && imageProviderModels(provider).includes(cleanModel));
}

function resolveTextProviderForConfig(context: CanvasRunContext, config: CanvasNodeData['generationConfig']) {
  return resolveTextProviderAndModel(context.textProviders, config);
}

function resolveImageProviderForConfig(context: CanvasRunContext, config: CanvasNodeData['generationConfig']) {
  const configuredProvider = context.imageProviders.find((item) => item.id === config?.providerId);
  const modelProvider = context.imageProviders.find((item) => imageProviderSupportsModel(item, config?.model));
  return configuredProvider &&
    (imageProviderSupportsModel(configuredProvider, config?.model) || !modelProvider)
    ? configuredProvider
    : modelProvider ?? configuredProvider;
}

function resolveCodexOpenAIImageProvider(context: CanvasRunContext, config: NonNullable<CanvasNodeData['generationConfig']>) {
  const configuredProvider = config.openAIImageProviderId
    ? context.imageProviders.find((item) => item.id === config.openAIImageProviderId && item.type === 'openai')
    : undefined;
  return configuredProvider ??
    context.imageProviders.find((item) => item.id === 'openai-image' && item.type === 'openai') ??
    context.imageProviders.find((item) => item.type === 'openai');
}

const nodeDefinitions: Record<CanvasNodeType, CanvasNodeDefinition> = {
  prompt: {
    type: 'prompt',
    title: 'Prompt node',
    ports: [
      { id: PORTS.textOut, name: 'Text', type: 'text', direction: 'output' },
    ],
  },
  [ECOMMERCE_POSTER_NODE_TYPE]: {
    type: ECOMMERCE_POSTER_NODE_TYPE,
    title: 'E-commerce poster universal node',
    executable: true,
    ports: [
      { id: PORTS.textIn, name: 'Requirement', type: 'text', direction: 'input', multiple: true },
      { id: PORTS.imageIn, name: 'Product image', type: 'image', direction: 'input', multiple: true },
      { id: PORTS.textOut, name: 'Poster prompts', type: 'text', direction: 'output' },
      { id: PORTS.generatorImagesOut, name: 'Generated images', type: 'image', direction: 'output', multiple: true },
    ],
    executor: runMetaInstructionNode,
  },
  'model-call': {
    type: 'model-call',
    title: 'Model call node',
    executable: true,
    ports: [
      { id: PORTS.generatorPromptIn, name: 'Prompt', type: 'text', direction: 'input', multiple: true },
      { id: PORTS.generatorReferencesIn, name: 'References', type: 'image', direction: 'input', multiple: true },
      { id: PORTS.generatorImagesOut, name: 'Generated images', type: 'image', direction: 'output', multiple: true },
      { id: PORTS.generatorTextOut, name: 'Generated text', type: 'text', direction: 'output' },
    ],
    executor: runGenerator,
  },
  result: {
    type: 'result',
    title: 'Result node',
    ports: [
      { id: PORTS.imageIn, name: 'Source', type: 'image', direction: 'input' },
      { id: PORTS.imageOut, name: 'Image', type: 'image', direction: 'output' },
    ],
  },
  'text-organize': {
    type: 'text-organize',
    title: 'Text organize node',
    ports: [
      { id: 'input', name: 'Input', type: 'text', direction: 'input', multiple: true },
      { id: PORTS.textOut, name: 'Text', type: 'text', direction: 'output' },
    ],
  },
  'media-prompt': {
    type: 'media-prompt',
    title: 'Media prompt node',
    ports: [
      { id: 'input', name: 'Input', type: 'text', direction: 'input', multiple: true },
      { id: PORTS.textOut, name: 'Prompt', type: 'text', direction: 'output' },
    ],
  },
  api: {
    type: 'api',
    title: 'API settings',
    ports: [],
  },
  text: {
    type: 'text',
    title: 'Text',
    ports: [
      { id: PORTS.textIn, name: 'Source', type: 'text', direction: 'input' },
      { id: PORTS.textOut, name: 'Text', type: 'text', direction: 'output' },
    ],
  },
  image: {
    type: 'image',
    title: 'Image preview',
    ports: [
      { id: PORTS.imageIn, name: 'Source', type: 'image', direction: 'input' },
      { id: PORTS.imageOut, name: 'Image', type: 'image', direction: 'output' },
    ],
  },
  video: {
    type: 'video',
    title: 'Video',
    ports: [
      { id: 'video', name: 'Video', type: 'video', direction: 'output' },
    ],
  },
  audio: {
    type: 'audio',
    title: 'Audio',
    ports: [
      { id: 'audio', name: 'Audio', type: 'audio', direction: 'output' },
    ],
  },
  agent: {
    type: 'agent',
    title: 'Agent',
    executable: true,
    ports: [
      { id: 'input', name: 'Input', type: 'text', direction: 'input', multiple: true },
      { id: 'output', name: 'Output', type: 'text', direction: 'output' },
    ],
    executor: runAgent,
  },
  generator: {
    type: 'generator',
    title: 'Generator',
    executable: true,
    ports: [
      { id: PORTS.generatorPromptIn, name: 'Prompt', type: 'text', direction: 'input', multiple: true },
      { id: PORTS.generatorReferencesIn, name: 'References', type: 'image', direction: 'input', multiple: true },
      { id: PORTS.generatorImagesOut, name: 'Generated images', type: 'image', direction: 'output', multiple: true },
      { id: PORTS.generatorTextOut, name: 'Generated text', type: 'text', direction: 'output' },
    ],
    executor: runGenerator,
  },
};

export function getNodeDefinition(type: CanvasNodeType) {
  return nodeDefinitions[type] ?? nodeDefinitions['model-call'];
}

export function getCanvasNodeDefinitions() {
  return nodeDefinitions;
}

export function getPortDefinition(node: CanvasNodeData, portId: string, direction?: CanvasPortDefinition['direction']) {
  const definition = getNodeDefinition(node.type);
  return definition.ports.find((port) => port.id === portId && (!direction || port.direction === direction));
}

export function getDefaultOutputPort(node: CanvasNodeData): CanvasPortDefinition | undefined {
  return getNodeDefinition(node.type).ports.find((port) => port.direction === 'output');
}

export function getDefaultInputPort(node: CanvasNodeData): CanvasPortDefinition | undefined {
  return getNodeDefinition(node.type).ports.find((port) => port.direction === 'input');
}

export function inferEdgePorts(edge: Pick<CanvasEdgeData, 'type'>, fromNode?: CanvasNodeData, toNode?: CanvasNodeData) {
  if (edge.type === 'prompt') {
    return { fromPortId: PORTS.textOut, toPortId: PORTS.generatorPromptIn };
  }
  if (edge.type === 'reference') {
    return { fromPortId: PORTS.imageOut, toPortId: PORTS.generatorReferencesIn };
  }
  if (edge.type === 'result') {
    return { fromPortId: PORTS.generatorImagesOut, toPortId: PORTS.imageIn };
  }
  if (edge.type === 'text-result') {
    return { fromPortId: PORTS.generatorTextOut, toPortId: PORTS.textIn };
  }

  return {
    fromPortId: fromNode ? getDefaultOutputPort(fromNode)?.id ?? '' : '',
    toPortId: toNode ? getDefaultInputPort(toNode)?.id ?? '' : '',
  };
}

export function canConnectPorts(fromNode: CanvasNodeData, fromPortId: string, toNode: CanvasNodeData, toPortId: string) {
  const fromPort = getPortDefinition(fromNode, fromPortId, 'output');
  const toPort = getPortDefinition(toNode, toPortId, 'input');
  return Boolean(fromPort && toPort && fromPort.type === toPort.type);
}

function sortReferenceImages(
  images: ImageAssetRecord[],
  referenceAssetOrder?: string[],
) {
  if (!referenceAssetOrder?.length) {
    return images;
  }

  const order = new Map(referenceAssetOrder.map((assetId, index) => [assetId, index]));
  return [...images].sort((a, b) => {
    const left = order.get(a.id) ?? Number.MAX_SAFE_INTEGER;
    const right = order.get(b.id) ?? Number.MAX_SAFE_INTEGER;
    return left === right ? 0 : left - right;
  });
}

async function collectGeneratorInputs(node: CanvasNodeData, context: CanvasRunContext) {
  const promptParts = [node.prompt?.trim()].filter(Boolean) as string[];
  const referenceImages: ImageAssetRecord[] = [];
  const incomingEdges = context.edges
    .filter((edge) => edge.toNodeId === node.id)
    .sort((left, right) => {
      const leftIsReference = left.toPortId === PORTS.generatorReferencesIn;
      const rightIsReference = right.toPortId === PORTS.generatorReferencesIn;
      if (leftIsReference && rightIsReference) {
        return compareReferenceInputEdges(left, right);
      }
      return 0;
    });

  for (const edge of incomingEdges) {
    const source = context.nodes.find((item) => item.id === edge.fromNodeId);
    if (!source) {
      continue;
    }

    const sourceText = textOutputForNode(source);
    if (edge.toPortId === PORTS.generatorPromptIn && sourceText) {
      promptParts.push(`${source.title}: ${sourceText}`);
    }
  }

  const connectedReferenceAssetIds = collectGeneratorReferenceAssetIds(
    node.id,
    context.nodes,
    context.edges,
    GENERATOR_INPUT_PORTS,
  );

  const selectedReferenceAssetIds = (node.referencedAssetIds ?? [])
    .filter((assetId, index, assetIds) => (
      assetIds.indexOf(assetId) === index &&
      connectedReferenceAssetIds.includes(assetId)
    ));
  const effectiveReferenceAssetIds = selectedReferenceAssetIds.length
    ? selectedReferenceAssetIds
    : connectedReferenceAssetIds;

  for (const assetId of effectiveReferenceAssetIds) {
    const asset = await getImageAsset(assetId);
    if (asset) {
      referenceImages.push(asset.width && asset.height ? asset : await withImageDimensions(asset));
    }
  }

  return {
    prompt: promptParts.join('\n\n'),
    referenceImages: sortReferenceImages(referenceImages, node.generationConfig?.referenceAssetOrder),
  };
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

async function runCodexImageGenerator(node: CanvasNodeData, context: CanvasRunContext): Promise<CanvasRunResult> {
  const config = node.generationConfig;
  if (!config || config.mode !== 'image') {
    return { ok: false, error: 'This runner only supports image generation mode.' };
  }

  const { prompt, referenceImages } = await collectGeneratorInputs(node, context);
  if (!prompt.trim()) {
    return {
      ok: false,
      error: 'Please enter a prompt on the generator node or connected input nodes.',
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
      referenceImages: referenceImages.slice(0, 6)
        .filter((asset) => Boolean(asset.dataUrl?.startsWith('data:image/')))
        .map((asset) => ({
          name: asset.name,
          mimeType: asset.mimeType,
          dataUrl: asset.dataUrl,
        })),
      source: 'canvas-node',
    });
    const imagePaths = result.imagePaths?.filter(Boolean) ?? [];
    const endedAt = new Date().toISOString();
    if (!result.ok || !imagePaths.length) {
      const error = codexImageFailureDetail(result, 'Codex did not return an image artifact.');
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
      return { ok: false, error };
    }

    const assets = await mapWithCanvasConcurrency(imagePaths, CANVAS_IMAGE_ASSET_SAVE_CONCURRENCY, (imagePath, index) => (
      withCanvasTimeout((async () => {
        const blob = await fetchCodexAssetBlob(imagePath, settings.sidecarUrl);
        const dataUrl = await blobToDataUrl(blob);
        const createdAt = new Date().toISOString();
        const asset = await ensureImageAssetPreview({
          id: createAssetId('codex-image'),
          name: `codex-generated-${index + 1}.png`,
          mimeType: blob.type || 'image/png',
          dataUrl,
          createdAt,
        });
        await saveImageAsset(asset);
        return asset;
      })(), CANVAS_IMAGE_ASSET_SAVE_TIMEOUT_MS, `Codex image ${index + 1} timed out while saving to local storage.`)
    ));

    const historyItems = assets.map((asset) => ({
      id: createCanvasRuntimeId('history'),
      assetId: asset.id,
      providerLabel: providerName,
      model,
      prompt,
      aspectRatio: config.aspectRatio,
      imageSize: config.imageSize ?? '2K',
      createdAt: asset.createdAt,
      status: 'success' as const,
    }));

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
    const message = error instanceof Error ? error.message : 'Codex image generation failed.';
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

function textOutputForNode(node: CanvasNodeData) {
  return node.textOutput?.trim() || node.prompt?.trim() || '';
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

  const provider = useCodexOpenAIImageApi
    ? resolveCodexOpenAIImageProvider(context, config)
    : resolveImageProviderForConfig(context, config);
  if (!provider || !provider.apiKey.trim() || !provider.baseUrl.trim()) {
    return {
      ok: false,
      error: useCodexOpenAIImageApi
        ? 'Please configure an OpenAI Image API provider before using GPT Image 2 API from a Codex image node.'
        : 'Please configure image API Base URL and API Key first.',
    };
  }

  const { prompt, referenceImages } = await collectGeneratorInputs(node, context);
  if (!prompt.trim()) {
    return {
      ok: false,
      error: 'Please enter a prompt on the generator node or connected input nodes.',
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
  });
  const apiEndedAt = new Date().toISOString();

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
        const createdAt = new Date().toISOString();
        const asset = await ensureImageAssetPreview({
          id: createAssetId('generated'),
          name: `generated-${index + 1}.png`,
          mimeType: image.mimeType,
          dataUrl: image.dataUrl,
          createdAt,
          width: image.width,
          height: image.height,
        });
        await saveImageAsset(asset);
        return asset;
      })(), CANVAS_IMAGE_ASSET_SAVE_TIMEOUT_MS, `Generated image ${index + 1} timed out while saving to local storage.`)
    ));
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

  const historyItems = assets.map((asset) => ({
    id: createCanvasRuntimeId('history'),
    assetId: asset.id,
    providerLabel: provider.label,
    model: completedModel,
    prompt,
    aspectRatio: storedAspectRatio,
    imageSize,
    createdAt: asset.createdAt,
    status: 'success' as const,
  }));

  try {
    await saveGeneratedImageHistoryFromAssets(assets, {
      title: node.title || '生成图片',
      prompt,
      providerLabel: provider.label,
      model: completedModel,
      aspectRatio: storedAspectRatio,
      imageSize,
      sourceNodeId: node.id,
      sourceNodeTitle: node.title,
    });
  } catch {
    // History is a secondary archive; generation should still succeed if it cannot be written.
  }

  context.addLog({
    id: createCanvasRuntimeId('log'),
    nodeId: 'output',
    providerName: provider.label,
    model: completedModel,
    status: 'success',
    message: result.error
      ? `Image generation partially completed: ${assets.length} image(s) from ${requestCount} request(s).`
      : `Image generation completed: ${assets.length} image(s) from ${requestCount} request(s).`,
    startedAt,
    endedAt,
    durationMs: Date.parse(endedAt) - Date.parse(startedAt),
    error: result.error,
  });

  return {
    ok: true,
    outputs: {
      imageAssetIds: assets.map((asset) => asset.id),
      generationHistory: historyItems,
    },
  };
}

async function runTextGenerator(node: CanvasNodeData, context: CanvasRunContext): Promise<CanvasRunResult> {
  const config = node.generationConfig;
  if (!config || config.mode !== 'text') {
    return { ok: false, error: 'This runner only supports text generation mode.' };
  }

  const { provider, model } = resolveTextProviderForConfig(context, config);
  if (!provider || !provider.apiKey.trim() || !provider.baseUrl.trim()) {
    return {
      ok: false,
      error: 'Please configure text model Base URL and API Key first.',
    };
  }

  const { prompt } = await collectGeneratorInputs(node, context);
  if (!prompt.trim()) {
    return {
      ok: false,
      error: 'Please enter a text generation prompt on the generator node or connected text nodes.',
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
  });
  const endedAt = new Date().toISOString();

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

async function runGenerator(node: CanvasNodeData, context: CanvasRunContext): Promise<CanvasRunResult> {
  if (node.generationConfig?.mode === 'agent') {
    return runAgent(node, context);
  }
  if (node.generationConfig?.mode === 'text') {
    return runTextGenerator(node, context);
  }
  return runImageGenerator(node, context);
}

async function runAgent(node: CanvasNodeData, context: CanvasRunContext): Promise<CanvasRunResult> {
  const agentEngine = node.agentConfig?.engine ?? useAgentEngineStore.getState().engine;
  if (agentEngine === 'codex-sidecar') {
    return runCodexCanvasAgent(node, context);
  }

  const config = node.generationConfig;
  const { provider, model } = resolveTextProviderForConfig(context, config);
  const startedAt = new Date().toISOString();

  function failAgentPreflight(error: string): CanvasRunResult {
    const endedAt = new Date().toISOString();
    context.addLog({
      id: createCanvasRuntimeId('log'),
      nodeId: 'output',
      providerName: provider?.profileName ?? 'Text Provider',
      model: model || 'not configured',
      status: 'failed',
      message: 'Agent preflight failed',
      startedAt,
      endedAt,
      durationMs: Date.parse(endedAt) - Date.parse(startedAt),
      error,
    });
    return { ok: false, error };
  }

  if (!provider) {
    return failAgentPreflight('Please add a text model provider before running Agent.');
  }
  if (!provider.baseUrl.trim()) {
    return failAgentPreflight('Please configure text model Base URL before running Agent.');
  }
  if (!provider.apiKey.trim()) {
    return failAgentPreflight('Please configure text model API Key before running Agent.');
  }
  if (!model.trim()) {
    return failAgentPreflight('Please choose a text model before running Agent.');
  }

  return runCanvasAgent({
    node,
    context,
    provider,
    model,
  });
}
