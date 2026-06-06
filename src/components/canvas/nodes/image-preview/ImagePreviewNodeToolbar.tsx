import { ChevronDown, Download, Grid2X2, Grid3X3, WandSparkles } from 'lucide-react';
import type { PointerEvent, ReactNode } from 'react';
import { CanvasToolbar } from '../../ui';

export type ImagePreviewToolbarActionKey = 'retouch' | 'grid' | 'split' | 'download';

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

export function ImagePreviewNodeToolbar({ onAction }: ImagePreviewNodeToolbarProps) {
  return (
    <CanvasToolbar
      className="image-preview-future-toolbar"
      data-testid="image-preview-toolbar"
      data-canvas-surface="image-preview-toolbar"
      aria-label="图片预览快捷操作"
      onPointerDown={stopToolbarPointer}
      onClick={(event) => event.stopPropagation()}
    >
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
