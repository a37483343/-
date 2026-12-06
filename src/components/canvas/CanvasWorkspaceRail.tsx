import {
  BookOpen,
  Clapperboard,
  FolderKanban,
  History,
  Image as ImageIcon,
  Library,
  MessageSquareText,
  Plus,
  Repeat,
  Settings2,
  ShoppingBag,
  Upload,
  Workflow,
} from 'lucide-react';
import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useGeneratedHistoryStore } from '../../store/generatedHistoryStore';

export type WorkspaceView = 'canvas' | 'image' | 'video' | 'assets' | 'knowledge' | 'settings';

interface CanvasWorkspaceRailProps {
  projectName?: string;
  activeView: WorkspaceView;
  knowledgePanelOpen?: boolean;
  apiSettingsOpen?: boolean;
  quickCreateMode?: 'canvas' | 'workspace';
  keyboardShortcutsEnabled?: boolean;
  onOpenProjects: () => void;
  onOpenCanvas: () => void;
  onOpenCanvasSwitcher?: () => void;
  onOpenImageStudio: () => void;
  onOpenVideoStudio: () => void;
  onOpenAssetLibrary: () => void;
  onOpenKnowledge: () => void;
  onOpenSettings: () => void;
  onBeforeQuickCreateOpen?: () => void;
  onCreateImageNode?: () => void;
  onCreateVideoNode?: () => void;
  onCreatePromptNode?: () => void;
  onCreateLoopNode?: () => void;
  onCreateEcommercePoster?: () => void;
  onCreateVideoReferenceTemplate?: () => void;
  onImportImage?: () => void;
}

interface QuickAction {
  id: string;
  label: string;
  detail: string;
  shortcut?: string;
  icon: ReactNode;
  run: () => void;
}

interface RailButtonProps {
  label: string;
  title?: string;
  active?: boolean;
  testId?: string;
  children: ReactNode;
  onClick: () => void;
}

function RailButton({
  label,
  title,
  active = false,
  testId,
  children,
  onClick,
}: RailButtonProps) {
  return (
    <button
      type="button"
      className={`canvas-workspace-rail-button ${active ? 'is-active' : ''}`}
      data-testid={testId}
      title={title ?? label}
      aria-label={title ?? label}
      aria-current={active ? 'page' : undefined}
      onClick={onClick}
    >
      <span className="canvas-workspace-rail-icon" aria-hidden="true">{children}</span>
      <span>{label}</span>
    </button>
  );
}

export const CanvasWorkspaceRail = memo(function CanvasWorkspaceRail({
  projectName,
  activeView,
  knowledgePanelOpen = false,
  apiSettingsOpen = false,
  quickCreateMode = 'canvas',
  keyboardShortcutsEnabled = true,
  onOpenProjects,
  onOpenCanvas,
  onOpenCanvasSwitcher,
  onOpenImageStudio,
  onOpenVideoStudio,
  onOpenAssetLibrary,
  onOpenKnowledge,
  onOpenSettings,
  onBeforeQuickCreateOpen,
  onCreateImageNode,
  onCreateVideoNode,
  onCreatePromptNode,
  onCreateLoopNode,
  onCreateEcommercePoster,
  onCreateVideoReferenceTemplate,
  onImportImage,
}: CanvasWorkspaceRailProps) {
  const [quickCreateOpen, setQuickCreateOpen] = useState(false);
  const historyOpen = useGeneratedHistoryStore((state) => state.panelOpen);
  const setHistoryOpen = useGeneratedHistoryStore((state) => state.setPanelOpen);
  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const firstActionRef = useRef<HTMLButtonElement | null>(null);

  const quickActions = useMemo<QuickAction[]>(() => {
    if (quickCreateMode === 'workspace') {
      return [
        {
          id: 'image-workbench',
          label: '图片工作台',
          detail: '固定参数、参考图与生成结果',
          shortcut: 'I',
          icon: <ImageIcon size={17} />,
          run: onOpenImageStudio,
        },
        {
          id: 'video-workbench',
          label: '视频工作台',
          detail: '首尾帧、参考素材与视频结果',
          shortcut: 'V',
          icon: <Clapperboard size={17} />,
          run: onOpenVideoStudio,
        },
        {
          id: 'canvas',
          label: '无限画布',
          detail: '进入当前项目的节点画布',
          icon: <Workflow size={17} />,
          run: onOpenCanvas,
        },
        {
          id: 'projects',
          label: '项目工作台',
          detail: '切换或新建本地项目',
          icon: <FolderKanban size={17} />,
          run: onOpenProjects,
        },
      ];
    }

    const actions: Array<QuickAction | undefined> = [
      onCreateImageNode ? {
        id: 'image-node',
        label: '图片生成节点',
        detail: '在画布中创建图片生成节点',
        shortcut: 'I',
        icon: <ImageIcon size={17} />,
        run: onCreateImageNode,
      } : undefined,
      onCreateVideoNode ? {
        id: 'video-node',
        label: '视频生成节点',
        detail: '在画布中创建视频生成节点',
        shortcut: 'V',
        icon: <Clapperboard size={17} />,
        run: onCreateVideoNode,
      } : undefined,
      onCreatePromptNode ? {
        id: 'prompt-node',
        label: '提示词节点',
        detail: '创建文本提示词节点',
        shortcut: 'T',
        icon: <MessageSquareText size={17} />,
        run: onCreatePromptNode,
      } : undefined,
      onCreateLoopNode ? {
        id: 'loop-node',
        label: '循环批处理节点',
        detail: '多轮循环与图片/提示词批次控制',
        shortcut: 'L',
        icon: <Repeat size={17} />,
        run: onCreateLoopNode,
      } : undefined,
      onCreateEcommercePoster ? {
        id: 'ecommerce-node',
        label: '电商海报链路',
        detail: '创建一键商品图处理链路',
        icon: <ShoppingBag size={17} />,
        run: onCreateEcommercePoster,
      } : undefined,
      onCreateVideoReferenceTemplate ? {
        id: 'video-reference',
        label: '视频参考链路',
        detail: '创建完整参考图生成链路',
        icon: <Workflow size={17} />,
        run: onCreateVideoReferenceTemplate,
      } : undefined,
      onImportImage ? {
        id: 'import-image',
        label: '导入图片',
        detail: '添加本地图片到当前画布',
        shortcut: 'U',
        icon: <Upload size={17} />,
        run: onImportImage,
      } : undefined,
    ];
    return actions.filter((action): action is QuickAction => action !== undefined);
  }, [
    onCreateEcommercePoster,
    onCreateImageNode,
    onCreatePromptNode,
    onCreateVideoNode,
    onCreateVideoReferenceTemplate,
    onImportImage,
    onOpenCanvas,
    onOpenImageStudio,
    onOpenProjects,
    onOpenVideoStudio,
    quickCreateMode,
  ]);

  function openQuickCreate() {
    onBeforeQuickCreateOpen?.();
    setQuickCreateOpen(true);
  }

  useEffect(() => {
    function handlePointerDown(event: PointerEvent) {
      if (event.target instanceof Node && surfaceRef.current?.contains(event.target)) {
        return;
      }
      setQuickCreateOpen(false);
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (keyboardShortcutsEnabled && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        openQuickCreate();
        return;
      }
      if (event.key === 'Escape') {
        setQuickCreateOpen(false);
      }
    }

    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [keyboardShortcutsEnabled, onBeforeQuickCreateOpen]);

  useEffect(() => {
    if (quickCreateOpen) {
      firstActionRef.current?.focus();
    }
  }, [quickCreateOpen]);

  function runQuickAction(action: () => void) {
    setQuickCreateOpen(false);
    action();
  }

  return (
    <div className="canvas-workspace-navigation" ref={surfaceRef} onPointerDown={(event) => event.stopPropagation()}>
      <aside className="canvas-workspace-rail" aria-label="项目工作区导航">
        <div className="canvas-workspace-rail-main">
          <RailButton
            label="项目"
            title={`打开项目列表${projectName ? `，当前项目：${projectName}` : ''}`}
            testId="canvas-workspace-open-projects"
            onClick={onOpenProjects}
          >
            <FolderKanban size={20} />
          </RailButton>
          <RailButton
            label="新建"
            active={quickCreateOpen}
            testId="canvas-workspace-quick-create"
            onClick={() => {
              if (quickCreateOpen) {
                setQuickCreateOpen(false);
                return;
              }
              openQuickCreate();
            }}
          >
            <Plus size={20} />
          </RailButton>
          <RailButton
            label="画布"
            active={activeView === 'canvas'}
            testId="canvas-workspace-open-canvas"
            onClick={activeView === 'canvas' && onOpenCanvasSwitcher ? onOpenCanvasSwitcher : onOpenCanvas}
          >
            <Workflow size={20} />
          </RailButton>
          <RailButton label="视频" active={activeView === 'video'} testId="canvas-workspace-open-video" onClick={onOpenVideoStudio}>
            <Clapperboard size={20} />
          </RailButton>
          <RailButton label="素材" active={activeView === 'assets'} testId="canvas-workspace-assets" onClick={onOpenAssetLibrary}>
            <Library size={20} />
          </RailButton>
          <RailButton
            label="知识"
            active={activeView === 'knowledge' || knowledgePanelOpen}
            testId="canvas-workspace-knowledge"
            onClick={onOpenKnowledge}
          >
            <BookOpen size={20} />
          </RailButton>
          <RailButton
            label="历史"
            active={historyOpen}
            testId="canvas-workspace-history"
            onClick={() => setHistoryOpen(!historyOpen)}
          >
            <History size={20} />
          </RailButton>
        </div>
        <div className="canvas-workspace-rail-footer">
          <RailButton
            label="API 设置"
            active={activeView === 'settings' || apiSettingsOpen}
            testId="canvas-workspace-api-settings"
            onClick={onOpenSettings}
          >
            <Settings2 size={20} />
          </RailButton>
        </div>
      </aside>
      {quickCreateOpen ? (
        <section className="canvas-quick-create-popover" role="menu" aria-label="快速创建">
          <header>
            <span>{quickCreateMode === 'canvas' ? '创建画布节点' : '新建任务'}</span>
            <kbd>Ctrl K</kbd>
          </header>
          {quickActions.map((action, index) => (
            <button
              key={action.id}
              ref={index === 0 ? firstActionRef : undefined}
              type="button"
              role="menuitem"
              onClick={() => runQuickAction(action.run)}
            >
              <span className="canvas-quick-create-icon" aria-hidden="true">{action.icon}</span>
              <div>
                <strong>{action.label}</strong>
                <small>{action.detail}</small>
              </div>
              {action.shortcut ? <kbd>{action.shortcut}</kbd> : null}
            </button>
          ))}
        </section>
      ) : null}
    </div>
  );
});
