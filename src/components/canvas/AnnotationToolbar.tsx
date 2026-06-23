import { ArrowUpRight, Check, CheckCircle2, Circle, Eraser, Palette, PenLine, Sparkles, Trash2, Undo2, X } from 'lucide-react';
import { useState, type CSSProperties, type PointerEvent, type WheelEvent } from 'react';
import type { CanvasImageAnnotationType } from '../../types';

interface AnnotationToolbarProps {
  visible: boolean;
  expanded: boolean;
  annotationMode: boolean;
  canAnnotate: boolean;
  annotationCount: number;
  running: boolean;
  annotationTool: CanvasImageAnnotationType;
  color: string;
  strokeWidth: number;
  selectedAnnotationId?: string;
  placementStyle?: CSSProperties;
  placement?: 'top' | 'right' | 'bottom' | 'left';
  pendingLabel?: {
    x: number;
    y: number;
    value: string;
  } | null;
  onEnterAnnotationMode: () => void;
  onExitAnnotationMode: () => void;
  onAnnotationToolChange: (tool: CanvasImageAnnotationType) => void;
  onColorChange: (color: string) => void;
  onStrokeWidthChange: (width: number) => void;
  onDeleteSelected: () => void;
  onUndo: () => void;
  onClear: () => void;
  onRun: () => void;
  onLabelChange: (value: string) => void;
  onConfirmLabel: () => void;
  onCancelLabel: () => void;
}

const QUICK_COLORS = ['#c93a3a', '#f97316', '#facc15', '#22c55e', '#38bdf8', '#6366f1', '#111827'];

function stopToolbarPointer(event: PointerEvent<HTMLElement>) {
  event.stopPropagation();
}

function stopToolbarWheel(event: WheelEvent<HTMLElement>) {
  event.stopPropagation();
}

export function AnnotationToolbar({
  visible,
  expanded,
  annotationMode,
  canAnnotate,
  annotationCount,
  running,
  annotationTool,
  color,
  strokeWidth,
  selectedAnnotationId,
  placementStyle,
  placement = 'top',
  pendingLabel,
  onEnterAnnotationMode,
  onExitAnnotationMode,
  onAnnotationToolChange,
  onColorChange,
  onStrokeWidthChange,
  onDeleteSelected,
  onUndo,
  onClear,
  onRun,
  onLabelChange,
  onConfirmLabel,
  onCancelLabel,
}: AnnotationToolbarProps) {
  const [stylePanelOpen, setStylePanelOpen] = useState(false);

  if (!visible) {
    return null;
  }

  const styleDisabled = !canAnnotate || running;

  return (
    <>
      {!expanded ? (
        <div
          className="annotation-floating-toolbar annotation-floating-toolbar--trigger"
          style={placementStyle}
          onPointerDown={stopToolbarPointer}
          onWheel={stopToolbarWheel}
        >
          <button
            type="button"
            className="annotation-trigger-button"
            disabled={!canAnnotate}
            title="对当前图片直接标注并生成修改图"
            aria-label="打开图片标注修改"
            onClick={onEnterAnnotationMode}
          >
            <PenLine size={15} />
            <span>标注</span>
          </button>
        </div>
      ) : (
        <div
          className={[
            'annotation-floating-toolbar',
            'annotation-floating-toolbar--expanded',
            `is-placement-${placement}`,
            stylePanelOpen && !styleDisabled ? 'is-style-open' : '',
            annotationMode ? 'is-marking' : '',
            running ? 'is-running' : '',
          ].filter(Boolean).join(' ')}
          style={placementStyle}
          role="toolbar"
          aria-label="图片标注修改工具"
          onPointerDown={stopToolbarPointer}
          onWheel={stopToolbarWheel}
        >
          {stylePanelOpen && !styleDisabled ? (
            <div className="annotation-style-row" aria-label="标注样式">
              <span className="annotation-style-row__label">颜色</span>
              <div className="annotation-style-color-grid">
                {QUICK_COLORS.map((quickColor) => (
                  <button
                    key={quickColor}
                    type="button"
                    className={[
                      'annotation-style-color',
                      quickColor.toLowerCase() === color.toLowerCase() ? 'is-active' : '',
                    ].filter(Boolean).join(' ')}
                    title={quickColor}
                    aria-label={`使用颜色 ${quickColor}`}
                    onClick={() => onColorChange(quickColor)}
                  >
                    <span style={{ background: quickColor }} />
                  </button>
                ))}
                <label className="annotation-style-color annotation-style-color--custom" title="自定义颜色">
                  <Palette size={13} />
                  <input
                    type="color"
                    value={color}
                    aria-label="自定义标注颜色"
                    onChange={(event) => onColorChange(event.target.value)}
                  />
                </label>
              </div>

              <span className="annotation-style-row__label">线宽</span>
              <div className="annotation-style-strokes">
                {[2, 3, 5].map((width) => (
                  <button
                    key={width}
                    type="button"
                    className={strokeWidth === width ? 'is-active' : undefined}
                    title={`线宽 ${width}`}
                    aria-pressed={strokeWidth === width}
                    onClick={() => onStrokeWidthChange(width)}
                  >
                    <span className={`annotation-stroke-preview annotation-stroke-preview--${width}`} aria-hidden="true" />
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          <div className="annotation-toolbar-status" title={annotationMode ? '正在标注当前图片' : '标注修改'}>
            <span className="annotation-toolbar-status__dot" aria-hidden="true" />
            <PenLine size={14} />
            <span>标注</span>
          </div>

          <div className="annotation-toolbar-section annotation-toolbar-section--tools">
            <div className="annotation-tool-control" aria-label="标注形状">
              <button
                type="button"
                className={annotationTool === 'circle-text' ? 'is-active' : undefined}
                disabled={!canAnnotate || running}
                title="圈选区域"
                aria-pressed={annotationTool === 'circle-text'}
                onClick={() => onAnnotationToolChange('circle-text')}
              >
                <Circle size={14} />
                <span>圈选</span>
              </button>
              <button
                type="button"
                className={annotationTool === 'arrow-text' ? 'is-active' : undefined}
                disabled={!canAnnotate || running}
                title="箭头指向"
                aria-pressed={annotationTool === 'arrow-text'}
                onClick={() => onAnnotationToolChange('arrow-text')}
              >
                <ArrowUpRight size={14} />
                <span>箭头</span>
              </button>
            </div>
          </div>

          <div className="annotation-toolbar-section annotation-toolbar-section--style">
            <div className="annotation-style-control">
              <button
                type="button"
                className="annotation-style-button"
                disabled={styleDisabled}
                title="颜色和线宽"
                aria-label="颜色和线宽"
                aria-expanded={stylePanelOpen}
                onClick={() => setStylePanelOpen((current) => !current)}
              >
                <Palette size={14} />
                <span className="annotation-color-swatch" style={{ background: color }} />
                <span className={`annotation-stroke-preview annotation-stroke-preview--${strokeWidth}`} aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="annotation-toolbar-section annotation-toolbar-section--edit">
            <button
              type="button"
              className="annotation-icon-button"
              disabled={!annotationCount || running}
              title="撤销上一条标注"
              aria-label="撤销上一条标注"
              onClick={onUndo}
            >
              <Undo2 size={15} />
            </button>
            <button
              type="button"
              className="annotation-icon-button annotation-icon-button--danger"
              disabled={!selectedAnnotationId || running}
              title="删除选中标注"
              aria-label="删除选中标注"
              onClick={onDeleteSelected}
            >
              <Trash2 size={15} />
            </button>
            <button
              type="button"
              className="annotation-icon-button"
              disabled={!annotationCount || running}
              title="清空当前图片标注"
              aria-label="清空当前图片标注"
              onClick={onClear}
            >
              <Eraser size={15} />
            </button>
          </div>

          <div className="annotation-toolbar-actions">
            <button
              type="button"
              className="annotation-done-button"
              title="完成标注并收起工具"
              onClick={onExitAnnotationMode}
            >
              <CheckCircle2 size={15} />
              <span>完成</span>
            </button>
            <button
              type="button"
              className="annotation-generate-button"
              disabled={!annotationCount || running}
              title="根据当前标注生成修改图"
              onClick={onRun}
            >
              <Sparkles size={15} />
              <span>{running ? '生成中' : '生成修改图'}</span>
            </button>
          </div>
        </div>
      )}

      {pendingLabel ? (
        <div
          className="annotation-label-popover"
          style={{ left: pendingLabel.x + 14, top: pendingLabel.y + 14 }}
          role="dialog"
          aria-label="标注说明"
          onPointerDown={stopToolbarPointer}
          onWheel={stopToolbarWheel}
        >
          <textarea
            autoFocus
            value={pendingLabel.value}
            placeholder="输入修改要求，例如：把这里调亮一点"
            onChange={(event) => onLabelChange(event.target.value)}
            onKeyDown={(event) => {
              if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
                event.preventDefault();
                onConfirmLabel();
              }
              if (event.key === 'Escape') {
                event.preventDefault();
                onCancelLabel();
              }
            }}
          />
          <div className="annotation-label-popover__actions">
            <button type="button" onClick={onCancelLabel}>
              <X size={13} />
              取消
            </button>
            <button type="button" className="is-primary" onClick={onConfirmLabel}>
              <Check size={13} />
              保存
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}
