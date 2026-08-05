import { Loader2, Send } from 'lucide-react';
import { MAX_IMAGE_GENERATION_COUNT } from '../../../../canvas/imageGenerationLimits';
import { fixedAspectRatioFromDimensions } from '../../../../services/imageAspectRatios';
import type { CSSProperties, PointerEvent, ReactNode } from 'react';
import { memo, useCallback, useEffect, useState } from 'react';
import { isMetaInstructionNodeType } from '../../../../canvas/metaInstructionKinds';
import {
  assetAspectRatio,
  nodePreviewAspectRatio,
  sizeForDisplayAspectRatio,
} from '../../../../canvas/render/canvasNodeGeometry';
import {
  isImagePreviewCollapsed,
  isImagePreviewHidden,
  previewAssetIdsForNode,
} from '../../../../canvas/features/image-preview/imagePreviewState';
import { isNodeRunning } from '../../../../canvas/features/execution/nodeRunState';
import type { GenerationReviewSelection } from '../../../../canvas/features/generation-review/useGenerationReviewSelection';
import { getCanvasNodePluginView } from '../views';
import type {
  CanvasImagePreviewSourceState,
  CanvasNodeData,
} from '../../../../types';
import type { ImageAssetRecord } from '../../../../utils/assetRepository';
import { CanvasAssetPreview } from '../image-preview/CanvasAssetPreview';
import {
  CollapsedImagePreviewCard,
  HiddenImagePreviewPlaceholder,
  ImagePreviewNodeStage,
} from '../image-preview/ImagePreviewNodeStage';
import { ResultImagePreview } from '../image-preview/ResultImagePreview';
import { MetaInstructionOutputStage } from '../meta-instruction/MetaInstructionOutput';
import { InlineGenerationResultReview } from '../views/image/InlineGenerationResultReview';
import { videoModelDisplayLabel } from './providerModelOptions';

function stopNodeInput(event: PointerEvent<HTMLElement>) {
  event.stopPropagation();
}

function normalizeImageGenerationCount(count: number) {
  return Math.max(1, Math.min(MAX_IMAGE_GENERATION_COUNT, Math.round(count || 1)));
}

function estimatedGenerationProgress(elapsedMs: number) {
  const fastPhase = Math.min(62, (elapsedMs / 22_000) * 62);
  const slowPhase = elapsedMs <= 22_000 ? 0 : Math.min(30, ((elapsedMs - 22_000) / 80_000) * 30);
  return Math.min(96, fastPhase + slowPhase);
}

function generationProgressStage(progress: number) {
  if (progress < 32) {
    return '发送生成请求';
  }
  if (progress < 68) {
    return '等待模型返回';
  }
  if (progress < 92) {
    return '保存预览资源';
  }
  return '即将完成';
}

function formatElapsedSeconds(elapsedMs: number) {
  return `${Math.max(1, Math.round(elapsedMs / 1000))}s`;
}

function GenerationProgressOverlay({ count = 1 }: { count?: number }) {
  const [elapsedMs, setElapsedMs] = useState(0);
  const normalizedCount = normalizeImageGenerationCount(count);
  const batchCount = Math.ceil(normalizedCount / 2);
  const isBatch = normalizedCount > 4;

  useEffect(() => {
    const startedAt = performance.now();
    const timerId = window.setInterval(() => {
      setElapsedMs(performance.now() - startedAt);
    }, 1000);

    return () => window.clearInterval(timerId);
  }, []);

  const progress = Math.round(estimatedGenerationProgress(elapsedMs));
  const stage = generationProgressStage(progress);
  const progressStyle = {
    '--node-generation-progress': `${progress}%`,
  } as CSSProperties;

  return (
    <div className="node-generation-progress" aria-live="polite" style={progressStyle}>
      <div className="node-generation-progress__mark">
        <Loader2 className="is-spinning" size={20} />
      </div>
      <div className="node-generation-progress__copy">
        <strong>{isBatch ? `正在批量生成 ${normalizedCount} 张` : '正在生成图片'}</strong>
        <span>{stage}，已等待 {formatElapsedSeconds(elapsedMs)}</span>
      </div>
      <div
        className="node-generation-progress__bar"
        role="progressbar"
        aria-label="图片生成进行中"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress}
      >
        <span />
      </div>
      <div className="node-generation-progress__meta">
        <span>{normalizedCount} 张</span>
        <span>{isBatch ? `约 ${batchCount} 轮并发请求` : '完成后自动写入节点'}</span>
      </div>
    </div>
  );
}

interface NodePreviewStageProps {
  node: CanvasNodeData;
  meta: { label: string; icon: ReactNode };
  isResult: boolean;
  isGenerator: boolean;
  inputPreviewAssetIds?: string[];
  referenceAssetIds?: string[];
  inputPreviewSourceState?: CanvasImagePreviewSourceState;
  onOpenImagePreview: (assetId: string, title: string) => void;
  onDownloadImage: (assetId: string, title: string) => void;
  onRerunImagePreviewSource?: () => void;
  onEditImagePreview?: () => void;
  onSelectWorkflowStep?: (stepIndex: number) => void;
  resultReviewOpen?: boolean;
  resultReviewSelection?: GenerationReviewSelection;
  onResultReviewOpenChange?: (open: boolean) => void;
  onPatch: (id: string, patch: Partial<CanvasNodeData>) => void;
  selected: boolean;
  isDragging?: boolean;
  textEditorRef?: { current: HTMLTextAreaElement | null };
  metaInstructionImageConcurrency: number;
}

export const NodePreviewStage = memo(function NodePreviewStage({
  node,
  meta,
  isResult,
  isGenerator,
  inputPreviewAssetIds,
  referenceAssetIds,
  inputPreviewSourceState,
  onOpenImagePreview,
  onDownloadImage,
  onRerunImagePreviewSource,
  onEditImagePreview,
  onSelectWorkflowStep,
  resultReviewOpen = false,
  resultReviewSelection,
  onResultReviewOpenChange,
  onPatch,
  selected,
  isDragging,
  textEditorRef,
  metaInstructionImageConcurrency,
}: NodePreviewStageProps) {
  const ownPreviewAssetId = previewAssetIdsForNode(node)[0];
  const previewAssetId = ownPreviewAssetId ?? inputPreviewAssetIds?.[0];
  const [resolvedAssetRatio, setResolvedAssetRatio] = useState<{
    assetId?: string;
    value: NonNullable<ReturnType<typeof assetAspectRatio>>;
  }>();
  const currentAssetRatio = resolvedAssetRatio && resolvedAssetRatio.assetId === previewAssetId
    ? resolvedAssetRatio.value
    : undefined;
  const fallbackIcon = isGenerator ? <Send size={30} /> : meta.icon;
  const lightweightPreviewDrag = Boolean(
    isDragging && (
      node.type === 'image' ||
      node.type === 'result' ||
      (isGenerator && node.generationConfig?.mode === 'image')
    ),
  );
  const showGenerationProgress = isGenerator &&
    node.generationConfig?.mode === 'image' &&
    isNodeRunning(node.status) &&
    !lightweightPreviewDrag;
  const configuredPreviewAspectRatio = nodePreviewAspectRatio(node, isGenerator, isResult);
  const previewAspectRatio = configuredPreviewAspectRatio ?? currentAssetRatio?.cssValue;
  const generatorPreviewSize = isGenerator && node.generationConfig?.mode === 'image'
    ? sizeForDisplayAspectRatio(node.displayAspectRatio ?? node.generationConfig.aspectRatio)
    : undefined;
  const previewStyle = previewAspectRatio
    ? ({
      '--node-preview-aspect-ratio': previewAspectRatio,
      ...(generatorPreviewSize ? { '--node-preview-width': `${generatorPreviewSize.width}px` } : {}),
    } as CSSProperties)
    : undefined;
  const previewClassName = [
    'node-preview-stage',
    'node-preview-stage--empty',
    isGenerator ? 'node-preview-stage--generator' : '',
    showGenerationProgress ? 'node-preview-stage--progressing' : '',
    lightweightPreviewDrag ? 'is-lightweight-drag-preview' : '',
    node.type === 'image' || node.type === 'result' ? 'node-preview-stage--asset' : '',
    node.type === 'video' ? 'node-preview-stage--video' : '',
    node.type === 'audio' ? 'node-preview-stage--audio' : '',
    node.type === 'agent' ? 'node-preview-stage--agent' : '',
  ].filter(Boolean).join(' ');

  const handleAssetReady = useCallback((asset: ImageAssetRecord) => {
    const ratio = assetAspectRatio(asset);
    if (!ratio) {
      return;
    }
    const displayAspectRatio = fixedAspectRatioFromDimensions(asset);
    if (node.displayAspectRatio !== displayAspectRatio) {
      onPatch(node.id, { displayAspectRatio });
    }
    setResolvedAssetRatio((current) => (
      current?.assetId === previewAssetId && current?.value?.cssValue === ratio.cssValue
        ? current
        : { assetId: previewAssetId, value: ratio }
    ));
  }, [node.displayAspectRatio, node.id, onPatch, previewAssetId]);

  function renderImagePreviewNode() {
    return (
      <ImagePreviewNodeStage
        node={node}
        inputPreviewAssetIds={inputPreviewAssetIds}
        inputPreviewSourceState={inputPreviewSourceState}
        onOpen={onOpenImagePreview}
        onDownload={onDownloadImage}
        onRerunSource={onRerunImagePreviewSource}
        onEdit={onEditImagePreview}
        onSelectWorkflowStep={onSelectWorkflowStep}
        onAssetReady={handleAssetReady}
        renderAssetPreview={(assetId, alt, options) => (
          <CanvasAssetPreview
            assetId={assetId}
            alt={alt}
            onOpen={onOpenImagePreview}
            onAssetReady={options?.onAssetReady}
            preferRaster={false}
          />
        )}
      />
    );
  }

  function renderResultPreview() {
    const assetIds = previewAssetIdsForNode(node);
    if (isImagePreviewCollapsed(node)) {
      return (
        <div className="node-preview-stage node-preview-stage--image is-collapsed-preview" style={previewStyle}>
          <CollapsedImagePreviewCard node={node} assetIds={assetIds} onOpen={onOpenImagePreview} />
        </div>
      );
    }
    if (isImagePreviewHidden(node) && assetIds.length) {
      return (
        <div className="node-preview-stage node-preview-stage--image is-hidden-preview" style={previewStyle}>
          <HiddenImagePreviewPlaceholder node={node} assetIds={assetIds} onOpen={onOpenImagePreview} />
        </div>
      );
    }

    return (
      <div className="node-preview-stage node-preview-stage--image" style={previewStyle}>
        <ResultImagePreview
          node={node}
          onOpen={onOpenImagePreview}
          onDownload={onDownloadImage}
          onAssetReady={handleAssetReady}
          preferRaster={false}
        />
      </div>
    );
  }

  function renderGeneratorPreview() {
    if (!isGenerator || !previewAssetId) {
      return undefined;
    }

    const assetIds = previewAssetIdsForNode(node);
    const generatedPreviewClassName = [
      'node-preview-stage',
      'node-preview-stage--image',
      'node-preview-stage--generated',
      showGenerationProgress ? 'node-preview-stage--progressing' : 'is-full-bleed',
      lightweightPreviewDrag ? 'is-lightweight-drag-preview' : '',
    ].join(' ');
    if (isImagePreviewCollapsed(node)) {
      return (
        <div className={`node-preview-stage node-preview-stage--image node-preview-stage--generated is-collapsed-preview ${showGenerationProgress ? 'node-preview-stage--progressing' : ''}`} style={previewStyle}>
          <CollapsedImagePreviewCard node={node} assetIds={assetIds} onOpen={onOpenImagePreview} />
          {showGenerationProgress ? <GenerationProgressOverlay count={node.generationConfig?.count} /> : null}
        </div>
      );
    }
    if (isImagePreviewHidden(node)) {
      return (
        <div className={`node-preview-stage node-preview-stage--image node-preview-stage--generated is-hidden-preview ${showGenerationProgress ? 'node-preview-stage--progressing' : ''}`} style={previewStyle}>
          <HiddenImagePreviewPlaceholder node={node} assetIds={assetIds} onOpen={onOpenImagePreview} />
          {showGenerationProgress ? <GenerationProgressOverlay count={node.generationConfig?.count} /> : null}
        </div>
      );
    }

    const canReviewGeneratedImage = node.generationConfig?.mode === 'image' && Boolean(ownPreviewAssetId) &&
      Boolean(onResultReviewOpenChange && resultReviewSelection?.selectedItem);

    return (
      <div className={generatedPreviewClassName} style={previewStyle}>
        {canReviewGeneratedImage ? (
          <InlineGenerationResultReview
            node={node}
            selected={selected}
            isDragging={Boolean(isDragging)}
            open={resultReviewOpen}
            currentReferenceAssetIds={referenceAssetIds}
            reviewSelection={resultReviewSelection!}
            onOpenChange={onResultReviewOpenChange!}
            onOpenImagePreview={onOpenImagePreview}
            onAssetReady={handleAssetReady}
          />
        ) : (
          <CanvasAssetPreview
            assetId={previewAssetId}
            alt={node.title}
            onOpen={onOpenImagePreview}
            onAssetReady={handleAssetReady}
            preferRaster={false}
          />
        )}
        {showGenerationProgress ? <GenerationProgressOverlay count={node.generationConfig?.count} /> : null}
      </div>
    );
  }

  function renderMediaPreviewNode() {
    if (!previewAssetId) {
      return undefined;
    }

    return (
      <div className="node-preview-stage node-preview-stage--asset node-preview-stage--video" style={previewStyle}>
        <CanvasAssetPreview
          assetId={previewAssetId}
          alt={node.title}
          onAssetReady={handleAssetReady}
          preferRaster={false}
        />
        {renderVideoSummary(true)}
      </div>
    );
  }

  function renderVideoSummary(overlay = false) {
    if (node.type !== 'video') return null;
    const config = node.generationConfig?.mode === 'video' ? node.generationConfig : undefined;
    const duration = config?.video?.durationSeconds ?? config?.videoDurationSeconds ?? 5;
    const resolution = config?.video?.resolution ?? config?.videoResolution ?? '720p';
    const aspectRatio = config?.video?.aspectRatio ?? config?.videoAspectRatio ?? '16:9';
    const prompt = node.prompt?.trim() || '还没有提示词，连接文本节点或在参数面板中输入。';

    return (
      <div className={`video-node-preview-summary ${overlay ? 'is-overlay' : ''}`.trim()}>
        <div className="video-node-preview-summary__copy">
          <strong>{prompt}</strong>
          <span>{videoModelDisplayLabel(config?.model)}</span>
        </div>
        <div className="video-node-preview-summary__chips" aria-label="视频输出规格">
          <span>{duration} 秒</span>
          <span>{resolution}</span>
          <span>{aspectRatio === 'adaptive' ? '自适应' : aspectRatio}</span>
        </div>
        {!overlay ? (
          <small>{selected ? '参数面板已打开' : '点击节点设置参数'}</small>
        ) : null}
      </div>
    );
  }

  function renderEmptyPreview() {
    if (node.type === 'video') {
      return (
        <div className={previewClassName} style={previewStyle}>
          <span className="node-preview-stage__icon">{fallbackIcon}</span>
          {renderVideoSummary()}
        </div>
      );
    }
    const emptyLabel = isGenerator ? '生成预览区域' : meta.label;
    return (
      <div className={previewClassName} style={previewStyle}>
        <span className="node-preview-stage__icon">{fallbackIcon}</span>
        <span>{emptyLabel}</span>
        {showGenerationProgress ? <GenerationProgressOverlay count={node.generationConfig?.count} /> : null}
      </div>
    );
  }

  const nodePluginView = getCanvasNodePluginView(node.type);
  const customNodePreview = nodePluginView.view?.renderPreview?.({
    node,
    selected,
    previewStyle,
    isResult,
    isGenerator,
    previewAssetId,
    showGenerationProgress,
    textEditorRef,
    onPatch,
    onStopPointerDown: stopNodeInput,
    slots: {
      renderImagePreview: renderImagePreviewNode,
      renderResultPreview,
      renderGeneratorPreview,
      renderEmptyPreview,
    },
  });

  if (isMetaInstructionNodeType(node.type)) {
    return <MetaInstructionOutputStage imageConcurrency={metaInstructionImageConcurrency} node={node} />;
  }

  if (customNodePreview) {
    return customNodePreview;
  }

  if (node.type === 'video') {
    return renderMediaPreviewNode() ?? renderEmptyPreview();
  }

  return renderEmptyPreview();
});
