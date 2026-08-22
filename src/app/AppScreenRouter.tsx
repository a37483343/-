import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { BusinessAccessButton } from '../features/business/BusinessAccessButton';
import { CanvasPage, WorkspaceUtilityPage } from './WorkspaceRoutes';
import {
  createProjectImageRoute,
  isCanvasRouteScreen,
  parseProjectScreenRoute,
} from './appScreenRouteState';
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
const LazyVideoOperationsWorkspace = lazy(async () => {
  const module = await import('../features/video-operations/VideoOperationsWorkspace');
  return { default: module.VideoOperationsWorkspace };
});
const LazyOperationsShell = lazy(async () => {
  const module = await import('../features/operations/OperationsShell');
  return { default: module.OperationsShell };
});
const LazyProjectWorkspace = lazy(async () => {
  const module = await import('../features/projects/ProjectWorkspace');
  return { default: module.ProjectWorkspace };
});
const LazyProjectDeleteDialog = lazy(async () => {
  const module = await import('../features/projects/ProjectWorkspace');
  return { default: module.ProjectDeleteDialog };
});

function ImageOperationsLoadingFallback() {
  return (
    <main className="image-ops-page-loading" aria-busy="true">
      <span />
      <strong>正在加载运营工作台</strong>
      <small>正在恢复当前项目和生成任务</small>
    </main>
  );
}
interface AppScreenRouterProps {
  controller: ReturnType<typeof useAppController>;
}

export function AppScreenRouter({ controller }: AppScreenRouterProps) {
  const [routePath, setRoutePath] = useState(() => typeof window === 'undefined' ? '/' : window.location.pathname);
  const [businessView, setBusinessView] = useState<'account' | 'admin' | null>(() => {
    if (typeof window === 'undefined') return null;
    if (window.location.pathname === '/admin') return 'admin';
    if (window.location.pathname === '/account') return 'account';
    const value = new URLSearchParams(window.location.search).get('business');
    return value === 'admin' ? 'admin' : value === 'account' ? 'account' : null;
  });
  const referenceADemoRequested = typeof window !== 'undefined'
    && new URLSearchParams(window.location.search).get('imageSkillDemo') === 'reference-a';
  const {
    appState, assetLibraryOpen, currentProjectName, deleteTargetProject, deletingProjectId,
    workflowProjectId,
    pushToast, workspaceNavigation, cancelDeleteProject, closeAssetLibraryDialog,
    confirmDeleteProject, createAndOpenImageProject, createAndEnterProject, enterProject,
    exportExistingProject, importProjectPackageFile, openAssetLibraryDialog,
    openCanvasWorkspaceForProject, openImageStudioForProject, openStudio,
    openOperationsVideoForProject, openSettingsForProject, renameExistingProject,
    requestDeleteProject, returnToCurrentCanvas,
  } = controller;

  useEffect(() => {
    const syncBusinessView = () => {
      setRoutePath(window.location.pathname);
      if (window.location.pathname === '/admin') {
        setBusinessView('admin');
        return;
      }
      if (window.location.pathname === '/account') {
        setBusinessView('account');
        return;
      }
      const value = new URLSearchParams(window.location.search).get('business');
      setBusinessView(value === 'admin' ? 'admin' : value === 'account' ? 'account' : null);
    };
    window.addEventListener('popstate', syncBusinessView);
    return () => window.removeEventListener('popstate', syncBusinessView);
  }, []);

  const navigateBusiness = (next: 'account' | 'admin' | null) => {
    const url = new URL(window.location.href);
    url.pathname = next === 'admin' ? '/admin' : next === 'account' ? '/account' : '/canvas';
    url.searchParams.delete('business');
    window.history.pushState({}, '', url);
    setRoutePath(url.pathname);
    setBusinessView(next);
  };
  const withBusinessAccess = (content: ReactNode) => <>{content}<BusinessAccessButton onOpen={() => navigateBusiness('account')} /></>;
  const screenNavigation = appState.returnScreen === 'projects'
    ? { ...workspaceNavigation, onOpenCanvas: workspaceNavigation.onOpenProjects }
    : workspaceNavigation;
  const navigateProduct = (path: string, action?: () => void) => {
    const url = new URL(window.location.href);
    url.pathname = path;
    url.searchParams.delete('business');
    url.searchParams.delete('imageSkillDemo');
    window.history.pushState({}, '', url);
    setRoutePath(path);
    setBusinessView(null);
    action?.();
  };
  const routedNavigation = {
    ...screenNavigation,
    onOpenProjects: () => navigateProduct('/', screenNavigation.onOpenProjects),
    onOpenCanvas: () => navigateProduct('/canvas', screenNavigation.onOpenCanvas),
    onOpenImageStudio: () => appState.currentProjectId
      ? navigateProduct(createProjectImageRoute(appState.currentProjectId), screenNavigation.onOpenImageStudio)
      : navigateProduct('/', screenNavigation.onOpenProjects),
    onOpenVideoStudio: () => navigateProduct('/operations/video', screenNavigation.onOpenOperationsVideo),
    onOpenOperationsVideo: () => navigateProduct('/operations/video', screenNavigation.onOpenOperationsVideo),
    onOpenAssetLibrary: () => navigateProduct('/canvas', screenNavigation.onOpenAssetLibrary),
    onOpenKnowledge: () => navigateProduct('/canvas', screenNavigation.onOpenKnowledge),
    onOpenSettings: () => navigateProduct('/canvas', screenNavigation.onOpenSettings),
  };

  useEffect(() => {
    if (referenceADemoRequested) return;

    const projectRoute = parseProjectScreenRoute(routePath);
    if (projectRoute) {
      const projectExists = appState.projects.some((project) => project.id === projectRoute.projectId);
      if (!projectExists) {
        const url = new URL(window.location.href);
        url.pathname = '/';
        url.searchParams.delete('imageSkillDemo');
        window.history.replaceState({}, '', url);
        setRoutePath('/');
        screenNavigation.onOpenProjects();
        pushToast({
          tone: 'error',
          title: '项目不存在',
          detail: '该项目可能已经被删除，已返回项目列表。',
        });
        return;
      }

      if (appState.currentProjectId !== projectRoute.projectId || appState.screen !== projectRoute.screen) {
        openImageStudioForProject(projectRoute.projectId);
      }
      return;
    }

    if (!appState.currentProjectId) return;
    if (routePath === '/canvas' && !isCanvasRouteScreen(appState.screen)) screenNavigation.onOpenCanvas();
    if (routePath === '/operations/image' || (routePath === '/' && appState.screen === 'image')) {
      const canonicalPath = createProjectImageRoute(appState.currentProjectId);
      const url = new URL(window.location.href);
      url.pathname = canonicalPath;
      window.history.replaceState({}, '', url);
      setRoutePath(canonicalPath);
      if (appState.screen !== 'image') openImageStudioForProject(appState.currentProjectId);
    }
    if (routePath === '/operations/video' && appState.screen !== 'operations-video') openOperationsVideoForProject(appState.currentProjectId);
  }, [
    appState.currentProjectId,
    appState.projects,
    appState.screen,
    openImageStudioForProject,
    openOperationsVideoForProject,
    pushToast,
    referenceADemoRequested,
    routePath,
    screenNavigation,
  ]);

  if (businessView) return (
    <Suspense fallback={<main className="business-loading" aria-busy="true" />}>
      <LazyBusinessPortal initialView={businessView} onClose={() => navigateBusiness(null)} onViewChange={navigateBusiness} />
    </Suspense>
  );

  const operationsShellView = routePath === '/operations/skills'
    ? 'skills'
    : routePath === '/operations/history'
      ? 'history'
      : routePath === '/operations'
        ? 'home'
        : null;
  if (operationsShellView) {
    const shell = (
      <Suspense fallback={<ImageOperationsLoadingFallback />}>
        <LazyOperationsShell
          activeView={operationsShellView}
          projectName={currentProjectName}
          onNavigate={(view) => navigateProduct(view === 'home' ? '/operations' : `/operations/${view}`)}
          onOpenImage={() => appState.currentProjectId
            ? navigateProduct(createProjectImageRoute(appState.currentProjectId), () => openImageStudioForProject(appState.currentProjectId!))
            : (() => {
                const projectId = createAndOpenImageProject();
                navigateProduct(createProjectImageRoute(projectId));
              })()}
          onOpenVideo={() => appState.currentProjectId
            ? navigateProduct('/operations/video', () => openOperationsVideoForProject(appState.currentProjectId!))
            : navigateProduct('/', screenNavigation.onOpenProjects)}
          onOpenCanvas={routedNavigation.onOpenCanvas}
          onOpenAccount={() => navigateBusiness('account')}
        />
      </Suspense>
    );
    return (
      <Suspense fallback={<ImageOperationsLoadingFallback />}>
        <LazyOperationsEntitlementGate onBack={routedNavigation.onOpenCanvas} onOpenBilling={() => navigateBusiness('account')}>
          {shell}
        </LazyOperationsEntitlementGate>
      </Suspense>
    );
  }

  const imageProjectRoute = parseProjectScreenRoute(routePath);
  if (imageProjectRoute && (
    appState.currentProjectId !== imageProjectRoute.projectId ||
    workflowProjectId !== imageProjectRoute.projectId ||
    appState.screen !== 'image'
  )) {
    return <ImageOperationsLoadingFallback />;
  }

  if (referenceADemoRequested || (appState.currentProjectId && (
    imageProjectRoute?.projectId === appState.currentProjectId ||
    routePath === '/operations/image' ||
    appState.screen === 'image'
  ))) {
    const imageWorkspace = (
      <Suspense fallback={<ImageOperationsLoadingFallback />}>
        <LazyImageOperationsWorkspace projectId={imageProjectRoute?.projectId ?? appState.currentProjectId ?? 'reference-a-demo'} projectName={currentProjectName} navigation={routedNavigation} onOpenAccount={() => navigateBusiness('account')} />
      </Suspense>
    );
    return referenceADemoRequested ? imageWorkspace : (
      <Suspense fallback={<ImageOperationsLoadingFallback />}>
        <LazyOperationsEntitlementGate onBack={routedNavigation.onOpenCanvas} onOpenBilling={() => navigateBusiness('account')}>
          {imageWorkspace}
        </LazyOperationsEntitlementGate>
      </Suspense>
    );
  }

  if (appState.currentProjectId && (routePath === '/operations/video' || appState.screen === 'operations-video')) {
    const videoWorkspace = (
      <Suspense fallback={<main className="video-operations-page-loading" aria-busy="true" />}>
        <LazyVideoOperationsWorkspace
          projectId={appState.currentProjectId}
          projectName={currentProjectName}
          navigation={routedNavigation}
          onOpenAccount={() => navigateBusiness('account')}
        />
      </Suspense>
    );
    return withBusinessAccess(
      <Suspense fallback={<main className="video-operations-page-loading" aria-busy="true" />}>
        <LazyOperationsEntitlementGate onBack={routedNavigation.onOpenCanvas} onOpenBilling={() => navigateBusiness('account')}>
          {videoWorkspace}
        </LazyOperationsEntitlementGate>
      </Suspense>,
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
    <Suspense fallback={<main className="app-shell app-shell--canvas-first" aria-busy="true" />}>
      <LazyProjectWorkspace
        projects={appState.projects} currentProjectId={appState.currentProjectId}
        onCreateProject={() => navigateProduct('/canvas', createAndEnterProject)}
        onCreateImageProject={() => {
          const projectId = createAndOpenImageProject();
          navigateProduct(createProjectImageRoute(projectId));
        }}
        onImportProjectPackage={(file) => void importProjectPackageFile(file)} onOpenAssetLibrary={openAssetLibraryDialog}
        onOpenCanvasWorkspace={(projectId) => navigateProduct('/canvas', () => openCanvasWorkspaceForProject(projectId))}
        onOpenImageStudio={(projectId) => navigateProduct(createProjectImageRoute(projectId), () => openImageStudioForProject(projectId))}
        onOpenVideoStudio={(projectId) => navigateProduct('/operations/video', () => openOperationsVideoForProject(projectId))}
        onOpenSettings={(projectId) => navigateProduct('/canvas', () => openSettingsForProject(projectId))}
        onOpenAccount={() => navigateBusiness('account')}
        onOpenAdmin={() => navigateBusiness('admin')}
        onEnterProject={enterProject} onReturnCurrent={returnToCurrentCanvas} onRenameProject={renameExistingProject}
        onExportProject={(projectId) => void exportExistingProject(projectId)} onDeleteProject={requestDeleteProject}
      />
      {deleteTargetProject ? <LazyProjectDeleteDialog project={deleteTargetProject} deleting={deletingProjectId === deleteTargetProject.id} onCancel={cancelDeleteProject} onConfirm={() => void confirmDeleteProject()} /> : null}
      {assetLibraryOpen ? (
        <Suspense fallback={null}>
          <LazyAssetLibraryDialog onClose={closeAssetLibraryDialog} onToast={pushToast} />
        </Suspense>
      ) : null}
    </Suspense>,
  );

  return withBusinessAccess(
    <CanvasPage
      projectId={appState.currentProjectId} initialCanvasWorkspaceOpen={appState.screen === 'canvas-workspace'}
      onBackToProjects={routedNavigation.onOpenProjects} onOpenCanvas={routedNavigation.onOpenCanvas}
      onOpenImageStudio={routedNavigation.onOpenImageStudio} onOpenVideoStudio={routedNavigation.onOpenVideoStudio}
      onOpenAssetLibrary={routedNavigation.onOpenAssetLibrary} onOpenKnowledge={routedNavigation.onOpenKnowledge}
      onOpenSettings={routedNavigation.onOpenSettings}
    />,
  );
}
