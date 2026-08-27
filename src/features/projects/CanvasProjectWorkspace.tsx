import { ArrowRight, Download, FolderOpen, Folders, Image as ImageIcon, MoreHorizontal, Pencil, Plus, Play, Trash2, Upload, Video, Workflow } from 'lucide-react';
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

function CanvasPreviewStage({
  currentProject,
  currentPreview,
  onOpenCanvas,
  onCreateProject,
}: {
  currentProject?: Project;
  currentPreview?: ProjectPreviewResult;
  onOpenCanvas: () => void;
  onCreateProject: () => void;
}) {
  return (
    <section className="project-hub-canvas-stage" aria-labelledby="canvas-stage-title">
      <header className="project-hub-canvas-stage-header">
        <div>
          <span className="project-hub-canvas-stage-kicker">CANVAS PREVIEW</span>
          <h2 id="canvas-stage-title">{currentProject?.name ?? '自由节点画布'}</h2>
        </div>
        <span className="project-hub-canvas-stage-status"><i />本地工作区</span>
      </header>

      <div className="project-hub-canvas-stage-board" aria-label="节点画布预览">
        <div className="project-hub-canvas-stage-grid" aria-hidden="true" />
        <span className="project-hub-canvas-stage-wire wire-prompt-model" aria-hidden="true" />
        <span className="project-hub-canvas-stage-wire wire-model-result" aria-hidden="true" />
        <span className="project-hub-canvas-stage-wire wire-context-model" aria-hidden="true" />

        <article className="project-hub-canvas-node project-hub-canvas-node--prompt">
          <header><span className="project-hub-canvas-node-dot" /><span>Prompt</span><MoreHorizontal size={15} /></header>
          <strong>一张安静的产品海报</strong>
          <small>文字输入 · 已连接</small>
          <span className="project-hub-canvas-port project-hub-canvas-port--out" aria-hidden="true" />
        </article>

        <article className="project-hub-canvas-node project-hub-canvas-node--context">
          <header><span className="project-hub-canvas-node-dot" /><span>Reference</span><MoreHorizontal size={15} /></header>
          <strong>参考素材</strong>
          <small>图像输入 · 可选</small>
          <span className="project-hub-canvas-port project-hub-canvas-port--out" aria-hidden="true" />
        </article>

        <article className="project-hub-canvas-node project-hub-canvas-node--model">
          <header><span className="project-hub-canvas-node-dot" /><span>Model Call</span><MoreHorizontal size={15} /></header>
          <strong>图像生成模型</strong>
          <small>Prompt + Reference</small>
          <span className="project-hub-canvas-port project-hub-canvas-port--in" aria-hidden="true" />
          <span className="project-hub-canvas-port project-hub-canvas-port--out" aria-hidden="true" />
        </article>

        <article className="project-hub-canvas-node project-hub-canvas-node--result">
          <header><span className="project-hub-canvas-node-dot" /><span>Result</span><MoreHorizontal size={15} /></header>
          <div className="project-hub-canvas-result-media">
            {currentPreview?.dataUrl ? <img src={currentPreview.dataUrl} alt="当前项目画布结果预览" /> : <ImageIcon size={22} />}
          </div>
          <small>{currentPreview?.imageCount ? `${currentPreview.imageCount} 张图片结果` : '生成结果会出现在这里'}</small>
          <span className="project-hub-canvas-port project-hub-canvas-port--in" aria-hidden="true" />
        </article>

        {!currentProject ? (
          <button className="project-hub-canvas-stage-empty-action" type="button" onClick={onCreateProject}>
            <Plus size={17} />从空白画布开始
          </button>
        ) : null}
      </div>

      <footer className="project-hub-canvas-stage-footer">
        <span><Workflow size={15} />Prompt <b>→</b> Model <b>→</b> Result</span>
        <button className="project-hub-canvas-stage-open" type="button" onClick={currentProject ? onOpenCanvas : onCreateProject}>
          <Play size={14} />{currentProject ? '打开当前画布' : '新建画布'}
        </button>
      </footer>
    </section>
  );
}

interface CanvasProjectWorkspaceProps {
  projects: Project[];
  currentProjectId?: string;
  onCreateProject: () => void;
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
        <small>「{project.name}」的画布数据和本地图片会一起删除。</small>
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
  onOpenSettings,
  onEnterProject,
  onReturnCurrent,
  onRenameProject,
  onExportProject,
  onDeleteProject,
  previewByProject,
}: CanvasProjectWorkspaceProps) {
  const importRef = useRef<HTMLInputElement>(null);
  const [editingId, setEditingId] = useState<string>();
  const [draftName, setDraftName] = useState('');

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

  const currentProject = projects.find((project) => project.id === currentProjectId);
  const selectedProject = currentProject ?? projects[0];
  const selectedPreview = selectedProject ? previewByProject[selectedProject.id] : undefined;

  return (
    <main className="project-workspace-shell project-hub-shell project-hub-canvas-first">
      <section className="project-workspace-panel project-hub-frame project-hub-canvas-first-frame">
        <input ref={importRef} hidden type="file" accept={`application/json,.json,${CANVAS_PROJECT_PACKAGE_EXTENSION}`} onChange={handleImport} />
        <header className="project-workspace-header project-hub-header project-hub-canvas-first-header">
          <div className="project-workspace-title">
            <span className="project-workspace-title-icon project-hub-brand-mark" aria-hidden="true"><Folders size={21} /></span>
            <div><h1>本地创作画布</h1><p>Canvas Studio · Local Projects</p></div>
          </div>
          <nav className="project-hub-apple-nav" aria-label="画布项目导航">
            <button className="is-active" type="button">项目</button>
            <button type="button" onClick={onOpenAssetLibrary}>素材库</button>
            <button type="button" onClick={() => currentProjectId ? onOpenCanvasWorkspace(currentProjectId) : onCreateProject()}>当前画布</button>
          </nav>
          <div className="project-workspace-actions">
            <button className="primary-button" type="button" onClick={onCreateProject}><Plus size={16} />新建画布项目</button>
          </div>
        </header>

        <div className="project-hub-canvas-first-content">
          <section className="project-hub-canvas-first-intro" aria-labelledby="canvas-first-title">
            <span className="project-hub-canvas-first-eyebrow">A NODE-BASED CREATIVE SPACE</span>
            <h2 id="canvas-first-title">让想法沿着节点流动。</h2>
            <p>从提示词、参考图到模型和结果，在一张本地画布里组织完整的创作过程。</p>
            <div className="project-hub-canvas-first-actions">
              <button className="primary-button" type="button" onClick={onCreateProject}><Plus size={16} />新建画布</button>
              <button className="ghost-button" type="button" onClick={() => importRef.current?.click()}><Upload size={16} />导入项目</button>
              {currentProjectId ? <button className="project-hub-canvas-first-return" type="button" onClick={onReturnCurrent}>继续上次创作 <ArrowRight size={14} /></button> : null}
            </div>
          </section>

          <CanvasPreviewStage
            currentProject={selectedProject}
            currentPreview={selectedPreview}
            onCreateProject={onCreateProject}
            onOpenCanvas={() => selectedProject && onOpenCanvasWorkspace(selectedProject.id)}
          />

          <section className="project-hub-canvas-first-projects" aria-labelledby="canvas-projects-title">
            <header className="project-hub-canvas-first-projects-header">
              <div>
                <span className="project-hub-canvas-first-eyebrow">RECENT PROJECTS</span>
                <h3 id="canvas-projects-title">最近项目</h3>
              </div>
              <span>{projects.length ? `${projects.length} 个本地项目` : '从一个项目开始'}</span>
            </header>

            <div className="project-hub-canvas-first-project-list">
              {projects.map((project, index) => {
                const editing = editingId === project.id;
                const preview = previewByProject[project.id];
                const selected = selectedProject?.id === project.id;
                return (
                  <article className={`project-hub-canvas-first-project-row ${selected ? 'is-selected' : ''}`} key={project.id}>
                    <div
                      className="project-hub-canvas-first-project-select"
                      role="button"
                      tabIndex={0}
                      onClick={() => onOpenCanvasWorkspace(project.id)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          onOpenCanvasWorkspace(project.id);
                        }
                      }}
                    >
                      <span className="project-hub-canvas-first-project-index">{String(index + 1).padStart(2, '0')}</span>
                      <span className="project-hub-canvas-first-project-thumb">
                        {preview?.dataUrl ? <img src={preview.dataUrl} alt="" draggable={false} /> : <Workflow size={17} />}
                      </span>
                      <span className="project-hub-canvas-first-project-copy">
                        {editing ? (
                          <input
                            className="project-rename-input"
                            value={draftName}
                            autoFocus
                            onClick={(event) => event.stopPropagation()}
                            onChange={(event) => setDraftName(event.target.value)}
                            onKeyDown={(event) => {
                              event.stopPropagation();
                              if (event.key === 'Enter') commitRename(project);
                              if (event.key === 'Escape') setEditingId(undefined);
                            }}
                          />
                        ) : <strong>{project.name}</strong>}
                        <small>{formatProjectUpdatedAt(project.updatedAt)} · {preview?.nodeCount ?? 0} 个节点</small>
                      </span>
                      <span className="project-hub-canvas-first-project-arrow"><ArrowRight size={17} /></span>
                    </div>
                    <div className="project-hub-canvas-first-project-actions">
                      <button type="button" title="重命名项目" aria-label={`重命名项目：${project.name}`} onClick={() => editing ? commitRename(project) : beginRename(project)}><Pencil size={14} /></button>
                      <button type="button" title="图片生成" aria-label={`图片生成：${project.name}`} onClick={() => onOpenImageStudio(project.id)}><ImageIcon size={14} /></button>
                      <button type="button" title="视频生成" aria-label={`视频生成：${project.name}`} onClick={() => onOpenVideoStudio(project.id)}><Video size={14} /></button>
                      <button type="button" title="导出项目" aria-label={`导出项目：${project.name}`} onClick={() => onExportProject(project.id)}><Download size={14} /></button>
                      <button className="is-danger" type="button" title="删除项目" aria-label={`删除项目：${project.name}`} onClick={() => onDeleteProject(project.id)}><Trash2 size={14} /></button>
                    </div>
                  </article>
                );
              })}
              {!projects.length ? (
                <div className="project-hub-canvas-first-empty">
                  <FolderOpen size={20} />
                  <span>还没有项目，先创建一张空白画布。</span>
                  <button className="ghost-button compact-button" type="button" onClick={onCreateProject}>新建项目</button>
                </div>
              ) : null}
            </div>
          </section>
        </div>
      </section>
      <ToastViewport />
    </main>
  );
}
