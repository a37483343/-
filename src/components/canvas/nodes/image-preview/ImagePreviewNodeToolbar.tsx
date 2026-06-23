import { ChevronDown, Download, Grid2X2, Grid3X3, PenLine, WandSparkles } from 'lucide-react';
import type { PointerEvent, ReactNode } from 'react';
import { CanvasToolbar } from '../../ui';

export type ImagePreviewToolbarActionKey = 'retouch' | 'grid' | 'split' | 'download';
export type ImagePreviewToolbarActiveTool = 'annotate' | 'move-scale';

interface ImagePreviewToolbarTool {
  key: ImagePreviewToolbarActionKey;
  label: string;
  icon: ReactNode;
  hasMenu?: boolean;
  iconOnly?: boolean;
  planned?: boolean;
}

interface ImagePreviewNodeToolbarProps {
  onAction: (key: ImagePreviewToolbarActionKey, label: string) => void;
  onAnnotate?: () => void;
  onMoveScale?: () => void;
  activeTool?: ImagePreviewToolbarActiveTool;
}

const imagePreviewToolbarTools: ImagePreviewToolbarTool[] = [
  { key: 'retouch', label: '精修', icon: <WandSparkles size={14} />, hasMenu: true },
  { key: 'grid', label: '多宫格', icon: <Grid3X3 size={14} />, hasMenu: true, planned: true },
  { key: 'split', label: '宫格切分', icon: <Grid2X2 size={14} />, hasMenu: true, planned: true },
  { key: 'download', label: '下载', icon: <Download size={14} />, iconOnly: true },
];

function stopToolbarPointer(event: PointerEvent<HTMLElement>) {
  event.stopPropagation();
}

export function ImagePreviewNodeToolbar({
  onAction,
  onAnnotate,
  activeTool,
}: ImagePreviewNodeToolbarProps) {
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
        <button
          key={tool.key}
          className={`image-preview-future-button ${tool.iconOnly ? 'image-preview-future-button--icon' : ''}`.trim()}
          data-testid={`image-preview-toolbar-${tool.key}`}
          data-action-key={tool.key}
          data-planned={tool.planned ? 'true' : undefined}
          type="button"
          title={tool.planned ? `${tool.label}（规划中）` : tool.label}
          aria-label={tool.planned ? `${tool.label} 功能规划中` : tool.label}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            onAction(tool.key, tool.label);
          }}
        >
          {tool.icon}
          {tool.iconOnly ? null : <span className="image-preview-future-label">{tool.label}</span>}
          {tool.hasMenu ? <ChevronDown className="image-preview-future-chevron" size={12} /> : null}
        </button>
      ))}
    </CanvasToolbar>
  );
}
