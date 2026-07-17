import { LockKeyhole } from 'lucide-react';
import { memo, useEffect, useState, type PointerEvent } from 'react';
import type { CanvasPanMode } from '../../types';

function stopOverlayPointer(event: PointerEvent<HTMLElement>) {
  event.stopPropagation();
}

export const CanvasPanSettingsControl = memo(function CanvasPanSettingsControl({
  canvasPanMode,
  onCanvasPanModeChange,
}: {
  canvasPanMode: CanvasPanMode;
  onCanvasPanModeChange: (mode: CanvasPanMode) => void;
}) {
  const [open, setOpen] = useState(false);
  const spacePanModeEnabled = canvasPanMode === 'space-left';

  useEffect(() => {
    if (!open) return undefined;

    const closeOutside = (event: globalThis.PointerEvent) => {
      const target = event.target;
      const element = target instanceof Element ? target : target instanceof Node ? target.parentElement : null;
      if (!element?.closest('.canvas-pan-settings')) setOpen(false);
    };

    window.addEventListener('pointerdown', closeOutside, true);
    return () => window.removeEventListener('pointerdown', closeOutside, true);
  }, [open]);

  return (
    <div
      className={`canvas-pan-settings canvas-pan-settings--zoom${open ? ' is-open' : ''}`}
      data-testid="canvas-pan-settings"
      data-canvas-surface="pan-settings"
      onPointerDown={stopOverlayPointer}
    >
      <button
        className="canvas-pan-settings-trigger"
        data-testid="canvas-pan-settings-trigger"
        type="button"
        aria-expanded={open}
        aria-haspopup="dialog"
        title={`画布设置 · ${spacePanModeEnabled ? 'Space + 左键' : '滚轮/中键'}`}
        aria-label={`打开画布设置，当前移动方式：${spacePanModeEnabled ? 'Space + 左键' : '滚轮或中键'}`}
        onClick={(event) => {
          event.stopPropagation();
          setOpen((value) => !value);
        }}
      >
        <LockKeyhole size={14} aria-hidden="true" />
      </button>

      {open ? (
        <div
          className="canvas-pan-settings-popover"
          data-testid="canvas-pan-settings-popover"
          data-canvas-surface="pan-settings-popover"
          role="dialog"
          aria-label="画布设置"
        >
          <header>
            <strong>画布设置</strong>
            <span>只保存为本机操作习惯，不写入画布内容。</span>
          </header>
          <section aria-label="画布移动方式">
            <span>画布移动方式</span>
            <div className="canvas-pan-mode-toggle" role="radiogroup" aria-label="画布移动方式">
              <button
                type="button"
                role="radio"
                aria-checked={canvasPanMode === 'wheel'}
                className={canvasPanMode === 'wheel' ? 'is-selected' : ''}
                onClick={() => onCanvasPanModeChange('wheel')}
              >
                滚轮/中键
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={spacePanModeEnabled}
                className={spacePanModeEnabled ? 'is-selected' : ''}
                onClick={() => onCanvasPanModeChange('space-left')}
              >
                Space + 左键
              </button>
            </div>
          </section>
          <ul>
            <li>按住 Space 时，左键拖动画布。</li>
            <li>不按 Space 时，左键仍用于框选节点。</li>
          </ul>
        </div>
      ) : null}
    </div>
  );
});
