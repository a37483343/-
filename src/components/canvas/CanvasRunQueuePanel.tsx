import {
  ChevronLeft,
  FolderOpen,
  ListTodo,
  Minus,
  MoreHorizontal,
  Pause,
  Play,
  RefreshCw,
  Sparkles,
  Square,
  Trash2,
} from 'lucide-react';
import { memo, useEffect, useMemo, useState, type PointerEvent, type WheelEvent } from 'react';
import { isNodeError, isNodeRunning } from '../../canvas/features/execution/nodeRunState';
import type { CanvasGenerationHistoryItem, CanvasNodeData } from '../../types';
import { CanvasAssetPreview } from './nodes/image-preview/CanvasAssetPreview';

type QueueTaskStatus = 'waiting' | 'running' | 'success' | 'partial' | 'failed';

interface QueueTask {
  node: CanvasNodeData;
  displayTitle: string;
  status: QueueTaskStatus;
  statusLabel: string;
  progress: number;
  assetId?: string;
  historyItem?: CanvasGenerationHistoryItem;
}

export interface CanvasRunQueuePanelProps {
  nodes: CanvasNodeData[];
  activeResultReviewNodeId?: string;
  onFocusNode: (nodeId: string) => void;
  onOpenResultReview: (nodeId: string) => void;
  onRunNode: (nodeId: string) => void;
  onStopRunningNodes: () => void;
}

const COMPACT_RUN_QUEUE_MAX_WIDTH = 900;

export function shouldOpenRunQueueByDefault(viewportWidth: number) {
  void viewportWidth;
  // The assistant is the primary default workspace; the queue stays available from its launcher.
  return false;
}

function taskStatusForNode(node: CanvasNodeData): Pick<QueueTask, 'status' | 'statusLabel' | 'progress'> {
  const branchCount = node.metaInstructionState?.branchCount ?? 0;
  const completedBranches = node.metaInstructionState?.branches.filter((branch) => branch.status === 'success').length ?? 0;
  const outputCount = (node.outputAssetIds ?? []).length;

  if (isNodeRunning(node.status)) {
    const measuredProgress = branchCount > 0
      ? Math.round((completedBranches / branchCount) * 100)
      : 60;
    return { status: 'running', statusLabel: '运行中', progress: Math.min(94, Math.max(12, measuredProgress)) };
  }

  if (node.status === 'success') {
    return { status: 'success', statusLabel: '已完成', progress: 100 };
  }

  if (isNodeError(node.status)) {
    return outputCount > 0
      ? { status: 'partial', statusLabel: '部分成功', progress: 78 }
      : { status: 'failed', statusLabel: '失败', progress: 100 };
  }

  return { status: 'waiting', statusLabel: '等待', progress: 0 };
}

function fallbackHistoryItem(node: CanvasNodeData, assetId: string): CanvasGenerationHistoryItem {
  const config = node.generationConfig;
  return {
    id: `queue-${node.id}-${assetId}`,
    assetId,
    mediaType: config?.mode === 'video' ? 'video' : 'image',
    providerLabel: config?.providerId ?? '当前服务',
    model: config?.model ?? '默认模型',
    prompt: node.prompt ?? '',
    aspectRatio: config?.aspectRatio ?? 'auto',
    imageSize: config?.imageSize,
    createdAt: node.updatedAt,
    status: isNodeError(node.status) ? 'error' : 'success',
    error: node.error,
  };
}

function queueResultTitle(assetId: string | undefined, index: number) {
  const candidate = assetId?.split(/[\\/]/).pop();
  if (candidate?.includes('.')) return candidate;
  return `result_${String(index + 1).padStart(3, '0')}.png`;
}

function stopOverlayPointer(event: PointerEvent<HTMLElement>) {
  event.stopPropagation();
}

function stopOverlayWheel(event: WheelEvent<HTMLElement>) {
  event.stopPropagation();
}

function QueueStatusIcon({ status }: { status: QueueTaskStatus }) {
  return <span className={`canvas-queue-status-dot is-${status}`} aria-hidden="true" />;
}

export const CanvasRunQueuePanel = memo(function CanvasRunQueuePanel({
  nodes,
  activeResultReviewNodeId,
  onFocusNode,
  onOpenResultReview,
  onRunNode,
  onStopRunningNodes,
}: CanvasRunQueuePanelProps) {
  const [queueOpen, setQueueOpen] = useState(() => (
    typeof window === 'undefined' || shouldOpenRunQueueByDefault(window.innerWidth)
  ));
  const [queuePaused, setQueuePaused] = useState(false);
  const [completedHidden, setCompletedHidden] = useState(false);

  useEffect(() => {
    const compactViewport = window.matchMedia(`(max-width: ${COMPACT_RUN_QUEUE_MAX_WIDTH}px)`);
    const handleViewportChange = (event: MediaQueryListEvent) => {
      if (event.matches) setQueueOpen(false);
    };
    compactViewport.addEventListener('change', handleViewportChange);
    return () => compactViewport.removeEventListener('change', handleViewportChange);
  }, []);

  const tasks = useMemo<QueueTask[]>(() => nodes
    .filter((node) => (
      node.type === 'model-call' ||
      node.type === 'generator' ||
      Boolean(node.metaInstructionState)
    ))
    .map((node) => {
      const history = node.generationHistory ?? [];
      const latestHistory = history[0] ?? history.at(-1);
      const assetId = node.outputAssetIds?.[0] ?? latestHistory?.assetId ?? node.assetId;
      return {
        node,
        displayTitle: '',
        ...taskStatusForNode(node),
        assetId,
        historyItem: latestHistory ?? (assetId ? fallbackHistoryItem(node, assetId) : undefined),
      };
    })
    .sort((left, right) => {
      const order: Record<QueueTaskStatus, number> = { running: 0, waiting: 1, success: 2, partial: 3, failed: 4 };
      const statusDelta = order[left.status] - order[right.status];
      if (statusDelta !== 0) return statusDelta;
      return new Date(right.node.updatedAt).getTime() - new Date(left.node.updatedAt).getTime();
    })
    .map((task, index) => ({ ...task, displayTitle: queueResultTitle(task.assetId, index) })), [nodes]);

  const visibleTasks = useMemo(
    () => completedHidden
      ? tasks.filter((task) => task.status !== 'success' && task.status !== 'partial')
      : tasks,
    [completedHidden, tasks],
  );

  const runningCount = visibleTasks.filter((task) => task.status === 'running').length;

  function selectTask(task: QueueTask) {
    onFocusNode(task.node.id);
    if (task.assetId) {
      onOpenResultReview(task.node.id);
    }
  }

  if (!queueOpen) {
    return (
      <button
        className={`canvas-run-queue-trigger ${runningCount > 0 ? 'has-running-tasks' : ''}`}
        type="button"
        title="展开运行队列"
        aria-label={`展开运行队列，共 ${tasks.length} 个任务，${runningCount} 个运行中`}
        aria-controls="canvas-run-queue-panel"
        aria-expanded={false}
        onPointerDown={stopOverlayPointer}
        onClick={() => setQueueOpen(true)}
      >
        <span className="canvas-run-queue-trigger__icon" aria-hidden="true">
          <ListTodo size={17} />
        </span>
        <span className="canvas-run-queue-trigger__copy">
          <small>{runningCount > 0 ? `${runningCount} 个运行中` : '任务中心'}</small>
          <strong>运行队列</strong>
        </span>
        <span className="canvas-run-queue-trigger__trailing" aria-hidden="true">
          <span>{tasks.length}</span>
          <ChevronLeft size={14} />
        </span>
      </button>
    );
  }

  return (
    <>
      <aside
        id="canvas-run-queue-panel"
        className="canvas-run-queue"
        data-testid="canvas-run-queue"
        data-canvas-interactive="true"
        aria-label="运行队列"
        onPointerDown={stopOverlayPointer}
        onWheel={stopOverlayWheel}
      >
        <header className="canvas-run-queue-header">
          <div className="canvas-run-queue-heading">
            <strong>运行队列</strong>
            <span>{visibleTasks.length}</span>
          </div>
          <div className="canvas-run-queue-header-actions">
            <button
              type="button"
              data-testid="canvas-run-queue-minimize"
              title="最小化运行队列"
              aria-label="最小化运行队列"
              aria-controls="canvas-run-queue-panel"
              aria-expanded={true}
              onClick={() => setQueueOpen(false)}
            >
              <Minus size={15} />
            </button>
          </div>
        </header>

        <button
          className="canvas-run-queue-pause"
          type="button"
          onClick={() => {
            setQueuePaused((value) => !value);
            if (!queuePaused && runningCount > 0) onStopRunningNodes();
          }}
        >
          {queuePaused ? <Play size={14} /> : <Pause size={14} />}
          {queuePaused ? '继续队列' : '暂停队列'}
        </button>

        <div className="canvas-run-queue-list">
          {visibleTasks.length ? visibleTasks.map((task) => (
            <article
              key={task.node.id}
              className={`canvas-run-queue-item is-${task.status} ${activeResultReviewNodeId === task.node.id ? 'is-selected' : ''}`}
              data-testid="canvas-run-queue-item"
              onClick={() => selectTask(task)}
            >
              <button
                className="canvas-run-queue-thumbnail"
                type="button"
                aria-label={`定位 ${task.node.title}`}
                onClick={(event) => {
                  event.stopPropagation();
                  selectTask(task);
                }}
              >
                {task.assetId ? (
                  <CanvasAssetPreview assetId={task.assetId} alt={task.node.title} renderMode="preview" />
                ) : (
                  <Sparkles size={20} />
                )}
              </button>
              <div className="canvas-run-queue-item-body">
                <div className="canvas-run-queue-item-title">
                  <strong>{task.displayTitle}</strong>
                  <span className={`canvas-queue-status is-${task.status}`}>
                    <QueueStatusIcon status={task.status} />
                    {task.statusLabel}
                  </span>
                </div>
                <div className="canvas-run-queue-item-detail-row">
                  <span className="canvas-run-queue-item-model">
                    {task.node.generationConfig?.mode === 'video' ? '视频生成' : '图像生成'} · {' '}
                    {task.historyItem?.model ?? task.node.generationConfig?.model ?? task.node.generationConfig?.providerId ?? '默认生成模型'}
                  </span>
                  <div className="canvas-run-queue-item-actions">
                    {task.status === 'running' ? (
                      <button
                        type="button"
                        title="停止任务"
                        aria-label={`停止 ${task.node.title}`}
                        onClick={(event) => {
                          event.stopPropagation();
                          onStopRunningNodes();
                        }}
                      >
                        <Square size={12} />
                      </button>
                    ) : task.status === 'waiting' ? (
                      <button
                        type="button"
                        title="运行任务"
                        aria-label={`运行 ${task.node.title}`}
                        onClick={(event) => {
                          event.stopPropagation();
                          onRunNode(task.node.id);
                        }}
                      >
                        <Play size={13} />
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          title="重新运行"
                          aria-label={`重新运行 ${task.node.title}`}
                          onClick={(event) => {
                            event.stopPropagation();
                            onRunNode(task.node.id);
                          }}
                        >
                          <RefreshCw size={13} />
                        </button>
                        <button
                          type="button"
                          title="定位节点"
                          aria-label={`定位 ${task.node.title}`}
                          onClick={(event) => {
                            event.stopPropagation();
                            onFocusNode(task.node.id);
                          }}
                        >
                          <FolderOpen size={13} />
                        </button>
                      </>
                    )}
                    {task.status === 'running' ? null : (
                      <button type="button" title="更多操作" aria-label={`${task.node.title} 更多操作`}>
                        <MoreHorizontal size={14} />
                      </button>
                    )}
                  </div>
                </div>
                {task.status === 'running' || task.status === 'partial' ? (
                  <div className="canvas-run-queue-progress-row" aria-label={`任务进度 ${task.progress}%`}>
                    <div className="canvas-run-queue-progress">
                      <span style={{ width: `${task.progress}%` }} />
                    </div>
                    {task.status === 'running' ? <strong>{task.progress}%</strong> : null}
                  </div>
                ) : null}
              </div>
            </article>
          )) : (
            <div className="canvas-run-queue-empty">
              <Sparkles size={24} />
              <strong>队列还是空的</strong>
              <span>运行图片或视频节点后，任务会集中显示在这里。</span>
            </div>
          )}
        </div>

        {tasks.length ? (
          <footer className="canvas-run-queue-snapshot">
            <button type="button" disabled={completedHidden} onClick={() => setCompletedHidden(true)}>
              <Trash2 size={13} />
              <span>{completedHidden ? '已清空完成任务' : '清空已完成'}</span>
            </button>
          </footer>
        ) : null}
      </aside>
    </>
  );
});
