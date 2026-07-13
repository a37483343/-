import { useMemo } from 'react';
import type { WorkflowCanvasRootViewProps } from './WorkflowCanvasRootView';
import type { RootViewTopbarParams } from './workflowCanvasRootViewPropTypes';
import type { WorkflowCanvasStableActions } from '../../canvas/workflow/useWorkflowCanvasStableActions';

export function useWorkflowCanvasTopbarProps({
  apiSettingsOpen,
  canvasPrefs,
  currentProjectId,
  knowledgePanelOpen,
  nodes,
  renderableCanvasEdges,
  seenAnnouncementVersion,
  systemAnnouncement,
  themeMode,
}: RootViewTopbarParams, stableActions: WorkflowCanvasStableActions): WorkflowCanvasRootViewProps['topbarProps'] {
  return useMemo(() => ({
    projectId: currentProjectId ?? 'default',
    nodeCount: nodes.length,
    edgeCount: renderableCanvasEdges.length,
    showMinimap: canvasPrefs.showMinimap,
    knowledgePanelOpen,
    hasUnreadAnnouncement: seenAnnouncementVersion !== systemAnnouncement.version,
    themeMode,
    compactTopbar: canvasPrefs.compactTopbar,
    apiSettingsOpen,
    onToggleApiSettings: stableActions.stableToggleApiSettings,
    onAddPrompt: stableActions.stableAddPromptNode,
    onAddEcommercePoster: stableActions.stableAddEcommercePosterNode,
    onAddDirector: stableActions.stableAddDirectorNode,
    onAddVideoReferenceTemplate: stableActions.stableAddVideoReferenceTemplate,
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
    apiSettingsOpen,
    canvasPrefs.compactTopbar,
    canvasPrefs.showMinimap,
    currentProjectId,
    knowledgePanelOpen,
    nodes.length,
    renderableCanvasEdges.length,
    seenAnnouncementVersion,
    stableActions,
    systemAnnouncement.version,
    themeMode,
  ]);
}
