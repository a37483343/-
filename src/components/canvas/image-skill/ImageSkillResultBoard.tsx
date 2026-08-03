import {
  Check,
  ChevronDown,
  Download,
  GitBranch,
  Image as ImageIcon,
  Layers3,
  LoaderCircle,
  Maximize2,
  Plus,
} from 'lucide-react';
import type { CanvasGenerationHistoryItem, CanvasNodeData } from '../../../types';
import { CanvasAssetPreview } from '../nodes/image-preview/CanvasAssetPreview';

export type ImageSkillResultView = 'grid' | 'compare';

interface ImageSkillResultBoardProps {
  node: CanvasNodeData;
  running: boolean;
  activeImageCount: number;
  queuedTaskCount: number;
  queuedImageCount: number;
  inputReady: boolean;
  providerReady: boolean;
  selectedHistoryId?: string;
  onSelectHistory: (item: CanvasGenerationHistoryItem) => void;
  onSetOutput: (item: CanvasGenerationHistoryItem) => void;
  onCreateBranch: (item: CanvasGenerationHistoryItem) => void;
  onCreateNode: (item: CanvasGenerationHistoryItem) => void;
  onDownload: (item: CanvasGenerationHistoryItem) => void;
  onOpenPreview: (item: CanvasGenerationHistoryItem) => void;
  onRetry: () => void;
  onOpenSettings: () => void;
  onOpenHistory: () => void;
  onClearQueue: () => void;
}

export interface ImageSkillResultBatch {
  id: string;
  startedAt: string;
  items: CanvasGenerationHistoryItem[];
}

function successfulHistory(node: CanvasNodeData) {
  return (node.generationHistory ?? [])
    .filter((item) => item.status === 'success' && Boolean(item.assetId));
}

function historyBatchKey(item: CanvasGenerationHistoryItem) {
  if (item.startedAt?.trim()) return `started:${item.startedAt}`;
  if (item.endedAt?.trim()) return `ended:${item.endedAt}`;
  return `created:${item.createdAt.slice(0, 16)}`;
}

export function imageSkillResultBatches(node: CanvasNodeData): ImageSkillResultBatch[] {
  const batches = new Map<string, ImageSkillResultBatch>();
  successfulHistory(node).forEach((item) => {
    const id = historyBatchKey(item);
    const existing = batches.get(id);
    if (existing) {
      existing.items.push(item);
      return;
    }
    batches.set(id, {
      id,
      startedAt: item.startedAt ?? item.endedAt ?? item.createdAt,
      items: [item],
    });
  });
  return Array.from(batches.values());
}

function resultAspectRatio(item: CanvasGenerationHistoryItem) {
  const [width, height] = String(item.aspectRatio).split(':').map(Number);
  return width > 0 && height > 0 ? `${width} / ${height}` : '16 / 9';
}

function resultBatchTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '历史批次';
  return new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function CurrentResultCard({
  item,
  index,
  selected,
  currentOutput,
  onSelect,
  onOpenPreview,
}: {
  item: CanvasGenerationHistoryItem;
  index: number;
  selected: boolean;
  currentOutput: boolean;
  onSelect: () => void;
  onOpenPreview: () => void;
}) {
  return (
    <article className={`image-skill-reference-a-result ${selected ? 'is-selected' : ''}`}>
      <button
        type="button"
        aria-label={`选择结果 ${index + 1}`}
        aria-pressed={selected}
        style={{ aspectRatio: resultAspectRatio(item) }}
        onClick={onSelect}
      >
        <CanvasAssetPreview
          assetId={item.assetId}
          alt={`生成结果 ${index + 1}`}
          imageStyle={{ width: '100%', height: '100%', objectFit: 'cover' }}
        />
        {currentOutput ? <span><Check size={12} /> 当前采用</span> : null}
      </button>
      <button type="button" className="image-skill-reference-a-result__preview" aria-label={`预览结果 ${index + 1}`} onClick={onOpenPreview}>
        <Maximize2 size={13} />
      </button>
    </article>
  );
}

export function ImageSkillResultBoard({
  node,
  running,
  activeImageCount,
  queuedTaskCount,
  queuedImageCount,
  inputReady,
  providerReady,
  selectedHistoryId,
  onSelectHistory,
  onSetOutput,
  onCreateBranch,
  onCreateNode,
  onDownload,
  onOpenPreview,
  onRetry,
  onOpenSettings,
  onOpenHistory,
  onClearQueue,
}: ImageSkillResultBoardProps) {
  const batches = imageSkillResultBatches(node);
  const [currentBatch, ...historyBatches] = batches;
  const history = batches.flatMap((batch) => batch.items);
  const hasRunError = node.status === 'error' || node.status === 'failed';
  const currentOutputAssetId = node.outputAssetIds?.[0];
  const selectedItem = history.find((item) => item.id === selectedHistoryId) ?? currentBatch?.items[0];
  const taskActive = running || activeImageCount > 0;
  const gridColumns = Math.min(4, Math.max(1, currentBatch?.items.length ?? 1));
  const gridRows = currentBatch ? Math.ceil(currentBatch.items.length / gridColumns) : 0;
  const currentBatchNumber = Math.max(1, batches.length);
  const nextBatchNumber = currentBatch ? currentBatchNumber + 1 : 1;

  return (
    <section className="image-skill-results image-skill-reference-a-results" aria-label="生成结果">
      <div className="image-skill-reference-a-results__scroll">
        <section className="image-skill-reference-a-current-batch">
          <header>
            <strong>当前批次</strong>
          </header>

          {currentBatch ? (
            <>
              <div className="image-skill-reference-a-current-batch__meta">
                <div>
                  <strong>第 {currentBatchNumber} 批 · {resultBatchTime(currentBatch.startedAt)}</strong>
                  <span>已完成</span>
                </div>
                <div>
                  <small>共 {currentBatch.items.length} 张（{gridColumns} 列 × {gridRows} 行）</small>
                  <details>
                    <summary>批量操作 <ChevronDown size={14} /></summary>
                    {selectedItem ? (
                      <div>
                        <button type="button" onClick={() => onSetOutput(selectedItem)}><Check size={13} /> 设为当前输出</button>
                        <button type="button" onClick={() => onCreateBranch(selectedItem)}><GitBranch size={13} /> 生成变体</button>
                        <button type="button" onClick={() => onCreateNode(selectedItem)}><Plus size={13} /> 加入画布</button>
                        <button type="button" onClick={() => onDownload(selectedItem)}><Download size={13} /> 下载</button>
                      </div>
                    ) : null}
                  </details>
                </div>
              </div>
              <div className="image-skill-reference-a-current-batch__grid">
                {currentBatch.items.map((item, index) => (
                  <CurrentResultCard
                    key={item.id}
                    item={item}
                    index={index}
                    selected={item.id === selectedHistoryId}
                    currentOutput={item.assetId === currentOutputAssetId}
                    onSelect={() => onSelectHistory(item)}
                    onOpenPreview={() => onOpenPreview(item)}
                  />
                ))}
              </div>
            </>
          ) : !taskActive && hasRunError ? (
            <div className="image-skill-reference-a-empty" role="alert">
              <ImageIcon size={26} />
              <strong>本次生成没有完成</strong>
              <p>{node.error || '图片服务返回异常，请检查配置后重试。'}</p>
              <div>
                <button type="button" disabled={!inputReady || !providerReady} onClick={onRetry}>重新生成</button>
                {!providerReady ? <button type="button" onClick={onOpenSettings}>连接图片服务</button> : null}
              </div>
            </div>
          ) : (
            <div className="image-skill-reference-a-empty">
              <ImageIcon size={26} />
              <strong>{taskActive ? '当前批次生成中' : '当前批次会显示在这里'}</strong>
              <p>完成需求和 Prompt 方案后，结果会自动进入当前批次。</p>
            </div>
          )}
        </section>

        <section className={`image-skill-reference-a-queue ${taskActive || queuedTaskCount ? 'is-active' : 'is-idle'}`} aria-live="polite">
            <header>
              <strong>生成队列（{(taskActive ? 1 : 0) + queuedTaskCount}）</strong>
              {queuedTaskCount ? <button type="button" onClick={onClearQueue}>清空队列</button> : null}
            </header>
            {taskActive || queuedTaskCount ? (
              <>
            <div>
              <span><LoaderCircle className="is-spinning" size={16} /></span>
              <strong>第 {nextBatchNumber} 批生成中</strong>
              <em>进行中…</em>
              <small>{Math.max(1, activeImageCount)} 张</small>
            </div>
            <div className="image-skill-reference-a-queue__progress"><span /></div>
            {queuedTaskCount ? <p><Layers3 size={14} /> 另有 {queuedTaskCount} 个批次，共 {queuedImageCount} 张等待执行</p> : null}
              </>
            ) : <p className="image-skill-reference-a-queue__empty">队列空闲，新的批次会在这里排队。</p>}
          </section>

        <section className="image-skill-reference-a-history">
          <header>
            <strong>历史批次</strong>
            <button type="button" onClick={onOpenHistory}>查看全部历史 ›</button>
          </header>
          {historyBatches.length ? (
            <div className="image-skill-reference-a-history__grid">
              {historyBatches.slice(0, 3).map((batch, batchIndex) => (
                <article className={batch.items.some((item) => item.id === selectedHistoryId) ? 'is-selected' : ''} key={batch.id}>
                  <header>
                    <div><strong>第 {Math.max(1, currentBatchNumber - batchIndex - 1)} 批</strong><small>{resultBatchTime(batch.startedAt)}</small></div>
                    <div><span>{batch.items.length} 张</span><em>已完成</em></div>
                  </header>
                  <button type="button" aria-label={`查看历史批次 ${batchIndex + 1}`} onClick={() => onSelectHistory(batch.items[0])}>
                    {batch.items.slice(0, 4).map((item, index) => (
                      <CanvasAssetPreview
                        key={item.id}
                        assetId={item.assetId}
                        alt={`历史批次缩略图 ${index + 1}`}
                        imageStyle={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                    ))}
                  </button>
                </article>
              ))}
            </div>
          ) : (
            <p className="image-skill-reference-a-history__empty">完成首个批次后，历史记录会保留在这里。</p>
          )}
        </section>
      </div>
    </section>
  );
}
