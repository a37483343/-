import { useMemo } from 'react';
import type { WorkflowCanvasStableActions } from '../../canvas/workflow/useWorkflowCanvasStableActions';
import type { WorkflowCanvasRootViewProps } from './WorkflowCanvasRootView';
import type { RootViewWorkspaceParams } from './workflowCanvasRootViewPropTypes';

export function useWorkflowCanvasWorkspaceRailProps({
  projectName,
  apiSettingsOpen,
  knowledgePanelOpen,
  openImageFilePicker,
  onOpenProjects,
  onOpenCanvas,
  onOpenCanvasSwitcher,
  onOpenImageStudio,
  onOpenVideoStudio,
  onOpenAssetLibrary,
  onOpenKnowledge,
  onOpenSettings,
  clearNodeSelection,
  setAiAssistantCollapsed,
}: RootViewWorkspaceParams, stableActions: WorkflowCanvasStableActions): WorkflowCanvasRootViewProps['workspaceRailProps'] {
  return useMemo(() => {
    const prepareInspector = () => setAiAssistantCollapsed(true);
    const runWithInspector = (action: () => void) => {
      prepareInspector();
      action();
    };
    return {
      projectName,
      activeView: 'canvas' as const,
      knowledgePanelOpen,
      apiSettingsOpen,
      quickCreateMode: 'canvas' as const,
      onOpenProjects,
      onOpenCanvas,
      onOpenCanvasSwitcher,
      onOpenImageStudio,
      onOpenVideoStudio,
      onBeforeQuickCreateOpen: () => {
        if (window.matchMedia('(max-width: 760px)').matches) {
          clearNodeSelection();
        }
      },
      onCreateImageNode: () => runWithInspector(stableActions.stableAddImageGenerationNode),
      onCreateVideoNode: () => runWithInspector(stableActions.stableAddVideoNode),
      onCreatePromptNode: () => runWithInspector(stableActions.stableAddPromptNode),
      onCreateLoopNode: () => runWithInspector(stableActions.stableAddLoopNode),
      onCreateEcommercePoster: () => runWithInspector(stableActions.stableAddEcommercePosterNode),
      onCreateVideoReferenceTemplate: stableActions.stableAddVideoReferenceTemplate,
      onImportImage: openImageFilePicker,
      onOpenAssetLibrary,
      onOpenKnowledge,
      onOpenSettings,
    };
  }, [
    apiSettingsOpen,
    clearNodeSelection,
    knowledgePanelOpen,
    onOpenAssetLibrary,
    onOpenCanvas,
    onOpenCanvasSwitcher,
    onOpenImageStudio,
    onOpenKnowledge,
    onOpenProjects,
    onOpenSettings,
    onOpenVideoStudio,
    openImageFilePicker,
    projectName,
    setAiAssistantCollapsed,
    stableActions,
  ]);
}
