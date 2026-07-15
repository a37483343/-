import { useMemo } from 'react';
import type { WorkflowCanvasRootViewProps } from './WorkflowCanvasRootView';
import type { RootViewTopbarParams } from './workflowCanvasRootViewPropTypes';
import type { WorkflowCanvasStableActions } from '../../canvas/workflow/useWorkflowCanvasStableActions';

export function useWorkflowCanvasTopbarProps({
  canvasPrefs,
  knowledgePanelOpen,
  nodes,
  projectName,
  renderableCanvasEdges,
  seenAnnouncementVersion,
  systemAnnouncement,
  themeMode,
}: RootViewTopbarParams, stableActions: WorkflowCanvasStableActions): WorkflowCanvasRootViewProps['topbarProps'] {
  return useMemo(() => ({
    projectName,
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
  }), [
    canvasPrefs.compactTopbar,
    canvasPrefs.showMinimap,
    knowledgePanelOpen,
    nodes.length,
    projectName,
    renderableCanvasEdges.length,
    seenAnnouncementVersion,
    stableActions,
    systemAnnouncement.version,
    themeMode,
  ]);
}
