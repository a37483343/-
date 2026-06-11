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
import { withImageFileExtension } from '../utils/imageAssetNaming';
import { saveGeneratedImageHistoryFromAssets } from '../utils/generatedHistoryStorage';
import {
  createGptImage2EcommercePosterPrompt,
  createGptImage2EcommercePosterRetryPrompt,
  detectPosterCropRisk,
  shouldUseGptImage2EcommercePosterAdapter,
} from './gptImage2EcommercePosterAdapter';
import {
  ECOMMERCE_POSTER_NODE_TYPE,
  ECOMMERCE_POSTER_PROMPT,
  metaInstructionNodeLabel,
} from './metaInstructionKinds';
import {
  isCanvasRunAbortError,
  resolveCanvasImageProviderFromSettings,
  resolveCanvasTextProviderForNode,
} from './runtime';

const DEFAULT_BRANCH_COUNT = 5;
const MAX_BRANCH_COUNT = 12;
const META_INSTRUCTION_DEFAULT_IMAGE_CONCURRENCY = 2;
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

interface MetaInstructionRuntimeConfig {
  label: string;
  shortLabel: string;
  outputScopeLabel: string;
  defaultImageAspectRatio: NonNullable<CanvasNodeData['generationConfig']>['aspectRatio'];
  requireProductName: boolean;
  planningTemperature: number;
}

function createCanvasRuntimeId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function runtimeConfigForNode(node: CanvasNodeData): MetaInstructionRuntimeConfig {
  const ecommerce = node.type === ECOMMERCE_POSTER_NODE_TYPE;
  return {
    label: metaInstructionNodeLabel(node.type),
    shortLabel: ecommerce ? '电商海报' : '电商海报',
    outputScopeLabel: '当前电商海报通用节点',
    defaultImageAspectRatio: ecommerce ? '9:16' : '16:9',
    requireProductName: !ecommerce,
    planningTemperature: ecommerce ? 0.38 : 0.42,
  };
}

function clampBranchCount(value?: number) {
  const count = Math.round(Number(value));
  if (!Number.isFinite(count)) {
    return DEFAULT_BRANCH_COUNT;
  }
  return Math.min(MAX_BRANCH_COUNT, Math.max(1, count));
}

function clampImageConcurrency(value: number | undefined, branchCount: number) {
  const count = Math.round(Number(value ?? META_INSTRUCTION_DEFAULT_IMAGE_CONCURRENCY));
  const safeCount = Number.isFinite(count) ? count : META_INSTRUCTION_DEFAULT_IMAGE_CONCURRENCY;
  return Math.min(Math.max(1, branchCount), Math.max(1, safeCount));
}

function metaInstructionPlanningTimeoutMs(branchCount: number) {
  return Math.min(360000, 120000 + clampBranchCount(branchCount) * 20000);
}

function normalizeTextPlanningError(error?: string, label = '电商海报', stage = '提示词规划') {
  const prefix = `${label}文本规划失败`;
  if (!error) {
    return `${prefix}：${stage}没有返回结果。`;
  }
  const detail = error.trim();
  if (detail.includes('文本规划失败')) {
    return detail;
  }
  if (/timed out|timeout|abort/i.test(error)) {
    return `${prefix}：${stage}超时，当前需求或分支数量较大，文本模型没有在限定时间内返回。请重试，或减少分支数量、简化需求后再运行。原始错误：${detail}`;
  }
  if (/authentication fails|api key.+invalid|invalid.+api key|unauthorized|permission denied|forbidden|request failed with (401|403)/i.test(error)) {
    return `${prefix}：当前文本模型 Provider 鉴权失败/不可用。请检查文本模型 API 设置，不是图片生成模型失败。原始错误：${detail}`;
  }
  return `${prefix}：${stage}失败。原始错误：${detail}`;
}

function normalizeMetaInstructionPlanningError(error?: string, label = '电商海报') {
  return normalizeTextPlanningError(error, label, '提示词规划');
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

function isJsonCandidate(value: string) {
  try {
    JSON.parse(value);
    return true;
  } catch {
    return false;
  }
}

function collectBalancedJsonCandidate(content: string, startIndex: number) {
  const opening = content[startIndex];
  if (opening !== '{' && opening !== '[') {
    return undefined;
  }

  const stack = [opening];
  let inString = false;
  let escaping = false;

  for (let index = startIndex + 1; index < content.length; index += 1) {
    const char = content[index];

    if (inString) {
      if (escaping) {
        escaping = false;
      } else if (char === '\\') {
        escaping = true;
      } else if (char === '"') {
        inString = false;
      }
      continue;
    }

    if (char === '"') {
      inString = true;
      continue;
    }

    if (char === '{' || char === '[') {
      stack.push(char);
      continue;
    }

    if (char !== '}' && char !== ']') {
      continue;
    }

    const expectedOpening = char === '}' ? '{' : '[';
    if (stack.at(-1) !== expectedOpening) {
      return undefined;
    }

    stack.pop();
    if (!stack.length) {
      return content.slice(startIndex, index + 1).trim();
    }
  }

  return undefined;
}

function findJsonCandidate(content: string) {
  const trimmed = content.trim();
  if (isJsonCandidate(trimmed)) {
    return trimmed;
  }

  for (let index = 0; index < content.length; index += 1) {
    const char = content[index];
    if (char !== '{' && char !== '[') {
      continue;
    }

    const candidate = collectBalancedJsonCandidate(content, index);
    if (candidate && isJsonCandidate(candidate)) {
      return candidate;
    }
  }

  return undefined;
}

function extractJsonCandidate(content: string) {
  const fencedBlocks = Array.from(content.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi));
  for (const block of fencedBlocks) {
    const candidate = findJsonCandidate(block[1] ?? '');
    if (candidate) {
      return candidate;
    }
  }

  return findJsonCandidate(content) ?? content.trim();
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
  requireProductName = true,
  signal,
}: {
  references: ProductReferenceImage[];
  provider: ProviderConfig;
  model: string;
  requireProductName?: boolean;
  signal?: AbortSignal;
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
    signal,
  });
  if (!result.ok || !result.content?.trim()) {
    return { ok: false as const, error: result.error ?? '产品图识别失败。' };
  }

  const analysis = parseProductImageAnalysis(result.content);
  if (!analysis) {
    return { ok: false as const, error: '产品图识别结果无法解析，请重试或手动在节点需求里写明产品信息。' };
  }
  const hasUsefulProductSignal = Boolean(
    analysis.productName?.trim() ||
      analysis.category?.trim() ||
      analysis.description?.trim() ||
      analysis.visibleText?.length,
  );
  if (requireProductName && !analysis.productName?.trim()) {
    return { ok: false as const, error: '识别不到图中的产品信息：图片里没有清晰可读的产品名、品牌名或标签。请换一张带包装/标签的产品图，或手动在节点需求里写明产品名称。' };
  }
  if (!hasUsefulProductSignal) {
    return { ok: false as const, error: '识别不到图中的产品信息：请换一张主体更清晰的产品图，或手动在节点需求里写明产品名称、品类和卖点。' };
  }

  return { ok: true as const, analysis };
}

function productAnalysisText(analysis: ProductImageAnalysis) {
  return [
    '已连接产品图识别信息：',
    analysis.productName ? `产品名称：${analysis.productName}` : '',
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
        '你是“电商海报生成指令设计专家”。你的任务是先判断用户需求是否足够明确，再把需求转化为可执行、结构清晰、可复用的生成指令。',
        '当前运行在一个 AI 节点画布里。若信息足够，请生成多个互不重复的图像生成提示词分支；每个分支会被写入一个文本节点，并自动连接一个图片生成节点。',
        '每个分支提示词必须能直接交给图像生成模型使用，包含主体、场景、视觉风格、构图、光线、材质、情绪、必要限制。避免空泛词，避免互相重复。',
        '每个分支都必须根据产品图、包装主色、材质、品类属性、目标受众和品牌调性自适应规划色彩体系，写明主色、辅助色、文字色、背景/信息区底色和点缀色；不要默认套用蓝色、深蓝信息卡或固定金色徽章。',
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

export function buildEcommercePosterPlannerMessages({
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
        '你是“电商海报通用节点”的提示词规划专家。你的任务是根据产品信息、用户补充需求和内置电商海报规范，生成可直接交给图像模型的电商竖版海报提示词。',
        '如果连接了产品图，必须把识别到的产品作为画面主体，并要求后续图像生成保持产品外观、包装形状、主要文字和品牌识别一致。',
        '每个分支都必须生成不同的海报方案：场景、标题角度、卖点组合、促销文案、信息卡片表达或背景氛围需要明显差异，但都要严格遵守同一套版式规则。',
        '每条提示词必须为完整中文图像生成提示词，包含主体、产品识别信息、画幅、上下75%/25%布局、四个卖点、四个信息卡、净含量区、材质、光影、自适应色彩体系、中文排版限制和负面约束。',
        '色彩必须根据产品图和品类调性自动生成：提取包装主色和材质感，推断适合的主色、辅助色、信息卡底色、标签色、文字色和徽章点缀色。禁止默认写“蓝色标签”“深蓝底色”“天蓝主色”，除非产品或用户明确要求蓝色。',
        '只输出合法 JSON，不要输出 Markdown、解释或代码块。',
        '',
        '内置电商海报规范：',
        ECOMMERCE_POSTER_PROMPT,
      ].join('\n'),
    },
    {
      role: 'user',
      content: [
        `需要生成的电商海报提示词数量：${branchCount}`,
        '输出 JSON 结构：',
        '{"status":"ready","summary":"一句话总结","branches":[{"title":"海报方案标题","prompt":"完整电商海报图像生成提示词","rationale":"这个方案的差异化设计理由"}]}',
        '若产品、品类、核心卖点或规格完全无法确定，输出：',
        '{"status":"needs_clarification","summary":"缺少的信息","questions":["问题1","问题2"]}',
        '',
        '产品与用户需求：',
        source,
      ].join('\n'),
    },
  ];
}

function stripBuiltInEcommercePrompt(source: string) {
  const trimmedSource = source.trim();
  const builtInPrompt = ECOMMERCE_POSTER_PROMPT.trim();
  if (!trimmedSource) {
    return '';
  }
  if (trimmedSource === builtInPrompt) {
    return '';
  }
  if (trimmedSource.startsWith(builtInPrompt)) {
    return trimmedSource.slice(builtInPrompt.length).trim();
  }
  return trimmedSource;
}

function questionsToText(plan: MetaInstructionPlan) {
  const questions = plan.questions?.length ? plan.questions : ['请补充产品品类、产品名称、核心功效、目标风格和生成数量。'];
  return [
    plan.summary ? `需要补充：${plan.summary}` : '需要补充以下信息：',
    ...questions.map((question, index) => `${index + 1}. ${question}`),
  ].join('\n');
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
    const mimeType = image.mimeType || 'image/png';
    const asset = await ensureImageAssetPreview({
      id: createAssetId('meta-generated'),
      name: withImageFileExtension(`meta-generated-${index + 1}`, mimeType),
      mimeType,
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
        sourceWidth: result.sourceWidth,
        sourceHeight: result.sourceHeight,
        finalWidth: result.finalWidth,
        finalHeight: result.finalHeight,
        postProcessed: result.postProcessed,
      }]
      : [];
}

function compoundBranchesToText(
  branches: CanvasMetaInstructionBranch[],
  imageCount: number,
  summary?: string,
  outputScopeLabel = '当前电商海报通用节点',
) {
  const branchLines = branches.map((branch, index) => `${index + 1}. ${branch.title}`);
  return [
    summary?.trim() || `已生成 ${branches.length} 条图像提示词分支。`,
    '',
    `已写入${outputScopeLabel}内部：`,
    `- 提示词分支：${branches.length}`,
    `- 图片结果：${imageCount}`,
    '',
    ...branchLines,
  ].join('\n').trim();
}

function metaInstructionAssetIds(branches: CanvasMetaInstructionBranch[]) {
  return branches.flatMap((branch) => branch.assetIds);
}

function metaInstructionErrorMessage(error: unknown) {
  if (error instanceof Error) {
    return error.message || error.name;
  }
  return 'Unknown image generation error.';
}

function imageGenerationErrorMessage(
  error: string | undefined,
  imageProvider: ImageProviderConfig,
  imageSettings: NonNullable<CanvasMetaInstructionState['settings']>,
) {
  const model = imageSettings.model || imageProvider.model;
  const detail = error?.trim() || 'Image generation failed.';
  if (detail.includes('图片生成失败')) {
    return detail;
  }
  return `图片生成失败：${imageProvider.label} / ${model}。${detail}`;
}

function metaInstructionFailureSummary(branches: CanvasMetaInstructionBranch[]) {
  const messages = branches
    .filter((branch) => branch.status === 'error')
    .map((branch, index) => {
      const title = branch.title || `分支 ${index + 1}`;
      const detail = branch.error?.trim();
      return detail ? `${title}: ${detail}` : `${title}: 图片生成失败`;
    });
  return messages.slice(0, 5).join('\n');
}

async function runMetaInstructionImageBranchBatch({
  nodeId,
  nodeType,
  initialState,
  branches,
  context,
  imageProvider,
  imageSettings,
  targetDimensions,
  productImages,
  outputScopeLabel,
  sourceNodeTitle,
}: {
  nodeId: string;
  nodeType: CanvasNodeData['type'];
  initialState: CanvasMetaInstructionState;
  branches: CanvasMetaInstructionBranch[];
  context: CanvasRunContext;
  imageProvider: ImageProviderConfig;
  imageSettings: NonNullable<CanvasMetaInstructionState['settings']>;
  targetDimensions: ReturnType<typeof resolveImageGenerationDimensions>;
  productImages: ProductReferenceImage[];
  outputScopeLabel?: string;
  sourceNodeTitle?: string;
}) {
  const concurrency = clampImageConcurrency(initialState.concurrency, branches.length);
  let metaState = {
    ...initialState,
    concurrency,
  };
  const generationHistory: CanvasGenerationHistoryItem[] = [];
  let newImageCount = 0;
  let nextIndex = 0;

  function publishState() {
    const outputAssetIds = metaInstructionAssetIds(metaState.branches);
    context.updateNode(nodeId, {
      metaInstructionState: metaState,
      outputAssetIds,
      textOutput: compoundBranchesToText(metaState.branches, outputAssetIds.length, metaState.summary, outputScopeLabel),
    });
  }

  async function runOne(branch: CanvasMetaInstructionBranch) {
    const branchStartedAt = new Date().toISOString();
    metaState = updateBranch(metaState, branch.id, {
      status: 'running',
      assetIds: [],
      error: undefined,
      startedAt: branchStartedAt,
      endedAt: undefined,
    });
    publishState();

    try {
      const generationModel = imageSettings.model ?? imageProvider.model;
      const useGptImage2PosterAdapter = shouldUseGptImage2EcommercePosterAdapter({
        nodeType,
        model: generationModel,
      });
      let generationPrompt = useGptImage2PosterAdapter
        ? createGptImage2EcommercePosterPrompt({
            prompt: branch.prompt,
            aspectRatio: imageSettings.aspectRatio,
          })
        : branch.prompt;
      const imageRequest = {
        prompt: generationPrompt,
        model: generationModel,
        aspectRatio: imageSettings.aspectRatio,
        imageSize: imageSettings.imageSize,
        targetDimensions,
        count: 1,
        referenceImages: productImages.map((reference) => reference.asset),
        outputFit: useGptImage2PosterAdapter ? 'contain' as const : undefined,
        signal: context.signal,
      };
      let imageResult = await generateImagesByCount(imageProvider, imageRequest);
      context.throwIfCancelled?.();

      if (useGptImage2PosterAdapter && imageResult.ok) {
        const firstPassImages = imagesFromResult(imageResult);
        if (firstPassImages.length) {
          const cropRisk = await detectPosterCropRisk(firstPassImages[0].dataUrl);
          if (cropRisk.risky) {
            const retryPrompt = createGptImage2EcommercePosterRetryPrompt({
              prompt: generationPrompt,
              aspectRatio: imageSettings.aspectRatio,
              reasons: cropRisk.reasons,
            });
            const retryResult = await generateImagesByCount(imageProvider, {
              ...imageRequest,
              prompt: retryPrompt,
            });
            context.throwIfCancelled?.();
            if (retryResult.ok && imagesFromResult(retryResult).length) {
              imageResult = retryResult;
              generationPrompt = retryPrompt;
            }
          }
        }
      }

      const branchEndedAt = new Date().toISOString();
      if (!imageResult.ok) {
        metaState = updateBranch(metaState, branch.id, {
          status: 'error',
          error: imageGenerationErrorMessage(imageResult.error, imageProvider, imageSettings),
          endedAt: branchEndedAt,
        });
        publishState();
        return;
      }

      const images = imagesFromResult(imageResult);
      if (!images.length) {
        metaState = updateBranch(metaState, branch.id, {
          status: 'error',
          error: imageGenerationErrorMessage('The image generation API did not return image data.', imageProvider, imageSettings),
          endedAt: branchEndedAt,
        });
        publishState();
        return;
      }

      context.throwIfCancelled?.();
      const assets = await saveGeneratedImages(images);
      context.throwIfCancelled?.();
      const assetIds = assets.map((asset) => asset.id);
      newImageCount += assetIds.length;
      generationHistory.push(...assets.map((asset, index) => {
        const image = images[index];
        const completedModel = imageResult.model ?? imageSettings.model ?? imageProvider.model;
        return {
          id: createCanvasRuntimeId('history'),
          assetId: asset.id,
          providerLabel: imageProvider.label,
          model: completedModel,
          requestedModel: imageResult.requestedModel ?? imageSettings.model ?? imageProvider.model,
          routedModel: imageResult.routedModel ?? completedModel,
          prompt: generationPrompt,
          aspectRatio: imageSettings.aspectRatio,
          imageSize: imageSettings.imageSize,
          sourceWidth: image?.sourceWidth,
          sourceHeight: image?.sourceHeight,
          finalWidth: image?.finalWidth ?? asset.width,
          finalHeight: image?.finalHeight ?? asset.height,
          postProcessed: image?.postProcessed,
          createdAt: asset.createdAt,
          startedAt: branch.startedAt ?? branchStartedAt,
          endedAt: branchEndedAt,
          durationMs: Date.parse(branchEndedAt) - Date.parse(branch.startedAt ?? branchStartedAt),
          status: 'success' as const,
        };
      }));
      try {
        await saveGeneratedImageHistoryFromAssets(assets, {
          title: branch.title,
          prompt: generationPrompt,
          providerLabel: imageProvider.label,
          model: imageResult.model ?? imageSettings.model ?? imageProvider.model,
          aspectRatio: imageSettings.aspectRatio,
          imageSize: imageSettings.imageSize,
          sourceNodeId: nodeId,
          sourceNodeTitle: sourceNodeTitle ?? '电商海报通用节点',
        });
      } catch {
        // The independent history panel should not block the node result.
      }
      metaState = updateBranch(metaState, branch.id, {
        status: 'success',
        assetIds,
        endedAt: branchEndedAt,
      });
      publishState();
    } catch (error) {
      if (context.isCancelled?.() || isCanvasRunAbortError(error)) {
        throw error;
      }
      metaState = updateBranch(metaState, branch.id, {
        status: 'error',
        error: imageGenerationErrorMessage(metaInstructionErrorMessage(error), imageProvider, imageSettings),
        endedAt: new Date().toISOString(),
      });
      publishState();
    }
  }

  const workers = Array.from({ length: concurrency }, async () => {
    while (nextIndex < branches.length) {
      context.throwIfCancelled?.();
      const branch = branches[nextIndex];
      nextIndex += 1;
      await runOne(branch);
    }
  });

  await Promise.all(workers);

  return {
    metaState,
    generationHistory,
    newImageCount,
    outputAssetIds: metaInstructionAssetIds(metaState.branches),
  };
}

export async function rerunMetaInstructionImageBranches(
  node: CanvasNodeData,
  context: CanvasRunContext,
  options: { branchIds?: string[] } = {},
): Promise<CanvasRunResult> {
  const runtimeConfig = runtimeConfigForNode(node);
  const currentState = node.metaInstructionState;
  if (!currentState?.branches.length) {
    return { ok: false, error: `当前${runtimeConfig.shortLabel}节点还没有可重新生成的分支。` };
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

  const imageProvider = resolveCanvasImageProviderFromSettings(context, currentState.settings);
  if (!imageProvider || !imageProvider.baseUrl.trim() || !imageProvider.apiKey.trim()) {
    return { ok: false, error: '图片生成失败：请先配置图片生成 Provider 的 Base URL 和 API Key。' };
  }

  const imageSettings = {
    imageProviderId: imageProvider.id,
    imageProviderLabel: imageProvider.label,
    model: currentState.settings?.model || imageProvider.model,
    aspectRatio: currentState.settings?.aspectRatio ?? node.generationConfig?.aspectRatio ?? runtimeConfig.defaultImageAspectRatio,
    imageSize: currentState.settings?.imageSize ?? node.generationConfig?.imageSize ?? '2K',
  };
  const targetDimensions = resolveImageGenerationDimensions(imageSettings.aspectRatio, imageSettings.imageSize);
  const productImages = await collectProductReferenceImages(node, context);
  const targetIds = new Set(targetBranches.map((branch) => branch.id));
  const startedAt = new Date().toISOString();
  const concurrency = clampImageConcurrency(currentState.concurrency, targetBranches.length);
  let metaState: CanvasMetaInstructionState = {
    ...currentState,
    status: 'generating',
    concurrency,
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
      runtimeConfig.outputScopeLabel,
    ),
  });

  const rerunResult = await runMetaInstructionImageBranchBatch({
    nodeId: node.id,
    nodeType: node.type,
    initialState: metaState,
    branches: targetBranches,
    context,
    imageProvider,
    imageSettings,
    targetDimensions,
    productImages,
    outputScopeLabel: runtimeConfig.outputScopeLabel,
    sourceNodeTitle: runtimeConfig.label,
  });
  context.throwIfCancelled?.();
  metaState = rerunResult.metaState;

  const finishedAt = new Date().toISOString();
  const outputAssetIds = rerunResult.outputAssetIds;
  const failedTargets = metaState.branches.filter((branch) => targetIds.has(branch.id) && branch.status === 'error').length;
  const remainingFailures = metaState.branches.filter((branch) => branch.status === 'error').length;
  metaState = {
    ...metaState,
    status: remainingFailures ? 'error' : 'success',
    endedAt: finishedAt,
  };
  const textOutput = compoundBranchesToText(metaState.branches, outputAssetIds.length, metaState.summary, runtimeConfig.outputScopeLabel);
  context.updateNode(node.id, {
    metaInstructionState: metaState,
    textOutput,
    outputAssetIds,
  });

  return {
    ok: rerunResult.newImageCount > 0,
    error: rerunResult.newImageCount
      ? failedTargets ? `重新生成完成，但仍有 ${failedTargets} 个分支失败。` : undefined
      : '所选分支图片重新生成失败。',
    outputs: {
      text: metaState.branches.map((branch) => branch.prompt),
      textOutput,
      imageAssetIds: outputAssetIds,
      generationHistory: rerunResult.generationHistory,
    },
  };
}

export async function runMetaInstructionNode(
  node: CanvasNodeData,
  context: CanvasRunContext,
): Promise<CanvasRunResult> {
  const runtimeConfig = runtimeConfigForNode(node);
  const rawTextSource = collectTextInputs(node, context).trim();
  const textSource = node.type === ECOMMERCE_POSTER_NODE_TYPE
    ? stripBuiltInEcommercePrompt(rawTextSource)
    : rawTextSource;
  const startedAt = new Date().toISOString();
  const { provider, model } = resolveCanvasTextProviderForNode(context, node);
  const branchCount = clampBranchCount(node.generationConfig?.count);
  const initialMetaState: CanvasMetaInstructionState = {
    ...(node.metaInstructionState ?? {}),
    status: 'planning',
    branchCount,
    concurrency: clampImageConcurrency(node.metaInstructionState?.concurrency, branchCount),
    branches: [],
    startedAt,
    endedAt: undefined,
  };

  context.updateNode(node.id, {
    status: 'running',
    error: undefined,
    metaInstructionState: initialMetaState,
  });
  context.throwIfCancelled?.();

  function markNodeFailed(error: string, endedAt = new Date().toISOString()) {
    context.updateNode(node.id, {
      status: 'error',
      error,
      metaInstructionState: {
        ...initialMetaState,
        status: 'error',
        endedAt,
      },
    });
  }

  function fail(error: string): CanvasRunResult {
    const endedAt = new Date().toISOString();
    context.addLog({
      id: createCanvasRuntimeId('log'),
      nodeId: 'output',
      providerName: provider?.profileName ?? 'Text Provider',
      model: model || 'not configured',
      status: 'failed',
      message: `${runtimeConfig.label} preflight failed`,
      startedAt,
      endedAt,
      durationMs: Date.parse(endedAt) - Date.parse(startedAt),
      error,
    });
    markNodeFailed(error, endedAt);
    return { ok: false, error };
  }

  if (!provider) {
    return fail('文本规划失败：请先添加可用的文本模型 Provider。');
  }
  if (!provider.baseUrl.trim()) {
    return fail('文本规划失败：请先配置文本模型 Base URL。');
  }
  if (!provider.apiKey.trim()) {
    return fail('文本规划失败：请先配置文本模型 API Key。');
  }
  if (!model.trim()) {
    return fail('文本规划失败：请先选择文本模型。');
  }
  const productImages = await collectProductReferenceImages(node, context);
  if (!textSource && !productImages.length) {
    return fail(`请先填写需求，或连接一张产品图后再运行${runtimeConfig.label}。`);
  }

  context.addLog({
    id: createCanvasRuntimeId('log'),
    nodeId: 'output',
    providerName: provider.profileName,
    model,
    status: 'started',
    message: `${runtimeConfig.label} planning started for ${branchCount} branch(es).`,
    startedAt,
  });

  let source = textSource;
  let productAnalysis: ProductImageAnalysis | undefined;
  if (productImages.length) {
    const productResult = await identifyProductImage({
      references: productImages,
      provider,
      model,
      requireProductName: runtimeConfig.requireProductName,
      signal: context.signal,
    });
    context.throwIfCancelled?.();
    if (!productResult.ok) {
      return fail(normalizeTextPlanningError(productResult.error, runtimeConfig.label, '产品图识别'));
    }
    productAnalysis = productResult.analysis;
    source = [
      source || `请基于已连接产品图生成${runtimeConfig.shortLabel}提示词分支。`,
      productAnalysisText(productAnalysis),
      '后续图片生成节点必须把该产品作为主体，并保持产品外观、包装、主要可见文字和品牌识别一致。',
    ].join('\n\n');
  }

  const plannerMessages = node.type === ECOMMERCE_POSTER_NODE_TYPE
    ? buildEcommercePosterPlannerMessages({ source, branchCount })
    : buildMetaInstructionPlannerMessages({ source, branchCount });
  const result = await callLLM({
    provider: provider.providerType,
    baseUrl: provider.baseUrl,
    apiKey: provider.apiKey,
    model,
    messages: plannerMessages,
    temperature: runtimeConfig.planningTemperature,
    maxTokens: META_INSTRUCTION_OUTPUT_TOKENS,
    timeoutMs: metaInstructionPlanningTimeoutMs(branchCount),
    signal: context.signal,
  });
  context.throwIfCancelled?.();
  const endedAt = new Date().toISOString();

  if (!result.ok || !result.content?.trim()) {
    const error = normalizeMetaInstructionPlanningError(result.error, runtimeConfig.label);
    context.addLog({
      id: createCanvasRuntimeId('log'),
      nodeId: 'output',
      providerName: provider.profileName,
      model,
      status: 'failed',
      message: `${runtimeConfig.label} planning failed`,
      startedAt,
      endedAt,
      durationMs: Date.parse(endedAt) - Date.parse(startedAt),
      error,
    });
    markNodeFailed(error, endedAt);
    return { ok: false, error };
  }

  const plan = parseMetaInstructionPlan(result.content);
  if (!plan) {
    const error = normalizeTextPlanningError('模型没有返回可解析的 JSON 规划结果，请重试或简化需求。', runtimeConfig.label, '提示词规划');
    context.addLog({
      id: createCanvasRuntimeId('log'),
      nodeId: 'output',
      providerName: provider.profileName,
      model,
      status: 'failed',
      message: `${runtimeConfig.label} parse failed`,
      startedAt,
      endedAt,
      durationMs: Date.parse(endedAt) - Date.parse(startedAt),
      error,
    });
    markNodeFailed(error, endedAt);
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
      message: `${runtimeConfig.label} needs clarification.`,
      startedAt,
      endedAt,
      durationMs: Date.parse(endedAt) - Date.parse(startedAt),
    });
    context.updateNode(node.id, {
      metaInstructionState: {
        ...initialMetaState,
        status: 'needs_clarification',
        questions: plan.questions,
        endedAt,
      },
      textOutput,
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
    const error = normalizeTextPlanningError('模型没有返回可用的分支提示词。', runtimeConfig.label, '提示词规划');
    markNodeFailed(error);
    return { ok: false, error };
  }

  const imageProvider = resolveCanvasImageProviderFromSettings(context, node.metaInstructionState?.settings);
  if (!imageProvider || !imageProvider.baseUrl.trim() || !imageProvider.apiKey.trim()) {
    const error = '图片生成失败：请先配置图片生成 Provider 的 Base URL 和 API Key。';
    markNodeFailed(error);
    return { ok: false, error };
  }
  const imageModel = node.metaInstructionState?.settings?.model || imageProvider.model;
  const imageSettings = {
    imageProviderId: imageProvider.id,
    imageProviderLabel: imageProvider.label,
    model: imageModel,
    aspectRatio: node.metaInstructionState?.settings?.aspectRatio ?? node.generationConfig?.aspectRatio ?? runtimeConfig.defaultImageAspectRatio,
    imageSize: node.metaInstructionState?.settings?.imageSize ?? node.generationConfig?.imageSize ?? '2K',
  };
  const targetDimensions = resolveImageGenerationDimensions(imageSettings.aspectRatio, imageSettings.imageSize);
  let metaState: CanvasMetaInstructionState = {
    status: 'generating',
    branchCount,
    concurrency: clampImageConcurrency(node.metaInstructionState?.concurrency, branchCount),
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
    textOutput: compoundBranchesToText(metaState.branches, 0, plan.summary, runtimeConfig.outputScopeLabel),
    outputAssetIds: [],
  });
  context.throwIfCancelled?.();

  const imageBatchResult = await runMetaInstructionImageBranchBatch({
    nodeId: node.id,
    nodeType: node.type,
    initialState: metaState,
    branches: metaState.branches,
    context,
    imageProvider,
    imageSettings,
    targetDimensions,
    productImages,
    outputScopeLabel: runtimeConfig.outputScopeLabel,
    sourceNodeTitle: runtimeConfig.label,
  });
  context.throwIfCancelled?.();
  metaState = imageBatchResult.metaState;

  const failedCount = metaState.branches.filter((branch) => branch.status === 'error').length;
  const finishedAt = new Date().toISOString();
  metaState = {
    ...metaState,
    status: imageBatchResult.outputAssetIds.length ? 'success' : 'error',
    endedAt: finishedAt,
  };
  const textOutput = compoundBranchesToText(
    metaState.branches,
    imageBatchResult.outputAssetIds.length,
    plan.summary,
    runtimeConfig.outputScopeLabel,
  );
  context.updateNode(node.id, {
    metaInstructionState: metaState,
    textOutput,
    outputAssetIds: imageBatchResult.outputAssetIds,
  });

  context.addLog({
    id: createCanvasRuntimeId('log'),
    nodeId: 'output',
    providerName: provider.profileName,
    model,
    status: imageBatchResult.outputAssetIds.length ? 'success' : 'failed',
    message: `${runtimeConfig.label} generated ${metaState.branches.length} internal branch(es), ${imageBatchResult.outputAssetIds.length} image(s), ${failedCount} failed.`,
    startedAt,
    endedAt: finishedAt,
    durationMs: Date.parse(finishedAt) - Date.parse(startedAt),
  });

  return {
    ok: imageBatchResult.outputAssetIds.length > 0,
    error: imageBatchResult.outputAssetIds.length
      ? undefined
      : metaInstructionFailureSummary(metaState.branches) || '图片生成失败：所有内部图片生成任务都失败了。',
    outputs: {
      text: branches.map((branch) => branch.prompt),
      textOutput,
      imageAssetIds: imageBatchResult.outputAssetIds,
      generationHistory: imageBatchResult.generationHistory,
    },
  };
}
