import { lazy, Suspense } from 'react';
import { AssetLibraryDialog } from './features/assets/AssetLibraryDialog';
import { ProjectDeleteDialog, ProjectWorkspace } from './features/projects/ProjectWorkspace';
import { CanvasPage, WorkspaceUtilityPage } from './app/WorkspaceRoutes';
import { useAppController } from './app/useAppController';

const LazyGenerationStudio = lazy(async () => {
  const module = await import('./components/GenerationStudio');
  return { default: module.GenerationStudio };
});

export default function App() {
  const {
    appState,
    assetLibraryOpen,
    currentProjectName,
    deleteTargetProject,
    deletingProjectId,
    pushToast,
    workspaceNavigation,
    cancelDeleteProject,
    closeAssetLibraryDialog,
    confirmDeleteProject,
    createAndEnterProject,
    enterProject,
    exportExistingProject,
    importProjectPackageFile,
    openAssetLibraryDialog,
    openStudio,
    renameExistingProject,
    requestDeleteProject,
    returnToCurrentCanvas,
  } = useAppController();

  if (
    appState.currentProjectId &&
    (appState.screen === 'image' || appState.screen === 'video' || appState.screen === 'agent')
  ) {
    return (
      <Suspense fallback={<main className="app-shell app-shell--canvas-first" aria-busy="true" />}>
        <LazyGenerationStudio
          mode={appState.screen}
          projectName={currentProjectName}
          onOpenProjects={workspaceNavigation.onOpenProjects}
          onModeChange={openStudio}
          onOpenCanvas={workspaceNavigation.onOpenCanvas}
          onOpenAssetLibrary={workspaceNavigation.onOpenAssetLibrary}
          onOpenKnowledge={workspaceNavigation.onOpenKnowledge}
          onOpenSettings={workspaceNavigation.onOpenSettings}
        />
      </Suspense>
    );
  }

  if (
    appState.currentProjectId &&
    (appState.screen === 'assets' || appState.screen === 'knowledge' || appState.screen === 'settings')
  ) {
    return (
      <WorkspaceUtilityPage
        screen={appState.screen}
        projectId={appState.currentProjectId}
        projectName={currentProjectName}
        navigation={workspaceNavigation}
        onToast={pushToast}
      />
    );
  }

  if (appState.screen === 'projects' || !appState.currentProjectId) {
    return (
      <>
        <ProjectWorkspace
          projects={appState.projects}
          currentProjectId={appState.currentProjectId}
          onCreateProject={createAndEnterProject}
          onImportProjectPackage={(file) => void importProjectPackageFile(file)}
          onOpenAssetLibrary={openAssetLibraryDialog}
          onEnterProject={enterProject}
          onReturnCurrent={returnToCurrentCanvas}
          onRenameProject={renameExistingProject}
          onExportProject={(projectId) => void exportExistingProject(projectId)}
          onDeleteProject={requestDeleteProject}
        />
        {deleteTargetProject ? (
          <ProjectDeleteDialog
            project={deleteTargetProject}
            deleting={deletingProjectId === deleteTargetProject.id}
            onCancel={cancelDeleteProject}
            onConfirm={() => void confirmDeleteProject()}
          />
        ) : null}
        {assetLibraryOpen ? (
          <AssetLibraryDialog onClose={closeAssetLibraryDialog} onToast={pushToast} />
        ) : null}
      </>
    );
  }

  return (
    <CanvasPage
      projectId={appState.currentProjectId}
      onBackToProjects={workspaceNavigation.onOpenProjects}
      onOpenCanvas={workspaceNavigation.onOpenCanvas}
      onOpenImageStudio={workspaceNavigation.onOpenImageStudio}
      onOpenVideoStudio={workspaceNavigation.onOpenVideoStudio}
      onOpenAssetLibrary={workspaceNavigation.onOpenAssetLibrary}
      onOpenKnowledge={workspaceNavigation.onOpenKnowledge}
      onOpenSettings={workspaceNavigation.onOpenSettings}
    />
  );
}
