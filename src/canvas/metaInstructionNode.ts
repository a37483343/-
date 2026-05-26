import { callLLM } from '../services/llm';
import type { LLMImageAttachment, LLMMessage, ProviderConfig } from '../services/llm';
import { resolveImageGenerationDimensions } from '../services/imageDimensions';
import { generateImagesByCount } from '../services/imageGeneration';
import type {
  CanvasGenerationHistoryItem,
  CanvasMetaInstructionBranch,
  CanvasMetaInstructionState,
  CanvasNodeData,
  CanvasRunContext,
  CanvasRunResult,
  ImageProviderConfig,
} from '../types';
import {
  createAssetId,
  ensureImageAssetPreview,
  getImageAsset,
  saveImageAsset,
  type ImageAssetRecord,
} from '../utils/assetRepository';

const DEFAULT_BRANCH_COUNT = 5;
const MAX_BRANCH_COUNT = 12;
const META_INSTRUCTION_OUTPUT_TOKENS = 4096;
const PRODUCT_IMAGE_ANALYSIS_TIMEOUT_MS = 120000;
const IMAGE_INPUT_PORT = 'source';

export interface MetaInstructionBranch {
  title: string;
  prompt: string;
  rationale?: string;
}

export interface MetaInstructionPlan {
  status: 'ready' | 'needs_clarification';
  summary?: string;
  questions?: string[];
  branches?: MetaInstructionBranch[];
}

interface ProductReferenceImage {
  nodeId: string;
  asset: ImageAssetRecord;
}

interface ProductImageAnalysis {
  productName?: string;
  category?: string;
  visibleText?: string[];
  description?: string;
}

function createCanvasRuntimeId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function clampBranchCount(value?: number) {
  const count = Math.round(Number(value));
  if (!Number.isFinite(count)) {
    return DEFAULT_BRANCH_COUNT;
  }
  return Math.min(MAX_BRANCH_COUNT, Math.max(1, count));
}

function metaInstructionPlanningTimeoutMs(branchCount: number) {
  return Math.min(360000, 120000 + clampBranchCount(branchCount) * 20000);
}

function normalizeMetaInstructionPlanningError(error?: string) {
  if (!error) {
    return '通用元指令规划失败。';
  }
  if (/timed out|timeout|abort/i.test(error)) {
    return '通用元指令规划超时：当前需求或分支数量较大，文本模型没有在限定时间内返回。请重试，或减少分支数量、简化需求后再运行。';
  }
  return error;
}

function providerModels(provider: ProviderConfig) {
  return Array.from(new Set([
    provider.model,
    ...(provider.modelList ?? []),
  ].map((model) => model.trim()).filter(Boolean)));
}

function providerSupportsModel(provider: ProviderConfig | undefined, model?: string) {
  const cleanModel = model?.trim();
  return Boolean(provider && cleanModel && providerModels(provider).includes(cleanModel));
}

function resolveTextProvider(context: CanvasRunContext, node: CanvasNodeData) {
  const config = node.generationConfig?.mode === 'text' || node.generationConfig?.mode === 'agent'
    ? node.generationConfig
    : undefined;
  const configuredProvider = context.textProviders.find((item) => item.id === config?.providerId);
  const modelProvider = context.textProviders.find((item) => providerSupportsModel(item, config?.model));
  return configuredProvider &&
    (providerSupportsModel(configuredProvider, config?.model) || !modelProvider)
    ? configuredProvider
    : modelProvider ?? configuredProvider ?? context.textProviders[0];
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

function referenceAssetIdsForNode(source: CanvasNodeData) {
  return Array.from(new Set([
    source.assetId,
    ...(source.outputAssetIds ?? []),
  ].filter(Boolean) as string[]));
}

async function collectProductReferenceImages(node: CanvasNodeData, context: CanvasRunContext) {
  const references: ProductReferenceImage[] = [];
  const seenAssetIds = new Set<string>();
  const incomingEdges = context.edges.filter((edge) => edge.toNodeId === node.id && edge.toPortId === IMAGE_INPUT_PORT);

  for (const edge of incomingEdges) {
    const source = context.nodes.find((item) => item.id === edge.fromNodeId);
    if (!source) {
      continue;
    }

    for (const assetId of referenceAssetIdsForNode(source)) {
      if (seenAssetIds.has(assetId)) {
        continue;
      }
      const asset = await getImageAsset(assetId);
      if (asset) {
        references.push({ nodeId: source.id, asset });
        seenAssetIds.add(assetId);
      }
    }
  }

  return references;
}

function extractJsonCandidate(content: string) {
  const fenced = content.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) {
    return fenced[1].trim();
  }

  const start = content.indexOf('{');
  const end = content.lastIndexOf('}');
  if (start >= 0 && end > start) {
    return content.slice(start, end + 1);
  }

  return content.trim();
}

function asStringArray(value: unknown) {
  return Array.isArray(value)
    ? value.map((item) => typeof item === 'string' ? item.trim() : '').filter(Boolean)
    : undefined;
}

function parseProductImageAnalysis(content: string): ProductImageAnalysis | undefined {
  try {
    const parsed = JSON.parse(extractJsonCandidate(content)) as unknown;
    if (!parsed || typeof parsed !== 'object') {
      return undefined;
    }
    const record = parsed as Record<string, unknown>;
    return {
      productName: typeof record.productName === 'string' ? record.productName.trim() : undefined,
      category: typeof record.category === 'string' ? record.category.trim() : undefined,
      visibleText: asStringArray(record.visibleText),
      description: typeof record.description === 'string' ? record.description.trim() : undefined,
    };
  } catch {
    return undefined;
  }
}

function imageAttachments(references: ProductReferenceImage[]): LLMImageAttachment[] {
  return references.map((reference) => ({
    name: reference.asset.name,
    mimeType: reference.asset.mimeType,
    dataUrl: reference.asset.dataUrl,
  }));
}

async function identifyProductImage({
  references,
  provider,
  model,
}: {
  references: ProductReferenceImage[];
  provider: ProviderConfig;
  model: string;
}) {
  const result = await callLLM({
    provider: provider.providerType,
    baseUrl: provider.baseUrl,
    apiKey: provider.apiKey,
    model,
    messages: [
      {
        role: 'system',
        content: [
          '你是产品图片识别助手。请只根据图片可见信息识别产品，不要编造。',
          '如果图片中没有可见的产品名称、品牌名或可读标签，productName 必须为空字符串。',
          '只输出合法 JSON，不要输出 Markdown。',
        ].join('\n'),
      },
      {
        role: 'user',
        content: [
          '请识别已连接产品图中的产品信息，输出 JSON：',
          '{"productName":"产品名或品牌+品名，无法识别则为空","category":"品类","visibleText":["图片中可读文字"],"description":"产品外观简述"}',
        ].join('\n'),
        images: imageAttachments(references),
      },
    ],
    temperature: 0.1,
    maxTokens: 1024,
    timeoutMs: PRODUCT_IMAGE_ANALYSIS_TIMEOUT_MS,
  });

  if (!result.ok || !result.content?.trim()) {
    return { ok: false as const, error: result.error ?? '产品图识别失败。' };
  }

  const analysis = parseProductImageAnalysis(result.content);
  if (!analysis?.productName?.trim()) {
    return { ok: false as const, error: '识别不到图中的产品信息：图片里没有清晰可读的产品名、品牌名或标签。请换一张带包装/标签的产品图，或手动在节点需求里写明产品名称。' };
  }

  return { ok: true as const, analysis };
}

function productAnalysisText(analysis: ProductImageAnalysis) {
  return [
    '已连接产品图识别信息：',
    `产品名称：${analysis.productName}`,
    analysis.category ? `品类：${analysis.category}` : '',
    analysis.visibleText?.length ? `图片可见文字：${analysis.visibleText.join(' / ')}` : '',
    analysis.description ? `外观描述：${analysis.description}` : '',
  ].filter(Boolean).join('\n');
}

function normalizeBranches(value: unknown): MetaInstructionBranch[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.flatMap((item, index) => {
    if (!item || typeof item !== 'object') {
      return [];
    }
    const record = item as Record<string, unknown>;
    const prompt = typeof record.prompt === 'string'
      ? record.prompt.trim()
      : typeof record.imagePrompt === 'string'
        ? record.imagePrompt.trim()
        : '';
    if (!prompt) {
      return [];
    }

    const title = typeof record.title === 'string' && record.title.trim()
      ? record.title.trim()
      : `方案 ${index + 1}`;
    const rationale = typeof record.rationale === 'string' ? record.rationale.trim() : undefined;
    return [{ title, prompt, rationale }];
  });
}

export function parseMetaInstructionPlan(content: string): MetaInstructionPlan | undefined {
  try {
    const parsed = JSON.parse(extractJsonCandidate(content)) as unknown;
    const record = Array.isArray(parsed)
      ? { status: 'ready', branches: parsed }
      : parsed && typeof parsed === 'object'
        ? parsed as Record<string, unknown>
        : undefined;

    if (!record) {
      return undefined;
    }

    const branches = normalizeBranches(record.branches);
    const questions = asStringArray(record.questions);
    const status = record.status === 'needs_clarification' || (!branches.length && questions?.length)
      ? 'needs_clarification'
      : 'ready';

    return {
      status,
      summary: typeof record.summary === 'string' ? record.summary.trim() : undefined,
      questions,
      branches,
    };
  } catch {
    return undefined;
  }
}

export function extractRequestedBranchCount(input: string, fallback = DEFAULT_BRANCH_COUNT) {
  const matches = Array.from(input.matchAll(/(\d{1,2})\s*(?:个|条|组|张|份|种|节点|分支|方向)?/g));
  const requested = matches
    .map((match) => Number(match[1]))
    .find((count) => Number.isFinite(count) && count > 0);
  return clampBranchCount(requested ?? fallback);
}

export function buildMetaInstructionPlannerMessages({
  source,
  branchCount,
}: {
  source: string;
  branchCount: number;
}): LLMMessage[] {
  return [
    {
      role: 'system',
      content: [
        '你是“通用智能元指令设计专家”。你的任务是先判断用户需求是否足够明确，再把需求转化为可执行、结构清晰、可复用的生成指令。',
        '当前运行在一个 AI 节点画布里。若信息足够，请生成多个互不重复的图像生成提示词分支；每个分支会被写入一个文本节点，并自动连接一个图片生成节点。',
        '每个分支提示词必须能直接交给图像生成模型使用，包含主体、场景、视觉风格、构图、光线、材质、情绪、必要限制。避免空泛词，避免互相重复。',
        '若关键信息不足，请不要创建分支，改为提出最多 5 个澄清问题。',
        '只输出合法 JSON，不要输出 Markdown、解释或代码块。',
      ].join('\n'),
    },
    {
      role: 'user',
      content: [
        `需要生成的分支数量：${branchCount}`,
        '输出 JSON 结构：',
        '{"status":"ready","summary":"一句话总结","branches":[{"title":"场景标题","prompt":"完整图像生成提示词","rationale":"这个分支的设计理由"}]}',
        '若需要澄清，输出：',
        '{"status":"needs_clarification","summary":"缺少的信息","questions":["问题1","问题2"]}',
        '',
        '用户需求：',
        source,
      ].join('\n'),
    },
  ];
}

function questionsToText(plan: MetaInstructionPlan) {
  const questions = plan.questions?.length ? plan.questions : ['请补充产品品类、产品名称、核心功效、目标风格和生成数量。'];
  return [
    plan.summary ? `需要补充：${plan.summary}` : '需要补充以下信息：',
    ...questions.map((question, index) => `${index + 1}. ${question}`),
  ].join('\n');
}

function imageProviderModels(provider: ImageProviderConfig) {
  return Array.from(new Set([
    provider.model,
    ...(provider.modelList ?? []),
  ].map((model) => model.trim()).filter(Boolean)));
}

function imageProviderSupportsModel(provider: ImageProviderConfig | undefined, model?: string) {
  const cleanModel = model?.trim();
  return Boolean(provider && cleanModel && imageProviderModels(provider).includes(cleanModel));
}

function resolveImageProvider(context: CanvasRunContext, state?: CanvasMetaInstructionState) {
  const configuredProvider = context.imageProviders.find((item) => item.id === state?.settings?.imageProviderId);
  const modelProvider = context.imageProviders.find((item) => imageProviderSupportsModel(item, state?.settings?.model));
  return configuredProvider &&
    (imageProviderSupportsModel(configuredProvider, state?.settings?.model) || !modelProvider)
    ? configuredProvider
    : modelProvider ?? configuredProvider ?? context.imageProviders[0];
}

function createBranchStates(branches: MetaInstructionBranch[]): CanvasMetaInstructionBranch[] {
  return branches.map((branch, index) => ({
    id: createCanvasRuntimeId('meta-branch'),
    title: branch.title?.trim() || `分支 ${index + 1}`,
    prompt: branch.prompt.trim(),
    rationale: branch.rationale?.trim(),
    status: 'queued',
    assetIds: [],
  }));
}

function updateBranch(
  state: CanvasMetaInstructionState,
  branchId: string,
  patch: Partial<CanvasMetaInstructionBranch>,
): CanvasMetaInstructionState {
  return {
    ...state,
    branches: state.branches.map((branch) => (
      branch.id === branchId ? { ...branch, ...patch } : branch
    )),
  };
}

async function saveGeneratedImages(
  images: NonNullable<Awaited<ReturnType<typeof generateImagesByCount>>['images']>,
) {
  return Promise.all(images.map(async (image, index) => {
    const createdAt = new Date().toISOString();
    const asset = await ensureImageAssetPreview({
      id: createAssetId('meta-generated'),
      name: `meta-generated-${index + 1}.png`,
      mimeType: image.mimeType,
      dataUrl: image.dataUrl,
      createdAt,
      width: image.width,
      height: image.height,
    });
    await saveImageAsset(asset);
    return asset;
  }));
}

function imagesFromResult(result: Awaited<ReturnType<typeof generateImagesByCount>>) {
  return result.images?.length
    ? result.images
    : result.imageDataUrl
      ? [{
        dataUrl: result.imageDataUrl,
        mimeType: result.mimeType ?? 'image/png',
        width: result.width,
        height: result.height,
      }]
      : [];
}

function compoundBranchesToText(branches: CanvasMetaInstructionBranch[], imageCount: number, summary?: string) {
  const branchLines = branches.map((branch, index) => `${index + 1}. ${branch.title}`);
  return [
    summary?.trim() || `已生成 ${branches.length} 条图像提示词分支。`,
    '',
    '已写入当前通用元指令节点内部：',
    `- 提示词分支：${branches.length}`,
    `- 图片结果：${imageCount}`,
    '',
    ...branchLines,
  ].join('\n').trim();
}

function metaInstructionAssetIds(branches: CanvasMetaInstructionBranch[]) {
  return branches.flatMap((branch) => branch.assetIds);
}

export async function rerunMetaInstructionImageBranches(
  node: CanvasNodeData,
  context: CanvasRunContext,
  options: { branchIds?: string[] } = {},
): Promise<CanvasRunResult> {
  const currentState = node.metaInstructionState;
  if (!currentState?.branches.length) {
    return { ok: false, error: '当前通用元指令节点还没有可重新生成的分支。' };
  }

  const requestedIds = new Set((options.branchIds ?? []).filter(Boolean));
  const targetBranches = requestedIds.size
    ? currentState.branches.filter((branch) => requestedIds.has(branch.id))
    : currentState.branches.filter((branch) => branch.status === 'error');

  if (!targetBranches.length) {
    return {
      ok: false,
      error: requestedIds.size ? '没有找到要重新生成的分支。' : '当前没有失败分支需要重试。',
    };
  }

  const imageProvider = resolveImageProvider(context, currentState);
  if (!imageProvider || !imageProvider.baseUrl.trim() || !imageProvider.apiKey.trim()) {
    return { ok: false, error: '请先配置图片生成 Provider 的 Base URL 和 API Key。' };
  }

  const imageSettings = {
    imageProviderId: imageProvider.id,
    imageProviderLabel: imageProvider.label,
    model: currentState.settings?.model || imageProvider.model,
    aspectRatio: currentState.settings?.aspectRatio ?? node.generationConfig?.aspectRatio ?? '16:9',
    imageSize: currentState.settings?.imageSize ?? node.generationConfig?.imageSize ?? '2K',
  };
  const targetDimensions = resolveImageGenerationDimensions(imageSettings.aspectRatio, imageSettings.imageSize);
  const productImages = await collectProductReferenceImages(node, context);
  const targetIds = new Set(targetBranches.map((branch) => branch.id));
  const startedAt = new Date().toISOString();
  let metaState: CanvasMetaInstructionState = {
    ...currentState,
    status: 'generating',
    settings: imageSettings,
    startedAt: currentState.startedAt ?? startedAt,
    endedAt: undefined,
    branches: currentState.branches.map((branch) => (
      targetIds.has(branch.id)
        ? {
          ...branch,
          status: 'queued',
          assetIds: [],
          error: undefined,
          startedAt: undefined,
          endedAt: undefined,
        }
        : branch
    )),
  };
  context.updateNode(node.id, {
    status: 'running',
    error: undefined,
    metaInstructionState: metaState,
    outputAssetIds: metaInstructionAssetIds(metaState.branches),
    textOutput: compoundBranchesToText(
      metaState.branches,
      metaInstructionAssetIds(metaState.branches).length,
      metaState.summary,
    ),
  });

  const generationHistory: CanvasGenerationHistoryItem[] = [];
  let newImageCount = 0;

  for (const target of targetBranches) {
    const branch = metaState.branches.find((item) => item.id === target.id) ?? target;
    const branchStartedAt = new Date().toISOString();
    metaState = updateBranch(metaState, branch.id, {
      status: 'running',
      assetIds: [],
      error: undefined,
      startedAt: branchStartedAt,
      endedAt: undefined,
    });
    context.updateNode(node.id, { metaInstructionState: metaState });

    const imageResult = await generateImagesByCount(imageProvider, {
      prompt: branch.prompt,
      model: imageSettings.model,
      aspectRatio: imageSettings.aspectRatio,
      imageSize: imageSettings.imageSize,
      targetDimensions,
      count: 1,
      referenceImages: productImages.map((reference) => reference.asset),
    });
    const branchEndedAt = new Date().toISOString();

    if (!imageResult.ok) {
      metaState = updateBranch(metaState, branch.id, {
        status: 'error',
        error: imageResult.error ?? 'Image generation failed.',
        endedAt: branchEndedAt,
      });
      context.updateNode(node.id, { metaInstructionState: metaState });
      continue;
    }

    const images = imagesFromResult(imageResult);
    if (!images.length) {
      metaState = updateBranch(metaState, branch.id, {
        status: 'error',
        error: 'The image generation API did not return image data.',
        endedAt: branchEndedAt,
      });
      context.updateNode(node.id, { metaInstructionState: metaState });
      continue;
    }

    const assets = await saveGeneratedImages(images);
    const assetIds = assets.map((asset) => asset.id);
    newImageCount += assetIds.length;
    generationHistory.push(...assets.map((asset) => ({
      id: createCanvasRuntimeId('history'),
      assetId: asset.id,
      providerLabel: imageProvider.label,
      model: imageResult.model ?? imageSettings.model,
      prompt: branch.prompt,
      aspectRatio: imageSettings.aspectRatio,
      imageSize: imageSettings.imageSize,
      createdAt: asset.createdAt,
      status: 'success' as const,
    })));
    metaState = updateBranch(metaState, branch.id, {
      status: 'success',
      assetIds,
      endedAt: branchEndedAt,
    });
    context.updateNode(node.id, {
      metaInstructionState: metaState,
      outputAssetIds: metaInstructionAssetIds(metaState.branches),
      textOutput: compoundBranchesToText(
        metaState.branches,
        metaInstructionAssetIds(metaState.branches).length,
        metaState.summary,
      ),
    });
  }

  const finishedAt = new Date().toISOString();
  const outputAssetIds = metaInstructionAssetIds(metaState.branches);
  const failedTargets = metaState.branches.filter((branch) => targetIds.has(branch.id) && branch.status === 'error').length;
  const remainingFailures = metaState.branches.filter((branch) => branch.status === 'error').length;
  metaState = {
    ...metaState,
    status: remainingFailures ? 'error' : 'success',
    endedAt: finishedAt,
  };
  const textOutput = compoundBranchesToText(metaState.branches, outputAssetIds.length, metaState.summary);
  context.updateNode(node.id, {
    metaInstructionState: metaState,
    textOutput,
    outputAssetIds,
  });

  return {
    ok: newImageCount > 0,
    error: newImageCount
      ? failedTargets ? `重新生成完成，但仍有 ${failedTargets} 个分支失败。` : undefined
      : '所选分支图片重新生成失败。',
    outputs: {
      text: metaState.branches.map((branch) => branch.prompt),
      textOutput,
      imageAssetIds: outputAssetIds,
      generationHistory,
    },
  };
}

export async function runMetaInstructionNode(
  node: CanvasNodeData,
  context: CanvasRunContext,
): Promise<CanvasRunResult> {
  const textSource = collectTextInputs(node, context).trim();
  const productImages = await collectProductReferenceImages(node, context);
  const startedAt = new Date().toISOString();
  const provider = resolveTextProvider(context, node);
  const model = node.generationConfig?.model || provider?.model || '';

  function fail(error: string): CanvasRunResult {
    const endedAt = new Date().toISOString();
    context.addLog({
      id: createCanvasRuntimeId('log'),
      nodeId: 'output',
      providerName: provider?.profileName ?? 'Text Provider',
      model: model || 'not configured',
      status: 'failed',
      message: 'Meta instruction preflight failed',
      startedAt,
      endedAt,
      durationMs: Date.parse(endedAt) - Date.parse(startedAt),
      error,
    });
    context.updateNode(node.id, { status: 'error', error });
    return { ok: false, error };
  }

  if (!provider) {
    return fail('请先添加文本模型 Provider。');
  }
  if (!provider.baseUrl.trim()) {
    return fail('请先配置文本模型 Base URL。');
  }
  if (!provider.apiKey.trim()) {
    return fail('请先配置文本模型 API Key。');
  }
  if (!model.trim()) {
    return fail('请先选择文本模型。');
  }
  if (!textSource && !productImages.length) {
    return fail('请先填写需求，或连接一张带产品名称/标签的产品图。');
  }

  const branchCount = clampBranchCount(node.generationConfig?.count);
  context.updateNode(node.id, { status: 'running', error: undefined });
  context.addLog({
    id: createCanvasRuntimeId('log'),
    nodeId: 'output',
    providerName: provider.profileName,
    model,
    status: 'started',
    message: `Meta instruction planning started for ${branchCount} branch(es).`,
    startedAt,
  });

  let source = textSource;
  let productAnalysis: ProductImageAnalysis | undefined;
  if (productImages.length) {
    const productResult = await identifyProductImage({ references: productImages, provider, model });
    if (!productResult.ok) {
      return fail(productResult.error);
    }
    productAnalysis = productResult.analysis;
    source = [
      source || '请基于已连接产品图生成图像提示词分支。',
      productAnalysisText(productAnalysis),
      '后续图片生成节点必须把该产品作为主体，并保持产品外观、包装和品牌识别一致。',
    ].join('\n\n');
  }

  const result = await callLLM({
    provider: provider.providerType,
    baseUrl: provider.baseUrl,
    apiKey: provider.apiKey,
    model,
    messages: buildMetaInstructionPlannerMessages({ source, branchCount }),
    temperature: 0.42,
    maxTokens: META_INSTRUCTION_OUTPUT_TOKENS,
    timeoutMs: metaInstructionPlanningTimeoutMs(branchCount),
  });
  const endedAt = new Date().toISOString();

  if (!result.ok || !result.content?.trim()) {
    const error = normalizeMetaInstructionPlanningError(result.error);
    context.addLog({
      id: createCanvasRuntimeId('log'),
      nodeId: 'output',
      providerName: provider.profileName,
      model,
      status: 'failed',
      message: 'Meta instruction planning failed',
      startedAt,
      endedAt,
      durationMs: Date.parse(endedAt) - Date.parse(startedAt),
      error,
    });
    return { ok: false, error };
  }

  const plan = parseMetaInstructionPlan(result.content);
  if (!plan) {
    const error = '模型没有返回可解析的 JSON 规划结果，请重试或简化需求。';
    context.addLog({
      id: createCanvasRuntimeId('log'),
      nodeId: 'output',
      providerName: provider.profileName,
      model,
      status: 'failed',
      message: 'Meta instruction parse failed',
      startedAt,
      endedAt,
      durationMs: Date.parse(endedAt) - Date.parse(startedAt),
      error,
    });
    return { ok: false, error };
  }

  if (plan.status === 'needs_clarification') {
    const textOutput = questionsToText(plan);
    context.addLog({
      id: createCanvasRuntimeId('log'),
      nodeId: 'output',
      providerName: provider.profileName,
      model,
      status: 'success',
      message: 'Meta instruction needs clarification.',
      startedAt,
      endedAt,
      durationMs: Date.parse(endedAt) - Date.parse(startedAt),
    });
    return {
      ok: true,
      outputs: {
        text: [textOutput],
        textOutput,
      },
    };
  }

  const branches = (plan.branches ?? []).slice(0, branchCount);
  if (!branches.length) {
    return { ok: false, error: '模型没有返回可用的分支提示词。' };
  }

  const imageProvider = resolveImageProvider(context, node.metaInstructionState);
  if (!imageProvider || !imageProvider.baseUrl.trim() || !imageProvider.apiKey.trim()) {
    return { ok: false, error: '请先配置图片生成 Provider 的 Base URL 和 API Key。' };
  }
  const imageModel = node.metaInstructionState?.settings?.model || imageProvider.model;
  const imageSettings = {
    imageProviderId: imageProvider.id,
    imageProviderLabel: imageProvider.label,
    model: imageModel,
    aspectRatio: node.generationConfig?.aspectRatio ?? '16:9',
    imageSize: node.generationConfig?.imageSize ?? '2K',
  };
  const targetDimensions = resolveImageGenerationDimensions(imageSettings.aspectRatio, imageSettings.imageSize);
  let metaState: CanvasMetaInstructionState = {
    status: 'generating',
    branchCount,
    concurrency: 1,
    summary: plan.summary,
    productName: productAnalysis?.productName,
    productCategory: productAnalysis?.category,
    productDescription: productAnalysis?.description,
    visibleText: productAnalysis?.visibleText,
    settings: imageSettings,
    branches: createBranchStates(branches),
    startedAt,
  };
  context.updateNode(node.id, {
    metaInstructionState: metaState,
    textOutput: compoundBranchesToText(metaState.branches, 0, plan.summary),
    outputAssetIds: [],
  });

  const generatedAssetIds: string[] = [];
  const generationHistory: CanvasGenerationHistoryItem[] = [];
  for (const branch of metaState.branches) {
    const branchStartedAt = new Date().toISOString();
    metaState = updateBranch(metaState, branch.id, { status: 'running', error: undefined, startedAt: branchStartedAt });
    context.updateNode(node.id, { metaInstructionState: metaState });

    const imageResult = await generateImagesByCount(imageProvider, {
      prompt: branch.prompt,
      model: imageModel,
      aspectRatio: imageSettings.aspectRatio,
      imageSize: imageSettings.imageSize,
      targetDimensions,
      count: 1,
      referenceImages: productImages.map((reference) => reference.asset),
    });
    const branchEndedAt = new Date().toISOString();

    if (!imageResult.ok) {
      metaState = updateBranch(metaState, branch.id, {
        status: 'error',
        error: imageResult.error ?? 'Image generation failed.',
        endedAt: branchEndedAt,
      });
      context.updateNode(node.id, { metaInstructionState: metaState });
      continue;
    }

    const images = imagesFromResult(imageResult);
    if (!images.length) {
      metaState = updateBranch(metaState, branch.id, {
        status: 'error',
        error: 'The image generation API did not return image data.',
        endedAt: branchEndedAt,
      });
      context.updateNode(node.id, { metaInstructionState: metaState });
      continue;
    }

    const assets = await saveGeneratedImages(images);
    const assetIds = assets.map((asset) => asset.id);
    generatedAssetIds.push(...assetIds);
    generationHistory.push(...assets.map((asset) => ({
      id: createCanvasRuntimeId('history'),
      assetId: asset.id,
      providerLabel: imageProvider.label,
      model: imageResult.model ?? imageModel,
      prompt: branch.prompt,
      aspectRatio: imageSettings.aspectRatio,
      imageSize: imageSettings.imageSize,
      createdAt: asset.createdAt,
      status: 'success' as const,
    })));
    metaState = updateBranch(metaState, branch.id, {
      status: 'success',
      assetIds,
      endedAt: branchEndedAt,
    });
    context.updateNode(node.id, {
      metaInstructionState: metaState,
      outputAssetIds: generatedAssetIds,
      textOutput: compoundBranchesToText(metaState.branches, generatedAssetIds.length, plan.summary),
    });
  }

  const failedCount = metaState.branches.filter((branch) => branch.status === 'error').length;
  const finishedAt = new Date().toISOString();
  metaState = {
    ...metaState,
    status: generatedAssetIds.length ? 'success' : 'error',
    endedAt: finishedAt,
  };
  const textOutput = compoundBranchesToText(metaState.branches, generatedAssetIds.length, plan.summary);
  context.updateNode(node.id, {
    metaInstructionState: metaState,
    textOutput,
    outputAssetIds: generatedAssetIds,
  });

  context.addLog({
    id: createCanvasRuntimeId('log'),
    nodeId: 'output',
    providerName: provider.profileName,
    model,
    status: generatedAssetIds.length ? 'success' : 'failed',
    message: `Meta instruction generated ${metaState.branches.length} internal branch(es), ${generatedAssetIds.length} image(s), ${failedCount} failed.`,
    startedAt,
    endedAt: finishedAt,
    durationMs: Date.parse(finishedAt) - Date.parse(startedAt),
  });

  return {
    ok: generatedAssetIds.length > 0,
    error: generatedAssetIds.length ? undefined : '所有内部图片生成任务都失败了。',
    outputs: {
      text: branches.map((branch) => branch.prompt),
      textOutput,
      imageAssetIds: generatedAssetIds,
      generationHistory,
    },
  };
}
