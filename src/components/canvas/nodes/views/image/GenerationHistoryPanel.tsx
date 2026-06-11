import { Images } from 'lucide-react';
import { imageGenerationDimensionsLabel } from '../../../../../services/imageDimensions';
import type { CanvasGenerationHistoryItem, CanvasNodeData } from '../../../../../types';
import { CanvasAssetPreview } from '../../image-preview/CanvasAssetPreview';
import { imageModelDisplayLabel } from '../../shared/providerModelOptions';

function formatHistoryTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return date.toLocaleString();
}

function formatHistoryDurationMs(durationMs: number) {
  if (!Number.isFinite(durationMs) || durationMs < 0) {
    return '';
  }
  if (durationMs < 1000) {
    return `${Math.max(1, Math.round(durationMs))}ms`;
  }
  const seconds = durationMs / 1000;
  if (seconds < 60) {
    return `${seconds < 10 ? seconds.toFixed(1) : Math.round(seconds)}s`;
  }
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = Math.round(seconds % 60);
  if (minutes < 60) {
    return `${minutes}m ${remainingSeconds}s`;
  }
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  return `${hours}h ${remainingMinutes}m`;
}

function historyDurationLabel(item: CanvasGenerationHistoryItem) {
  const directDuration = typeof item.durationMs === 'number'
    ? formatHistoryDurationMs(item.durationMs)
    : '';
  if (directDuration) {
    return directDuration;
  }
  if (!item.startedAt || !item.endedAt) {
    return '';
  }
  const startedAt = Date.parse(item.startedAt);
  const endedAt = Date.parse(item.endedAt);
  if (!Number.isFinite(startedAt) || !Number.isFinite(endedAt)) {
    return '';
  }
  return formatHistoryDurationMs(endedAt - startedAt);
}

function historyDimensionPair(width?: number, height?: number) {
  return width && height ? `${width} x ${height}` : '';
}

function historyTargetDimensionLabel(item: CanvasGenerationHistoryItem) {
  return historyDimensionPair(item.finalWidth, item.finalHeight) ||
    imageGenerationDimensionsLabel(item.aspectRatio, item.imageSize ?? '2K');
}

function historyDimensionTraceLabel(item: CanvasGenerationHistoryItem) {
  const source = historyDimensionPair(item.sourceWidth, item.sourceHeight);
  const final = historyTargetDimensionLabel(item);
  if (!source) {
    return final;
  }
  if (source === final && !item.postProcessed) {
    return `原生 ${final}`;
  }
  return `${source} -> ${final}`;
}

function historyPostProcessBadge(item: CanvasGenerationHistoryItem) {
  const source = historyDimensionPair(item.sourceWidth, item.sourceHeight);
  const final = historyDimensionPair(item.finalWidth, item.finalHeight);
  if (!source || !final) {
    return undefined;
  }
  if (source === final && !item.postProcessed) {
    return { label: '原生', tone: 'native' as const };
  }

  const sourcePixels = (item.sourceWidth ?? 0) * (item.sourceHeight ?? 0);
  const finalPixels = (item.finalWidth ?? 0) * (item.finalHeight ?? 0);
  if (finalPixels > sourcePixels) {
    return { label: '已放大', tone: 'upscaled' as const };
  }
  if (finalPixels < sourcePixels) {
    return { label: '已缩小', tone: 'resized' as const };
  }
  return { label: '已重采样', tone: 'resized' as const };
}

function historyModelRouteLabel(item: CanvasGenerationHistoryItem) {
  const requestedModel = item.requestedModel?.trim();
  const routedModel = item.routedModel?.trim() || item.model?.trim();
  if (!requestedModel || !routedModel || requestedModel === routedModel) {
    return '';
  }
  return `模型路由 ${requestedModel} -> ${routedModel}`;
}

export function GenerationHistoryPanel({
  node,
  expanded,
  onToggle,
  onSetOutput,
  onCreateNode,
  onDeleteItem,
  onOpenImagePreview,
}: {
  node: CanvasNodeData;
  expanded: boolean;
  onToggle: () => void;
  onSetOutput: (item: CanvasGenerationHistoryItem) => void;
  onCreateNode: (item: CanvasGenerationHistoryItem) => void;
  onDeleteItem: (item: CanvasGenerationHistoryItem) => void;
  onOpenImagePreview: (assetId: string, title: string) => void;
}) {
  const history = node.generationHistory ?? [];
  if (!history.length) {
    return (
      <section className="generation-history-panel is-empty">
        <div className="generation-history-header">
          <div>
            <strong>生成历史</strong>
            <span>运行图片生成后会保存在这里</span>
          </div>
          <Images size={16} />
        </div>
      </section>
    );
  }

  const latest = history[0];
  const latestBadge = historyPostProcessBadge(latest);
  const latestRoute = historyModelRouteLabel(latest);
  const latestDuration = historyDurationLabel(latest);
  return (
    <section className={`generation-history-panel ${expanded ? 'is-expanded' : 'is-collapsed'}`}>
      <button className="generation-history-summary" type="button" onClick={onToggle}>
        <div className="history-stack-preview history-stack-preview--compact" aria-hidden="true">
          <Images size={18} />
          <span>{history.length}</span>
        </div>
        <div className="history-summary-copy">
          <strong>生成历史</strong>
          <span>{history.length} 张 / {imageModelDisplayLabel(latest.model)} / {latest.imageSize ?? '2K'} / {historyDimensionTraceLabel(latest)}</span>
          <small>
            {latestBadge ? <span className={`history-quality-badge history-quality-badge--${latestBadge.tone}`}>{latestBadge.label}</span> : null}
            {latestRoute ? <span>{latestRoute}</span> : null}
            <span>{formatHistoryTime(latest.createdAt)}</span>
            {latestDuration ? <span className="history-duration">用时 {latestDuration}</span> : null}
          </small>
        </div>
        <span className="history-toggle-text">{expanded ? '收起' : '展开'}</span>
      </button>

      {expanded ? (
        <div className="generation-history-grid">
          {history.map((item) => {
            const badge = historyPostProcessBadge(item);
            const route = historyModelRouteLabel(item);
            const duration = historyDurationLabel(item);
            return (
              <article className="generation-history-item" key={item.id}>
                <div className="generation-history-thumb">
                  <CanvasAssetPreview assetId={item.assetId} alt="历史图片" onOpen={onOpenImagePreview} />
                </div>
                <div className="generation-history-meta">
                  <strong>{imageModelDisplayLabel(item.model)}</strong>
                  <span>{item.providerLabel} / {item.aspectRatio} / {item.imageSize ?? '2K'} / {historyDimensionTraceLabel(item)}</span>
                  <div className="generation-history-badges">
                    {badge ? <span className={`history-quality-badge history-quality-badge--${badge.tone}`}>{badge.label}</span> : null}
                    {route ? <span className="history-route-badge">{route}</span> : null}
                  </div>
                  <small>
                    <span>{formatHistoryTime(item.createdAt)}</span>
                    {duration ? <span className="history-duration">用时 {duration}</span> : null}
                  </small>
                </div>
                <div className="generation-history-actions">
                  <button type="button" onClick={() => onSetOutput(item)}>设为输出</button>
                  <button type="button" onClick={() => onCreateNode(item)}>创建节点</button>
                  <button type="button" className="is-danger" onClick={() => onDeleteItem(item)}>删除</button>
                </div>
              </article>
            );
          })}
        </div>
      ) : null}
    </section>
  );
}
