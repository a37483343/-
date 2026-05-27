import { callLLM, type ProviderConfig } from '../services/llm';
import { upsertKnowledge } from './knowledgeStore';
import { clampTextToTokenBudget, estimateTokens } from './tokenEstimate';
import type { KnowledgeRecord, KnowledgeType } from './types';

export type KnowledgeClassificationDomain = 'ecommerce-image' | 'aigc-video' | 'unclassified';
export type KnowledgeClassificationCategory =
  | 'project'
  | 'brand-product'
  | 'role-scene'
  | 'director-storyboard'
  | 'visual-asset'
  | 'prompt-workflow'
  | 'output-feedback';

export interface KnowledgeClassificationSuggestion {
  recordId: string;
  domain: KnowledgeClassificationDomain;
  category: KnowledgeClassificationCategory;
  type: KnowledgeType;
  title: string;
  summary: string;
  tags: string[];
  confidence: number;
  reason: string;
}

export interface KnowledgeClassificationFailure {
  recordId: string;
  title: string;
  error: string;
}

export interface KnowledgeClassificationBatchResult {
  suggestions: KnowledgeClassificationSuggestion[];
  failures: KnowledgeClassificationFailure[];
}

export interface KnowledgeClassificationRequestOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
}

export interface KnowledgeClassificationBatchSlice {
  records: KnowledgeRecord[];
  estimatedTokens: number;
}

const DOMAIN_TAG_PREFIX = 'domain:';
const CATEGORY_TAG_PREFIX = 'category:';
const MAX_CLASSIFICATION_CONTENT_TOKENS = 1200;
const MAX_BATCH_RECORD_CONTENT_TOKENS = 900;
const DEFAULT_BATCH_INPUT_TOKEN_BUDGET = 9000;
const DEFAULT_CLASSIFICATION_TIMEOUT_MS = 20000;
const DEFAULT_BATCH_CLASSIFICATION_TIMEOUT_MS = 60000;

const allowedDomains: KnowledgeClassificationDomain[] = ['ecommerce-image', 'aigc-video', 'unclassified'];
const allowedCategories: KnowledgeClassificationCategory[] = [
  'project',
  'brand-product',
  'role-scene',
  'director-storyboard',
  'visual-asset',
  'prompt-workflow',
  'output-feedback',
];
const allowedTypes: KnowledgeType[] = [
  'project-context',
  'project-memory',
  'session-memory',
  'role',
  'storyboard-rule',
  'prompt-template',
  'workflow-template',
  'asset-info',
  'canvas-node',
  'agent-output',
  'quality-feedback',
  'custom',
];

function cleanJson(value: string) {
  return value
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
}

function parseJson(value: string) {
  try {
    return JSON.parse(value) as unknown;
  } catch {
    const match = value.match(/\{[\s\S]*\}/);
    if (!match) {
      return undefined;
    }
    try {
      return JSON.parse(match[0]) as unknown;
    } catch {
      return undefined;
    }
  }
}

function pickAllowed<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && allowed.includes(value as T) ? value as T : fallback;
}

function stringValue(value: unknown, fallback = '') {
  return typeof value === 'string' ? value.trim() : fallback;
}

function stringArray(value: unknown) {
  if (Array.isArray(value)) {
    return value.map((item) => String(item).trim()).filter(Boolean);
  }
  if (typeof value === 'string') {
    return value.split(/[,\n，、]/).map((item) => item.trim()).filter(Boolean);
  }
  return [];
}

function normalizeConfidence(value: unknown) {
  const numeric = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numeric)) {
    return 0.5;
  }
  return Math.max(0, Math.min(1, numeric > 1 ? numeric / 100 : numeric));
}

function uniqueTags(tags: string[]) {
  return Array.from(new Set(tags.map((tag) => tag.trim()).filter(Boolean))).slice(0, 16);
}

function isMetaTag(tag: string) {
  const normalized = tag.toLowerCase().trim();
  return normalized.startsWith(DOMAIN_TAG_PREFIX) || normalized.startsWith(CATEGORY_TAG_PREFIX);
}

function defaultTypeForCategory(category: KnowledgeClassificationCategory): KnowledgeType {
  switch (category) {
    case 'role-scene':
      return 'role';
    case 'director-storyboard':
      return 'storyboard-rule';
    case 'visual-asset':
      return 'asset-info';
    case 'prompt-workflow':
      return 'prompt-template';
    case 'output-feedback':
      return 'agent-output';
    case 'brand-product':
    case 'project':
    default:
      return 'project-context';
  }
}

function buildClassificationMessages(record: KnowledgeRecord) {
  const content = clampTextToTokenBudget(record.content, MAX_CLASSIFICATION_CONTENT_TOKENS).text;
  return [
    {
      role: 'system' as const,
      content: [
        '你是一个本地创作知识库分类器。',
        '你的任务是读取一条知识资料，判断它属于电商图、AIGC 视频创作或通用资料，并给出适合检索的类型、标题、摘要和标签。',
        '不要编造资料中不存在的品牌、产品、人物或事实。',
        '只输出 JSON，不要 Markdown，不要解释过程。',
      ].join('\n'),
    },
    {
      role: 'user' as const,
      content: [
        '允许的 domain：ecommerce-image, aigc-video, unclassified',
        '允许的 category：project, brand-product, role-scene, director-storyboard, visual-asset, prompt-workflow, output-feedback',
        '允许的 type：project-context, project-memory, session-memory, role, storyboard-rule, prompt-template, workflow-template, asset-info, canvas-node, agent-output, quality-feedback, custom',
        '',
        '分类口径：',
        '- ecommerce-image：电商图、商品主图、详情页、海报、产品卖点、品牌视觉、商业广告图。',
        '- aigc-video：AI 视频创作、导演、分镜、镜头语言、角色场景、连续性、运动节奏。',
        '- brand-product：品牌、产品、卖点、受众、功效、SKU、商品信息。',
        '- director-storyboard：导演意图、分镜、镜头、景别、运镜、节奏。',
        '- prompt-workflow：提示词模板、工作流、元指令、生成流程。',
        '- visual-asset：参考图、素材、视觉元素、贴图、图片说明。',
        '- output-feedback：成功案例、避坑规则、质量反馈、输出复盘。',
        '',
        `资料 ID：${record.id}`,
        `原标题：${record.title}`,
        `原类型：${record.type}`,
        `原标签：${record.tags.join(', ') || '无'}`,
        `原摘要：${record.summary || '无'}`,
        '',
        '资料内容：',
        content,
        '',
        '输出 JSON：',
        '{',
        '  "domain": "ecommerce-image | aigc-video | unclassified",',
        '  "category": "project | brand-product | role-scene | director-storyboard | visual-asset | prompt-workflow | output-feedback",',
        '  "type": "project-context | project-memory | session-memory | role | storyboard-rule | prompt-template | workflow-template | asset-info | canvas-node | agent-output | quality-feedback | custom",',
        '  "title": "不超过 40 字的清晰标题",',
        '  "summary": "不超过 120 字的摘要",',
        '  "tags": ["3-8 个短标签"],',
        '  "confidence": 0.0,',
        '  "reason": "一句话说明分类依据"',
        '}',
      ].join('\n'),
    },
  ];
}

function formatBatchRecord(record: KnowledgeRecord) {
  const content = clampTextToTokenBudget(record.content, MAX_BATCH_RECORD_CONTENT_TOKENS).text;
  return [
    `id: ${record.id}`,
    `title: ${record.title}`,
    `type: ${record.type}`,
    `tags: ${record.tags.join(', ') || 'none'}`,
    `summary: ${record.summary || 'none'}`,
    'content:',
    content,
  ].join('\n');
}

export function planKnowledgeClassificationBatches(
  records: KnowledgeRecord[],
  tokenBudget = DEFAULT_BATCH_INPUT_TOKEN_BUDGET,
): KnowledgeClassificationBatchSlice[] {
  const batches: KnowledgeClassificationBatchSlice[] = [];
  let current: KnowledgeRecord[] = [];
  let currentTokens = 0;

  records.forEach((record) => {
    const tokens = estimateTokens(formatBatchRecord(record));
    if (current.length && currentTokens + tokens > tokenBudget) {
      batches.push({ records: current, estimatedTokens: currentTokens });
      current = [];
      currentTokens = 0;
    }
    current.push(record);
    currentTokens += tokens;
  });

  if (current.length) {
    batches.push({ records: current, estimatedTokens: currentTokens });
  }

  return batches;
}

function buildBatchClassificationMessages(records: KnowledgeRecord[]) {
  return [
    {
      role: 'system' as const,
      content: [
        '你是一个本地创作知识库分类器。',
        '你的任务是批量读取多条知识资料，判断它们属于电商图、AIGC 视频创作或通用资料，并给出适合检索的类型、标题、摘要和标签。',
        '不要编造资料中不存在的品牌、产品、人物或事实。',
        '只输出 JSON 数组，不要 Markdown，不要解释过程。',
      ].join('\n'),
    },
    {
      role: 'user' as const,
      content: [
        '允许的 domain：ecommerce-image, aigc-video, unclassified',
        '允许的 category：project, brand-product, role-scene, director-storyboard, visual-asset, prompt-workflow, output-feedback',
        '允许的 type：project-context, project-memory, session-memory, role, storyboard-rule, prompt-template, workflow-template, asset-info, canvas-node, agent-output, quality-feedback, custom',
        '',
        '分类口径：',
        '- ecommerce-image：电商图、商品主图、详情页、海报、产品卖点、品牌视觉、商业广告图。',
        '- aigc-video：AI 视频创作、导演、分镜、镜头语言、角色场景、连续性、运动节奏。',
        '- brand-product：品牌、产品、卖点、受众、功效、SKU、商品信息。',
        '- director-storyboard：导演意图、分镜、镜头、景别、运镜、节奏。',
        '- prompt-workflow：提示词模板、工作流、元指令、生成流程。',
        '- visual-asset：参考图、素材、视觉元素、贴图、图片说明。',
        '- output-feedback：成功案例、避坑规则、质量反馈、输出复盘。',
        '',
        '资料列表：',
        records.map((record, index) => [
          `--- record ${index + 1} ---`,
          formatBatchRecord(record),
        ].join('\n')).join('\n\n'),
        '',
        '输出 JSON 数组，每条必须包含原始 recordId：',
        '[',
        '  {',
        '    "recordId": "原始 id",',
        '    "domain": "ecommerce-image | aigc-video | unclassified",',
        '    "category": "project | brand-product | role-scene | director-storyboard | visual-asset | prompt-workflow | output-feedback",',
        '    "type": "project-context | project-memory | session-memory | role | storyboard-rule | prompt-template | workflow-template | asset-info | canvas-node | agent-output | quality-feedback | custom",',
        '    "title": "不超过 40 字的清晰标题",',
        '    "summary": "不超过 120 字的摘要",',
        '    "tags": ["3-8 个短标签"],',
        '    "confidence": 0.0,',
        '    "reason": "一句话说明分类依据"',
        '  }',
        ']',
      ].join('\n'),
    },
  ];
}

function parseJsonArray(value: string) {
  const parsed = parseJson(cleanJson(value));
  if (Array.isArray(parsed)) {
    return parsed;
  }
  const match = cleanJson(value).match(/\[[\s\S]*\]/);
  if (!match) {
    return undefined;
  }
  try {
    const array = JSON.parse(match[0]) as unknown;
    return Array.isArray(array) ? array : undefined;
  } catch {
    return undefined;
  }
}

function parseSuggestionObject(record: KnowledgeRecord, raw: Record<string, unknown>): KnowledgeClassificationSuggestion {
  const category = pickAllowed(raw.category, allowedCategories, 'project');
  const fallbackType = defaultTypeForCategory(category);
  return {
    recordId: record.id,
    domain: pickAllowed(raw.domain, allowedDomains, 'unclassified'),
    category,
    type: pickAllowed(raw.type, allowedTypes, fallbackType),
    title: stringValue(raw.title, record.title).slice(0, 80) || record.title,
    summary: stringValue(raw.summary, record.summary).slice(0, 180),
    tags: uniqueTags(stringArray(raw.tags)),
    confidence: normalizeConfidence(raw.confidence),
    reason: stringValue(raw.reason, 'AI 分类建议'),
  };
}

function parseSuggestion(record: KnowledgeRecord, content: string): KnowledgeClassificationSuggestion | undefined {
  const parsed = parseJson(cleanJson(content));
  if (!parsed || typeof parsed !== 'object') {
    return undefined;
  }
  const raw = parsed as Record<string, unknown>;
  return parseSuggestionObject(record, raw);
}

export async function classifyKnowledgeRecord(
  record: KnowledgeRecord,
  provider: ProviderConfig,
  options: KnowledgeClassificationRequestOptions = {},
): Promise<KnowledgeClassificationSuggestion> {
  const response = await callLLM({
    provider: provider.providerType,
    baseUrl: provider.baseUrl,
    apiKey: provider.apiKey,
    model: provider.model,
    messages: buildClassificationMessages(record),
    temperature: 0.15,
    maxTokens: 720,
    timeoutMs: options.timeoutMs ?? DEFAULT_CLASSIFICATION_TIMEOUT_MS,
    signal: options.signal,
  });
  if (!response.ok || !response.content?.trim()) {
    throw new Error(response.error ?? 'AI 分类没有返回有效内容。');
  }
  const suggestion = parseSuggestion(record, response.content);
  if (!suggestion) {
    throw new Error('AI 分类结果不是有效 JSON。');
  }
  return suggestion;
}

export async function classifyKnowledgeRecordBatch(
  records: KnowledgeRecord[],
  provider: ProviderConfig,
  options: KnowledgeClassificationRequestOptions = {},
): Promise<KnowledgeClassificationBatchResult> {
  if (!records.length) {
    return { suggestions: [], failures: [] };
  }

  const response = await callLLM({
    provider: provider.providerType,
    baseUrl: provider.baseUrl,
    apiKey: provider.apiKey,
    model: provider.model,
    messages: buildBatchClassificationMessages(records),
    temperature: 0.15,
    maxTokens: Math.min(5000, Math.max(900, records.length * 420 + 300)),
    timeoutMs: options.timeoutMs ?? DEFAULT_BATCH_CLASSIFICATION_TIMEOUT_MS,
    signal: options.signal,
  });

  if (!response.ok || !response.content?.trim()) {
    return {
      suggestions: [],
      failures: records.map((record) => ({
        recordId: record.id,
        title: record.title,
        error: response.error ?? 'AI 分类没有返回有效内容。',
      })),
    };
  }

  const rows = parseJsonArray(response.content);
  if (!rows) {
    return {
      suggestions: [],
      failures: records.map((record) => ({
        recordId: record.id,
        title: record.title,
        error: 'AI 分类结果不是有效 JSON 数组。',
      })),
    };
  }

  const suggestions: KnowledgeClassificationSuggestion[] = [];
  const matchedIds = new Set<string>();
  rows.forEach((row, index) => {
    if (!row || typeof row !== 'object') {
      return;
    }
    const raw = row as Record<string, unknown>;
    const rawId = stringValue(raw.recordId || raw.id);
    const record = records.find((item) => item.id === rawId) ?? records[index];
    if (!record || matchedIds.has(record.id)) {
      return;
    }
    suggestions.push(parseSuggestionObject(record, raw));
    matchedIds.add(record.id);
  });

  const failures = records
    .filter((record) => !matchedIds.has(record.id))
    .map((record) => ({
      recordId: record.id,
      title: record.title,
      error: 'AI 分类结果缺少这条资料。',
    }));

  return { suggestions, failures };
}

export async function classifyKnowledgeRecordsBatch(
  records: KnowledgeRecord[],
  provider: ProviderConfig,
  options: KnowledgeClassificationRequestOptions = {},
): Promise<KnowledgeClassificationBatchResult> {
  const suggestions: KnowledgeClassificationSuggestion[] = [];
  const failures: KnowledgeClassificationFailure[] = [];
  for (const record of records) {
    try {
      suggestions.push(await classifyKnowledgeRecord(record, provider, options));
    } catch (error) {
      failures.push({
        recordId: record.id,
        title: record.title,
        error: error instanceof Error ? error.message : 'AI 分类失败。',
      });
    }
  }
  return { suggestions, failures };
}

export function applyKnowledgeClassificationSuggestion(
  projectId: string | undefined,
  record: KnowledgeRecord,
  suggestion: KnowledgeClassificationSuggestion,
) {
  const preservedTags = record.tags.filter((tag) => !isMetaTag(tag));
  const tags = uniqueTags([
    ...preservedTags,
    ...suggestion.tags,
    `domain:${suggestion.domain}`,
    `category:${suggestion.category}`,
    'ai-classified',
  ]);
  return upsertKnowledge({
    ...record,
    type: suggestion.type,
    title: suggestion.title || record.title,
    summary: suggestion.summary || record.summary,
    tags,
    metadata: {
      ...record.metadata,
      source: record.metadata?.source ?? 'ingestion',
    },
  }, projectId);
}

export function isDefaultClassifiedKnowledge(record: KnowledgeRecord) {
  const tags = record.tags.map((tag) => tag.toLowerCase().trim());
  const domainTags = tags.filter((tag) => tag.startsWith(DOMAIN_TAG_PREFIX));
  const categoryTags = tags.filter((tag) => tag.startsWith(CATEGORY_TAG_PREFIX));
  const hasSpecificDomain = tags.includes('domain:ecommerce-image') || tags.includes('domain:aigc-video');
  const defaultDomain = !domainTags.length || tags.includes('domain:unclassified');
  const defaultCategory = !categoryTags.length || tags.includes('category:project');
  const imported = tags.includes('upload') || /^imported from /i.test(record.summary.trim());
  const weakTagCount = tags.filter((tag) => !isMetaTag(tag) && tag !== record.type).length <= 3;
  return !hasSpecificDomain && (defaultDomain || defaultCategory || imported || weakTagCount);
}

export function findDefaultClassifiedKnowledge(records: KnowledgeRecord[]) {
  return records.filter(isDefaultClassifiedKnowledge);
}
