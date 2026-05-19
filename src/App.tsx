import { ArrowRight, BriefcaseBusiness, Clock3, FolderOpen, House, Plus, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { ToastViewport } from './components/ToastViewport';
import { WorkflowCanvas } from './components/WorkflowCanvas';
import { useToastStore } from './store/toastStore';
import { useWorkflowStore } from './store/workflowStore';
import type { Project } from './types';
import {
  type AppView,
  createProject,
  deleteProjectData,
  ensureProjectMigration,
  getProject,
  readCurrentProjectId,
  readCurrentView,
  readProjects,
  removeProject,
  writeCurrentProjectId,
  writeCurrentView,
} from './utils/projectStorage';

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
  const view: AppView = readCurrentView() === 'canvas' && hasCurrentProject ? 'canvas' : 'projects';

  if (!hasCurrentProject) {
    writeCurrentProjectId(undefined);
    writeCurrentView('projects');
  }

  return {
    projects,
    currentProjectId: hasCurrentProject ? currentProjectId : undefined,
    view,
  };
}

interface ProjectCardProps {
  project: Project;
  selected: boolean;
  onEnter: (projectId: string) => void;
  onDelete: (projectId: string) => void;
}

function ProjectCard({ project, selected, onEnter, onDelete }: ProjectCardProps) {
  return (
    <article className={`project-card ${selected ? 'is-current' : ''}`}>
      <div className="project-card-icon" aria-hidden="true">
        <BriefcaseBusiness size={18} />
      </div>
      <div className="project-card-main">
        <h2>{project.name}</h2>
        <p>
          <Clock3 size={14} />
          更新时间 {formatProjectTime(project.updatedAt)}
        </p>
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

interface ProjectWorkspaceProps {
  projects: Project[];
  currentProjectId?: string;
  onCreateProject: () => void;
  onEnterProject: (projectId: string) => void;
  onReturnCurrent: () => void;
  onDeleteProject: (projectId: string) => void;
}

function ProjectWorkspace({
  projects,
  currentProjectId,
  onCreateProject,
  onEnterProject,
  onReturnCurrent,
  onDeleteProject,
}: ProjectWorkspaceProps) {
  const currentProject = useMemo(
    () => projects.find((project) => project.id === currentProjectId),
    [currentProjectId, projects],
  );

  return (
    <main className="project-workspace-shell">
      <section className="project-workspace-panel">
        <header className="project-workspace-header">
          <div>
            <h1>项目工作台</h1>
            <p>每个项目都有独立画布、历史记录和节点状态</p>
          </div>
          <div className="project-workspace-actions">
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
            <span>启动页面</span>
            <strong>{projects.length}</strong>
            <small>本地项目</small>
            {currentProject ? <em>当前项目：{currentProject.name}</em> : <em>请选择或新建项目</em>}
          </aside>

          <div className="project-list">
            {projects.length ? (
              projects.map((project) => (
                <ProjectCard
                  key={project.id}
                  project={project}
                  selected={project.id === currentProjectId}
                  onEnter={onEnterProject}
                  onDelete={onDeleteProject}
                />
              ))
            ) : (
              <div className="project-empty-state">
                <House size={28} />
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
  }, [loadProject, projectId]);

  return (
    <main className="app-shell app-shell--canvas-first">
      <div className="canvas-project-switch canvas-float">
        <button className="ghost-button compact-button" type="button" onClick={onBackToProjects}>
          <House size={15} />
          项目工作台
        </button>
        <span>{project?.name ?? '当前项目'}</span>
      </div>
      <WorkflowCanvas />
      <ToastViewport />
    </main>
  );
}

export default function App() {
  const [appState, setAppState] = useState(getInitialAppState);
  const pushToast = useToastStore((state) => state.pushToast);

  function refreshProjects() {
    setAppState((state) => ({
      ...state,
      projects: readProjects(),
      currentProjectId: readCurrentProjectId(),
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
    setAppState((state) => ({
      ...state,
      view: 'canvas',
      currentProjectId: projectId,
    }));
  }

  function createAndEnterProject() {
    const project = createProject();
    useWorkflowStore.getState().resetForProject(project.id);
    setAppState({
      projects: readProjects(),
      currentProjectId: project.id,
      view: 'canvas',
    });
    writeCurrentView('canvas');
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

  async function deleteProject(projectId: string) {
    const project = getProject(projectId);
    if (!project) {
      refreshProjects();
      return;
    }

    const confirmed = window.confirm(`确定删除「${project.name}」吗？该项目的画布数据和本地图片会一起删除。`);
    if (!confirmed) {
      return;
    }

    await deleteProjectData(projectId);
    removeProject(projectId);

    const deletingCurrent = appState.currentProjectId === projectId;
    if (deletingCurrent) {
      useWorkflowStore.getState().clearProject();
    }

    setAppState({
      projects: readProjects(),
      currentProjectId: deletingCurrent ? undefined : readCurrentProjectId(),
      view: deletingCurrent ? 'projects' : appState.view,
    });
    pushToast({ tone: 'success', title: '项目已删除' });
  }

  function backToProjects() {
    writeCurrentView('projects');
    setAppState((state) => ({
      ...state,
      view: 'projects',
      projects: readProjects(),
    }));
  }

  if (appState.view === 'canvas' && appState.currentProjectId) {
    return <CanvasPage projectId={appState.currentProjectId} onBackToProjects={backToProjects} />;
  }

  return (
    <ProjectWorkspace
      projects={appState.projects}
      currentProjectId={appState.currentProjectId}
      onCreateProject={createAndEnterProject}
      onEnterProject={enterProject}
      onReturnCurrent={returnToCurrentCanvas}
      onDeleteProject={(projectId) => void deleteProject(projectId)}
    />
  );
}
