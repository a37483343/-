export type KnowledgeDomainFilterId = 'all' | 'ecommerce-image' | 'aigc-video' | 'unclassified';
export type KnowledgeDomainId = Exclude<KnowledgeDomainFilterId, 'all'>;
export type KnowledgeCategoryId =
  | 'project'
  | 'brand-product'
  | 'role-scene'
  | 'director-storyboard'
  | 'visual-asset'
  | 'prompt-workflow'
  | 'output-feedback';
export type KnowledgeFilterId = 'all' | KnowledgeCategoryId;

export const KNOWLEDGE_DOMAIN_TAG_PREFIX = 'domain:';
export const KNOWLEDGE_CATEGORY_TAG_PREFIX = 'category:';

export function normalizedKnowledgeTagSet(tags: string[]) {
  return new Set(tags.map((tag) => tag.toLowerCase().trim()).filter(Boolean));
}

export function isKnowledgeMetaTag(tag: string) {
  const normalized = tag.toLowerCase().trim();
  return normalized.startsWith(KNOWLEDGE_DOMAIN_TAG_PREFIX) || normalized.startsWith(KNOWLEDGE_CATEGORY_TAG_PREFIX);
}

export function uniqueKnowledgeTags(tags: string[]) {
  return Array.from(new Set(tags.map((tag) => tag.trim()).filter(Boolean)));
}

export function visibleKnowledgeUserTags(tags: string[]) {
  return tags.filter((tag) => !isKnowledgeMetaTag(tag));
}
