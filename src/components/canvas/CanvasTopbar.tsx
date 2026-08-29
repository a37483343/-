import {
  ArrowLeft,
  BellRing,
  BookOpen,
  ChevronsLeftRight,
  Eraser,
  LayoutGrid,
  Map as MapIcon,
  PanelTopClose,
  Play,
  SearchCode,
  Square,
  TerminalSquare,
  Trash2,
  Upload,
  Wand2,
} from 'lucide-react';
import { memo, type ReactNode } from 'react';
import { useCanvasRenderDiagnostics } from '../../canvas/hooks/useCanvasRenderDiagnostics';
import { useWorkflowStore } from '../../store/workflowStore';
import { selectWorkflowLogCount } from '../../store/workflow/workflowSelectors';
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
  layoutInspectorOpen?: boolean;
  layoutIssueCount?: number;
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

export const CanvasTopbar = memo(function CanvasTopbar({
  projectName,
  canvasName,
  nodeCount,
  edgeCount,
  showMinimap,
  knowledgePanelOpen,
  hasUnreadAnnouncement,
  compactTopbar,
  layoutInspectorOpen,
  layoutIssueCount,
  onRun,
  onStop,
  onImport,
  onCleanup,
  onClear,
  onToggleMinimap,
  onToggleKnowledge,
  onOpenAnnouncements,
  onToggleLogs,
  onToggleTopbarCompact,
  onOpenCodexAssistant,
  onOpenCanvasWorkspace,
  onAutoLayout,
  onToggleLayoutInspector,
}: CanvasTopbarProps) {
  const logCount = useWorkflowStore(selectWorkflowLogCount);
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
      <div className="canvas-brand" title={projectName ? `当前项目：${projectName}` : '潮丸 Flow AI 画布'}>
        <img className="canvas-brand-icon" src="/brand-mark.svg" alt="潮丸 Flow AI" title="潮丸 Flow AI" draggable={false} />
        <span className="canvas-brand-copy">
          <strong>潮丸 Flow AI 画布</strong>
          <small><span className="canvas-brand-canvas-name">{canvasName ?? '主画布'}</span>{projectName ? ` · ${projectName}` : ''}</small>
        </span>
        <span className="canvas-brand-stats" aria-label={`AI 视觉工作台，${nodeCount} 个节点，${edgeCount} 条连线`}>
          <span>{nodeCount} 节点 · {edgeCount} 连线</span>
        </span>
      </div>

      {onOpenCanvasWorkspace ? (
        <CanvasButton
          className="compact-button canvas-topbar-canvas-workspace-button"
          title="返回项目画布工作台"
          onClick={onOpenCanvasWorkspace}
        >
          <ArrowLeft size={14} />
          <span className="canvas-action-label">返回画布工作台</span>
        </CanvasButton>
      ) : null}

      <div className="canvas-topbar-center" data-testid="canvas-topbar-center-tools">
        <div className="canvas-topbar-toolstrip" role="toolbar" aria-label="画布工具">
          <div className="canvas-topbar-toolgroup" role="group" aria-label="布局与整理">
            {onAutoLayout ? (
              <CanvasToolButton
                className="canvas-tool-button--autolayout"
                data-testid="canvas-topbar-tool-autolayout"
                label="整理"
                title="自动对齐与整理画布节点，消除重叠并理顺 Flow 流向"
                onClick={onAutoLayout}
              >
                <Wand2 size={15} />
              </CanvasToolButton>
            ) : null}
            {onToggleLayoutInspector ? (
              <CanvasToolButton
                className={`canvas-tool-button--inspector ${layoutInspectorOpen ? 'is-active' : ''} ${layoutIssueCount ? 'has-issues' : ''}`}
                data-testid="canvas-topbar-tool-inspector"
                label={layoutIssueCount ? `检查 ${layoutIssueCount}` : '检查'}
                title={layoutInspectorOpen ? '关闭布局诊断' : `开启布局诊断${layoutIssueCount ? `（检测到 ${layoutIssueCount} 项待优化）` : ''}`}
                active={layoutInspectorOpen}
                onClick={onToggleLayoutInspector}
              >
                <SearchCode size={15} />
              </CanvasToolButton>
            ) : null}
          </div>
          <div className="canvas-topbar-toolgroup" role="group" aria-label="文件与维护">
            <CanvasToolButton className="canvas-tool-button--import" data-testid="canvas-topbar-tool-import" label="导入" title="导入画布 JSON" onClick={onImport}>
              <Upload size={15} />
            </CanvasToolButton>
            <CanvasToolButton className="canvas-tool-button--cleanup" data-testid="canvas-topbar-tool-cleanup" label="清理" title="清理缓存、历史和孤儿图片" onClick={onCleanup}>
              <Eraser size={15} />
            </CanvasToolButton>
          </div>
          <div className="canvas-topbar-toolgroup" role="group" aria-label="画布辅助">
            <CanvasToolButton className="canvas-tool-button--minimap" data-testid="canvas-topbar-tool-minimap" label="小地图" title={showMinimap ? '隐藏小地图' : '显示小地图'} active={showMinimap} onClick={onToggleMinimap}>
              <MapIcon size={15} />
            </CanvasToolButton>
            <CanvasToolButton className="canvas-tool-button--knowledge" data-testid="canvas-topbar-tool-knowledge" label="知识库" title={knowledgePanelOpen ? '关闭知识库' : '打开知识库'} active={knowledgePanelOpen} onClick={onToggleKnowledge}>
              <BookOpen size={15} />
            </CanvasToolButton>
            <CanvasToolButton
              className={`canvas-tool-button--announcement system-announcement-trigger ${hasUnreadAnnouncement ? 'is-unread' : ''}`}
              data-testid="canvas-topbar-tool-announcement"
              label="公告"
              title={hasUnreadAnnouncement ? '查看系统公告，有未读更新' : '查看系统公告'}
              onClick={onOpenAnnouncements}
            >
              <BellRing size={15} />
            </CanvasToolButton>
          </div>
          <div className="canvas-topbar-toolgroup" role="group" aria-label="界面与日志">
            <CanvasToolButton className="canvas-tool-button--compact-toggle" data-testid="canvas-topbar-tool-compact" label={compactTopbar ? '展开' : '紧凑'} title={compactTopbar ? '显示顶栏文字标签' : '只保留顶栏图标'} active={compactTopbar} onClick={onToggleTopbarCompact}>
              {compactTopbar ? <ChevronsLeftRight size={15} /> : <PanelTopClose size={15} />}
            </CanvasToolButton>
            <CanvasToolButton className="canvas-tool-button--logs" data-testid="canvas-topbar-tool-logs" label={`日志 ${logCount}`} title="打开或关闭运行日志" onClick={onToggleLogs}>
              <TerminalSquare size={15} />
            </CanvasToolButton>
          </div>
          <div className="canvas-topbar-toolgroup canvas-topbar-toolgroup--danger" role="group" aria-label="危险操作">
            <CanvasToolButton className="canvas-tool-button--clear" data-testid="canvas-topbar-tool-clear" label="清空" title="清空当前画布" variant="danger" onClick={onClear}>
              <Trash2 size={15} />
            </CanvasToolButton>
          </div>
        </div>
      </div>

      <div className="canvas-topbar-actions" aria-label="画布工具栏">
        <AgentEngineControl onCodexSelected={onOpenCodexAssistant} />
        <div className="canvas-topbar-group canvas-topbar-group--run" aria-label="运行">
          <CanvasToolButton className="canvas-tool-button--run" data-testid="canvas-topbar-run" label="运行" title="运行选中节点" variant="primary" onClick={onRun}>
            <Play size={15} />
          </CanvasToolButton>
          <CanvasToolButton className="canvas-tool-button--stop" data-testid="canvas-topbar-stop" label="停止" title="停止正在运行的节点" variant="warning" onClick={onStop}>
            <Square size={15} />
          </CanvasToolButton>
        </div>
      </div>
    </CanvasPanel>
  );
});
