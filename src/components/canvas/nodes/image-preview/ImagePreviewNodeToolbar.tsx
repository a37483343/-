import { ChevronDown, Download, Grid2X2, Grid3X3, PenLine, WandSparkles } from 'lucide-react';
import { useEffect, useState, type PointerEvent, type ReactNode } from 'react';
import {
  IMAGE_GRID_SPLIT_CELL_LIMIT,
  IMAGE_GRID_SPLIT_PRESETS,
  IMAGE_GRID_SPLIT_SIDE_LIMIT,
  type ImageGridSplitSpec,
} from '../../../../canvas/features/image-preview/imageGridSplit';
import { CanvasToolbar } from '../../ui';

export type ImagePreviewToolbarActionKey = 'retouch' | 'grid' | 'split' | 'download';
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
  onAnnotate?: () => void;
  onMoveScale?: () => void;
  activeTool?: ImagePreviewToolbarActiveTool;
}

const imagePreviewToolbarTools: ImagePreviewToolbarTool[] = [
  { key: 'retouch', label: '精修', icon: <WandSparkles size={14} /> },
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
  onAnnotate,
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
          title="标注修改"
          aria-label="标注修改当前图片"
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
