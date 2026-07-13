import type { CanvasNodeData, CanvasNodeType } from '../types';
import { previewAssetIdsForGeneratorSource } from './generatorInputSources';

export interface CanvasReferenceMentionCandidate {
  assetId: string;
  label: string;
  name: string;
  searchText: string;
  sourceTitle?: string;
  sourceNodeId?: string;
  sourceNodeType?: CanvasNodeType;
}

export const MENTION_TOKEN_BOUNDARY = String.raw`(?=\s|$|[，。！？、,.?:;；：])`;

export function escapeReferenceMentionRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function fileStem(name: string) {
  const dotIndex = name.lastIndexOf('.');
  return dotIndex > 0 ? name.slice(0, dotIndex) : name;
}

export function compactReferenceMentionLabel(value: string) {
  return value.length > 18 ? `${value.slice(0, 18)}...` : value;
}

export function normalizeReferenceMentionLabel(name: string, fallback: string) {
  const stem = fileStem(name).trim() || fallback;
  const compact = compactReferenceMentionLabel(stem)
    .replace(/\s+/g, '_')
    .replace(/@/g, '')
    .trim();
  return compact || fallback;
}

function nodeTypeMentionLabel(type?: CanvasNodeType) {
  switch (type) {
    case 'scene3d':
      return '3D取景';
    case 'result':
      return '结果';
    case 'model-call':
    case 'generator':
    case 'ecommerce-poster':
      return '生成结果';
    case 'image':
      return '图片';
    default:
      return '画布图';
  }
}

function defaultMentionLabel(type: CanvasNodeType | undefined, index: number) {
  return type === 'scene3d' ? `3D取景${index}` : `图${index}`;
}

function candidateSearchText(candidate: Omit<CanvasReferenceMentionCandidate, 'searchText'>) {
  return [
    candidate.label,
    candidate.name,
    candidate.sourceTitle,
    candidate.sourceNodeType ? nodeTypeMentionLabel(candidate.sourceNodeType) : undefined,
    normalizeReferenceMentionLabel(candidate.name, candidate.label),
  ].filter(Boolean).join(' ').toLowerCase();
}

export function createAssetReferenceMentionCandidates(assetIds: string[]) {
  return Array.from(new Set(assetIds)).map((assetId, index): CanvasReferenceMentionCandidate => {
    const label = `图${index + 1}`;
    const name = `参考图${index + 1}`;
    const candidate = {
      assetId,
      label,
      name,
    };
    return {
      ...candidate,
      searchText: candidateSearchText(candidate),
    };
  });
}

export function createCanvasReferenceMentionCandidates(
  nodes: CanvasNodeData[],
  options: { excludeNodeId?: string } = {},
) {
  const seenAssetIds = new Set<string>();
  const candidates: CanvasReferenceMentionCandidate[] = [];

  nodes.forEach((node) => {
    if (node.id === options.excludeNodeId) {
      return;
    }

    previewAssetIdsForGeneratorSource(node).forEach((assetId) => {
      if (seenAssetIds.has(assetId)) {
        return;
      }
      seenAssetIds.add(assetId);
      const index = candidates.length + 1;
      const label = defaultMentionLabel(node.type, index);
      const sourceTitle = node.title.trim() || nodeTypeMentionLabel(node.type);
      const name = `${nodeTypeMentionLabel(node.type)} · ${sourceTitle}`;
      const candidate = {
        assetId,
        label,
        name,
        sourceTitle,
        sourceNodeId: node.id,
        sourceNodeType: node.type,
      };
      candidates.push({
        ...candidate,
        searchText: candidateSearchText(candidate),
      });
    });
  });

  return candidates;
}

export function referenceMentionAliases(candidate: CanvasReferenceMentionCandidate) {
  return Array.from(new Set([
    candidate.label,
    normalizeReferenceMentionLabel(candidate.name, candidate.label),
    candidate.name,
    candidate.sourceTitle ? normalizeReferenceMentionLabel(candidate.sourceTitle, candidate.label) : undefined,
    candidate.sourceTitle,
  ].filter(Boolean) as string[]));
}

export function referenceMentionTokenPattern(alias: string, flags = '') {
  return new RegExp(`@${escapeReferenceMentionRegExp(alias)}${MENTION_TOKEN_BOUNDARY}`, flags);
}

export function resolveMentionedReferenceAssetIds(
  value: string | undefined,
  candidates: CanvasReferenceMentionCandidate[],
) {
  const prompt = value ?? '';
  if (!prompt || !candidates.length) {
    return [];
  }

  return candidates
    .filter((candidate) => referenceMentionAliases(candidate).some((alias) => (
      referenceMentionTokenPattern(alias).test(prompt)
    )))
    .map((candidate) => candidate.assetId);
}

export function uniqueReferenceMentionAssetIds(assetIds: Array<string | undefined>) {
  return Array.from(new Set(assetIds.filter(Boolean) as string[]));
}
