import {
  Clock3,
  Film,
  Image as ImageIcon,
  Maximize2,
  Music2,
  Plus,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent, WheelEvent } from 'react';
import { useGeneratedHistoryStore } from '../../store/generatedHistoryStore';
import { useToastStore } from '../../store/toastStore';
import {
  subscribeGeneratedHistoryUpdates,
  type GeneratedHistoryItem,
  type GeneratedHistoryMediaType,
} from '../../utils/generatedHistoryStorage';

interface GeneratedHistoryPanelProps {
  onCreateImageNode: (item: GeneratedHistoryItem) => Promise<void>;
}

const tabs: Array<{
  type: GeneratedHistoryMediaType;
  label: string;
  icon: typeof ImageIcon;
}> = [
  { type: 'image', label: '图片历史', icon: ImageIcon },
  { type: 'video', label: '视频历史', icon: Film },
  { type: 'audio', label: '音频历史', icon: Music2 },
];

const PREVIEW_ZOOM_MIN = 0.5;
const PREVIEW_ZOOM_MAX = 4;
const PREVIEW_ZOOM_STEP = 0.25;

function clampPreviewZoom(value: number) {
  return Math.min(PREVIEW_ZOOM_MAX, Math.max(PREVIEW_ZOOM_MIN, value));
}

function stopCanvasPointer(event: PointerEvent<HTMLElement>) {
  event.stopPropagation();
}

function stopCanvasWheel(event: WheelEvent<HTMLElement>) {
  event.stopPropagation();
}

function sameLocalDate(left: Date, right: Date) {
  return left.getFullYear() === right.getFullYear() &&
    left.getMonth() === right.getMonth() &&
    left.getDate() === right.getDate();
}

function historyDateLabel(createdAt: string) {
  const date = new Date(createdAt);
  if (Number.isNaN(date.getTime())) {
    return '较早';
  }
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (sameLocalDate(date, today)) {
    return '今天';
  }
  if (sameLocalDate(date, yesterday)) {
    return '昨天';
  }
  return date.toLocaleDateString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
  });
}

function compactDateTime(createdAt: string) {
  const date = new Date(createdAt);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return date.toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const GeneratedHistoryPanel = memo(function GeneratedHistoryPanel({
  onCreateImageNode,
}: GeneratedHistoryPanelProps) {
  const {
    items,
    loading,
    panelOpen,
    activeType,
    loadHistory,
    deleteItem,
    setPanelOpen,
    setActiveType,
  } = useGeneratedHistoryStore();
  const pushToast = useToastStore((state) => state.pushToast);
  const previewDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    scrollLeft: number;
    scrollTop: number;
  } | undefined>(undefined);
  const [previewItem, setPreviewItem] = useState<GeneratedHistoryItem | undefined>();
  const [previewZoom, setPreviewZoom] = useState(1);
  const [previewDragging, setPreviewDragging] = useState(false);
  const [restoringId, setRestoringId] = useState<string | undefined>();
  const [deletingId, setDeletingId] = useState<string | undefined>();

  useEffect(() => subscribeGeneratedHistoryUpdates(() => {
    if (useGeneratedHistoryStore.getState().panelOpen) {
      void useGeneratedHistoryStore.getState().loadHistory();
    }
  }), []);

  useEffect(() => {
    if (panelOpen) {
      void loadHistory();
    }
  }, [loadHistory, panelOpen]);

  useEffect(() => {
    if (!previewItem) {
      return undefined;
    }

    const handlePreviewKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setPreviewItem(undefined);
        return;
      }
      if (event.key === '+' || event.key === '=') {
        event.preventDefault();
        setPreviewZoom((value) => clampPreviewZoom(value + PREVIEW_ZOOM_STEP));
        return;
      }
      if (event.key === '-') {
        event.preventDefault();
        setPreviewZoom((value) => clampPreviewZoom(value - PREVIEW_ZOOM_STEP));
        return;
      }
      if (event.key === '0') {
        event.preventDefault();
        setPreviewZoom(1);
      }
    };

    window.addEventListener('keydown', handlePreviewKey);
    return () => window.removeEventListener('keydown', handlePreviewKey);
  }, [previewItem]);

  const counts = useMemo(() => (
    items.reduce<Record<GeneratedHistoryMediaType, number>>((result, item) => {
      result[item.type] += 1;
      return result;
    }, { image: 0, video: 0, audio: 0 })
  ), [items]);

  const visibleItems = useMemo(
    () => items.filter((item) => item.type === activeType),
    [activeType, items],
  );

  const groupedItems = useMemo(() => {
    const groups: Array<{ label: string; items: GeneratedHistoryItem[] }> = [];
    visibleItems.forEach((item) => {
      const label = historyDateLabel(item.createdAt);
      const latestGroup = groups[groups.length - 1];
      if (latestGroup?.label === label) {
        latestGroup.items.push(item);
        return;
      }
      groups.push({ label, items: [item] });
    });
    return groups;
  }, [visibleItems]);

  const openPreviewItem = (item: GeneratedHistoryItem) => {
    previewDragRef.current = undefined;
    setPreviewItem(item);
    setPreviewZoom(1);
    setPreviewDragging(false);
  };

  const previewAspectRatio = previewItem?.width && previewItem.height
    ? previewItem.width / previewItem.height
    : 1;
  const previewStyle = {
    '--generated-history-preview-aspect': String(previewAspectRatio),
    '--generated-history-preview-zoom': String(previewZoom),
  } as CSSProperties;

  const handleCreateImageNode = async (item: GeneratedHistoryItem) => {
    setRestoringId(item.id);
    try {
      await onCreateImageNode(item);
    } catch (error) {
      pushToast({
        tone: 'error',
        title: '历史图片加入画布失败',
        detail: error instanceof Error ? error.message : '无法从历史记录创建图片节点。',
      });
    } finally {
      setRestoringId(undefined);
    }
  };

  const handleDeleteItem = async (item: GeneratedHistoryItem) => {
    setDeletingId(item.id);
    try {
      await deleteItem(item.id);
      if (previewItem?.id === item.id) {
        setPreviewItem(undefined);
      }
      pushToast({ tone: 'success', title: '历史记录已删除' });
    } catch (error) {
      pushToast({
        tone: 'error',
        title: '历史记录删除失败',
        detail: error instanceof Error ? error.message : '请稍后重试。',
      });
    } finally {
      setDeletingId(undefined);
    }
  };

  const startPreviewDrag = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    previewDragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      scrollLeft: event.currentTarget.scrollLeft,
      scrollTop: event.currentTarget.scrollTop,
    };
    setPreviewDragging(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const movePreviewDrag = (event: PointerEvent<HTMLDivElement>) => {
    const drag = previewDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.scrollLeft = drag.scrollLeft - (event.clientX - drag.startX);
    event.currentTarget.scrollTop = drag.scrollTop - (event.clientY - drag.startY);
  };

  const stopPreviewDrag = (event: PointerEvent<HTMLDivElement>) => {
    const drag = previewDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    previewDragRef.current = undefined;
    setPreviewDragging(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  return (
    <>
      <div
        className="canvas-history-rail"
        onPointerDown={stopCanvasPointer}
        onWheel={stopCanvasWheel}
      >
        <button
          className={`canvas-history-rail-button ${panelOpen ? 'is-active' : ''}`}
          type="button"
          title="历史记录"
          aria-label="历史记录"
          onClick={() => setPanelOpen(!panelOpen)}
        >
          <Clock3 size={18} />
        </button>
      </div>

      {panelOpen ? (
        <aside
          className="generated-history-panel"
          onPointerDown={stopCanvasPointer}
          onWheel={stopCanvasWheel}
        >
          <header className="generated-history-header">
            <div>
              <span>HISTORY</span>
              <strong>历史记录</strong>
            </div>
            <button type="button" className="icon-button" title="关闭" onClick={() => setPanelOpen(false)}>
              <X size={16} />
            </button>
          </header>

          <div className="generated-history-tabs" role="tablist" aria-label="历史类型">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.type}
                  className={activeType === tab.type ? 'is-active' : ''}
                  type="button"
                  role="tab"
                  aria-selected={activeType === tab.type}
                  onClick={() => setActiveType(tab.type)}
                >
                  <Icon size={14} />
                  <span>{tab.label}</span>
                  <strong>({counts[tab.type]})</strong>
                </button>
              );
            })}
          </div>

          <div className="generated-history-body">
            {loading ? (
              <div className="generated-history-empty">正在读取历史记录...</div>
            ) : !visibleItems.length ? (
              <div className="generated-history-empty">
                {activeType === 'image' ? '还没有图片历史。生成成功后会自动保存到这里。' : '该类型历史暂未接入。'}
              </div>
            ) : (
              groupedItems.map((group) => (
                <section className="generated-history-group" key={group.label}>
                  <h3>{group.label}</h3>
                  <div className="generated-history-grid">
                    {group.items.map((item) => (
                      <article className="generated-history-tile" key={item.id} title={item.title}>
                        <button
                          className="generated-history-image-button"
                          type="button"
                          title="双击查看大图"
                          onDoubleClick={() => openPreviewItem(item)}
                        >
                          <img src={item.thumbnailDataUrl ?? item.dataUrl} alt={item.title} loading="lazy" />
                        </button>
                        <div className="generated-history-tile-meta">
                          <strong>{item.title}</strong>
                          <span>{compactDateTime(item.createdAt)}</span>
                        </div>
                        <div className="generated-history-tile-actions">
                          <button
                            type="button"
                            title="加入画布"
                            disabled={restoringId === item.id}
                            onClick={() => void handleCreateImageNode(item)}
                          >
                            <Plus size={14} />
                          </button>
                          <button
                            type="button"
                            title="删除历史"
                            disabled={deletingId === item.id}
                            onClick={() => void handleDeleteItem(item)}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                </section>
              ))
            )}
          </div>
        </aside>
      ) : null}

      {previewItem ? (
        <div
          className="generated-history-preview-backdrop"
          role="presentation"
          onPointerDown={(event) => {
            event.stopPropagation();
            setPreviewItem(undefined);
          }}
          onWheel={stopCanvasWheel}
        >
          <figure
            className="generated-history-preview"
            style={previewStyle}
            onPointerDown={(event) => event.stopPropagation()}
          >
            <header className="generated-history-preview-toolbar">
              <div>
                <strong>{previewItem.title}</strong>
                <span>{previewItem.providerLabel ? `${previewItem.providerLabel} / ${previewItem.model ?? ''}` : compactDateTime(previewItem.createdAt)}</span>
              </div>
              <div className="generated-history-preview-controls">
                <button type="button" title="缩小" onClick={() => setPreviewZoom((value) => clampPreviewZoom(value - PREVIEW_ZOOM_STEP))}>
                  <ZoomOut size={16} />
                </button>
                <span>{Math.round(previewZoom * 100)}%</span>
                <button type="button" title="放大" onClick={() => setPreviewZoom((value) => clampPreviewZoom(value + PREVIEW_ZOOM_STEP))}>
                  <ZoomIn size={16} />
                </button>
                <button type="button" title="适应窗口" onClick={() => setPreviewZoom(1)}>
                  <Maximize2 size={16} />
                </button>
                <button type="button" title="关闭" onClick={() => setPreviewItem(undefined)}>
                  <X size={18} />
                </button>
              </div>
            </header>
            <button type="button" className="icon-button" title="关闭" onClick={() => setPreviewItem(undefined)}>
              <X size={18} />
            </button>
            <div
              className={`generated-history-preview-stage ${previewDragging ? 'is-dragging' : ''}`}
              onPointerDown={startPreviewDrag}
              onPointerMove={movePreviewDrag}
              onPointerUp={stopPreviewDrag}
              onPointerCancel={stopPreviewDrag}
              onWheel={(event) => {
                event.preventDefault();
                event.stopPropagation();
                setPreviewZoom((value) => clampPreviewZoom(value + (event.deltaY < 0 ? 0.12 : -0.12)));
              }}
            >
              <div className="generated-history-preview-image-frame">
                <img
                  src={previewItem.dataUrl}
                  alt={previewItem.title}
                  draggable={false}
                  onDoubleClick={(event) => {
                    event.stopPropagation();
                    setPreviewZoom((value) => (value > 1 ? 1 : 2));
                  }}
                />
              </div>
            </div>
            <figcaption>
              <span>{previewItem.prompt?.trim() || '滚轮缩放，左键拖动查看细节，双击图片在 100% / 200% 间切换，Esc 关闭。'}</span>
            </figcaption>
          </figure>
        </div>
      ) : null}
    </>
  );
});
