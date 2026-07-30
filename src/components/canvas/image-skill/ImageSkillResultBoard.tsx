import {
  Check,
  Download,
  GitBranch,
  Grid2X2,
  Image as ImageIcon,
  Images,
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

function successfulHistory(node: CanvasNodeData) {
  return (node.generationHistory ?? [])
    .filter((item) => item.status === 'success' && Boolean(item.assetId))
    .slice()
    .reverse();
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

export function ImageSkillResultBoard({
  node,
  running,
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
  const history = successfulHistory(node);
  const hasRunError = node.status === 'error' || node.status === 'failed';
  const visibleHistory = history.slice(0, resultView === 'compare' ? 2 : 4);
  const currentOutputAssetId = node.outputAssetIds?.[0];
  const pendingCount = running
    ? Math.max(1, Math.min(4, (node.generationConfig?.count ?? 1) - visibleHistory.length))
    : 0;

  return (
    <section className="image-skill-results" aria-label="生成结果">
      <header className="image-skill-results__header">
        <div>
          <strong>生成结果</strong>
          <span>{running ? '正在生成' : history.length ? `${history.length} 张 · 已全部完成` : hasRunError ? '最近一次任务失败' : '等待首次生成'}</span>
        </div>
        <div className="image-skill-results__view-toggle" role="group" aria-label="结果查看方式">
          <button
            type="button"
            className={resultView === 'grid' ? 'is-active' : ''}
            aria-pressed={resultView === 'grid'}
            onClick={() => onResultViewChange('grid')}
          >
            <Grid2X2 size={14} /> 网格查看
          </button>
          <button
            type="button"
            className={resultView === 'compare' ? 'is-active' : ''}
            aria-pressed={resultView === 'compare'}
            disabled={history.length < 2}
            onClick={() => onResultViewChange('compare')}
          >
            <Images size={14} /> 双图对比
          </button>
        </div>
      </header>

      <div className={`image-skill-results__grid is-${resultView}`}>
        {!visibleHistory.length && !running && hasRunError ? (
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

        {!visibleHistory.length && !running && !hasRunError ? (
          <div className="image-skill-results__empty">
            <span><ImageIcon size={26} /></span>
            <strong>结果会出现在这里</strong>
            <p>完成左侧素材与画面要求后，点击“开始生成”。</p>
            <ul>
              <li className={inputReady ? 'is-ready' : ''}><Check size={12} />{inputReady ? '素材或画面要求已准备' : '请添加素材或填写画面要求'}</li>
              <li className={providerReady ? 'is-ready' : ''}><Check size={12} />{providerReady ? '图片服务连接正常' : '图片服务尚未连接'}</li>
              <li className="is-ready"><Check size={12} />结果将自动保存到当前项目</li>
            </ul>
          </div>
        ) : null}

        {Array.from({ length: pendingCount }, (_, index) => (
          <article className="image-skill-result-card is-pending" key={`pending-${index}`} aria-live="polite">
            <div className="image-skill-result-card__media">
              <LoaderCircle className="is-spinning" size={26} />
              <span>正在生成 {index + 1}/{pendingCount}</span>
            </div>
            <div className="image-skill-result-card__meta">
              <strong>生成任务进行中</strong>
              <small>完成后会自动保存到本地素材库</small>
            </div>
          </article>
        ))}

        {visibleHistory.map((item, index) => {
          const selected = item.id === selectedHistoryId;
          const currentOutput = item.assetId === currentOutputAssetId;
          return (
            <article
              className={`image-skill-result-card ${selected ? 'is-selected' : ''}`}
              key={item.id}
              onClick={() => onSelectHistory(item)}
            >
              <button
                className="image-skill-result-card__media"
                type="button"
                aria-label={`预览方案 ${index + 1}`}
                onClick={(event) => {
                  event.stopPropagation();
                  onOpenPreview(item);
                }}
              >
                <CanvasAssetPreview
                  assetId={item.assetId}
                  alt={`方案 ${index + 1}`}
                  imageStyle={{ width: '100%', height: '100%', objectFit: 'cover' }}
                />
                {currentOutput ? <span className="image-skill-result-card__output"><Check size={11} /> 当前采用</span> : null}
                <span className="image-skill-result-card__zoom"><Maximize2 size={13} /></span>
              </button>
              <div className="image-skill-result-card__info">
                <div className="image-skill-result-card__summary">
                  <div>
                    <strong>方案 {String(index + 1).padStart(2, '0')}</strong>
                    <small>{item.model} · {resultDimensions(item)}{resultDuration(item) ? ` · ${resultDuration(item)}` : ''}</small>
                  </div>
                  <span><Check size={11} /> 完成</span>
                </div>
                <div className="image-skill-result-card__actions">
                  <button type="button" className="is-primary" aria-pressed={currentOutput} onClick={(event) => { event.stopPropagation(); onSetOutput(item); }}>
                    <Check size={12} /> {currentOutput ? '已采用' : '采用'}
                  </button>
                  <button type="button" onClick={(event) => { event.stopPropagation(); onCreateBranch(item); }}>
                    <GitBranch size={12} /> 生成变体
                  </button>
                  <button type="button" onClick={(event) => { event.stopPropagation(); onCreateNode(item); }}>
                    <Plus size={12} /> 加入画布
                  </button>
                  <button type="button" aria-label="下载" title="下载" onClick={(event) => { event.stopPropagation(); onDownload(item); }}>
                    <Download size={12} />
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      <footer className="image-skill-results__footer">
        <span>{selectedHistoryId ? '已选择一个方案，可继续生成变体或加入无限画布。' : '选择结果后可继续处理。'}</span>
        <strong>{history.length ? `最近生成 ${history.length} 张 · 已自动保存` : '结果自动保存到当前项目'}</strong>
      </footer>
    </section>
  );
}
