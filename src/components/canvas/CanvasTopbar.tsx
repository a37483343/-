import {
  BellRing,
  BookOpen,
  Eraser,
  Layers3,
  Map as MapIcon,
  MessageSquare,
  Moon,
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
import { memo, type ReactNode } from 'react';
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

export const CanvasTopbar = memo(function CanvasTopbar({
  nodeCount,
  edgeCount,
  showMinimap,
  knowledgePanelOpen,
  hasUnreadAnnouncement,
  themeMode,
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
}: CanvasTopbarProps) {
  const logCount = useWorkflowStore((state) => state.logs.length);
  useCanvasRenderDiagnostics('CanvasTopbar', {
    nodeCount,
    edgeCount,
    logCount,
    showMinimap,
    knowledgePanelOpen,
  });

  return (
    <GlassPanel className="canvas-topbar canvas-float floating-glass-toolbar canvas-topbar--miro">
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

        <div className="canvas-topbar-group canvas-topbar-group--system" aria-label="视图与系统">
          <CanvasToolButton className="canvas-tool-button--import" label="导入" title="导入画布 JSON" onClick={onImport}>
            <Upload size={15} />
          </CanvasToolButton>
          <CanvasToolButton className="canvas-tool-button--cleanup" label="清理" title="清理缓存、无效历史和孤儿图片资产" onClick={onCleanup}>
            <Eraser size={15} />
          </CanvasToolButton>
          <CanvasToolButton className="canvas-tool-button--clear" label="清空" title="清空当前画布" variant="danger" onClick={onClear}>
            <Trash2 size={15} />
          </CanvasToolButton>
          <CanvasToolButton className="canvas-tool-button--minimap" label="小地图" title="显示或隐藏小地图" active={showMinimap} onClick={onToggleMinimap}>
            <MapIcon size={15} />
          </CanvasToolButton>
          <CanvasToolButton className="canvas-tool-button--knowledge" label="知识库" title="打开或关闭知识库面板" active={knowledgePanelOpen} onClick={onToggleKnowledge}>
            <BookOpen size={15} />
          </CanvasToolButton>
          <CanvasToolButton
            label="公告"
            title="查看系统公告"
            className={`canvas-tool-button--announcement system-announcement-trigger ${hasUnreadAnnouncement ? 'is-unread' : ''}`}
            onClick={onOpenAnnouncements}
          >
            <BellRing size={15} />
          </CanvasToolButton>
          <CanvasToolButton
            label={themeMode === 'light' ? '夜间' : '日间'}
            title={themeMode === 'light' ? '切换到夜间模式' : '切换到日间模式'}
            className="canvas-tool-button--theme theme-toggle-button"
            active={themeMode === 'light'}
            onClick={onToggleTheme}
          >
            {themeMode === 'light' ? <Moon size={15} /> : <SunMedium size={15} />}
          </CanvasToolButton>
          <CanvasToolButton className="canvas-tool-button--logs" label={`日志 ${logCount}`} title="打开或关闭运行日志" onClick={onToggleLogs}>
            <TerminalSquare size={15} />
          </CanvasToolButton>
        </div>
      </div>
    </GlassPanel>
  );
});
