import { useMemo } from 'react';
import type { WorkflowCanvasRootViewProps } from './WorkflowCanvasRootView';
import type { RootViewTopbarParams } from './workflowCanvasRootViewPropTypes';
import type { WorkflowCanvasStableActions } from '../../canvas/workflow/useWorkflowCanvasStableActions';

export function useWorkflowCanvasTopbarProps({
  canvasPrefs,
  knowledgePanelOpen,
  nodes,
  projectName,
  canvasName,
  onOpenCanvasWorkspace,
  renderableCanvasEdges,
  seenAnnouncementVersion,
  systemAnnouncement,
  themeMode,
  setAiAssistantCollapsed,
}: RootViewTopbarParams, stableActions: WorkflowCanvasStableActions): WorkflowCanvasRootViewProps['topbarProps'] {
  return useMemo(() => ({
    projectName,
    canvasName,
    onOpenCanvasWorkspace,
    nodeCount: nodes.length,
    edgeCount: renderableCanvasEdges.length,
    showMinimap: canvasPrefs.showMinimap,
    knowledgePanelOpen,
    hasUnreadAnnouncement: seenAnnouncementVersion !== systemAnnouncement.version,
    themeMode,
    compactTopbar: canvasPrefs.compactTopbar,
    onRun: stableActions.stableRunSelectedNode,
    onStop: stableActions.stableStopRunningNodes,
    onImport: stableActions.stableOpenCanvasImport,
    onCleanup: stableActions.stableOpenCleanupDialog,
    onClear: stableActions.stableClearCanvas,
    onToggleMinimap: stableActions.stableToggleMinimap,
    onToggleKnowledge: stableActions.stableToggleKnowledgePanel,
    onOpenAnnouncements: stableActions.stableOpenSystemAnnouncement,
    onToggleTheme: stableActions.stableToggleThemeMode,
    onToggleLogs: stableActions.stableToggleLogs,
    onToggleTopbarCompact: stableActions.stableToggleTopbarCompact,
    onOpenCodexAssistant: () => setAiAssistantCollapsed(false),
  }), [
    canvasPrefs.compactTopbar,
    canvasPrefs.showMinimap,
    knowledgePanelOpen,
    nodes.length,
    canvasName,
    onOpenCanvasWorkspace,
    projectName,
    renderableCanvasEdges.length,
    seenAnnouncementVersion,
    setAiAssistantCollapsed,
    stableActions,
    systemAnnouncement.version,
    themeMode,
  ]);
}
