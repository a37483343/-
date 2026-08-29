import { ArrowRight, Download, FolderOpen, Image as ImageIcon, Layers, Pencil, Play, Plus, Search, Sparkles, Trash2, Upload, Video, Workflow } from 'lucide-react';
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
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
  'linear-gradient(135deg, #eef2f5 0%, #dce4ed 100%)',
  'linear-gradient(135deg, #f4f0ea 0%, #e6dcd0 100%)',
  'linear-gradient(135deg, #eaf2ed 0%, #d7e6dc 100%)',
  'linear-gradient(135deg, #f2eff5 0%, #e2d8eb 100%)',
  'linear-gradient(135deg, #f6f0ee 0%, #eadbd7 100%)',
  'linear-gradient(135deg, #edf3f4 0%, #d7e4e7 100%)',
];

interface CanvasProjectWorkspaceProps {
  projects: Project[];
  currentProjectId?: string;
  onCreateProject: () => void;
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

  const filteredProjects = projects.filter((p) => 
    !searchQuery.trim() || p.name.toLowerCase().includes(searchQuery.toLowerCase().trim())
  );

  function handleSearchKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') {
      if (filteredProjects.length > 0) {
        onOpenCanvasWorkspace(filteredProjects[0].id);
      } else if (searchQuery.trim()) {
        onCreateProject();
      }
    }
  }

  return (
    <main className="spotlight-workspace">
      <input ref={importRef} hidden type="file" accept={`application/json,.json,${CANVAS_PROJECT_PACKAGE_EXTENSION}`} onChange={handleImport} />

      {/* Top Floating Mini Utilities */}
      <div className="spotlight-top-utils">
        <button className="spotlight-mini-btn" type="button" onClick={onOpenAssetLibrary}>
          <Layers size={13} />素材资产库
        </button>
      </div>

      <div className="spotlight-center-container">
        {/* 1. Center Brand & Ambient Glow Header */}
        <header className="spotlight-brand-header">
          <div className="spotlight-logo-wrap">
            <img className="spotlight-brand-logo" src="/brand-mark.svg" alt="潮丸 Flow AI" draggable={false} />
          </div>
          <h1 className="spotlight-brand-title">潮丸 Flow AI 画布</h1>
          <p className="spotlight-brand-subtitle">
            聚焦灵感，让视觉想法沿着节点自然生长
            <span className="spotlight-status-badge">
              <i className="spotlight-status-dot" />本地就绪
            </span>
          </p>
        </header>

        {/* 2. Raycast / Spotlight Floating Command Bar */}
        <div className="spotlight-command-bar" onClick={() => searchInputRef.current?.focus()}>
          <Search size={18} className="spotlight-command-icon" />
          <input
            ref={searchInputRef}
            className="spotlight-command-input"
            placeholder="搜索项目名称，或按 Enter 直接开启创作..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={handleSearchKeyDown}
          />
          <div className="spotlight-command-keys">
            <span className="spotlight-key-badge">⌘ K</span>
            <span className="spotlight-key-badge">↵</span>
          </div>
        </div>

        {/* 3. Three Quick Action Tiles */}
        <div className="spotlight-action-tiles">
          <div
            className="spotlight-tile spotlight-tile--primary"
            role="button"
            tabIndex={0}
            onClick={onCreateProject}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') onCreateProject(); }}
          >
            <div className="spotlight-tile-icon"><Plus size={20} /></div>
            <div className="spotlight-tile-info">
              <strong>新建空白画布</strong>
              <small>自由节点无限创作</small>
            </div>
            <ArrowRight size={15} className="spotlight-tile-arrow" />
          </div>

          <div
            className="spotlight-tile"
            role="button"
            tabIndex={0}
            onClick={() => {
              if (projects.length > 0) onOpenImageStudio(projects[0].id);
              else onCreateProject();
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                if (projects.length > 0) onOpenImageStudio(projects[0].id);
                else onCreateProject();
              }
            }}
          >
            <div className="spotlight-tile-icon spotlight-tile-icon--sage"><ImageIcon size={18} /></div>
            <div className="spotlight-tile-info">
              <strong>图片生成流</strong>
              <small>提示词 → 图像预设</small>
            </div>
          </div>

          <div
            className="spotlight-tile"
            role="button"
            tabIndex={0}
            onClick={() => importRef.current?.click()}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') importRef.current?.click(); }}
          >
            <div className="spotlight-tile-icon spotlight-tile-icon--amber"><Upload size={18} /></div>
            <div className="spotlight-tile-info">
              <strong>导入工程包</strong>
              <small>从本地恢复工作流</small>
            </div>
          </div>
        </div>

        {/* 4. Active Projects List / Grid */}
        <section className="spotlight-projects-section" aria-labelledby="spotlight-projects-title">
          <header className="spotlight-projects-header">
            <div className="spotlight-projects-title-wrap">
              <Sparkles size={14} className="spotlight-sparkle-icon" />
              <h2 id="spotlight-projects-title">最近活跃工程</h2>
            </div>
            <span className="spotlight-projects-count">
              {filteredProjects.length ? `共 ${filteredProjects.length} 个本地项目` : '暂无项目'}
            </span>
          </header>

          <div className="spotlight-grid">
            {filteredProjects.map((project, index) => {
              const editing = editingId === project.id;
              const preview = previewByProject[project.id];
              const bgGradient = PALETTE_GRADIENTS[index % PALETTE_GRADIENTS.length];

              return (
                <article
                  className="spotlight-card"
                  key={project.id}
                  onClick={() => !editing && onOpenCanvasWorkspace(project.id)}
                >
                  <div className="spotlight-card-thumb" style={{ background: bgGradient }}>
                    {preview?.dataUrl ? (
                      <img className="spotlight-card-img" src={preview.dataUrl} alt="" draggable={false} />
                    ) : (
                      <Workflow size={24} className="spotlight-card-icon" />
                    )}
                    <span className="spotlight-card-node-pill">
                      {preview?.nodeCount ?? 0} Nodes
                    </span>
                  </div>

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
                        {preview?.imageCount ? ` · ${preview.imageCount} 张生成结果` : ''}
                      </p>
                    </div>

                    {/* Quick Hover Toolbar */}
                    <div className="spotlight-card-tools" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        title="重命名项目"
                        aria-label={`重命名项目：${project.name}`}
                        onClick={() => editing ? commitRename(project) : beginRename(project)}
                      >
                        <Pencil size={12} />
                      </button>
                      <button
                        type="button"
                        title="生图工作台"
                        aria-label={`生图工作台：${project.name}`}
                        onClick={() => onOpenImageStudio(project.id)}
                      >
                        <ImageIcon size={12} />
                      </button>
                      <button
                        type="button"
                        title="视频工作台"
                        aria-label={`视频工作台：${project.name}`}
                        onClick={() => onOpenVideoStudio(project.id)}
                      >
                        <Video size={12} />
                      </button>
                      <button
                        type="button"
                        title="导出项目包"
                        aria-label={`导出项目：${project.name}`}
                        onClick={() => onExportProject(project.id)}
                      >
                        <Download size={12} />
                      </button>
                      <button
                        className="is-danger"
                        type="button"
                        title="删除项目"
                        aria-label={`删除项目：${project.name}`}
                        onClick={() => onDeleteProject(project.id)}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      </div>

      <ToastViewport />
    </main>
  );
}
