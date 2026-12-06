import {
  ArrowLeft,
  BellRing,
  BookOpen,
  Eraser,
  Map as MapIcon,
  MoreHorizontal,
  Play,
  SearchCode,
  Share2,
  Sparkles,
  Square,
  TerminalSquare,
  Trash2,
  Upload,
  Wand2,
} from 'lucide-react';
import { memo, useState, type ReactNode } from 'react';
import { useCanvasRenderDiagnostics } from '../../canvas/hooks/useCanvasRenderDiagnostics';
import { useWorkflowStore } from '../../store/workflowStore';
import { selectWorkflowLogCount } from '../../store/workflow/workflowSelectors';
import { useToastStore } from '../../store/toastStore';
import type { CanvasViewMode } from '../../types';
import { AgentEngineControl } from './AgentEngineControl';
import { CanvasButton, CanvasPanel, type CanvasButtonProps } from './ui';

interface CanvasTopbarProps {
  projectName?: string;
  canvasName?: string;
  nodeCount: number;
  edgeCount: number;
  showMinimap: boolean;
  knowledgePanelOpen: boolean;
  hasUnreadAnnouncement: boolean;
  compactTopbar: boolean;
  viewMode?: CanvasViewMode;
  onViewModeChange?: (mode: CanvasViewMode) => void;
  layoutInspectorOpen?: boolean;
  layoutIssueCount?: number;
  aiAssistantOpen?: boolean;
  onToggleAiAssistant?: () => void;
  onRun: () => void;
  onStop: () => void;
  onImport: () => void;
  onCleanup: () => void;
  onClear: () => void;
  onToggleMinimap: () => void;
  onToggleKnowledge: () => void;
  onOpenAnnouncements: () => void;
  onToggleLogs: () => void;
  onToggleTopbarCompact: () => void;
  onOpenCodexAssistant: () => void;
  onOpenCanvasWorkspace?: () => void;
  onAutoLayout?: () => void;
  onToggleLayoutInspector?: () => void;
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

const MODE_CONFIG: Record<CanvasViewMode, { label: string; title: string; detail: string }> = {
  Canvas: { label: 'Canvas', title: '自由画布 (默认模式)', detail: '全功能节点自由编辑与无限连线' },
  Flow: { label: 'Flow', title: '工作流拓扑视图', detail: '已高亮节点与数据流向脉络' },
  Prototype: { label: 'Prototype', title: '原型交互调试模式', detail: '已聚焦输入参数与生成产物调试' },
  Preview: { label: 'Preview', title: '全景展厅演示模式', detail: '已聚焦最终生成产物，隐去编辑手柄' },
};

export const CanvasTopbar = memo(function CanvasTopbar({
  projectName,
  canvasName,
  nodeCount,
  edgeCount,
  showMinimap,
  knowledgePanelOpen,
  hasUnreadAnnouncement,
  compactTopbar,
  viewMode = 'Canvas',
  onViewModeChange,
  layoutInspectorOpen,
  layoutIssueCount,
  aiAssistantOpen,
  onToggleAiAssistant,
  onRun,
  onStop,
  onImport,
  onCleanup,
  onClear,
  onToggleMinimap,
  onToggleKnowledge,
  onOpenAnnouncements,
  onToggleLogs,
  onOpenCodexAssistant,
  onOpenCanvasWorkspace,
  onAutoLayout,
  onToggleLayoutInspector,
}: CanvasTopbarProps) {
  const logCount = useWorkflowStore(selectWorkflowLogCount);
  const pushToast = useToastStore((state) => state.pushToast);
  const [overflowOpen, setOverflowOpen] = useState(false);

  const currentMode = viewMode ?? 'Canvas';
  const handleModeChange = (mode: CanvasViewMode) => {
    onViewModeChange?.(mode);
    const config = MODE_CONFIG[mode];
    pushToast({
      title: config.title,
      detail: config.detail,
      tone: 'info',
    });
  };

  useCanvasRenderDiagnostics('CanvasTopbar', {
    nodeCount,
    edgeCount,
    logCount,
    showMinimap,
    knowledgePanelOpen,
    compactTopbar,
  });

  const handleShare = () => {
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(window.location.href);
      pushToast({
        title: '已复制分享链接',
        detail: '当前 AI 画布工作流链接已保存至剪贴板',
        tone: 'success',
      });
    } else {
      pushToast({
        title: '工作流已就绪',
        detail: '可使用导出功能分享完整画板',
        tone: 'info',
      });
    }
  };

  return (
    <CanvasPanel
      className="canvas-topbar canvas-float floating-glass-toolbar canvas-topbar--spatial-island"
      data-testid="canvas-topbar"
      data-canvas-surface="topbar"
      onPointerDown={(event) => event.stopPropagation()}
      onMouseDown={(event) => event.stopPropagation()}
    >
      {/* 1. Left Segment: Project Identity & Sync */}
      <div className="canvas-island-left">
        {onOpenCanvasWorkspace ? (
          <CanvasButton
            className="compact-button canvas-island-back-btn"
            title="返回工作台"
            onClick={onOpenCanvasWorkspace}
          >
            <ArrowLeft size={14} />
          </CanvasButton>
        ) : null}

        <div className="canvas-brand-info">
          {onOpenCanvasWorkspace ? (
            <button
              type="button"
              className="canvas-project-title-btn"
              title={`当前项目：${projectName ?? '潮丸 Flow AI'}（点击打开项目列表）`}
              onClick={onOpenCanvasWorkspace}
            >
              <span className="canvas-project-title">{projectName ?? '潮丸 Flow AI'}</span>
            </button>
          ) : (
            <span className="canvas-project-title" title={projectName ?? '未命名项目'}>
              {projectName ?? '潮丸 Flow AI'}
            </span>
          )}
          <span className="canvas-project-divider">/</span>
          <span className="canvas-canvas-name">{canvasName ?? '主画布'}</span>
          <span className="canvas-sync-status" title="本地已自动同步">
            <span className="canvas-sync-dot" />
            <small>{nodeCount} 节点 · {edgeCount} 连线</small>
          </span>
        </div>
      </div>

      {/* 2. Center Segment: Mode Switcher & Overflow Tools */}
      <div className="canvas-island-center">
        <div className="canvas-mode-segmented" role="tablist" aria-label="视图模式切换">
          {(['Canvas', 'Flow', 'Prototype', 'Preview'] as const).map((mode) => {
            const config = MODE_CONFIG[mode];
            const isActive = currentMode === mode;
            return (
              <button
                key={mode}
                type="button"
                role="tab"
                aria-selected={isActive}
                title={`${config.title} · ${config.detail}`}
                className={`canvas-mode-btn ${isActive ? 'is-active' : ''}`}
                onClick={() => handleModeChange(mode)}
              >
                {config.label}
              </button>
            );
          })}
        </div>

        {/* Minimalist Secondary Tools Popover Trigger */}
        <div className="canvas-island-overflow-wrap">
          <button
            type="button"
            className={`canvas-island-overflow-btn ${overflowOpen ? 'is-open' : ''}`}
            title="辅助工具与布局检查"
            onClick={() => setOverflowOpen(!overflowOpen)}
          >
            <MoreHorizontal size={15} />
            {layoutIssueCount ? <span className="canvas-overflow-badge">{layoutIssueCount}</span> : null}
          </button>

          {overflowOpen ? (
            <div className="canvas-island-overflow-popover" role="menu">
              {onAutoLayout ? (
                <button
                  type="button"
                  className="canvas-overflow-item"
                  onClick={() => { onAutoLayout(); setOverflowOpen(false); }}
                >
                  <Wand2 size={14} /> 自动整理布局
                </button>
              ) : null}
              {onToggleLayoutInspector ? (
                <button
                  type="button"
                  className={`canvas-overflow-item ${layoutInspectorOpen ? 'is-active' : ''}`}
                  onClick={() => { onToggleLayoutInspector(); setOverflowOpen(false); }}
                >
                  <SearchCode size={14} /> 布局诊断 {layoutIssueCount ? `(${layoutIssueCount})` : ''}
                </button>
              ) : null}
              <button
                type="button"
                className="canvas-overflow-item"
                onClick={() => { onImport(); setOverflowOpen(false); }}
              >
                <Upload size={14} /> 导入画布 JSON
              </button>
              <button
                type="button"
                className="canvas-overflow-item"
                onClick={() => { onCleanup(); setOverflowOpen(false); }}
              >
                <Eraser size={14} /> 清理缓存与孤儿图片
              </button>
              <button
                type="button"
                className={`canvas-overflow-item ${showMinimap ? 'is-active' : ''}`}
                onClick={() => { onToggleMinimap(); setOverflowOpen(false); }}
              >
                <MapIcon size={14} /> 小地图
              </button>
              <button
                type="button"
                className={`canvas-overflow-item ${knowledgePanelOpen ? 'is-active' : ''}`}
                onClick={() => { onToggleKnowledge(); setOverflowOpen(false); }}
              >
                <BookOpen size={14} /> 知识库
              </button>
              <button
                type="button"
                className="canvas-overflow-item"
                onClick={() => { onOpenAnnouncements(); setOverflowOpen(false); }}
              >
                <BellRing size={14} /> 系统公告 {hasUnreadAnnouncement ? '●' : ''}
              </button>
              <button
                type="button"
                className="canvas-overflow-item"
                onClick={() => { onToggleLogs(); setOverflowOpen(false); }}
              >
                <TerminalSquare size={14} /> 运行日志 ({logCount})
              </button>
              <div className="canvas-overflow-divider" />
              <button
                type="button"
                className="canvas-overflow-item is-danger"
                onClick={() => { onClear(); setOverflowOpen(false); }}
              >
                <Trash2 size={14} /> 清空画布
              </button>
            </div>
          ) : null}
        </div>
      </div>

      {/* 3. Right Segment: Agent, Run, Share */}
      <div className="canvas-island-right">
        <AgentEngineControl onCodexSelected={onOpenCodexAssistant} />

        <button
          type="button"
          className={`canvas-island-btn canvas-island-btn--agent ${aiAssistantOpen ? 'is-active' : ''}`}
          title={aiAssistantOpen ? '折叠 AI Agent (⌘J)' : '打开 AI Agent (⌘J)'}
          onClick={onToggleAiAssistant ?? onOpenCodexAssistant}
        >
          <Sparkles size={14} />
          <span>AI Agent</span>
        </button>

        <button
          type="button"
          className="canvas-island-btn canvas-island-btn--share"
          title="分享当前工作流"
          onClick={handleShare}
        >
          <Share2 size={14} />
          <span>分享</span>
        </button>

        <div className="canvas-island-run-group">
          <button
            type="button"
            className="canvas-island-btn canvas-island-btn--run"
            title="运行选中节点"
            onClick={onRun}
          >
            <Play size={12} fill="currentColor" />
            <span>运行</span>
          </button>
          <button
            type="button"
            className="canvas-island-btn canvas-island-btn--stop"
            title="停止运行"
            onClick={onStop}
          >
            <Square size={10} fill="currentColor" />
          </button>
        </div>
      </div>
    </CanvasPanel>
  );
});
