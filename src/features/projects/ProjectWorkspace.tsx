import {
  ArrowRight,
  Check,
  Clock3,
  ChevronDown,
  Download,
  FolderOpen,
  FolderPlus,
  Folders,
  Image as ImageIcon,
  Images,
  LayoutDashboard,
  LogOut,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Video,
  Workflow,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { ToastViewport } from '../../components/ToastViewport';
import { useBusinessAuth } from '../business/BusinessAuthContext';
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
  onOpenAccount: () => void;
  onOpenAdmin: () => void;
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
  onOpenAccount,
  onOpenAdmin,
  onEnterProject,
  onReturnCurrent,
  onRenameProject,
  onExportProject,
  onDeleteProject,
}: ProjectWorkspaceProps) {
  const importInputRef = useRef<HTMLInputElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const accountMenuRef = useRef<HTMLDivElement>(null);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const { ready: authReady, user, openAuth, logout } = useBusinessAuth();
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
  const accountLabel = user?.displayName?.trim() || user?.email || user?.phone || '账户';
  const accountInitial = accountLabel.slice(0, 1).toUpperCase();
  const accountIdentity = user?.email ?? user?.phone ?? '已登录';
  const providerReady = activeImageProviderId === 'codex-sidecar' || Boolean(
    activeImageProvider?.baseUrl.trim() && activeImageProvider?.apiKey.trim(),
  );

  useEffect(() => {
    if (!accountMenuOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target instanceof Node ? event.target : null;
      if (target && !accountMenuRef.current?.contains(target)) setAccountMenuOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setAccountMenuOpen(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [accountMenuOpen]);

  const handleLogout = async () => {
    setAccountMenuOpen(false);
    await logout();
  };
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
              <button type="button" onClick={() => workspaceProject ? onOpenImageStudio(workspaceProject.id) : onCreateImageProject()}>运营工作台</button>
              <button type="button" onClick={() => workspaceProject ? onOpenCanvasWorkspace(workspaceProject.id) : onCreateProject()}>无限画布</button>
              <button type="button" onClick={onOpenAssetLibrary}>资产库</button>
            </nav>
            <div className="project-workspace-actions">
              {!authReady ? (
                <button className="ghost-button project-login-button" type="button" disabled aria-busy="true">
                  正在验证
                </button>
              ) : user ? (
                <div className="project-account-menu" ref={accountMenuRef}>
                  <button
                    className="project-account-trigger"
                    type="button"
                    aria-expanded={accountMenuOpen}
                    aria-haspopup="menu"
                    onClick={() => setAccountMenuOpen((value) => !value)}
                  >
                    <span className="project-account-avatar" aria-hidden="true">{accountInitial}</span>
                    <span className="project-account-copy">
                      <strong>{accountLabel}</strong>
                      <small>{accountIdentity}</small>
                    </span>
                    <ChevronDown size={15} aria-hidden="true" />
                  </button>
                  {accountMenuOpen ? (
                    <div className="project-account-dropdown" role="menu">
                      <button type="button" role="menuitem" onClick={() => { setAccountMenuOpen(false); onOpenAccount(); }}>
                        <span className="project-account-dropdown-avatar" aria-hidden="true">{accountInitial}</span>
                        <span><strong>账户中心</strong><small>权益、积分与订单</small></span>
                      </button>
                      {user.role === 'admin' ? (
                        <button type="button" role="menuitem" onClick={() => { setAccountMenuOpen(false); onOpenAdmin(); }}>
                          <ShieldCheck size={16} aria-hidden="true" />
                          <span>管理后台</span>
                        </button>
                      ) : null}
                      <button type="button" role="menuitem" onClick={() => void handleLogout()}>
                        <LogOut size={16} aria-hidden="true" />
                        <span>退出登录</span>
                      </button>
                    </div>
                  ) : null}
                </div>
              ) : (
                <button
                  className="ghost-button project-login-button"
                  type="button"
                  onClick={() => openAuth({ reason: '登录后即可继续使用画布与生成能力' })}
                >
                  登录
                </button>
              )}
              <button
                className="primary-button project-start-button"
                type="button"
                onClick={openOpsOrCreate}
              >
                开始运营 <ArrowRight size={16} />
              </button>
            </div>
          </header>

          <div ref={contentRef} className="project-hub-content project-hub-v2-content">
            <section className="project-hub-v2-hero" aria-labelledby="project-hub-apple-title">
              <div className="project-hub-v2-copy" data-project-reveal>
                <span className="project-hub-v2-kicker">AI 电商运营工作台</span>
                <h2 id="project-hub-apple-title">一张主视觉，<br /><span>连接多种运营能力。</span></h2>
                <p>商品场景、卖点提炼、投放变体、详情页内容，按需选择对应能力，在同一项目中完成生成、筛选与交付。</p>
                <div className="project-hub-v2-actions">
                  <button className="primary-button" type="button" onClick={openOpsOrCreate}>
                    进入运营工作台 <ArrowRight size={16} />
                  </button>
                  <button className="ghost-button" type="button" onClick={openCanvasOrCreate}>打开创作画布</button>
                </div>
                <div className="project-hub-v2-metrics" aria-label="运营能力概览">
                  <article><strong>06</strong><span>种运营能力</span></article>
                  <article><strong>04</strong><span>个内容渠道</span></article>
                  <article><strong>01</strong><span>个当前项目</span></article>
                </div>
              </div>

              <aside className="project-hub-v3-hero-operation project-hub-v5-operations" aria-label="实时运营任务与多渠道交付预览" data-project-reveal>
                <header className="project-hub-v5-task-header">
                  <div><i aria-hidden="true" /><strong>当前运营任务</strong><small>OPS-01</small></div>
                  <span><i aria-hidden="true" />AI 正在执行</span>
                </header>

                <div className="project-hub-v5-task-brief">
                  <div>
                    <small>SUMMER PRODUCT LAUNCH</small>
                    <h3>夏季新品上市素材交付</h3>
                    <p>画布输入已同步，正在生成并适配 4 个运营渠道。</p>
                  </div>
                  <div className="project-hub-v5-progress">
                    <strong>68%</strong>
                    <span>预计 01:24 后完成</span>
                    <div role="progressbar" aria-label="运营任务进度" aria-valuemin={0} aria-valuemax={100} aria-valuenow={68}><i /></div>
                  </div>
                </div>

                <div className="project-hub-v5-board">
                  <aside className="project-hub-v5-timeline" aria-label="任务执行进度">
                    <div className="project-hub-v5-section-head"><strong>任务执行</strong><span>03 / 05</span></div>
                    <ol>
                      <li className="is-done"><span><Check size={11} aria-hidden="true" /></span><div><strong>读取画布上下文</strong><small>1 主视觉 · 4 卖点 · {formatMetric(displayMaterialCount)} 素材</small></div></li>
                      <li className="is-done"><span><Check size={11} aria-hidden="true" /></span><div><strong>生成运营策略</strong><small>已确定内容方向与渠道规格</small></div></li>
                      <li className="is-active"><span>03</span><div><strong>生成多渠道内容</strong><small>正在生成第 4 / 6 项结果</small></div></li>
                      <li><span>04</span><div><strong>检查渠道适配</strong><small>等待全部结果生成</small></div></li>
                      <li><span>05</span><div><strong>自动归档交付</strong><small>完成后进入项目资产库</small></div></li>
                    </ol>
                  </aside>

                  <section className="project-hub-v5-delivery" aria-labelledby="project-hub-v5-delivery-title">
                    <div className="project-hub-v5-delivery-head">
                      <div><h3 id="project-hub-v5-delivery-title">多渠道交付正在生成</h3><p>同一套创意上下文，自动适配渠道内容规格。</p></div>
                      <strong>04 CHANNELS · 06 ASSETS</strong>
                    </div>
                    <div className="project-hub-v5-channel-grid">
                      {[
                        { tag: 'TMALL', title: '天猫商品主图', detail: '1:1 · 商品场景与白底图', status: '02 / 02 已完成', active: true },
                        { tag: 'RED', title: '小红书种草图', detail: '3:4 · 卖点与生活方式', status: '01 / 02 生成中', active: true },
                        { tag: 'AD', title: '信息流广告', detail: '16:9 · 横版投放素材', status: '01 项等待适配', active: false },
                        { tag: 'DETAIL', title: '电商详情页', detail: '卖点、规格与场景模块', status: '01 项等待生成', active: false },
                      ].map((channel, index) => {
                        const result = operationsResultPreviews[index];
                        const imageUrl = result?.dataUrl ?? workspacePreview?.dataUrl;
                        return (
                          <button className={channel.active ? 'is-active' : ''} type="button" onClick={openOpsOrCreate} key={channel.tag} aria-label={`查看${channel.title}`}>
                            <span className="project-hub-v5-channel-preview">
                              <b>{channel.tag}</b>
                              {imageUrl ? <img src={imageUrl} alt={result?.name || channel.title} draggable={false} /> : <ImageIcon size={20} aria-hidden="true" />}
                            </span>
                            <span className="project-hub-v5-channel-copy"><strong>{channel.title}</strong><small>{channel.detail}</small><em>{channel.status}</em></span>
                          </button>
                        );
                      })}
                    </div>
                    <footer>
                      <span><Check size={12} aria-hidden="true" />生成完成后按渠道命名并自动归档</span>
                      <button className="primary-button" type="button" onClick={openOpsOrCreate}>查看当前任务 <ArrowRight size={14} /></button>
                    </footer>
                  </section>
                </div>
              </aside>
            </section>

            <section className="project-hub-v3-task-screen" aria-labelledby="project-hub-v3-task-title">
              <header data-project-reveal>
                <span className="project-hub-v2-label">CURRENT PROJECT</span>
                <h2 id="project-hub-v3-task-title">回到项目，立即知道下一步做什么。</h2>
                <p>项目数据不再只显示数量，而是直接提示可执行的运营动作。</p>
              </header>
              <div className="project-hub-v3-task-continue" data-project-reveal>
                <div>
                  <span className="project-hub-v2-label">ACTIVE PROJECT</span>
                  <strong>{displayProjectName}</strong>
                  <small>主视觉、4 条卖点与 {formatMetric(displayMaterialCount)} 项素材已准备完成</small>
                </div>
                <div>
                  <span>下一步运营动作</span>
                  <strong>生成 6 组商品场景</strong>
                  <small>预计产出：展示图 2 · 投放图 2 · 详情图 2</small>
                </div>
                <button className="primary-button" type="button" onClick={openOpsOrCreate}>继续运营 <ArrowRight size={15} /></button>
              </div>
              <div className="project-hub-v3-task-grid" data-project-reveal>
                <section className="project-hub-v3-task-queue" aria-labelledby="project-hub-v3-queue-title">
                  <span className="project-hub-v2-label">OPERATION QUEUE</span>
                  <h3 id="project-hub-v3-queue-title">推荐运营动作</h3>
                  <div>
                    <button type="button" onClick={openOpsOrCreate}><span><LayoutDashboard size={18} /></span><strong>商品场景图<small>主视觉与卖点已就绪</small></strong><em>待生成</em><ArrowRight size={16} /></button>
                    <button type="button" onClick={openOpsOrCreate}><span><Search size={18} /></span><strong>广告投放变体<small>已识别 4 条商品卖点</small></strong><em>可配置</em><ArrowRight size={16} /></button>
                    <button type="button" onClick={onOpenAssetLibrary}><span><FolderOpen size={18} /></span><strong>资产归档<small>运营成果自动沉淀到项目</small></strong><em>可归档</em><ArrowRight size={16} /></button>
                  </div>
                </section>
                <aside className="project-hub-v3-delivery-card" aria-label="当前项目可交付内容">
                  <span className="project-hub-v2-label">DELIVERY STATUS</span>
                  <h3>本项目可交付内容</h3>
                  <strong>06 <small>组运营成果</small></strong>
                  <p>完成后自动归档到资产库。</p>
                  <div><span><b>02</b>展示图</span><span><b>02</b>投放图</span><span><b>02</b>详情图</span></div>
                </aside>
              </div>
            </section>

            <section className="project-hub-v2-operations-screen project-hub-v3-canvas-screen" aria-labelledby="project-hub-v3-canvas-title">
              <header className="project-hub-v2-operations-intro" data-project-reveal>
                <div>
                  <span>FOR DESIGNERS · INFINITE CANVAS</span>
                  <h2 id="project-hub-v3-canvas-title">为设计师而建的无限画布。</h2>
                  <p>把主视觉、品牌规范、商品卖点、参考图与 Prompt 自由编排为节点，让运营任务始终读取最新、完整的创意上下文。</p>
                </div>
                <button className="primary-button project-hub-v2-enter-operations" type="button" onClick={openCanvasOrCreate}>
                  打开无限画布 <ArrowRight size={16} />
                </button>
              </header>
              <div className="project-hub-v2-showcase project-hub-v3-old-operations" hidden aria-hidden="true">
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
              <div className="project-hub-v3-canvas-board" aria-label="设计师无限画布节点示例" data-project-reveal>
                <header>
                  <span><Workflow size={16} />设计师画布</span>
                  <b>上下文已同步至运营任务</b>
                </header>
                <div className="project-hub-v3-canvas-stage">
                  <svg viewBox="0 0 1000 430" preserveAspectRatio="none" aria-hidden="true">
                    <path d="M206 95 C320 95 335 174 438 174" />
                    <path d="M218 296 C315 296 340 245 438 214" />
                    <path d="M593 190 C674 190 690 150 780 150" />
                    <path d="M593 230 C665 243 702 283 780 283" />
                  </svg>
                  <article className="project-hub-v3-canvas-node is-visual">
                    <span>{workspacePreview?.dataUrl ? <img src={workspacePreview.dataUrl} alt="主视觉节点预览" draggable={false} /> : <ImageIcon size={18} aria-hidden="true" />}</span>
                    <strong>产品主视觉</strong><small>选定主图</small>
                  </article>
                  <article className="project-hub-v3-canvas-node is-points"><span><Search size={18} /></span><strong>商品卖点</strong><small>4 条核心信息</small></article>
                  <article className="project-hub-v3-canvas-node is-brand"><span><Folders size={18} /></span><strong>品牌资产</strong><small>色彩 · 字体 · 语气</small></article>
                  <article className="project-hub-v3-canvas-node is-prompt"><span><Sparkles size={18} /></span><strong>Prompt 编排</strong><small>统一创意方向</small></article>
                  <article className="project-hub-v3-canvas-node is-reference"><span><Images size={18} /></span><strong>场景参考</strong><small>{formatMetric(displayImageCount)} 张候选图</small></article>
                  <aside className="project-hub-v3-canvas-handoff">
                    <small>OPERATIONS HANDOFF</small>
                    <strong>商品场景图任务</strong>
                    <span>1 主视觉 · 4 卖点 · {formatMetric(displayMaterialCount)} 素材</span>
                    <button type="button" onClick={openOpsOrCreate}>查看运营输入 <ArrowRight size={14} /></button>
                  </aside>
                </div>
                <footer><span>主视觉</span><i /><span>卖点</span><i /><span>品牌规范</span><i /><span>参考图</span><i /><b>自由组合，持续迭代</b></footer>
              </div>
            </section>

            <div className="project-hub-v2-divider" aria-hidden="true" hidden />

            <section className="project-hub-v2-below" aria-label="项目交付概览" hidden>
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
