import { Copy, Map as MapIcon, Maximize2, Redo2, ScanSearch, Undo2 } from 'lucide-react';
import { memo, useEffect, useState, type ReactNode } from 'react';

function UtilityButton({
  label,
  disabled = false,
  onClick,
  children,
}: {
  label: string;
  disabled?: boolean;
  onClick?: () => void;
  children: ReactNode;
}) {
  return (
    <button type="button" title={label} aria-label={label} disabled={disabled} onClick={onClick}>
      {children}
    </button>
  );
}

export const CanvasViewportUtilityBar = memo(function CanvasViewportUtilityBar({
  canCopy,
  minimapVisible,
  onUndo,
  onCopy,
  onToggleMinimap,
  onFit,
}: {
  canCopy: boolean;
  minimapVisible: boolean;
  onUndo: () => void;
  onCopy: () => void;
  onToggleMinimap: () => void;
  onFit: () => void;
}) {
  const [fullscreen, setFullscreen] = useState(Boolean(document.fullscreenElement));

  useEffect(() => {
    const update = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', update);
    return () => document.removeEventListener('fullscreenchange', update);
  }, []);

  async function toggleFullscreen() {
    if (document.fullscreenElement) {
      await document.exitFullscreen();
      return;
    }
    await document.documentElement.requestFullscreen();
  }

  return (
    <div
      className="canvas-viewport-utility-bar"
      data-testid="canvas-viewport-utility-bar"
      role="toolbar"
      aria-label="画布视图工具"
      onPointerDown={(event) => event.stopPropagation()}
    >
      <UtilityButton label="撤销上一步" onClick={onUndo}><Undo2 size={16} /></UtilityButton>
      <UtilityButton label="重做暂不可用" disabled><Redo2 size={16} /></UtilityButton>
      <span aria-hidden="true" />
      <UtilityButton label="复制选中节点" disabled={!canCopy} onClick={onCopy}><Copy size={15} /></UtilityButton>
      <UtilityButton label={minimapVisible ? '隐藏小地图' : '显示小地图'} onClick={onToggleMinimap}><MapIcon size={15} /></UtilityButton>
      <UtilityButton label="适应画布内容" onClick={onFit}><ScanSearch size={16} /></UtilityButton>
      <span aria-hidden="true" />
      <UtilityButton label={fullscreen ? '退出全屏' : '进入全屏'} onClick={() => void toggleFullscreen()}><Maximize2 size={16} /></UtilityButton>
    </div>
  );
});
