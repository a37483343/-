import { deleteKnowledge, listKnowledge, upsertKnowledge } from './knowledgeStore';
import type {
  KnowledgeDuplicateGroup,
  KnowledgeDuplicateMatch,
  KnowledgeIngestionCandidate,
  KnowledgeIngestionDecision,
  KnowledgeIngestionItem,
  KnowledgeIngestionOptions,
  KnowledgeRecord,
  KnowledgeScope,
  KnowledgeType,
} from './types';

const MAX_SUMMARY_LENGTH = 180;
const HIGH_SIMILARITY_THRESHOLD = 0.72;
const RELATED_SIMILARITY_THRESHOLD = 0.45;
const AUDIT_DUPLICATE_THRESHOLD = 0.72;

const TYPE_RULES: Array<{ type: KnowledgeType; terms: string[] }> = [
  { type: 'role', terms: ['角色', '人物', '性格', '外貌', '口头禅', '主角', '配角'] },
  { type: 'storyboard-rule', terms: ['分镜', '镜头', '景别', '运镜', '构图', '节奏', '转场'] },
  { type: 'prompt-template', terms: ['prompt', '提示词', '模板', '占位符', '{{', '指令'] },
  { type: 'asset-info', terms: ['素材', '图片', '音频', '视频', '贴图', '参考图', '资源'] },
  { type: 'project-memory', terms: ['长期记忆', '项目记忆', '世界观', '设定集', '项目设定'] },
  { type: 'session-memory', terms: ['会话记忆', '短期记忆', '本次', '今天', '临时'] },
  { type: 'agent-output', terms: ['agent 输出', '生成结果', '结果案例', '案例'] },
  { type: 'project-context', terms: ['项目', '背景', '目标', '风格', '受众', '上下文'] },
];

const TAG_RULES: Array<{ tag: string; terms: string[] }> = [
  { tag: 'project', terms: ['项目', '目标', '背景', '世界观'] },
  { tag: 'role', terms: ['角色', '人物', '主角', '配角'] },
  { tag: 'storyboard', terms: ['分镜', '镜头', '景别', '运镜'] },
  { tag: 'prompt', terms: ['prompt', '提示词', '模板'] },
  { tag: 'asset', terms: ['素材', '图片', '音频', '视频'] },
  { tag: 'memory', terms: ['记忆', '长期', '短期'] },
  { tag: 'style', terms: ['风格', '美术', '视觉', '氛围'] },
  { tag: 'rule', terms: ['规则', '约束', '必须', '禁止'] },
  { tag: 'case', terms: ['案例', '满意', '优质'] },
];

function nowIso() {
  return new Date().toISOString();
}

export function cleanIngestionText(value: string) {
  return value
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function splitIngestionText(value: string) {
  const cleanText = cleanIngestionText(value);
  const hardSegments = cleanText
    .split(/\n\s*(?:---+|\*\*\*)\s*\n/)
    .map(cleanIngestionText)
    .filter((item) => item.length >= 8);
  if (hardSegments.length > 1) {
    return hardSegments;
  }
  return cleanText
    .split(/\n{2,}/)
    .map(cleanIngestionText)
    .filter((item) => item.length >= 8);
}

function normalizeComparable(value: string) {
  return cleanIngestionText(value)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '');
}

function hashString(value: string) {
  let hash = 5381;
  for (let index = 0; index < value.length; index += 1) {
    hash = ((hash << 5) + hash) ^ value.charCodeAt(index);
  }
  return `h${(hash >>> 0).toString(16)}`;
}

export function createContentFingerprint(title: string, content: string) {
  return hashString(normalizeComparable(`${title}\n${content}`));
}

export function createSourceHash(content: string) {
  return hashString(normalizeComparable(content));
}

function tokenize(value: string) {
  const normalized = cleanIngestionText(value).toLowerCase();
  const latinTokens = normalized.match(/[a-z0-9][a-z0-9_-]{1,}/g) ?? [];
  const chinesePairs = Array.from(normalized.matchAll(/\p{Script=Han}{2,}/gu))
    .flatMap((match) => {
      const text = match[0];
      const pairs: string[] = [];
      for (let index = 0; index < text.length - 1; index += 1) {
        pairs.push(text.slice(index, index + 2));
      }
      return pairs;
    });
  return Array.from(new Set([...latinTokens, ...chinesePairs]));
}

function jaccardSimilarity(left: string, right: string) {
  const leftTokens = new Set(tokenize(left));
  const rightTokens = new Set(tokenize(right));
  if (!leftTokens.size || !rightTokens.size) {
    return 0;
  }
  let intersection = 0;
  leftTokens.forEach((token) => {
    if (rightTokens.has(token)) {
      intersection += 1;
    }
  });
  return intersection / (leftTokens.size + rightTokens.size - intersection);
}

function containsAny(value: string, terms: string[]) {
  const normalized = value.toLowerCase();
  return terms.some((term) => normalized.includes(term.toLowerCase()));
}

function inferType(item: KnowledgeIngestionItem, defaultType?: KnowledgeType): KnowledgeType {
  if (item.type) {
    return item.type;
  }
  const haystack = `${item.title ?? ''}\n${item.content}`;
  const matchedRule = TYPE_RULES.find((rule) => containsAny(haystack, rule.terms));
  return matchedRule?.type ?? defaultType ?? 'project-context';
}

function inferScope(type: KnowledgeType, itemScope?: KnowledgeScope, defaultScope?: KnowledgeScope): KnowledgeScope {
  if (itemScope) {
    return itemScope;
  }
  if (type === 'session-memory') {
    return 'session';
  }
  if (type === 'project-memory') {
    return 'project';
  }
  return defaultScope ?? 'project';
}

function inferTitle(item: KnowledgeIngestionItem, type: KnowledgeType) {
  const explicitTitle = item.title?.trim();
  if (explicitTitle) {
    return explicitTitle.slice(0, 80);
  }
  const content = cleanIngestionText(item.content);
  const heading = content.match(/^(?:#{1,3}\s*)?(.{2,80})$/m)?.[1]?.trim();
  if (heading && heading.length <= 80) {
    return heading.replace(/^标题[:：]\s*/i, '').replace(/[:：]$/, '');
  }
  const firstLine = content.split('\n').find((line) => line.trim().length > 0)?.trim() ?? '';
  return (firstLine.replace(/^标题[:：]\s*/i, '') || `${type} knowledge`).slice(0, 80);
}

function summarizeContent(content: string, summary?: string) {
  const cleanSummary = summary?.trim();
  if (cleanSummary) {
    return cleanSummary.slice(0, MAX_SUMMARY_LENGTH);
  }
  return cleanIngestionText(content).replace(/\s+/g, ' ').slice(0, MAX_SUMMARY_LENGTH);
}

function inferTags(item: KnowledgeIngestionItem, type: KnowledgeType, defaultTags?: string[]) {
  const haystack = `${item.title ?? ''}\n${item.content}`;
  const ruleTags = TAG_RULES
    .filter((rule) => containsAny(haystack, rule.terms))
    .map((rule) => rule.tag);
  return Array.from(new Set([
    type,
    ...ruleTags,
    ...(defaultTags ?? []),
    ...(item.tags ?? []),
  ].map((tag) => tag.trim()).filter(Boolean))).slice(0, 12);
}

function normalizeIngestionItem(
  item: KnowledgeIngestionItem,
  options: KnowledgeIngestionOptions = {},
): KnowledgeRecord {
  const content = cleanIngestionText(item.content);
  const type = inferType(item, options.defaultType);
  const title = inferTitle({ ...item, content }, type);
  const scope = inferScope(type, item.scope, options.defaultScope);
  const sourceHash = createSourceHash(content);
  const fingerprint = createContentFingerprint(title, content);
  const timestamp = nowIso();

  return {
    id: `ingest-preview-${sourceHash}-${fingerprint}`,
    type,
    title,
    content,
    tags: inferTags(item, type, options.defaultTags),
    summary: summarizeContent(content, item.summary),
    relatedNodeIds: Array.from(new Set(item.relatedNodeIds ?? [])),
    createdAt: timestamp,
    updatedAt: timestamp,
    metadata: {
      source: item.source ?? options.source ?? 'ingestion',
      scope,
      modality: type === 'asset-info' ? 'mixed' : 'text',
      fingerprint,
      sourceHash,
      aliases: title ? [title] : [],
      ingestCount: 1,
      lastIngestedAt: timestamp,
    },
  };
}

function matchExistingRecord(record: KnowledgeRecord, candidate: KnowledgeRecord): KnowledgeDuplicateMatch | undefined {
  const reasons: string[] = [];
  let score = 0;

  if (record.metadata?.sourceHash && record.metadata.sourceHash === candidate.metadata?.sourceHash) {
    reasons.push('内容指纹完全相同');
    score = Math.max(score, 1);
  }

  if (record.metadata?.fingerprint && record.metadata.fingerprint === candidate.metadata?.fingerprint) {
    reasons.push('标题和内容指纹完全相同');
    score = Math.max(score, 1);
  }

  const sameTitle = record.title.trim().toLowerCase() === candidate.title.trim().toLowerCase();
  if (sameTitle && record.type === candidate.type) {
    reasons.push('标题和类型相同');
    score = Math.max(score, 0.86);
  }

  const contentScore = jaccardSimilarity(
    `${record.title}\n${record.summary}\n${record.content}`,
    `${candidate.title}\n${candidate.summary}\n${candidate.content}`,
  );
  if (contentScore >= RELATED_SIMILARITY_THRESHOLD) {
    reasons.push(`内容相似度 ${(contentScore * 100).toFixed(0)}%`);
    score = Math.max(score, contentScore);
  }

  const recordTags = new Set(record.tags.map((tag) => tag.toLowerCase()));
  const sharedTags = candidate.tags.filter((tag) => recordTags.has(tag.toLowerCase()));
  if (record.type === candidate.type && sharedTags.length >= 2 && contentScore >= 0.3) {
    reasons.push(`类型和标签相近：${sharedTags.slice(0, 3).join(', ')}`);
    score = Math.max(score, 0.48);
  }

  if (!reasons.length) {
    return undefined;
  }

  return { record, score, reasons };
}

function decideCandidate(matches: KnowledgeDuplicateMatch[]): Pick<KnowledgeIngestionCandidate, 'decision' | 'confidence' | 'reason'> {
  const best = matches[0];
  if (!best) {
    return { decision: 'create', confidence: 0.92, reason: '未发现重复知识，建议新增。' };
  }

  if (best.score >= 0.99) {
    return { decision: 'update', confidence: 0.99, reason: '发现完全相同内容，只更新投喂时间和摄取次数。' };
  }

  if (best.reasons.includes('标题和类型相同')) {
    return { decision: 'merge', confidence: 0.86, reason: `与《${best.record.title}》标题和类型相同，建议合并补充内容。` };
  }

  if (best.score >= HIGH_SIMILARITY_THRESHOLD) {
    return { decision: 'needs-review', confidence: best.score, reason: `与《${best.record.title}》高度相似，需要人工确认是否合并。` };
  }

  return { decision: 'create', confidence: 0.7, reason: `有相近知识《${best.record.title}》，但内容不同，建议新增为关联知识。` };
}

function decideBatchDuplicate(match: KnowledgeDuplicateMatch): Pick<KnowledgeIngestionCandidate, 'decision' | 'confidence' | 'reason'> | undefined {
  if (match.score >= 0.99) {
    return {
      decision: 'skip',
      confidence: 0.99,
      reason: `本批次内与《${match.record.title}》完全重复，已自动跳过，避免重复入库。`,
    };
  }
  if (match.score >= HIGH_SIMILARITY_THRESHOLD) {
    return {
      decision: 'needs-review',
      confidence: match.score,
      reason: `本批次内与《${match.record.title}》高度相似，请确认是否只保留一条或合并。`,
    };
  }
  return undefined;
}

export function analyzeKnowledgeIngestionBatch(
  projectId: string | undefined,
  items: KnowledgeIngestionItem[],
  options: KnowledgeIngestionOptions = {},
): KnowledgeIngestionCandidate[] {
  const existingRecords = listKnowledge(projectId);
  const acceptedInBatch: KnowledgeRecord[] = [];
  return items
    .filter((item) => cleanIngestionText(item.content).length > 0)
    .map((item) => {
      const normalized = normalizeIngestionItem(item, options);
      const existingMatches = existingRecords
        .map((record) => matchExistingRecord(record, normalized))
        .filter((match): match is KnowledgeDuplicateMatch => Boolean(match))
        .sort((a, b) => b.score - a.score);
      const batchMatches = acceptedInBatch
        .map((record) => matchExistingRecord(record, normalized))
        .filter((match): match is KnowledgeDuplicateMatch => Boolean(match))
        .sort((a, b) => b.score - a.score);
      const batchDecision = batchMatches[0] ? decideBatchDuplicate(batchMatches[0]) : undefined;
      const matches = [...existingMatches, ...batchMatches]
        .sort((a, b) => b.score - a.score)
        .slice(0, 4);
      const decision = batchDecision ?? decideCandidate(existingMatches.slice(0, 4));
      if (decision.decision === 'create') {
        acceptedInBatch.push(normalized);
      }
      return {
        id: normalized.id,
        input: item,
        normalized,
        matches,
        ...decision,
      };
    });
}

function mergeUnique<T>(left: T[] = [], right: T[] = []) {
  return Array.from(new Set([...left, ...right].filter(Boolean)));
}

function appendContent(existing: KnowledgeRecord, incoming: KnowledgeRecord) {
  const normalizedExisting = normalizeComparable(existing.content);
  const normalizedIncoming = normalizeComparable(incoming.content);
  if (!normalizedIncoming || normalizedExisting.includes(normalizedIncoming)) {
    return existing.content;
  }
  const date = new Date().toLocaleDateString();
  return [
    existing.content.trim(),
    `\n\n---\n补充投喂 ${date}\n${incoming.content.trim()}`,
  ].filter(Boolean).join('');
}

function mergeMetadata(existing: KnowledgeRecord, incoming: KnowledgeRecord) {
  const now = nowIso();
  return {
    ...existing.metadata,
    ...incoming.metadata,
    source: incoming.metadata?.source ?? existing.metadata?.source ?? 'ingestion',
    sourceKnowledgeIds: mergeUnique(existing.metadata?.sourceKnowledgeIds, incoming.metadata?.sourceKnowledgeIds),
    aliases: mergeUnique(existing.metadata?.aliases, [existing.title, incoming.title, ...(incoming.metadata?.aliases ?? [])]),
    ingestCount: (existing.metadata?.ingestCount ?? 0) + 1,
    lastIngestedAt: now,
    mergedFromIds: mergeUnique(existing.metadata?.mergedFromIds, [incoming.id]),
    fingerprint: existing.metadata?.fingerprint ?? incoming.metadata?.fingerprint,
    sourceHash: existing.metadata?.sourceHash ?? incoming.metadata?.sourceHash,
  };
}

export function applyKnowledgeIngestionCandidate(
  projectId: string | undefined,
  candidate: KnowledgeIngestionCandidate,
  forcedDecision?: KnowledgeIngestionDecision,
) {
  const decision = forcedDecision ?? candidate.decision;
  const target = candidate.matches[0]?.record;

  if (decision === 'skip' || (decision === 'needs-review' && !forcedDecision)) {
    return undefined;
  }

  if (decision === 'create' || !target) {
    const relatedKnowledgeIds = candidate.matches
      .filter((match) => match.score >= RELATED_SIMILARITY_THRESHOLD && match.score < HIGH_SIMILARITY_THRESHOLD)
      .map((match) => match.record.id);
    return upsertKnowledge({
      type: candidate.normalized.type,
      title: candidate.normalized.title,
      content: candidate.normalized.content,
      tags: candidate.normalized.tags,
      summary: candidate.normalized.summary,
      relatedNodeIds: candidate.normalized.relatedNodeIds,
      metadata: {
        ...candidate.normalized.metadata,
        sourceKnowledgeIds: relatedKnowledgeIds,
      },
    }, projectId);
  }

  if (decision === 'update') {
    return upsertKnowledge({
      ...target,
      title: forcedDecision === 'update' ? candidate.normalized.title : target.title,
      content: forcedDecision === 'update' ? candidate.normalized.content : target.content,
      tags: mergeUnique(target.tags, candidate.normalized.tags),
      summary: forcedDecision === 'update' ? candidate.normalized.summary : target.summary,
      relatedNodeIds: mergeUnique(target.relatedNodeIds, candidate.normalized.relatedNodeIds),
      metadata: mergeMetadata(target, candidate.normalized),
    }, projectId);
  }

  if (decision === 'merge') {
    return upsertKnowledge({
      ...target,
      title: target.title,
      content: appendContent(target, candidate.normalized),
      tags: mergeUnique(target.tags, candidate.normalized.tags),
      summary: target.summary || candidate.normalized.summary,
      relatedNodeIds: mergeUnique(target.relatedNodeIds, candidate.normalized.relatedNodeIds),
      metadata: mergeMetadata(target, candidate.normalized),
    }, projectId);
  }

  return undefined;
}

export function ingestKnowledgeBatch(
  projectId: string | undefined,
  items: KnowledgeIngestionItem[],
  options: KnowledgeIngestionOptions = {},
) {
  const candidates = analyzeKnowledgeIngestionBatch(projectId, items, options);
  const appliedResults = options.autoApply
    ? candidates
      .filter((candidate) => candidate.decision !== 'needs-review' && candidate.confidence >= 0.85)
      .map((candidate) => ({
        candidate,
        record: applyKnowledgeIngestionCandidate(projectId, candidate),
      }))
      .filter((result): result is { candidate: KnowledgeIngestionCandidate; record: KnowledgeRecord } => Boolean(result.record))
    : [];
  return {
    candidates,
    applied: appliedResults.map((result) => result.record),
    appliedResults,
  };
}

function sortRecordsByUpdatedAt(records: KnowledgeRecord[], direction: 'newest' | 'oldest') {
  return [...records].sort((left, right) => {
    const diff = Date.parse(left.updatedAt) - Date.parse(right.updatedAt);
    return direction === 'newest' ? -diff : diff;
  });
}

function duplicateGroupId(records: KnowledgeRecord[]) {
  return records
    .map((record) => record.id)
    .sort()
    .join('__');
}

export function analyzeKnowledgeDuplicateGroups(projectId: string | undefined): KnowledgeDuplicateGroup[] {
  const records = listKnowledge(projectId);
  const parent = new Map(records.map((record) => [record.id, record.id]));
  const matchMap = new Map<string, KnowledgeDuplicateMatch[]>();

  function find(id: string): string {
    const current = parent.get(id) ?? id;
    if (current === id) {
      return current;
    }
    const root = find(current);
    parent.set(id, root);
    return root;
  }

  function union(left: string, right: string) {
    const leftRoot = find(left);
    const rightRoot = find(right);
    if (leftRoot !== rightRoot) {
      parent.set(rightRoot, leftRoot);
    }
  }

  for (let leftIndex = 0; leftIndex < records.length; leftIndex += 1) {
    for (let rightIndex = leftIndex + 1; rightIndex < records.length; rightIndex += 1) {
      const left = records[leftIndex];
      const right = records[rightIndex];
      const match = matchExistingRecord(left, right);
      if (!match || match.score < AUDIT_DUPLICATE_THRESHOLD) {
        continue;
      }
      union(left.id, right.id);
      const key = [left.id, right.id].sort().join('__');
      matchMap.set(key, [match]);
    }
  }

  const groupsByRoot = new Map<string, KnowledgeRecord[]>();
  records.forEach((record) => {
    const root = find(record.id);
    groupsByRoot.set(root, [...(groupsByRoot.get(root) ?? []), record]);
  });

  return Array.from(groupsByRoot.values())
    .filter((groupRecords) => groupRecords.length > 1)
    .map((groupRecords) => {
      const matches = Array.from(matchMap.entries())
        .filter(([key]) => groupRecords.some((record) => key.includes(record.id)))
        .flatMap(([, groupMatches]) => groupMatches)
        .sort((a, b) => b.score - a.score);
      const bestScore = matches[0]?.score ?? 0;
      return {
        id: duplicateGroupId(groupRecords),
        records: sortRecordsByUpdatedAt(groupRecords, 'newest'),
        matches,
        bestScore,
        reason: bestScore >= 0.99
          ? '发现完全重复资料，可只保留一条。'
          : '发现高度相似资料，建议确认后合并或保留一条。',
      };
    })
    .sort((left, right) => right.bestScore - left.bestScore);
}

export function mergeKnowledgeDuplicateGroup(
  projectId: string | undefined,
  records: KnowledgeRecord[],
  targetId?: string,
) {
  if (records.length < 2) {
    return undefined;
  }
  const target = records.find((record) => record.id === targetId) ?? sortRecordsByUpdatedAt(records, 'newest')[0];
  const incomingRecords = sortRecordsByUpdatedAt(records.filter((record) => record.id !== target.id), 'oldest');
  const merged = incomingRecords.reduce((current, incoming) => ({
    ...current,
    content: appendContent(current, incoming),
    tags: mergeUnique(current.tags, incoming.tags),
    summary: current.summary || incoming.summary,
    relatedNodeIds: mergeUnique(current.relatedNodeIds, incoming.relatedNodeIds),
    metadata: mergeMetadata(current, incoming),
  }), target);

  const saved = upsertKnowledge(merged, projectId);
  incomingRecords.forEach((record) => deleteKnowledge(record.id, projectId));
  return saved;
}

export function keepOnlyKnowledgeDuplicateRecord(
  projectId: string | undefined,
  records: KnowledgeRecord[],
  keepId: string,
) {
  const keep = records.find((record) => record.id === keepId);
  records
    .filter((record) => record.id !== keepId)
    .forEach((record) => deleteKnowledge(record.id, projectId));
  return keep;
}
