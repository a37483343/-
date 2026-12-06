import {
  ArrowRight,
  Download,
  Film,
  FolderOpen,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  Palette,
  Pencil,
  Play,
  Plus,
  Search,
  ShoppingBag,
  Sparkles,
  Trash2,
  Upload,
  Video,
  Workflow,
  Zap,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { ToastViewport } from '../../components/ToastViewport';
import type { Project } from '../../types';
import { CANVAS_PROJECT_PACKAGE_EXTENSION } from '../../utils/canvasProjectPackage';
import type { ProjectPreviewResult } from '../../utils/projectPreview';

function formatProjectUpdatedAt(timestamp: number) {
  const date = new Date(timestamp);
  if (!Number.isFinite(date.getTime())) return '最近更新';

  const pad = (value: number) => String(value).padStart(2, '0');
  const today = new Date();
  const sameDay = date.getFullYear() === today.getFullYear()
    && date.getMonth() === today.getMonth()
    && date.getDate() === today.getDate();
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  return sameDay ? `今天 ${time}` : `${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${time}`;
}

const PALETTE_GRADIENTS = [
  'linear-gradient(135deg, #181C24 0%, #101217 100%)',
  'linear-gradient(135deg, #16201B 0%, #0E1512 100%)',
  'linear-gradient(135deg, #171E26 0%, #0D131A 100%)',
  'linear-gradient(135deg, #1E1724 0%, #130E18 100%)',
  'linear-gradient(135deg, #221C18 0%, #15110E 100%)',
  'linear-gradient(135deg, #182224 0%, #0E1517 100%)',
];

const PROMPT_SUGGESTIONS = [
  '✨ 赛博朋克雨夜街道，电影级体积光',
  '🌿 极简微距生态摄影，8K自然光',
  '🛍️ 高端护肤品大理石静物商业广告',
  '🎬 史诗科幻太空探索，虚幻5渲染',
];

interface CanvasProjectWorkspaceProps {
  projects: Project[];
  currentProjectId?: string;
  onCreateProject: (options?: {
    name?: string;
    initialPrompt?: string;
    template?: 'text-to-image' | 'video-flow' | 'ecommerce' | 'blank';
  }) => void;
  onImportProjectPackage: (file: File) => void;
  onOpenAssetLibrary: () => void;
  onOpenCanvasWorkspace: (projectId: string) => void;
  onOpenImageStudio: (projectId: string) => void;
  onOpenVideoStudio: (projectId: string) => void;
  onOpenSettings?: (projectId: string) => void;
  onEnterProject?: (projectId: string) => void;
  onReturnCurrent?: () => void;
  onRenameProject: (projectId: string, name: string) => void;
  onExportProject: (projectId: string) => void;
  onDeleteProject: (projectId: string) => void;
  previewByProject: Record<string, ProjectPreviewResult>;
}

export function CanvasProjectDeleteDialog({
  project,
  deleting,
  onCancel,
  onConfirm,
}: {
  project: Project;
  deleting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div className="project-delete-dialog-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !deleting) onCancel();
    }}>
      <section className="project-delete-dialog" role="dialog" aria-modal="true" aria-labelledby="canvas-project-delete-title">
        <h2 id="canvas-project-delete-title">删除画布项目</h2>
        <p>确定要删除该项目吗？</p>
        <small>「{project.name}」的画布节点和生成数据将被永久移除。</small>
        <div className="project-delete-dialog-actions">
          <button className="ghost-button compact-button" type="button" disabled={deleting} onClick={onCancel}>取消</button>
          <button className="primary-button compact-button" type="button" disabled={deleting} onClick={onConfirm}>{deleting ? '删除中...' : '删除'}</button>
        </div>
      </section>
    </div>
  );
}

export function CanvasProjectWorkspace({
  projects,
  currentProjectId,
  onCreateProject,
  onImportProjectPackage,
  onOpenAssetLibrary,
  onOpenCanvasWorkspace,
  onOpenImageStudio,
  onOpenVideoStudio,
  onEnterProject,
  onRenameProject,
  onExportProject,
  onDeleteProject,
  previewByProject,
}: CanvasProjectWorkspaceProps) {
  const importRef = useRef<HTMLInputElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [editingId, setEditingId] = useState<string>();
  const [draftName, setDraftName] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<'all' | 'with-images' | 'recent'>('all');

  // ⌘K / Ctrl+K hotkey to focus search bar
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  function handleImport(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (file) onImportProjectPackage(file);
  }

  function beginRename(project: Project) {
    setEditingId(project.id);
    setDraftName(project.name);
  }

  function commitRename(project: Project) {
    const name = draftName.trim();
    if (name && name !== project.name) onRenameProject(project.id, name);
    setEditingId(undefined);
  }

  const filteredProjects = useMemo(() => {
    let list = projects;
    if (activeFilter === 'with-images') {
      list = list.filter((p) => (previewByProject[p.id]?.imageCount ?? 0) > 0);
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter((p) => p.name.toLowerCase().includes(q));
    }
    return list;
  }, [projects, activeFilter, searchQuery, previewByProject]);

  function handleOpenProject(projectId: string) {
    if (onEnterProject) {
      onEnterProject(projectId);
    } else {
      onOpenCanvasWorkspace(projectId);
    }
  }

  function handleSearchKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') {
      const query = searchQuery.trim();
      if (!query) return;
      const exactMatch = filteredProjects.find((p) => p.name.toLowerCase() === query.toLowerCase());
      if (exactMatch) {
        handleOpenProject(exactMatch.id);
      } else if (filteredProjects.length === 1) {
        handleOpenProject(filteredProjects[0].id);
      } else {
        onCreateProject({
          name: query.length > 24 ? query.slice(0, 24) + '...' : query,
          initialPrompt: query,
          template: 'text-to-image',
        });
      }
    }
  }

  function handleSuggestionClick(prompt: string) {
    const shortName = prompt.replace(/^[^\w\u4e00-\u9fa5]+/, '').slice(0, 16);
    onCreateProject({
      name: shortName,
      initialPrompt: prompt,
      template: 'text-to-image',
    });
  }

  function handleTemplateClick(template: 'text-to-image' | 'video-flow' | 'ecommerce' | 'blank', title: string) {
    onCreateProject({
      name: `${title} #${projects.length + 1}`,
      template,
    });
  }

  return (
    <main className="spotlight-workspace">
      <input ref={importRef} hidden type="file" accept={`application/json,.json,${CANVAS_PROJECT_PACKAGE_EXTENSION}`} onChange={handleImport} />

      {/* Top Floating Mini Utilities */}
      <div className="spotlight-top-utils">
        <div className="spotlight-brand-pill">
          <span className="spotlight-brand-dot" />
          <span>AI Creative Workspace</span>
        </div>
        <div className="spotlight-top-actions">
          <button className="spotlight-mini-btn" type="button" onClick={onOpenAssetLibrary}>
            <Layers size={13} />素材资产库
          </button>
          <button className="spotlight-mini-btn" type="button" onClick={() => importRef.current?.click()}>
            <Upload size={13} />导入工程
          </button>
          <button className="spotlight-mini-btn spotlight-mini-btn--primary" type="button" onClick={() => onCreateProject()}>
            <Plus size={13} />新建画布
          </button>
        </div>
      </div>

      <div className="spotlight-center-container">
        {/* 1. Center Brand & Ambient Glow Header */}
        <header className="spotlight-brand-header">
          <div className="spotlight-logo-wrap">
            <img className="spotlight-brand-logo" src="/brand-mark.svg" alt="AI Creative Workspace" draggable={false} />
          </div>
          <h1 className="spotlight-brand-title">你想创造什么？</h1>
          <p className="spotlight-brand-subtitle">
            AI Creative Workspace · 自由无限画布 · 节点与模型流式编排
            <span className="spotlight-status-badge">
              <i className="spotlight-status-dot" />AI Native
            </span>
          </p>
        </header>

        {/* 2. Raycast / Spotlight Floating Command Bar */}
        <div className="spotlight-command-bar" onClick={() => searchInputRef.current?.focus()}>
          <Search size={18} className="spotlight-command-icon" />
          <input
            ref={searchInputRef}
            className="spotlight-command-input"
            placeholder="输入创意灵感，按 ↵ 自动创建工作流，或搜索工程..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={handleSearchKeyDown}
          />
          <div className="spotlight-command-keys">
            <span className="spotlight-key-badge">⌘ K</span>
            <span className="spotlight-key-badge">↵ 生成</span>
          </div>
        </div>

        {/* 2.1 Inspiration Chips (Single row with smooth overflow) */}
        <div className="spotlight-inspiration-chips">
          <span className="spotlight-inspiration-label">灵感探索</span>
          <div className="spotlight-chips-scroll">
            {PROMPT_SUGGESTIONS.map((item) => (
              <button
                key={item}
                type="button"
                className="spotlight-chip"
                onClick={() => handleSuggestionClick(item)}
              >
                {item}
              </button>
            ))}
          </div>
        </div>

        {/* 3. Starter Templates (4 Tiles - Unified Frosted Dark Glass) */}
        <div className="spotlight-starter-templates">
          <div
            className="spotlight-template-tile spotlight-template-tile--featured"
            role="button"
            tabIndex={0}
            onClick={() => handleTemplateClick('text-to-image', '文生图流水线')}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') handleTemplateClick('text-to-image', '文生图流水线'); }}
          >
            <div className="spotlight-tile-icon spotlight-tile-icon--emerald"><Sparkles size={17} /></div>
            <div className="spotlight-tile-info">
              <strong>文生图流水线</strong>
              <small>提示词 → 图像模型 → 结果预览</small>
            </div>
            <ArrowRight size={13} className="spotlight-tile-arrow" />
          </div>

          <div
            className="spotlight-template-tile"
            role="button"
            tabIndex={0}
            onClick={() => handleTemplateClick('video-flow', '分镜脚本与视频')}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') handleTemplateClick('video-flow', '分镜脚本与视频'); }}
          >
            <div className="spotlight-tile-icon spotlight-tile-icon--purple"><Film size={17} /></div>
            <div className="spotlight-tile-info">
              <strong>分镜脚本与视频</strong>
              <small>剧本编排 → 镜头拆解 → 视频生成</small>
            </div>
            <ArrowRight size={13} className="spotlight-tile-arrow" />
          </div>

          <div
            className="spotlight-template-tile"
            role="button"
            tabIndex={0}
            onClick={() => handleTemplateClick('ecommerce', '电商商拍设计')}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') handleTemplateClick('ecommerce', '电商商拍设计'); }}
          >
            <div className="spotlight-tile-icon spotlight-tile-icon--amber"><ShoppingBag size={17} /></div>
            <div className="spotlight-tile-info">
              <strong>电商商拍设计</strong>
              <small>主体抠图 → 背景重绘 → 海报排版</small>
            </div>
            <ArrowRight size={13} className="spotlight-tile-arrow" />
          </div>

          <div
            className="spotlight-template-tile"
            role="button"
            tabIndex={0}
            onClick={() => handleTemplateClick('blank', '空白无限画布')}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') handleTemplateClick('blank', '空白无限画布'); }}
          >
            <div className="spotlight-tile-icon spotlight-tile-icon--cyan"><Workflow size={17} /></div>
            <div className="spotlight-tile-info">
              <strong>空白无限画布</strong>
              <small>自由添加任意节点与连线</small>
            </div>
            <ArrowRight size={13} className="spotlight-tile-arrow" />
          </div>
        </div>

        {/* 4. Active Projects List / Grid */}
        <section className="spotlight-projects-section" aria-labelledby="spotlight-projects-title">
          <header className="spotlight-projects-header">
            <div className="spotlight-projects-title-wrap">
              <Sparkles size={14} className="spotlight-sparkle-icon" />
              <h2 id="spotlight-projects-title">最近活跃工程</h2>
              <div className="spotlight-filter-tabs">
                <button
                  type="button"
                  className={`spotlight-tab-btn ${activeFilter === 'all' ? 'is-active' : ''}`}
                  onClick={() => setActiveFilter('all')}
                >
                  全部 ({projects.length})
                </button>
                <button
                  type="button"
                  className={`spotlight-tab-btn ${activeFilter === 'with-images' ? 'is-active' : ''}`}
                  onClick={() => setActiveFilter('with-images')}
                >
                  含生图 ({projects.filter((p) => (previewByProject[p.id]?.imageCount ?? 0) > 0).length})
                </button>
              </div>
            </div>
            <span className="spotlight-projects-count">
              {filteredProjects.length ? `显示 ${filteredProjects.length} 个工程` : '暂无匹配项目'}
            </span>
          </header>

          {filteredProjects.length === 0 ? (
            <div className="spotlight-empty-state">
              <Workflow size={36} className="spotlight-empty-icon" />
              <p className="spotlight-empty-text">
                {searchQuery ? `未找到与 “${searchQuery}” 相关的工程` : '暂无工程，立即开始你的创作'}
              </p>
              <button
                type="button"
                className="spotlight-mini-btn spotlight-mini-btn--primary"
                onClick={() => onCreateProject({ name: searchQuery.trim() || undefined, initialPrompt: searchQuery.trim() || undefined })}
              >
                <Plus size={13} />新建画布
              </button>
            </div>
          ) : (
            <div className="spotlight-grid">
              {/* First Card: Quick Blank Canvas Creation */}
              {!searchQuery.trim() && activeFilter === 'all' && (
                <article
                  className="spotlight-card spotlight-card--create"
                  role="button"
                  tabIndex={0}
                  onClick={() => onCreateProject({ template: 'blank' })}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') onCreateProject({ template: 'blank' }); }}
                >
                  <div className="spotlight-card-thumb spotlight-card-thumb--create">
                    <div className="spotlight-create-dash-box">
                      <div className="spotlight-create-icon-ring">
                        <Plus size={22} className="spotlight-create-icon" />
                      </div>
                      <span className="spotlight-create-label">创建空白画布</span>
                    </div>
                  </div>
                  <div className="spotlight-card-body">
                    <div className="spotlight-card-content">
                      <h3 className="spotlight-card-title">全新工作区</h3>
                      <p className="spotlight-card-time">自由添加任意模型与节点</p>
                    </div>
                  </div>
                </article>
              )}

              {filteredProjects.map((project, index) => {
                const editing = editingId === project.id;
                const preview = previewByProject[project.id];
                const bgGradient = PALETTE_GRADIENTS[index % PALETTE_GRADIENTS.length];

                return (
                  <article
                    className="spotlight-card"
                    key={project.id}
                    onClick={() => !editing && handleOpenProject(project.id)}
                  >
                    {/* 16:9 Cinema-style Thumb with Hero Preview */}
                    <div className="spotlight-card-thumb" style={{ background: bgGradient }}>
                      {preview?.dataUrl ? (
                        <img className="spotlight-card-img" src={preview.dataUrl} alt="" draggable={false} />
                      ) : (
                        <div className="spotlight-card-thumb-fallback">
                          <Workflow size={24} className="spotlight-card-icon" />
                          <span className="spotlight-card-thumb-label">点击进入画布</span>
                        </div>
                      )}

                      {/* Top Badges */}
                      <div className="spotlight-card-badge-row">
                        <span className="spotlight-card-node-pill">
                          <Workflow size={10} /> {preview?.nodeCount ?? 0} Nodes
                        </span>
                        {(preview?.imageCount ?? 0) > 0 && (
                          <span className="spotlight-card-image-pill">
                            <ImageIcon size={10} /> {preview?.imageCount}
                          </span>
                        )}
                      </div>

                      {/* Hover Overlay with Enter Action */}
                      <div className="spotlight-card-hover-overlay" onClick={() => !editing && handleOpenProject(project.id)}>
                        <span className="spotlight-card-hover-action">
                          进入画布 <ArrowRight size={12} />
                        </span>
                      </div>

                      {/* Floating Action Capsule (Revealed on Hover) */}
                      <div className="spotlight-card-floating-tools" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          className="spotlight-tool-btn"
                          title="重命名项目"
                          aria-label={`重命名项目：${project.name}`}
                          onClick={() => editing ? commitRename(project) : beginRename(project)}
                        >
                          <Pencil size={12} />
                        </button>
                        <button
                          type="button"
                          className="spotlight-tool-btn"
                          title="生图工作台"
                          aria-label={`生图工作台：${project.name}`}
                          onClick={() => onOpenImageStudio(project.id)}
                        >
                          <ImageIcon size={12} />
                        </button>
                        <button
                          type="button"
                          className="spotlight-tool-btn"
                          title="视频工作台"
                          aria-label={`视频工作台：${project.name}`}
                          onClick={() => onOpenVideoStudio(project.id)}
                        >
                          <Video size={12} />
                        </button>
                        <button
                          type="button"
                          className="spotlight-tool-btn"
                          title="导出项目包"
                          aria-label={`导出项目：${project.name}`}
                          onClick={() => onExportProject(project.id)}
                        >
                          <Download size={12} />
                        </button>
                        <button
                          type="button"
                          className="spotlight-tool-btn is-danger"
                          title="删除项目"
                          aria-label={`删除项目：${project.name}`}
                          onClick={() => onDeleteProject(project.id)}
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>

                    {/* Card Meta Body: Clean, modern hierarchy */}
                    <div className="spotlight-card-body">
                      <div className="spotlight-card-content">
                        {editing ? (
                          <input
                            className="spotlight-rename-input"
                            value={draftName}
                            autoFocus
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => setDraftName(e.target.value)}
                            onKeyDown={(e) => {
                              e.stopPropagation();
                              if (e.key === 'Enter') commitRename(project);
                              if (e.key === 'Escape') setEditingId(undefined);
                            }}
                            onBlur={() => commitRename(project)}
                          />
                        ) : (
                          <h3 className="spotlight-card-title" title={project.name}>
                            {project.name}
                          </h3>
                        )}
                        <p className="spotlight-card-time">
                          {formatProjectUpdatedAt(project.updatedAt)}
                          {preview?.imageCount ? ` · ${preview.imageCount} 张生成图` : ''}
                        </p>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>

      <ToastViewport />
    </main>
  );
}
