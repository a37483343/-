import { memo, useEffect, useState } from 'react';
import {
  deleteKnowledge,
  ensureDefaultWorkflowTemplates,
  readProjectKnowledgeVectorIndexStatus,
  saveMemory,
  saveQualityFeedback,
  upsertKnowledge,
  visibleKnowledgeUserTags as visibleUserTags,
  type KnowledgeCategoryId,
  type KnowledgeDomainFilterId,
  type KnowledgeDomainId,
  type KnowledgeFilterId,
  type KnowledgeIngestionCandidate,
  type KnowledgeRecord,
  type KnowledgeScope,
  type KnowledgeType,
  type KnowledgeVectorIndexStatus,
} from '../knowledge/panel/knowledgePanelServices';
import {
  categoryFromRecord,
  categoryOption,
  createEmptyDraft,
  domainFromRecord,
  parseTags,
  tagsWithBusinessMeta,
  type KnowledgeSectionId,
} from '../knowledge/panel/knowledgePanelModel';
import {
  refreshKnowledgePanelVectorIndex,
  syncCanvasGraphKnowledge,
  syncSelectedCanvasNodeToKnowledge,
  vectorIndexToastDetail,
  vectorIndexToastTitle,
  vectorIndexToastTone,
} from '../knowledge/panel/knowledgePanelWorkflows';
import { useApiStore } from '../store/apiStore';
import { useToastStore } from '../store/toastStore';
import type { CanvasEdgeData, CanvasNodeData, CanvasPoint } from '../types';
import { GlassPanel } from './ui/GlassPanel';
import { useCanvasRenderDiagnostics } from '../canvas/hooks/useCanvasRenderDiagnostics';
import {
  KnowledgeAdvancedActions,
  KnowledgeLibraryStatusBar,
  KnowledgePanelHeader,
  KnowledgePanelToolbar,
  KnowledgePrimaryActions,
  KnowledgeVectorStatusBar,
} from './knowledge/KnowledgePanelChrome';
import { KnowledgeEditorSection } from './knowledge/KnowledgeEditorSection';
import { KnowledgeFeedSection } from './knowledge/KnowledgeFeedSection';
import { KnowledgeFeedbackSection } from './knowledge/KnowledgeFeedbackSection';
import { KnowledgeObsidianSection } from './knowledge/KnowledgeObsidianSection';
import { KnowledgeWorkbench } from './knowledge/KnowledgeWorkbench';
import {
  obsidianSourceLabel,
} from './knowledge/knowledgePanelObsidianState';
import { KnowledgeRecordList } from './knowledge/KnowledgeRecordList';
import { useKnowledgePanelPosition } from './knowledge/useKnowledgePanelPosition';
import { useKnowledgeFeedQueue } from './knowledge/useKnowledgeFeedQueue';
import { useKnowledgePanelLibraryActions } from './knowledge/useKnowledgePanelLibraryActions';
import { useKnowledgePanelObsidianSync } from './knowledge/useKnowledgePanelObsidianSync';
import { useKnowledgePanelRecordsView } from './knowledge/useKnowledgePanelRecordsView';

interface KnowledgeBasePanelProps {
  projectId?: string;
  nodeCount: number;
  selectedNode?: CanvasNodeData;
  getCanvasSnapshot: () => { nodes: CanvasNodeData[]; edges: CanvasEdgeData[] };
  initialPosition: CanvasPoint;
  onClose: () => void;
  embedded?: boolean;
}

export const KnowledgeBasePanel = memo(function KnowledgeBasePanel({
  projectId,
  nodeCount,
  selectedNode,
  getCanvasSnapshot,
  initialPosition,
  onClose,
  embedded = false,
}: KnowledgeBasePanelProps) {
  useCanvasRenderDiagnostics('KnowledgeBasePanel', {
    nodeCount,
    selectedNodeId: selectedNode?.id,
  });
  const [version, setVersion] = useState(0);
  const [keyword, setKeyword] = useState('');
  const [tagInput, setTagInput] = useState('');
  const [domainId, setDomainId] = useState<KnowledgeDomainFilterId>('all');
  const [filterId, setFilterId] = useState<KnowledgeFilterId>('all');
  const [editingId, setEditingId] = useState<string | undefined>();
  const [draft, setDraft] = useState(createEmptyDraft);
  const [draftDomainId, setDraftDomainId] = useState<KnowledgeDomainId>('unclassified');
  const [draftCategoryId, setDraftCategoryId] = useState<KnowledgeCategoryId>('project');
  const [feedbackTargetId, setFeedbackTargetId] = useState('');
  const [feedbackNote, setFeedbackNote] = useState('');
  const [feedText, setFeedText] = useState('');
  const [feedTags, setFeedTags] = useState('');
  const [feedDomainId, setFeedDomainId] = useState<KnowledgeDomainId>('unclassified');
  const [feedCategoryId, setFeedCategoryId] = useState<KnowledgeCategoryId>('project');
  const [feedType, setFeedType] = useState<KnowledgeType>('project-context');
  const [feedScope, setFeedScope] = useState<KnowledgeScope>('project');
  const [ingestionCandidates, setIngestionCandidates] = useState<KnowledgeIngestionCandidate[]>([]);
  const [vectorStatus, setVectorStatus] = useState<KnowledgeVectorIndexStatus>();
  const [vectorLoading, setVectorLoading] = useState(false);
  const [activeSection, setActiveSection] = useState<KnowledgeSectionId>('list');
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const {
    panelElementRef,
    panelStyle,
    isDraggingPanel,
    startPanelDrag,
    movePanel,
    stopPanelDrag,
  } = useKnowledgePanelPosition({ projectId, initialPosition });
  const providers = useApiStore((state) => state.providers);
  const activeProviderId = useApiStore((state) => state.activeProviderId);
  const pushToast = useToastStore((state) => state.pushToast);
  const activeProvider = providers.find((provider) => provider.id === activeProviderId) ?? providers[0];
  const {
    obsidianStatus,
    obsidianSyncResult,
    obsidianPreviewResult,
    obsidianSyncHistory,
    obsidianAutoSync,
    obsidianBusy,
    obsidianOptions,
    updateObsidianOptions,
    updateObsidianAutoSync,
    bindObsidianVault,
    previewObsidianVaultSync,
    syncObsidianVault,
    clearObsidianSyncHistory,
  } = useKnowledgePanelObsidianSync({
    projectId,
    activeProvider,
    pushToast,
    onOpenObsidianSection: () => setActiveSection('obsidian'),
    onKnowledgeChanged: bumpVersion,
    refreshVectorIndex,
  });
  const {
    libraryStatus,
    librarySaveResult,
    libraryBusy,
    knowledgeImportInputRef,
    setLibrarySaveResult,
    saveLibrarySnapshot,
    exportKnowledgeJson,
    bindLibraryFolder,
    importKnowledgeJson,
  } = useKnowledgePanelLibraryActions({
    projectId,
    version,
    pushToast,
    onKnowledgeChanged: bumpVersion,
    refreshVectorIndexIfAvailable,
  });

  useEffect(() => {
    function refresh() {
      setVersion((value) => value + 1);
    }
    window.addEventListener('knowledge-base:changed', refresh);
    return () => window.removeEventListener('knowledge-base:changed', refresh);
  }, []);

  useEffect(() => {
    let active = true;
    void readProjectKnowledgeVectorIndexStatus(projectId)
      .then((status) => {
        if (active) {
          setVectorStatus(status);
        }
      })
      .catch((error) => {
        if (active) {
          setVectorStatus({
            enabled: false,
            indexedRecords: 0,
            indexedChunks: 0,
            reindexedRecords: 0,
            error: error instanceof Error ? error.message : 'Unable to read vector index status.',
          });
        }
      });
    return () => {
      active = false;
    };
  }, [projectId, version]);

  const {
    records,
    visibleRecords,
    selectedFeedbackRecord,
    feedbackDisabled,
    latestAgentOutput,
    latestFeedback,
    obsidianRecordCount,
    deletedObsidianRecordCount,
    sectionItems,
    activeSectionItem,
  } = useKnowledgePanelRecordsView({
    projectId,
    version,
    keyword,
    tagInput,
    domainId,
    filterId,
    feedbackTargetId,
    selectedNode,
    ingestionCandidateCount: ingestionCandidates.length,
    feedText,
    obsidianStatus,
    editingId,
    draftTitle: draft.title,
    draftContent: draft.content,
    activeSection,
  });
  const {
    fileImporting,
    fileImportSummary,
    fileDragActive,
    classificationLoading,
    classificationSummary,
    classificationProgress,
    classificationSuggestions,
    duplicateGroups,
    duplicateAuditSummary,
    fileInputRef,
    analyzeFeed,
    importKnowledgeFiles,
    startFileDrag,
    moveFileDrag,
    stopFileDrag,
    dropKnowledgeFiles,
    applyClassificationSuggestion,
    skipClassificationSuggestion,
    classifyVisibleKnowledgeRecords,
    classifyDefaultKnowledgeRecords,
    stopKnowledgeAutoClassification,
    runDuplicateAudit,
    mergeDuplicateGroup,
    keepDuplicateRecord,
    clearDuplicateGroup,
    applyHighConfidenceCandidates,
    applyAllCandidates,
    applyCandidate,
  } = useKnowledgeFeedQueue({
    projectId,
    records,
    visibleRecords,
    activeProvider,
    feedText,
    feedTags,
    feedDomainId,
    feedCategoryId,
    feedType,
    feedScope,
    ingestionCandidates,
    setIngestionCandidates,
    pushToast,
    onOpenFeed: () => setActiveSection('feed'),
    onKnowledgeChanged: bumpVersion,
    onLibrarySaveResult: setLibrarySaveResult,
    refreshVectorIndex,
    refreshVectorIndexIfAvailable,
  });

  function bumpVersion() {
    setVersion((value) => value + 1);
  }

  function resetDraft() {
    setEditingId(undefined);
    setDraft(createEmptyDraft());
    setDraftDomainId('unclassified');
    setDraftCategoryId('project');
  }

  function editRecord(record: KnowledgeRecord) {
    setEditingId(record.id);
    setDraftDomainId(domainFromRecord(record));
    setDraftCategoryId(categoryFromRecord(record));
    setDraft({
      type: record.type,
      scope: record.metadata?.scope ?? 'project',
      title: record.title,
      content: record.content,
      tags: visibleUserTags(record.tags),
      summary: record.summary,
      relatedNodeIds: record.relatedNodeIds,
    });
    setActiveSection('editor');
  }

  function saveDraft() {
    if (!draft.title.trim() || !draft.content.trim()) {
      return;
    }
    const tags = tagsWithBusinessMeta(draft.tags, draftDomainId, draftCategoryId);
    if (draft.type === 'project-memory' || draft.type === 'session-memory') {
      saveMemory(projectId, {
        id: editingId,
        title: draft.title,
        content: draft.content,
        scope: draft.type === 'project-memory' ? 'project' : 'session',
        tags,
        summary: draft.summary,
        relatedNodeIds: draft.relatedNodeIds,
      });
    } else {
      upsertKnowledge({
        id: editingId,
        type: draft.type,
        title: draft.title,
        content: draft.content,
        tags,
        summary: draft.summary,
        relatedNodeIds: draft.relatedNodeIds,
        metadata: {
          source: 'manual',
          scope: draft.scope,
          modality: draft.type === 'asset-info' ? 'mixed' : 'text',
        },
      }, projectId);
    }
    resetDraft();
    bumpVersion();
  }

  function syncSelectedNode() {
    if (syncSelectedCanvasNodeToKnowledge(projectId, selectedNode)) {
      bumpVersion();
    }
  }

  function syncAllNodes() {
    const { nodes, edges } = getCanvasSnapshot();
    syncCanvasGraphKnowledge(projectId, nodes, edges);
    bumpVersion();
  }

  async function refreshVectorIndex() {
    if (!activeProvider) {
      return undefined;
    }

    setVectorLoading(true);
    try {
      const status = await refreshKnowledgePanelVectorIndex(projectId, activeProvider);
      setVectorStatus(status);
      return status;
    } finally {
      setVectorLoading(false);
    }
  }

  function refreshVectorIndexIfAvailable() {
    if (activeProvider) {
      void refreshVectorIndex();
    }
  }

  function selectFeedCategory(categoryId: KnowledgeCategoryId) {
    setFeedCategoryId(categoryId);
    setFeedType(categoryOption(categoryId).defaultType);
  }

  function feedSelectedNode() {
    if (!selectedNode) {
      return;
    }
    setActiveSection('feed');
    setFeedCategoryId(selectedNode.assetId ? 'visual-asset' : selectedNode.type === 'prompt' ? 'prompt-workflow' : 'project');
    setFeedType(selectedNode.assetId ? 'asset-info' : selectedNode.type === 'prompt' ? 'prompt-template' : 'canvas-node');
    setFeedTags(['canvas-node', selectedNode.type].join(', '));
    setFeedText([
      `标题：${selectedNode.title}`,
      [selectedNode.prompt, selectedNode.textOutput].filter(Boolean).join('\n\n'),
    ].filter(Boolean).join('\n'));
  }

  function feedCanvasNodes() {
    const { nodes } = getCanvasSnapshot();
    setActiveSection('feed');
    setFeedCategoryId('project');
    setFeedType('canvas-node');
    setFeedTags('canvas-node, canvas-import');
    setFeedText(nodes.map((node) => [
      `标题：${node.title}`,
      `节点 ID：${node.id}`,
      `节点类型：${node.type}`,
      [node.prompt, node.textOutput].filter(Boolean).join('\n\n'),
    ].filter(Boolean).join('\n')).join('\n\n---\n\n'));
  }

  function feedLatestAgentOutput() {
    const record = selectedFeedbackRecord?.type === 'agent-output' ? selectedFeedbackRecord : latestAgentOutput;
    if (!record) {
      return;
    }
    setActiveSection('feed');
    setFeedCategoryId('output-feedback');
    setFeedType('agent-output');
    setFeedTags(['agent-output', 'case', ...record.tags].join(', '));
    setFeedText(`标题：${record.title}\n${record.content}`);
  }

  function feedLatestFeedback() {
    if (!latestFeedback) {
      return;
    }
    setActiveSection('feed');
    setFeedCategoryId('output-feedback');
    setFeedType(latestFeedback.metadata?.rating === 'negative' ? 'quality-feedback' : 'agent-output');
    setFeedTags(latestFeedback.metadata?.rating === 'negative' ? 'avoid-rule, feedback, negative' : 'accepted-case, feedback');
    setFeedText(`标题：${latestFeedback.title}\n${latestFeedback.content}`);
  }

  function importTemplates() {
    ensureDefaultWorkflowTemplates(projectId);
    bumpVersion();
  }

  async function rebuildVectorIndex() {
    const status = await refreshVectorIndex();
    if (!status) {
      return;
    }
    pushToast({
      tone: vectorIndexToastTone(status),
      title: vectorIndexToastTitle(status),
      detail: vectorIndexToastDetail(status),
    });
  }

  function seedFromSelectedNode() {
    if (!selectedNode) {
      return;
    }
    setActiveSection('editor');
    setDraftDomainId('unclassified');
    setDraftCategoryId(selectedNode.assetId ? 'visual-asset' : selectedNode.type === 'prompt' ? 'prompt-workflow' : 'project');
    setDraft({
      type: selectedNode.assetId ? 'asset-info' : selectedNode.type === 'prompt' ? 'prompt-template' : 'canvas-node',
      scope: 'project',
      title: selectedNode.title,
      content: [selectedNode.prompt, selectedNode.textOutput].filter(Boolean).join('\n\n'),
      tags: ['canvas-node', selectedNode.type],
      summary: selectedNode.prompt?.slice(0, 160) ?? '',
      relatedNodeIds: [selectedNode.id],
    });
  }

  function saveFeedback(rating: 'positive' | 'negative' | 'neutral') {
    if (feedbackDisabled) {
      return;
    }
    saveQualityFeedback({
      projectId,
      targetKnowledgeId: selectedFeedbackRecord?.id,
      targetNodeId: selectedNode?.id,
      task: selectedFeedbackRecord?.metadata?.sourceTask ?? selectedNode?.prompt ?? selectedFeedbackRecord?.title ?? 'Manual feedback',
      result: selectedFeedbackRecord?.content ?? selectedNode?.textOutput ?? selectedNode?.prompt ?? '',
      rating,
      note: feedbackNote,
    });
    setFeedbackNote('');
    bumpVersion();
  }

  return (
    <GlassPanel
      ref={panelElementRef}
      className={`knowledge-panel canvas-float ${embedded ? 'is-embedded' : ''} ${isDraggingPanel ? 'is-dragging' : ''}`}
      data-testid="knowledge-panel"
      data-canvas-surface="knowledge-panel"
      data-dragging-panel={isDraggingPanel ? 'true' : undefined}
      style={embedded ? undefined : panelStyle}
      onPointerDown={(event) => event.stopPropagation()}
      onWheel={(event) => event.stopPropagation()}
    >
      <input
        ref={knowledgeImportInputRef}
        className="knowledge-hidden-input"
        type="file"
        accept=".json,application/json"
        onChange={(event) => void importKnowledgeJson(event)}
      />

      <KnowledgePanelHeader
        recordCount={records.length}
        nodeCount={nodeCount}
        onClose={onClose}
        onPointerDown={embedded ? undefined : startPanelDrag}
        onPointerMove={embedded ? undefined : movePanel}
        onPointerUp={embedded ? undefined : stopPanelDrag}
        onPointerCancel={embedded ? undefined : stopPanelDrag}
      />

      <KnowledgePanelToolbar
        keyword={keyword}
        tagInput={tagInput}
        domainId={domainId}
        filterId={filterId}
        onKeywordChange={setKeyword}
        onTagInputChange={setTagInput}
        onDomainIdChange={setDomainId}
        onFilterIdChange={setFilterId}
      />

      <KnowledgePrimaryActions
        advancedOpen={advancedOpen}
        hasSelectedNode={Boolean(selectedNode)}
        onOpenFeed={() => setActiveSection('feed')}
        onOpenList={() => setActiveSection('list')}
        onSeedSelectedNode={seedFromSelectedNode}
        onToggleAdvanced={() => setAdvancedOpen((value) => !value)}
      />

      <KnowledgeLibraryStatusBar
        libraryStatus={libraryStatus}
        librarySaveResult={librarySaveResult}
        libraryBusy={libraryBusy}
        onBindFolder={() => void bindLibraryFolder()}
        onExportJson={exportKnowledgeJson}
        onImportJson={() => knowledgeImportInputRef.current?.click()}
        onSaveSnapshot={() => void saveLibrarySnapshot('manual')}
      />

      <KnowledgeAdvancedActions
        visible={advancedOpen}
        nodeCount={nodeCount}
        recordCount={records.length}
        hasSelectedNode={Boolean(selectedNode)}
        canFeedLatestAgentOutput={Boolean(latestAgentOutput || selectedFeedbackRecord?.type === 'agent-output')}
        hasLatestFeedback={Boolean(latestFeedback)}
        onSyncSelectedNode={syncSelectedNode}
        onSyncAllNodes={syncAllNodes}
        onFeedCanvasNodes={feedCanvasNodes}
        onRunDuplicateAudit={runDuplicateAudit}
        onImportTemplates={importTemplates}
        onFeedLatestAgentOutput={feedLatestAgentOutput}
        onFeedLatestFeedback={feedLatestFeedback}
        onOpenFeedback={() => setActiveSection('feedback')}
      />

      <KnowledgeVectorStatusBar
        vectorStatus={vectorStatus}
        vectorLoading={vectorLoading}
        hasActiveProvider={Boolean(activeProvider)}
        onRebuildVectorIndex={() => void rebuildVectorIndex()}
      />

      <KnowledgeWorkbench
        sectionItems={sectionItems}
        activeSection={activeSection}
        activeSectionItem={activeSectionItem}
        onSectionChange={setActiveSection}
      >
          {activeSection === 'feed' ? (
            <KnowledgeFeedSection
              feedDomainId={feedDomainId}
              feedCategoryId={feedCategoryId}
              feedScope={feedScope}
              feedText={feedText}
              feedTags={feedTags}
              fileDragActive={fileDragActive}
              fileImporting={fileImporting}
              fileImportSummary={fileImportSummary}
              selectedNode={selectedNode}
              recordCount={records.length}
              classificationLoading={classificationLoading}
              classificationSummary={classificationSummary}
              classificationProgress={classificationProgress}
              classificationSuggestions={classificationSuggestions}
              duplicateAuditSummary={duplicateAuditSummary}
              duplicateGroups={duplicateGroups}
              ingestionCandidates={ingestionCandidates}
              fileInputRef={fileInputRef}
              setFeedDomainId={setFeedDomainId}
              selectFeedCategory={selectFeedCategory}
              setFeedScope={setFeedScope}
              setFeedText={setFeedText}
              setFeedTags={setFeedTags}
              startFileDrag={startFileDrag}
              moveFileDrag={moveFileDrag}
              stopFileDrag={stopFileDrag}
              dropKnowledgeFiles={dropKnowledgeFiles}
              importKnowledgeFiles={importKnowledgeFiles}
              analyzeFeed={analyzeFeed}
              feedSelectedNode={feedSelectedNode}
              classifyVisibleKnowledgeRecords={classifyVisibleKnowledgeRecords}
              classifyDefaultKnowledgeRecords={classifyDefaultKnowledgeRecords}
              stopKnowledgeAutoClassification={stopKnowledgeAutoClassification}
              applyClassificationSuggestion={applyClassificationSuggestion}
              skipClassificationSuggestion={skipClassificationSuggestion}
              runDuplicateAudit={runDuplicateAudit}
              mergeDuplicateGroup={mergeDuplicateGroup}
              keepDuplicateRecord={keepDuplicateRecord}
              clearDuplicateGroup={clearDuplicateGroup}
              applyHighConfidenceCandidates={applyHighConfidenceCandidates}
              applyAllCandidates={applyAllCandidates}
              applyCandidate={applyCandidate}
            />
          ) : null}

          {activeSection === 'obsidian' ? (
            <KnowledgeObsidianSection
              obsidianStatus={obsidianStatus}
              obsidianBusy={obsidianBusy}
              obsidianRecordCount={obsidianRecordCount}
              deletedObsidianRecordCount={deletedObsidianRecordCount}
              obsidianAutoSync={obsidianAutoSync}
              obsidianOptions={obsidianOptions}
              obsidianPreviewResult={obsidianPreviewResult}
              obsidianSyncResult={obsidianSyncResult}
              obsidianSyncHistory={obsidianSyncHistory}
              onBindVault={bindObsidianVault}
              onUpdateAutoSync={updateObsidianAutoSync}
              onUpdateOptions={updateObsidianOptions}
              onPreviewSync={previewObsidianVaultSync}
              onSyncVault={syncObsidianVault}
              onOpenList={() => {
                setFilterId('all');
                setActiveSection('list');
              }}
              onClearHistory={clearObsidianSyncHistory}
            />
          ) : null}

          {activeSection === 'editor' ? (
            <KnowledgeEditorSection
              draft={draft}
              draftDomainId={draftDomainId}
              draftCategoryId={draftCategoryId}
              editingId={editingId}
              setDraft={setDraft}
              setDraftDomainId={setDraftDomainId}
              setDraftCategoryId={setDraftCategoryId}
              saveDraft={saveDraft}
              resetDraft={resetDraft}
            />
          ) : null}

          {activeSection === 'feedback' ? (
            <KnowledgeFeedbackSection
              records={records}
              feedbackTargetId={feedbackTargetId}
              feedbackNote={feedbackNote}
              feedbackDisabled={feedbackDisabled}
              setFeedbackTargetId={setFeedbackTargetId}
              setFeedbackNote={setFeedbackNote}
              saveFeedback={saveFeedback}
            />
          ) : null}

          {activeSection === 'list' ? (
            <KnowledgeRecordList
              records={visibleRecords}
              sourceLabelForRecord={obsidianSourceLabel}
              onEditRecord={editRecord}
              onDeleteRecord={(record) => {
                deleteKnowledge(record.id, projectId);
                bumpVersion();
              }}
            />
          ) : null}
      </KnowledgeWorkbench>
    </GlassPanel>
  );
});
