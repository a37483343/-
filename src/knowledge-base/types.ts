import type { CanvasAgentKnowledgeScope, CanvasEdgeData, CanvasNodeData } from '../types';

export type KnowledgeType =
  | 'project-context'
  | 'project-memory'
  | 'session-memory'
  | 'role'
  | 'storyboard-rule'
  | 'prompt-template'
  | 'workflow-template'
  | 'asset-info'
  | 'canvas-node'
  | 'agent-output'
  | 'quality-feedback'
  | 'custom';

export type KnowledgeScope = 'project' | 'session';

export type KnowledgeModality = 'text' | 'image' | 'audio' | 'video' | 'mixed';

export type KnowledgeVisualRole =
  | 'product-fact'
  | 'brand-rule'
  | 'visual-style'
  | 'prompt-template'
  | 'avoid-rule'
  | 'example-case';

export type AgentTaskType =
  | 'storyboard'
  | 'music-prompt'
  | 'video-prompt'
  | 'summarize-node'
  | 'create-node'
  | 'connect-node'
  | 'custom';

export interface KnowledgeMetadata {
  source?: 'manual' | 'canvas-sync' | 'agent' | 'workflow-template' | 'feedback' | 'ingestion' | 'obsidian';
  scope?: KnowledgeScope;
  modality?: KnowledgeModality;
  taskType?: AgentTaskType;
  rating?: 'positive' | 'negative' | 'neutral';
  feedbackNote?: string;
  sourceTask?: string;
  sourceKnowledgeIds?: string[];
  fingerprint?: string;
  sourceHash?: string;
  aliases?: string[];
  productNames?: string[];
  productCategories?: string[];
  visualRoles?: KnowledgeVisualRole[];
  usageContexts?: string[];
  ingestCount?: number;
  lastIngestedAt?: string;
  mergedFromIds?: string[];
  vaultId?: string;
  vaultName?: string;
  sourcePath?: string;
  fileName?: string;
  fileMtime?: number;
  fileSize?: number;
  headingPath?: string[];
  blockIndex?: number;
  obsidianTags?: string[];
  wikilinks?: string[];
  obsidianDeleted?: boolean;
  deletedAt?: string;
}

export interface KnowledgeRecord {
  id: string;
  type: KnowledgeType;
  title: string;
  content: string;
  tags: string[];
  summary: string;
  relatedNodeIds: string[];
  createdAt: string;
  updatedAt: string;
  metadata?: KnowledgeMetadata;
}

export interface KnowledgeBaseState {
  records: KnowledgeRecord[];
  version: 1;
}

export interface KnowledgeSearchQuery {
  projectId?: string;
  keyword?: string;
  tags?: string[];
  type?: KnowledgeType | 'all';
  relatedNodeIds?: string[];
  scope?: KnowledgeScope | 'all';
  taskType?: AgentTaskType | 'all';
  limit?: number;
}

export interface AgentContextBudgetConfig {
  modelContextTokens: number;
  reservedOutputTokens: number;
  systemTokens: number;
  safetyMarginTokens: number;
  maxSources: number;
  maxTokensPerSource: number;
  userTaskTokens: number;
  workflowTemplateTokens: number;
  canvasTokens: number;
  knowledgeTokens: number;
  executionContractTokens: number;
}

export interface AgentContextBudgetSectionUsage {
  name: string;
  tokens: number;
  budget: number;
  truncated: boolean;
}

export interface AgentContextBudgetUsage {
  inputBudgetTokens: number;
  totalTokens: number;
  reservedOutputTokens: number;
  sections: AgentContextBudgetSectionUsage[];
  truncated: boolean;
}

export interface KnowledgeSearchResult {
  record: KnowledgeRecord;
  score: number;
  matchedFields: string[];
}

export type AgentContextRetrievalMode =
  | 'vector'
  | 'keyword'
  | 'hybrid'
  | 'memory'
  | 'template'
  | 'recent'
  | 'feedback'
  | 'unknown';

export interface AgentContextBuildInput {
  projectId?: string;
  currentNode?: CanvasNodeData;
  nodes: CanvasNodeData[];
  edges: CanvasEdgeData[];
  userInput: string;
  taskType?: AgentTaskType;
  limit?: number;
  knowledgeEnabled?: boolean;
  knowledgeScope?: CanvasAgentKnowledgeScope;
  knowledgeLimit?: number;
  knowledgeShowSources?: boolean;
  budget?: Partial<AgentContextBudgetConfig>;
  toolContract?: string;
}

export interface AgentContextSource {
  id: string;
  title: string;
  type: KnowledgeType;
  score: number;
  retrievalMode: AgentContextRetrievalMode;
  tokens?: number;
  matchedFields?: string[];
}

export interface AgentContextBuildResult {
  contextText: string;
  sources: AgentContextSource[];
  connectedNodeIds: string[];
  budget: AgentContextBudgetUsage;
}

export interface PromptTemplateInput {
  id?: string;
  title: string;
  content: string;
  tags?: string[];
  summary?: string;
  relatedNodeIds?: string[];
}

export interface WorkflowTemplate {
  id: string;
  title: string;
  description: string;
  taskType: AgentTaskType;
  taskPrompt: string;
  tags: string[];
  requiredNodeTypes: string[];
}

export interface QualityFeedbackInput {
  projectId?: string;
  targetKnowledgeId?: string;
  targetNodeId?: string;
  task: string;
  result: string;
  rating: 'positive' | 'negative' | 'neutral';
  note?: string;
}

export type KnowledgeIngestionDecision = 'create' | 'merge' | 'update' | 'skip' | 'needs-review';

export interface KnowledgeIngestionItem {
  title?: string;
  content: string;
  type?: KnowledgeType;
  tags?: string[];
  summary?: string;
  relatedNodeIds?: string[];
  scope?: KnowledgeScope;
  source?: KnowledgeMetadata['source'];
}

export interface KnowledgeDuplicateMatch {
  record: KnowledgeRecord;
  score: number;
  reasons: string[];
}

export interface KnowledgeDuplicateGroup {
  id: string;
  records: KnowledgeRecord[];
  matches: KnowledgeDuplicateMatch[];
  bestScore: number;
  reason: string;
}

export interface KnowledgeIngestionCandidate {
  id: string;
  input: KnowledgeIngestionItem;
  normalized: KnowledgeRecord;
  decision: KnowledgeIngestionDecision;
  confidence: number;
  reason: string;
  matches: KnowledgeDuplicateMatch[];
}

export interface KnowledgeIngestionOptions {
  defaultType?: KnowledgeType;
  defaultTags?: string[];
  defaultScope?: KnowledgeScope;
  source?: KnowledgeMetadata['source'];
  autoApply?: boolean;
}
