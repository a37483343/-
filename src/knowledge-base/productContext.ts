import { callLLM, type ImageGenerationSize, type LLMImageAttachment, type ProviderConfig } from '../services/llm';
import type { ImagePromptComposerTaskType } from './imagePromptComposer';

export interface ProductContextCandidate {
  label: string;
  confidence: number;
  evidence: string[];
}

export interface ProductContext {
  canonicalProduct: string;
  productCategory: string;
  candidates: ProductContextCandidate[];
  userFacts: string[];
  visualAttributes: string[];
  inferredUseCases: string[];
  taskIntent: string;
  retrievalHints: string[];
  uncertainty: string[];
  confidence: number;
}

export interface BuildProductContextInput {
  projectId?: string;
  userPrompt: string;
  taskType: ImagePromptComposerTaskType;
  aspectRatio?: string;
  imageSize?: ImageGenerationSize;
  referenceImages?: LLMImageAttachment[];
  provider: ProviderConfig;
  signal?: AbortSignal;
}

const PRODUCT_CONTEXT_TIMEOUT_MS = 150000;
const DEFAULT_TASK_INTENT = '根据参考图生成产品商业视觉海报提示词';

function stripCodeFence(value: string) {
  return value
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
}

function safeJsonParse(value: string) {
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return undefined;
  }
}

function parseJsonObject(content: string) {
  const clean = stripCodeFence(content);
  return safeJsonParse(clean) ?? safeJsonParse(clean.match(/\{[\s\S]*\}/)?.[0] ?? '');
}

function clampConfidence(value: unknown, fallback = 0) {
  const score = Number(value);
  if (!Number.isFinite(score)) {
    return fallback;
  }
  const normalized = score > 1 ? score / 100 : score;
  return Math.max(0, Math.min(1, normalized));
}

function stringValue(value: unknown) {
  return typeof value === 'string' ? value.trim() : '';
}

function stringArray(value: unknown) {
  if (Array.isArray(value)) {
    return Array.from(new Set(value.map((item) => String(item).trim()).filter(Boolean)));
  }
  if (typeof value === 'string') {
    return Array.from(new Set(value.split(/[;\n,，、]/).map((item) => item.trim()).filter(Boolean)));
  }
  return [];
}

function candidateArray(value: unknown): ProductContextCandidate[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .map((item): ProductContextCandidate | undefined => {
      if (!item || typeof item !== 'object') {
        return undefined;
      }
      const candidate = item as Record<string, unknown>;
      const label = stringValue(candidate.label ?? candidate.name ?? candidate.product);
      if (!label) {
        return undefined;
      }
      return {
        label,
        confidence: clampConfidence(candidate.confidence ?? candidate.score, 0.5),
        evidence: stringArray(candidate.evidence ?? candidate.reason),
      };
    })
    .filter((item): item is ProductContextCandidate => Boolean(item));
}

function splitPromptHints(value: string) {
  return Array.from(new Set(value
    .split(/[\s,，。.;；:：!！?？()[\]{}"'“”‘’<>/\\|_-]+/)
    .map((item) => item.trim())
    .filter((item) => item.length >= 2)
    .slice(0, 12)));
}

export function fallbackProductContext(input: Pick<BuildProductContextInput, 'userPrompt' | 'taskType' | 'aspectRatio' | 'imageSize' | 'referenceImages'>, reason?: string): ProductContext {
  const taskIntent = input.userPrompt.trim() || DEFAULT_TASK_INTENT;
  return {
    canonicalProduct: '',
    productCategory: '',
    candidates: [],
    userFacts: input.userPrompt.trim() ? [input.userPrompt.trim()] : [],
    visualAttributes: [],
    inferredUseCases: [],
    taskIntent,
    retrievalHints: [
      ...splitPromptHints(taskIntent),
      input.taskType,
      input.aspectRatio ? `画幅 ${input.aspectRatio}` : '',
      input.imageSize ? `清晰度 ${input.imageSize}` : '',
      input.referenceImages?.length ? '参考图 产品 商业视觉 海报' : '',
    ].filter(Boolean),
    uncertainty: [reason ?? (input.referenceImages?.length ? '产品图片尚未完成识别。' : '未提供可识别的产品图片。')],
    confidence: 0,
  };
}

function normalizeProductContext(value: unknown, input: BuildProductContextInput): ProductContext {
  if (!value || typeof value !== 'object') {
    return fallbackProductContext(input, '模型未返回可解析的产品上下文。');
  }
  const raw = value as Record<string, unknown>;
  const fallback = fallbackProductContext(input);
  const canonicalProduct = stringValue(raw.canonicalProduct ?? raw.product ?? raw.mainProduct);
  const productCategory = stringValue(raw.productCategory ?? raw.category);
  const taskIntent = stringValue(raw.taskIntent ?? raw.intent) || fallback.taskIntent;
  const candidates = candidateArray(raw.candidates ?? raw.productCandidates);
  const retrievalHints = stringArray(raw.retrievalHints ?? raw.searchHints);
  const context: ProductContext = {
    canonicalProduct,
    productCategory,
    candidates,
    userFacts: stringArray(raw.userFacts ?? raw.explicitFacts),
    visualAttributes: stringArray(raw.visualAttributes ?? raw.visualFeatures ?? raw.attributes),
    inferredUseCases: stringArray(raw.inferredUseCases ?? raw.useCases ?? raw.scenes),
    taskIntent,
    retrievalHints: retrievalHints.length ? retrievalHints : fallback.retrievalHints,
    uncertainty: stringArray(raw.uncertainty ?? raw.unknowns ?? raw.missingInfo),
    confidence: clampConfidence(raw.confidence, candidates[0]?.confidence ?? (canonicalProduct ? 0.65 : 0.2)),
  };

  if (!context.userFacts.length && input.userPrompt.trim()) {
    context.userFacts = [input.userPrompt.trim()];
  }
  if (!context.canonicalProduct && candidates[0]?.label) {
    context.canonicalProduct = candidates[0].label;
  }
  if (!context.uncertainty.length && context.confidence < 0.55) {
    context.uncertainty = ['产品识别置信度较低，请在生成前确认主体是否正确。'];
  }
  return context;
}

function taskTypeLabel(taskType: ImagePromptComposerTaskType) {
  return taskType === 'ecommerce-image' ? '电商图/产品商业视觉' : 'AIGC 视频创作';
}

function buildProductContextMessages(input: BuildProductContextInput) {
  const hasImages = Boolean(input.referenceImages?.length);
  return [
    {
      role: 'system' as const,
      content: [
        '你是产品商业视觉的图像理解与知识检索分析器。',
        '任务是把用户文字和上传图片整理成可用于知识库检索与图片提示词生成的产品上下文。',
        '用户明确提供的信息优先于图片识别；图片只用于补充可见的主体、材质、颜色、造型、风格和使用场景。',
        '不要编造品牌、型号、规格、真实功效、价格、产地或不可见参数；不确定的信息必须写入 uncertainty。',
        'retrievalHints 要包含适合知识库检索的中文关键词和短语，例如产品类别、同义品类、使用场景、商业海报、构图方向、风格。',
        '只输出 JSON，不要 Markdown，不要解释过程。',
      ].join('\n'),
    },
    {
      role: 'user' as const,
      content: [
        `任务方向：${taskTypeLabel(input.taskType)}`,
        `用户输入：${input.userPrompt.trim() || DEFAULT_TASK_INTENT}`,
        `画幅：${input.aspectRatio ?? 'auto'}`,
        `清晰度：${input.imageSize ?? '未指定'}`,
        `参考图：${hasImages ? input.referenceImages!.map((image, index) => `${index + 1}. ${image.name || '参考图'}`).join('、') : '无'}`,
        '',
        '请输出 JSON：',
        '{',
        '  "canonicalProduct": "最可能的产品/主体名称，例如 沙发；不确定则为空字符串",',
        '  "productCategory": "产品品类，例如 家居家具；不确定则为空字符串",',
        '  "candidates": [{ "label": "候选产品", "confidence": 0-1, "evidence": ["依据"] }],',
        '  "userFacts": ["用户明确提供且应优先遵守的信息"],',
        '  "visualAttributes": ["图片中可见的颜色、材质、形态、包装、风格、场景"],',
        '  "inferredUseCases": ["适合的商业视觉用途或场景"],',
        '  "taskIntent": "本次要生成的提示词目标",',
        '  "retrievalHints": ["用于知识库检索的关键词/短语"],',
        '  "uncertainty": ["不确定或需要用户确认的信息"],',
        '  "confidence": 0-1',
        '}',
      ].join('\n'),
      ...(hasImages ? { images: input.referenceImages } : {}),
    },
  ];
}

export function productContextSummary(context: ProductContext) {
  return [
    context.canonicalProduct ? `产品：${context.canonicalProduct}` : '',
    context.productCategory ? `品类：${context.productCategory}` : '',
    context.visualAttributes.length ? `视觉属性：${context.visualAttributes.join('、')}` : '',
    context.inferredUseCases.length ? `适用场景：${context.inferredUseCases.join('、')}` : '',
    context.userFacts.length ? `用户事实：${context.userFacts.join('、')}` : '',
    context.taskIntent ? `任务目标：${context.taskIntent}` : '',
    context.retrievalHints.length ? `检索提示：${context.retrievalHints.join('、')}` : '',
    context.uncertainty.length ? `不确定：${context.uncertainty.join('、')}` : '',
    `置信度：${Math.round(context.confidence * 100)}%`,
  ].filter(Boolean).join('\n');
}

export function productContextSearchText(context: ProductContext) {
  return [
    context.canonicalProduct,
    context.productCategory,
    ...context.candidates.map((candidate) => candidate.label),
    ...context.userFacts,
    ...context.visualAttributes,
    ...context.inferredUseCases,
    context.taskIntent,
    ...context.retrievalHints,
  ].filter(Boolean).join('\n');
}

export async function buildProductContext(input: BuildProductContextInput): Promise<ProductContext> {
  if (input.signal?.aborted) {
    return fallbackProductContext(input, '请求已取消。');
  }

  const response = await callLLM({
    provider: input.provider.providerType,
    baseUrl: input.provider.baseUrl,
    apiKey: input.provider.apiKey,
    model: input.provider.model,
    messages: buildProductContextMessages(input),
    temperature: 0.12,
    maxTokens: 900,
    timeoutMs: PRODUCT_CONTEXT_TIMEOUT_MS,
    signal: input.signal,
  }).catch((error): { ok: false; error: string } => ({
    ok: false,
    error: error instanceof Error ? error.message : '产品识别请求失败。',
  }));

  if (!response.ok || !response.content?.trim()) {
    return fallbackProductContext(input, response.error ?? '产品识别模型返回空内容。');
  }

  return normalizeProductContext(parseJsonObject(response.content), input);
}
