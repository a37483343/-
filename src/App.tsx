import {
  ArrowRight,
  Check,
  Clock3,
  FolderOpen,
  FolderPlus,
  Folders,
  House,
  Image as ImageIcon,
  Images,
  LayoutDashboard,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { Component, useEffect, useMemo, useState, type ErrorInfo, type ReactNode } from 'react';
import { GenerationStudio, type StudioMode } from './components/GenerationStudio';
import { ModeLanding, type ModeKey } from './components/ModeLanding';
import { ToastViewport } from './components/ToastViewport';
import { WorkflowCanvas } from './components/WorkflowCanvas';
import { useToastStore } from './store/toastStore';
import { useWorkflowStore } from './store/workflowStore';
import type { Project } from './types';
import {
  createProject,
  deleteProjectData,
  ensureProjectMigration,
  getProject,
  readCurrentProjectId,
  readProjects,
  renameProject,
  removeProject,
  writeCurrentProjectId,
  writeCurrentView,
} from './utils/projectRepository';
import {
  getCachedProjectPreview,
  PROJECT_PREVIEW_CHANGED_EVENT,
  refreshProjectPreview,
  type ProjectPreviewResult,
} from './utils/projectPreview';
import { readStorage, writeStorage } from './utils/storage';

type AppScreen = 'home' | 'projects' | 'canvas' | StudioMode;
const CURRENT_SCREEN_KEY = 'dark-ai-current-screen-v1';

interface CanvasErrorBoundaryProps {
  children: ReactNode;
  onBackToProjects: () => void;
  onResetViewport: () => void;
}

interface CanvasErrorBoundaryState {
  error?: Error;
}

class CanvasErrorBoundary extends Component<CanvasErrorBoundaryProps, CanvasErrorBoundaryState> {
  state: CanvasErrorBoundaryState = {};

  static getDerivedStateFromError(error: Error): CanvasErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Canvas render failed', error, info.componentStack);
  }

  render() {
    if (!this.state.error) {
      return this.props.children;
    }

    return (
      <main className="canvas-recovery-screen">
        <section className="canvas-recovery-card">
          <h1>画布启动失败</h1>
          <p>当前项目里有一段旧画布状态无法渲染。项目数据没有被删除，可以先重置视口或回到项目工作台。</p>
          <small>{this.state.error.message}</small>
          <div>
            <button className="primary-button" type="button" onClick={this.props.onResetViewport}>
              重置视口并刷新
            </button>
            <button className="ghost-button" type="button" onClick={this.props.onBackToProjects}>
              返回项目工作台
            </button>
          </div>
        </section>
      </main>
    );
  }
}

function scheduleAppIdle(callback: () => void, timeout = 1000) {
  if (typeof window === 'undefined') {
    return () => {};
  }

  const idleWindow = window as Window & {
    requestIdleCallback?: (callback: () => void, options?: { timeout?: number }) => number;
    cancelIdleCallback?: (handle: number) => void;
  };

  if (idleWindow.requestIdleCallback) {
    const handle = idleWindow.requestIdleCallback(callback, { timeout });
    return () => idleWindow.cancelIdleCallback?.(handle);
  }

  const handle = window.setTimeout(callback, 0);
  return () => window.clearTimeout(handle);
}

function isAppScreen(value: unknown): value is AppScreen {
  return value === 'home' ||
    value === 'projects' ||
    value === 'canvas' ||
    value === 'image' ||
    value === 'video' ||
    value === 'agent';
}

function readCurrentScreen(hasCurrentProject: boolean): AppScreen {
  const screen = readStorage<unknown>(CURRENT_SCREEN_KEY, 'home');
  if (!isAppScreen(screen)) {
    return 'home';
  }
  if (screen === 'canvas' && !hasCurrentProject) {
    return 'projects';
  }
  return screen;
}

function writeCurrentScreen(screen: AppScreen) {
  writeStorage(CURRENT_SCREEN_KEY, screen);
}

function formatProjectTime(timestamp: number) {
  return new Date(timestamp).toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getInitialAppState() {
  const projects = ensureProjectMigration();
  const currentProjectId = readCurrentProjectId();
  const hasCurrentProject = Boolean(currentProjectId && projects.some((project) => project.id === currentProjectId));

  if (!hasCurrentProject) {
    writeCurrentProjectId(undefined);
    writeCurrentView('projects');
  }

  return {
    projects,
    currentProjectId: hasCurrentProject ? currentProjectId : undefined,
    screen: readCurrentScreen(hasCurrentProject),
  };
}

function cachedPreviewsForProjects(projects: Project[]) {
  return Object.fromEntries(
    projects.flatMap((project) => {
      const preview = getCachedProjectPreview(project.id);
      return preview ? [[project.id, preview] as const] : [];
    }),
  ) as Record<string, ProjectPreviewResult>;
}

interface ProjectCardProps {
  project: Project;
  selected: boolean;
  preview?: ProjectPreviewResult;
  onSelect: (projectId: string) => void;
  onEnter: (projectId: string) => void;
  onRename: (projectId: string, name: string) => void;
  onDelete: (projectId: string) => void;
}

function ProjectCard({ project, selected, preview, onSelect, onEnter, onRename, onDelete }: ProjectCardProps) {
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState(project.name);

  useEffect(() => {
    if (!editingName) {
      setDraftName(project.name);
    }
  }, [editingName, project.name]);

  function startRename() {
    setDraftName(project.name);
    setEditingName(true);
  }

  function cancelRename() {
    setDraftName(project.name);
    setEditingName(false);
  }

  function submitRename() {
    const nextName = draftName.trim();
    if (!nextName || nextName === project.name) {
      cancelRename();
      return;
    }
    onRename(project.id, nextName);
    setEditingName(false);
  }

  return (
    <article
      className={`project-card ${selected ? 'is-current' : ''}`}
      tabIndex={0}
      aria-selected={selected}
      onClick={() => onSelect(project.id)}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) {
          return;
        }
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onSelect(project.id);
        }
      }}
    >
      <div className="project-card-icon" aria-hidden="true">
        <Folders size={18} />
      </div>
      <div className="project-card-main">
        <div className="project-card-title-row">
          {editingName ? (
            <>
              <input
                className="project-rename-input"
                value={draftName}
                aria-label="项目名称"
                autoFocus
                onChange={(event) => setDraftName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    submitRename();
                  }
                  if (event.key === 'Escape') {
                    cancelRename();
                  }
                }}
              />
              <button className="project-card-icon-button" type="button" title="确认重命名" onClick={submitRename}>
                <Check size={15} />
              </button>
              <button className="project-card-icon-button" type="button" title="取消重命名" onClick={cancelRename}>
                <X size={15} />
              </button>
            </>
          ) : (
            <>
              <h2>{project.name}</h2>
              <button className="project-card-icon-button" type="button" title="重命名项目" onClick={startRename}>
                <Pencil size={14} />
              </button>
            </>
          )}
        </div>
        <p className="project-card-time">
          <Clock3 size={14} />
          更新时间 {formatProjectTime(project.updatedAt)}
        </p>
        <div className={`project-preview ${preview?.dataUrl ? 'has-preview' : ''}`}>
          {preview?.dataUrl ? (
            <img src={preview.dataUrl} alt={`${project.name} 画布图片预览`} draggable={false} />
          ) : (
            <div className="project-preview-empty">
              <ImageIcon size={22} />
              <span>暂无画布图片</span>
            </div>
          )}
        </div>
        <small className="project-preview-meta">
          <Images size={14} />
          <span>{preview?.imageCount ? `${preview.imageCount} 张图片 / ${preview.nodeCount} 个图片节点` : '画布图片会在这里汇总预览'}</span>
        </small>
      </div>
      <div className="project-card-actions">
        <button className="ghost-button compact-button" type="button" onClick={() => onEnter(project.id)}>
          <ArrowRight size={15} />
          进入画布
        </button>
        <button className="danger-button compact-button project-delete-button" type="button" onClick={() => onDelete(project.id)}>
          <Trash2 size={15} />
          删除
        </button>
      </div>
    </article>
  );
}

interface ProjectDeleteDialogProps {
  project: Project;
  deleting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

function ProjectDeleteDialog({ project, deleting, onCancel, onConfirm }: ProjectDeleteDialogProps) {
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !deleting) {
        onCancel();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [deleting, onCancel]);

  return (
    <div
      className="project-delete-dialog-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !deleting) {
          onCancel();
        }
      }}
    >
      <section
        className="project-delete-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="project-delete-dialog-title"
      >
        <h2 id="project-delete-dialog-title">删除项目</h2>
        <p>确定要删除该项目吗？</p>
        <small>「{project.name}」的画布数据和本地图片会一起删除。</small>
        <div className="project-delete-dialog-actions">
          <button className="ghost-button compact-button" type="button" disabled={deleting} onClick={onCancel}>
            取消
          </button>
          <button className="primary-button compact-button" type="button" disabled={deleting} onClick={onConfirm}>
            {deleting ? '删除中...' : '删除'}
          </button>
        </div>
      </section>
    </div>
  );
}

interface ProjectWorkspaceProps {
  projects: Project[];
  currentProjectId?: string;
  onBackHome: () => void;
  onCreateProject: () => void;
  onEnterProject: (projectId: string) => void;
  onReturnCurrent: () => void;
  onRenameProject: (projectId: string, name: string) => void;
  onDeleteProject: (projectId: string) => void;
}

function ProjectWorkspace({
  projects,
  currentProjectId,
  onBackHome,
  onCreateProject,
  onEnterProject,
  onReturnCurrent,
  onRenameProject,
  onDeleteProject,
}: ProjectWorkspaceProps) {
  const [selectedProjectId, setSelectedProjectId] = useState<string | undefined>(() => projects[0]?.id);
  const [projectPreviews, setProjectPreviews] = useState<Record<string, ProjectPreviewResult>>(
    () => cachedPreviewsForProjects(projects),
  );
  const currentProject = useMemo(
    () => projects.find((project) => project.id === currentProjectId),
    [currentProjectId, projects],
  );

  useEffect(() => {
    setSelectedProjectId((current) => (
      current && projects.some((project) => project.id === current)
        ? current
        : projects[0]?.id
    ));
  }, [projects]);

  useEffect(() => {
    setProjectPreviews((previous) => ({
      ...previous,
      ...cachedPreviewsForProjects(projects),
    }));
  }, [projects]);

  useEffect(() => {
    let cancelled = false;
    const cancelPreviewRefreshes = projects.map((project) => scheduleAppIdle(() => {
      void refreshProjectPreview(project.id).then((preview) => {
        if (cancelled) {
          return;
        }
        setProjectPreviews((previous) => ({
          ...previous,
          [project.id]: preview,
        }));
      });
    }, 1400));

    return () => {
      cancelled = true;
      cancelPreviewRefreshes.forEach((cancel) => cancel());
    };
  }, [projects]);

  useEffect(() => {
    const projectIds = new Set(projects.map((project) => project.id));
    function handlePreviewChanged(event: Event) {
      const detail = (event as CustomEvent<{ projectId?: string; preview?: ProjectPreviewResult }>).detail;
      if (!detail?.projectId || !detail.preview || !projectIds.has(detail.projectId)) {
        return;
      }

      setProjectPreviews((previous) => ({
        ...previous,
        [detail.projectId as string]: detail.preview as ProjectPreviewResult,
      }));
    }

    window.addEventListener(PROJECT_PREVIEW_CHANGED_EVENT, handlePreviewChanged);
    return () => {
      window.removeEventListener(PROJECT_PREVIEW_CHANGED_EVENT, handlePreviewChanged);
    };
  }, [projects]);

  return (
    <main className="project-workspace-shell">
      <section className="project-workspace-panel">
        <header className="project-workspace-header">
          <div className="project-workspace-title">
            <span className="project-workspace-title-icon" aria-hidden="true">
              <LayoutDashboard size={22} />
            </span>
            <div>
              <h1>项目工作台</h1>
              <p>每个项目都有独立画布、历史记录和节点状态</p>
            </div>
          </div>
          <div className="project-workspace-actions">
            <button
              className="ghost-button project-mode-switch-button"
              type="button"
              title="返回创作工作台，切换图片、视频、Agent 或画布"
              aria-label="返回创作工作台"
              onClick={onBackHome}
            >
              <House size={16} />
              返回创作工作台
            </button>
            <button className="ghost-button" type="button" onClick={onReturnCurrent}>
              <FolderOpen size={16} />
              返回当前画布
            </button>
            <button className="primary-button" type="button" onClick={onCreateProject}>
              <Plus size={16} />
              新建项目
            </button>
          </div>
        </header>

        <div className="project-workspace-grid">
          <aside className="project-stat-card">
            <div className="project-stat-card-icon" aria-hidden="true">
              <FolderPlus size={20} />
            </div>
            <span>
              <LayoutDashboard size={14} />
              启动页面
            </span>
            <strong>{projects.length}</strong>
            <small>
              <Folders size={14} />
              本地项目
            </small>
            {currentProject ? (
              <em>
                <FolderOpen size={14} />
                当前项目：{currentProject.name}
              </em>
            ) : (
              <em>
                <FolderPlus size={14} />
                请选择或新建项目
              </em>
            )}
          </aside>

          <div className="project-list">
            {projects.length ? (
              projects.map((project) => (
                <ProjectCard
                  key={project.id}
                  project={project}
                  selected={project.id === selectedProjectId}
                  preview={projectPreviews[project.id]}
                  onSelect={setSelectedProjectId}
                  onEnter={onEnterProject}
                  onRename={onRenameProject}
                  onDelete={onDeleteProject}
                />
              ))
            ) : (
              <div className="project-empty-state">
                <span className="project-empty-icon" aria-hidden="true">
                  <FolderPlus size={28} />
                </span>
                <h2>还没有本地项目</h2>
                <p>新建项目后会直接进入独立画布，之后可以从这里继续打开。</p>
                <button className="primary-button" type="button" onClick={onCreateProject}>
                  <Plus size={16} />
                  新建项目
                </button>
              </div>
            )}
          </div>
        </div>
      </section>
      <ToastViewport />
    </main>
  );
}

function CanvasPage({ projectId, onBackToProjects }: { projectId: string; onBackToProjects: () => void }) {
  const loadProject = useWorkflowStore((state) => state.loadProject);
  const project = getProject(projectId);

  useEffect(() => {
    loadProject(projectId);
    writeCurrentProjectId(projectId);
    writeCurrentView('canvas');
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
      <div className="canvas-project-switch canvas-float">
        <button className="ghost-button compact-button" type="button" onClick={handleBackToProjects}>
          <House size={15} />
          项目工作台
        </button>
        <span>{project?.name ?? '当前项目'}</span>
      </div>
      <CanvasErrorBoundary onBackToProjects={handleBackToProjects} onResetViewport={handleResetCanvasViewport}>
        <WorkflowCanvas />
      </CanvasErrorBoundary>
      <ToastViewport />
    </main>
  );
}

export default function App() {
  const [appState, setAppState] = useState(getInitialAppState);
  const [deleteTargetProject, setDeleteTargetProject] = useState<Project>();
  const [deletingProjectId, setDeletingProjectId] = useState<string>();
  const pushToast = useToastStore((state) => state.pushToast);

  const currentProjectName = useMemo(
    () => appState.projects.find((project) => project.id === appState.currentProjectId)?.name,
    [appState.currentProjectId, appState.projects],
  );

  function refreshProjects() {
    setAppState((state) => ({
      ...state,
      projects: readProjects(),
      currentProjectId: readCurrentProjectId(),
    }));
  }

  function openHome() {
    writeCurrentScreen('home');
    setAppState((state) => ({
      ...state,
      projects: readProjects(),
      currentProjectId: readCurrentProjectId(),
      screen: 'home',
    }));
  }

  function openProjectWorkspace() {
    writeCurrentView('projects');
    writeCurrentScreen('projects');
    setAppState((state) => ({
      ...state,
      projects: readProjects(),
      currentProjectId: readCurrentProjectId(),
      screen: 'projects',
    }));
  }

  function openMode(mode: ModeKey) {
    if (mode === 'canvas') {
      openProjectWorkspace();
      return;
    }

    writeCurrentScreen(mode);
    setAppState((state) => ({
      ...state,
      screen: mode,
    }));
  }

  function switchStudioMode(mode: StudioMode) {
    writeCurrentScreen(mode);
    setAppState((state) => ({
      ...state,
      screen: mode,
    }));
  }

  function enterProject(projectId: string) {
    if (!getProject(projectId)) {
      pushToast({ tone: 'error', title: '项目不存在', detail: '该项目可能已经被删除。' });
      refreshProjects();
      return;
    }

    writeCurrentProjectId(projectId);
    writeCurrentView('canvas');
    writeCurrentScreen('canvas');
    setAppState((state) => ({
      ...state,
      screen: 'canvas',
      currentProjectId: projectId,
    }));
  }

  function createAndEnterProject() {
    const project = createProject();
    useWorkflowStore.getState().resetForProject(project.id);
    setAppState({
      projects: readProjects(),
      currentProjectId: project.id,
      screen: 'canvas',
    });
    writeCurrentView('canvas');
    writeCurrentScreen('canvas');
  }

  function returnToCurrentCanvas() {
    const projectId = appState.currentProjectId ?? readCurrentProjectId();
    if (!projectId || !getProject(projectId)) {
      pushToast({ tone: 'info', title: '还没有最近项目', detail: '请先新建项目或选择一个已有项目。' });
      refreshProjects();
      return;
    }
    enterProject(projectId);
  }

  function renameExistingProject(projectId: string, name: string) {
    const renamed = renameProject(projectId, name);
    if (!renamed) {
      pushToast({ tone: 'error', title: '项目名称不能为空' });
      return;
    }

    setAppState((state) => ({
      ...state,
      projects: readProjects(),
      currentProjectId: readCurrentProjectId(),
    }));
    pushToast({ tone: 'success', title: '项目已重命名', detail: renamed.name });
  }

  function requestDeleteProject(projectId: string) {
    const project = getProject(projectId);
    if (!project) {
      refreshProjects();
      return;
    }

    setDeleteTargetProject(project);
  }

  async function confirmDeleteProject() {
    if (!deleteTargetProject || deletingProjectId) {
      return;
    }

    const projectId = deleteTargetProject.id;
    const project = getProject(projectId);
    if (!project) {
      setDeleteTargetProject(undefined);
      refreshProjects();
      return;
    }

    setDeletingProjectId(projectId);
    try {
      await deleteProjectData(projectId);
      removeProject(projectId);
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
    if (deletingCurrent) {
      useWorkflowStore.getState().clearProject();
    }

    writeCurrentScreen('projects');
    setDeleteTargetProject(undefined);
    setDeletingProjectId(undefined);
    setAppState({
      projects: readProjects(),
      currentProjectId: deletingCurrent ? undefined : readCurrentProjectId(),
      screen: 'projects',
    });
    pushToast({ tone: 'success', title: '项目已删除', detail: project.name });
  }

  if (appState.screen === 'image' || appState.screen === 'video' || appState.screen === 'agent') {
    return (
      <GenerationStudio
        mode={appState.screen}
        onBackHome={openHome}
        onModeChange={switchStudioMode}
        onOpenCanvas={openProjectWorkspace}
      />
    );
  }

  if (appState.screen === 'projects') {
    return (
      <>
        <ProjectWorkspace
          projects={appState.projects}
          currentProjectId={appState.currentProjectId}
          onBackHome={openHome}
          onCreateProject={createAndEnterProject}
          onEnterProject={enterProject}
          onReturnCurrent={returnToCurrentCanvas}
          onRenameProject={renameExistingProject}
          onDeleteProject={requestDeleteProject}
        />
        {deleteTargetProject ? (
          <ProjectDeleteDialog
            project={deleteTargetProject}
            deleting={deletingProjectId === deleteTargetProject.id}
            onCancel={() => setDeleteTargetProject(undefined)}
            onConfirm={() => void confirmDeleteProject()}
          />
        ) : null}
      </>
    );
  }

  if (appState.screen === 'canvas' && appState.currentProjectId) {
    return <CanvasPage projectId={appState.currentProjectId} onBackToProjects={openProjectWorkspace} />;
  }

  return (
    <ModeLanding
      currentProjectName={currentProjectName}
      projectCount={appState.projects.length}
      onOpenMode={openMode}
    />
  );
}
