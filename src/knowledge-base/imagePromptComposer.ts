import { callLLM, type ImageGenerationSize, type LLMImageAttachment, type ProviderConfig } from '../services/llm';
import { listKnowledge } from './knowledgeStore';
import { clampTextToTokenBudget, estimateTokens } from './tokenEstimate';
import { searchKnowledge } from './knowledgeSearch';
import { buildProductContext, productContextSearchText, productContextSummary, type ProductContext } from './productContext';
import type { KnowledgeRecord, KnowledgeSearchResult, KnowledgeVisualRole } from './types';

export type ImagePromptComposerTaskType = 'ecommerce-image' | 'aigc-video';
export type ImagePromptComposerStage = 'analyzing' | 'retrieving' | 'screening' | 'composing' | 'waiting';

export interface ComposeImagePromptInput {
  projectId?: string;
  userPrompt: string;
  taskType: ImagePromptComposerTaskType;
  aspectRatio?: string;
  imageSize?: ImageGenerationSize;
  referenceImageNames?: string[];
  referenceImages?: LLMImageAttachment[];
  productContextOverride?: ProductContext;
  provider: ProviderConfig;
  maxSources?: number;
  signal?: AbortSignal;
  onStage?: (stage: ImagePromptComposerStage) => void;
}

export interface ImagePromptComposerSource {
  id: string;
  title: string;
  type: KnowledgeRecord['type'];
  score: number;
  tags: string[];
  matchedFields: string[];
  selectionReason?: string;
  selectionRole?: KnowledgeVisualRole;
}

export interface ComposeImagePromptResult {
  ok: boolean;
  finalPrompt: string;
  structuredBrief: string;
  negativePrompt: string;
  missingInfo: string[];
  sources: ImagePromptComposerSource[];
  productContext?: ProductContext;
  scannedCount: number;
  selectedCount: number;
  raw?: string;
  error?: string;
}

const DEFAULT_MAX_SOURCES = 3;
const MAX_SELECTED_SOURCES = 3;
const MAX_TOKENS_PER_SOURCE = 260;
const MAX_TOTAL_KNOWLEDGE_TOKENS = 1400;
const MAX_SELECTION_PREVIEW_TOKENS = 48;
const KNOWLEDGE_SELECTION_BATCH_TOKEN_BUDGET = 5200;
const KNOWLEDGE_SELECTION_TIMEOUT_MS = 120000;
const PROMPT_COMPOSER_TIMEOUT_MS = 120000;

interface ImagePromptKnowledgeResult extends KnowledgeSearchResult {
  selectionReason?: string;
  selectionRole?: KnowledgeVisualRole;
}

interface KnowledgeSelectionCandidate {
  id: string;
  score: number;
  reason: string;
  role?: KnowledgeVisualRole;
}

interface KnowledgeRetrievalResult {
  results: ImagePromptKnowledgeResult[];
  productContext: ProductContext;
  scannedCount: number;
  selectedCount: number;
}

function domainTag(taskType: ImagePromptComposerTaskType) {
  return taskType === 'ecommerce-image' ? 'domain:ecommerce-image' : 'domain:aigc-video';
}

function categoryTags(taskType: ImagePromptComposerTaskType) {
  if (taskType === 'ecommerce-image') {
    return [
      'category:project',
      'category:brand-product',
      'category:visual-asset',
      'category:prompt-workflow',
      'category:output-feedback',
    ];
  }
  return [
    'category:project',
    'category:role-scene',
    'category:director-storyboard',
    'category:prompt-workflow',
    'category:output-feedback',
  ];
}

function taskTypeLabel(taskType: ImagePromptComposerTaskType) {
  return taskType === 'ecommerce-image' ? '电商图' : 'AIGC 视频创作';
}

const KNOWLEDGE_VISUAL_ROLES: KnowledgeVisualRole[] = [
  'product-fact',
  'brand-rule',
  'visual-style',
  'prompt-template',
  'avoid-rule',
  'example-case',
];

function buildRetrievalKeyword(input: ComposeImagePromptInput, productContext: ProductContext) {
  return [
    input.userPrompt,
    productContextSearchText(productContext),
    taskTypeLabel(input.taskType),
    input.aspectRatio ? `画幅 ${input.aspectRatio}` : '',
    input.imageSize ? `清晰度 ${input.imageSize}` : '',
    input.referenceImageNames?.length ? `参考图 ${input.referenceImageNames.join(' ')}` : '',
  ].filter(Boolean).join('\n');
}

function includesNormalized(source: string[] | undefined, candidates: string[]) {
  if (!source?.length || !candidates.length) {
    return false;
  }
  const normalizedSource = source.map((item) => item.toLowerCase());
  return candidates.some((candidate) => {
    const value = candidate.toLowerCase().trim();
    return Boolean(value && normalizedSource.some((item) => item.includes(value) || value.includes(item)));
  });
}

function priorityBonus(record: KnowledgeRecord, taskType: ImagePromptComposerTaskType, productContext?: ProductContext) {
  const tags = new Set(record.tags.map((tag) => tag.toLowerCase()));
  let bonus = 0;
  if (tags.has(domainTag(taskType))) {
    bonus += 16;
  }
  for (const tag of categoryTags(taskType)) {
    if (tags.has(tag)) {
      bonus += 5;
    }
  }
  if (tags.has('accepted-case') || record.metadata?.rating === 'positive') {
    bonus += 8;
  }
  if (tags.has('avoid-rule') || record.metadata?.rating === 'negative') {
    bonus += 7;
  }
  if (productContext) {
    const productTerms = [
      productContext.canonicalProduct,
      ...productContext.candidates.map((candidate) => candidate.label),
    ].filter(Boolean);
    const categoryTerms = [
      productContext.productCategory,
      ...productContext.retrievalHints,
    ].filter(Boolean);
    if (includesNormalized(record.metadata?.productNames, productTerms)) {
      bonus += 22;
    }
    if (includesNormalized(record.metadata?.productCategories, categoryTerms)) {
      bonus += 12;
    }
    if (includesNormalized(record.metadata?.usageContexts, [productContext.taskIntent, ...productContext.inferredUseCases, ...productContext.retrievalHints])) {
      bonus += 8;
    }
    if (record.metadata?.visualRoles?.some((role) => role === 'brand-rule' || role === 'avoid-rule')) {
      bonus += 4;
    }
  }
  if (record.metadata?.lastIngestedAt) {
    const ageHours = (Date.now() - Date.parse(record.metadata.lastIngestedAt)) / 36e5;
    bonus += ageHours < 24 ? 5 : ageHours < 168 ? 3 : 1;
  }
  return bonus;
}

function resolveMaxSources(maxSources?: number) {
  return Math.max(1, Math.min(maxSources ?? DEFAULT_MAX_SOURCES, MAX_SELECTED_SOURCES));
}

function mergeKnowledgeResults(results: ImagePromptKnowledgeResult[], taskType: ImagePromptComposerTaskType, limit: number, productContext?: ProductContext) {
  const merged = new Map<string, ImagePromptKnowledgeResult>();
  for (const result of results) {
    const score = result.score + priorityBonus(result.record, taskType, productContext);
    const existing = merged.get(result.record.id);
    if (!existing) {
      merged.set(result.record.id, {
        ...result,
        score,
      });
      continue;
    }
    merged.set(result.record.id, {
      ...existing,
      score: Math.max(existing.score, score),
      matchedFields: Array.from(new Set([...existing.matchedFields, ...result.matchedFields])),
      selectionReason: existing.selectionReason ?? result.selectionReason,
      selectionRole: existing.selectionRole ?? result.selectionRole,
    });
  }

  return Array.from(merged.values())
    .sort((a, b) => b.score - a.score || Date.parse(b.record.updatedAt) - Date.parse(a.record.updatedAt))
    .slice(0, limit);
}

function hasStrongKnowledgeMatch(results: KnowledgeSearchResult[]) {
  return results.some((result) => (
    result.score >= 36 ||
    result.matchedFields.includes('title') ||
    result.matchedFields.includes('summary') ||
    result.matchedFields.includes('content')
  ));
}

function retrieveImagePromptKnowledgeFallback(input: ComposeImagePromptInput, maxSources: number, productContext: ProductContext): ImagePromptKnowledgeResult[] {
  const keyword = buildRetrievalKeyword(input, productContext);
  const domain = domainTag(input.taskType);
  const categoryResults = categoryTags(input.taskType).flatMap((tag) => searchKnowledge({
    projectId: input.projectId,
    keyword,
    tags: [tag],
    type: 'all',
    limit: 3,
  }));
  const results = [
    ...searchKnowledge({
      projectId: input.projectId,
      keyword,
      tags: [domain],
      type: 'all',
      limit: maxSources,
    }),
    ...searchKnowledge({
      projectId: input.projectId,
      keyword,
      type: 'all',
      limit: maxSources,
    }),
    ...searchKnowledge({
      projectId: input.projectId,
      keyword,
      tags: ['accepted-case'],
      type: 'all',
      limit: 3,
    }),
    ...searchKnowledge({
      projectId: input.projectId,
      keyword,
      tags: ['avoid-rule'],
      type: 'all',
      limit: 3,
    }),
    ...categoryResults,
  ];

  const merged = mergeKnowledgeResults(results, input.taskType, maxSources, productContext);
  return hasStrongKnowledgeMatch(merged)
    ? merged.map((result) => ({
      ...result,
      matchedFields: Array.from(new Set([...result.matchedFields, 'fallback-keyword'])),
      selectionReason: '全库筛选不可用时，由关键词和标签检索兜底命中。',
      selectionRole: result.selectionRole ?? result.record.metadata?.visualRoles?.[0],
    }))
    : [];
}

function formatKnowledgeSource(result: ImagePromptKnowledgeResult, index: number, remainingBudget: number) {
  const record = result.record;
  const summary = record.summary.trim();
  const header = [
    `### ${index}. ${record.title}`,
    `type: ${record.type}`,
    record.tags.length ? `tags: ${record.tags.join(', ')}` : '',
    result.selectionRole ? `role: ${result.selectionRole}` : '',
    `score: ${result.score.toFixed(1)}`,
    result.matchedFields.length ? `matched: ${result.matchedFields.join(', ')}` : '',
    result.selectionReason ? `selectionReason: ${result.selectionReason}` : '',
    summary ? `summary: ${summary}` : '',
  ].filter(Boolean).join('\n');
  const headerTokens = estimateTokens(header);
  const contentBudget = Math.min(
    MAX_TOKENS_PER_SOURCE,
    Math.max(80, remainingBudget - headerTokens - 12),
  );
  const content = clampTextToTokenBudget(record.content.trim(), contentBudget);
  const text = [
    header,
    content.text ? `content:\n${content.text}` : '',
  ].filter(Boolean).join('\n');
  return {
    text,
    tokens: estimateTokens(text),
  };
}

function formatKnowledgeContext(results: ImagePromptKnowledgeResult[], scannedCount: number, selectedCount: number) {
  const scanSummary = `知识库检索：已检查 ${scannedCount} 条目录，选中 ${selectedCount} 条资料参与生成；未把全库正文直接加入提示词。`;
  if (!results.length) {
    return `${scanSummary}\n未找到适合当前任务的知识。请只基于当前提示词优化，并把资料缺口写入 missingInfo，不要编造产品、品牌、风格或素材信息。`;
  }

  let remaining = MAX_TOTAL_KNOWLEDGE_TOKENS;
  const blocks: string[] = [];
  for (const result of results) {
    if (remaining < 120) {
      break;
    }
    const block = formatKnowledgeSource(result, blocks.length + 1, remaining);
    blocks.push(block.text);
    remaining -= block.tokens;
  }
  return [scanSummary, ...blocks].join('\n\n');
}

function sourceSummary(results: ImagePromptKnowledgeResult[]): ImagePromptComposerSource[] {
  return results.map((result) => ({
    id: result.record.id,
    title: result.record.title,
    type: result.record.type,
    score: result.score,
    tags: result.record.tags,
    matchedFields: result.matchedFields,
    selectionReason: result.selectionReason,
    selectionRole: result.selectionRole,
  }));
}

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

function knowledgeCatalogMetadata(record: KnowledgeRecord) {
  return [
    record.metadata?.scope ? `scope=${record.metadata.scope}` : '',
    record.metadata?.taskType ? `taskType=${record.metadata.taskType}` : '',
    record.metadata?.rating ? `rating=${record.metadata.rating}` : '',
    record.metadata?.source ? `source=${record.metadata.source}` : '',
    record.metadata?.aliases?.length ? `aliases=${record.metadata.aliases.slice(0, 4).join(', ')}` : '',
    record.metadata?.productNames?.length ? `productNames=${record.metadata.productNames.slice(0, 4).join(', ')}` : '',
    record.metadata?.productCategories?.length ? `productCategories=${record.metadata.productCategories.slice(0, 4).join(', ')}` : '',
    record.metadata?.visualRoles?.length ? `visualRoles=${record.metadata.visualRoles.join(', ')}` : '',
    record.metadata?.usageContexts?.length ? `usageContexts=${record.metadata.usageContexts.slice(0, 4).join(', ')}` : '',
  ].filter(Boolean).join('; ');
}

function formatKnowledgeCatalogEntry(record: KnowledgeRecord, index: number) {
  const summary = record.summary.trim();
  const preview = clampTextToTokenBudget(record.content.trim(), MAX_SELECTION_PREVIEW_TOKENS).text;
  return [
    `### ${index}. ${record.title}`,
    `id: ${record.id}`,
    `type: ${record.type}`,
    record.tags.length ? `tags: ${record.tags.join(', ')}` : '',
    knowledgeCatalogMetadata(record) ? `metadata: ${knowledgeCatalogMetadata(record)}` : '',
    summary ? `summary: ${summary}` : '',
    preview ? `contentHint: ${preview}` : '',
  ].filter(Boolean).join('\n');
}

function createKnowledgeCatalogBatches(records: KnowledgeRecord[]) {
  const batches: Array<{ catalog: string }> = [];
  let currentEntries: string[] = [];
  let currentTokens = 0;

  records.forEach((record, index) => {
    const entry = formatKnowledgeCatalogEntry(record, index + 1);
    const entryTokens = estimateTokens(entry);
    if (currentEntries.length && currentTokens + entryTokens > KNOWLEDGE_SELECTION_BATCH_TOKEN_BUDGET) {
      batches.push({
        catalog: currentEntries.join('\n\n'),
      });
      currentEntries = [];
      currentTokens = 0;
    }

    currentEntries.push(entry);
    currentTokens += entryTokens;
  });

  if (currentEntries.length) {
    batches.push({
      catalog: currentEntries.join('\n\n'),
    });
  }

  return batches;
}

function buildKnowledgeSelectionMessages(
  input: ComposeImagePromptInput,
  productContext: ProductContext,
  catalog: string,
  maxSources: number,
  batchIndex: number,
  batchCount: number,
) {
  return [
    {
      role: 'system' as const,
      content: [
        '你是一个知识库筛选器，负责从项目知识库目录里找出对当前图片提示词生成真正有用的资料。',
        '你只能选择目录中存在的 id，不要创造 id，不要因为资料看起来重要就默认选择。',
        '目标是从全库轻量目录中筛出最相关的 1-3 条资料，不是覆盖全部知识，也不是把全库正文加入提示词。',
        '必须优先根据“产品上下文”判断资料是否适合当前产品和商业视觉任务。',
        '优先选择能补充产品事实、品牌规范、视觉风格、提示词模板、避免规则或历史成功案例的资料。',
        '只选择强相关资料；如果 1 条足够就选 1 条，如果没有合适资料就返回空数组。',
        '如果资料只和泛泛的图片生成有关，但不能服务当前产品/品类/视觉目标，不要选择。',
        '如果当前批次没有适合资料，selected 返回空数组。',
        '只输出 JSON，不要 Markdown，不要解释过程。',
      ].join('\n'),
    },
    {
      role: 'user' as const,
      content: [
        `任务方向：${taskTypeLabel(input.taskType)}`,
        `用户原始需求：${input.userPrompt}`,
        `画幅：${input.aspectRatio ?? 'auto'}`,
        `清晰度：${input.imageSize ?? '未指定'}`,
        `参考图：${input.referenceImageNames?.length ? input.referenceImageNames.join(', ') : '无'}`,
        '',
        '产品上下文：',
        productContextSummary(productContext),
        `当前目录批次：${batchIndex}/${batchCount}`,
        `本批最多选择：${maxSources} 条`,
        '',
        '知识库轻量目录：',
        catalog,
        '',
        '请输出 JSON：',
        '{',
        '  "selected": [',
        `    { "id": "知识记录 id", "score": 0-100, "role": "${KNOWLEDGE_VISUAL_ROLES.join(' | ')}", "reason": "为什么这条资料适合当前产品和提示词任务" }`,
        '  ]',
        '}',
      ].join('\n'),
    },
  ];
}

function scoreFromSelection(value: unknown) {
  if (!value || typeof value !== 'object') {
    return 60;
  }
  const candidate = value as Record<string, unknown>;
  const raw = Number(candidate.score ?? candidate.priority ?? 60);
  if (!Number.isFinite(raw)) {
    return 60;
  }
  const normalized = raw <= 5 ? raw * 20 : raw;
  return Math.max(1, Math.min(100, normalized));
}

function visualRoleFromSelection(value: unknown): KnowledgeVisualRole | undefined {
  const role = String(value ?? '').trim();
  return KNOWLEDGE_VISUAL_ROLES.includes(role as KnowledgeVisualRole) ? (role as KnowledgeVisualRole) : undefined;
}

function parseKnowledgeSelectionOutput(content: string): KnowledgeSelectionCandidate[] | undefined {
  const clean = stripCodeFence(content);
  const parsed = safeJsonParse(clean)
    ?? safeJsonParse(clean.match(/\{[\s\S]*\}/)?.[0] ?? '')
    ?? safeJsonParse(clean.match(/\[[\s\S]*\]/)?.[0] ?? '');
  const selected = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object'
      ? (parsed as Record<string, unknown>).selected
      : undefined;

  if (!Array.isArray(selected)) {
    return undefined;
  }

  return selected
    .map((item): KnowledgeSelectionCandidate | undefined => {
      if (!item || typeof item !== 'object') {
        return undefined;
      }
      const candidate = item as Record<string, unknown>;
      const id = String(candidate.id ?? candidate.knowledgeId ?? candidate.recordId ?? '').trim();
      if (!id) {
        return undefined;
      }
      return {
        id,
        score: scoreFromSelection(candidate),
        reason: String(candidate.reason ?? candidate.rationale ?? '模型判断与当前任务相关。').trim(),
        role: visualRoleFromSelection(candidate.role ?? candidate.selectionRole ?? candidate.type),
      };
    })
    .filter((item): item is KnowledgeSelectionCandidate => Boolean(item));
}

async function selectKnowledgeCandidates(
  input: ComposeImagePromptInput,
  productContext: ProductContext,
  records: KnowledgeRecord[],
  maxSources: number,
): Promise<KnowledgeSelectionCandidate[] | undefined> {
  const batches = createKnowledgeCatalogBatches(records);
  const merged = new Map<string, KnowledgeSelectionCandidate>();

  for (let index = 0; index < batches.length; index += 1) {
    if (input.signal?.aborted) {
      return undefined;
    }

    const response = await callLLM({
      provider: input.provider.providerType,
      baseUrl: input.provider.baseUrl,
      apiKey: input.provider.apiKey,
      model: input.provider.model,
      messages: buildKnowledgeSelectionMessages(input, productContext, batches[index].catalog, maxSources, index + 1, batches.length),
      temperature: 0.1,
      maxTokens: 900,
      timeoutMs: KNOWLEDGE_SELECTION_TIMEOUT_MS,
      signal: input.signal,
    });

    if (!response.ok || !response.content?.trim()) {
      return undefined;
    }

    const candidates = parseKnowledgeSelectionOutput(response.content);
    if (!candidates) {
      return undefined;
    }

    for (const candidate of candidates) {
      const existing = merged.get(candidate.id);
      if (!existing || candidate.score > existing.score) {
        merged.set(candidate.id, candidate);
      }
    }
  }

  return Array.from(merged.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, maxSources);
}

function selectedKnowledgeResults(
  input: ComposeImagePromptInput,
  productContext: ProductContext,
  records: KnowledgeRecord[],
  candidates: KnowledgeSelectionCandidate[],
  maxSources: number,
) {
  const byId = new Map(records.map((record) => [record.id, record]));
  return candidates
    .map((candidate): ImagePromptKnowledgeResult | undefined => {
      const record = byId.get(candidate.id);
      if (!record) {
        return undefined;
      }
      return {
        record,
        score: candidate.score + priorityBonus(record, input.taskType, productContext),
        matchedFields: ['llm-selection'],
        selectionReason: candidate.reason,
        selectionRole: candidate.role ?? record.metadata?.visualRoles?.[0],
      };
    })
    .filter((result): result is ImagePromptKnowledgeResult => Boolean(result))
    .sort((a, b) => b.score - a.score || Date.parse(b.record.updatedAt) - Date.parse(a.record.updatedAt))
    .slice(0, maxSources);
}

async function retrieveImagePromptKnowledge(input: ComposeImagePromptInput, productContext: ProductContext): Promise<KnowledgeRetrievalResult> {
  const records = listKnowledge(input.projectId);
  const scannedCount = records.length;
  const maxSources = resolveMaxSources(input.maxSources);

  if (!records.length) {
    return {
      results: [],
      productContext,
      scannedCount,
      selectedCount: 0,
    };
  }

  input.onStage?.('screening');
  const candidates = await selectKnowledgeCandidates(input, productContext, records, maxSources);
  if (!candidates) {
    const fallbackResults = retrieveImagePromptKnowledgeFallback(input, maxSources, productContext);
    return {
      results: fallbackResults,
      productContext,
      scannedCount,
      selectedCount: fallbackResults.length,
    };
  }

  const results = selectedKnowledgeResults(input, productContext, records, candidates, maxSources);
  return {
    results,
    productContext,
    scannedCount,
    selectedCount: results.length,
  };
}

function stringFromJson(value: unknown, key: string) {
  if (!value || typeof value !== 'object') {
    return '';
  }
  const candidate = (value as Record<string, unknown>)[key];
  if (Array.isArray(candidate)) {
    return candidate.filter((item): item is string => typeof item === 'string').join('\n');
  }
  return typeof candidate === 'string' ? candidate.trim() : '';
}

function stringArrayFromJson(value: unknown, key: string) {
  if (!value || typeof value !== 'object') {
    return [];
  }
  const candidate = (value as Record<string, unknown>)[key];
  if (Array.isArray(candidate)) {
    return candidate.map((item) => String(item).trim()).filter(Boolean);
  }
  if (typeof candidate === 'string') {
    return candidate.split(/[;\n,，]/).map((item) => item.trim()).filter(Boolean);
  }
  return [];
}

function parseComposerOutput(content: string) {
  const clean = stripCodeFence(content);
  const parsed = safeJsonParse(clean) ?? safeJsonParse(clean.match(/\{[\s\S]*\}/)?.[0] ?? '');
  if (!parsed) {
    return {
      structuredBrief: '',
      finalPrompt: clean,
      negativePrompt: '',
      missingInfo: [],
    };
  }
  return {
    structuredBrief: stringFromJson(parsed, 'structuredBrief'),
    finalPrompt: stringFromJson(parsed, 'finalPrompt'),
    negativePrompt: stringFromJson(parsed, 'negativePrompt'),
    missingInfo: stringArrayFromJson(parsed, 'missingInfo'),
  };
}

function buildComposerMessages(input: ComposeImagePromptInput, knowledgeContext: string, productContext: ProductContext) {
  return [
    {
      role: 'system' as const,
      content: [
        '你是一个图片提示词总监，负责把用户的简单需求改写成可直接出图的专业提示词。',
        '产品上下文是本次主体定义；知识库资料是约束、补充和案例参考。',
        '知识库资料来自全库轻量目录检索后的少量候选；你必须先归纳候选中对当前产品画面真正有用的规则，再合成 finalPrompt。',
        '你必须只使用用户任务、产品上下文和已选中的知识库资料，不要编造品牌、型号、规格、真实功效或不存在的素材。',
        '如果产品识别不确定，finalPrompt 应围绕可见外观和品类候选表达，不要写成绝对事实。',
        '商业海报任务要包含产品英雄构图、场景/背景、镜头、光线、材质质感、比例留白、可读文字约束、高清质量要求和避免项。',
        '如果候选资料之间冲突，以更具体、更贴近当前任务的资料为准；不要逐条堆砌无关知识。',
        '如果资料不足，把缺口写进 missingInfo，但 finalPrompt 仍要给出可执行版本。',
        '输出必须是 JSON，不要 Markdown，不要解释过程。',
      ].join('\n'),
    },
    {
      role: 'user' as const,
      content: [
        `任务方向：${taskTypeLabel(input.taskType)}`,
        `用户原始需求：${input.userPrompt}`,
        `画幅：${input.aspectRatio ?? 'auto'}`,
        `清晰度：${input.imageSize ?? '未指定'}`,
        `参考图：${input.referenceImageNames?.length ? input.referenceImageNames.join(', ') : '无'}`,
        '',
        '产品上下文：',
        productContextSummary(productContext),
        '',
        '知识库资料（最多 3 条）：',
        knowledgeContext,
        '',
        '请输出 JSON：',
        '{',
        '  "structuredBrief": "画面目标、主体、场景、构图、光线、材质、风格、文字要求的简短说明",',
        '  "finalPrompt": "可直接交给图片模型的完整中文提示词，包含主体、构图、镜头、光线、材质、风格和质量要求",',
        '  "negativePrompt": "需要避免的画面问题、错误文字、低清晰度、无关元素等",',
        '  "missingInfo": ["仍缺少的关键信息"]',
        '}',
      ].join('\n'),
    },
  ];
}

export async function composeImagePromptWithKnowledge(input: ComposeImagePromptInput): Promise<ComposeImagePromptResult> {
  input.onStage?.('analyzing');
  const productContext = input.productContextOverride ?? await buildProductContext({
    projectId: input.projectId,
    userPrompt: input.userPrompt,
    taskType: input.taskType,
    aspectRatio: input.aspectRatio,
    imageSize: input.imageSize,
    referenceImages: input.referenceImages,
    provider: input.provider,
    signal: input.signal,
  });
  if (input.signal?.aborted) {
    return {
      ok: false,
      finalPrompt: '',
      structuredBrief: '',
      negativePrompt: '',
      missingInfo: [],
      sources: [],
      productContext,
      scannedCount: 0,
      selectedCount: 0,
      error: '已取消知识库提示词生成。',
    };
  }
  input.onStage?.('retrieving');
  const retrieval = await retrieveImagePromptKnowledge(input, productContext);
  input.onStage?.('composing');
  const knowledgeContext = formatKnowledgeContext(retrieval.results, retrieval.scannedCount, retrieval.selectedCount);
  input.onStage?.('waiting');
  const response = await callLLM({
    provider: input.provider.providerType,
    baseUrl: input.provider.baseUrl,
    apiKey: input.provider.apiKey,
    model: input.provider.model,
    messages: buildComposerMessages(input, knowledgeContext, retrieval.productContext),
    temperature: 0.34,
    maxTokens: 1100,
    timeoutMs: PROMPT_COMPOSER_TIMEOUT_MS,
    signal: input.signal,
  });

  if (!response.ok || !response.content?.trim()) {
    return {
      ok: false,
      finalPrompt: '',
      structuredBrief: '',
      negativePrompt: '',
      missingInfo: [],
      sources: sourceSummary(retrieval.results),
      productContext: retrieval.productContext,
      scannedCount: retrieval.scannedCount,
      selectedCount: retrieval.selectedCount,
      error: response.error ?? 'Prompt composer returned empty content.',
    };
  }

  const parsed = parseComposerOutput(response.content);
  const finalPrompt = parsed.finalPrompt.trim();
  if (!finalPrompt) {
    return {
      ok: false,
      finalPrompt: '',
      structuredBrief: parsed.structuredBrief,
      negativePrompt: parsed.negativePrompt,
      missingInfo: parsed.missingInfo,
      sources: sourceSummary(retrieval.results),
      productContext: retrieval.productContext,
      scannedCount: retrieval.scannedCount,
      selectedCount: retrieval.selectedCount,
      raw: response.content,
      error: 'Prompt composer did not return a usable final prompt.',
    };
  }

  return {
    ok: true,
    finalPrompt,
    structuredBrief: parsed.structuredBrief,
    negativePrompt: parsed.negativePrompt,
    missingInfo: parsed.missingInfo,
    sources: sourceSummary(retrieval.results),
    productContext: retrieval.productContext,
    scannedCount: retrieval.scannedCount,
    selectedCount: retrieval.selectedCount,
    raw: response.content,
  };
}
