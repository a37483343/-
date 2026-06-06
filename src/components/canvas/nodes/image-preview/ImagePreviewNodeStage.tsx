import { Download, EyeOff, Grid2X2, Image as ImageIcon, Loader2, X } from 'lucide-react';
import type { CSSProperties, MouseEvent, PointerEvent, ReactNode } from 'react';
import { memo, useEffect, useMemo, useState } from 'react';
import {
  isImagePreviewCollapsed,
  isImagePreviewHidden,
  previewAssetIdsForNode,
} from '../../../../canvas/features/image-preview/imagePreviewState';
import { isNodeError, isNodeRunning } from '../../../../canvas/features/execution/nodeRunState';
import { uniqueAssetIds } from '../../../../canvas/features/assets/nodeAssetIds';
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
  onAssetReady,
  renderAssetPreview,
}: {
  node: CanvasNodeData;
  inputPreviewAssetIds?: string[];
  inputPreviewSourceState?: CanvasImagePreviewSourceState;
  onOpen: (assetId: string, title: string) => void;
  onDownload: (assetId: string, title: string) => void;
  onAssetReady?: (asset: ImageAssetRecord) => void;
  renderAssetPreview: RenderImagePreviewAsset;
}) {
  const assetIds = useMemo(
    () => uniqueAssetIds([...(inputPreviewAssetIds ?? []), ...previewAssetIdsForNode(node)]),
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
  const previewAspectRatio = imagePreviewAspectRatioCssValue(localPreviewSourceState?.aspectRatio ?? node.displayAspectRatio) ?? primaryAssetRatio;
  const galleryStyle = {
    '--image-preview-columns': String(columnCount),
    '--image-preview-rows': String(rowCount),
    ...(previewAspectRatio ? { '--image-preview-tile-aspect-ratio': previewAspectRatio } : {}),
  } as CSSProperties;
  const hasGenerationState = Boolean(localPreviewSourceState);
  const isGenerating = Boolean(localPreviewSourceState?.isRunning);
  const isFullBleedSingleAsset = Boolean(primaryAssetId) && visibleSlotCount === 1 && !pendingCount && !failedCount;
  const countLabel = assetIds.length ? `${assetIds.length} 张图片` : '等待图片输出';
  const progressLabel = hasGenerationState
    ? `${isGenerating ? '生成中' : localPreviewSourceState?.hasError ? '生成异常' : assetIds.length ? '已完成' : '等待生成'} ${assetIds.length}/${Math.max(1, expectedCount)}`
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
          renderAssetPreview(primaryAssetId, node.title, { onAssetReady })
        ) : (
          <div className="image-preview-node-empty">
            {isGenerating ? <Loader2 className="is-spinning" size={28} /> : <ImageIcon size={28} />}
            <span>{isGenerating ? progressLabel : '等待生成节点图片输出'}</span>
          </div>
        )}
      </div>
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
