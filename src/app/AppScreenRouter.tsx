import { lazy, Suspense, useEffect, useState } from 'react';
import { CanvasPage, WorkspaceUtilityPage } from './WorkspaceRoutes';
import { isCanvasRouteScreen } from './appScreenRouteState';
import type { useAppController } from './useAppController';
import { CanvasProjectDeleteDialog, CanvasProjectWorkspace } from '../features/projects/CanvasProjectWorkspace';

const LazyGenerationStudio = lazy(async () => {
  const module = await import('../components/GenerationStudio');
  return { default: module.GenerationStudio };
});
const LazyAssetLibraryDialog = lazy(async () => {
  const module = await import('../features/assets/AssetLibraryDialog');
  return { default: module.AssetLibraryDialog };
});
interface AppScreenRouterProps {
  controller: ReturnType<typeof useAppController>;
}

export function AppScreenRouter({ controller }: AppScreenRouterProps) {
  const [routePath, setRoutePath] = useState(() => typeof window === 'undefined' ? '/' : window.location.pathname);
  const {
    appState, previewByProject, assetLibraryOpen, currentProjectName, deleteTargetProject, deletingProjectId,
    pushToast, workspaceNavigation, cancelDeleteProject, closeAssetLibraryDialog,
    confirmDeleteProject, createAndEnterProject, enterProject,
    exportExistingProject, importProjectPackageFile, openAssetLibraryDialog,
    openCanvasWorkspaceForProject, openImageStudioForProject, openVideoStudioForProject, openStudio,
    openSettingsForProject, renameExistingProject,
    requestDeleteProject, returnToCurrentCanvas,
  } = controller;

  useEffect(() => {
    const syncRoute = () => {
      setRoutePath(window.location.pathname);
    };
    window.addEventListener('popstate', syncRoute);
    return () => window.removeEventListener('popstate', syncRoute);
  }, []);

  const screenNavigation = appState.returnScreen === 'projects'
    ? { ...workspaceNavigation, onOpenCanvas: workspaceNavigation.onOpenProjects }
    : workspaceNavigation;
  const navigateProduct = (path: string, action?: () => void) => {
    const url = new URL(window.location.href);
    url.pathname = path;
    url.searchParams.delete('imageSkillDemo');
    window.history.pushState({}, '', url);
    setRoutePath(path);
    action?.();
  };
  const routedNavigation = {
    ...screenNavigation,
    onOpenProjects: () => navigateProduct('/', screenNavigation.onOpenProjects),
    onOpenCanvas: () => navigateProduct('/canvas', screenNavigation.onOpenCanvas),
    onOpenImageStudio: () => appState.currentProjectId
      ? navigateProduct('/canvas', screenNavigation.onOpenImageStudio)
      : navigateProduct('/', screenNavigation.onOpenProjects),
    onOpenVideoStudio: () => navigateProduct('/canvas', screenNavigation.onOpenVideoStudio),
    onOpenAssetLibrary: () => navigateProduct('/canvas', screenNavigation.onOpenAssetLibrary),
    onOpenKnowledge: () => navigateProduct('/canvas', screenNavigation.onOpenKnowledge),
    onOpenSettings: () => navigateProduct('/canvas', screenNavigation.onOpenSettings),
  };

  useEffect(() => {
    if (routePath.startsWith('/operations') || routePath.startsWith('/projects/') || routePath === '/account' || routePath === '/admin') {
      const url = new URL(window.location.href);
      url.pathname = '/';
      window.history.replaceState({}, '', url);
      setRoutePath('/');
      screenNavigation.onOpenProjects();
      return;
    }
    if (!appState.currentProjectId) return;
    if (routePath === '/canvas' && !isCanvasRouteScreen(appState.screen)) screenNavigation.onOpenCanvas();
  }, [
    appState.currentProjectId,
    appState.projects,
    appState.screen,
    pushToast,
    routePath,
    screenNavigation,
  ]);

  if (appState.currentProjectId && (appState.screen === 'image' || appState.screen === 'video' || appState.screen === 'agent')) {
    const studio = (
      <Suspense fallback={<main className="app-shell app-shell--canvas-first" aria-busy="true" />}>
        <LazyGenerationStudio mode={appState.screen} projectName={currentProjectName} onOpenProjects={screenNavigation.onOpenProjects} onModeChange={openStudio} onOpenCanvas={screenNavigation.onOpenCanvas} onOpenAssetLibrary={screenNavigation.onOpenAssetLibrary} onOpenKnowledge={screenNavigation.onOpenKnowledge} onOpenSettings={screenNavigation.onOpenSettings} />
      </Suspense>
    );
    return studio;
  }

  if (appState.currentProjectId && (appState.screen === 'assets' || appState.screen === 'knowledge' || appState.screen === 'settings')) {
    return (
      <WorkspaceUtilityPage screen={appState.screen} projectId={appState.currentProjectId} projectName={currentProjectName} navigation={screenNavigation} onToast={pushToast} />
    );
  }

  if (appState.screen === 'projects' || !appState.currentProjectId) return (
    <Suspense fallback={<main className="app-shell app-shell--canvas-first" aria-busy="true" />}>
      <CanvasProjectWorkspace
        projects={appState.projects} currentProjectId={appState.currentProjectId}
        onCreateProject={(options) => navigateProduct('/canvas', () => createAndEnterProject(options))}
        onImportProjectPackage={(file) => void importProjectPackageFile(file)} onOpenAssetLibrary={openAssetLibraryDialog}
        onOpenCanvasWorkspace={(projectId) => navigateProduct('/canvas', () => enterProject(projectId))}
        onOpenImageStudio={(projectId) => navigateProduct('/canvas', () => openImageStudioForProject(projectId))}
        onOpenVideoStudio={(projectId) => navigateProduct('/canvas', () => openVideoStudioForProject(projectId))}
        onOpenSettings={(projectId) => navigateProduct('/canvas', () => openSettingsForProject(projectId))}
        onEnterProject={(projectId) => navigateProduct('/canvas', () => enterProject(projectId))} onReturnCurrent={returnToCurrentCanvas} onRenameProject={renameExistingProject}
        onExportProject={(projectId) => void exportExistingProject(projectId)} onDeleteProject={requestDeleteProject}
        previewByProject={previewByProject}
      />
      {deleteTargetProject ? <CanvasProjectDeleteDialog project={deleteTargetProject} deleting={deletingProjectId === deleteTargetProject.id} onCancel={cancelDeleteProject} onConfirm={() => void confirmDeleteProject()} /> : null}
      {assetLibraryOpen ? (
        <Suspense fallback={null}>
          <LazyAssetLibraryDialog onClose={closeAssetLibraryDialog} onToast={pushToast} />
        </Suspense>
      ) : null}
    </Suspense>
  );

  return (
    <CanvasPage
      projectId={appState.currentProjectId} initialCanvasWorkspaceOpen={appState.screen === 'canvas-workspace'}
      onBackToProjects={routedNavigation.onOpenProjects} onOpenCanvas={routedNavigation.onOpenCanvas}
      onOpenImageStudio={routedNavigation.onOpenImageStudio} onOpenVideoStudio={routedNavigation.onOpenVideoStudio}
      onOpenAssetLibrary={routedNavigation.onOpenAssetLibrary} onOpenKnowledge={routedNavigation.onOpenKnowledge}
      onOpenSettings={routedNavigation.onOpenSettings}
    />
  );
}
