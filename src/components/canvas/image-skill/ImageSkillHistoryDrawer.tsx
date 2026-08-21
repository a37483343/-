import {
  AlertTriangle,
  Check,
  ChevronDown,
  Clock3,
  Download,
  Eye,
  FolderOpen,
  Image as ImageIcon,
  LoaderCircle,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type { ImageSkillBatchTaskState } from '../../../features/image-operations/imageSkillBatchRunner';
import type { CanvasGenerationHistoryItem } from '../../../types';
import { CanvasAssetPreview } from '../nodes/image-preview/CanvasAssetPreview';

export type ImageSkillHistoryFilter = 'all' | 'active' | 'error' | 'adopted';

export interface ImageSkillHistoryProduct {
  id: string;
  title: string;
  skillTitle?: string;
  coverAssetId?: string;
}

export interface ImageSkillHistoryBatch {
  id: string;
  productBatchId?: string;
  hasKnownProduct: boolean;
  productTitle?: string;
  skillTitle?: string;
  title: string;
  coverAssetId?: string;
  startedAt: string;
  model?: string;
  aspectRatio?: string;
  items: CanvasGenerationHistoryItem[];
  taskStates: ImageSkillBatchTaskState[];
  completedCount: number;
  activeCount: number;
  failedCount: number;
  cancelledCount: number;
  totalCount: number;
  adopted: boolean;
  searchText: string;
}

export interface ImageSkillHistorySection {
  id: string;
  kind: 'product' | 'date';
  title: string;
  subtitle?: string;
  coverAssetId?: string;
  active: boolean;
  batches: ImageSkillHistoryBatch[];
}

interface ImageSkillHistoryDrawerProps {
  history: CanvasGenerationHistoryItem[];
  taskStates?: ImageSkillBatchTaskState[];
  products?: ImageSkillHistoryProduct[];
  activeProductBatchId?: string;
  currentOutputAssetId?: string;
  openingDisabled?: boolean;
  onClose: () => void;
  onOpenBatch: (batch: ImageSkillHistoryBatch) => void;
  onSetOutput: (item: CanvasGenerationHistoryItem) => void;
  onCreateNode: (item: CanvasGenerationHistoryItem) => void;
  onOpenImageEdit?: (item: CanvasGenerationHistoryItem) => void;
  onDownload: (item: CanvasGenerationHistoryItem) => void;
  onOpenPreview: (item: CanvasGenerationHistoryItem) => void;
  onRetryBatch?: (batchId: string) => void;
  onClearHistory?: () => void;
}

interface MutableHistoryBatch {
  id: string;
  productBatchId?: string;
  startedAt: string;
  items: CanvasGenerationHistoryItem[];
  errorItems: CanvasGenerationHistoryItem[];
  taskStates: ImageSkillBatchTaskState[];
}

function historyBatchKey(item: CanvasGenerationHistoryItem) {
  if (item.batchId?.trim()) return item.batchId;
  const productKey = item.productBatchId?.trim() || 'legacy-product';
  return `${productKey}:${item.createdAt.slice(0, 16)}`;
}

function validTimestamp(value?: string) {
  if (!value) return 0;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function batchTimestamp(batch: Pick<MutableHistoryBatch, 'startedAt' | 'items' | 'taskStates'>) {
  return Math.max(
    validTimestamp(batch.startedAt),
    ...batch.items.map((item) => validTimestamp(item.endedAt ?? item.createdAt)),
    ...batch.taskStates.map((task) => validTimestamp(task.endedAt ?? task.startedAt)),
  );
}

function taskImageCount(task: ImageSkillBatchTaskState) {
  return Math.max(1, task.count ?? 1);
}

function uniqueTitles(values: Array<string | undefined>) {
  return Array.from(new Set(values.map((value) => value?.trim()).filter(Boolean) as string[]));
}

export function resolveImageSkillHistoryBatchTitle({
  skillTitle,
  variantTitles,
  totalCount,
}: {
  skillTitle?: string;
  variantTitles: string[];
  totalCount: number;
}) {
  if (totalCount <= 1) return variantTitles[0] || skillTitle || '图片生成任务';
  if (skillTitle) return `${skillTitle} · ${totalCount}张`;
  if (variantTitles.length === 1) return `${variantTitles[0]} · ${totalCount}张`;
  if (variantTitles.length > 1) return `${variantTitles[0]}等 · ${totalCount}张`;
  return `图片生成任务 · ${totalCount}张`;
}

export function buildImageSkillHistoryBatches({
  history,
  taskStates = [],
  products = [],
  currentOutputAssetId,
}: {
  history: CanvasGenerationHistoryItem[];
  taskStates?: ImageSkillBatchTaskState[];
  products?: ImageSkillHistoryProduct[];
  currentOutputAssetId?: string;
}) {
  const productById = new Map(products.map((product) => [product.id, product]));
  const batches = new Map<string, MutableHistoryBatch>();

  const ensureBatch = (
    id: string,
    productBatchId: string | undefined,
    startedAt: string,
  ) => {
    const existing = batches.get(id);
    if (existing) return existing;
    const next: MutableHistoryBatch = {
      id,
      productBatchId,
      startedAt,
      items: [],
      errorItems: [],
      taskStates: [],
    };
    batches.set(id, next);
    return next;
  };

  history.forEach((item) => {
    const batch = ensureBatch(
      historyBatchKey(item),
      item.productBatchId,
      item.startedAt ?? item.endedAt ?? item.createdAt,
    );
    if (item.status === 'success' && item.assetId) batch.items.push(item);
    if (item.status === 'error') batch.errorItems.push(item);
  });

  taskStates.forEach((task) => {
    const batch = ensureBatch(
      task.batchId,
      task.productBatchId,
      task.startedAt ?? task.endedAt ?? new Date(0).toISOString(),
    );
    if (!batch.productBatchId && task.productBatchId) batch.productBatchId = task.productBatchId;
    batch.taskStates.push(task);
  });

  return Array.from(batches.values()).map<ImageSkillHistoryBatch>((batch) => {
    const product = batch.productBatchId ? productById.get(batch.productBatchId) : undefined;
    const completedCount = batch.items.length;
    const activeCount = batch.taskStates
      .filter((task) => task.status === 'queued' || task.status === 'running')
      .reduce((total, task) => total + taskImageCount(task), 0);
    const taskFailedCount = batch.taskStates
      .filter((task) => task.status === 'error')
      .reduce((total, task) => total + Math.max(1, taskImageCount(task) - (task.assetIds?.length ?? 0)), 0);
    const failedCount = Math.max(batch.errorItems.length, taskFailedCount);
    const cancelledCount = batch.taskStates
      .filter((task) => task.status === 'cancelled')
      .reduce((total, task) => total + taskImageCount(task), 0);
    const firstItem = batch.items[0];
    const firstTask = batch.taskStates[0];
    const totalCount = Math.max(
      completedCount + activeCount + failedCount + cancelledCount,
      batch.taskStates.reduce((total, task) => total + taskImageCount(task), 0),
      completedCount,
    );
    const variantTitles = uniqueTitles([
      ...batch.items.map((item) => item.promptVariantTitle),
      ...batch.taskStates.map((task) => task.variantTitle),
    ]);
    const title = resolveImageSkillHistoryBatchTitle({
      skillTitle: product?.skillTitle,
      variantTitles,
      totalCount,
    });
    const coverAssetId = product?.coverAssetId
      ?? firstItem?.referenceAssetIds?.[0]
      ?? firstItem?.assetId;
    const model = firstItem?.model ?? firstTask?.generationConfig.model;
    const aspectRatio = firstItem?.aspectRatio ?? firstTask?.generationConfig.aspectRatio;
    const searchText = [
      product?.title,
      product?.skillTitle,
      title,
      model,
      ...batch.items.flatMap((item) => [item.promptVariantTitle, item.prompt]),
      ...batch.taskStates.flatMap((task) => [task.variantTitle, task.prompt]),
    ].filter(Boolean).join(' ').toLocaleLowerCase();

    return {
      id: batch.id,
      productBatchId: batch.productBatchId,
      hasKnownProduct: Boolean(product),
      productTitle: product?.title,
      skillTitle: product?.skillTitle,
      title,
      coverAssetId,
      startedAt: batch.startedAt,
      model,
      aspectRatio,
      items: batch.items.slice().sort((left, right) => (
        validTimestamp(right.endedAt ?? right.createdAt) - validTimestamp(left.endedAt ?? left.createdAt)
      )),
      taskStates: batch.taskStates,
      completedCount,
      activeCount,
      failedCount,
      cancelledCount,
      totalCount,
      adopted: batch.items.some((item) => item.assetId === currentOutputAssetId),
      searchText,
    };
  }).sort((left, right) => batchTimestamp(right) - batchTimestamp(left));
}

export function filterImageSkillHistoryBatches(
  batches: ImageSkillHistoryBatch[],
  filter: ImageSkillHistoryFilter,
  query: string,
) {
  const normalizedQuery = query.trim().toLocaleLowerCase();
  return batches.filter((batch) => {
    if (normalizedQuery && !batch.searchText.includes(normalizedQuery)) return false;
    if (filter === 'active') return batch.activeCount > 0;
    if (filter === 'error') return batch.failedCount > 0;
    if (filter === 'adopted') return batch.adopted;
    return true;
  });
}

function calendarDateKey(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value.slice(0, 10) || 'unknown';
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function dateSectionTitle(value: string, now = new Date()) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '更早记录';
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const target = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const dayDiff = Math.round((today - target) / 86_400_000);
  if (dayDiff === 0) return '今天';
  if (dayDiff === 1) return '昨天';
  return new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric' }).format(date);
}

export function groupImageSkillHistoryBatches(
  batches: ImageSkillHistoryBatch[],
  activeProductBatchId?: string,
) {
  return batches.reduce<ImageSkillHistorySection[]>((sections, batch) => {
    const id = batch.hasKnownProduct && batch.productBatchId
      ? `product:${batch.productBatchId}`
      : `date:${calendarDateKey(batch.startedAt)}`;
    const existing = sections.find((section) => section.id === id);
    if (existing) {
      existing.batches.push(batch);
      return sections;
    }
    if (batch.hasKnownProduct && batch.productBatchId) {
      sections.push({
        id,
        kind: 'product',
        title: batch.productTitle || '当前产品',
        subtitle: batch.skillTitle,
        coverAssetId: batch.coverAssetId,
        active: batch.productBatchId === activeProductBatchId,
        batches: [batch],
      });
    } else {
      sections.push({
        id,
        kind: 'date',
        title: dateSectionTitle(batch.startedAt),
        active: false,
        batches: [batch],
      });
    }
    return sections;
  }, []);
}

function formatCreatedAt(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function formatDuration(item: CanvasGenerationHistoryItem) {
  const durationMs = item.durationMs ?? (
    item.startedAt && item.endedAt
      ? validTimestamp(item.endedAt) - validTimestamp(item.startedAt)
      : undefined
  );
  if (durationMs === undefined || durationMs < 0) return undefined;
  if (durationMs < 60_000) return `${Math.max(1, Math.round(durationMs / 1000))}秒`;
  return `${Math.floor(durationMs / 60_000)}分${Math.round((durationMs % 60_000) / 1000)}秒`;
}

const HISTORY_FILTERS: Array<{ id: ImageSkillHistoryFilter; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'active', label: '进行中' },
  { id: 'error', label: '失败' },
  { id: 'adopted', label: '已采用' },
];

export function ImageSkillHistoryDrawer({
  history,
  taskStates = [],
  products = [],
  activeProductBatchId,
  currentOutputAssetId,
  openingDisabled = false,
  onClose,
  onOpenBatch,
  onSetOutput,
  onCreateNode,
  onOpenImageEdit,
  onDownload,
  onOpenPreview,
  onRetryBatch,
  onClearHistory,
}: ImageSkillHistoryDrawerProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<ImageSkillHistoryFilter>('all');
  const [sortDirection, setSortDirection] = useState<'newest' | 'oldest'>('newest');
  const [expandedBatchId, setExpandedBatchId] = useState<string>();
  const batches = useMemo(() => buildImageSkillHistoryBatches({
    history,
    taskStates,
    products,
    currentOutputAssetId,
  }), [currentOutputAssetId, history, products, taskStates]);
  const filteredBatches = useMemo(() => {
    const next = filterImageSkillHistoryBatches(batches, filter, query);
    return sortDirection === 'newest' ? next : next.slice().reverse();
  }, [batches, filter, query, sortDirection]);
  const sections = useMemo(
    () => groupImageSkillHistoryBatches(filteredBatches, activeProductBatchId),
    [activeProductBatchId, filteredBatches],
  );
  const resultCount = batches.reduce((total, batch) => total + batch.completedCount, 0);
  const visibleResultCount = filteredBatches.reduce((total, batch) => total + batch.completedCount, 0);
  const activeCount = batches.reduce((total, batch) => total + batch.activeCount, 0);
  const failedCount = batches.reduce((total, batch) => total + batch.failedCount, 0);
  const filterCounts: Record<ImageSkillHistoryFilter, number> = {
    all: batches.length,
    active: batches.filter((batch) => batch.activeCount > 0).length,
    error: batches.filter((batch) => batch.failedCount > 0).length,
    adopted: batches.filter((batch) => batch.adopted).length,
  };
  const resetFilters = () => {
    setQuery('');
    setFilter('all');
  };
  const clearHistory = () => {
    setQuery('');
    setFilter('all');
    setExpandedBatchId(undefined);
    onClearHistory?.();
  };

  return (
    <div
      className="image-skill-history-backdrop"
      role="presentation"
      onPointerDown={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <aside
        className="image-skill-history image-skill-task-history"
        role="dialog"
        aria-modal="true"
        aria-labelledby="image-skill-history-title"
        data-testid="image-skill-history"
      >
        <header className="image-skill-task-history__header">
          <div>
            <strong id="image-skill-history-title">任务历史</strong>
            <small>
              {batches.length} 次任务 · {resultCount} 张结果
              {activeCount ? ` · ${activeCount} 项进行中` : ''}
              {failedCount ? ` · ${failedCount} 项失败` : ''}
            </small>
          </div>
          <div className="image-skill-task-history__header-actions">
            <button
              type="button"
              className="is-clear"
              disabled={!batches.length || openingDisabled || !onClearHistory}
              title={openingDisabled ? '生成任务进行中，暂时不能清空历史' : '清空全部任务历史'}
              aria-label="清空全部任务历史"
              onClick={clearHistory}
            >
              <Trash2 size={16} />
              <span>清空历史</span>
            </button>
            <button type="button" title="关闭任务历史" aria-label="关闭任务历史" onClick={onClose}>
              <X size={18} />
            </button>
          </div>
        </header>

        <div className="image-skill-task-history__controls">
          <div className="image-skill-task-history__control-row">
            <label className="image-skill-task-history__search">
              <Search size={16} aria-hidden="true" />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="搜索任务、产品或页面"
                aria-label="搜索任务历史"
              />
              {query ? (
                <button type="button" aria-label="清空搜索" onClick={() => setQuery('')}><X size={14} /></button>
              ) : null}
            </label>
            <label className="image-skill-task-history__sort">
              <Clock3 size={14} aria-hidden="true" />
              <select
                value={sortDirection}
                onChange={(event) => setSortDirection(event.target.value as 'newest' | 'oldest')}
                aria-label="历史排序"
              >
                <option value="newest">最近生成</option>
                <option value="oldest">最早生成</option>
              </select>
            </label>
          </div>
          <nav className="image-skill-task-history__filters" aria-label="任务状态筛选">
            {HISTORY_FILTERS.map((item) => (
              <button
                key={item.id}
                type="button"
                className={filter === item.id ? 'is-active' : ''}
                aria-pressed={filter === item.id}
                onClick={() => setFilter(item.id)}
              >
                {item.label}
                {item.id === 'all' || filterCounts[item.id] ? <span>{filterCounts[item.id]}</span> : null}
              </button>
            ))}
          </nav>
          {query || filter !== 'all' ? (
            <div className="image-skill-task-history__filter-summary" role="status">
              <span>
                当前仅显示 {filteredBatches.length}/{batches.length} 次任务 · {visibleResultCount}/{resultCount} 张结果
              </span>
              <button type="button" onClick={resetFilters}>查看全部</button>
            </div>
          ) : null}
        </div>

        <div className="image-skill-history__list image-skill-task-history__list">
          {sections.map((section) => (
            <section
              className={`image-skill-task-history__section is-${section.kind}`}
              key={section.id}
              data-section-kind={section.kind}
            >
              {section.kind === 'product' ? (
                <header className="image-skill-task-history__product-heading">
                  <span className="image-skill-task-history__product-cover">
                    {section.coverAssetId ? (
                      <CanvasAssetPreview
                        assetId={section.coverAssetId}
                        alt={section.title}
                        imageStyle={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                    ) : <ImageIcon size={17} />}
                  </span>
                  <span>
                    <strong>{section.title}</strong>
                    <small>{section.subtitle ? `${section.subtitle} · ` : ''}{section.batches.length} 次任务</small>
                  </span>
                  {section.active ? <em>当前产品</em> : null}
                </header>
              ) : (
                <header className="image-skill-task-history__date-heading">
                  <strong>{section.title}</strong>
                  <small>{section.batches.length} 次任务</small>
                </header>
              )}

              <div className="image-skill-task-history__tasks">
                {section.batches.map((batch) => {
                  const expanded = expandedBatchId === batch.id;
                  return (
                    <article
                      key={batch.id}
                      className={[
                        'image-skill-task-history__task',
                        expanded ? 'is-expanded' : '',
                        batch.adopted ? 'is-adopted' : '',
                        batch.failedCount ? 'has-error' : '',
                      ].filter(Boolean).join(' ')}
                    >
                      <button
                        type="button"
                        className="image-skill-task-history__task-summary"
                        aria-expanded={expanded}
                        onClick={() => setExpandedBatchId(expanded ? undefined : batch.id)}
                      >
                        <span className="image-skill-task-history__task-cover">
                          {batch.coverAssetId ? (
                            <CanvasAssetPreview
                              assetId={batch.coverAssetId}
                              alt=""
                              imageStyle={{ width: '100%', height: '100%', objectFit: 'cover' }}
                            />
                          ) : batch.activeCount ? <LoaderCircle className="is-spinning" size={18} /> : <ImageIcon size={18} />}
                        </span>
                        <span className="image-skill-task-history__task-copy">
                          <strong>{batch.title}</strong>
                          <small>
                            {formatCreatedAt(batch.startedAt)}
                            {batch.model ? ` · ${batch.model}` : ''}
                            {batch.aspectRatio ? ` · ${batch.aspectRatio}` : ''}
                          </small>
                        </span>
                        <span className="image-skill-task-history__task-statuses">
                          {batch.completedCount ? <em><Check size={11} /> {batch.completedCount} 张完成</em> : null}
                          {batch.activeCount ? <em className="is-active"><LoaderCircle size={11} /> {batch.activeCount} 项进行中</em> : null}
                          {batch.failedCount ? <em className="is-error"><AlertTriangle size={11} /> {batch.failedCount} 项失败</em> : null}
                          {batch.adopted ? <em className="is-adopted"><Check size={11} /> 已采用</em> : null}
                        </span>
                        <ChevronDown size={18} className={expanded ? 'is-expanded' : ''} aria-hidden="true" />
                      </button>

                      {expanded ? (
                        <div className="image-skill-task-history__task-detail">
                          <div className="image-skill-task-history__task-actions">
                            <button
                              type="button"
                              className="is-primary"
                              disabled={openingDisabled}
                              title={openingDisabled ? '生成任务进行中，暂时不能切换产品任务' : '回到该任务的页面方案'}
                              onClick={() => onOpenBatch(batch)}
                            >
                              <FolderOpen size={15} /> 打开任务
                            </button>
                            {batch.failedCount && onRetryBatch ? (
                              <button type="button" className="is-retry" onClick={() => onRetryBatch(batch.id)}>
                                <RefreshCw size={15} /> 重试失败 {batch.failedCount} 项
                              </button>
                            ) : null}
                          </div>

                          {batch.failedCount ? (
                            <div className="image-skill-task-history__error" role="status">
                              <AlertTriangle size={16} />
                              <span><strong>{batch.failedCount} 项生成失败</strong><small>已完成图片仍然保留，可以只重试失败项。</small></span>
                            </div>
                          ) : null}

                          <div className="image-skill-task-history__results">
                            {batch.items.map((item, index) => {
                              const currentOutput = item.assetId === currentOutputAssetId;
                              const duration = formatDuration(item);
                              return (
                                <article key={item.id} className={currentOutput ? 'is-current' : ''}>
                                  <button
                                    type="button"
                                    className="image-skill-task-history__result-preview"
                                    onClick={() => onOpenPreview(item)}
                                    aria-label={`预览 ${item.promptVariantTitle ?? `结果 ${index + 1}`}`}
                                  >
                                    <CanvasAssetPreview
                                      assetId={item.assetId}
                                      alt={item.promptVariantTitle ?? `结果 ${index + 1}`}
                                      imageStyle={{ width: '100%', height: '100%', objectFit: 'cover' }}
                                    />
                                    <Eye size={14} />
                                    {currentOutput ? <em><Check size={11} /> 当前采用</em> : null}
                                  </button>
                                  <div className="image-skill-task-history__result-copy">
                                    <strong>{item.promptVariantTitle ?? `结果 ${String(index + 1).padStart(2, '0')}`}</strong>
                                    <small>{item.model} · {item.aspectRatio}{item.imageSize ? ` · ${item.imageSize}` : ''}{duration ? ` · ${duration}` : ''}</small>
                                  </div>
                                  <footer className={onOpenImageEdit ? 'is-image-edit-enabled' : undefined}>
                                    <button
                                      type="button"
                                      className={currentOutput ? 'is-active' : ''}
                                      disabled={currentOutput}
                                      onClick={() => onSetOutput(item)}
                                    >
                                      <Check size={13} /> {currentOutput ? '已采用' : '采用'}
                                    </button>
                                    {onOpenImageEdit && (
                                      <button type="button" onClick={() => onOpenImageEdit(item)}><SlidersHorizontal size={13} /> 图片编辑</button>
                                    )}
                                    <button type="button" onClick={() => onCreateNode(item)}><Plus size={13} /> 加入画布</button>
                                    <button type="button" aria-label="下载图片" title="下载图片" onClick={() => onDownload(item)}><Download size={14} /></button>
                                  </footer>
                                </article>
                              );
                            })}
                            {!batch.items.length ? (
                              <div className="image-skill-task-history__results-empty">
                                {batch.activeCount ? <LoaderCircle className="is-spinning" size={20} /> : <ImageIcon size={20} />}
                                <span>{batch.activeCount ? '结果生成中，完成后会显示在这里' : '本次任务暂无成功图片'}</span>
                              </div>
                            ) : null}
                          </div>
                        </div>
                      ) : null}
                    </article>
                  );
                })}
              </div>
            </section>
          ))}

          {!filteredBatches.length ? (
            <div className="image-skill-history__empty">
              {query || filter !== 'all' ? <Search size={25} /> : <Clock3 size={25} />}
              <strong>{query || filter !== 'all' ? '没有匹配的任务' : '还没有任务历史'}</strong>
              <p>{query || filter !== 'all' ? '尝试清空搜索或切换状态筛选。' : '完成第一次生成后，任务会在这里按产品或日期自动整理。'}</p>
              {query || filter !== 'all' ? (
                <button type="button" onClick={resetFilters}>查看全部任务</button>
              ) : null}
            </div>
          ) : null}
        </div>

        <footer className="image-skill-task-history__footer">
          <span>任务数据保存在当前项目中</span>
          <span>{resultCount} 张图片 · {batches.length} 次任务</span>
        </footer>
      </aside>
    </div>
  );
}
