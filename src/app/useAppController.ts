import { useEffect, useMemo, useRef, useState } from 'react';
import type { StudioMode } from '../components/GenerationStudio';
import type { WorkspaceView } from '../components/canvas/CanvasWorkspaceRail';
import { useToastStore } from '../store/toastStore';
import { useWorkflowStore } from '../store/workflowStore';
import { hasPendingWorkflowPersistence } from '../store/workflow/workflowPersistence';
import type { Project } from '../types';
import { downloadCanvasProjectPackage, importCanvasProjectPackage } from '../utils/canvasProjectPackage';
import { refreshProjectPreview } from '../utils/projectPreview';
import { broadcastProjectsChanged, subscribeCanvasProjectSync } from '../utils/projectSync';
import {
  getInitialAppState,
  projectRepository,
  scheduleAppIdle,
  syncCanvasThemeDataset,
  writeCurrentScreen,
  type AppState,
  type AppScreen,
} from './appState';
import type { WorkspaceNavigationCallbacks } from './WorkspaceRoutes';
import { reconcileSyncedProjectCatalog } from './projectSyncState';

export function useAppController() {
  const [appState, setAppState] = useState(getInitialAppState);
  const [deleteTargetProject, setDeleteTargetProject] = useState<Project>();
  const [deletingProjectId, setDeletingProjectId] = useState<string>();
  const [assetLibraryOpen, setAssetLibraryOpen] = useState(false);
  const remoteSaveNoticeRef = useRef<Record<string, number>>({});
  const pushToast = useToastStore((state) => state.pushToast);
  const loadProject = useWorkflowStore((state) => state.loadProject);
  const workflowProjectId = useWorkflowStore((state) => state.currentProjectId);
  const currentProjectName = useMemo(
    () => appState.projects.find((project) => project.id === appState.currentProjectId)?.name,
    [appState.currentProjectId, appState.projects],
  );

  useEffect(() => {
    syncCanvasThemeDataset();
  }, []);

  useEffect(() => {
    const projectId = appState.currentProjectId;
    if (!projectId || appState.screen === 'projects') return;

    if (useWorkflowStore.getState().currentProjectId !== projectId) {
      loadProject(projectId);
    }
    projectRepository.writeCurrentProjectId(projectId);
    projectRepository.writeCurrentView('canvas');
  }, [appState.currentProjectId, appState.screen, loadProject]);

  useEffect(() => subscribeCanvasProjectSync((message) => {
    setAppState((state) => reconcileSyncedProjectCatalog(
      state,
      projectRepository.readProjects(),
    ));

    if (message.type !== 'project-saved') return;

    const currentProjectId = useWorkflowStore.getState().currentProjectId;
    if (!currentProjectId || currentProjectId !== message.projectId) return;

    const noticeKey = `${message.projectId}:${message.revision ?? message.updatedAt}`;
    if (remoteSaveNoticeRef.current[noticeKey]) return;
    remoteSaveNoticeRef.current[noticeKey] = Date.now();

    const hasLocalPendingSave = hasPendingWorkflowPersistence(message.projectId);
    pushToast({
      tone: 'info',
      title: hasLocalPendingSave ? '当前项目在其他窗口也更新了' : '项目已在其他窗口保存',
      detail: hasLocalPendingSave
        ? '当前窗口还有未保存修改，请确认后再重新进入项目。'
        : '返回项目工作台或重新进入项目可加载最新版本。',
    });
  }), [pushToast]);

  function refreshProjects() {
    setAppState((state) => reconcileSyncedProjectCatalog(
      state,
      projectRepository.readProjects(),
    ));
  }

  function openProjectWorkspace() {
    projectRepository.writeCurrentView('projects');
    writeCurrentScreen('projects');
    setAppState((state) => ({
      ...state,
      projects: projectRepository.readProjects(),
      currentProjectId: projectRepository.readCurrentProjectId(),
      screen: 'projects',
      returnScreen: undefined,
    }));
  }

  function openAssetLibraryDialog() {
    try {
      useWorkflowStore.getState().persistCanvasState();
    } catch (error) {
      console.error('Unable to persist the previous workspace before navigation', error);
    }
    setAssetLibraryOpen(true);
  }

  function closeAssetLibraryDialog() {
    setAssetLibraryOpen(false);
  }

  function openWorkspaceScreenForProject(
    screen: WorkspaceView | Extract<AppScreen, 'canvas-workspace'>,
    preferredProjectId?: string,
    returnScreen: AppState['returnScreen'] = 'canvas',
  ) {
    const projectId = preferredProjectId ?? appState.currentProjectId ?? projectRepository.readCurrentProjectId();
    if (!projectId || !projectRepository.getProject(projectId)) {
      openProjectWorkspace();
      return;
    }

    try {
      useWorkflowStore.getState().persistCanvasState();
    } catch (error) {
      console.error('Unable to persist the previous workspace before navigation', error);
    }
    projectRepository.writeCurrentProjectId(projectId);
    projectRepository.writeCurrentView('canvas');
    writeCurrentScreen(screen);
    setAppState((state) => ({ ...state, currentProjectId: projectId, screen, returnScreen }));
  }

  function openWorkspaceScreen(screen: WorkspaceView) {
    openWorkspaceScreenForProject(screen);
  }

  function openImageStudioForProject(projectId: string) {
    openWorkspaceScreenForProject('image', projectId, 'projects');
  }

  function openVideoStudioForProject(projectId: string) {
    openWorkspaceScreenForProject('video', projectId, 'projects');
  }

  function openOperationsVideoForProject(projectId: string) {
    openWorkspaceScreenForProject('operations-video', projectId, 'projects');
  }

  function openSettingsForProject(projectId: string) {
    openWorkspaceScreenForProject('settings', projectId, 'projects');
  }

  function openCanvasWorkspaceForProject(projectId: string) {
    openWorkspaceScreenForProject('canvas-workspace', projectId, 'projects');
  }

  function openStudio(mode: StudioMode) {
    if (mode === 'image' || mode === 'video') {
      openWorkspaceScreenForProject(mode, undefined, appState.returnScreen ?? 'canvas');
    }
  }

  function enterProject(projectId: string) {
    if (!projectRepository.getProject(projectId)) {
      pushToast({ tone: 'error', title: '项目不存在', detail: '该项目可能已经被删除。' });
      refreshProjects();
      return;
    }

    projectRepository.writeCurrentProjectId(projectId);
    projectRepository.writeCurrentView('canvas');
    writeCurrentScreen('canvas');
    setAppState((state) => ({ ...state, screen: 'canvas', currentProjectId: projectId, returnScreen: 'canvas' }));
  }

  function createAndOpenProject(screen: WorkspaceView | Extract<AppScreen, 'canvas-workspace'>) {
    const project = projectRepository.createProject();
    useWorkflowStore.getState().resetForProject(project.id);
    broadcastProjectsChanged();
    setAppState({
      projects: projectRepository.readProjects(),
      currentProjectId: project.id,
      screen,
    });
    projectRepository.writeCurrentView('canvas');
    writeCurrentScreen(screen);
    return project.id;
  }

  function createAndEnterProject() {
    return createAndOpenProject('canvas-workspace');
  }

  function createAndOpenImageProject() {
    return createAndOpenProject('image');
  }

  async function exportExistingProject(projectId: string) {
    const project = projectRepository.getProject(projectId);
    if (!project) {
      pushToast({ tone: 'error', title: '项目不存在', detail: '该项目可能已经被删除。' });
      refreshProjects();
      return;
    }

    const workflow = useWorkflowStore.getState();
    if (workflow.currentProjectId === projectId) workflow.persistCanvasState();

    try {
      const result = await downloadCanvasProjectPackage(projectId);
      const missing = result.missingAssetIds.length;
      pushToast({
        tone: missing ? 'info' : 'success',
        title: '项目包已导出',
        detail: missing
          ? `已导出 ${result.assetCount} 个图片资产，${missing} 个引用缺失。`
          : `已导出 ${result.assetCount} 个图片资产。`,
      });
    } catch (error) {
      pushToast({
        tone: 'error',
        title: '项目包导出失败',
        detail: error instanceof Error ? error.message : '无法生成项目包。',
      });
    }
  }

  async function importProjectPackageFile(file: File) {
    try {
      const result = await importCanvasProjectPackage(file);
      useWorkflowStore.getState().loadProject(result.project.id);
      projectRepository.writeCurrentProjectId(result.project.id);
      projectRepository.writeCurrentView('canvas');
      writeCurrentScreen('canvas');
      setAppState({
        projects: projectRepository.readProjects(),
        currentProjectId: result.project.id,
        screen: 'canvas',
      });
      broadcastProjectsChanged();
      scheduleAppIdle(() => {
        void refreshProjectPreview(result.project.id);
      }, 300);
      pushToast({
        tone: result.missingAssetCount ? 'info' : 'success',
        title: '项目包已导入',
        detail: `${result.nodeCount} 个节点 / ${result.edgeCount} 条连线 / ${result.assetCount} 个图片资产`,
      });
    } catch (error) {
      pushToast({
        tone: 'error',
        title: '项目包导入失败',
        detail: error instanceof Error ? error.message : '文件格式不正确。',
      });
    }
  }

  function returnToCurrentCanvas() {
    const projectId = appState.currentProjectId ?? projectRepository.readCurrentProjectId();
    if (!projectId || !projectRepository.getProject(projectId)) {
      pushToast({ tone: 'info', title: '还没有最近项目', detail: '请先新建项目或选择一个已有项目。' });
      refreshProjects();
      return;
    }
    enterProject(projectId);
  }

  function renameExistingProject(projectId: string, name: string) {
    const renamed = projectRepository.renameProject(projectId, name);
    if (!renamed) {
      pushToast({ tone: 'error', title: '项目名称不能为空' });
      return;
    }

    setAppState((state) => ({
      ...state,
      projects: projectRepository.readProjects(),
    }));
    broadcastProjectsChanged();
    pushToast({ tone: 'success', title: '项目已重命名', detail: renamed.name });
  }

  function requestDeleteProject(projectId: string) {
    const project = projectRepository.getProject(projectId);
    if (!project) {
      refreshProjects();
      return;
    }
    setDeleteTargetProject(project);
  }

  function cancelDeleteProject() {
    setDeleteTargetProject(undefined);
  }

  async function confirmDeleteProject() {
    if (!deleteTargetProject || deletingProjectId) return;

    const projectId = deleteTargetProject.id;
    const project = projectRepository.getProject(projectId);
    if (!project) {
      setDeleteTargetProject(undefined);
      refreshProjects();
      return;
    }

    setDeletingProjectId(projectId);
    try {
      await projectRepository.deleteProjectData(projectId);
      projectRepository.removeProject(projectId);
    } catch (error) {
      setDeletingProjectId(undefined);
      pushToast({
        tone: 'error',
        title: '项目删除失败',
        detail: error instanceof Error ? error.message : '请稍后重试。',
      });
      return;
    }

    const deletingCurrent = appState.currentProjectId === projectId;
    if (deletingCurrent) useWorkflowStore.getState().clearProject();

    writeCurrentScreen('projects');
    setDeleteTargetProject(undefined);
    setDeletingProjectId(undefined);
    setAppState({
      projects: projectRepository.readProjects(),
      currentProjectId: deletingCurrent ? undefined : projectRepository.readCurrentProjectId(),
      screen: 'projects',
    });
    broadcastProjectsChanged();
    pushToast({ tone: 'success', title: '项目已删除', detail: project.name });
  }

  const workspaceNavigation: WorkspaceNavigationCallbacks = {
    onOpenProjects: openProjectWorkspace,
    onOpenCanvas: () => openWorkspaceScreen('canvas'),
    onOpenImageStudio: () => openWorkspaceScreen('image'),
    onOpenVideoStudio: () => openWorkspaceScreen('video'),
    onOpenOperationsVideo: () => openWorkspaceScreen('operations-video'),
    onOpenAssetLibrary: () => openWorkspaceScreen('assets'),
    onOpenKnowledge: () => openWorkspaceScreen('knowledge'),
    onOpenSettings: () => openWorkspaceScreen('settings'),
  };

  return {
    appState,
    assetLibraryOpen,
    currentProjectName,
    workflowProjectId,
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
    openOperationsVideoForProject,
    openStudio,
    openSettingsForProject,
    openVideoStudioForProject,
    renameExistingProject,
    requestDeleteProject,
    returnToCurrentCanvas,
  };
}
