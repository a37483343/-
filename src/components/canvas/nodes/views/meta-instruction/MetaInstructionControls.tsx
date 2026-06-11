import { Clipboard, Images, Loader2, RefreshCcw, RulerDimensionLine, Send, Sparkles } from 'lucide-react';
import type { PointerEvent, ReactNode } from 'react';
import { isNodeRunning } from '../../../../../canvas/features/execution/nodeRunState';
import { aspectRatioCssValue } from '../../../../../canvas/render/canvasNodeGeometry';
import type { ImageGenerationSize } from '../../../../../services/llm';
import type {
  CanvasGenerationConfig,
  CanvasMetaInstructionBranch,
  CanvasNodeData,
  ImageProviderConfig,
} from '../../../../../types';
import { CanvasAssetPreview } from '../../image-preview/CanvasAssetPreview';
import {
  MetaInstructionBranchList,
  metaInstructionStatusLabel,
} from '../../meta-instruction/MetaInstructionOutput';
import { ImageModelPicker } from '../image/GeneratorModelPickers';
import type { ImageModelOption } from '../../shared/providerModelOptions';
import { CanvasSelectShell } from '../../../ui';

interface MetaInstructionImageSourceOption {
  key: string;
  label: string;
  provider: ImageProviderConfig;
}

interface MetaInstructionAspectRatioIcon {
  className: string;
  label: string;
}

interface MetaInstructionControlsProps {
  node: CanvasNodeData;
  imageConcurrency: number;
  imageSizeOptions: readonly ImageGenerationSize[];
  countOptions: readonly number[];
  fixedAspectRatios: readonly string[];
  imageSources: MetaInstructionImageSourceOption[];
  selectedImageProvider?: ImageProviderConfig;
  selectedImageModel: string;
  imageModelOptions: ImageModelOption[];
  imageModelMenuOpen: boolean;
  selectedAspectRatio: CanvasGenerationConfig['aspectRatio'];
  selectedAspectRatioIcon: MetaInstructionAspectRatioIcon;
  selectedImageSize: ImageGenerationSize;
  targetDimensionsLabel: string;
  compactDimensionsLabel: string;
  branchCount: number;
  branches: CanvasMetaInstructionBranch[];
  failedBranches: CanvasMetaInstructionBranch[];
  runningBranchCount: number;
  queuedBranchCount: number;
  modelInfo: string;
  canRun: boolean;
  runTitle: string;
  label: string;
  canCopyBranches: boolean;
  canRerunBranches: boolean;
  lightweight: boolean;
  onStopPointerDown: (event: PointerEvent<HTMLElement>) => void;
  onImageModelMenuOpenChange: (open: boolean) => void;
  onSelectImageModel: (option: ImageModelOption) => void;
  onSelectImageProvider: (provider: ImageProviderConfig) => void;
  onPatchImageSettings: (patch: {
    aspectRatio?: CanvasGenerationConfig['aspectRatio'];
    imageSize?: ImageGenerationSize;
    count?: number;
  }) => void;
  onRun: (event: React.MouseEvent<HTMLButtonElement>) => void;
  onCopyAllBranches: () => void;
  onCopyBranch: (branch: CanvasMetaInstructionBranch) => void;
  onRerunBranches: (branchIds: string[]) => void;
  onOpenImagePreview: (assetId: string, title: string) => void;
}

export function MetaInstructionControls({
  node,
  imageConcurrency,
  imageSizeOptions,
  countOptions,
  fixedAspectRatios,
  imageSources,
  selectedImageProvider,
  selectedImageModel,
  imageModelOptions,
  imageModelMenuOpen,
  selectedAspectRatio,
  selectedAspectRatioIcon,
  selectedImageSize,
  targetDimensionsLabel,
  compactDimensionsLabel,
  branchCount,
  branches,
  failedBranches,
  runningBranchCount,
  queuedBranchCount,
  modelInfo,
  canRun,
  runTitle,
  label,
  canCopyBranches,
  canRerunBranches,
  lightweight,
  onStopPointerDown,
  onImageModelMenuOpenChange,
  onSelectImageModel,
  onSelectImageProvider,
  onPatchImageSettings,
  onRun,
  onCopyAllBranches,
  onCopyBranch,
  onRerunBranches,
  onOpenImagePreview,
}: MetaInstructionControlsProps) {
  const running = isNodeRunning(node.status);
  const activeConcurrency = Math.min(imageConcurrency, Math.max(1, runningBranchCount || queuedBranchCount));

  return (
    <>
      <section className="meta-instruction-settings-panel">
        <header className="meta-instruction-panel-title">
          <strong>生成设置</strong>
        </header>
        <div className="meta-instruction-image-toolbar">
          <div className="meta-instruction-provider-column">
            <div className="meta-instruction-provider-tabs" role="tablist" aria-label="Image provider source">
              {imageSources.map((source) => {
                const selectedSource = selectedImageProvider?.id === source.provider.id;
                return (
                  <button
                    key={source.key}
                    type="button"
                    role="tab"
                    aria-selected={selectedSource}
                    className={selectedSource ? 'is-selected' : ''}
                    onPointerDown={onStopPointerDown}
                    onClick={(event) => {
                      event.stopPropagation();
                      onSelectImageProvider(source.provider);
                    }}
                  >
                    {source.label}
                  </button>
                );
              })}
            </div>
            <ImageModelPicker
              selectedModel={selectedImageModel}
              selectedProviderId={selectedImageProvider?.id}
              options={imageModelOptions}
              open={imageModelMenuOpen}
              onOpenChange={onImageModelMenuOpenChange}
              onSelect={onSelectImageModel}
              className="meta-instruction-image-model-picker"
            />
          </div>
          <div className="meta-instruction-parameter-column">
            <div className="meta-instruction-control-row">
              <CanvasSelectShell
                className="generator-select-shell meta-instruction-image-ratio"
                title={`图片比例 ${selectedAspectRatio}`}
                icon={<span className={selectedAspectRatioIcon.className} aria-hidden="true" />}
                displayValue={selectedAspectRatio}
                selectValue={selectedAspectRatio}
                ariaLabel="图片比例"
                onSelectPointerDown={onStopPointerDown}
                onValueChange={(value) => onPatchImageSettings({ aspectRatio: value as CanvasGenerationConfig['aspectRatio'] })}
                options={fixedAspectRatios.map((ratio) => ({ value: ratio, label: ratio }))}
              />
              <CanvasSelectShell
                className="generator-select-shell meta-instruction-image-size"
                title={`输出分辨率 ${selectedImageSize} · ${targetDimensionsLabel}`}
                icon={<RulerDimensionLine size={14} />}
                valueClassName="meta-instruction-size-copy"
                displayValue={(
                  <>
                    <span className="generator-select-value">{selectedImageSize}</span>
                    <small>{compactDimensionsLabel}</small>
                  </>
                )}
                selectValue={selectedImageSize}
                ariaLabel="图片分辨率"
                onSelectPointerDown={onStopPointerDown}
                onValueChange={(value) => onPatchImageSettings({ imageSize: value as ImageGenerationSize })}
                options={imageSizeOptions.map((size) => ({ value: size, label: size }))}
              />
              <CanvasSelectShell
                className="generator-select-shell meta-instruction-count"
                title="生成数量"
                icon={<Images size={14} />}
                displayValue={`${branchCount} 张`}
                selectValue={String(branchCount)}
                ariaLabel="生成数量"
                onSelectPointerDown={onStopPointerDown}
                onValueChange={(value) => onPatchImageSettings({ count: Number(value) })}
                options={countOptions.map((count) => ({ value: String(count), label: `${count} 张` }))}
              />
              <button
                className={`meta-instruction-run-button ${!canRun ? 'is-unavailable' : ''} ${running ? 'is-running' : ''}`}
                type="button"
                disabled={running}
                aria-disabled={!canRun}
                title={canRun ? `运行${label}` : runTitle}
                onPointerDown={onStopPointerDown}
                onClick={onRun}
              >
                {running ? <Loader2 className="is-spinning" size={18} /> : <Send size={18} />}
              </button>
            </div>
            <div className="meta-instruction-status-row" title={`队列 ${branchCount} 张 / 固定并发 ${imageConcurrency} / 真实出图尺寸 ${targetDimensionsLabel}`}>
              <span className="meta-instruction-status-item">
                <Images size={12} />
                队列 {branchCount} 张
              </span>
              <span className="meta-instruction-status-divider" aria-hidden="true" />
              <span className="meta-instruction-status-item">并发 {imageConcurrency}</span>
            </div>
          </div>
        </div>
      </section>

      {node.error ? <p className="free-node-error">{node.error}</p> : null}

      <section className={`meta-instruction-queue-panel ${branches.length ? '' : 'is-empty'}`} title={modelInfo}>
        {branches.length ? (
          <div className="meta-instruction-queue-note">
            <span>{activeConcurrency} 个并发中</span>
            <span>共 {branches.length} 张</span>
            <span>不额外预览</span>
            <strong>{metaInstructionStatusLabel(node.metaInstructionState?.status, node.status)}</strong>
            <div className="meta-instruction-state-actions">
              <button
                type="button"
                disabled={!canCopyBranches}
                title="复制全部提示词"
                onPointerDown={onStopPointerDown}
                onClick={(event) => {
                  event.stopPropagation();
                  onCopyAllBranches();
                }}
              >
                <Clipboard size={13} />
                <span>复制全部</span>
              </button>
              <button
                type="button"
                disabled={!canRerunBranches || !failedBranches.length}
                title={failedBranches.length ? '只重新生成失败的图片分支' : '当前没有失败分支'}
                onPointerDown={onStopPointerDown}
                onClick={(event) => {
                  event.stopPropagation();
                  onRerunBranches(failedBranches.map((branch) => branch.id));
                }}
              >
                <RefreshCcw size={13} />
                <span>重试失败</span>
              </button>
              <button
                type="button"
                disabled={!canRerunBranches}
                title="重新生成全部内部图片分支"
                onPointerDown={onStopPointerDown}
                onClick={(event) => {
                  event.stopPropagation();
                  onRerunBranches(branches.map((branch) => branch.id));
                }}
              >
                <RefreshCcw size={13} />
                <span>全部重生</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="meta-instruction-queue-empty">
            <div className="meta-instruction-queue-empty-copy">
              <Sparkles size={14} />
              <span>确认生成后，这里会按队列显示 {branchCount} 张图的状态。</span>
            </div>
            <div className="meta-instruction-queue-skeleton" aria-hidden="true">
              {Array.from({ length: Math.min(branchCount, 6) }, (_, index) => (
                <span key={`meta-queue-placeholder-${index}`} />
              ))}
            </div>
          </div>
        )}
        <MetaInstructionBranchList
          branches={branches}
          lightweight={lightweight}
          renderAssetPreview={(assetId, alt) => (
            <CanvasAssetPreview assetId={assetId} alt={alt} onOpen={onOpenImagePreview} />
          )}
          rerunDisabled={!canRerunBranches}
          onCopyBranch={onCopyBranch}
          onRerunBranch={(branchId) => onRerunBranches([branchId])}
          previewAspectRatio={aspectRatioCssValue(selectedAspectRatio)}
          targetDimensionsLabel={targetDimensionsLabel}
        />
      </section>
    </>
  );
}
