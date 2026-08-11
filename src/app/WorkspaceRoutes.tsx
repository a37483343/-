import { BookOpen, Images, Settings2, Workflow } from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { CanvasWorkspaceRail, type WorkspaceView } from '../components/canvas/CanvasWorkspaceRail';
import { ToastViewport } from '../components/ToastViewport';
import { WorkflowCanvas } from '../components/WorkflowCanvas';
import type { ToastMessage } from '../store/toastStore';
import { useWorkflowStore } from '../store/workflowStore';
import { refreshProjectPreview } from '../utils/projectPreview';
import { projectRepository, scheduleAppIdle, writeCurrentScreen } from './appState';
import { CanvasErrorBoundary } from './CanvasErrorBoundary';
import {
  ProjectCanvasSwitcher,
  ProjectCanvasWorkspace,
} from '../features/project-canvases/ProjectCanvasWorkspace';
import { useProjectCanvasDocuments } from '../features/project-canvases/useProjectCanvasDocuments';

const LazyKnowledgeBasePanel = lazy(async () => {
  const module = await import('../components/KnowledgeBasePanel');
  return { default: module.KnowledgeBasePanel };
});

const LazyAssetLibraryDialog = lazy(async () => {
  const module = await import('../features/assets/AssetLibraryDialog');
  return { default: module.AssetLibraryDialog };
});

const LazyApiSettingsPanel = lazy(async () => {
  const module = await import('../components/canvas/nodes/api/ApiSettingsPanel');
  return { default: module.ApiSettingsPanel };
});

export interface WorkspaceNavigationCallbacks {
  onOpenProjects: () => void;
  onOpenCanvas: () => void;
  onOpenImageStudio: () => void;
  onOpenVideoStudio: () => void;
  onOpenAssetLibrary: () => void;
  onOpenKnowledge: () => void;
  onOpenSettings: () => void;
}

type CanvasPageProps = Omit<WorkspaceNavigationCallbacks, 'onOpenProjects'> & {
  projectId: string;
  onBackToProjects: () => void;
  initialCanvasWorkspaceOpen?: boolean;
};

export function CanvasPage({
  projectId,
  onBackToProjects,
  initialCanvasWorkspaceOpen = false,
  onOpenCanvas,
  onOpenImageStudio,
  onOpenVideoStudio,
  onOpenAssetLibrary,
  onOpenKnowledge,
  onOpenSettings,
}: CanvasPageProps) {
  const loadProject = useWorkflowStore((state) => state.loadProject);
  const project = projectRepository.getProject(projectId);
  const [canvasWorkspaceOpen, setCanvasWorkspaceOpen] = useState(initialCanvasWorkspaceOpen);
  const [canvasSwitcherOpen, setCanvasSwitcherOpen] = useState(false);
  const canvasDocuments = useProjectCanvasDocuments(projectId);
  const activeCanvas = useMemo(
    () => canvasDocuments.documents.find((document) => document.id === canvasDocuments.activeCanvasId)
      ?? canvasDocuments.documents[0],
    [canvasDocuments.activeCanvasId, canvasDocuments.documents],
  );

  useEffect(() => {
    loadProject(projectId);
    projectRepository.writeCurrentProjectId(projectId);
    projectRepository.writeCurrentView('canvas');
    writeCurrentScreen(initialCanvasWorkspaceOpen ? 'canvas-workspace' : 'canvas');
  }, [initialCanvasWorkspaceOpen, loadProject, projectId]);

  useEffect(() => {
    if (initialCanvasWorkspaceOpen) setCanvasWorkspaceOpen(true);
  }, [initialCanvasWorkspaceOpen]);

  function handleBackToProjects() {
    const workflow = useWorkflowStore.getState();
    workflow.persistCanvasState();
    const previewState = {
      canvasNodes: workflow.canvasNodes,
      canvasEdges: workflow.canvasEdges,
    };
    onBackToProjects();
    scheduleAppIdle(() => {
      void refreshProjectPreview(projectId, previewState);
    }, 300);
  }

  function handleResetCanvasViewport() {
    const workflow = useWorkflowStore.getState();
    workflow.resetViewport();
    workflow.persistCanvasState();
    window.location.reload();
  }

  function openCanvasWorkspace() {
    setCanvasSwitcherOpen(false);
    setCanvasWorkspaceOpen(true);
    writeCurrentScreen('canvas-workspace');
  }

  function closeCanvasWorkspace() {
    if (initialCanvasWorkspaceOpen) {
      handleBackToProjects();
      return;
    }
    setCanvasWorkspaceOpen(false);
    writeCurrentScreen('canvas');
  }

  return (
    <main className="app-shell app-shell--canvas-first">
      <CanvasErrorBoundary onBackToProjects={handleBackToProjects} onResetViewport={handleResetCanvasViewport}>
        {canvasWorkspaceOpen ? (
          <ProjectCanvasWorkspace
            projectName={project?.name ?? '当前项目'}
            controller={canvasDocuments}
            onClose={closeCanvasWorkspace}
            onBackToProjects={handleBackToProjects}
            onOpenImageStudio={onOpenImageStudio}
            onOpenVideoStudio={onOpenVideoStudio}
            onOpenAssetLibrary={onOpenAssetLibrary}
            onOpenSettings={onOpenSettings}
          />
        ) : (
          <>
            <WorkflowCanvas
              projectName={project?.name}
              canvasName={activeCanvas?.title}
              onOpenProjects={handleBackToProjects}
              onOpenCanvas={onOpenCanvas}
              onOpenCanvasWorkspace={openCanvasWorkspace}
              onOpenCanvasSwitcher={() => setCanvasSwitcherOpen(true)}
              onOpenImageStudio={onOpenImageStudio}
              onOpenVideoStudio={onOpenVideoStudio}
              onOpenAssetLibrary={onOpenAssetLibrary}
              onOpenKnowledge={onOpenKnowledge}
              onOpenSettings={onOpenSettings}
            />
            <ProjectCanvasSwitcher
              open={canvasSwitcherOpen}
              controller={canvasDocuments}
              onClose={() => setCanvasSwitcherOpen(false)}
              onOpenWorkspace={openCanvasWorkspace}
            />
          </>
        )}
      </CanvasErrorBoundary>
      <ToastViewport />
    </main>
  );
}

interface WorkspaceUtilityPageProps {
  screen: Extract<WorkspaceView, 'assets' | 'knowledge' | 'settings'>;
  projectId: string;
  projectName?: string;
  navigation: WorkspaceNavigationCallbacks;
  onToast: (toast: Omit<ToastMessage, 'id'>) => void;
}

export function WorkspaceUtilityPage({
  screen,
  projectId,
  projectName,
  navigation,
  onToast,
}: WorkspaceUtilityPageProps) {
  const nodes = useWorkflowStore((state) => state.canvasNodes);
  const utilityMeta = screen === 'assets'
    ? { title: '素材库', icon: Images }
    : screen === 'knowledge'
      ? { title: '知识库', icon: BookOpen }
      : { title: '模型设置', icon: Settings2 };
  const UtilityIcon = utilityMeta.icon;
  const getCanvasSnapshot = () => {
    const workflow = useWorkflowStore.getState();
    return { nodes: workflow.canvasNodes, edges: workflow.canvasEdges };
  };

  return (
    <main className="workspace-utility-shell">
      <CanvasWorkspaceRail
        projectName={projectName}
        activeView={screen}
        quickCreateMode="workspace"
        onOpenProjects={navigation.onOpenProjects}
        onOpenCanvas={navigation.onOpenCanvas}
        onOpenImageStudio={navigation.onOpenImageStudio}
        onOpenVideoStudio={navigation.onOpenVideoStudio}
        onOpenAssetLibrary={navigation.onOpenAssetLibrary}
        onOpenKnowledge={navigation.onOpenKnowledge}
        onOpenSettings={navigation.onOpenSettings}
      />
      <header className="workspace-utility-topbar">
        <div className="workspace-utility-heading">
          <span aria-hidden="true"><UtilityIcon size={19} /></span>
          <div>
            <small>{projectName ?? '当前项目'}</small>
            <h1>{utilityMeta.title}</h1>
          </div>
        </div>
        <button className="primary-button" type="button" onClick={navigation.onOpenCanvas}>
          <Workflow size={16} />
          无限画布
        </button>
      </header>
      <section className={`workspace-utility-content workspace-utility-content--${screen}`}>
        {screen === 'assets' ? (
          <Suspense fallback={<div className="workspace-utility-loading" aria-busy="true">正在加载素材库...</div>}>
            <LazyAssetLibraryDialog embedded onClose={navigation.onOpenCanvas} onToast={onToast} />
          </Suspense>
        ) : null}
        {screen === 'knowledge' ? (
          <Suspense fallback={<div className="workspace-utility-loading" aria-busy="true">正在加载知识库...</div>}>
            <LazyKnowledgeBasePanel
              embedded
              projectId={projectId}
              nodeCount={nodes.length}
              getCanvasSnapshot={getCanvasSnapshot}
              initialPosition={{ x: 96, y: 84 }}
              onClose={navigation.onOpenCanvas}
            />
          </Suspense>
        ) : null}
        {screen === 'settings' ? (
          <Suspense fallback={<div className="workspace-utility-loading" aria-busy="true">正在加载模型设置...</div>}>
            <div className="workspace-settings-panel workflow-canvas">
              <LazyApiSettingsPanel />
            </div>
          </Suspense>
        ) : null}
      </section>
      <ToastViewport />
    </main>
  );
}
