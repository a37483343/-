export {
  syncCanvasGraphToKnowledge,
  syncCanvasNodeToKnowledge,
} from '../canvas/canvasKnowledgeSync';

export {
  analyzeKnowledgeDuplicateGroups,
  applyKnowledgeIngestionCandidate,
  createKnowledgeItemFromFile,
  keepOnlyKnowledgeDuplicateRecord,
  mergeKnowledgeDuplicateGroup,
  ingestKnowledgeBatch,
  isSupportedKnowledgeFile,
  splitIngestionText,
} from '../ingestion/knowledgeIngestionService';

export {
  autoSaveKnowledgeLibrary,
  bindKnowledgeLibraryFolder,
  exportKnowledgeBaseJson,
  importKnowledgeBaseJson,
  readKnowledgeLibraryBindingStatus,
  saveKnowledgeSourceFiles,
  type KnowledgeLibraryBindingStatus,
  type KnowledgeLibrarySaveResult,
} from '../library/knowledgeLibraryService';

export {
  bindObsidianVaultFolder,
  readObsidianVaultBindingStatus,
  syncObsidianVaultToKnowledge,
  type ObsidianVaultBindingStatus,
  type ObsidianVaultSyncOptions,
  type ObsidianVaultSyncResult,
} from '../../knowledge-base/obsidianVaultSync';

export {
  applyKnowledgeClassificationSuggestion,
  classifyKnowledgeRecordBatch,
  findDefaultClassifiedKnowledge,
  planKnowledgeClassificationBatches,
  type KnowledgeClassificationSuggestion,
} from '../classification/knowledgeClassificationService';

export {
  deleteKnowledge,
  listKnowledge,
  upsertKnowledge,
} from '../storage/knowledgeRepository';

export {
  knowledgeVectorModelLabel,
  prepareProjectKnowledgeVectorSearch,
  readProjectKnowledgeVectorIndexStatus,
  searchKnowledge,
  type KnowledgeVectorIndexStatus,
} from '../retrieval/knowledgeRetrieval';

export { saveMemory } from '../memory/knowledgeMemory';
export { saveQualityFeedback } from '../feedback/qualityFeedback';
export { ensureDefaultWorkflowTemplates } from '../templates/workflowTemplateService';

export type {
  KnowledgeDuplicateGroup,
  KnowledgeIngestionCandidate,
  KnowledgeIngestionDecision,
  KnowledgeIngestionItem,
  KnowledgeRecord,
  KnowledgeScope,
  KnowledgeType,
} from '../domain/knowledgeTypes';

export {
  KNOWLEDGE_DOMAIN_TAG_PREFIX,
  isKnowledgeMetaTag,
  normalizedKnowledgeTagSet,
  uniqueKnowledgeTags,
  visibleKnowledgeUserTags,
  type KnowledgeCategoryId,
  type KnowledgeDomainFilterId,
  type KnowledgeDomainId,
  type KnowledgeFilterId,
} from '../domain/knowledgeTags';
