import {
  ArrowLeft,
  ArrowRight,
  Blocks,
  Clapperboard,
  Clipboard,
  Copy,
  Download,
  FolderKanban,
  Images,
  LayoutGrid,
  Maximize2,
  Minus,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Settings2,
  Sparkles,
  Trash2,
  Workflow,
  X,
} from 'lucide-react';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from 'react';
import type { ProjectCanvasDocument } from '../../utils/projectCanvasStorage';
import { PRIMARY_PROJECT_CANVAS_ID } from '../../utils/projectCanvasStorage';
import type { ProjectPreviewResult } from '../../utils/projectPreview';
import type { ProjectCanvasDocumentsController } from './useProjectCanvasDocuments';

function formatCanvasTime(timestamp: number) {
  return new Date(timestamp).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function CanvasPreview({ preview, title }: { preview?: ProjectPreviewResult; title: string }) {
  return (
    <div className={`project-canvas-preview ${preview?.dataUrl ? 'has-image' : ''}`}>
      {preview?.dataUrl ? (
        <img src={preview.dataUrl} alt={`${title}画布预览`} draggable={false} />
      ) : (
        <div className="project-canvas-preview-empty">
          <LayoutGrid size={24} />
          <span>画布内容将在这里显示</span>
        </div>
      )}
    </div>
  );
}

interface ProjectCanvasCardProps {
  document: ProjectCanvasDocument;
  preview?: ProjectPreviewResult;
  active: boolean;
  style?: CSSProperties;
  compact?: boolean;
  editing?: boolean;
  onStartRename?: () => void;
  onRename?: (title: string) => void;
  onCancelRename?: () => void;
  onEnter: () => void;
  onExport?: () => void;
  onDelete?: () => void;
  onPointerDown?: (event: ReactPointerEvent<HTMLElement>) => void;
}

function ProjectCanvasCard({
  document,
  preview,
  active,
  style,
  compact = false,
  editing = false,
  onStartRename,
  onRename,
  onCancelRename,
  onEnter,
  onExport,
  onDelete,
  onPointerDown,
}: ProjectCanvasCardProps) {
  const [draftTitle, setDraftTitle] = useState(document.title);

  useEffect(() => setDraftTitle(document.title), [document.title]);

  function submitRename() {
    const title = draftTitle.trim();
    if (title && title !== document.title) onRename?.(title);
    else onCancelRename?.();
  }

  return (
    <article
      className={`project-canvas-card ${active ? 'is-active' : ''} ${compact ? 'is-compact' : ''}`}
      style={style}
      data-canvas-id={document.id}
      tabIndex={0}
      aria-current={active ? 'page' : undefined}
      onPointerDown={onPointerDown}
      onKeyDown={(event) => {
        if (event.target === event.currentTarget && event.key === 'Enter') onEnter();
      }}
    >
      <header>
        <span className="project-canvas-card-icon" aria-hidden="true"><FolderKanban size={16} /></span>
        {editing ? (
          <input
            className="project-canvas-title-input"
            value={draftTitle}
            aria-label="画布名称"
            autoFocus
            onChange={(event) => setDraftTitle(event.target.value)}
            onBlur={submitRename}
            onPointerDown={(event) => event.stopPropagation()}
            onKeyDown={(event) => {
              event.stopPropagation();
              if (event.key === 'Enter') submitRename();
              if (event.key === 'Escape') onCancelRename?.();
            }}
          />
        ) : (
          <strong title={document.title}>{document.title}</strong>
        )}
        {active ? <span className="project-canvas-active-dot">当前</span> : null}
        {!compact ? (
          <button
            className="project-canvas-icon-button"
            type="button"
            title="重命名画布"
            aria-label="重命名画布"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation();
              onStartRename?.();
            }}
          >
            <Pencil size={14} />
          </button>
        ) : (
          <MoreHorizontal size={16} aria-hidden="true" />
        )}
      </header>
      <div className="project-canvas-card-meta">
        <span>{preview?.imageCount ?? document.imageCount ?? 0} 张图片</span>
        <span>{document.nodeCount ?? 0} 节点</span>
        {!compact ? <time>{formatCanvasTime(document.updatedAt)}</time> : null}
      </div>
      <CanvasPreview preview={preview} title={document.title} />
      {compact ? null : (
        <footer>
          <button type="button" className="project-canvas-enter-button" onPointerDown={(event) => event.stopPropagation()} onClick={onEnter}>
            <ArrowRight size={15} />进入画布
          </button>
          <button type="button" onPointerDown={(event) => event.stopPropagation()} onClick={onExport}>
            <Download size={15} />导出
          </button>
          <button className="is-danger" type="button" title={onDelete ? '删除画布' : '主画布不可删除'} aria-label={onDelete ? '删除画布' : '主画布不可删除'} disabled={!onDelete} onPointerDown={(event) => event.stopPropagation()} onClick={onDelete}>
            <Trash2 size={15} />
          </button>
        </footer>
      )}
    </article>
  );
}

interface WorkspaceNavigationProps {
  onOpenCanvas: () => void;
  onBackToProjects: () => void;
  onOpenImageStudio: () => void;
  onOpenVideoStudio: () => void;
  onOpenAssetLibrary: () => void;
  onOpenSettings: () => void;
}

interface ProjectCanvasWorkspaceProps extends WorkspaceNavigationProps {
  projectName: string;
  controller: ProjectCanvasDocumentsController;
}

export function ProjectCanvasWorkspace({
  projectName,
  controller,
  onOpenCanvas,
  onBackToProjects,
  onOpenImageStudio,
  onOpenVideoStudio,
  onOpenAssetLibrary,
  onOpenSettings,
}: ProjectCanvasWorkspaceProps) {
  const [query, setQuery] = useState('');
  const [editingCanvasId, setEditingCanvasId] = useState<string>();
  const [deleteTarget, setDeleteTarget] = useState<ProjectCanvasDocument>();
  const [createDraft, setCreateDraft] = useState<{
    x: number;
    y: number;
    title: string;
    kind: 'blank' | 'copy';
  }>();
  const [radialMenu, setRadialMenu] = useState<{
    left: number;
    top: number;
    worldX: number;
    worldY: number;
  }>();
  const [viewport, setViewport] = useState({ x: 0, y: 0, zoom: 1 });
  const [livePositions, setLivePositions] = useState<Record<string, { x: number; y: number }>>({});
  const boardRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    void controller.refreshPreviews();
  }, [controller.refreshPreviews]);

  useEffect(() => {
    setLivePositions(Object.fromEntries(controller.documents.map((document) => [
      document.id,
      { x: document.boardX, y: document.boardY },
    ])));
  }, [controller.documents]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setCreateDraft(undefined);
      setRadialMenu(undefined);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const visibleDocuments = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase('zh-CN');
    return normalized
      ? controller.documents.filter((document) => document.title.toLocaleLowerCase('zh-CN').includes(normalized))
      : controller.documents;
  }, [controller.documents, query]);

  function enterCanvas(canvasId: string) {
    controller.enterCanvas(canvasId);
    onOpenCanvas();
  }

  function createCanvas() {
    const document = controller.addCanvas();
    controller.enterCanvas(document.id);
    onOpenCanvas();
  }

  function worldPointFromClient(clientX: number, clientY: number) {
    const rect = boardRef.current?.getBoundingClientRect();
    if (!rect) return undefined;
    return {
      x: (clientX - rect.left - viewport.x) / viewport.zoom,
      y: (clientY - rect.top - viewport.y) / viewport.zoom,
    };
  }

  function clampWorldCardPosition(x: number, y: number) {
    const rect = boardRef.current?.getBoundingClientRect();
    if (!rect) return { x, y };
    const padding = 24;
    const cardWidth = 480;
    const cardHeight = 330;
    const minimapRightReserve = 180;
    const minimapBottomReserve = 125;
    const minimapGap = 12;
    const minX = (padding - viewport.x) / viewport.zoom;
    const minY = (padding - viewport.y) / viewport.zoom;
    const maxX = (rect.width - padding - viewport.x) / viewport.zoom - cardWidth;
    const maxY = (rect.height - padding - viewport.y) / viewport.zoom - cardHeight;
    const position = {
      x: Math.max(minX, Math.min(maxX, x)),
      y: Math.max(minY, Math.min(maxY, y)),
    };

    const screenLeft = viewport.x + position.x * viewport.zoom;
    const screenTop = viewport.y + position.y * viewport.zoom;
    const screenRight = screenLeft + cardWidth * viewport.zoom;
    const screenBottom = screenTop + cardHeight * viewport.zoom;
    const minimapReserveLeft = rect.width - minimapRightReserve;
    const minimapReserveTop = rect.height - minimapBottomReserve;
    const overlapsMinimapReserve = screenRight > minimapReserveLeft && screenBottom > minimapReserveTop;

    if (!overlapsMinimapReserve) return position;

    const upScreenTop = minimapReserveTop - minimapGap - cardHeight * viewport.zoom;
    const leftScreenLeft = minimapReserveLeft - minimapGap - cardWidth * viewport.zoom;
    const canMoveUp = upScreenTop >= padding;
    const canMoveLeft = leftScreenLeft >= padding;
    const moveUpDistance = screenTop - upScreenTop;
    const moveLeftDistance = screenLeft - leftScreenLeft;

    if (canMoveUp && (!canMoveLeft || moveUpDistance <= moveLeftDistance)) {
      position.y = (upScreenTop - viewport.y) / viewport.zoom;
    } else if (canMoveLeft) {
      position.x = (leftScreenLeft - viewport.x) / viewport.zoom;
    }

    return position;
  }

  function openCreateDraft(x: number, y: number, kind: 'blank' | 'copy' = 'blank') {
    const position = clampWorldCardPosition(x, y);
    setRadialMenu(undefined);
    setCreateDraft({
      x: position.x,
      y: position.y,
      kind,
      title: `画布 ${controller.documents.length + 1}`,
    });
  }

  function submitCreateDraft(enterAfterCreate: boolean) {
    if (!createDraft) return;
    const position = { x: createDraft.x, y: createDraft.y };
    const document = createDraft.kind === 'copy' && controller.activeCanvasId
      ? controller.duplicateCanvas(controller.activeCanvasId, position)
      : controller.addCanvas({ title: createDraft.title, position, kind: 'blank' });
    if (createDraft.title.trim() && document.title !== createDraft.title.trim()) {
      controller.renameCanvas(document.id, createDraft.title);
    }
    setCreateDraft(undefined);
    if (enterAfterCreate) {
      controller.enterCanvas(document.id);
      onOpenCanvas();
    }
  }

  function handleBoardDoubleClick(event: ReactPointerEvent<HTMLDivElement>) {
    const target = event.target as Element;
    if (target.closest('.project-canvas-card, .project-canvas-create-card, button, input, label')) return;
    const point = worldPointFromClient(event.clientX, event.clientY);
    if (!point) return;
    event.preventDefault();
    event.stopPropagation();
    openCreateDraft(point.x, point.y);
  }

  function handleBoardContextMenu(event: ReactMouseEvent<HTMLDivElement>) {
    const target = event.target as Element;
    if (target.closest('.project-canvas-card, .project-canvas-create-card, .project-canvas-radial-menu')) return;
    const rect = boardRef.current?.getBoundingClientRect();
    const point = worldPointFromClient(event.clientX, event.clientY);
    if (!rect || !point) return;
    event.preventDefault();
    setCreateDraft(undefined);
    const radialMenuHorizontalInset = 183;
    const radialMenuTopInset = 183;
    const radialMenuBottomInset = 225;
    setRadialMenu({
      left: Math.min(rect.width - radialMenuHorizontalInset, Math.max(radialMenuHorizontalInset, event.clientX - rect.left)),
      top: Math.min(rect.height - radialMenuBottomInset, Math.max(radialMenuTopInset, event.clientY - rect.top)),
      worldX: point.x,
      worldY: point.y,
    });
  }

  function startBoardPan(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || (event.target as Element).closest('.project-canvas-card, .project-canvas-create-card, .project-canvas-radial-menu')) return;
    setRadialMenu(undefined);
    setCreateDraft(undefined);
    const origin = { clientX: event.clientX, clientY: event.clientY, x: viewport.x, y: viewport.y };
    const move = (moveEvent: PointerEvent) => {
      setViewport((current) => ({
        ...current,
        x: origin.x + moveEvent.clientX - origin.clientX,
        y: origin.y + moveEvent.clientY - origin.clientY,
      }));
    };
    const end = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end, { once: true });
  }

  function startCardDrag(event: ReactPointerEvent<HTMLElement>, document: ProjectCanvasDocument) {
    if (event.button !== 0 || (event.target as Element).closest('button,input')) return;
    event.stopPropagation();
    const start = livePositions[document.id] ?? { x: document.boardX, y: document.boardY };
    const origin = { clientX: event.clientX, clientY: event.clientY, x: start.x, y: start.y };
    let moved = false;
    let finalPosition = start;
    const move = (moveEvent: PointerEvent) => {
      const dx = (moveEvent.clientX - origin.clientX) / viewport.zoom;
      const dy = (moveEvent.clientY - origin.clientY) / viewport.zoom;
      if (Math.abs(dx) > 5 || Math.abs(dy) > 5) moved = true;
      if (!moved) return;
      finalPosition = { x: origin.x + dx, y: origin.y + dy };
      setLivePositions((current) => ({ ...current, [document.id]: finalPosition }));
    };
    const end = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      if (moved) controller.moveCanvas(document.id, finalPosition.x, finalPosition.y);
      else enterCanvas(document.id);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end, { once: true });
  }

  function handleWheel(event: ReactWheelEvent<HTMLDivElement>) {
    event.preventDefault();
    setRadialMenu(undefined);
    const rect = boardRef.current?.getBoundingClientRect();
    if (!rect) return;
    const pointX = event.clientX - rect.left;
    const pointY = event.clientY - rect.top;
    const worldX = (pointX - viewport.x) / viewport.zoom;
    const worldY = (pointY - viewport.y) / viewport.zoom;
    const nextZoom = Math.min(1.45, Math.max(0.45, viewport.zoom * (event.deltaY < 0 ? 1.08 : 1 / 1.08)));
    setViewport({
      zoom: nextZoom,
      x: pointX - worldX * nextZoom,
      y: pointY - worldY * nextZoom,
    });
  }

  function resetView() {
    setViewport({ x: 0, y: 0, zoom: 1 });
  }

  return (
    <main className="project-canvas-workspace-shell">
      <aside className="project-canvas-workspace-sidebar">
        <div className="project-canvas-workspace-brand">
          <span><Blocks size={22} /></span>
          <div><strong>项目工作台</strong><small>AI 创作空间</small></div>
        </div>
        <p>核心工作区</p>
        <button type="button" onClick={onBackToProjects}><FolderKanban size={18} /><span>项目</span></button>
        <button className="is-active" type="button"><Workflow size={18} /><span>无限画布</span><em>核心</em></button>
        <p>创作工具</p>
        <button type="button" onClick={onOpenImageStudio}><Sparkles size={18} /><span>图片生成</span></button>
        <button type="button" onClick={onOpenVideoStudio}><Clapperboard size={18} /><span>视频制作</span></button>
        <button type="button" onClick={onOpenAssetLibrary}><Images size={18} /><span>资产库</span></button>
        <div className="project-canvas-workspace-sidebar-footer">
          <button type="button" onClick={onOpenSettings}><Settings2 size={18} /><span>API 设置</span></button>
          <small title={projectName}>{projectName}</small>
        </div>
      </aside>

      <section className="project-canvas-workspace-main">
        <header className="project-canvas-workspace-header">
          <div>
            <span className="project-canvas-workspace-title-icon"><Workflow size={20} /></span>
            <div><h1>项目画布工作台</h1><p>在无限画布中整理和组织你的创意内容</p></div>
          </div>
          <nav>
            <button type="button" onClick={onOpenCanvas}><ArrowLeft size={16} />打开无限画布</button>
            <button type="button" onClick={onOpenAssetLibrary}><Images size={16} />资产库</button>
            <button className="is-primary" type="button" onClick={createCanvas}><Plus size={17} />新建画布</button>
          </nav>
        </header>

        <div className="project-canvas-workspace-toolbar">
          <div><strong>{projectName}</strong><span>{controller.documents.length} 张画布</span></div>
          <label><Search size={15} /><input value={query} aria-label="搜索画布" placeholder="搜索画布" onChange={(event) => setQuery(event.target.value)} /></label>
        </div>

        <div
          ref={boardRef}
          className="project-canvas-workspace-board"
          onPointerDown={startBoardPan}
          onDoubleClick={handleBoardDoubleClick}
          onContextMenu={handleBoardContextMenu}
          onWheel={handleWheel}
        >
          <div
            className="project-canvas-workspace-world"
            style={{ transform: `translate3d(${viewport.x}px, ${viewport.y}px, 0) scale(${viewport.zoom})` }}
          >
            {visibleDocuments.map((document) => {
              const position = livePositions[document.id] ?? { x: document.boardX, y: document.boardY };
              return (
                <ProjectCanvasCard
                  key={document.id}
                  document={document}
                  preview={controller.previews[document.id]}
                  active={document.id === controller.activeCanvasId}
                  editing={editingCanvasId === document.id}
                  style={{ transform: `translate3d(${position.x}px, ${position.y}px, 0)` }}
                  onPointerDown={(event) => startCardDrag(event, document)}
                  onStartRename={() => setEditingCanvasId(document.id)}
                  onRename={(title) => {
                    controller.renameCanvas(document.id, title);
                    setEditingCanvasId(undefined);
                  }}
                  onCancelRename={() => setEditingCanvasId(undefined)}
                  onEnter={() => enterCanvas(document.id)}
                  onExport={() => controller.exportCanvas(document.id)}
                  onDelete={document.id === PRIMARY_PROJECT_CANVAS_ID ? undefined : () => setDeleteTarget(document)}
                />
              );
            })}
            {createDraft ? (
              <section
                className="project-canvas-create-card"
                role="dialog"
                aria-label="新建画布"
                style={{ transform: `translate3d(${createDraft.x}px, ${createDraft.y}px, 0)` }}
                onPointerDown={(event) => event.stopPropagation()}
                onDoubleClick={(event) => event.stopPropagation()}
              >
                <header><Plus size={17} /><strong>新建画布</strong></header>
                <label>
                  <span>画布名称</span>
                  <input
                    value={createDraft.title}
                    autoFocus
                    aria-label="画布名称"
                    onFocus={(event) => event.currentTarget.select()}
                    onChange={(event) => setCreateDraft((current) => current ? { ...current, title: event.target.value } : current)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') submitCreateDraft(false);
                      if (event.key === 'Escape') setCreateDraft(undefined);
                    }}
                  />
                </label>
                <div className="project-canvas-create-kinds" role="group" aria-label="创建方式">
                  <button
                    className={createDraft.kind === 'blank' ? 'is-selected' : ''}
                    type="button"
                    aria-pressed={createDraft.kind === 'blank'}
                    onClick={() => setCreateDraft((current) => current ? { ...current, kind: 'blank' } : current)}
                  ><Workflow size={14} />空白画布</button>
                  <button
                    className={createDraft.kind === 'copy' ? 'is-selected' : ''}
                    type="button"
                    aria-pressed={createDraft.kind === 'copy'}
                    onClick={() => setCreateDraft((current) => current ? { ...current, kind: 'copy' } : current)}
                  ><Copy size={14} />复制当前</button>
                </div>
                <small>Enter 创建 · Esc 取消</small>
                <footer>
                  <button type="button" onClick={() => submitCreateDraft(false)}>创建</button>
                  <button className="is-primary" type="button" onClick={() => submitCreateDraft(true)}>创建并进入</button>
                </footer>
              </section>
            ) : null}
          </div>

          {radialMenu ? (
            <section
              className="project-canvas-radial-menu"
              role="menu"
              aria-label="新建画布快捷菜单"
              style={{ left: radialMenu.left, top: radialMenu.top }}
              onPointerDown={(event) => event.stopPropagation()}
              onContextMenu={(event) => event.preventDefault()}
            >
              <svg className="project-canvas-radial-backdrop" viewBox="0 0 410 410" aria-hidden="true">
                <defs>
                  <radialGradient id="project-canvas-radial-top-fill" cx="50%" cy="8%" r="92%">
                    <stop offset="0%" stopColor="#343d22" />
                    <stop offset="48%" stopColor="#202819" />
                    <stop offset="100%" stopColor="#0c120c" />
                  </radialGradient>
                  <linearGradient id="project-canvas-radial-dark-fill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#111710" />
                    <stop offset="100%" stopColor="#090d0a" />
                  </linearGradient>
                </defs>
                <path
                  className="project-canvas-radial-petal petal-new"
                  d="M 74 52 C 143 -13 267 -13 336 52 Q 346 60 337 68 L 221 184 Q 205 203 189 184 L 73 68 Q 64 60 74 52 Z"
                />
                <path
                  className="project-canvas-radial-petal petal-copy"
                  d="M 358 74 C 423 143 423 267 358 336 Q 350 346 342 337 L 226 221 Q 207 205 226 189 L 342 73 Q 350 64 358 74 Z"
                />
                <path
                  className="project-canvas-radial-petal petal-template"
                  d="M 336 358 C 267 423 143 423 74 358 Q 64 350 73 342 L 189 226 Q 205 207 221 226 L 337 342 Q 346 350 336 358 Z"
                />
                <path
                  className="project-canvas-radial-petal petal-paste"
                  d="M 52 336 C -13 267 -13 143 52 74 Q 60 64 68 73 L 184 189 Q 203 205 184 221 L 68 337 Q 60 346 52 336 Z"
                />
              </svg>
              <button
                className="is-new"
                type="button"
                role="menuitem"
                onClick={() => openCreateDraft(radialMenu.worldX, radialMenu.worldY)}
              ><Plus size={22} /><span>新建空白画布</span></button>
              <button
                className="is-copy"
                type="button"
                role="menuitem"
                disabled={!controller.activeCanvasId}
                onClick={() => {
                  if (controller.activeCanvasId) {
                    const position = clampWorldCardPosition(radialMenu.worldX, radialMenu.worldY);
                    controller.duplicateCanvas(controller.activeCanvasId, position);
                  }
                  setRadialMenu(undefined);
                }}
              ><Copy size={25} /><span>复制当前画布</span></button>
              <button
                className="is-template"
                type="button"
                role="menuitem"
                onClick={() => {
                  const position = clampWorldCardPosition(radialMenu.worldX, radialMenu.worldY);
                  controller.addCanvas({
                    title: `模板画布 ${controller.documents.length + 1}`,
                    position,
                    kind: 'template',
                  });
                  setRadialMenu(undefined);
                }}
              ><LayoutGrid size={25} /><span>从模板创建</span></button>
              <button className="is-paste" type="button" role="menuitem" disabled>
                <Clipboard size={25} /><span>粘贴画布<small>Ctrl+V</small></span>
              </button>
              <span className="project-canvas-radial-center" aria-hidden="true" />
              <small className="project-canvas-radial-hint"><strong>右键菜单</strong><span>·</span><kbd>Esc</kbd><span>关闭</span></small>
            </section>
          ) : null}

          <div className="project-canvas-board-controls" onPointerDown={(event) => event.stopPropagation()}>
            <button type="button" title="缩小" aria-label="缩小" onClick={() => setViewport((current) => ({ ...current, zoom: Math.max(0.45, current.zoom - 0.1) }))}><Minus size={15} /></button>
            <span>{Math.round(viewport.zoom * 100)}%</span>
            <button type="button" title="放大" aria-label="放大" onClick={() => setViewport((current) => ({ ...current, zoom: Math.min(1.45, current.zoom + 0.1) }))}><Plus size={15} /></button>
            <button type="button" title="重置视图" aria-label="重置视图" onClick={resetView}><Maximize2 size={15} /></button>
          </div>

          <div className="project-canvas-board-minimap" aria-label="画布卡片小地图">
            {controller.documents.map((document) => (
              <span
                key={document.id}
                className={document.id === controller.activeCanvasId ? 'is-active' : ''}
                style={{ left: 14 + document.boardX * 0.045, top: 12 + document.boardY * 0.04 }}
              />
            ))}
          </div>
        </div>
      </section>

      {deleteTarget ? (
        <div className="project-canvas-delete-backdrop" role="presentation" onPointerDown={() => setDeleteTarget(undefined)}>
          <section role="dialog" aria-modal="true" aria-labelledby="project-canvas-delete-title" onPointerDown={(event) => event.stopPropagation()}>
            <button className="project-canvas-dialog-close" type="button" title="关闭" aria-label="关闭" onClick={() => setDeleteTarget(undefined)}><X size={16} /></button>
            <h2 id="project-canvas-delete-title">删除画布</h2>
            <p>确定删除“{deleteTarget.title}”吗？画布节点和连线数据将一并删除。</p>
            <footer>
              <button type="button" onClick={() => setDeleteTarget(undefined)}>取消</button>
              <button
                className="is-danger"
                type="button"
                disabled={controller.documents.length <= 1}
                onClick={() => {
                  controller.deleteCanvas(deleteTarget.id);
                  setDeleteTarget(undefined);
                }}
              >删除</button>
            </footer>
            {controller.documents.length <= 1 ? <small>项目至少需要保留一张画布。</small> : null}
          </section>
        </div>
      ) : null}
    </main>
  );
}

interface ProjectCanvasSwitcherProps {
  open: boolean;
  controller: ProjectCanvasDocumentsController;
  onClose: () => void;
  onOpenWorkspace: () => void;
}

export function ProjectCanvasSwitcher({ open, controller, onClose, onOpenWorkspace }: ProjectCanvasSwitcherProps) {
  useEffect(() => {
    if (!open) return undefined;
    void controller.refreshPreviews();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [controller.refreshPreviews, onClose, open]);

  if (!open) return null;

  function enterCanvas(canvasId: string) {
    controller.enterCanvas(canvasId);
    onClose();
  }

  return (
    <div className="project-canvas-switcher-backdrop" role="presentation" onPointerDown={onClose}>
      <section className="project-canvas-switcher" role="dialog" aria-modal="true" aria-labelledby="project-canvas-switcher-title" onPointerDown={(event) => event.stopPropagation()}>
        <header>
          <div><Workflow size={18} /><h2 id="project-canvas-switcher-title">项目画布</h2></div>
          <button type="button" title="关闭" aria-label="关闭" onClick={onClose}><X size={17} /></button>
        </header>
        <div className="project-canvas-switcher-grid">
          {controller.documents.slice(0, 6).map((document) => (
            <ProjectCanvasCard
              key={document.id}
              document={document}
              preview={controller.previews[document.id]}
              active={document.id === controller.activeCanvasId}
              compact
              onEnter={() => enterCanvas(document.id)}
              onPointerDown={() => enterCanvas(document.id)}
            />
          ))}
        </div>
        <footer>
          <button
            className="is-primary"
            type="button"
            onClick={() => {
              controller.addCanvas();
              onClose();
            }}
          ><Plus size={16} />新建画布</button>
          <button type="button" onClick={onOpenWorkspace}><Maximize2 size={16} />打开画布工作台</button>
        </footer>
      </section>
    </div>
  );
}
