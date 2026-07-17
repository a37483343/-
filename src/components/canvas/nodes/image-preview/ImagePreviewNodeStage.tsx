import { AlertTriangle, ArrowLeft, Download, EyeOff, Grid2X2, Image as ImageIcon, Loader2, Maximize2, RotateCcw, WandSparkles, X } from 'lucide-react';
import type { CSSProperties, MouseEvent, PointerEvent, ReactNode } from 'react';
import { memo, useEffect, useMemo, useState } from 'react';
import {
  effectiveImageAssetIdsForNode,
  isImagePreviewCollapsed,
  isImagePreviewHidden,
} from '../../../../canvas/features/image-preview/imagePreviewState';
import { isNodeError, isNodeRunning } from '../../../../canvas/features/execution/nodeRunState';
import { getCachedCanvasImageAsset } from '../../../../stores/canvasAssetStore';
import type { CanvasImagePreviewSourceState, CanvasNodeData } from '../../../../types';
import type { ImageAssetRecord } from '../../../../utils/assetRepository';

export type RenderImagePreviewAsset = (
  assetId: string,
  alt: string,
  options?: { onAssetReady?: (asset: ImageAssetRecord) => void },
) => ReactNode;

function stopImagePreviewInput(event: PointerEvent<HTMLElement>) {
  event.stopPropagation();
}

function stopImagePreviewDoubleClick(event: MouseEvent<HTMLElement>) {
  event.preventDefault();
  event.stopPropagation();
}

function assetAspectRatio(asset?: Pick<ImageAssetRecord, 'width' | 'height'>) {
  const width = Number(asset?.width);
  const height = Number(asset?.height);
  if (!width || !height) {
    return undefined;
  }
  return {
    cssValue: `${width} / ${height}`,
    ratio: width / height,
  };
}

function imagePreviewAspectRatioCssValue(ratio?: string) {
  if (!ratio || ratio === 'auto') {
    return undefined;
  }
  if (ratio.includes(':')) {
    const [width = 1, height = 1] = ratio.split(':').map((part) => Number(part) || 1);
    return `${width} / ${height}`;
  }
  return undefined;
}

export function HiddenImagePreviewPlaceholder({
  node,
  assetIds,
  onOpen,
}: {
  node: CanvasNodeData;
  assetIds: string[];
  onOpen: (assetId: string, title: string) => void;
}) {
  const primaryAssetId = assetIds[0];
  const countLabel = assetIds.length > 1 ? `${assetIds.length} 张图片` : assetIds.length ? '1 张图片' : '无图片';

  return (
    <div
      className={`hidden-image-preview ${primaryAssetId ? 'is-zoomable' : ''}`.trim()}
      title={primaryAssetId ? '双击查看原图' : '缩略图已隐藏'}
      onDoubleClick={(event) => {
        if (!primaryAssetId) {
          return;
        }
        event.preventDefault();
        event.stopPropagation();
        onOpen(primaryAssetId, node.title);
      }}
    >
      <span className="hidden-image-preview__icon">
        <EyeOff size={18} />
      </span>
      <strong>缩略图已隐藏</strong>
      <span>{countLabel}</span>
      <small>{primaryAssetId ? '双击查看原图' : '保留节点和连线'}</small>
    </div>
  );
}

export function CollapsedImagePreviewCard({
  node,
  assetIds,
  sourceState,
  onOpen,
}: {
  node: CanvasNodeData;
  assetIds: string[];
  sourceState?: CanvasImagePreviewSourceState;
  onOpen: (assetId: string, title: string) => void;
}) {
  const primaryAssetId = assetIds[0];
  const countLabel = assetIds.length
    ? `${assetIds.length} 张图片`
    : sourceState?.isRunning
      ? `生成中 ${sourceState.completedCount}/${Math.max(1, sourceState.expectedCount)}`
      : '无图片';
  const stateLabel = sourceState?.hasError
    ? `${sourceState.failedCount || 1} 张失败`
    : primaryAssetId
      ? '双击查看原图'
      : '保留节点和连线';

  return (
    <div
      className={`collapsed-image-preview ${primaryAssetId ? 'is-zoomable' : ''}`.trim()}
      title={primaryAssetId ? '双击查看原图' : '图片预览已折叠'}
      onDoubleClick={(event) => {
        if (!primaryAssetId) {
          return;
        }
        event.preventDefault();
        event.stopPropagation();
        onOpen(primaryAssetId, node.title);
      }}
    >
      <span className="collapsed-image-preview__icon">
        <Grid2X2 size={18} />
      </span>
      <span className="collapsed-image-preview__copy">
        <strong>{node.title || '图片预览'}</strong>
        <span>{countLabel}</span>
        <small>{stateLabel}</small>
      </span>
    </div>
  );
}

export const ImagePreviewNodeStage = memo(function ImagePreviewNodeStage({
  node,
  inputPreviewAssetIds,
  inputPreviewSourceState,
  onOpen,
  onDownload,
  onRerunSource,
  onEdit,
  onSelectWorkflowStep,
  onAssetReady,
  renderAssetPreview,
}: {
  node: CanvasNodeData;
  inputPreviewAssetIds?: string[];
  inputPreviewSourceState?: CanvasImagePreviewSourceState;
  onOpen: (assetId: string, title: string) => void;
  onDownload: (assetId: string, title: string) => void;
  onRerunSource?: () => void;
  onEdit?: () => void;
  onSelectWorkflowStep?: (stepIndex: number) => void;
  onAssetReady?: (asset: ImageAssetRecord) => void;
  renderAssetPreview: RenderImagePreviewAsset;
}) {
  const assetIds = useMemo(
    () => effectiveImageAssetIdsForNode(node, inputPreviewAssetIds),
    [inputPreviewAssetIds, node],
  );
  const primaryAssetId = assetIds[0];
  const [primaryAsset, setPrimaryAsset] = useState<ImageAssetRecord | undefined>();

  useEffect(() => {
    let mounted = true;
    setPrimaryAsset(undefined);
    if (!primaryAssetId) {
      return () => {
        mounted = false;
      };
    }

    getCachedCanvasImageAsset(primaryAssetId)
      .then((asset) => {
        if (mounted) {
          setPrimaryAsset(asset);
        }
      })
      .catch(() => {
        if (mounted) {
          setPrimaryAsset(undefined);
        }
      });

    return () => {
      mounted = false;
    };
  }, [primaryAssetId]);

  const primaryDimensions = primaryAsset?.width && primaryAsset?.height
    ? `${primaryAsset.width} x ${primaryAsset.height}`
    : undefined;
  const isAutoGenerationPreview = node.type === 'image' &&
    Boolean(node.generationConfig) &&
    !assetIds.length &&
    (node.title.startsWith('图片预览') || Boolean(node.prompt?.startsWith('来源：')));
  const isVideoReferencePreview = node.workflowTemplate?.kind === 'video-reference' && node.workflowTemplate.stepIndex === 3;
  const useLocalPreviewState = isNodeRunning(node.status) || isNodeError(node.status) || isAutoGenerationPreview;
  const localPreviewSourceState: CanvasImagePreviewSourceState | undefined = inputPreviewSourceState ?? (
    useLocalPreviewState
      ? {
          sourceNodeId: node.id,
          sourceTitle: node.title,
          status: isAutoGenerationPreview && node.status === 'idle' ? 'running' : node.status,
          expectedCount: Math.max(1, node.generationConfig?.count ?? 0, assetIds.length),
          completedCount: assetIds.length,
          failedCount: isNodeError(node.status)
            ? Math.max(0, Math.max(1, node.generationConfig?.count ?? 0, assetIds.length) - assetIds.length)
            : 0,
          runningCount: isNodeRunning(node.status) || isAutoGenerationPreview ? 1 : 0,
          queuedCount: 0,
          isRunning: isNodeRunning(node.status) || isAutoGenerationPreview,
          hasError: isNodeError(node.status),
          aspectRatio: node.displayAspectRatio ?? node.generationConfig?.aspectRatio,
          error: node.error,
          failedMessages: node.error ? [node.error] : undefined,
        }
      : undefined
  );
  const expectedCount = Math.max(
    localPreviewSourceState?.expectedCount ?? 0,
    assetIds.length,
  );
  const failedCount = localPreviewSourceState?.failedCount ?? 0;
  const pendingCount = localPreviewSourceState?.isRunning
    ? Math.max(0, expectedCount - assetIds.length - failedCount)
    : 0;
  const visibleSlotCount = Math.max(1, assetIds.length + pendingCount + failedCount);
  const columnCount = Math.min(3, Math.max(1, visibleSlotCount));
  const rowCount = Math.max(1, Math.ceil(visibleSlotCount / columnCount));
  const primaryAssetRatio = assetAspectRatio(primaryAsset)?.cssValue;
  const previewAspectRatio = imagePreviewAspectRatioCssValue(localPreviewSourceState?.aspectRatio ?? node.displayAspectRatio) ??
    primaryAssetRatio;
  const galleryStyle = {
    '--image-preview-columns': String(columnCount),
    '--image-preview-rows': String(rowCount),
    ...(previewAspectRatio ? { '--image-preview-tile-aspect-ratio': previewAspectRatio } : {}),
  } as CSSProperties;
  const hasGenerationState = Boolean(localPreviewSourceState);
  const isGenerating = Boolean(localPreviewSourceState?.isRunning);
  const hasWorkflowError = Boolean(localPreviewSourceState?.hasError);
  const isFullBleedSingleAsset = Boolean(primaryAssetId) && visibleSlotCount === 1 && !pendingCount && !failedCount;
  const countLabel = assetIds.length ? `${assetIds.length} 张图片` : '等待图片输出';
  const progressLabel = hasGenerationState
    ? `${isGenerating ? '生成中' : hasWorkflowError ? '生成异常' : assetIds.length ? '已完成' : '等待生成'} ${assetIds.length}/${Math.max(1, expectedCount)}`
    : assetIds.length ? `${assetIds.length} 张` : '未连接';
  const footerLabel = assetIds.length
    ? [countLabel, primaryDimensions, isGenerating ? progressLabel : '双击查看真实分辨率'].filter(Boolean).join(' · ')
    : hasGenerationState
      ? `${progressLabel}${failedCount ? ` · ${failedCount} 张失败` : ''}`
      : '从生成节点右侧拖线到这里，预览会自动读取上游图片。';
  const stageClassName = [
    'node-preview-stage',
    'image-preview-node-stage',
    assetIds.length ? 'has-assets' : 'is-empty',
    visibleSlotCount > 1 ? 'is-gallery' : 'is-single',
    isFullBleedSingleAsset ? 'is-full-bleed' : '',
    isGenerating ? 'is-generating' : '',
    failedCount ? 'has-failures' : '',
  ].filter(Boolean).join(' ');
  const pendingSlots = Array.from({ length: pendingCount }, (_, index) => assetIds.length + index + 1);
  const failedSlots = Array.from({ length: failedCount }, (_, index) => assetIds.length + pendingCount + index + 1);
  const failedMessages = localPreviewSourceState?.failedMessages?.length
    ? localPreviewSourceState.failedMessages
    : localPreviewSourceState?.error
      ? [localPreviewSourceState.error]
      : node.error
        ? [node.error]
        : [];
  const footerTitle = failedMessages.length
    ? [footerLabel, ...failedMessages.slice(0, 5)].filter(Boolean).join('\n')
    : footerLabel;
  const workflowReviewTitle = isGenerating
    ? '正在生成结果'
    : hasWorkflowError && primaryAssetId
      ? '部分结果需要处理'
      : primaryAssetId
      ? '检查生成结果'
      : hasWorkflowError
        ? '生成没有完成'
        : '等待生成结果';
  const workflowSourceTitle = localPreviewSourceState?.sourceTitle || '第 2 步图片生成';
  const workflowReviewDetail = isGenerating
    ? `${workflowSourceTitle} 正在输出图片，完成后会自动出现在这里。`
    : hasWorkflowError && primaryAssetId
      ? `已保留 ${assetIds.length} 张成功结果，失败项可重试，或回到第 2 步调整输入。`
      : primaryAssetId
        ? '双击图片可查看原图，也可以回改输入、重跑、编辑或下载这一版。'
    : hasWorkflowError
      ? '生成失败或没有返回图片。查看错误后，可以回到第 2 步改输入再重试。'
    : onRerunSource && onSelectWorkflowStep
      ? '先检查第 2 步输入，确认提示词、参考图和模型无误后再运行生成。'
      : onRerunSource
        ? '确认第 2 步输入无误后，可在这里直接运行图片生成。'
        : '未找到上游生成节点。请检查第 2 步是否还连接到这里。';
  const workflowReviewMetaItems = [
    hasGenerationState ? { label: '来源', value: workflowSourceTitle } : undefined,
    hasGenerationState ? { label: '完成', value: `${assetIds.length}/${Math.max(1, expectedCount)}` } : undefined,
    isGenerating ? { label: '进行中', value: String(Math.max(1, localPreviewSourceState?.runningCount ?? pendingCount)) } : undefined,
    failedCount ? { label: '失败', value: String(failedCount) } : undefined,
  ].filter((item): item is { label: string; value: string } => Boolean(item));
  const workflowErrorSummary = failedMessages[0]?.trim();

  function renderWorkflowReviewPanel() {
    if (!isVideoReferencePreview) {
      return null;
    }
    const canRunSource = Boolean(onRerunSource) && !isGenerating;
    const canInspectSource = Boolean(onSelectWorkflowStep) && !isGenerating;

    return (
      <div
        className={[
          'image-preview-workflow-review',
          primaryAssetId ? 'has-result' : 'is-empty',
          isGenerating ? 'is-running' : '',
          hasWorkflowError ? 'has-error' : '',
        ].filter(Boolean).join(' ')}
        aria-live={isGenerating || hasWorkflowError ? 'polite' : undefined}
      >
        <div className="image-preview-workflow-review__copy">
          <strong>{workflowReviewTitle}</strong>
          <small>{workflowReviewDetail}</small>
          <span className="image-preview-workflow-review__status">{progressLabel}</span>
          {workflowReviewMetaItems.length ? (
            <span className="image-preview-workflow-review__meta" data-testid="image-preview-workflow-review-meta">
              {workflowReviewMetaItems.map((item) => (
                <span className="image-preview-workflow-review__meta-item" key={item.label}>
                  <em>{item.label}</em>
                  <b>{item.value}</b>
                </span>
              ))}
            </span>
          ) : null}
          {workflowErrorSummary ? (
            <span className="image-preview-workflow-review__error" data-testid="image-preview-workflow-review-error">
              <AlertTriangle size={13} />
              <span>{workflowErrorSummary}</span>
            </span>
          ) : null}
        </div>
        <div className="image-preview-workflow-review__actions" aria-label="视频链路结果操作">
          {primaryAssetId ? (
            <button
              className="image-preview-workflow-review__button image-preview-workflow-review__button--primary"
              type="button"
              onPointerDown={stopImagePreviewInput}
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                onOpen(primaryAssetId, node.title);
              }}
            >
              <Maximize2 size={14} />
              <span>打开检查</span>
            </button>
          ) : null}
          {onSelectWorkflowStep ? (
            <button
              className="image-preview-workflow-review__button"
              data-testid="image-preview-workflow-review-inspect-input"
              type="button"
              disabled={!canInspectSource}
              title={isGenerating ? '生成中，完成后再检查输入' : '回到第 2 步检查提示词、参考图和模型设置'}
              onPointerDown={stopImagePreviewInput}
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                if (!canInspectSource) {
                  return;
                }
                onSelectWorkflowStep(3);
              }}
            >
              <ArrowLeft size={14} />
              <span>{primaryAssetId ? '改输入' : '检查输入'}</span>
            </button>
          ) : null}
          {onRerunSource ? (
            <button
              className={[
                'image-preview-workflow-review__button',
                primaryAssetId ? '' : 'image-preview-workflow-review__button--primary',
              ].filter(Boolean).join(' ')}
              type="button"
              disabled={!canRunSource}
              title={isGenerating ? '生成中，完成后再重跑' : primaryAssetId ? '重新运行第 2 步图片生成' : hasWorkflowError ? '重试第 2 步图片生成' : '运行第 2 步图片生成'}
              onPointerDown={stopImagePreviewInput}
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                if (!canRunSource) {
                  return;
                }
                onRerunSource();
              }}
            >
              <RotateCcw size={14} />
              <span>{primaryAssetId ? '重跑生成' : hasWorkflowError ? '重试生成' : '运行生成'}</span>
            </button>
          ) : null}
          {primaryAssetId && onEdit ? (
            <button
              className="image-preview-workflow-review__button"
              type="button"
              onPointerDown={stopImagePreviewInput}
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                onEdit();
              }}
            >
              <WandSparkles size={14} />
              <span>编辑图片</span>
            </button>
          ) : null}
          {primaryAssetId ? (
            <button
              className="image-preview-workflow-review__button image-preview-workflow-review__button--icon"
              type="button"
              title="下载当前结果"
              aria-label="下载当前结果"
              onPointerDown={stopImagePreviewInput}
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                onDownload(primaryAssetId, node.title);
              }}
            >
              <Download size={14} />
            </button>
          ) : null}
        </div>
      </div>
    );
  }

  if (isImagePreviewCollapsed(node)) {
    return (
      <div className="node-preview-stage image-preview-node-stage is-collapsed-preview">
        <CollapsedImagePreviewCard
          node={node}
          assetIds={assetIds}
          sourceState={localPreviewSourceState}
          onOpen={onOpen}
        />
      </div>
    );
  }

  if (isImagePreviewHidden(node) && assetIds.length) {
    return (
      <div className="node-preview-stage image-preview-node-stage is-hidden-preview">
        <HiddenImagePreviewPlaceholder node={node} assetIds={assetIds} onOpen={onOpen} />
      </div>
    );
  }

  function renderAssetTile(assetId: string, index: number) {
    return (
      <button
        className="image-preview-node-tile"
        type="button"
        key={assetId}
        title={`双击查看第 ${index + 1} 张真实分辨率图片`}
        onPointerDown={stopImagePreviewInput}
        onDoubleClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          onOpen(assetId, `${node.title} ${index + 1}`);
        }}
      >
        {renderAssetPreview(assetId, `${node.title} ${index + 1}`)}
        <span className="image-preview-node-tile__index">{index + 1}</span>
      </button>
    );
  }

  function renderPendingTile(slot: number) {
    return (
      <div className="image-preview-node-tile image-preview-node-tile--pending" key={`pending-${slot}`} aria-label={`第 ${slot} 张生成中`}>
        <i className="image-preview-node-skeleton__shine" aria-hidden="true" />
        <div className="image-preview-node-skeleton__content">
          <Loader2 className="is-spinning" size={16} />
          <strong>上游生成中</strong>
          <span>{slot}/{Math.max(1, expectedCount)}</span>
        </div>
      </div>
    );
  }

  function renderFailedTile(slot: number, index: number) {
    const failureMessage = failedMessages[index] ?? failedMessages[0];
    const label = failureMessage
      ? `第 ${slot} 张生成失败：${failureMessage}`
      : `第 ${slot} 张生成失败`;
    return (
      <div
        className="image-preview-node-tile image-preview-node-tile--failed"
        key={`failed-${slot}`}
        aria-label={label}
        title={failureMessage}
      >
        <X size={18} />
        <strong>生成失败</strong>
        <span>{slot}/{Math.max(1, expectedCount)}</span>
        {failureMessage ? <small className="image-preview-node-tile__error">{failureMessage}</small> : null}
      </div>
    );
  }

  return (
    <div
      className={stageClassName}
      data-testid="image-preview-stage"
      data-canvas-surface="image-preview-stage"
      data-asset-count={assetIds.length}
      onDoubleClick={assetIds.length ? undefined : stopImagePreviewDoubleClick}
    >
      <div className="image-preview-node-stage__header">
        <span>
          <ImageIcon size={14} />
          预览输出
        </span>
        <strong>{progressLabel}</strong>
      </div>
      <div className="image-preview-node-stage__body">
        {visibleSlotCount > 1 || pendingCount || failedCount ? (
          <div className="image-preview-node-gallery" aria-label="上游生成图片预览" style={galleryStyle}>
            {assetIds.map(renderAssetTile)}
            {pendingSlots.map(renderPendingTile)}
            {failedSlots.map(renderFailedTile)}
          </div>
        ) : primaryAssetId ? (
          <div className="image-preview-node-single" style={galleryStyle}>
            {renderAssetPreview(primaryAssetId, node.title, { onAssetReady })}
          </div>
        ) : (
          <div className="image-preview-node-empty">
            {isGenerating ? <Loader2 className="is-spinning" size={28} /> : <ImageIcon size={28} />}
            <span>{isGenerating ? progressLabel : '等待生成节点图片输出'}</span>
            {isVideoReferencePreview ? (
              <small>运行第 2 步图片生成后，结果会自动同步到这里。</small>
            ) : null}
          </div>
        )}
      </div>
      {renderWorkflowReviewPanel()}
      <div className="image-preview-node-stage__footer">
        <span title={footerTitle}>{footerLabel}</span>
        {primaryAssetId ? (
          <button
            className="image-node-download"
            data-testid="image-preview-stage-download"
            type="button"
            title="下载当前第一张图片"
            onPointerDown={stopImagePreviewInput}
            onClick={(event) => {
              event.stopPropagation();
              onDownload(primaryAssetId, node.title);
            }}
          >
            <Download size={14} />
          </button>
        ) : null}
      </div>
    </div>
  );
});
