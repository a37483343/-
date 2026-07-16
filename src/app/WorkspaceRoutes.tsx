import { BookOpen, Images, Settings2, Workflow } from 'lucide-react';
import { lazy, Suspense, useEffect } from 'react';
import { CanvasWorkspaceRail, type WorkspaceView } from '../components/canvas/CanvasWorkspaceRail';
import { ToastViewport } from '../components/ToastViewport';
import { WorkflowCanvas } from '../components/WorkflowCanvas';
import { AssetLibraryDialog } from '../features/assets/AssetLibraryDialog';
import type { ToastMessage } from '../store/toastStore';
import { useWorkflowStore } from '../store/workflowStore';
import { refreshProjectPreview } from '../utils/projectPreview';
import { projectRepository, scheduleAppIdle, writeCurrentScreen } from './appState';
import { CanvasErrorBoundary } from './CanvasErrorBoundary';

const LazyKnowledgeBasePanel = lazy(async () => {
  const module = await import('../components/KnowledgeBasePanel');
  return { default: module.KnowledgeBasePanel };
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
};

export function CanvasPage({
  projectId,
  onBackToProjects,
  onOpenCanvas,
  onOpenImageStudio,
  onOpenVideoStudio,
  onOpenAssetLibrary,
  onOpenKnowledge,
  onOpenSettings,
}: CanvasPageProps) {
  const loadProject = useWorkflowStore((state) => state.loadProject);
  const project = projectRepository.getProject(projectId);

  useEffect(() => {
    loadProject(projectId);
    projectRepository.writeCurrentProjectId(projectId);
    projectRepository.writeCurrentView('canvas');
    writeCurrentScreen('canvas');
  }, [loadProject, projectId]);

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

  return (
    <main className="app-shell app-shell--canvas-first">
      <CanvasErrorBoundary onBackToProjects={handleBackToProjects} onResetViewport={handleResetCanvasViewport}>
        <WorkflowCanvas
          projectName={project?.name}
          onOpenProjects={handleBackToProjects}
          onOpenCanvas={onOpenCanvas}
          onOpenImageStudio={onOpenImageStudio}
          onOpenVideoStudio={onOpenVideoStudio}
          onOpenAssetLibrary={onOpenAssetLibrary}
          onOpenKnowledge={onOpenKnowledge}
          onOpenSettings={onOpenSettings}
        />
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
          <AssetLibraryDialog embedded onClose={navigation.onOpenCanvas} onToast={onToast} />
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
            <div className="workspace-settings-panel workflow-canvas theme-dark">
              <LazyApiSettingsPanel />
            </div>
          </Suspense>
        ) : null}
      </section>
      <ToastViewport />
    </main>
  );
}
