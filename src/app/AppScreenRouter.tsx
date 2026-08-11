import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { BusinessAccessButton } from '../features/business/BusinessAccessButton';
import { ProjectDeleteDialog, ProjectWorkspace } from '../features/projects/ProjectWorkspace';
import { CanvasPage, WorkspaceUtilityPage } from './WorkspaceRoutes';
import type { useAppController } from './useAppController';

const LazyGenerationStudio = lazy(async () => {
  const module = await import('../components/GenerationStudio');
  return { default: module.GenerationStudio };
});
const LazyAssetLibraryDialog = lazy(async () => {
  const module = await import('../features/assets/AssetLibraryDialog');
  return { default: module.AssetLibraryDialog };
});
const LazyBusinessPortal = lazy(async () => {
  const module = await import('../features/business/BusinessPortal');
  return { default: module.BusinessPortal };
});
const LazyOperationsEntitlementGate = lazy(async () => {
  const module = await import('../features/business/OperationsEntitlementGate');
  return { default: module.OperationsEntitlementGate };
});
const LazyImageOperationsWorkspace = lazy(async () => {
  const module = await import('../features/image-operations/ImageOperationsWorkspace');
  return { default: module.ImageOperationsWorkspace };
});

interface AppScreenRouterProps {
  controller: ReturnType<typeof useAppController>;
}

export function AppScreenRouter({ controller }: AppScreenRouterProps) {
  const [businessView, setBusinessView] = useState<'account' | 'admin' | null>(() => {
    if (typeof window === 'undefined') return null;
    const value = new URLSearchParams(window.location.search).get('business');
    return value === 'admin' ? 'admin' : value === 'account' ? 'account' : null;
  });
  const referenceADemoRequested = typeof window !== 'undefined'
    && new URLSearchParams(window.location.search).get('imageSkillDemo') === 'reference-a';
  const {
    appState, assetLibraryOpen, currentProjectName, deleteTargetProject, deletingProjectId,
    pushToast, workspaceNavigation, cancelDeleteProject, closeAssetLibraryDialog,
    confirmDeleteProject, createAndOpenImageProject, createAndEnterProject, enterProject,
    exportExistingProject, importProjectPackageFile, openAssetLibraryDialog,
    openCanvasWorkspaceForProject, openImageStudioForProject, openStudio,
    openSettingsForProject, openVideoStudioForProject, renameExistingProject,
    requestDeleteProject, returnToCurrentCanvas,
  } = controller;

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
  const withBusinessAccess = (content: ReactNode) => <>{content}<BusinessAccessButton onOpen={() => navigateBusiness('account')} /></>;
  const screenNavigation = appState.returnScreen === 'projects'
    ? { ...workspaceNavigation, onOpenCanvas: workspaceNavigation.onOpenProjects }
    : workspaceNavigation;

  if (businessView) return (
    <Suspense fallback={<main className="business-loading" aria-busy="true" />}>
      <LazyBusinessPortal initialView={businessView} onClose={() => navigateBusiness(null)} onViewChange={navigateBusiness} />
    </Suspense>
  );

  if (referenceADemoRequested || (appState.currentProjectId && appState.screen === 'image')) {
    const imageWorkspace = (
      <Suspense fallback={<main className="image-ops-page-loading" aria-busy="true" />}>
        <LazyImageOperationsWorkspace projectId={appState.currentProjectId ?? 'reference-a-demo'} projectName={currentProjectName} navigation={screenNavigation} onOpenAccount={() => navigateBusiness('account')} />
      </Suspense>
    );
    return referenceADemoRequested ? imageWorkspace : (
      <Suspense fallback={<main className="image-ops-page-loading" aria-busy="true" />}>
        <LazyOperationsEntitlementGate onBack={screenNavigation.onOpenCanvas} onOpenBilling={() => navigateBusiness('account')}>
          {imageWorkspace}
        </LazyOperationsEntitlementGate>
      </Suspense>
    );
  }

  if (appState.currentProjectId && (appState.screen === 'video' || appState.screen === 'agent')) {
    const studio = (
      <Suspense fallback={<main className="app-shell app-shell--canvas-first" aria-busy="true" />}>
        <LazyGenerationStudio mode={appState.screen} projectName={currentProjectName} onOpenProjects={screenNavigation.onOpenProjects} onModeChange={openStudio} onOpenCanvas={screenNavigation.onOpenCanvas} onOpenAssetLibrary={screenNavigation.onOpenAssetLibrary} onOpenKnowledge={screenNavigation.onOpenKnowledge} onOpenSettings={screenNavigation.onOpenSettings} />
      </Suspense>
    );
    return withBusinessAccess(
      <Suspense fallback={<main className="app-shell app-shell--canvas-first" aria-busy="true" />}>
        <LazyOperationsEntitlementGate onBack={screenNavigation.onOpenCanvas} onOpenBilling={() => navigateBusiness('account')}>
          {studio}
        </LazyOperationsEntitlementGate>
      </Suspense>,
    );
  }

  if (appState.currentProjectId && (appState.screen === 'assets' || appState.screen === 'knowledge' || appState.screen === 'settings')) {
    return withBusinessAccess(
      <WorkspaceUtilityPage screen={appState.screen} projectId={appState.currentProjectId} projectName={currentProjectName} navigation={screenNavigation} onToast={pushToast} />,
    );
  }

  if (appState.screen === 'projects' || !appState.currentProjectId) return withBusinessAccess(
    <>
      <ProjectWorkspace
        projects={appState.projects} currentProjectId={appState.currentProjectId}
        onCreateProject={createAndEnterProject} onCreateImageProject={createAndOpenImageProject}
        onImportProjectPackage={(file) => void importProjectPackageFile(file)} onOpenAssetLibrary={openAssetLibraryDialog}
        onOpenCanvasWorkspace={openCanvasWorkspaceForProject} onOpenImageStudio={openImageStudioForProject}
        onOpenVideoStudio={openVideoStudioForProject} onOpenSettings={openSettingsForProject}
        onEnterProject={enterProject} onReturnCurrent={returnToCurrentCanvas} onRenameProject={renameExistingProject}
        onExportProject={(projectId) => void exportExistingProject(projectId)} onDeleteProject={requestDeleteProject}
      />
      {deleteTargetProject ? <ProjectDeleteDialog project={deleteTargetProject} deleting={deletingProjectId === deleteTargetProject.id} onCancel={cancelDeleteProject} onConfirm={() => void confirmDeleteProject()} /> : null}
      {assetLibraryOpen ? (
        <Suspense fallback={null}>
          <LazyAssetLibraryDialog onClose={closeAssetLibraryDialog} onToast={pushToast} />
        </Suspense>
      ) : null}
    </>,
  );

  return withBusinessAccess(
    <CanvasPage
      projectId={appState.currentProjectId} initialCanvasWorkspaceOpen={appState.screen === 'canvas-workspace'}
      onBackToProjects={workspaceNavigation.onOpenProjects} onOpenCanvas={workspaceNavigation.onOpenCanvas}
      onOpenImageStudio={workspaceNavigation.onOpenImageStudio} onOpenVideoStudio={workspaceNavigation.onOpenVideoStudio}
      onOpenAssetLibrary={workspaceNavigation.onOpenAssetLibrary} onOpenKnowledge={workspaceNavigation.onOpenKnowledge}
      onOpenSettings={workspaceNavigation.onOpenSettings}
    />,
  );
}
