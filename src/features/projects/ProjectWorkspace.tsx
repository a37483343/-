import {
  ArrowRight,
  Check,
  Clock3,
  Download,
  FolderOpen,
  FolderPlus,
  Folders,
  Image as ImageIcon,
  Images,
  LayoutDashboard,
  Pencil,
  Plus,
  Trash2,
  Upload,
  Workflow,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { ToastViewport } from '../../components/ToastViewport';
import { useWorkflowStore } from '../../store/workflowStore';
import type { Project } from '../../types';
import { CANVAS_PROJECT_PACKAGE_EXTENSION } from '../../utils/canvasProjectPackage';
import {
  getCachedProjectPreview,
  PROJECT_PREVIEW_CHANGED_EVENT,
  refreshProjectPreview,
  type ProjectPreviewResult,
} from '../../utils/projectPreview';
import { ProjectCanvasLauncher } from './ProjectCanvasLauncher';
import { ProjectOperationsLauncher } from './ProjectOperationsLauncher';
import { ProjectWorkspaceNavigation } from './ProjectWorkspaceNavigation';

function scheduleProjectIdle(callback: () => void, timeout = 1000) {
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

function formatProjectTime(timestamp: number) {
  return new Date(timestamp).toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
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
  onExport: (projectId: string) => void;
  onDelete: (projectId: string) => void;
}

function ProjectCard({ project, selected, preview, onSelect, onEnter, onRename, onExport, onDelete }: ProjectCardProps) {
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState(project.name);

  useEffect(() => {
    if (!editingName) {
      setDraftName(project.name);
    }
  }, [editingName, project.name]);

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
        if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault();
          onSelect(project.id);
        }
      }}
    >
      <div className="project-card-icon" aria-hidden="true"><Folders size={18} /></div>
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
                  if (event.key === 'Enter') submitRename();
                  if (event.key === 'Escape') cancelRename();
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
              <button
                className="project-card-icon-button"
                type="button"
                title="重命名项目"
                onClick={() => {
                  setDraftName(project.name);
                  setEditingName(true);
                }}
              >
                <Pencil size={14} />
              </button>
            </>
          )}
        </div>
        <p className="project-card-time"><Clock3 size={14} />更新时间 {formatProjectTime(project.updatedAt)}</p>
        <div className={`project-preview ${preview?.dataUrl ? 'has-preview' : ''}`}>
          {preview?.dataUrl ? (
            <img src={preview.dataUrl} alt={`${project.name} 画布图片预览`} draggable={false} />
          ) : (
            <div className="project-preview-empty"><ImageIcon size={22} /><span>暂无画布图片</span></div>
          )}
        </div>
        <small className="project-preview-meta">
          <Images size={14} />
          <span>{preview?.imageCount ? `${preview.imageCount} 张图片 / ${preview.nodeCount} 个图片节点` : '画布图片会在这里汇总预览'}</span>
        </small>
      </div>
      <div className="project-card-actions">
        <button className="ghost-button compact-button" type="button" onClick={() => onEnter(project.id)}>
          <ArrowRight size={15} />进入画布
        </button>
        <button
          className="ghost-button compact-button"
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onExport(project.id);
          }}
        >
          <Download size={15} />导出
        </button>
        <button className="danger-button compact-button project-delete-button" type="button" onClick={() => onDelete(project.id)}>
          <Trash2 size={15} />删除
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

export function ProjectDeleteDialog({ project, deleting, onCancel, onConfirm }: ProjectDeleteDialogProps) {
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !deleting) onCancel();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [deleting, onCancel]);

  return (
    <div
      className="project-delete-dialog-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !deleting) onCancel();
      }}
    >
      <section className="project-delete-dialog" role="dialog" aria-modal="true" aria-labelledby="project-delete-dialog-title">
        <h2 id="project-delete-dialog-title">删除项目</h2>
        <p>确定要删除该项目吗？</p>
        <small>「{project.name}」的画布数据和本地图片会一起删除。</small>
        <div className="project-delete-dialog-actions">
          <button className="ghost-button compact-button" type="button" disabled={deleting} onClick={onCancel}>取消</button>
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
  onCreateProject: () => void;
  onCreateImageProject: () => void;
  onImportProjectPackage: (file: File) => void;
  onOpenAssetLibrary: () => void;
  onOpenCanvasWorkspace: (projectId: string) => void;
  onOpenImageStudio: (projectId: string) => void;
  onOpenVideoStudio: (projectId: string) => void;
  onOpenSettings: (projectId: string) => void;
  onOpenSkillDeveloper?: () => void;
  onEnterProject: (projectId: string) => void;
  onReturnCurrent: () => void;
  onRenameProject: (projectId: string, name: string) => void;
  onExportProject: (projectId: string) => void;
  onDeleteProject: (projectId: string) => void;
}

export function ProjectWorkspace({
  projects,
  currentProjectId,
  onCreateProject,
  onCreateImageProject,
  onImportProjectPackage,
  onOpenAssetLibrary,
  onOpenCanvasWorkspace,
  onOpenImageStudio,
  onOpenVideoStudio,
  onOpenSettings,
  onOpenSkillDeveloper,
  onEnterProject,
  onReturnCurrent,
  onRenameProject,
  onExportProject,
  onDeleteProject,
}: ProjectWorkspaceProps) {
  const importInputRef = useRef<HTMLInputElement>(null);
  const imageProviders = useWorkflowStore((state) => state.imageProviders);
  const activeImageProviderId = useWorkflowStore((state) => state.activeImageProviderId);
  const [selectedProjectId, setSelectedProjectId] = useState<string | undefined>(() => (
    currentProjectId && projects.some((project) => project.id === currentProjectId)
      ? currentProjectId
      : projects[0]?.id
  ));
  const [projectPreviews, setProjectPreviews] = useState<Record<string, ProjectPreviewResult>>(
    () => cachedPreviewsForProjects(projects),
  );
  const currentProject = useMemo(
    () => projects.find((project) => project.id === currentProjectId),
    [currentProjectId, projects],
  );
  const selectedProject = useMemo(
    () => projects.find((project) => project.id === selectedProjectId),
    [projects, selectedProjectId],
  );
  const workspaceProject = selectedProject ?? currentProject;
  const activeImageProvider = imageProviders.find((provider) => provider.id === activeImageProviderId);
  const providerReady = activeImageProviderId === 'codex-sidecar' || Boolean(
    activeImageProvider?.baseUrl.trim() && activeImageProvider?.apiKey.trim(),
  );

  useEffect(() => {
    setSelectedProjectId((current) => (
      current && projects.some((project) => project.id === current)
        ? current
        : currentProjectId && projects.some((project) => project.id === currentProjectId)
          ? currentProjectId
          : projects[0]?.id
    ));
  }, [currentProjectId, projects]);

  useEffect(() => {
    setProjectPreviews((previous) => ({ ...previous, ...cachedPreviewsForProjects(projects) }));
  }, [projects]);

  useEffect(() => {
    let cancelled = false;
    const cancelPreviewRefreshes = projects.map((project) => scheduleProjectIdle(() => {
      void refreshProjectPreview(project.id).then((preview) => {
        if (!cancelled) {
          setProjectPreviews((previous) => ({ ...previous, [project.id]: preview }));
        }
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
      if (!detail?.projectId || !detail.preview || !projectIds.has(detail.projectId)) return;
      setProjectPreviews((previous) => ({ ...previous, [detail.projectId as string]: detail.preview as ProjectPreviewResult }));
    }
    window.addEventListener(PROJECT_PREVIEW_CHANGED_EVENT, handlePreviewChanged);
    return () => window.removeEventListener(PROJECT_PREVIEW_CHANGED_EVENT, handlePreviewChanged);
  }, [projects]);

  function handleProjectPackageInput(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (file) onImportProjectPackage(file);
  }

  return (
    <main className="project-workspace-shell project-hub-shell">
      <section className="project-workspace-panel project-hub-frame">
        <input
          ref={importInputRef}
          type="file"
          accept={`application/json,.json,${CANVAS_PROJECT_PACKAGE_EXTENSION}`}
          hidden
          onChange={handleProjectPackageInput}
        />
        <ProjectWorkspaceNavigation
          hasProject={Boolean(workspaceProject)}
          projectName={workspaceProject?.name}
          onOpenCanvas={() => workspaceProject ? onOpenCanvasWorkspace(workspaceProject.id) : onReturnCurrent()}
          onOpenImageStudio={() => workspaceProject && onOpenImageStudio(workspaceProject.id)}
          onOpenVideoStudio={() => workspaceProject && onOpenVideoStudio(workspaceProject.id)}
          onOpenAssetLibrary={onOpenAssetLibrary}
          onOpenSettings={() => workspaceProject && onOpenSettings(workspaceProject.id)}
          onOpenSkillDeveloper={onOpenSkillDeveloper}
        />

        <div className="project-hub-workspace">
          <header className="project-workspace-header project-hub-header">
            <div className="project-workspace-title">
              <span className="project-workspace-title-icon" aria-hidden="true"><LayoutDashboard size={20} /></span>
              <div><h1>项目工作台</h1><p>管理项目，随时进入无限画布或运营工具</p></div>
            </div>
            <div className="project-workspace-actions">
              <button
                className="ghost-button project-canvas-return"
                type="button"
                onClick={() => workspaceProject ? onEnterProject(workspaceProject.id) : onCreateProject()}
              >
                <Workflow size={16} />打开无限画布
              </button>
              <button className="ghost-button" type="button" onClick={onOpenAssetLibrary}><Images size={16} />资产库</button>
              <button className="ghost-button" type="button" onClick={() => importInputRef.current?.click()}><Upload size={16} />导入项目包</button>
              <button className="primary-button" type="button" onClick={onCreateProject}><Plus size={16} />新建项目</button>
            </div>
          </header>

          <div className="project-hub-content">
            <div className="project-hub-section-heading project-hub-core-heading">
              <div><h2>核心工作区</h2><span>项目的自由创作空间，节点、素材和生成结果都在这里沉淀</span></div>
            </div>

            <ProjectCanvasLauncher
              project={workspaceProject}
              preview={workspaceProject ? projectPreviews[workspaceProject.id] : undefined}
              onOpen={() => workspaceProject && onOpenCanvasWorkspace(workspaceProject.id)}
              onCreateAndOpen={onCreateProject}
            />

            <div className="project-hub-section-heading">
              <div><h2>运营工具</h2><span>选择工具后直接进入对应任务，无需先打开画布节点</span></div>
              <button type="button" onClick={() => workspaceProject && onOpenImageStudio(workspaceProject.id)}>管理全部工具</button>
            </div>

            <ProjectOperationsLauncher
              project={workspaceProject}
              preview={workspaceProject ? projectPreviews[workspaceProject.id] : undefined}
              providerReady={providerReady}
              onOpen={() => workspaceProject && onOpenImageStudio(workspaceProject.id)}
              onCreateAndOpen={onCreateImageProject}
            />

            <div className="project-hub-section-heading project-hub-project-heading">
              <div><h2>最近项目</h2><span>{projects.length} 个本地项目</span></div>
            </div>

            <div className="project-workspace-grid project-hub-project-grid">
              <aside className="project-stat-card">
                <div className="project-stat-card-icon" aria-hidden="true"><FolderPlus size={19} /></div>
                <span><LayoutDashboard size={14} />项目概览</span>
                <strong>{projects.length}</strong>
                <small><Folders size={14} />本地项目</small>
                {workspaceProject ? (
                  <em><FolderOpen size={14} />当前选择：{workspaceProject.name}</em>
                ) : (
                  <em><FolderPlus size={14} />请选择或新建项目</em>
                )}
              </aside>
              <div className="project-list">
                {projects.length ? projects.map((project) => (
                  <ProjectCard
                    key={project.id}
                    project={project}
                    selected={project.id === selectedProjectId}
                    preview={projectPreviews[project.id]}
                    onSelect={setSelectedProjectId}
                    onEnter={onEnterProject}
                    onRename={onRenameProject}
                    onExport={onExportProject}
                    onDelete={onDeleteProject}
                  />
                )) : (
                  <div className="project-empty-state">
                    <span className="project-empty-icon" aria-hidden="true"><FolderPlus size={28} /></span>
                    <h2>还没有本地项目</h2>
                    <p>新建项目后可直接进入无限画布，也可以从运营生图工作台开始任务。</p>
                    <button className="primary-button" type="button" onClick={onCreateProject}><Plus size={16} />新建项目</button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>
      <ToastViewport />
    </main>
  );
}
