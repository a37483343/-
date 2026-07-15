import {
  ArrowRight,
  BookOpen,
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
  Settings2,
  Trash2,
  Upload,
  Workflow,
  X,
} from 'lucide-react';
import { Component, lazy, Suspense, useEffect, useMemo, useRef, useState, type ChangeEvent, type ErrorInfo, type ReactNode } from 'react';
import type { StudioMode } from './components/GenerationStudio';
import { CanvasWorkspaceRail, type WorkspaceView } from './components/canvas/CanvasWorkspaceRail';
import { ToastViewport } from './components/ToastViewport';
import { WorkflowCanvas } from './components/WorkflowCanvas';
import { useToastStore } from './store/toastStore';
import { useWorkflowStore } from './store/workflowStore';
import { hasPendingWorkflowPersistence } from './store/workflow/workflowPersistence';
import type { Project } from './types';
import { canvasProjectRepository } from './utils/projectRepository';
import {
  CANVAS_PROJECT_PACKAGE_EXTENSION,
  downloadCanvasProjectPackage,
  importCanvasProjectPackage,
} from './utils/canvasProjectPackage';
import {
  CANVAS_ASSET_LIBRARY_CATEGORIES,
  CANVAS_ASSET_LIBRARY_CATEGORY_LABELS,
  deleteCanvasAssetLibraryAsset,
  listCanvasAssetLibraryItems,
  updateCanvasAssetLibraryMetadata,
  type CanvasAssetLibraryCategory,
  type CanvasAssetLibraryItem,
} from './utils/canvasAssetLibrary';
import { broadcastProjectsChanged, subscribeCanvasProjectSync } from './utils/projectSync';
import {
  getCachedProjectPreview,
  PROJECT_PREVIEW_CHANGED_EVENT,
  refreshProjectPreview,
  type ProjectPreviewResult,
} from './utils/projectPreview';
import { readStorage, writeStorage } from './utils/storage';

type AppScreen = 'projects' | WorkspaceView | 'agent';
const CURRENT_SCREEN_KEY = 'dark-ai-current-screen-v1';
const CANVAS_THEME_MODE_KEY = 'dark-ai-canvas-theme-mode-v1';
const projectRepository = canvasProjectRepository;

const LazyGenerationStudio = lazy(async () => {
  const module = await import('./components/GenerationStudio');
  return { default: module.GenerationStudio };
});
const LazyKnowledgeBasePanel = lazy(async () => {
  const module = await import('./components/KnowledgeBasePanel');
  return { default: module.KnowledgeBasePanel };
});
const LazyApiSettingsPanel = lazy(async () => {
  const module = await import('./components/canvas/nodes/api/ApiSettingsPanel');
  return { default: module.ApiSettingsPanel };
});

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

function writeCurrentScreen(screen: AppScreen) {
  writeStorage(CURRENT_SCREEN_KEY, screen);
}

function readCurrentScreen(hasCurrentProject: boolean): AppScreen {
  if (!hasCurrentProject) {
    return 'projects';
  }
  const screen = readStorage<unknown>(CURRENT_SCREEN_KEY, 'canvas');
  return screen === 'projects' ||
    screen === 'canvas' ||
    screen === 'image' ||
    screen === 'video' ||
    screen === 'agent' ||
    screen === 'assets' ||
    screen === 'knowledge' ||
    screen === 'settings'
    ? screen
    : 'canvas';
}

function syncCanvasThemeDataset() {
  const themeMode = readStorage<'dark' | 'light'>(CANVAS_THEME_MODE_KEY, 'dark') === 'dark' ? 'dark' : 'light';
  document.documentElement.dataset.canvasTheme = themeMode;
  document.body.dataset.canvasTheme = themeMode;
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

function getInitialAppState(): {
  projects: Project[];
  currentProjectId?: string;
  screen: AppScreen;
} {
  const projects = projectRepository.ensureProjectMigration();
  const currentProjectId = projectRepository.readCurrentProjectId();
  const hasCurrentProject = Boolean(currentProjectId && projects.some((project) => project.id === currentProjectId));

  if (!hasCurrentProject) {
    projectRepository.writeCurrentProjectId(undefined);
    projectRepository.writeCurrentView('projects');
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
        <button
          className="ghost-button compact-button"
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onExport(project.id);
          }}
        >
          <Download size={15} />
          导出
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

interface AssetLibraryDialogProps {
  onClose: () => void;
  onToast: (toast: { tone: 'success' | 'error' | 'info'; title: string; detail?: string }) => void;
  embedded?: boolean;
}

function assetLibraryPreviewSource(item: CanvasAssetLibraryItem) {
  return item.asset.previewDataUrl ?? item.asset.thumbnailDataUrl ?? item.asset.dataUrl;
}

function assetLibraryProjectNames(item: CanvasAssetLibraryItem) {
  return item.references.projects.map((project) => project.name).join('，');
}

function AssetLibraryDialog({ onClose, onToast, embedded = false }: AssetLibraryDialogProps) {
  const [items, setItems] = useState<CanvasAssetLibraryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<CanvasAssetLibraryCategory | 'all'>('all');
  const [deletingAssetId, setDeletingAssetId] = useState<string>();

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(undefined);
    void listCanvasAssetLibraryItems()
      .then((nextItems) => {
        if (!cancelled) {
          setItems(nextItems);
        }
      })
      .catch((loadError) => {
        if (!cancelled) {
          setError(loadError instanceof Error ? loadError.message : '无法读取本地资产库。');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const filteredItems = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return items.filter((item) => {
      if (categoryFilter !== 'all' && item.metadata.category !== categoryFilter) {
        return false;
      }
      if (!normalizedQuery) {
        return true;
      }
      return [
        item.asset.name,
        item.asset.id,
        item.metadata.source,
        item.metadata.note,
        CANVAS_ASSET_LIBRARY_CATEGORY_LABELS[item.metadata.category],
        assetLibraryProjectNames(item),
      ].some((value) => value?.toLowerCase().includes(normalizedQuery));
    });
  }, [categoryFilter, items, query]);

  function changeCategory(item: CanvasAssetLibraryItem, category: CanvasAssetLibraryCategory) {
    const metadata = updateCanvasAssetLibraryMetadata(item.asset.id, { category });
    setItems((current) => current.map((candidate) => (
      candidate.asset.id === item.asset.id ? { ...candidate, metadata } : candidate
    )));
  }

  async function deleteAsset(item: CanvasAssetLibraryItem) {
    if (item.references.refCount) {
      onToast({ tone: 'info', title: '图片仍在使用', detail: '请先从项目节点里移除引用，再删除资产。' });
      return;
    }
    setDeletingAssetId(item.asset.id);
    try {
      await deleteCanvasAssetLibraryAsset(item.asset.id);
      setItems((current) => current.filter((candidate) => candidate.asset.id !== item.asset.id));
      onToast({ tone: 'success', title: '资产已删除', detail: item.asset.name });
    } catch (deleteError) {
      onToast({
        tone: 'error',
        title: '资产删除失败',
        detail: deleteError instanceof Error ? deleteError.message : '无法删除本地图片资产。',
      });
    } finally {
      setDeletingAssetId(undefined);
    }
  }

  return (
    <div
      className={embedded ? 'asset-library-embedded' : 'asset-library-dialog-backdrop'}
      role={embedded ? undefined : 'presentation'}
      onMouseDown={(event) => {
        if (!embedded && event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <section
        className="asset-library-dialog"
        role={embedded ? 'region' : 'dialog'}
        aria-modal={embedded ? undefined : true}
        aria-labelledby="asset-library-title"
      >
        <header className="asset-library-dialog-header">
          <div>
            <span className="asset-library-dialog-icon" aria-hidden="true">
              <Images size={18} />
            </span>
            <div>
              <h2 id="asset-library-title">资产库</h2>
              <p>{items.length} 个图片资产 / {items.filter((item) => item.references.refCount > 0).length} 个正在使用</p>
            </div>
          </div>
          <button className="project-card-icon-button" type="button" title="关闭资产库" onClick={onClose}>
            <X size={16} />
          </button>
        </header>

        <div className="asset-library-toolbar">
          <label>
            <span>搜索</span>
            <input value={query} placeholder="名称、ID、分类或项目" onChange={(event) => setQuery(event.target.value)} />
          </label>
          <label>
            <span>分类</span>
            <select
              value={categoryFilter}
              onChange={(event) => setCategoryFilter(event.target.value as CanvasAssetLibraryCategory | 'all')}
            >
              <option value="all">全部分类</option>
              {CANVAS_ASSET_LIBRARY_CATEGORIES.map((category) => (
                <option key={category} value={category}>{CANVAS_ASSET_LIBRARY_CATEGORY_LABELS[category]}</option>
              ))}
            </select>
          </label>
        </div>

        {error ? <div className="asset-library-state is-error">{error}</div> : null}
        {loading ? <div className="asset-library-state">正在读取资产库...</div> : null}
        {!loading && !error && !filteredItems.length ? (
          <div className="asset-library-state">暂无匹配资产。</div>
        ) : null}

        <div className="asset-library-grid">
          {filteredItems.map((item) => (
            <article key={item.asset.id} className="asset-library-card">
              <div className="asset-library-card-preview">
                <img src={assetLibraryPreviewSource(item)} alt={item.asset.name} loading="lazy" draggable={false} />
              </div>
              <div className="asset-library-card-body">
                <strong title={item.asset.name}>{item.asset.name}</strong>
                <small>{item.asset.width && item.asset.height ? `${item.asset.width} × ${item.asset.height}` : item.asset.mimeType}</small>
                <span title={assetLibraryProjectNames(item) || '未被项目引用'}>
                  {item.references.refCount ? `引用 ${item.references.refCount} 个项目` : '未引用'}
                </span>
              </div>
              <div className="asset-library-card-actions">
                <select
                  value={item.metadata.category}
                  onChange={(event) => changeCategory(item, event.target.value as CanvasAssetLibraryCategory)}
                >
                  {CANVAS_ASSET_LIBRARY_CATEGORIES.map((category) => (
                    <option key={category} value={category}>{CANVAS_ASSET_LIBRARY_CATEGORY_LABELS[category]}</option>
                  ))}
                </select>
                <button
                  className="danger-button compact-button"
                  type="button"
                  disabled={Boolean(item.references.refCount) || deletingAssetId === item.asset.id}
                  title={item.references.refCount ? '该图片仍被项目引用' : '删除资产'}
                  onClick={() => void deleteAsset(item)}
                >
                  <Trash2 size={14} />
                  删除
                </button>
              </div>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}

interface ProjectWorkspaceProps {
  projects: Project[];
  currentProjectId?: string;
  onCreateProject: () => void;
  onImportProjectPackage: (file: File) => void;
  onOpenAssetLibrary: () => void;
  onEnterProject: (projectId: string) => void;
  onReturnCurrent: () => void;
  onRenameProject: (projectId: string, name: string) => void;
  onExportProject: (projectId: string) => void;
  onDeleteProject: (projectId: string) => void;
}

function ProjectWorkspace({
  projects,
  currentProjectId,
  onCreateProject,
  onImportProjectPackage,
  onOpenAssetLibrary,
  onEnterProject,
  onReturnCurrent,
  onRenameProject,
  onExportProject,
  onDeleteProject,
}: ProjectWorkspaceProps) {
  const importInputRef = useRef<HTMLInputElement>(null);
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

  function handleProjectPackageInput(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (file) {
      onImportProjectPackage(file);
    }
  }

  return (
    <main className="project-workspace-shell">
      <section className="project-workspace-panel">
        <input
          ref={importInputRef}
          type="file"
          accept={`application/json,.json,${CANVAS_PROJECT_PACKAGE_EXTENSION}`}
          hidden
          onChange={handleProjectPackageInput}
        />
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
            <button className="ghost-button" type="button" onClick={onReturnCurrent}>
              <FolderOpen size={16} />
              返回当前画布
            </button>
            <button className="ghost-button" type="button" onClick={onOpenAssetLibrary}>
              <Images size={16} />
              资产库
            </button>
            <button className="ghost-button" type="button" onClick={() => importInputRef.current?.click()}>
              <Upload size={16} />
              导入项目包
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
                  onExport={onExportProject}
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

function CanvasPage({
  projectId,
  onBackToProjects,
  onOpenCanvas,
  onOpenImageStudio,
  onOpenVideoStudio,
  onOpenAssetLibrary,
  onOpenKnowledge,
  onOpenSettings,
}: {
  projectId: string;
  onBackToProjects: () => void;
  onOpenCanvas: () => void;
  onOpenImageStudio: () => void;
  onOpenVideoStudio: () => void;
  onOpenAssetLibrary: () => void;
  onOpenKnowledge: () => void;
  onOpenSettings: () => void;
}) {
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

interface WorkspaceNavigationCallbacks {
  onOpenProjects: () => void;
  onOpenCanvas: () => void;
  onOpenImageStudio: () => void;
  onOpenVideoStudio: () => void;
  onOpenAssetLibrary: () => void;
  onOpenKnowledge: () => void;
  onOpenSettings: () => void;
}

function WorkspaceUtilityPage({
  screen,
  projectId,
  projectName,
  navigation,
  onToast,
}: {
  screen: Extract<WorkspaceView, 'assets' | 'knowledge' | 'settings'>;
  projectId: string;
  projectName?: string;
  navigation: WorkspaceNavigationCallbacks;
  onToast: (toast: { tone: 'success' | 'error' | 'info'; title: string; detail?: string }) => void;
}) {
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

export default function App() {
  const [appState, setAppState] = useState(getInitialAppState);
  const [deleteTargetProject, setDeleteTargetProject] = useState<Project>();
  const [deletingProjectId, setDeletingProjectId] = useState<string>();
  const [assetLibraryOpen, setAssetLibraryOpen] = useState(false);
  const remoteSaveNoticeRef = useRef<Record<string, number>>({});
  const pushToast = useToastStore((state) => state.pushToast);
  const loadProject = useWorkflowStore((state) => state.loadProject);
  const currentProjectName = useMemo(
    () => appState.projects.find((project) => project.id === appState.currentProjectId)?.name,
    [appState.currentProjectId, appState.projects],
  );

  useEffect(() => {
    syncCanvasThemeDataset();
  }, []);

  useEffect(() => {
    const projectId = appState.currentProjectId;
    if (!projectId || appState.screen === 'projects') {
      return;
    }
    if (useWorkflowStore.getState().currentProjectId !== projectId) {
      loadProject(projectId);
    }
    projectRepository.writeCurrentProjectId(projectId);
    projectRepository.writeCurrentView('canvas');
  }, [appState.currentProjectId, appState.screen, loadProject]);

  useEffect(() => {
    return subscribeCanvasProjectSync((message) => {
      setAppState((state) => ({
        ...state,
        projects: projectRepository.readProjects(),
        currentProjectId: projectRepository.readCurrentProjectId() ?? state.currentProjectId,
      }));

      if (message.type !== 'project-saved') {
        return;
      }

      const currentProjectId = useWorkflowStore.getState().currentProjectId;
      if (!currentProjectId || currentProjectId !== message.projectId) {
        return;
      }

      const noticeKey = `${message.projectId}:${message.revision ?? message.updatedAt}`;
      if (remoteSaveNoticeRef.current[noticeKey]) {
        return;
      }
      remoteSaveNoticeRef.current[noticeKey] = Date.now();

      const hasLocalPendingSave = hasPendingWorkflowPersistence(message.projectId);
      pushToast({
        tone: 'info',
        title: hasLocalPendingSave ? '当前项目在其他窗口也更新了' : '项目已在其他窗口保存',
        detail: hasLocalPendingSave
          ? '当前窗口还有未保存修改，请确认后再重新进入项目。'
          : '返回项目工作台或重新进入项目可加载最新版本。',
      });
    });
  }, [pushToast]);

  function refreshProjects() {
    setAppState((state) => ({
      ...state,
      projects: projectRepository.readProjects(),
      currentProjectId: projectRepository.readCurrentProjectId(),
    }));
  }

  function openProjectWorkspace() {
    projectRepository.writeCurrentView('projects');
    writeCurrentScreen('projects');
    setAppState((state) => ({
      ...state,
      projects: projectRepository.readProjects(),
      currentProjectId: projectRepository.readCurrentProjectId(),
      screen: 'projects',
    }));
  }

  function openAssetLibraryDialog() {
    useWorkflowStore.getState().persistCanvasState();
    setAssetLibraryOpen(true);
  }

  function openWorkspaceScreen(screen: WorkspaceView) {
    const projectId = appState.currentProjectId ?? projectRepository.readCurrentProjectId();
    if (!projectId || !projectRepository.getProject(projectId)) {
      openProjectWorkspace();
      return;
    }
    useWorkflowStore.getState().persistCanvasState();
    projectRepository.writeCurrentProjectId(projectId);
    projectRepository.writeCurrentView('canvas');
    writeCurrentScreen(screen);
    setAppState((state) => ({
      ...state,
      currentProjectId: projectId,
      screen,
    }));
  }

  function openStudio(mode: StudioMode) {
    if (mode === 'image' || mode === 'video') {
      openWorkspaceScreen(mode);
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
    setAppState((state) => ({
      ...state,
      screen: 'canvas',
      currentProjectId: projectId,
    }));
  }

  function createAndEnterProject() {
    const project = projectRepository.createProject();
    useWorkflowStore.getState().resetForProject(project.id);
    broadcastProjectsChanged();
    setAppState({
      projects: projectRepository.readProjects(),
      currentProjectId: project.id,
      screen: 'canvas',
    });
    projectRepository.writeCurrentView('canvas');
    writeCurrentScreen('canvas');
  }

  async function exportExistingProject(projectId: string) {
    const project = projectRepository.getProject(projectId);
    if (!project) {
      pushToast({ tone: 'error', title: '项目不存在', detail: '该项目可能已经被删除。' });
      refreshProjects();
      return;
    }

    const workflow = useWorkflowStore.getState();
    if (workflow.currentProjectId === projectId) {
      workflow.persistCanvasState();
    }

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
      currentProjectId: projectRepository.readCurrentProjectId(),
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

  async function confirmDeleteProject() {
    if (!deleteTargetProject || deletingProjectId) {
      return;
    }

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
    if (deletingCurrent) {
      useWorkflowStore.getState().clearProject();
    }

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
    onOpenAssetLibrary: () => openWorkspaceScreen('assets'),
    onOpenKnowledge: () => openWorkspaceScreen('knowledge'),
    onOpenSettings: () => openWorkspaceScreen('settings'),
  };

  if (
    appState.currentProjectId &&
    (appState.screen === 'image' || appState.screen === 'video' || appState.screen === 'agent')
  ) {
    return (
      <Suspense fallback={<main className="app-shell app-shell--canvas-first" aria-busy="true" />}>
        <LazyGenerationStudio
          mode={appState.screen}
          projectName={currentProjectName}
          onOpenProjects={workspaceNavigation.onOpenProjects}
          onModeChange={openStudio}
          onOpenCanvas={workspaceNavigation.onOpenCanvas}
          onOpenAssetLibrary={workspaceNavigation.onOpenAssetLibrary}
          onOpenKnowledge={workspaceNavigation.onOpenKnowledge}
          onOpenSettings={workspaceNavigation.onOpenSettings}
        />
      </Suspense>
    );
  }

  if (
    appState.currentProjectId &&
    (appState.screen === 'assets' || appState.screen === 'knowledge' || appState.screen === 'settings')
  ) {
    return (
      <WorkspaceUtilityPage
        screen={appState.screen}
        projectId={appState.currentProjectId}
        projectName={currentProjectName}
        navigation={workspaceNavigation}
        onToast={pushToast}
      />
    );
  }

  if (appState.screen === 'projects' || !appState.currentProjectId) {
    return (
      <>
        <ProjectWorkspace
          projects={appState.projects}
          currentProjectId={appState.currentProjectId}
          onCreateProject={createAndEnterProject}
          onImportProjectPackage={(file) => void importProjectPackageFile(file)}
          onOpenAssetLibrary={openAssetLibraryDialog}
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
            onCancel={() => setDeleteTargetProject(undefined)}
            onConfirm={() => void confirmDeleteProject()}
          />
        ) : null}
        {assetLibraryOpen ? (
          <AssetLibraryDialog onClose={() => setAssetLibraryOpen(false)} onToast={pushToast} />
        ) : null}
      </>
    );
  }

  return (
    <CanvasPage
      projectId={appState.currentProjectId}
      onBackToProjects={workspaceNavigation.onOpenProjects}
      onOpenCanvas={workspaceNavigation.onOpenCanvas}
      onOpenImageStudio={workspaceNavigation.onOpenImageStudio}
      onOpenVideoStudio={workspaceNavigation.onOpenVideoStudio}
      onOpenAssetLibrary={workspaceNavigation.onOpenAssetLibrary}
      onOpenKnowledge={workspaceNavigation.onOpenKnowledge}
      onOpenSettings={workspaceNavigation.onOpenSettings}
    />
  );
}
