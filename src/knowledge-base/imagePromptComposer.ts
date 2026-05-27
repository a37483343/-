import { callLLM, type ImageGenerationSize, type ProviderConfig } from '../services/llm';
import { clampTextToTokenBudget } from './tokenEstimate';
import { searchKnowledge } from './knowledgeSearch';
import type { KnowledgeRecord, KnowledgeSearchResult } from './types';

export type ImagePromptComposerTaskType = 'ecommerce-image' | 'aigc-video';

export interface ComposeImagePromptInput {
  projectId?: string;
  userPrompt: string;
  taskType: ImagePromptComposerTaskType;
  aspectRatio?: string;
  imageSize?: ImageGenerationSize;
  referenceImageNames?: string[];
  provider: ProviderConfig;
  maxSources?: number;
}

export interface ImagePromptComposerSource {
  id: string;
  title: string;
  type: KnowledgeRecord['type'];
  score: number;
  tags: string[];
  matchedFields: string[];
}

export interface ComposeImagePromptResult {
  ok: boolean;
  finalPrompt: string;
  structuredBrief: string;
  negativePrompt: string;
  missingInfo: string[];
  sources: ImagePromptComposerSource[];
  raw?: string;
  error?: string;
}

const DEFAULT_MAX_SOURCES = 6;
const MAX_TOKENS_PER_SOURCE = 360;
const MAX_TOTAL_KNOWLEDGE_TOKENS = 2000;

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

function buildRetrievalKeyword(input: ComposeImagePromptInput) {
  return [
    input.userPrompt,
    taskTypeLabel(input.taskType),
    input.aspectRatio ? `画幅 ${input.aspectRatio}` : '',
    input.imageSize ? `清晰度 ${input.imageSize}` : '',
    input.referenceImageNames?.length ? `参考图 ${input.referenceImageNames.join(' ')}` : '',
  ].filter(Boolean).join('\n');
}

function priorityBonus(record: KnowledgeRecord, taskType: ImagePromptComposerTaskType) {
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
  if (record.metadata?.lastIngestedAt) {
    const ageHours = (Date.now() - Date.parse(record.metadata.lastIngestedAt)) / 36e5;
    bonus += ageHours < 24 ? 5 : ageHours < 168 ? 3 : 1;
  }
  return bonus;
}

function mergeKnowledgeResults(results: KnowledgeSearchResult[], taskType: ImagePromptComposerTaskType, limit: number) {
  const merged = new Map<string, KnowledgeSearchResult>();
  for (const result of results) {
    const score = result.score + priorityBonus(result.record, taskType);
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
    });
  }

  return Array.from(merged.values())
    .sort((a, b) => b.score - a.score || Date.parse(b.record.updatedAt) - Date.parse(a.record.updatedAt))
    .slice(0, limit);
}

function retrieveImagePromptKnowledge(input: ComposeImagePromptInput) {
  const keyword = buildRetrievalKeyword(input);
  const maxSources = Math.max(1, Math.min(input.maxSources ?? DEFAULT_MAX_SOURCES, 10));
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

  return mergeKnowledgeResults(results, input.taskType, maxSources);
}

function formatKnowledgeSource(result: KnowledgeSearchResult, index: number, remainingBudget: number) {
  const record = result.record;
  const summary = record.summary.trim();
  const contentBudget = Math.min(MAX_TOKENS_PER_SOURCE, Math.max(80, remainingBudget));
  const content = clampTextToTokenBudget(record.content.trim(), contentBudget);
  return {
    text: [
      `### ${index}. ${record.title}`,
      `type: ${record.type}`,
      record.tags.length ? `tags: ${record.tags.join(', ')}` : '',
      `score: ${result.score.toFixed(1)}`,
      result.matchedFields.length ? `matched: ${result.matchedFields.join(', ')}` : '',
      summary ? `summary: ${summary}` : '',
      content.text ? `content:\n${content.text}` : '',
    ].filter(Boolean).join('\n'),
    tokens: content.tokens,
  };
}

function formatKnowledgeContext(results: KnowledgeSearchResult[]) {
  if (!results.length) {
    return 'No matching knowledge was found. Ask for missing product, brand, style, or scene information when needed.';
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
  return blocks.join('\n\n');
}

function sourceSummary(results: KnowledgeSearchResult[]): ImagePromptComposerSource[] {
  return results.map((result) => ({
    id: result.record.id,
    title: result.record.title,
    type: result.record.type,
    score: result.score,
    tags: result.record.tags,
    matchedFields: result.matchedFields,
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

function buildComposerMessages(input: ComposeImagePromptInput, knowledgeContext: string) {
  return [
    {
      role: 'system' as const,
      content: [
        '你是一个图片提示词总监，负责把用户的简单需求改写成可直接出图的专业提示词。',
        '你必须只使用用户任务和提供的知识库资料，不要编造品牌、产品参数、真实功效或不存在的素材。',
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
        '知识库资料：',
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
  const results = retrieveImagePromptKnowledge(input);
  const knowledgeContext = formatKnowledgeContext(results);
  const response = await callLLM({
    provider: input.provider.providerType,
    baseUrl: input.provider.baseUrl,
    apiKey: input.provider.apiKey,
    model: input.provider.model,
    messages: buildComposerMessages(input, knowledgeContext),
    temperature: 0.34,
    maxTokens: 1100,
    timeoutMs: 45000,
  });

  if (!response.ok || !response.content?.trim()) {
    return {
      ok: false,
      finalPrompt: '',
      structuredBrief: '',
      negativePrompt: '',
      missingInfo: [],
      sources: sourceSummary(results),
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
      sources: sourceSummary(results),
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
    sources: sourceSummary(results),
    raw: response.content,
  };
}
