import {
  BellRing,
  BookOpen,
  ChevronsLeftRight,
  Eraser,
  Ellipsis,
  Layers3,
  Map as MapIcon,
  MessageSquare,
  Moon,
  PanelTopClose,
  Play,
  Settings2,
  ShoppingBag,
  Square,
  SunMedium,
  TerminalSquare,
  Trash2,
  Upload,
  WandSparkles,
} from 'lucide-react';
import { memo, useEffect, useRef, useState, type ReactNode } from 'react';
import { useWorkflowStore } from '../../store/workflowStore';
import { GlassButton } from '../ui/GlassButton';
import { GlassPanel } from '../ui/GlassPanel';
import { useCanvasRenderDiagnostics } from '../../canvas/hooks/useCanvasRenderDiagnostics';

type CanvasThemeMode = 'dark' | 'light';

interface CanvasTopbarProps {
  nodeCount: number;
  edgeCount: number;
  showMinimap: boolean;
  knowledgePanelOpen: boolean;
  hasUnreadAnnouncement: boolean;
  themeMode: CanvasThemeMode;
  compactTopbar: boolean;
  onAddApi: () => void;
  onAddPrompt: () => void;
  onAddPromptOptimizer: () => void;
  onAddMetaInstruction: () => void;
  onAddEcommercePoster: () => void;
  onRun: () => void;
  onStop: () => void;
  onImport: () => void;
  onCleanup: () => void;
  onClear: () => void;
  onToggleMinimap: () => void;
  onToggleKnowledge: () => void;
  onOpenAnnouncements: () => void;
  onToggleTheme: () => void;
  onToggleLogs: () => void;
  onToggleTopbarCompact: () => void;
}

function CanvasToolButton({
  label,
  title,
  children,
  className,
  ...props
}: Omit<Parameters<typeof GlassButton>[0], 'children'> & {
  label: string;
  children: ReactNode;
}) {
  return (
    <GlassButton className={`compact-button canvas-tool-button ${className ?? ''}`.trim()} title={title ?? label} {...props}>
      <span className="canvas-tool-icon" aria-hidden="true">
        {children}
      </span>
      <span className="canvas-action-label">{label}</span>
    </GlassButton>
  );
}

function CanvasMoreMenuItem({
  label,
  detail,
  title,
  children,
  active,
  variant = 'default',
  className,
  onClick,
}: {
  label: string;
  detail: string;
  title?: string;
  children: ReactNode;
  active?: boolean;
  variant?: 'default' | 'primary' | 'danger' | 'warning';
  className?: string;
  onClick: () => void;
}) {
  return (
    <button
      className={[
        'canvas-more-menu-item',
        variant !== 'default' ? `canvas-more-menu-item--${variant}` : '',
        active ? 'is-active' : '',
        className,
      ].filter(Boolean).join(' ')}
      type="button"
      role="menuitem"
      title={title ?? detail}
      onClick={onClick}
    >
      <span className="canvas-tool-icon" aria-hidden="true">
        {children}
      </span>
      <span className="canvas-more-menu-copy">
        <strong>{label}</strong>
        <small>{detail}</small>
      </span>
    </button>
  );
}

export const CanvasTopbar = memo(function CanvasTopbar({
  nodeCount,
  edgeCount,
  showMinimap,
  knowledgePanelOpen,
  hasUnreadAnnouncement,
  themeMode,
  compactTopbar,
  onAddApi,
  onAddPrompt,
  onAddPromptOptimizer,
  onAddMetaInstruction,
  onAddEcommercePoster,
  onRun,
  onStop,
  onImport,
  onCleanup,
  onClear,
  onToggleMinimap,
  onToggleKnowledge,
  onOpenAnnouncements,
  onToggleTheme,
  onToggleLogs,
  onToggleTopbarCompact,
}: CanvasTopbarProps) {
  const logCount = useWorkflowStore((state) => state.logs.length);
  const [moreOpen, setMoreOpen] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!moreOpen) {
      return undefined;
    }

    function closeOnOutsidePointer(event: PointerEvent) {
      if (event.target instanceof Node && moreMenuRef.current?.contains(event.target)) {
        return;
      }
      setMoreOpen(false);
    }

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setMoreOpen(false);
      }
    }

    window.addEventListener('pointerdown', closeOnOutsidePointer);
    window.addEventListener('keydown', closeOnEscape);
    return () => {
      window.removeEventListener('pointerdown', closeOnOutsidePointer);
      window.removeEventListener('keydown', closeOnEscape);
    };
  }, [moreOpen]);

  function runMenuAction(action: () => void) {
    setMoreOpen(false);
    action();
  }

  useCanvasRenderDiagnostics('CanvasTopbar', {
    nodeCount,
    edgeCount,
    logCount,
    showMinimap,
    knowledgePanelOpen,
    compactTopbar,
  });

  return (
    <GlassPanel className={`canvas-topbar canvas-float floating-glass-toolbar canvas-topbar--miro ${compactTopbar ? 'is-compact' : 'is-comfortable'}`}>
      <div className="canvas-brand" title="AI 节点画布">
        <Layers3 size={18} />
        <strong>AI 节点画布</strong>
        <span className="canvas-brand-stats" aria-label={`${nodeCount} 个节点，${edgeCount} 条连线`}>
          <span>{nodeCount} 节点 · {edgeCount} 连线</span>
        </span>
      </div>

      <div className="canvas-topbar-actions" aria-label="画布工具栏">
        <div className="canvas-topbar-group canvas-topbar-group--create" aria-label="创建节点">
          <CanvasToolButton className="canvas-tool-button--api" label="API" title="添加 API 设置节点" onClick={onAddApi}>
            <Settings2 size={15} />
          </CanvasToolButton>
          <CanvasToolButton className="canvas-tool-button--prompt" label="Prompt" title="添加 Prompt 节点" onClick={onAddPrompt}>
            <MessageSquare size={15} />
          </CanvasToolButton>
          <CanvasToolButton className="canvas-tool-button--optimizer" label="优化" title="添加提示词优化节点" onClick={onAddPromptOptimizer}>
            <WandSparkles size={15} />
          </CanvasToolButton>
          <CanvasToolButton className="canvas-tool-button--meta-instruction" label="元指令" title="添加通用元指令节点" onClick={onAddMetaInstruction}>
            <WandSparkles size={15} />
          </CanvasToolButton>
          <CanvasToolButton className="canvas-tool-button--ecommerce-poster" label="电商" title="添加电商海报通用节点" onClick={onAddEcommercePoster}>
            <ShoppingBag size={15} />
          </CanvasToolButton>
        </div>

        <div className="canvas-topbar-group canvas-topbar-group--run" aria-label="运行">
          <CanvasToolButton className="canvas-tool-button--run" label="运行" title="运行选中节点" variant="primary" onClick={onRun}>
            <Play size={15} />
          </CanvasToolButton>
          <CanvasToolButton className="canvas-tool-button--stop" label="停止" title="停止正在运行的节点" variant="warning" onClick={onStop}>
            <Square size={15} />
          </CanvasToolButton>
        </div>

        <div className="canvas-topbar-group canvas-topbar-group--more" aria-label="更多工具" ref={moreMenuRef}>
          <CanvasToolButton
            className="canvas-tool-button--more"
            label="更多"
            title="打开更多画布工具"
            active={moreOpen}
            aria-haspopup="menu"
            aria-expanded={moreOpen}
            onClick={() => setMoreOpen((value) => !value)}
          >
            <Ellipsis size={15} />
          </CanvasToolButton>

          {moreOpen ? (
            <div className="canvas-more-menu" role="menu" aria-label="更多画布工具">
              <CanvasMoreMenuItem label="导入" detail="导入画布 JSON" className="canvas-tool-button--import" onClick={() => runMenuAction(onImport)}>
                <Upload size={15} />
              </CanvasMoreMenuItem>
              <CanvasMoreMenuItem label="清理" detail="缓存、历史和孤儿图片" className="canvas-tool-button--cleanup" onClick={() => runMenuAction(onCleanup)}>
                <Eraser size={15} />
              </CanvasMoreMenuItem>
              <CanvasMoreMenuItem label="小地图" detail={showMinimap ? '当前已显示' : '当前已隐藏'} className="canvas-tool-button--minimap" active={showMinimap} onClick={() => runMenuAction(onToggleMinimap)}>
                <MapIcon size={15} />
              </CanvasMoreMenuItem>
              <CanvasMoreMenuItem label="知识库" detail={knowledgePanelOpen ? '关闭知识库面板' : '打开知识库面板'} className="canvas-tool-button--knowledge" active={knowledgePanelOpen} onClick={() => runMenuAction(onToggleKnowledge)}>
                <BookOpen size={15} />
              </CanvasMoreMenuItem>
              <CanvasMoreMenuItem label="公告" detail={hasUnreadAnnouncement ? '有未读更新' : '查看系统公告'} className={`canvas-tool-button--announcement system-announcement-trigger ${hasUnreadAnnouncement ? 'is-unread' : ''}`} onClick={() => runMenuAction(onOpenAnnouncements)}>
                <BellRing size={15} />
              </CanvasMoreMenuItem>
              <CanvasMoreMenuItem label={themeMode === 'light' ? '夜间' : '日间'} detail={themeMode === 'light' ? '切换到夜间模式' : '切换到日间模式'} className="canvas-tool-button--theme theme-toggle-button" active={themeMode === 'light'} onClick={() => runMenuAction(onToggleTheme)}>
                {themeMode === 'light' ? <Moon size={15} /> : <SunMedium size={15} />}
              </CanvasMoreMenuItem>
              <CanvasMoreMenuItem label={compactTopbar ? '展开标签' : '紧凑模式'} detail={compactTopbar ? '显示顶栏文字' : '只保留图标按钮'} className="canvas-tool-button--compact-toggle" active={compactTopbar} onClick={() => runMenuAction(onToggleTopbarCompact)}>
                {compactTopbar ? <ChevronsLeftRight size={15} /> : <PanelTopClose size={15} />}
              </CanvasMoreMenuItem>
              <CanvasMoreMenuItem label={`日志 ${logCount}`} detail="打开或关闭运行日志" className="canvas-tool-button--logs" onClick={() => runMenuAction(onToggleLogs)}>
                <TerminalSquare size={15} />
              </CanvasMoreMenuItem>
              <CanvasMoreMenuItem label="清空" detail="清空当前画布" className="canvas-tool-button--clear" variant="danger" onClick={() => runMenuAction(onClear)}>
                <Trash2 size={15} />
              </CanvasMoreMenuItem>
            </div>
          ) : null}
        </div>
      </div>
    </GlassPanel>
  );
});
