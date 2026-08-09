import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import { AI_ASSISTANT_COLLAPSED_KEY } from '../../components/AIAssistantSidebar';
import { readStorage } from '../../utils/storage';
import type { CanvasClipboard } from '../features/clipboard/canvasClipboard';
import { useWorkflowCanvasApiSettingsDismiss } from './useWorkflowCanvasApiSettingsDismiss';
import { useWorkflowCanvasFloatingState } from './useWorkflowCanvasFloatingState';
import { useWorkflowCanvasPreferences } from './useWorkflowCanvasPreferences';
import { useWorkflowCanvasProjectContext } from './useWorkflowCanvasProjectContext';
import { useWorkflowCanvasSystemAnnouncements } from './useWorkflowCanvasSystemAnnouncements';

export interface WorkflowCanvasPanelRequest {
  kind: 'knowledge' | 'settings';
  nonce: number;
}

interface WorkflowCanvasWorkspaceControllerOptions {
  panelRequest?: WorkflowCanvasPanelRequest;
  canvasClipboardRef: MutableRefObject<CanvasClipboard | null>;
  pendingReferenceRerunNodeIdsRef: MutableRefObject<Set<string>>;
}

export function useWorkflowCanvasWorkspaceController({
  panelRequest,
  canvasClipboardRef,
  pendingReferenceRerunNodeIdsRef,
}: WorkflowCanvasWorkspaceControllerOptions) {
  const apiSettingsRef = useRef<HTMLDivElement | null>(null);
  const floating = useWorkflowCanvasFloatingState();
  const [aiAssistantCollapsed, setAiAssistantCollapsed] = useState(() => (
    readStorage(AI_ASSISTANT_COLLAPSED_KEY, false)
  ));
  const announcements = useWorkflowCanvasSystemAnnouncements();
  const preferences = useWorkflowCanvasPreferences();
  const project = useWorkflowCanvasProjectContext({
    canvasClipboardRef,
    pendingReferenceRerunNodeIdsRef,
  });

  useEffect(() => {
    if (!panelRequest) {
      return;
    }
    if (panelRequest.kind === 'knowledge') {
      floating.setApiSettingsOpen(false);
      preferences.setKnowledgePanelOpen(true);
      return;
    }
    preferences.setKnowledgePanelOpen(false);
    floating.setApiSettingsOpen(true);
  }, [
    floating.setApiSettingsOpen,
    panelRequest?.kind,
    panelRequest?.nonce,
    preferences.setKnowledgePanelOpen,
  ]);

  useWorkflowCanvasApiSettingsDismiss({
    open: floating.apiSettingsOpen,
    panelRef: apiSettingsRef,
    onClose: () => floating.setApiSettingsOpen(false),
  });

  return {
    apiSettingsRef,
    floating,
    assistant: {
      aiAssistantCollapsed,
      setAiAssistantCollapsed,
    },
    announcements,
    preferences,
    project,
  };
}
