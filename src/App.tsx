import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { AssetLibraryDialog } from './features/assets/AssetLibraryDialog';
import { BusinessAccessButton } from './features/business/BusinessAccessButton';
import { OperationsEntitlementGate } from './features/business/OperationsEntitlementGate';
import { refreshManagedAiCatalog } from './features/business/managedAiCatalog';
import { ProjectDeleteDialog, ProjectWorkspace } from './features/projects/ProjectWorkspace';
import { CanvasPage, WorkspaceUtilityPage } from './app/WorkspaceRoutes';
import { useAppController } from './app/useAppController';

const LazyGenerationStudio = lazy(async () => {
  const module = await import('./components/GenerationStudio');
  return { default: module.GenerationStudio };
});

const LazyBusinessPortal = lazy(async () => {
  const module = await import('./features/business/BusinessPortal');
  return { default: module.BusinessPortal };
});

const LazyImageOperationsWorkspace = lazy(async () => {
  const module = await import('./features/image-operations/ImageOperationsWorkspace');
  return { default: module.ImageOperationsWorkspace };
});

export default function App() {
  const [businessView, setBusinessView] = useState<'account' | 'admin' | null>(() => {
    if (typeof window === 'undefined') return null;
    const value = new URLSearchParams(window.location.search).get('business');
    return value === 'admin' ? 'admin' : value === 'account' ? 'account' : null;
  });
  const referenceADemoRequested = typeof window !== 'undefined'
    && new URLSearchParams(window.location.search).get('imageSkillDemo') === 'reference-a';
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
    createAndOpenImageProject,
    createAndEnterProject,
    enterProject,
    exportExistingProject,
    importProjectPackageFile,
    openAssetLibraryDialog,
    openCanvasWorkspaceForProject,
    openImageStudioForProject,
    openStudio,
    openSettingsForProject,
    openVideoStudioForProject,
    renameExistingProject,
    requestDeleteProject,
    returnToCurrentCanvas,
  } = useAppController();

  useEffect(() => {
    void refreshManagedAiCatalog();
  }, []);

  useEffect(() => {
    const syncBusinessView = () => {
      const value = new URLSearchParams(window.location.search).get('business');
      setBusinessView(value === 'admin' ? 'admin' : value === 'account' ? 'account' : null);
    };
    window.addEventListener('popstate', syncBusinessView);
    return () => window.removeEventListener('popstate', syncBusinessView);
  }, []);

  const navigateBusiness = (next: 'account' | 'admin' | null) => {
    const url = new URL(window.location.href);
    if (next) url.searchParams.set('business', next);
    else url.searchParams.delete('business');
    window.history.pushState({}, '', url);
    setBusinessView(next);
  };

  const withBusinessAccess = (content: ReactNode) => (
    <>
      {content}
      <BusinessAccessButton onOpen={() => navigateBusiness('account')} />
    </>
  );

  const screenNavigation = appState.returnScreen === 'projects'
    ? { ...workspaceNavigation, onOpenCanvas: workspaceNavigation.onOpenProjects }
    : workspaceNavigation;

  if (businessView) {
    return (
      <Suspense fallback={<main className="business-loading" aria-busy="true" />}>
        <LazyBusinessPortal
          initialView={businessView}
          onClose={() => navigateBusiness(null)}
          onViewChange={navigateBusiness}
        />
      </Suspense>
    );
  }

  if (referenceADemoRequested || (appState.currentProjectId && appState.screen === 'image')) {
    const imageWorkspace = (
      <Suspense fallback={<main className="image-ops-page-loading" aria-busy="true" />}>
        <LazyImageOperationsWorkspace
          projectId={appState.currentProjectId ?? 'reference-a-demo'}
          projectName={currentProjectName}
          navigation={screenNavigation}
          onOpenAccount={() => navigateBusiness('account')}
        />
      </Suspense>
    );
    return referenceADemoRequested ? imageWorkspace : (
        <OperationsEntitlementGate
          onBack={screenNavigation.onOpenCanvas}
          onOpenBilling={() => navigateBusiness('account')}
        >
          {imageWorkspace}
        </OperationsEntitlementGate>
    );
  }

  if (
    appState.currentProjectId &&
    (appState.screen === 'video' || appState.screen === 'agent')
  ) {
    return withBusinessAccess(
      <Suspense fallback={<main className="app-shell app-shell--canvas-first" aria-busy="true" />}>
        <LazyGenerationStudio
          mode={appState.screen}
          projectName={currentProjectName}
          onOpenProjects={screenNavigation.onOpenProjects}
          onModeChange={openStudio}
          onOpenCanvas={screenNavigation.onOpenCanvas}
          onOpenAssetLibrary={screenNavigation.onOpenAssetLibrary}
          onOpenKnowledge={screenNavigation.onOpenKnowledge}
          onOpenSettings={screenNavigation.onOpenSettings}
        />
      </Suspense>,
    );
  }

  if (
    appState.currentProjectId &&
    (appState.screen === 'assets' || appState.screen === 'knowledge' || appState.screen === 'settings')
  ) {
    return withBusinessAccess(
      <WorkspaceUtilityPage
        screen={appState.screen}
        projectId={appState.currentProjectId}
        projectName={currentProjectName}
        navigation={screenNavigation}
        onToast={pushToast}
      />,
    );
  }

  if (appState.screen === 'projects' || !appState.currentProjectId) {
    return withBusinessAccess(
      <>
        <ProjectWorkspace
          projects={appState.projects}
          currentProjectId={appState.currentProjectId}
          onCreateProject={createAndEnterProject}
          onCreateImageProject={createAndOpenImageProject}
          onImportProjectPackage={(file) => void importProjectPackageFile(file)}
          onOpenAssetLibrary={openAssetLibraryDialog}
          onOpenCanvasWorkspace={openCanvasWorkspaceForProject}
          onOpenImageStudio={openImageStudioForProject}
          onOpenVideoStudio={openVideoStudioForProject}
          onOpenSettings={openSettingsForProject}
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
      </>,
    );
  }

  return withBusinessAccess(
    <CanvasPage
      projectId={appState.currentProjectId}
      initialCanvasWorkspaceOpen={appState.screen === 'canvas-workspace'}
      onBackToProjects={workspaceNavigation.onOpenProjects}
      onOpenCanvas={workspaceNavigation.onOpenCanvas}
      onOpenImageStudio={workspaceNavigation.onOpenImageStudio}
      onOpenVideoStudio={workspaceNavigation.onOpenVideoStudio}
      onOpenAssetLibrary={workspaceNavigation.onOpenAssetLibrary}
      onOpenKnowledge={workspaceNavigation.onOpenKnowledge}
      onOpenSettings={workspaceNavigation.onOpenSettings}
    />,
  );
}
