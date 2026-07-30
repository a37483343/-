import {
  Check,
  Download,
  GitBranch,
  Grid2X2,
  Image as ImageIcon,
  Images,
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
  resultView: ImageSkillResultView;
  selectedHistoryId?: string;
  onResultViewChange: (view: ImageSkillResultView) => void;
  onSelectHistory: (item: CanvasGenerationHistoryItem) => void;
  onSetOutput: (item: CanvasGenerationHistoryItem) => void;
  onCreateBranch: (item: CanvasGenerationHistoryItem) => void;
  onCreateNode: (item: CanvasGenerationHistoryItem) => void;
  onDownload: (item: CanvasGenerationHistoryItem) => void;
  onOpenPreview: (item: CanvasGenerationHistoryItem) => void;
  onRetry: () => void;
  onOpenSettings: () => void;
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

function resultDimensions(item: CanvasGenerationHistoryItem) {
  if (item.finalWidth && item.finalHeight) {
    return `${item.finalWidth} x ${item.finalHeight}`;
  }
  return `${item.aspectRatio}${item.imageSize ? ` · ${item.imageSize}` : ''}`;
}

function resultDuration(item: CanvasGenerationHistoryItem) {
  if (!item.durationMs) {
    return undefined;
  }
  return `${Math.max(1, Math.round(item.durationMs / 1000))} 秒`;
}

function resultAspectRatio(item: CanvasGenerationHistoryItem) {
  const [width, height] = String(item.aspectRatio).split(':').map(Number);
  return width > 0 && height > 0 ? `${width} / ${height}` : '16 / 9';
}

function resultBatchTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '历史批次';
  return new Intl.DateTimeFormat('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

interface ResultCardProps {
  item: CanvasGenerationHistoryItem;
  label: string;
  selected: boolean;
  currentOutput: boolean;
  onSelect: () => void;
  onSetOutput: () => void;
  onCreateBranch: () => void;
  onCreateNode: () => void;
  onDownload: () => void;
  onOpenPreview: () => void;
}

function ResultCard({
  item,
  label,
  selected,
  currentOutput,
  onSelect,
  onSetOutput,
  onCreateBranch,
  onCreateNode,
  onDownload,
  onOpenPreview,
}: ResultCardProps) {
  return (
    <article
      className={`image-skill-result-card ${selected ? 'is-selected' : ''}`}
      onClick={onSelect}
    >
      <button
        className="image-skill-result-card__media"
        type="button"
        aria-label={`预览${label}`}
        style={{ aspectRatio: resultAspectRatio(item) }}
        onClick={(event) => {
          event.stopPropagation();
          onOpenPreview();
        }}
      >
        <CanvasAssetPreview
          assetId={item.assetId}
          alt={label}
          imageStyle={{ width: '100%', height: '100%', objectFit: 'cover' }}
        />
        {currentOutput ? <span className="image-skill-result-card__output"><Check size={12} /> 当前采用</span> : null}
        <span className="image-skill-result-card__zoom"><Maximize2 size={14} /></span>
      </button>
      <div className="image-skill-result-card__info">
        <div className="image-skill-result-card__summary">
          <div>
            <strong>{label}</strong>
            <small>{item.model} · {resultDimensions(item)}{resultDuration(item) ? ` · ${resultDuration(item)}` : ''}</small>
          </div>
          <span><Check size={12} /> 完成</span>
        </div>
        <div className="image-skill-result-card__actions">
          <button type="button" className="is-primary" aria-pressed={currentOutput} onClick={(event) => { event.stopPropagation(); onSetOutput(); }}>
            <Check size={13} /> {currentOutput ? '已采用' : '采用'}
          </button>
          <button type="button" onClick={(event) => { event.stopPropagation(); onCreateBranch(); }}>
            <GitBranch size={13} /> 生成变体
          </button>
          <button type="button" onClick={(event) => { event.stopPropagation(); onCreateNode(); }}>
            <Plus size={13} /> 加入画布
          </button>
          <button type="button" aria-label={`下载${label}`} title="下载" onClick={(event) => { event.stopPropagation(); onDownload(); }}>
            <Download size={13} />
          </button>
        </div>
      </div>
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
  resultView,
  selectedHistoryId,
  onResultViewChange,
  onSelectHistory,
  onSetOutput,
  onCreateBranch,
  onCreateNode,
  onDownload,
  onOpenPreview,
  onRetry,
  onOpenSettings,
}: ImageSkillResultBoardProps) {
  const batches = imageSkillResultBatches(node);
  const history = batches.flatMap((batch) => batch.items);
  const hasRunError = node.status === 'error' || node.status === 'failed';
  const currentOutputAssetId = node.outputAssetIds?.[0];
  const selectedItem = history.find((item) => item.id === selectedHistoryId);
  const compareItems = [
    ...(selectedItem ? [selectedItem] : []),
    ...history.filter((item) => item.id !== selectedItem?.id),
  ].slice(0, 2);
  const taskActive = running || activeImageCount > 0;

  const renderCard = (item: CanvasGenerationHistoryItem, label: string) => (
    <ResultCard
      key={item.id}
      item={item}
      label={label}
      selected={item.id === selectedHistoryId}
      currentOutput={item.assetId === currentOutputAssetId}
      onSelect={() => onSelectHistory(item)}
      onSetOutput={() => onSetOutput(item)}
      onCreateBranch={() => onCreateBranch(item)}
      onCreateNode={() => onCreateNode(item)}
      onDownload={() => onDownload(item)}
      onOpenPreview={() => onOpenPreview(item)}
    />
  );

  return (
    <section className="image-skill-results" aria-label="生成结果">
      <header className="image-skill-results__header">
        <div>
          <strong>生成结果</strong>
          <span>{taskActive
            ? `正在生成${queuedTaskCount ? ` · ${queuedTaskCount} 个批次排队` : ''}`
            : history.length
              ? `${history.length} 张 · ${batches.length} 个批次`
              : hasRunError ? '最近一次任务失败' : '等待首次生成'}</span>
        </div>
        <div className="image-skill-results__view-toggle" role="group" aria-label="结果查看方式">
          <button
            type="button"
            className={resultView === 'grid' ? 'is-active' : ''}
            aria-pressed={resultView === 'grid'}
            onClick={() => onResultViewChange('grid')}
          >
            <Grid2X2 size={15} /> 网格查看
          </button>
          <button
            type="button"
            className={resultView === 'compare' ? 'is-active' : ''}
            aria-pressed={resultView === 'compare'}
            disabled={history.length < 2}
            onClick={() => onResultViewChange('compare')}
          >
            <Images size={15} /> 双图对比
          </button>
        </div>
      </header>

      <div className="image-skill-results__scroll">
        {taskActive || queuedTaskCount ? (
          <section className="image-skill-results__queue" aria-live="polite">
            {taskActive ? (
              <div className="is-active">
                <span><LoaderCircle className="is-spinning" size={18} /></span>
                <div><strong>当前批次生成中</strong><small>{Math.max(1, activeImageCount)} 张图片完成后自动归档</small></div>
              </div>
            ) : null}
            {queuedTaskCount ? (
              <div>
                <span><Layers3 size={18} /></span>
                <div><strong>{queuedTaskCount} 个批次等待执行</strong><small>共 {queuedImageCount} 张，将按提交顺序自动生成</small></div>
              </div>
            ) : null}
          </section>
        ) : null}

        {!history.length && !taskActive && hasRunError ? (
          <div className="image-skill-results__error" role="alert">
            <span><ImageIcon size={25} /></span>
            <strong>本次生成没有完成</strong>
            <p>{node.error || '图片服务返回异常，请检查配置后重试。'}</p>
            <div>
              <button type="button" className="is-primary" disabled={!inputReady || !providerReady} onClick={onRetry}>重新生成</button>
              {!providerReady ? <button type="button" onClick={onOpenSettings}>去连接图片服务</button> : null}
            </div>
          </div>
        ) : null}

        {!history.length && !taskActive && !hasRunError ? (
          <div className="image-skill-results__empty">
            <span><ImageIcon size={26} /></span>
            <strong>结果会按批次出现在这里</strong>
            <p>生成过程中仍可继续提交任务，所有结果都会保留在当前项目。</p>
            <ul>
              <li className={inputReady ? 'is-ready' : ''}><Check size={12} />{inputReady ? '素材或画面要求已准备' : '请添加素材或填写画面要求'}</li>
              <li className={providerReady ? 'is-ready' : ''}><Check size={12} />{providerReady ? '图片服务连接正常' : '图片服务尚未连接'}</li>
              <li className="is-ready"><Check size={12} />后续任务会自动进入生成队列</li>
            </ul>
          </div>
        ) : null}

        {resultView === 'compare' && compareItems.length ? (
          <section className="image-skill-result-batch is-compare">
            <header><div><strong>双图对比</strong><span>选择任意结果可替换主对比图</span></div></header>
            <div className="image-skill-results__grid is-compare">
              {compareItems.map((item, index) => renderCard(item, `对比 ${String(index + 1).padStart(2, '0')}`))}
            </div>
          </section>
        ) : null}

        {resultView === 'grid' ? batches.map((batch, batchIndex) => {
          const batchNumber = batches.length - batchIndex;
          return (
            <section className="image-skill-result-batch" key={batch.id}>
              <header>
                <div><strong>批次 {String(batchNumber).padStart(2, '0')}</strong><span>{resultBatchTime(batch.startedAt)}</span></div>
                <small>{batch.items.length} 张 · 已完成</small>
              </header>
              <div className="image-skill-results__grid">
                {batch.items.map((item, index) => renderCard(item, `方案 ${String(index + 1).padStart(2, '0')}`))}
              </div>
            </section>
          );
        }) : null}
      </div>

      <footer className="image-skill-results__footer">
        <span>{selectedHistoryId ? '已选择一个方案，可继续生成变体或加入无限画布。' : '选择结果后可继续处理。'}</span>
        <strong>{history.length ? `已保留 ${history.length} 张 · ${batches.length} 个批次 · 自动保存` : '结果自动保存到当前项目'}</strong>
      </footer>
    </section>
  );
}
