import { runCanvasAgent } from './agent/agentOrchestrator';
import { runMetaInstructionNode } from './metaInstructionNode';
import { resolveImageGenerationDimensions } from '../services/imageDimensions';
import { MAX_IMAGE_GENERATION_COUNT, generateImagesByCount } from '../services/imageGeneration';
import { callLLM } from '../services/llm';
import { canonicalOpenAIImageModel } from '../services/llm/openaiImageModels';
import { TEXT_GENERATION_TIMEOUT_MS } from '../services/llm/timeouts';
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
import {
  buildPromptOptimizationMessages,
  createPromptOptimizationHistoryItem,
  MAX_PROMPT_OPTIMIZATION_HISTORY,
  normalizeOptimizedPromptOutput,
  normalizePromptOptimizationType,
  optimizePromptSource,
} from './promptOptimizer';
import { compareReferenceInputEdges } from './referenceInputSlots';
import {
  createAssetId,
  ensureImageAssetPreview,
  getImageAsset,
  saveImageAsset,
  type ImageAssetRecord,
} from '../utils/assetRepository';
import {
  collectGeneratorReferenceAssetIds,
} from './generatorInputSources';
import { ECOMMERCE_POSTER_NODE_TYPE } from './metaInstructionKinds';
import { saveGeneratedImageHistoryFromAssets } from '../utils/generatedHistoryStorage';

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

function canvasErrorMessage(error: unknown) {
  if (typeof DOMException !== 'undefined' && error instanceof DOMException) {
    return `${error.name}: ${error.message || 'Local image storage failed'}`;
  }
  if (error instanceof Error) {
    return error.message || error.name;
  }
  return 'Unknown error';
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

function textProviderModels(provider: CanvasRunContext['textProviders'][number]) {
  return Array.from(new Set([
    provider.model,
    ...(provider.modelList ?? []),
  ].map((model) => model.trim()).filter(Boolean)));
}

function textProviderSupportsModel(provider: CanvasRunContext['textProviders'][number] | undefined, model?: string) {
  const cleanModel = model?.trim();
  return Boolean(provider && cleanModel && textProviderModels(provider).includes(cleanModel));
}

function resolveTextProviderForConfig(context: CanvasRunContext, config: CanvasNodeData['generationConfig']) {
  const configuredProvider = context.textProviders.find((item) => item.id === config?.providerId);
  const modelProvider = context.textProviders.find((item) => textProviderSupportsModel(item, config?.model));
  return configuredProvider &&
    (textProviderSupportsModel(configuredProvider, config?.model) || !modelProvider)
    ? configuredProvider
    : modelProvider ?? configuredProvider ?? context.textProviders[0];
}

function resolveImageProviderForConfig(context: CanvasRunContext, config: CanvasNodeData['generationConfig']) {
  const configuredProvider = context.imageProviders.find((item) => item.id === config?.providerId);
  const modelProvider = context.imageProviders.find((item) => imageProviderSupportsModel(item, config?.model));
  return configuredProvider &&
    (imageProviderSupportsModel(configuredProvider, config?.model) || !modelProvider)
    ? configuredProvider
    : modelProvider ?? configuredProvider;
}

const nodeDefinitions: Record<CanvasNodeType, CanvasNodeDefinition> = {
  prompt: {
    type: 'prompt',
    title: 'Prompt node',
    ports: [
      { id: PORTS.textOut, name: 'Text', type: 'text', direction: 'output' },
    ],
  },
  'meta-instruction': {
    type: 'meta-instruction',
    title: 'Universal meta-instruction node',
    executable: true,
    ports: [
      { id: PORTS.textIn, name: 'Requirement', type: 'text', direction: 'input', multiple: true },
      { id: PORTS.imageIn, name: 'Product image', type: 'image', direction: 'input', multiple: true },
      { id: PORTS.textOut, name: 'Branches', type: 'text', direction: 'output' },
      { id: PORTS.generatorImagesOut, name: 'Generated images', type: 'image', direction: 'output', multiple: true },
    ],
    executor: runMetaInstructionNode,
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
  'prompt-optimizer': {
    type: 'prompt-optimizer',
    title: 'Prompt optimizer node',
    executable: true,
    ports: [
      { id: PORTS.optimizerInput, name: 'Raw prompt', type: 'text', direction: 'input', multiple: true },
      { id: PORTS.textOut, name: 'Optimized prompt', type: 'text', direction: 'output' },
    ],
    executor: runPromptOptimizer,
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
  return nodeDefinitions[type];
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

function uniqueReferenceAssetIds(node: CanvasNodeData) {
  return Array.from(new Set([
    node.assetId,
    ...(node.outputAssetIds ?? []),
  ].filter(Boolean) as string[]));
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
      referenceImages.push(asset);
    }
  }

  return {
    prompt: promptParts.join('\n\n'),
    referenceImages: sortReferenceImages(referenceImages, node.generationConfig?.referenceAssetOrder),
  };
}

function textOutputForNode(node: CanvasNodeData) {
  return node.textOutput?.trim() || node.prompt?.trim() || '';
}

function collectTextInputs(node: CanvasNodeData, context: CanvasRunContext) {
  const promptParts = [node.prompt?.trim()].filter(Boolean) as string[];
  const incomingEdges = context.edges.filter((edge) => edge.toNodeId === node.id);

  for (const edge of incomingEdges) {
    const source = context.nodes.find((item) => item.id === edge.fromNodeId);
    if (!source) {
      continue;
    }
    const sourceText = textOutputForNode(source);
    if (sourceText) {
      promptParts.push(`${source.title}: ${sourceText}`);
    }
  }

  return promptParts.join('\n\n');
}

async function runPromptOptimizer(node: CanvasNodeData, context: CanvasRunContext): Promise<CanvasRunResult> {
  const source = collectTextInputs(node, context).trim();
  if (!source) {
    return { ok: false, error: 'Please enter a prompt before optimizing.' };
  }

  const type = normalizePromptOptimizationType(node.promptOptimizationType);
  const config = node.generationConfig?.mode === 'text' ? node.generationConfig : undefined;
  const provider = resolveTextProviderForConfig(context, config);
  const model = config?.model || provider?.model || '';
  const hasLLMConfig = Boolean(provider?.baseUrl.trim() && provider.apiKey.trim() && model.trim());
  const shouldUseLLM = Boolean(config) || hasLLMConfig;

  if (shouldUseLLM && !hasLLMConfig) {
    const error = 'Please configure the selected text model provider before running AI prompt optimization.';
    context.updateNode(node.id, { status: 'error', error });
    return { ok: false, error };
  }

  const optimizerResult = hasLLMConfig && provider
    ? await (async () => {
      context.updateNode(node.id, { status: 'running', error: undefined });
      const result = await callLLM({
        provider: provider.providerType,
        baseUrl: provider.baseUrl,
        apiKey: provider.apiKey,
        model,
        messages: buildPromptOptimizationMessages(source, type),
        temperature: 0.25,
        maxTokens: 2400,
        timeoutMs: 90000,
      });

      if (!result.ok || !result.content?.trim()) {
        return {
          ok: false as const,
          error: result.error ?? 'Prompt optimization failed.',
        };
      }

      return {
        ok: true as const,
        optimized: normalizeOptimizedPromptOutput(result.content),
        optimizer: 'llm' as const,
        providerId: provider.id,
        providerLabel: provider.profileName,
        model,
      };
    })()
    : {
      ok: true as const,
      optimized: optimizePromptSource(source, type),
      optimizer: 'local' as const,
    };

  if (!optimizerResult.ok || !optimizerResult.optimized.trim()) {
    const error = !optimizerResult.ok
      ? optimizerResult.error
      : 'Prompt optimization returned empty content.';
    context.updateNode(node.id, { status: 'error', error });
    return { ok: false, error };
  }

  const optimized = optimizerResult.optimized.trim();
  const version = createPromptOptimizationHistoryItem({
    type,
    source,
    optimized,
    optimizer: optimizerResult.optimizer,
    providerId: 'providerId' in optimizerResult ? optimizerResult.providerId : undefined,
    providerLabel: 'providerLabel' in optimizerResult ? optimizerResult.providerLabel : undefined,
    model: 'model' in optimizerResult ? optimizerResult.model : undefined,
  });
  const history = [
    version,
    ...(node.promptOptimizationHistory ?? []),
  ].slice(0, MAX_PROMPT_OPTIMIZATION_HISTORY);

  context.updateNode(node.id, {
    status: 'success',
    error: undefined,
    textOutput: optimized,
    promptOptimizationType: type,
    promptOptimizationHistory: history,
  });

  return {
    ok: true,
    outputs: {
      text: [optimized],
      textOutput: optimized,
    },
  };
}

async function runImageGenerator(node: CanvasNodeData, context: CanvasRunContext): Promise<CanvasRunResult> {
  const config = node.generationConfig;
  if (!config || config.mode !== 'image') {
    return { ok: false, error: 'This runner only supports image generation mode.' };
  }

  const provider = resolveImageProviderForConfig(context, config);
  if (!provider || !provider.apiKey.trim() || !provider.baseUrl.trim()) {
    return {
      ok: false,
      error: 'Please configure image API Base URL and API Key first.',
    };
  }

  const { prompt, referenceImages } = await collectGeneratorInputs(node, context);
  if (!prompt.trim()) {
    return {
      ok: false,
      error: 'Please enter a prompt on the generator node or connected input nodes.',
    };
  }

  const model = config.model || provider.model;
  const requestCount = Math.max(1, Math.min(MAX_IMAGE_GENERATION_COUNT, Math.round(config.count || 1)));
  const imageSize = config.imageSize ?? '2K';
  const targetDimensions = resolveImageGenerationDimensions(config.aspectRatio, imageSize);
  const startedAt = new Date().toISOString();
  context.updateNode(node.id, { status: 'running', error: undefined });
  context.addLog({
    id: createCanvasRuntimeId('log'),
    nodeId: 'output',
    providerName: provider.label,
    model,
    status: 'started',
    message: `Starting image generation: ${node.title}`,
    startedAt,
  });

  const result = await generateImagesByCount(provider, {
    prompt,
    model,
    aspectRatio: config.aspectRatio,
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
    aspectRatio: config.aspectRatio,
    imageSize: config.imageSize ?? '2K',
    createdAt: asset.createdAt,
    status: 'success' as const,
  }));

  try {
    await saveGeneratedImageHistoryFromAssets(assets, {
      title: node.title || '生成图片',
      prompt,
      providerLabel: provider.label,
      model: completedModel,
      aspectRatio: config.aspectRatio,
      imageSize: config.imageSize ?? '2K',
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

  const provider = context.textProviders.find((item) => item.id === config.providerId) ??
    context.textProviders.find((item) => item.model === config.model) ??
    context.textProviders[0];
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

  const model = config.model || provider.model;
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
  const config = node.generationConfig;
  const provider = config?.providerId
    ? context.textProviders.find((item) => item.id === config.providerId) ?? context.textProviders[0]
    : context.textProviders[0];
  const model = config?.model || provider?.model || '';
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
