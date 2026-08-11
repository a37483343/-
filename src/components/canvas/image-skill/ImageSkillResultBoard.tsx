import {
  Check,
  ChevronDown,
  Download,
  GitBranch,
  Image as ImageIcon,
  Info,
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
  if (item.batchId?.trim()) return `batch:${item.batchId}`;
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

function imageRequestRouteLabel(route?: CanvasGenerationHistoryItem['requestRoute']) {
  switch (route) {
    case 'codex-native': return 'Codex 原生生图';
    case 'gemini-native': return 'Gemini 原生生图';
    case 'openai-images-generations': return 'Images generations';
    case 'openai-images-edits': return 'Images edits';
    case 'openai-compatible-chat': return 'Chat completions 生图';
    default: return '历史记录未保存';
  }
}

function CurrentResultCard({
  item,
  index,
  title,
  selected,
  currentOutput,
  onSelect,
  onOpenPreview,
  onSetOutput,
  onCreateBranch,
  onCreateNode,
  onDownload,
}: {
  item: CanvasGenerationHistoryItem;
  index: number;
  title: string;
  selected: boolean;
  currentOutput: boolean;
  onSelect: () => void;
  onOpenPreview: () => void;
  onSetOutput: () => void;
  onCreateBranch: () => void;
  onCreateNode: () => void;
  onDownload: () => void;
}) {
  return (
    <article className={'image-skill-reference-a-result ' + (selected ? 'is-selected' : '')}>
      <header>
        <span>{String(index + 1).padStart(2, '0') + '  ' + title}</span>
        <em>{currentOutput ? '\u5f53\u524d\u91c7\u7528' : '\u751f\u6210\u5b8c\u6210'}</em>
      </header>
      <button
        type="button"
        className="image-skill-reference-a-result__media"
        aria-label={'\u9009\u62e9\u7ed3\u679c ' + (index + 1)}
        aria-pressed={selected}
        onClick={onSelect}
      >
        <CanvasAssetPreview
          assetId={item.assetId}
          alt={'\u751f\u6210\u7ed3\u679c ' + (index + 1)}
          imageStyle={{ width: '100%', height: '100%', objectFit: 'cover' }}
        />
      </button>
      <button type="button" className="image-skill-reference-a-result__preview" aria-label={'\u9884\u89c8\u7ed3\u679c ' + (index + 1)} onClick={onOpenPreview}>
        <Maximize2 size={13} />
      </button>
      <details className="image-skill-reference-a-result__diagnostics">
        <summary title="查看执行诊断"><Info size={13} /><span>执行诊断</span></summary>
        <div>
          <dl>
            <dt>规划模型</dt><dd>{item.planningModel
              ? `${item.planningProviderLabel || '文本服务'} / ${item.planningModel}`
              : '历史记录未保存'}</dd>
            <dt>图片服务</dt><dd>{item.providerLabel}</dd>
            <dt>模型路由</dt><dd>{item.requestedModel && item.routedModel && item.requestedModel !== item.routedModel
              ? `${item.requestedModel} → ${item.routedModel}`
              : item.routedModel || item.requestedModel || item.model}</dd>
            <dt>请求路由</dt><dd>{imageRequestRouteLabel(item.requestRoute)}</dd>
            <dt>参考图</dt><dd>{`${item.sentReferenceImageCount ?? item.referenceAssetIds?.length ?? 0} / ${item.requestedReferenceImageCount ?? item.referenceAssetIds?.length ?? 0} 张已发送`}</dd>
            <dt>路由降级</dt><dd>{item.routeFallbackUsed ? '已降级（未丢失参考图）' : '未降级'}</dd>
          </dl>
          <strong>最终执行 Prompt</strong>
          <pre>{item.prompt}</pre>
        </div>
      </details>
      <footer>
        <button type="button" className={currentOutput ? 'is-active' : ''} onClick={onSetOutput}>
          <Check size={12} /> {currentOutput ? '\u5df2\u91c7\u7528' : '\u91c7\u7528'}
        </button>
        <button type="button" onClick={onCreateBranch}>{'\u7ee7\u7eed\u4fee\u6539'}</button>
        <button type="button" onClick={onCreateNode}>{'\u52a0\u5165\u753b\u5e03'}</button>
        <button type="button" onClick={onDownload}><Download size={12} /> {'\u4e0b\u8f7d'}</button>
      </footer>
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
  const completedCount = currentBatch?.items.length ?? 0;
  const totalCount = Math.max(completedCount, completedCount + activeImageCount + queuedImageCount);

  return (
    <section className="image-skill-results image-skill-reference-a-results" aria-label="生成结果">
      <div className="image-skill-reference-a-results__scroll">
        <section className={`image-skill-reference-a-current-batch ${!taskActive && hasRunError ? 'has-partial' : ''}`}>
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
              {!taskActive && hasRunError ? (
                <div className="image-skill-reference-a-current-batch__partial" role="alert">
                  <Info size={15} />
                  <span>{node.error || '本批次有图片未生成完成。'}</span>
                  <button type="button" disabled={!inputReady || !providerReady} onClick={onRetry}>补生成缺失图片</button>
                </div>
              ) : null}
              <div className="image-skill-reference-a-current-batch__grid">
                {currentBatch.items.map((item, index) => (
                  <CurrentResultCard
                    key={item.id}
                    item={item}
                    index={index}
                    title={node.generationConfig?.imageSkill?.promptVariants?.[index]?.title ?? ('\u65b9\u6848 ' + String(index + 1).padStart(2, '0'))}
                    selected={item.id === selectedHistoryId}
                    currentOutput={item.assetId === currentOutputAssetId}
                    onSelect={() => onSelectHistory(item)}
                    onOpenPreview={() => onOpenPreview(item)}
                    onSetOutput={() => onSetOutput(item)}
                    onCreateBranch={() => onCreateBranch(item)}
                    onCreateNode={() => onCreateNode(item)}
                    onDownload={() => onDownload(item)}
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
              {taskActive && !queuedTaskCount ? <button type="button" onClick={onClearQueue}>{'\u505c\u6b62\u5f53\u524d\u6279\u6b21'}</button> : null}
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
      <footer className="image-skill-reference-a-results__progress">
        <span>{completedCount + '/' + Math.max(1, totalCount) + ' \u5b8c\u6210 \u00b7 \u53ef\u79bb\u5f00\u9875\u9762\uff0c\u4efb\u52a1\u5c06\u5728\u540e\u53f0\u7ee7\u7eed'}</span>
        <Info size={13} aria-hidden="true" />
      </footer>
    </section>
  );
}
