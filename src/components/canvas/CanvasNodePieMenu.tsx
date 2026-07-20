import {
  Bot,
  ChevronLeft,
  Clapperboard,
  Clipboard,
  ImageUp,
  Images,
  LayoutTemplate,
  Maximize2,
  MessageSquareText,
  Orbit,
  Plus,
  Search,
  ShoppingBag,
  WandSparkles,
  Workflow,
  X,
  type LucideIcon,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent,
} from 'react';
import {
  CANVAS_NODE_PIE_ACTIONS,
  CANVAS_NODE_PIE_PRIMARY_ACTIONS,
  CANVAS_NODE_PIE_TEMPLATE_ACTIONS,
  clampCanvasNodePieCenter,
  createCanvasNodePieSectorPath,
  getCanvasNodePieActionDefinition,
  searchCanvasNodePieActions,
  type CanvasNodePieActionId,
  type CanvasNodePieMenuMode,
  type CanvasNodePieMenuState,
} from '../../canvas/features/create-menu/canvasNodePieMenu';

export interface CanvasNodePieMenuProps {
  state: CanvasNodePieMenuState;
  onUpload: () => void;
  onAddText: () => void;
  onAddEcommercePoster: () => void;
  onAddImagePreview: () => void;
  onAddShotblock: () => void;
  onAddImageGeneration: () => void;
  onAddVideoReferenceTemplate: () => void;
  onAddVideo: () => void;
  onAddAgent: () => void;
  onFitScreen: () => void;
  onPaste: () => void;
  onClose: () => void;
}

const iconByActionId: Record<CanvasNodePieActionId, LucideIcon> = {
  upload: ImageUp,
  'image-preview': Images,
  'image-generation': WandSparkles,
  video: Clapperboard,
  agent: Bot,
  shotblock: Orbit,
  text: MessageSquareText,
  templates: LayoutTemplate,
  'ecommerce-poster': ShoppingBag,
  'video-reference': Workflow,
  paste: Clipboard,
  'fit-screen': Maximize2,
};

const primaryPositionByIndex = [
  { x: 347, y: 200 },
  { x: 311, y: 311 },
  { x: 200, y: 347 },
  { x: 89, y: 311 },
  { x: 53, y: 200 },
  { x: 89, y: 89 },
  { x: 200, y: 53 },
  { x: 311, y: 89 },
] as const;

function stopPointerEvent(event: ReactPointerEvent) {
  event.stopPropagation();
}

function stopWheelEvent(event: WheelEvent) {
  event.preventDefault();
  event.stopPropagation();
}

function ActionIcon({ actionId, size = 20 }: { actionId: CanvasNodePieActionId; size?: number }) {
  const Icon = iconByActionId[actionId];
  return <Icon aria-hidden="true" size={size} strokeWidth={1.75} />;
}

export function CanvasNodePieMenu({
  state,
  onUpload,
  onAddText,
  onAddEcommercePoster,
  onAddImagePreview,
  onAddShotblock,
  onAddImageGeneration,
  onAddVideoReferenceTemplate,
  onAddVideo,
  onAddAgent,
  onFitScreen,
  onPaste,
  onClose,
}: CanvasNodePieMenuProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const handledCommitIdRef = useRef<number | undefined>(undefined);
  const [viewMode, setViewMode] = useState<CanvasNodePieMenuMode>(state.mode);
  const [query, setQuery] = useState('');
  const [focusedResultIndex, setFocusedResultIndex] = useState(0);
  const [viewportSize, setViewportSize] = useState(() => ({
    width: typeof window === 'undefined' ? 1440 : window.innerWidth,
    height: typeof window === 'undefined' ? 900 : window.innerHeight,
  }));

  const callbacks = useMemo<Record<Exclude<CanvasNodePieActionId, 'templates'>, () => void>>(() => ({
    upload: onUpload,
    'image-preview': onAddImagePreview,
    'image-generation': onAddImageGeneration,
    video: onAddVideo,
    agent: onAddAgent,
    shotblock: onAddShotblock,
    text: onAddText,
    'ecommerce-poster': onAddEcommercePoster,
    'video-reference': onAddVideoReferenceTemplate,
    paste: onPaste,
    'fit-screen': onFitScreen,
  }), [
    onAddAgent,
    onAddEcommercePoster,
    onAddImageGeneration,
    onAddImagePreview,
    onAddShotblock,
    onAddText,
    onAddVideo,
    onAddVideoReferenceTemplate,
    onFitScreen,
    onPaste,
    onUpload,
  ]);

  const activateAction = useCallback((actionId: CanvasNodePieActionId) => {
    if (actionId === 'templates') {
      setViewMode('templates');
      return;
    }
    callbacks[actionId]();
  }, [callbacks]);

  useEffect(() => {
    setViewMode(state.mode);
  }, [state.mode]);

  useEffect(() => {
    if (!state.committedAction || state.commitId === handledCommitIdRef.current) {
      return;
    }
    handledCommitIdRef.current = state.commitId;
    activateAction(state.committedAction);
  }, [activateAction, state.commitId, state.committedAction]);

  useEffect(() => {
    const handleResize = () => setViewportSize({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      if (state.mode === 'tracking' || rootRef.current?.contains(event.target as Node)) {
        return;
      }
      onClose();
    };
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') {
        return;
      }
      event.preventDefault();
      if (viewMode === 'templates' || viewMode === 'search') {
        setQuery('');
        setViewMode('pinned');
      } else {
        onClose();
      }
    };
    window.addEventListener('pointerdown', handlePointerDown, true);
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown, true);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [onClose, state.mode, viewMode]);

  const searchResults = useMemo(() => searchCanvasNodePieActions(query), [query]);
  const visualCenter = useMemo(() => clampCanvasNodePieCenter(
    { x: state.x, y: state.y },
    viewportSize,
    206,
    8,
  ), [state.x, state.y, viewportSize]);
  const activeDefinition = state.activeAction
    ? getCanvasNodePieActionDefinition(state.activeAction)
    : undefined;
  const ActiveIcon = state.activeAction ? iconByActionId[state.activeAction] : Search;

  useEffect(() => {
    setFocusedResultIndex(0);
  }, [query]);

  const handleSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setFocusedResultIndex((index) => Math.min(index + 1, Math.max(0, searchResults.length - 1)));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setFocusedResultIndex((index) => Math.max(0, index - 1));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const action = searchResults[focusedResultIndex];
      if (action) {
        activateAction(action.id);
      }
    }
  };

  const renderSearchPanel = (mobile = false) => (
    <div className={mobile ? 'canvas-node-pie-menu__mobile-search' : 'canvas-node-pie-menu__search-panel'}>
      <div className="canvas-node-pie-menu__search-header">
        <button
          type="button"
          className="canvas-node-pie-menu__icon-button"
          aria-label="返回节点菜单"
          onClick={() => setViewMode('pinned')}
        >
          <ChevronLeft size={18} strokeWidth={1.75} />
        </button>
        <label className="canvas-node-pie-menu__search-field">
          <Search size={18} strokeWidth={1.75} aria-hidden="true" />
          <input
            autoFocus={!mobile}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={handleSearchKeyDown}
            placeholder="搜索节点或工作流…"
            aria-label="搜索节点或工作流"
          />
          <kbd>Enter</kbd>
        </label>
        <button
          type="button"
          className="canvas-node-pie-menu__icon-button"
          aria-label="关闭节点菜单"
          onClick={onClose}
        >
          <X size={17} strokeWidth={1.75} />
        </button>
      </div>
      <div className="canvas-node-pie-menu__search-results" role="menu">
        {searchResults.length ? searchResults.map((action, index) => (
          <button
            type="button"
            role="menuitem"
            key={action.id}
            className={`canvas-node-pie-menu__search-result${index === focusedResultIndex ? ' is-focused' : ''}`}
            onMouseEnter={() => setFocusedResultIndex(index)}
            onClick={() => activateAction(action.id)}
          >
            <span className="canvas-node-pie-menu__result-icon">
              <ActionIcon actionId={action.id} />
            </span>
            <span>
              <strong>{action.label}</strong>
              <small>{action.description}</small>
            </span>
          </button>
        )) : (
          <div className="canvas-node-pie-menu__empty">没有找到“{query}”</div>
        )}
      </div>
    </div>
  );

  const displayedMobileActions = viewMode === 'templates'
    ? CANVAS_NODE_PIE_TEMPLATE_ACTIONS
    : [...CANVAS_NODE_PIE_PRIMARY_ACTIONS, 'paste' as const, 'fit-screen' as const];

  return (
    <div
      ref={rootRef}
      className={`canvas-node-pie-menu canvas-node-pie-menu--${viewMode}${state.mode === 'tracking' ? ' is-tracking' : ''}`}
      style={{
        '--pie-x': `${visualCenter.x}px`,
        '--pie-y': `${visualCenter.y}px`,
      } as CSSProperties}
      data-testid="canvas-node-pie-menu"
      data-menu-mode={viewMode}
      role="presentation"
      onPointerDown={stopPointerEvent}
      onPointerUp={stopPointerEvent}
      onContextMenu={(event) => {
        event.preventDefault();
        event.stopPropagation();
      }}
      onWheel={stopWheelEvent}
    >
      <div className="canvas-node-pie-menu__desktop">
        {viewMode === 'search' ? renderSearchPanel() : (
          <>
            <svg className="canvas-node-pie-menu__ring" viewBox="0 0 380 380" aria-hidden="true">
              <circle className="canvas-node-pie-menu__ring-backdrop" cx="190" cy="190" r="137" />
              {viewMode === 'templates' ? [0, 4].map((sectorIndex, itemIndex) => {
                const actionId = CANVAS_NODE_PIE_TEMPLATE_ACTIONS[itemIndex];
                return (
                  <path
                    key={actionId}
                    className="canvas-node-pie-menu__sector"
                    d={createCanvasNodePieSectorPath(sectorIndex)}
                    onClick={() => activateAction(actionId)}
                  />
                );
              }) : CANVAS_NODE_PIE_PRIMARY_ACTIONS.map((actionId, index) => (
                <path
                  key={actionId}
                  className={`canvas-node-pie-menu__sector${state.activeAction === actionId ? ' is-active' : ''}`}
                  d={createCanvasNodePieSectorPath(index)}
                  onClick={() => activateAction(actionId)}
                />
              ))}
            </svg>

            <div className="canvas-node-pie-menu__action-layer" role="menu" aria-label="创建节点">
              {(viewMode === 'templates' ? CANVAS_NODE_PIE_TEMPLATE_ACTIONS : CANVAS_NODE_PIE_PRIMARY_ACTIONS)
                .map((actionId, index) => {
                  const definition = getCanvasNodePieActionDefinition(actionId);
                  const position = viewMode === 'templates'
                    ? primaryPositionByIndex[index === 0 ? 0 : 4]
                    : primaryPositionByIndex[index];
                  return (
                    <button
                      type="button"
                      role="menuitem"
                      key={actionId}
                      className={`canvas-node-pie-menu__action${state.activeAction === actionId ? ' is-active' : ''}`}
                      style={{ left: position.x, top: position.y }}
                      aria-label={`${definition?.label}，${definition?.description}`}
                      onClick={() => activateAction(actionId)}
                    >
                      <span className="canvas-node-pie-menu__action-icon">
                        <ActionIcon actionId={actionId} />
                        {actionId === 'templates' ? <Plus className="canvas-node-pie-menu__action-plus" size={10} /> : null}
                      </span>
                      <span>{definition?.label}</span>
                    </button>
                  );
                })}
            </div>

            <button
              type="button"
              className="canvas-node-pie-menu__center"
              aria-label={viewMode === 'templates' ? '返回节点菜单' : '搜索节点'}
              onClick={() => {
                if (viewMode === 'templates') {
                  setViewMode('pinned');
                } else if (state.mode !== 'tracking') {
                  setViewMode('search');
                }
              }}
            >
              {viewMode === 'templates' ? (
                <ChevronLeft size={21} strokeWidth={1.75} />
              ) : (
                <ActiveIcon size={22} strokeWidth={1.75} />
              )}
              <strong>{viewMode === 'templates' ? '返回' : activeDefinition?.label ?? '搜索节点'}</strong>
              <small>{viewMode === 'templates' ? '主菜单' : activeDefinition ? '松开创建' : '点击或按 F3'}</small>
            </button>

            {viewMode !== 'templates' ? (
              <div className="canvas-node-pie-menu__utilities" aria-label="画布操作">
                <button type="button" onClick={() => activateAction('paste')}>
                  <Clipboard size={15} strokeWidth={1.75} />
                  粘贴
                </button>
                <span aria-hidden="true" />
                <button type="button" onClick={() => activateAction('fit-screen')}>
                  <Maximize2 size={15} strokeWidth={1.75} />
                  适应屏幕
                </button>
              </div>
            ) : null}
          </>
        )}
      </div>

      <div className="canvas-node-pie-menu__mobile">
        <div className="canvas-node-pie-menu__mobile-handle" aria-hidden="true" />
        {viewMode === 'search' ? renderSearchPanel(true) : (
          <>
            <div className="canvas-node-pie-menu__mobile-header">
              <div>
                <strong>{viewMode === 'templates' ? '工作流模板' : '创建节点'}</strong>
                <small>{viewMode === 'templates' ? '选择一个预设链路' : '快速添加到当前画布位置'}</small>
              </div>
              <div>
                {viewMode === 'templates' ? (
                  <button type="button" className="canvas-node-pie-menu__icon-button" onClick={() => setViewMode('pinned')} aria-label="返回">
                    <ChevronLeft size={18} />
                  </button>
                ) : (
                  <button type="button" className="canvas-node-pie-menu__icon-button" onClick={() => setViewMode('search')} aria-label="搜索">
                    <Search size={18} />
                  </button>
                )}
                <button type="button" className="canvas-node-pie-menu__icon-button" onClick={onClose} aria-label="关闭">
                  <X size={18} />
                </button>
              </div>
            </div>
            <div className="canvas-node-pie-menu__mobile-list" role="menu">
              {displayedMobileActions.map((actionId) => {
                const action = getCanvasNodePieActionDefinition(actionId);
                return (
                  <button type="button" role="menuitem" key={actionId} onClick={() => activateAction(actionId)}>
                    <span className="canvas-node-pie-menu__result-icon"><ActionIcon actionId={actionId} /></span>
                    <span><strong>{action?.label}</strong><small>{action?.description}</small></span>
                  </button>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export const canvasNodePieMenuActions = CANVAS_NODE_PIE_ACTIONS;
