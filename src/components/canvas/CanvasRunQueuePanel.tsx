import {
  Check,
  ChevronLeft,
  ChevronRight,
  FolderOpen,
  GitBranch,
  ImagePlus,
  MoreHorizontal,
  Pause,
  Play,
  RefreshCw,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { memo, useEffect, useMemo, useState, type PointerEvent } from 'react';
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
  referenceAssetId?: string;
  historyItem?: CanvasGenerationHistoryItem;
}

export interface CanvasRunQueuePanelProps {
  nodes: CanvasNodeData[];
  referenceAssetIdsByNodeId: Map<string, string[]>;
  onFocusNode: (nodeId: string) => void;
  onRunNode: (nodeId: string) => void;
  onStopRunningNodes: () => void;
  onSetHistoryOutput: (node: CanvasNodeData, item: CanvasGenerationHistoryItem) => void;
  onCreateNodeFromHistory: (node: CanvasNodeData, item: CanvasGenerationHistoryItem) => void;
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

function QueueStatusIcon({ status }: { status: QueueTaskStatus }) {
  return <span className={`canvas-queue-status-dot is-${status}`} aria-hidden="true" />;
}

export const CanvasRunQueuePanel = memo(function CanvasRunQueuePanel({
  nodes,
  referenceAssetIdsByNodeId,
  onFocusNode,
  onRunNode,
  onStopRunningNodes,
  onSetHistoryOutput,
  onCreateNodeFromHistory,
}: CanvasRunQueuePanelProps) {
  const [queueOpen, setQueueOpen] = useState(true);
  const [queuePaused, setQueuePaused] = useState(false);
  const [selectedTaskId, setSelectedTaskId] = useState<string>();
  const [comparisonOpen, setComparisonOpen] = useState(true);
  const [comparisonSplit, setComparisonSplit] = useState(50);
  const [completedHidden, setCompletedHidden] = useState(false);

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
      const referenceAssetId = referenceAssetIdsByNodeId.get(node.id)?.[0] ?? node.referencedAssetIds?.[0];
      return {
        node,
        displayTitle: '',
        ...taskStatusForNode(node),
        assetId,
        referenceAssetId,
        historyItem: latestHistory ?? (assetId ? fallbackHistoryItem(node, assetId) : undefined),
      };
    })
    .sort((left, right) => {
      const order: Record<QueueTaskStatus, number> = { running: 0, waiting: 1, success: 2, partial: 3, failed: 4 };
      const statusDelta = order[left.status] - order[right.status];
      if (statusDelta !== 0) return statusDelta;
      return new Date(right.node.updatedAt).getTime() - new Date(left.node.updatedAt).getTime();
    })
    .map((task, index) => ({ ...task, displayTitle: queueResultTitle(task.assetId, index) })), [nodes, referenceAssetIdsByNodeId]);

  const visibleTasks = useMemo(
    () => completedHidden
      ? tasks.filter((task) => task.status !== 'success' && task.status !== 'partial')
      : tasks,
    [completedHidden, tasks],
  );

  useEffect(() => {
    if (visibleTasks.some((task) => task.node.id === selectedTaskId)) {
      return;
    }
    const preferred = visibleTasks.find((task) => task.assetId && task.referenceAssetId)
      ?? visibleTasks.find((task) => task.assetId)
      ?? visibleTasks[0];
    setSelectedTaskId(preferred?.node.id);
  }, [selectedTaskId, visibleTasks]);

  const selectedTask = visibleTasks.find((task) => task.node.id === selectedTaskId);
  const runningCount = visibleTasks.filter((task) => task.status === 'running').length;
  const canCompare = Boolean(selectedTask?.assetId && selectedTask.referenceAssetId);

  function selectTask(task: QueueTask) {
    setSelectedTaskId(task.node.id);
    setComparisonOpen(Boolean(task.assetId && task.referenceAssetId));
    onFocusNode(task.node.id);
  }

  function withHistory(task: QueueTask | undefined, action: (node: CanvasNodeData, item: CanvasGenerationHistoryItem) => void) {
    if (!task?.assetId) return;
    action(task.node, task.historyItem ?? fallbackHistoryItem(task.node, task.assetId));
  }

  if (!queueOpen) {
    return (
      <button
        className="canvas-run-queue-trigger"
        type="button"
        title="打开运行队列"
        aria-label={`打开运行队列，${runningCount} 个任务运行中`}
        onPointerDown={stopOverlayPointer}
        onClick={() => setQueueOpen(true)}
      >
        <Sparkles size={16} />
        <span>队列</span>
        {runningCount > 0 ? <strong>{runningCount}</strong> : null}
        <ChevronLeft size={14} />
      </button>
    );
  }

  return (
    <>
      {tasks.length ? (
        <div className="canvas-task-snapshot-toast" role="status">
          <Check size={13} />
          <span>任务快照已保存</span>
        </div>
      ) : null}

      {comparisonOpen && canCompare && selectedTask ? (
        <section
          className="canvas-task-comparison"
          data-testid="canvas-task-comparison"
          aria-label="任务详情与图片对比"
          onPointerDown={stopOverlayPointer}
        >
          <header className="canvas-task-comparison-header">
            <div className="canvas-task-comparison-title">
              <span>任务详情</span>
              <i>·</i>
              <strong>{selectedTask.displayTitle}</strong>
            </div>
            <button type="button" title="关闭对比" aria-label="关闭对比" onClick={() => setComparisonOpen(false)}>
              <X size={15} />
            </button>
          </header>

          <div className="canvas-task-comparison-stage">
            <div className="canvas-task-comparison-labels" aria-hidden="true">
              <span>参考图</span>
              <span>生成结果</span>
            </div>
            <div className="canvas-task-comparison-image is-before">
              <CanvasAssetPreview
                assetId={selectedTask.referenceAssetId}
                alt={`${selectedTask.node.title} 参考图`}
                renderMode="preview"
                imageStyle={{ objectFit: 'cover' }}
              />
            </div>
            <div
              className="canvas-task-comparison-image is-after"
              style={{ clipPath: `inset(0 0 0 ${comparisonSplit}%)` }}
            >
              <CanvasAssetPreview
                assetId={selectedTask.assetId}
                alt={`${selectedTask.node.title} 生成结果`}
                renderMode="preview"
                imageStyle={{ objectFit: 'cover' }}
              />
            </div>
            <div className="canvas-task-comparison-divider" style={{ left: `${comparisonSplit}%` }}>
              <span><ChevronLeft size={13} /><ChevronRight size={13} /></span>
            </div>
            <input
              type="range"
              min="8"
              max="92"
              value={comparisonSplit}
              aria-label="拖动查看生成前后对比"
              onChange={(event) => setComparisonSplit(Number(event.target.value))}
            />
          </div>

          <div className="canvas-task-comparison-meta">
            <span>{selectedTask.node.generationConfig?.model ?? '默认模型'}</span>
            <span>{selectedTask.node.generationConfig?.aspectRatio ?? '自动比例'}</span>
            <span>{selectedTask.node.generationConfig?.imageSize ?? '原始尺寸'}</span>
          </div>

          <footer className="canvas-task-comparison-actions">
            <button
              type="button"
              onClick={() => withHistory(selectedTask, onCreateNodeFromHistory)}
            >
              <ImagePlus size={14} />
              作为参考
            </button>
            <button
              type="button"
              onClick={() => withHistory(selectedTask, onCreateNodeFromHistory)}
            >
              <GitBranch size={14} />
              创建分支
            </button>
            <button
              className="is-primary"
              type="button"
              onClick={() => withHistory(selectedTask, onSetHistoryOutput)}
            >
              <Check size={14} />
              设为输出
            </button>
          </footer>
        </section>
      ) : null}

      <aside
        className="canvas-run-queue"
        data-testid="canvas-run-queue"
        aria-label="运行队列"
        onPointerDown={stopOverlayPointer}
      >
        <header className="canvas-run-queue-header">
          <div className="canvas-run-queue-heading">
            <strong>运行队列</strong>
            <span>{visibleTasks.length}</span>
          </div>
          <div className="canvas-run-queue-header-actions">
            <button type="button" title="收起运行队列" aria-label="收起运行队列" onClick={() => setQueueOpen(false)}>
              <X size={15} />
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
              className={`canvas-run-queue-item is-${task.status} ${selectedTaskId === task.node.id ? 'is-selected' : ''}`}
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
                <span className="canvas-run-queue-item-model">
                  {task.node.generationConfig?.mode === 'video' ? '视频生成' : '图像生成'} · {' '}
                  {task.historyItem?.model ?? task.node.generationConfig?.model ?? task.node.generationConfig?.providerId ?? '默认生成模型'}
                </span>
                {task.status === 'running' || task.status === 'partial' ? (
                  <div className="canvas-run-queue-progress-row" aria-label={`任务进度 ${task.progress}%`}>
                    <div className="canvas-run-queue-progress">
                      <span style={{ width: `${task.progress}%` }} />
                    </div>
                    {task.status === 'running' ? <strong>{task.progress}%</strong> : null}
                  </div>
                ) : null}
              </div>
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
