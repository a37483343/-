import { ChevronDown, Download, Grid2X2, Grid3X3, Layers3, Move, Orbit, PenLine, RotateCcw, WandSparkles } from 'lucide-react';
import { useEffect, useState, type PointerEvent, type ReactNode } from 'react';
import {
  IMAGE_GRID_SPLIT_CELL_LIMIT,
  IMAGE_GRID_SPLIT_PRESETS,
  IMAGE_GRID_SPLIT_SIDE_LIMIT,
  type ImageGridSplitSpec,
} from '../../../../canvas/features/image-preview/imageGridSplit';
import { CanvasToolbar } from '../../ui';

export type ImagePreviewToolbarActionKey = 'retouch' | 'smart-layer' | 'multi-angle' | 'grid' | 'split' | 'download';
export type ImagePreviewToolbarActiveTool = 'annotate' | 'move-scale';
export interface ImagePreviewToolbarActionOptions {
  splitSpec?: ImageGridSplitSpec;
}

interface ImagePreviewToolbarTool {
  key: ImagePreviewToolbarActionKey;
  label: string;
  icon: ReactNode;
  hasMenu?: boolean;
  iconOnly?: boolean;
  planned?: boolean;
}

interface ImagePreviewNodeToolbarProps {
  onAction: (
    key: ImagePreviewToolbarActionKey,
    label: string,
    options?: ImagePreviewToolbarActionOptions,
  ) => void;
  onRerunSource?: () => void;
  onAnnotate?: () => void;
  onMoveScale?: () => void;
  activeTool?: ImagePreviewToolbarActiveTool;
}

const imagePreviewToolbarTools: ImagePreviewToolbarTool[] = [
  { key: 'retouch', label: '图片编辑', icon: <WandSparkles size={14} /> },
  { key: 'smart-layer', label: '智能分层', icon: <Layers3 size={14} /> },
  { key: 'multi-angle', label: '多角度', icon: <Orbit size={14} /> },
  { key: 'grid', label: '多宫格', icon: <Grid3X3 size={14} />, hasMenu: true, planned: true },
  { key: 'split', label: '宫格切分', icon: <Grid2X2 size={14} />, hasMenu: true },
  { key: 'download', label: '下载', icon: <Download size={14} />, iconOnly: true },
];

function stopToolbarPointer(event: PointerEvent<HTMLElement>) {
  event.stopPropagation();
}

function normalizeGridSide(value: number) {
  if (!Number.isFinite(value)) {
    return 1;
  }
  return Math.min(IMAGE_GRID_SPLIT_SIDE_LIMIT, Math.max(1, Math.trunc(value)));
}

export function ImagePreviewNodeToolbar({
  onAction,
  onRerunSource,
  onAnnotate,
  onMoveScale,
  activeTool,
}: ImagePreviewNodeToolbarProps) {
  const [splitMenuOpen, setSplitMenuOpen] = useState(false);
  const [customRows, setCustomRows] = useState(2);
  const [customColumns, setCustomColumns] = useState(4);
  const customSpec: ImageGridSplitSpec = {
    rows: customRows,
    columns: customColumns,
    label: `${customRows}x${customColumns}`,
  };
  const customCellCount = customRows * customColumns;
  const customSpecDisabled = customCellCount > IMAGE_GRID_SPLIT_CELL_LIMIT;

  useEffect(() => {
    if (!splitMenuOpen) {
      return undefined;
    }
    const closeIfOutsideToolbar = (event: Event) => {
      const target = event.target;
      if (
        target instanceof Element &&
        target.closest('[data-testid="image-preview-toolbar"]')
      ) {
        return;
      }
      setSplitMenuOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setSplitMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', closeIfOutsideToolbar);
    document.addEventListener('click', closeIfOutsideToolbar);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', closeIfOutsideToolbar);
      document.removeEventListener('click', closeIfOutsideToolbar);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [splitMenuOpen]);

  return (
    <CanvasToolbar
      className="image-preview-future-toolbar"
      data-testid="image-preview-toolbar"
      data-canvas-surface="image-preview-toolbar"
      aria-label="图片预览快捷操作"
      onPointerDown={stopToolbarPointer}
      onClick={(event) => event.stopPropagation()}
    >
      {onRerunSource ? (
        <button
          className="image-preview-future-button image-preview-future-button--rerun"
          data-testid="image-preview-toolbar-rerun-source"
          data-action-key="rerun-source"
          type="button"
          title="重新运行上游生成节点"
          aria-label="重新运行上游生成节点"
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            onRerunSource();
          }}
        >
          <RotateCcw size={14} />
          <span className="image-preview-future-label">重跑</span>
        </button>
      ) : null}
      {onAnnotate ? (
        <button
          className={[
            'image-preview-future-button',
            'image-preview-future-button--annotate',
            activeTool === 'annotate' ? 'is-active' : '',
          ].filter(Boolean).join(' ')}
          data-testid="image-preview-toolbar-annotate"
          data-action-key="annotate"
          type="button"
          aria-pressed={activeTool === 'annotate'}
          title="圈选或箭头标注修改"
          aria-label="圈选或箭头标注当前图片"
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            onAnnotate();
          }}
        >
          <PenLine size={14} />
          <span className="image-preview-future-label">标注</span>
        </button>
      ) : null}
      {onMoveScale ? (
        <button
          className={[
            'image-preview-future-button',
            'image-preview-future-button--move-scale',
            activeTool === 'move-scale' ? 'is-active' : '',
          ].filter(Boolean).join(' ')}
          data-testid="image-preview-toolbar-move-scale"
          data-action-key="move-scale"
          type="button"
          aria-pressed={activeTool === 'move-scale'}
          title="框选主体并移动缩放"
          aria-label="框选主体并移动缩放"
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            onMoveScale();
          }}
        >
          <Move size={14} />
          <span className="image-preview-future-label">移位</span>
        </button>
      ) : null}
      {imagePreviewToolbarTools.map((tool) => (
        <div key={tool.key} className="image-preview-future-tool">
          <button
            className={[
              'image-preview-future-button',
              tool.iconOnly ? 'image-preview-future-button--icon' : '',
              splitMenuOpen && tool.key === 'split' ? 'is-menu-open' : '',
            ].filter(Boolean).join(' ')}
            data-testid={`image-preview-toolbar-${tool.key}`}
            data-action-key={tool.key}
            data-planned={tool.planned ? 'true' : undefined}
            type="button"
            title={tool.planned ? `${tool.label}（规划中）` : tool.label}
            aria-label={tool.planned ? `${tool.label} 功能规划中` : tool.label}
            aria-expanded={tool.key === 'split' ? splitMenuOpen : undefined}
            aria-haspopup={tool.key === 'split' ? 'dialog' : undefined}
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              if (tool.key === 'split') {
                setSplitMenuOpen((open) => !open);
                return;
              }
              setSplitMenuOpen(false);
              onAction(tool.key, tool.label);
            }}
          >
            {tool.icon}
            {tool.iconOnly ? null : <span className="image-preview-future-label">{tool.label}</span>}
            {tool.hasMenu ? <ChevronDown className="image-preview-future-chevron" size={12} /> : null}
          </button>
          {tool.key === 'split' && splitMenuOpen ? (
            <div
              className="image-preview-grid-split-menu"
              role="dialog"
              aria-label="选择宫格切分规格"
              onPointerDown={stopToolbarPointer}
              onClick={(event) => event.stopPropagation()}
            >
              <div className="image-preview-grid-split-menu-head">
                <span>宫格切分</span>
                <small>{customCellCount} 张</small>
              </div>
              <div className="image-preview-grid-split-presets" aria-label="预设切分">
                {IMAGE_GRID_SPLIT_PRESETS.map((preset) => (
                  <button
                    key={preset.preset}
                    className="image-preview-grid-split-menu-item"
                    type="button"
                    onClick={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      setSplitMenuOpen(false);
                      onAction('split', `宫格切分 ${preset.label}`, { splitSpec: preset });
                    }}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              <div className="image-preview-grid-split-custom">
                <label className="image-preview-grid-split-field">
                  <span>行</span>
                  <input
                    type="number"
                    min={1}
                    max={IMAGE_GRID_SPLIT_SIDE_LIMIT}
                    inputMode="numeric"
                    value={customRows}
                    onChange={(event) => setCustomRows(normalizeGridSide(Number(event.currentTarget.value)))}
                  />
                </label>
                <label className="image-preview-grid-split-field">
                  <span>列</span>
                  <input
                    type="number"
                    min={1}
                    max={IMAGE_GRID_SPLIT_SIDE_LIMIT}
                    inputMode="numeric"
                    value={customColumns}
                    onChange={(event) => setCustomColumns(normalizeGridSide(Number(event.currentTarget.value)))}
                  />
                </label>
                <button
                  className="image-preview-grid-split-submit"
                  type="button"
                  disabled={customSpecDisabled}
                  title={customSpecDisabled ? `一次最多切分 ${IMAGE_GRID_SPLIT_CELL_LIMIT} 张图片` : `切分为 ${customSpec.label}`}
                  onClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    if (customSpecDisabled) {
                      return;
                    }
                    setSplitMenuOpen(false);
                    onAction('split', `宫格切分 ${customSpec.label}`, { splitSpec: customSpec });
                  }}
                >
                  切分
                </button>
              </div>
              {customSpecDisabled ? (
                <div className="image-preview-grid-split-error">最多 {IMAGE_GRID_SPLIT_CELL_LIMIT} 张</div>
              ) : null}
            </div>
          ) : null}
        </div>
      ))}
    </CanvasToolbar>
  );
}
