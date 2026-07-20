import {
  ChevronRight,
  Images,
  Link2,
  Plus,
  WandSparkles,
} from 'lucide-react';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
} from 'react';
import type { CanvasPoint, CanvasViewport } from '../../types';

interface MultiSelectionBounds {
  left: number;
  right: number;
  top: number;
  bottom: number;
  centerY: number;
}

export interface MultiSelectionConnectTarget {
  id: string;
  title: string;
  referenceCount: number;
  running: boolean;
}

export interface CanvasMultiSelectionConnectorProps {
  bounds: MultiSelectionBounds;
  viewport: CanvasViewport;
  sourceNodeIds: string[];
  totalSelectedCount: number;
  targets: MultiSelectionConnectTarget[];
  onStartConnect: (
    event: PointerEvent<HTMLButtonElement>,
    sourceNodeIds: string[],
    startWorld: CanvasPoint,
  ) => void;
  onConnectToTarget: (sourceNodeIds: string[], targetNodeId: string) => void;
  onCreateImageGenerator: (sourceNodeIds: string[], position: CanvasPoint) => void;
}

const DRAG_START_THRESHOLD = 7;

export function CanvasMultiSelectionConnector({
  bounds,
  viewport,
  sourceNodeIds,
  totalSelectedCount,
  targets,
  onStartConnect,
  onConnectToTarget,
  onCreateImageGenerator,
}: CanvasMultiSelectionConnectorProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const pendingPointerRef = useRef<{ pointerId: number; clientX: number; clientY: number } | null>(null);
  const suppressPointerClickRef = useRef(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const startWorld = useMemo(() => ({ x: bounds.right, y: bounds.centerY }), [bounds.centerY, bounds.right]);
  const frameStyle = useMemo(() => ({
    left: viewport.x + bounds.left * viewport.zoom,
    top: viewport.y + bounds.top * viewport.zoom,
    width: Math.max(1, (bounds.right - bounds.left) * viewport.zoom),
    height: Math.max(1, (bounds.bottom - bounds.top) * viewport.zoom),
  }), [bounds.bottom, bounds.left, bounds.right, bounds.top, viewport.x, viewport.y, viewport.zoom]);
  const menuSide = frameStyle.left + frameStyle.width + 350 > window.innerWidth ? 'left' : 'right';
  const countLabel = sourceNodeIds.length === totalSelectedCount
    ? `${sourceNodeIds.length}`
    : `${sourceNodeIds.length}/${totalSelectedCount}`;

  useEffect(() => {
    setMenuOpen(false);
  }, [sourceNodeIds.join('|')]);

  useEffect(() => {
    if (!menuOpen) {
      return undefined;
    }
    const handleOutsidePointerDown = (event: globalThis.PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', handleOutsidePointerDown, true);
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('pointerdown', handleOutsidePointerDown, true);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [menuOpen]);

  const handlePointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    pendingPointerRef.current = {
      pointerId: event.pointerId,
      clientX: event.clientX,
      clientY: event.clientY,
    };
  };

  const handlePointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    const pending = pendingPointerRef.current;
    if (!pending || pending.pointerId !== event.pointerId) {
      return;
    }
    if (Math.hypot(event.clientX - pending.clientX, event.clientY - pending.clientY) < DRAG_START_THRESHOLD) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    pendingPointerRef.current = null;
    setMenuOpen(false);
    onStartConnect(event, sourceNodeIds, startWorld);
  };

  const handlePointerUp = (event: PointerEvent<HTMLButtonElement>) => {
    const pending = pendingPointerRef.current;
    if (!pending || pending.pointerId !== event.pointerId) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    pendingPointerRef.current = null;
    suppressPointerClickRef.current = true;
    setMenuOpen((open) => !open);
    window.setTimeout(() => {
      suppressPointerClickRef.current = false;
    }, 0);
  };

  return (
    <div
      ref={rootRef}
      className="canvas-multi-selection-connector"
      style={frameStyle as CSSProperties}
      data-testid="canvas-multi-selection-connector"
    >
      <div className="canvas-multi-selection-connector__handle-shell">
        <span className="canvas-multi-selection-connector__tether" aria-hidden="true" />
        <button
          type="button"
          className="canvas-multi-selection-connector__handle"
          aria-label={`批量连接 ${sourceNodeIds.length} 个图片节点`}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          title={`拖动以批量连接；点击选择目标（${countLabel} 个可连接）`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={() => {
            pendingPointerRef.current = null;
          }}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            if (suppressPointerClickRef.current) {
              return;
            }
            setMenuOpen((open) => !open);
          }}
        >
          <span className="canvas-multi-selection-connector__handle-core" aria-hidden="true">
            <Plus size={17} strokeWidth={1.85} />
          </span>
          <span className="canvas-multi-selection-connector__count" aria-hidden="true">{countLabel}</span>
        </button>

        {menuOpen ? (
          <div
            className={`canvas-multi-selection-connector__menu is-${menuSide}`}
            role="menu"
            aria-label="批量连接目标"
            onPointerDown={(event) => event.stopPropagation()}
          >
            <div className="canvas-multi-selection-connector__menu-header">
              <span className="canvas-multi-selection-connector__menu-icon">
                <Images size={18} strokeWidth={1.75} />
              </span>
              <span>
                <strong>批量连接图片</strong>
                <small>{sourceNodeIds.length} 个图片来源</small>
              </span>
            </div>

            <button
              type="button"
              role="menuitem"
              className="canvas-multi-selection-connector__create"
              onClick={() => {
                setMenuOpen(false);
                onCreateImageGenerator(sourceNodeIds, {
                  x: bounds.right + 180,
                  y: bounds.centerY - 158,
                });
              }}
            >
              <span><WandSparkles size={18} strokeWidth={1.75} /></span>
              <span><strong>新建图片生成</strong><small>创建节点并连接全部参考图</small></span>
              <ChevronRight size={16} strokeWidth={1.75} />
            </button>

            {targets.length ? (
              <>
                <div className="canvas-multi-selection-connector__section-label">连接到现有节点</div>
                <div className="canvas-multi-selection-connector__target-list">
                  {targets.map((target) => (
                    <button
                      type="button"
                      role="menuitem"
                      key={target.id}
                      onClick={() => {
                        setMenuOpen(false);
                        onConnectToTarget(sourceNodeIds, target.id);
                      }}
                    >
                      <span className="canvas-multi-selection-connector__target-icon">
                        <Link2 size={16} strokeWidth={1.75} />
                      </span>
                      <span>
                        <strong>{target.title}</strong>
                        <small>{target.referenceCount} 张参考图{target.running ? ' · 生成中' : ''}</small>
                      </span>
                      <ChevronRight size={15} strokeWidth={1.75} />
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <div className="canvas-multi-selection-connector__empty">画布中还没有其他图片生成节点</div>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}
