import { useEffect, type MutableRefObject } from 'react';
import { useAgentEngineStore, type CodexPanelMessage } from '../../store/agentEngineStore';
import { useWorkflowStore } from '../../store/workflowStore';
import { selectWorkflowCurrentProjectId } from '../../store/workflow/workflowSelectors';
import { releaseCanvasAssetPreviewUrls } from '../../stores/canvasAssetStore';
import type { CanvasClipboard } from '../features/clipboard/canvasClipboard';
import { useWorkflowCanvasKnowledgeStatus } from './useWorkflowCanvasKnowledgeStatus';

const EMPTY_CODEX_MESSAGES: CodexPanelMessage[] = [];

interface WorkflowCanvasProjectContextOptions {
  canvasClipboardRef: MutableRefObject<CanvasClipboard | null>;
  pendingReferenceRerunNodeIdsRef: MutableRefObject<Set<string>>;
}

export function useWorkflowCanvasProjectContext({
  canvasClipboardRef,
  pendingReferenceRerunNodeIdsRef,
}: WorkflowCanvasProjectContextOptions) {
  const currentProjectId = useWorkflowStore(selectWorkflowCurrentProjectId);
  const {
    knowledgeRecordCount,
    knowledgeVectorStatus,
  } = useWorkflowCanvasKnowledgeStatus(currentProjectId);
  const codexMessages = useAgentEngineStore((state) => (
    currentProjectId ? state.messagesByProject[currentProjectId] ?? EMPTY_CODEX_MESSAGES : EMPTY_CODEX_MESSAGES
  ));
  const updateCodexMessage = useAgentEngineStore((state) => state.updateCodexMessage);

  useEffect(() => {
    pendingReferenceRerunNodeIdsRef.current.clear();
  }, [currentProjectId, pendingReferenceRerunNodeIdsRef]);

  useEffect(() => {
    canvasClipboardRef.current = null;
    return () => {
      releaseCanvasAssetPreviewUrls();
    };
  }, [canvasClipboardRef, currentProjectId]);

  return {
    currentProjectId,
    knowledgeRecordCount,
    knowledgeVectorStatus,
    codexMessages,
    updateCodexMessage,
  };
}
