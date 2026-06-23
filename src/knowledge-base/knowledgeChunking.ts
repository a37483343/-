import { clampTextToTokenBudget, estimateTokens } from './tokenEstimate';
import type { KnowledgeRecord } from './types';

const DEFAULT_CHUNK_TOKENS = 720;
const MIN_CHUNK_BODY_TOKENS = 180;

export interface KnowledgeChunkDraft {
  knowledgeId: string;
  chunkIndex: number;
  content: string;
  sourceHash: string;
}

function vectorSourceHash(record: KnowledgeRecord) {
  return record.metadata?.sourceHash ?? `${record.updatedAt}:${record.content.length}`;
}

function metadataPrefix(record: KnowledgeRecord) {
  return [
    `Title: ${record.title}`,
    `Type: ${record.type}`,
    record.metadata?.source ? `Source: ${record.metadata.source}` : '',
    record.metadata?.sourcePath ? `Source path: ${record.metadata.sourcePath}` : '',
    record.metadata?.headingPath?.length ? `Heading path: ${record.metadata.headingPath.join(' / ')}` : '',
    record.metadata?.wikilinks?.length ? `Wikilinks: ${record.metadata.wikilinks.slice(0, 12).join(', ')}` : '',
    record.tags.length ? `Tags: ${record.tags.join(', ')}` : '',
    record.summary ? `Summary: ${record.summary}` : '',
    'Content:',
  ].filter(Boolean).join('\n');
}

function splitOversizedSection(section: string, budget: number) {
  const chunks: string[] = [];
  let remaining = section.trim();

  while (remaining) {
    const clamped = clampTextToTokenBudget(remaining, budget, '');
    const content = clamped.text.trim();
    if (!content) {
      break;
    }

    chunks.push(content);
    if (!clamped.truncated || content.length >= remaining.length) {
      break;
    }

    remaining = remaining.slice(content.length).trim();
  }

  return chunks;
}

function splitRecordContent(record: KnowledgeRecord, budget: number) {
  const sections = record.content
    .split(/\n{2,}/)
    .map((section) => section.trim())
    .filter(Boolean);
  const chunks: string[] = [];
  let current = '';

  for (const section of sections.length ? sections : [record.content.trim()]) {
    if (estimateTokens(section) > budget) {
      if (current) {
        chunks.push(current);
        current = '';
      }
      chunks.push(...splitOversizedSection(section, budget));
      continue;
    }

    const candidate = current ? `${current}\n\n${section}` : section;
    if (estimateTokens(candidate) <= budget) {
      current = candidate;
      continue;
    }

    if (current) {
      chunks.push(current);
    }
    current = section;
  }

  if (current) {
    chunks.push(current);
  }

  return chunks.filter(Boolean);
}

export function chunkKnowledgeRecord(
  record: KnowledgeRecord,
  maxTokens = DEFAULT_CHUNK_TOKENS,
): KnowledgeChunkDraft[] {
  const prefix = metadataPrefix(record);
  const prefixTokens = estimateTokens(prefix);
  const contentBudget = Math.max(MIN_CHUNK_BODY_TOKENS, maxTokens - prefixTokens);
  const contentChunks = splitRecordContent(record, contentBudget);
  const sourceHash = vectorSourceHash(record);

  return contentChunks.map((chunk, chunkIndex) => ({
    knowledgeId: record.id,
    chunkIndex,
    sourceHash,
    content: `${prefix}\n${chunk}`,
  }));
}
