import {
  BellRing,
  BookOpen,
  ChevronsLeftRight,
  Clapperboard,
  Eraser,
  Ellipsis,
  Map as MapIcon,
  MessageSquare,
  Moon,
  PanelTopClose,
  Play,
  Settings2,
  ShoppingBag,
  Sparkles,
  Square,
  SunMedium,
  TerminalSquare,
  Trash2,
  Upload,
} from 'lucide-react';
import { memo, useEffect, useRef, useState, type ReactNode } from 'react';
import { useWorkflowStore } from '../../store/workflowStore';
import { selectWorkflowLogCount } from '../../store/workflow/workflowSelectors';
import { useCanvasRenderDiagnostics } from '../../canvas/hooks/useCanvasRenderDiagnostics';
import { AgentEngineControl } from './AgentEngineControl';
import { CanvasButton, CanvasMenuItemButton, CanvasPanel, canvasUiAttributes, type CanvasButtonProps } from './ui';

type CanvasThemeMode = 'dark' | 'light';

interface CanvasTopbarProps {
  projectId?: string;
  nodeCount: number;
  edgeCount: number;
  showMinimap: boolean;
  knowledgePanelOpen: boolean;
  hasUnreadAnnouncement: boolean;
  themeMode: CanvasThemeMode;
  compactTopbar: boolean;
  apiSettingsOpen: boolean;
  onToggleApiSettings: () => void;
  onAddPrompt: () => void;
  onAddEcommercePoster: () => void;
  onAddDirector: () => void;
  onAddVideoReferenceTemplate: () => void;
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

function testIdForLabel(label: string) {
  return `canvas-more-menu-item-${label}`;
}

function CanvasToolButton({
  label,
  title,
  children,
  className,
  ...props
}: Omit<CanvasButtonProps, 'children'> & {
  label: string;
  children: ReactNode;
}) {
  return (
    <CanvasButton className={`compact-button canvas-tool-button ${className ?? ''}`.trim()} title={title ?? label} {...props}>
      <span className="canvas-tool-icon" aria-hidden="true">
        {children}
      </span>
      <span className="canvas-action-label">{label}</span>
    </CanvasButton>
  );
}

function CanvasMoreMenuItem({
  label,
  detail,
  title,
  testId,
  children,
  active,
  variant = 'default',
  className,
  onClick,
}: {
  label: string;
  detail: string;
  title?: string;
  testId?: string;
  children: ReactNode;
  active?: boolean;
  variant?: 'default' | 'primary' | 'danger' | 'warning';
  className?: string;
  onClick: () => void;
}) {
  return (
    <CanvasMenuItemButton
      baseClassName="canvas-more-menu-item"
      className={className}
      active={active}
      variant={variant}
      role="menuitem"
      data-testid={testId ?? testIdForLabel(label)}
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
    </CanvasMenuItemButton>
  );
}

export const CanvasTopbar = memo(function CanvasTopbar({
  projectId,
  nodeCount,
  edgeCount,
  showMinimap,
  knowledgePanelOpen,
  hasUnreadAnnouncement,
  themeMode,
  compactTopbar,
  apiSettingsOpen,
  onToggleApiSettings,
  onAddPrompt,
  onAddEcommercePoster,
  onAddDirector,
  onAddVideoReferenceTemplate,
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
  const logCount = useWorkflowStore(selectWorkflowLogCount);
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
    <CanvasPanel
      className={`canvas-topbar canvas-float floating-glass-toolbar canvas-topbar--miro ${compactTopbar ? 'is-compact' : 'is-comfortable'}`}
      data-testid="canvas-topbar"
      data-canvas-surface="topbar"
    >
      <div className="canvas-brand" title="潮丸 Flow AI 画布">
        <img className="canvas-brand-icon" src="/app-icon.png" alt="丸仔" title="丸仔" draggable={false} />
        <strong>潮丸 Flow AI 画布</strong>
        <span className="canvas-brand-stats" aria-label={`AI 视觉工作台，${nodeCount} 个节点，${edgeCount} 条连线`}>
          <span>AI 视觉工作台</span>
        </span>
      </div>

      <div className="canvas-topbar-actions" aria-label="画布工具栏">
        <div className="canvas-topbar-group canvas-topbar-group--create" aria-label="创建节点">
          <CanvasToolButton
            className="canvas-api-settings-toggle canvas-tool-button--api"
            data-testid="canvas-topbar-api-settings"
            label="API 设置"
            title="打开 API 设置"
            active={apiSettingsOpen}
            onClick={onToggleApiSettings}
          >
            <Settings2 size={15} />
          </CanvasToolButton>
          <CanvasToolButton className="canvas-tool-button--prompt" data-testid="canvas-topbar-add-prompt" label="Prompt" title="添加 Prompt 节点" onClick={onAddPrompt}>
            <MessageSquare size={15} />
          </CanvasToolButton>
          <CanvasToolButton className="canvas-tool-button--ecommerce-poster" data-testid="canvas-topbar-add-ecommerce" label="电商" title="添加电商海报通用节点" onClick={onAddEcommercePoster}>
            <ShoppingBag size={15} />
          </CanvasToolButton>
          <CanvasToolButton className="canvas-tool-button--director" data-testid="canvas-topbar-add-director" label="导演台" title="添加导演台节点" onClick={onAddDirector}>
            <Clapperboard size={15} />
          </CanvasToolButton>
          <CanvasToolButton className="canvas-tool-button--video-reference" data-testid="canvas-topbar-add-video-reference" label="视频链路" title="创建文本、3D 取景、图片生成和结果预览链路" onClick={onAddVideoReferenceTemplate}>
            <Sparkles size={15} />
          </CanvasToolButton>
        </div>

        <div className="canvas-topbar-group canvas-topbar-group--run" aria-label="运行">
          <AgentEngineControl projectId={projectId} />
          <CanvasToolButton className="canvas-tool-button--run" data-testid="canvas-topbar-run" label="运行" title="运行选中节点" variant="primary" onClick={onRun}>
            <Play size={15} />
          </CanvasToolButton>
          <CanvasToolButton className="canvas-tool-button--stop" data-testid="canvas-topbar-stop" label="停止" title="停止正在运行的节点" variant="warning" onClick={onStop}>
            <Square size={15} />
          </CanvasToolButton>
        </div>

        <div className="canvas-topbar-group canvas-topbar-group--more" aria-label="更多工具" ref={moreMenuRef}>
          <CanvasToolButton
            className="canvas-tool-button--more"
            data-testid="canvas-topbar-more"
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
            <div
              {...canvasUiAttributes('menu')}
              className="canvas-more-menu"
              data-testid="canvas-more-menu"
              data-canvas-surface="topbar-more-menu"
              role="menu"
              aria-label="更多画布工具"
            >
              <CanvasMoreMenuItem label="导入" detail="导入画布 JSON" testId="canvas-more-menu-item-import" className="canvas-tool-button--import" onClick={() => runMenuAction(onImport)}>
                <Upload size={15} />
              </CanvasMoreMenuItem>
              <CanvasMoreMenuItem label="清理" detail="缓存、历史和孤儿图片" testId="canvas-more-menu-item-cleanup" className="canvas-tool-button--cleanup" onClick={() => runMenuAction(onCleanup)}>
                <Eraser size={15} />
              </CanvasMoreMenuItem>
              <CanvasMoreMenuItem label="小地图" detail={showMinimap ? '当前已显示' : '当前已隐藏'} testId="canvas-more-menu-item-minimap" className="canvas-tool-button--minimap" active={showMinimap} onClick={() => runMenuAction(onToggleMinimap)}>
                <MapIcon size={15} />
              </CanvasMoreMenuItem>
              <CanvasMoreMenuItem label="知识库" detail={knowledgePanelOpen ? '关闭知识库面板' : '打开知识库面板'} testId="canvas-more-menu-item-knowledge" className="canvas-tool-button--knowledge" active={knowledgePanelOpen} onClick={() => runMenuAction(onToggleKnowledge)}>
                <BookOpen size={15} />
              </CanvasMoreMenuItem>
              <CanvasMoreMenuItem label="公告" detail={hasUnreadAnnouncement ? '有未读更新' : '查看系统公告'} testId="canvas-more-menu-item-announcement" className={`canvas-tool-button--announcement system-announcement-trigger ${hasUnreadAnnouncement ? 'is-unread' : ''}`} onClick={() => runMenuAction(onOpenAnnouncements)}>
                <BellRing size={15} />
              </CanvasMoreMenuItem>
              <CanvasMoreMenuItem label={themeMode === 'light' ? '夜间' : '日间'} detail={themeMode === 'light' ? '切换到夜间模式' : '切换到日间模式'} testId="canvas-more-menu-item-theme" className="canvas-tool-button--theme theme-toggle-button" active={themeMode === 'light'} onClick={() => runMenuAction(onToggleTheme)}>
                {themeMode === 'light' ? <Moon size={15} /> : <SunMedium size={15} />}
              </CanvasMoreMenuItem>
              <CanvasMoreMenuItem label={compactTopbar ? '展开标签' : '紧凑模式'} detail={compactTopbar ? '显示顶栏文字' : '只保留图标按钮'} testId="canvas-more-menu-item-compact" className="canvas-tool-button--compact-toggle" active={compactTopbar} onClick={() => runMenuAction(onToggleTopbarCompact)}>
                {compactTopbar ? <ChevronsLeftRight size={15} /> : <PanelTopClose size={15} />}
              </CanvasMoreMenuItem>
              <CanvasMoreMenuItem label={`日志 ${logCount}`} detail="打开或关闭运行日志" testId="canvas-more-menu-item-logs" className="canvas-tool-button--logs" onClick={() => runMenuAction(onToggleLogs)}>
                <TerminalSquare size={15} />
              </CanvasMoreMenuItem>
              <CanvasMoreMenuItem label="清空" detail="清空当前画布" testId="canvas-more-menu-item-clear" className="canvas-tool-button--clear" variant="danger" onClick={() => runMenuAction(onClear)}>
                <Trash2 size={15} />
              </CanvasMoreMenuItem>
            </div>
          ) : null}
        </div>
      </div>
    </CanvasPanel>
  );
});
