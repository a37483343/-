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
  Search,
  Sparkles,
  Trash2,
  Upload,
  Video,
  Workflow,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { ToastViewport } from '../../components/ToastViewport';
import { useWorkflowStore } from '../../store/workflowStore';
import type { CanvasNodeData, Project } from '../../types';
import { CANVAS_PROJECT_PACKAGE_EXTENSION } from '../../utils/canvasProjectPackage';
import { getImageAssetThumbnail } from '../../utils/assetRepository';
import {
  getCachedProjectPreview,
  PROJECT_PREVIEW_CHANGED_EVENT,
  refreshProjectPreview,
  type ProjectPreviewResult,
} from '../../utils/projectPreview';
import { ProjectCanvasLauncher } from './ProjectCanvasLauncher';
import { ProjectOperationsLauncher } from './ProjectOperationsLauncher';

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

const landingDemoPreview: ProjectPreviewResult = {
  dataUrl: '/demo/reference-a-source.png',
  imageCount: 56,
  nodeCount: 27,
};

interface OperationsResultPreview {
  assetId: string;
  dataUrl: string;
  name: string;
}

function isImageOperationsNode(node: CanvasNodeData) {
  return node.generationConfig?.mode === 'image' && Boolean(node.generationConfig.imageSkill);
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
function LandingDemoProjectCards({ onCreateProject, onCreateImageProject }: Pick<ProjectWorkspaceProps, 'onCreateProject' | 'onCreateImageProject'>) {
  const demoProjects = [
    ['夏日饮品视觉探索', '当前项目 · 18:44 更新'],
    ['运动耳机内容方案', '已归档 · 07/30 更新'],
    ['智能保温杯商品页', '已归档 · 07/20 更新'],
  ] as const;

  return (
    <>
      {demoProjects.map(([name, meta], index) => (
        <article className={`project-card project-demo-card ${index === 0 ? 'is-current' : ''}`} key={name}>
          <div className="project-card-icon" aria-hidden="true"><Folders size={18} /></div>
          <div className="project-card-main">
            <div className="project-card-title-row"><h2>{name}</h2><span className="project-demo-open">打开 →</span></div>
            <p className="project-card-time"><Clock3 size={14} />{meta}</p>
            <div className="project-preview has-preview">
              <img src="/demo/reference-a-source.png" alt={`${name} 示例预览`} draggable={false} />
            </div>
            <small className="project-preview-meta"><Images size={14} /><span>56 张图片 / 27 个画布节点</span></small>
          </div>
          <div className="project-card-actions">
            <button className="ghost-button compact-button" type="button" onClick={onCreateProject}><ArrowRight size={15} />进入画布</button>
            <button className="ghost-button compact-button" type="button" onClick={onCreateImageProject}><Sparkles size={15} />开始运营</button>
          </div>
        </article>
      ))}
    </>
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
  onEnterProject,
  onReturnCurrent,
  onRenameProject,
  onExportProject,
  onDeleteProject,
}: ProjectWorkspaceProps) {
  const importInputRef = useRef<HTMLInputElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const canvasNodes = useWorkflowStore((state) => state.canvasNodes);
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
  const [operationsResultPreviews, setOperationsResultPreviews] = useState<OperationsResultPreview[]>([]);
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
  const operationsResultIds = useMemo(() => {
    const assetIds = canvasNodes
      .filter(isImageOperationsNode)
      .flatMap((node) => [
        ...(node.generationHistory ?? [])
          .filter((item) => item.status === 'success' && item.mediaType !== 'video' && item.assetId)
          .map((item) => item.assetId),
        ...(node.outputAssetIds ?? []),
      ]);
    return Array.from(new Set(assetIds)).slice(0, 6);
  }, [canvasNodes]);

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
    if (!operationsResultIds.length) {
      setOperationsResultPreviews([]);
      return () => {
        cancelled = true;
      };
    }
    void Promise.all(operationsResultIds.map(async (assetId) => {
      const asset = await getImageAssetThumbnail(assetId);
      return asset ? { assetId, dataUrl: asset.dataUrl, name: asset.name } : undefined;
    })).then((assets) => {
      if (!cancelled) {
        setOperationsResultPreviews(assets.filter((asset): asset is OperationsResultPreview => Boolean(asset)));
      }
    }).catch(() => {
      if (!cancelled) setOperationsResultPreviews([]);
    });
    return () => {
      cancelled = true;
    };
  }, [operationsResultIds]);

  useEffect(() => {
    const content = contentRef.current;
    if (!content || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let frameId = 0;
    let currentX = 0;
    let currentY = 0;
    let targetX = 0;
    let targetY = 0;
    function animatePointer() {
      currentX += (targetX - currentX) * 0.14;
      currentY += (targetY - currentY) * 0.14;
      content?.style.setProperty('--pointer-x', `${currentX}px`);
      content?.style.setProperty('--pointer-y', `${currentY}px`);
      if (Math.abs(targetX - currentX) > 0.2 || Math.abs(targetY - currentY) > 0.2) {
        frameId = window.requestAnimationFrame(animatePointer);
      } else {
        frameId = 0;
      }
    }
    function handlePointerMove(event: PointerEvent) {
      const rect = content?.getBoundingClientRect();
      if (!rect || !content) return;
      targetX = event.clientX - rect.left + content.scrollLeft;
      targetY = event.clientY - rect.top + content.scrollTop;
      if (!currentX && !currentY) {
        currentX = targetX;
        currentY = targetY;
      }
      if (!frameId) frameId = window.requestAnimationFrame(animatePointer);
      content.style.setProperty('--pointer-alpha', '1');
    }
    function handlePointerLeave() {
      content?.style.setProperty('--pointer-alpha', '0');
    }
    content.addEventListener('pointermove', handlePointerMove, { passive: true });
    content.addEventListener('pointerleave', handlePointerLeave, { passive: true });
    return () => {
      content.removeEventListener('pointermove', handlePointerMove);
      content.removeEventListener('pointerleave', handlePointerLeave);
      if (frameId) window.cancelAnimationFrame(frameId);
    };
  }, []);

  useEffect(() => {
    const content = contentRef.current;
    if (!content || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const revealTargets = Array.from(content.querySelectorAll<HTMLElement>('[data-project-reveal]'));
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-project-revealed');
          observer.unobserve(entry.target);
        }
      });
    }, { root: content, threshold: 0.12 });
    revealTargets.forEach((target) => observer.observe(target));
    return () => observer.disconnect();
  }, []);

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

  const workspacePreview = workspaceProject ? projectPreviews[workspaceProject.id] : landingDemoPreview;
  const displayProjectName = workspaceProject?.name?.trim() || '夏日饮品视觉探索';
  const displayNodeCount = workspacePreview?.nodeCount ?? 12;
  const displayImageCount = workspacePreview?.imageCount ?? 4;
  const displayMaterialCount = Math.max(26, displayNodeCount + displayImageCount + projects.length);
  const formatMetric = (value: number) => String(Math.max(0, value)).padStart(2, '0');
  const openCanvasOrCreate = () => workspaceProject ? onOpenCanvasWorkspace(workspaceProject.id) : onCreateProject();
  const openOpsOrCreate = () => workspaceProject ? onOpenImageStudio(workspaceProject.id) : onCreateImageProject();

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
        <div className="project-hub-workspace">
          <header className="project-workspace-header project-hub-header">
            <div className="project-workspace-title">
              <span className="project-workspace-title-icon project-hub-brand-mark" aria-hidden="true"><Workflow size={21} /></span>
              <div><h1>潮丸 Flow</h1><p>AI Canvas Operations</p></div>
            </div>
            <nav className="project-hub-apple-nav" aria-label="项目工作台导航">
              <button className="is-active" type="button">首页</button>
              <button type="button" onClick={() => workspaceProject ? onOpenCanvasWorkspace(workspaceProject.id) : onCreateProject()}>无限画布</button>
              <button type="button" onClick={() => workspaceProject ? onOpenImageStudio(workspaceProject.id) : onCreateImageProject()}>运营工具</button>
              <button type="button">项目案例</button>
              <button type="button" onClick={onOpenAssetLibrary}>资产库</button>
            </nav>
            <div className="project-workspace-actions">
              <button
                className="ghost-button project-login-button"
                type="button"
              >
                登录
              </button>
              <button
                className="primary-button project-start-button"
                type="button"
                onClick={() => workspaceProject ? onOpenCanvasWorkspace(workspaceProject.id) : onCreateProject()}
              >
                开始创作 <ArrowRight size={16} />
              </button>
            </div>
          </header>

          <div ref={contentRef} className="project-hub-content project-hub-v2-content">
            <section className="project-hub-v2-hero" aria-labelledby="project-hub-apple-title">
              <div className="project-hub-v2-copy" data-project-reveal>
                <span className="project-hub-v2-kicker">CREATE ON CANVAS · DELIVER WITH OPERATIONS</span>
                <h2 id="project-hub-apple-title">画布负责创作，<br /><span>运营负责出结果。</span></h2>
                <p>从主视觉到商品场景、投放素材与详情图，在一个任务里完成选择、生成和交付。每一步都有明确的下一步。</p>
                <div className="project-hub-v2-actions">
                  <button className="primary-button" type="button" onClick={openCanvasOrCreate}>
                    进入创作空间 <ArrowRight size={16} />
                  </button>
                  <button className="ghost-button" type="button" onClick={openOpsOrCreate}>查看运营能力</button>
                </div>
                <div className="project-hub-v2-metrics" aria-label="项目概览">
                  <article><strong>12</strong><span>运营 Skill</span></article>
                  <article><strong>{formatMetric(displayImageCount)}</strong><span>当前产出图片</span></article>
                  <article><strong>01</strong><span>项目全链路</span></article>
                </div>
              </div>

              <aside className="project-hub-v2-hero-flow" aria-label="从创作到交付的产品链路" data-project-reveal>
                <article>
                  <span>01 · CANVAS</span>
                  <strong>画布编排</strong>
                  <p>把主视觉、卖点和参考素材整理为可执行的创作上下文。</p>
                </article>
                <article>
                  <span>02 · OPERATE</span>
                  <strong>运营生成</strong>
                  <p>选择任务后，直接生成展示图、投放图与详情图。</p>
                </article>
                <article>
                  <span>03 · ASSET</span>
                  <strong>资产归档</strong>
                  <p>生成结果自动沉淀到项目中，便于复用与继续迭代。</p>
                </article>
              </aside>
            </section>

            <section className="project-hub-v2-operations-screen" aria-labelledby="project-hub-v2-operations-title">
              <header className="project-hub-v2-operations-intro" data-project-reveal>
                <div>
                  <span>OPERATIONS WORKBENCH</span>
                  <h2 id="project-hub-v2-operations-title">把画布结果，交给运营。</h2>
                  <p>一个清晰任务，一次可控生成。画布中的上下文会直接成为运营生产的输入。</p>
                </div>
                <button className="primary-button project-hub-v2-enter-operations" type="button" onClick={openOpsOrCreate}>
                  进入运营 <ArrowRight size={16} />
                </button>
              </header>
              <div className="project-hub-v2-showcase" aria-label="运营工作台展示" data-project-reveal>
                <div className="project-hub-v2-halo" aria-hidden="true" />
                <div className="project-hub-v2-orb" aria-hidden="true" />
                <aside className="project-hub-v2-ops-product">
                  <header className="project-hub-v2-ops-top">
                    <div className="project-hub-v2-ops-title">
                      <span aria-hidden="true" />
                      <strong>运营工作台</strong>
                    </div>
                    <span className="project-hub-v2-skill-ready"><i aria-hidden="true" />12 Skill Ready</span>
                  </header>
                  <div className="project-hub-v2-input-summary" aria-label="已接收画布输入">
                    <strong>已接收画布输入</strong>
                    <i aria-hidden="true" />
                    <span>1 主视觉</span>
                    <span>4 卖点</span>
                    <span>{formatMetric(displayImageCount)} 素材</span>
                    <b>项目素材已就绪</b>
                  </div>
                  <div className="project-hub-v2-ops-main">
                    <div className="project-hub-v2-results">
                      <div className="project-hub-v2-results-heading">
                        <strong>本次运营成果</strong>
                        <span>{operationsResultPreviews.length ? <>已生成 <b>{operationsResultPreviews.length}</b> 组商品场景</> : '待生成商品场景'}</span>
                      </div>
                      {operationsResultPreviews.length ? (
                        <div className="project-hub-v2-results-grid">
                          {operationsResultPreviews.map((item, index) => (
                            <button className="project-hub-v2-result-card" type="button" onClick={openOpsOrCreate} key={item.assetId}>
                              <img src={item.dataUrl} alt={`${item.name || displayProjectName} 运营成果 ${index + 1}`} draggable={false} />
                              <span><b>{String(index + 1).padStart(2, '0')} 运营成果</b><small>{item.name || '已生成内容资产'}</small></span>
                            </button>
                          ))}
                        </div>
                      ) : (
                        <div className="project-hub-v2-results-empty">
                          <Images size={22} />
                          <strong>运营成果将在这里出现</strong>
                          <span>已接收画布输入，生成后可在首页直接预览。</span>
                          <button className="ghost-button" type="button" onClick={openOpsOrCreate}>进入运营 <ArrowRight size={14} /></button>
                        </div>
                      )}
                    </div>
                    <div className="project-hub-v2-ops-copy">
                      <small>CURRENT OPERATION</small>
                      <h3>生成 6 组商品场景</h3>
                      <p>根据已接收的画布节点、卖点和参考素材，自动生成展示图、投放图与详情图，并同步归档到项目资产库。</p>
                      <div className="project-hub-v2-output-grid" aria-label="运营产出类型">
                        <article><ImageIcon size={15} /><span><b>02 展示图</b><small>商品主视觉</small></span></article>
                        <article><Images size={15} /><span><b>02 投放图</b><small>广告素材</small></span></article>
                        <article><LayoutDashboard size={15} /><span><b>02 详情图</b><small>页面内容</small></span></article>
                      </div>
                      <div className="project-hub-v2-ops-cta">
                        <button className="primary-button" type="button" onClick={openOpsOrCreate}>{operationsResultPreviews.length ? '继续生成 6 组场景' : '立即生成 6 组场景'} <ArrowRight size={15} /></button>
                        <span>{operationsResultPreviews.length ? `已完成 ${operationsResultPreviews.length} 组场景 · 自动归档` : '预计 2 分钟 · 自动归档'}</span>
                      </div>
                    </div>
                  </div>
                  <div className="project-hub-v2-ops-dock" aria-label="运营能力入口">
                    <button type="button" onClick={openOpsOrCreate}>
                      <span><Search size={17} /></span>
                      <strong>Prompt 诊断<small>稳定生成</small></strong>
                    </button>
                    <button type="button" onClick={workspaceProject ? () => onOpenVideoStudio(workspaceProject.id) : onCreateImageProject}>
                      <span><Video size={17} /></span>
                      <strong>视频制作<small>短片资产</small></strong>
                    </button>
                    <button type="button" onClick={onOpenAssetLibrary}>
                      <span><Folders size={17} /></span>
                      <strong>资产整理<small>项目入库</small></strong>
                    </button>
                    <button type="button" onClick={openOpsOrCreate}>
                      <span><Sparkles size={17} /></span>
                      <strong>批量变体<small>多方向</small></strong>
                    </button>
                  </div>
                </aside>
              </div>
            </section>

            <div className="project-hub-v2-divider" aria-hidden="true" />

            <section className="project-hub-v2-below" aria-label="项目交付概览">
              <div className="project-hub-v2-continue" aria-label="继续当前项目" data-project-reveal>
                <div className="project-hub-v2-continue-project">
                  <span className="project-hub-v2-label">CURRENT PROJECT</span>
                  <strong>{displayProjectName}</strong>
                  <small>当前任务：生成商品场景</small>
                </div>
                <div className="project-hub-v2-continue-meta">
                  <strong>已接收画布主视觉</strong>
                  <span>{workspaceProject ? `${formatMetric(displayImageCount)} 张图片 · ${formatMetric(displayMaterialCount)} 项目素材 · 可直接进入运营` : '已接收 1 张主视觉 · 4 条卖点 · 56 张项目素材'}</span>
                </div>
                <button className="primary-button" type="button" onClick={openOpsOrCreate}>
                  进入运营 <ArrowRight size={15} />
                </button>
              </div>
              <aside className="project-hub-v2-card project-hub-v2-current">
                <span className="project-hub-v2-label">CURRENT PROJECT</span>
                <h3>{displayProjectName}</h3>
                <p>首页展示真实项目状态，让用户知道当前已经产出什么、还能继续做什么。</p>
                <div className="project-hub-v2-kpis" aria-label="当前项目数据">
                  <article><strong>{formatMetric(displayNodeCount)}</strong><span>画布节点</span></article>
                  <article><strong>{formatMetric(displayImageCount)}</strong><span>生成图片</span></article>
                  <article><strong>{formatMetric(displayMaterialCount)}</strong><span>项目素材</span></article>
                  <article><strong>03</strong><span>运营任务</span></article>
                </div>
              </aside>

              <section className="project-hub-v2-card project-hub-v2-flow" aria-labelledby="project-hub-v2-flow-title">
                <header>
                  <div>
                    <span className="project-hub-v2-label">DELIVERY FLOW</span>
                    <h3 id="project-hub-v2-flow-title">从创意到交付，不再停在画布里</h3>
                  </div>
                  <button className="ghost-button" type="button" onClick={openCanvasOrCreate}>打开无限画布</button>
                </header>
                <div className="project-hub-v2-flow-rail">
                  <article>
                    <span>01</span>
                    <h4>画布创作</h4>
                    <p>卖点、Prompt、图片和模型调用统一编排。</p>
                  </article>
                  <article className="is-active">
                    <span>02</span>
                    <h4>结果筛选</h4>
                    <p>选择可进入运营生产的主视觉和参考素材。</p>
                  </article>
                  <article className="is-active">
                    <span>03</span>
                    <h4>运营生产</h4>
                    <p>调用 Skill 生成场景图、短片和诊断结果。</p>
                  </article>
                  <article>
                    <span>04</span>
                    <h4>资产沉淀</h4>
                    <p>结果、素材和上下文自动归档到项目库。</p>
                  </article>
                </div>
                <div className="project-hub-v2-next-note">
                  <div>
                    <strong>下一步：生成商品场景图</strong>
                    <span>已从画布接收 1 张主视觉和 4 条卖点，可直接进入运营。</span>
                  </div>
                  <button className="primary-button" type="button" onClick={openOpsOrCreate}>进入运营</button>
                </div>
              </section>

              <aside className="project-hub-v2-card project-hub-v2-queue">
                <span className="project-hub-v2-label">TASK QUEUE</span>
                <h3>推荐运营动作</h3>
                <div className="project-hub-v2-queue-list">
                  <button type="button" onClick={openOpsOrCreate}>
                    <span><LayoutDashboard size={18} /></span>
                    <strong>商品场景图<small>主视觉已就绪</small></strong>
                    <em>待生成</em>
                  </button>
                  <button type="button" onClick={openOpsOrCreate}>
                    <span><Search size={18} /></span>
                    <strong>Prompt 诊断<small>检查卖点缺口</small></strong>
                    <em>可优化</em>
                  </button>
                  <button type="button" onClick={onOpenAssetLibrary}>
                    <span><FolderOpen size={18} /></span>
                    <strong>资产入库<small>沉淀项目上下文</small></strong>
                    <em>可归档</em>
                  </button>
                </div>
              </aside>
            </section>

            <section className="project-hub-v2-recent" aria-labelledby="project-hub-v2-recent-title">
              <header>
                <div>
                  <span className="project-hub-v2-label">RECENT PROJECTS</span>
                  <h3 id="project-hub-v2-recent-title">最近项目</h3>
                </div>
                <span>{projects.length ? `${projects.length} 个本地项目` : '项目示例'}</span>
              </header>
              <div className="project-workspace-grid project-hub-project-grid">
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
                    <LandingDemoProjectCards onCreateProject={onCreateProject} onCreateImageProject={onCreateImageProject} />
                  )}
                </div>
              </div>
            </section>

            <footer className="project-hub-v2-system-strip" aria-label="项目系统概览">
              <span className="project-hub-v2-label">PROJECT SYSTEM</span>
              <div>
                <span><Workflow size={15} />{formatMetric(displayNodeCount)} 画布节点</span>
                <i aria-hidden="true" />
                <span><Sparkles size={15} />03 运营任务</span>
                <i aria-hidden="true" />
                <span><Folders size={15} />{formatMetric(displayMaterialCount)} 项目素材</span>
              </div>
              <button className="ghost-button" type="button" onClick={openCanvasOrCreate}>打开无限画布 <ArrowRight size={15} /></button>
            </footer>
          </div>
        </div>
      </section>
      <ToastViewport />
    </main>
  );
}
