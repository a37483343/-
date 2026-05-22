import { generateImage } from '../services/imageGeneration';
import { callLLM } from '../services/llm';
import { createAgentCanvasTools } from '../knowledge-base/agentCanvasTools';
import { buildAgentContext } from '../knowledge-base/agentContextBuilder';
import { upsertKnowledge } from '../knowledge-base/knowledgeStore';
import { inferAgentTaskType } from '../knowledge-base/workflowTemplates';
import type {
  CanvasEdgeData,
  CanvasNodeData,
  CanvasNodeDefinition,
  CanvasNodeType,
  CanvasPortDefinition,
  CanvasRunContext,
  CanvasRunResult,
} from '../types';
import { createAssetId, getImageAsset, saveImageAsset, type ImageAssetRecord } from '../utils/imageAssets';

export const PORTS = {
  textOut: 'text',
  imageIn: 'source',
  imageOut: 'image',
  generatorPromptIn: 'prompt',
  generatorReferencesIn: 'references',
  generatorImagesOut: 'generatedImages',
  generatorTextOut: 'generatedText',
  textIn: 'sourceText',
} as const;

function createCanvasRuntimeId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

const nodeDefinitions: Record<CanvasNodeType, CanvasNodeDefinition> = {
  prompt: {
    type: 'prompt',
    title: 'Prompt node',
    ports: [
      { id: PORTS.textOut, name: 'Text', type: 'text', direction: 'output' },
    ],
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

async function collectGeneratorInputs(node: CanvasNodeData, context: CanvasRunContext) {
  const promptParts = [node.prompt?.trim()].filter(Boolean) as string[];
  const referenceImages: ImageAssetRecord[] = [];
  const incomingEdges = context.edges.filter((edge) => edge.toNodeId === node.id);

  for (const edge of incomingEdges) {
    const source = context.nodes.find((item) => item.id === edge.fromNodeId);
    if (!source) {
      continue;
    }

    if (edge.toPortId === PORTS.generatorPromptIn && source.prompt?.trim()) {
      promptParts.push(`${source.title}: ${source.prompt.trim()}`);
    }

    if (edge.toPortId === PORTS.generatorReferencesIn && source.assetId) {
      const asset = await getImageAsset(source.assetId);
      if (asset) {
        referenceImages.push(asset);
      }
    }
  }

  return {
    prompt: promptParts.join('\n\n'),
    referenceImages,
  };
}

async function runImageGenerator(node: CanvasNodeData, context: CanvasRunContext): Promise<CanvasRunResult> {
  const config = node.generationConfig;
  if (!config || config.mode !== 'image') {
    return { ok: false, error: 'This runner only supports image generation mode.' };
  }

  const provider = context.imageProviders.find((item) => item.id === config.providerId);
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

  const result = await generateImage(provider, {
    prompt,
    model,
    aspectRatio: config.aspectRatio,
    count: config.count,
    imageSize: config.imageSize ?? '2K',
    referenceImages,
  });
  const endedAt = new Date().toISOString();

  if (!result.ok) {
    context.addLog({
      id: createCanvasRuntimeId('log'),
      nodeId: 'output',
      providerName: provider.label,
      model,
      status: 'failed',
      message: 'Image generation failed',
      startedAt,
      endedAt,
      durationMs: Date.parse(endedAt) - Date.parse(startedAt),
      error: result.error,
    });
    return { ok: false, error: result.error ?? 'Image generation failed' };
  }

  const images = result.images?.length
    ? result.images
    : result.imageDataUrl
      ? [{ dataUrl: result.imageDataUrl, mimeType: result.mimeType ?? 'image/png' }]
      : [];

  if (!images.length) {
    return { ok: false, error: 'The image generation API did not return any images.' };
  }

  const assets = await Promise.all(images.map(async (image, index) => {
    const createdAt = new Date().toISOString();
    const asset = {
      id: createAssetId('generated'),
      name: `generated-${index + 1}.png`,
      mimeType: image.mimeType,
      dataUrl: image.dataUrl,
      createdAt,
    };
    await saveImageAsset(asset);
    return asset;
  }));

  const historyItems = assets.map((asset) => ({
    id: createCanvasRuntimeId('history'),
    assetId: asset.id,
    providerLabel: provider.label,
    model,
    prompt,
    aspectRatio: config.aspectRatio,
    imageSize: config.imageSize ?? '2K',
    createdAt: asset.createdAt,
    status: 'success' as const,
  }));

  const resultNodes = assets.map((asset, index) => {
    const resultNode = context.addNode('result', {
      x: node.position.x + node.size.width + 96,
      y: node.position.y + index * 350,
    }, {
      title: assets.length > 1 ? `Generated image ${index + 1}` : 'Generated image',
      prompt: `Source: ${node.title}\n\n${prompt}`,
      assetId: asset.id,
      size: { width: 560, height: 315 },
    });
    context.addEdge({
      fromNodeId: node.id,
      fromHandle: 'right',
      fromPortId: PORTS.generatorImagesOut,
      toNodeId: resultNode.id,
      toHandle: 'left',
      toPortId: PORTS.imageIn,
      type: 'result',
    });
    return resultNode;
  });

  context.addLog({
    id: createCanvasRuntimeId('log'),
    nodeId: 'output',
    providerName: provider.label,
    model,
    status: 'success',
    message: `Image generation completed: ${assets.length} image(s), created ${resultNodes.length} result node(s).`,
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
    createdNodeIds: resultNodes.map((item) => item.id),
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
    timeoutMs: 60000,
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
    prompt: content,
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

  if (!provider || !provider.apiKey.trim() || !provider.baseUrl.trim()) {
    return { ok: false, error: 'Please configure text model Base URL and API Key before running Agent.' };
  }

  const userInput = node.prompt?.trim() ?? '';
  if (!userInput) {
    return { ok: false, error: 'Please enter an Agent task in the node prompt.' };
  }

  const model = config?.model || provider.model;
  const taskType = inferAgentTaskType(`${node.title}\n${userInput}`);
  const agentContext = buildAgentContext({
    projectId: context.projectId,
    currentNode: node,
    nodes: context.nodes,
    edges: context.edges,
    userInput,
    taskType,
  });
  const tools = createAgentCanvasTools(node, context);
  const startedAt = new Date().toISOString();

  context.updateNode(node.id, { status: 'running', error: undefined });
  context.addLog({
    id: createCanvasRuntimeId('log'),
    nodeId: 'output',
    providerName: provider.profileName,
    model,
    status: 'started',
    message: `Plan: Agent task "${node.title}" (${taskType}) will use ${agentContext.sources.length} knowledge source(s).`,
    startedAt,
  });
  context.addLog({
    id: createCanvasRuntimeId('log'),
    nodeId: 'output',
    providerName: provider.profileName,
    model,
    status: 'started',
    message: `Action: building context and calling model ${model}.`,
    startedAt,
  });

  const result = await callLLM({
    provider: provider.providerType,
    baseUrl: provider.baseUrl,
    apiKey: provider.apiKey,
    model,
    messages: [
      { role: 'system', content: 'You are a canvas Agent. Use the provided knowledge-base context and return a practical result for the current canvas task. Structure the answer with Plan, Action, Observation, and Result sections. If you recommend canvas edits, describe them explicitly; the app will only apply edits through controlled local tools.' },
      { role: 'user', content: agentContext.contextText },
    ],
    temperature: 0.35,
    maxTokens: 4096,
    timeoutMs: 60000,
  });
  const endedAt = new Date().toISOString();

  if (!result.ok || !result.content?.trim()) {
    context.addLog({
      id: createCanvasRuntimeId('log'),
      nodeId: 'output',
      providerName: provider.profileName,
      model,
      status: 'failed',
      message: 'Agent task failed',
      startedAt,
      endedAt,
      durationMs: Date.parse(endedAt) - Date.parse(startedAt),
      error: result.error,
    });
    return { ok: false, error: result.error ?? 'Agent task failed' };
  }

  const content = result.content.trim();
  const observation = tools.createTextNode('Agent output', content);

  context.addLog({
    id: createCanvasRuntimeId('log'),
    nodeId: 'output',
    providerName: provider.profileName,
    model,
    status: observation.ok ? 'success' : 'failed',
    message: `Observation: ${observation.message}`,
    startedAt,
    endedAt,
    durationMs: Date.parse(endedAt) - Date.parse(startedAt),
  });

  upsertKnowledge({
    type: 'agent-output',
    title: `${node.title} output`,
    content,
    tags: ['agent-output', 'auto-save', taskType],
    summary: content,
    relatedNodeIds: [node.id, ...(observation.nodeIds ?? []), ...agentContext.connectedNodeIds],
    metadata: {
      source: 'agent',
      taskType,
      sourceTask: userInput,
      sourceKnowledgeIds: agentContext.sources.map((source) => source.id),
    },
  }, context.projectId);

  context.addLog({
    id: createCanvasRuntimeId('log'),
    nodeId: 'output',
    providerName: provider.profileName,
    model,
    status: 'success',
    message: `Result: Agent task completed with ${agentContext.sources.length} knowledge source(s).`,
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
    createdNodeIds: observation.nodeIds ?? [],
  };
}
