import { BrainCircuit, FileText, RefreshCw, Search, Upload } from 'lucide-react';
import type { ChangeEvent, DragEvent, RefObject } from 'react';
import type {
  KnowledgeCategoryId,
  KnowledgeClassificationSuggestion,
  KnowledgeDomainId,
  KnowledgeDuplicateGroup,
  KnowledgeIngestionCandidate,
  KnowledgeIngestionDecision,
  KnowledgeScope,
} from '../../knowledge/panel/knowledgePanelServices';
import {
  knowledgeCategoryOptions,
  knowledgeDomainAssignOptions,
} from '../../knowledge/panel/knowledgePanelModel';
import type { KnowledgeClassificationProgress } from '../../knowledge/panel/knowledgePanelClassificationWorkflow';
import type { CanvasNodeData } from '../../types';
import { GlassButton } from '../ui/GlassButton';
import { KnowledgeClassificationPanel } from './KnowledgeClassificationPanel';
import { KnowledgeDuplicatePanel } from './KnowledgeDuplicatePanel';
import { KnowledgeIngestionQueue } from './KnowledgeIngestionQueue';

interface KnowledgeFeedSectionProps {
  feedDomainId: KnowledgeDomainId;
  feedCategoryId: KnowledgeCategoryId;
  feedScope: KnowledgeScope;
  feedText: string;
  feedTags: string;
  fileDragActive: boolean;
  fileImporting: boolean;
  fileImportSummary: string;
  selectedNode?: CanvasNodeData;
  recordCount: number;
  classificationLoading: boolean;
  classificationSummary: string;
  classificationProgress?: KnowledgeClassificationProgress;
  classificationSuggestions: KnowledgeClassificationSuggestion[];
  duplicateAuditSummary: string;
  duplicateGroups: KnowledgeDuplicateGroup[];
  ingestionCandidates: KnowledgeIngestionCandidate[];
  fileInputRef: RefObject<HTMLInputElement | null>;
  setFeedDomainId: (value: KnowledgeDomainId) => void;
  selectFeedCategory: (value: KnowledgeCategoryId) => void;
  setFeedScope: (value: KnowledgeScope) => void;
  setFeedText: (value: string) => void;
  setFeedTags: (value: string) => void;
  startFileDrag: (event: DragEvent<HTMLElement>) => void;
  moveFileDrag: (event: DragEvent<HTMLElement>) => void;
  stopFileDrag: (event: DragEvent<HTMLElement>) => void;
  dropKnowledgeFiles: (event: DragEvent<HTMLElement>) => void;
  importKnowledgeFiles: (event: ChangeEvent<HTMLInputElement>) => void | Promise<void>;
  analyzeFeed: (autoApply?: boolean) => void;
  feedSelectedNode: () => void;
  classifyVisibleKnowledgeRecords: () => void;
  classifyDefaultKnowledgeRecords: () => void;
  stopKnowledgeAutoClassification: () => void;
  applyClassificationSuggestion: (suggestion: KnowledgeClassificationSuggestion) => void;
  skipClassificationSuggestion: (suggestion: KnowledgeClassificationSuggestion) => void;
  runDuplicateAudit: () => void;
  mergeDuplicateGroup: (group: KnowledgeDuplicateGroup, targetId?: string) => void;
  keepDuplicateRecord: (group: KnowledgeDuplicateGroup, record: KnowledgeDuplicateGroup['records'][number] | undefined, label: string) => void;
  clearDuplicateGroup: (groupId: string) => void;
  applyHighConfidenceCandidates: () => void;
  applyAllCandidates: () => void;
  applyCandidate: (candidate: KnowledgeIngestionCandidate, decision?: KnowledgeIngestionDecision) => void;
}

export function KnowledgeFeedSection({
  feedDomainId,
  feedCategoryId,
  feedScope,
  feedText,
  feedTags,
  fileDragActive,
  fileImporting,
  fileImportSummary,
  selectedNode,
  recordCount,
  classificationLoading,
  classificationSummary,
  classificationProgress,
  classificationSuggestions,
  duplicateAuditSummary,
  duplicateGroups,
  ingestionCandidates,
  fileInputRef,
  setFeedDomainId,
  selectFeedCategory,
  setFeedScope,
  setFeedText,
  setFeedTags,
  startFileDrag,
  moveFileDrag,
  stopFileDrag,
  dropKnowledgeFiles,
  importKnowledgeFiles,
  analyzeFeed,
  feedSelectedNode,
  classifyVisibleKnowledgeRecords,
  classifyDefaultKnowledgeRecords,
  stopKnowledgeAutoClassification,
  applyClassificationSuggestion,
  skipClassificationSuggestion,
  runDuplicateAudit,
  mergeDuplicateGroup,
  keepDuplicateRecord,
  clearDuplicateGroup,
  applyHighConfidenceCandidates,
  applyAllCandidates,
  applyCandidate,
}: KnowledgeFeedSectionProps) {
  return (
            <div className="knowledge-module-scroll knowledge-ingestion-box">
              <div className="knowledge-editor-row is-three">
                <select value={feedDomainId} onChange={(event) => setFeedDomainId(event.target.value as KnowledgeDomainId)}>
                  {knowledgeDomainAssignOptions.map((item) => (
                    <option key={item.value} value={item.value}>{item.label}</option>
                  ))}
                </select>
                <select value={feedCategoryId} onChange={(event) => selectFeedCategory(event.target.value as KnowledgeCategoryId)}>
                  {knowledgeCategoryOptions.map((item) => (
                    <option key={item.value} value={item.value}>{item.label}</option>
                  ))}
                </select>
                <select value={feedScope} onChange={(event) => setFeedScope(event.target.value as KnowledgeScope)}>
                  <option value="project">项目长期</option>
                  <option value="session">会话短期</option>
                </select>
              </div>
              <div
                className={`knowledge-file-upload ${fileDragActive ? 'is-dragging' : ''}`}
                onDragEnter={startFileDrag}
                onDragOver={moveFileDrag}
                onDragLeave={stopFileDrag}
                onDrop={dropKnowledgeFiles}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept=".txt,.md,.markdown,.json,.csv,text/plain,text/markdown,application/json,text/csv"
                  onChange={(event) => void importKnowledgeFiles(event)}
                />
                <div>
                  <FileText size={15} />
                  <span>
                    <strong>上传资料</strong>
                    <small>{fileImportSummary || (fileDragActive ? '松开即可批量上传这些资料。' : '支持拖拽多个 txt / md / json / csv，上传后自动入库；Embedding 可用时会自动更新向量索引。')}</small>
                  </span>
                </div>
                <GlassButton
                  className="compact-button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={fileImporting}
                >
                  <Upload size={14} /> {fileImporting ? '上传中' : '选择文件'}
                </GlassButton>
              </div>
              <textarea
                value={feedText}
                placeholder="每天把新设定、角色、分镜规则、Prompt、素材说明或 Agent 输出粘贴到这里。多段内容可用空行或 --- 分隔。"
                onChange={(event) => setFeedText(event.target.value)}
              />
              <input value={feedTags} placeholder="默认标签，逗号分隔" onChange={(event) => setFeedTags(event.target.value)} />
              <div className="knowledge-feed-actions">
                <GlassButton className="compact-button" variant="primary" onClick={() => analyzeFeed(false)} disabled={!feedText.trim()}>
                  <Search size={14} /> 分析投喂内容
                </GlassButton>
                <GlassButton className="compact-button" onClick={() => analyzeFeed(true)} disabled={!feedText.trim()}>
                  <RefreshCw size={14} /> 自动应用高置信度
                </GlassButton>
                <GlassButton className="compact-button" onClick={feedSelectedNode} disabled={!selectedNode}>
                  从选中节点投喂
                </GlassButton>
              </div>

              <div className="knowledge-feed-actions">
                <GlassButton className="compact-button" data-testid="knowledge-panel-classify-visible" onClick={classifyVisibleKnowledgeRecords} disabled={classificationLoading || !recordCount}>
                  <BrainCircuit size={14} /> {classificationLoading ? 'AI 分类中' : 'AI 自动分类'}
                </GlassButton>
                <GlassButton className="compact-button" data-testid="knowledge-panel-classify-default" onClick={classifyDefaultKnowledgeRecords} disabled={classificationLoading || !recordCount}>
                  整理默认分类资料
                </GlassButton>
                {classificationLoading ? (
                  <GlassButton className="compact-button" onClick={stopKnowledgeAutoClassification}>
                    停止分类
                  </GlassButton>
                ) : null}
              </div>

              <KnowledgeClassificationPanel
                loading={classificationLoading}
                summary={classificationSummary}
                progress={classificationProgress}
                suggestions={classificationSuggestions}
                onApplySuggestion={applyClassificationSuggestion}
                onSkipSuggestion={skipClassificationSuggestion}
              />

              <KnowledgeDuplicatePanel
                auditSummary={duplicateAuditSummary}
                groups={duplicateGroups}
                onRunAudit={runDuplicateAudit}
                onMergeGroup={mergeDuplicateGroup}
                onKeepRecord={keepDuplicateRecord}
                onClearGroup={clearDuplicateGroup}
              />

              <KnowledgeIngestionQueue
                candidates={ingestionCandidates}
                onApplyHighConfidence={applyHighConfidenceCandidates}
                onApplyAll={applyAllCandidates}
                onApplyCandidate={applyCandidate}
              />
            </div>
  );
}
