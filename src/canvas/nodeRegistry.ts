import { generateImage } from '../services/imageGeneration';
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
} as const;

function createCanvasRuntimeId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

const nodeDefinitions: Record<CanvasNodeType, CanvasNodeDefinition> = {
  prompt: {
    type: 'prompt',
    title: 'Prompt 节点',
    ports: [
      { id: PORTS.textOut, name: 'Text', type: 'text', direction: 'output' },
    ],
  },
  'model-call': {
    type: 'model-call',
    title: '模型调用节点',
    executable: true,
    ports: [
      { id: PORTS.generatorPromptIn, name: 'Prompt', type: 'text', direction: 'input', multiple: true },
      { id: PORTS.generatorReferencesIn, name: 'References', type: 'image', direction: 'input', multiple: true },
      { id: PORTS.generatorImagesOut, name: 'Generated images', type: 'image', direction: 'output', multiple: true },
    ],
    executor: runImageGenerator,
  },
  result: {
    type: 'result',
    title: '结果节点',
    ports: [
      { id: PORTS.imageIn, name: 'Source', type: 'image', direction: 'input' },
      { id: PORTS.imageOut, name: 'Image', type: 'image', direction: 'output' },
    ],
  },
  'text-organize': {
    type: 'text-organize',
    title: '文本整理节点',
    ports: [
      { id: 'input', name: 'Input', type: 'text', direction: 'input', multiple: true },
      { id: PORTS.textOut, name: 'Text', type: 'text', direction: 'output' },
    ],
  },
  'media-prompt': {
    type: 'media-prompt',
    title: '图片/视频提示词节点',
    ports: [
      { id: 'input', name: 'Input', type: 'text', direction: 'input', multiple: true },
      { id: PORTS.textOut, name: 'Prompt', type: 'text', direction: 'output' },
    ],
  },
  api: {
    type: 'api',
    title: 'API 设置',
    ports: [],
  },
  text: {
    type: 'text',
    title: '文本',
    ports: [
      { id: PORTS.textOut, name: 'Text', type: 'text', direction: 'output' },
    ],
  },
  image: {
    type: 'image',
    title: '图片',
    ports: [
      { id: PORTS.imageIn, name: 'Source', type: 'image', direction: 'input' },
      { id: PORTS.imageOut, name: 'Image', type: 'image', direction: 'output' },
    ],
  },
  video: {
    type: 'video',
    title: '视频',
    ports: [
      { id: 'video', name: 'Video', type: 'video', direction: 'output' },
    ],
  },
  audio: {
    type: 'audio',
    title: '音频',
    ports: [
      { id: 'audio', name: 'Audio', type: 'audio', direction: 'output' },
    ],
  },
  agent: {
    type: 'agent',
    title: 'Agent',
    ports: [
      { id: 'input', name: 'Input', type: 'json', direction: 'input', multiple: true },
      { id: 'output', name: 'Output', type: 'json', direction: 'output' },
    ],
  },
  generator: {
    type: 'generator',
    title: '图片生成',
    executable: true,
    ports: [
      { id: PORTS.generatorPromptIn, name: 'Prompt', type: 'text', direction: 'input', multiple: true },
      { id: PORTS.generatorReferencesIn, name: 'References', type: 'image', direction: 'input', multiple: true },
      { id: PORTS.generatorImagesOut, name: 'Generated images', type: 'image', direction: 'output', multiple: true },
    ],
    executor: runImageGenerator,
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
    return { ok: false, error: '本轮只支持图片生成。' };
  }

  const provider = context.imageProviders.find((item) => item.id === config.providerId);
  if (!provider || !provider.apiKey.trim() || !provider.baseUrl.trim()) {
    return {
      ok: false,
      error: '请先在 API 设置节点中填写图片生成 API 的 Base URL 和 API Key。',
    };
  }

  const { prompt, referenceImages } = await collectGeneratorInputs(node, context);
  if (!prompt.trim()) {
    return {
      ok: false,
      error: '请在生成节点或连接的文本/图片节点里填写描述。',
    };
  }

  const startedAt = new Date().toISOString();
  context.updateNode(node.id, { status: 'running', error: undefined });
  context.addLog({
    id: createCanvasRuntimeId('log'),
    nodeId: 'output',
    providerName: provider.label,
    model: config.model || provider.model,
    status: 'started',
    message: `开始生成：${node.title}`,
    startedAt,
  });

  const result = await generateImage(provider, {
    prompt,
    model: config.model || provider.model,
    aspectRatio: config.aspectRatio,
    count: config.count,
    imageSize: '2K',
    referenceImages,
  });
  const endedAt = new Date().toISOString();

  if (!result.ok) {
    context.addLog({
      id: createCanvasRuntimeId('log'),
      nodeId: 'output',
      providerName: provider.label,
      model: config.model || provider.model,
      status: 'failed',
      message: '画布图片生成失败',
      startedAt,
      endedAt,
      durationMs: Date.parse(endedAt) - Date.parse(startedAt),
      error: result.error,
    });
    return { ok: false, error: result.error ?? '图片生成失败' };
  }

  const images = result.images?.length
    ? result.images
    : result.imageDataUrl
      ? [{ dataUrl: result.imageDataUrl, mimeType: result.mimeType ?? 'image/png' }]
      : [];

  if (!images.length) {
    return { ok: false, error: '图片生成接口没有返回图片。' };
  }

  const assets = await Promise.all(images.map(async (image, index) => {
    const asset = {
      id: createAssetId('generated'),
      name: `generated-${index + 1}.png`,
      mimeType: image.mimeType,
      dataUrl: image.dataUrl,
      createdAt: new Date().toISOString(),
    };
    await saveImageAsset(asset);
    return asset;
  }));

  const resultNodes = assets.map((asset, index) => {
    const resultNode = context.addNode('result', {
      x: node.position.x + node.size.width + 96,
      y: node.position.y + index * 455,
    }, {
      title: assets.length > 1 ? `生成图片 ${index + 1}` : '生成图片',
      prompt: `来源：${node.title}\n\n${prompt}`,
      assetId: asset.id,
      size: { width: 560, height: 420 },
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
    model: config.model || provider.model,
    status: 'success',
    message: `画布图片生成完成，共 ${assets.length} 张，已创建 ${resultNodes.length} 个图片节点`,
    startedAt,
    endedAt,
    durationMs: Date.parse(endedAt) - Date.parse(startedAt),
  });

  return {
    ok: true,
    outputs: { imageAssetIds: assets.map((asset) => asset.id) },
    createdNodeIds: resultNodes.map((item) => item.id),
  };
}
