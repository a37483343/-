import { Check, History, Image as ImageIcon, Loader2, Move, PanelRight, RotateCcw } from 'lucide-react';
import type { CSSProperties, PointerEvent, ReactNode, RefObject } from 'react';
import {
  imageLayerTransformCss,
  stageImageSource,
} from '../../../canvas/features/image-refine';
import type { CanvasImageEditLayer } from '../../../types';
import type { ImageAssetRecord } from '../../../utils/assetRepository';
import { ImageEditStageToolbar } from './ImageEditStageToolbar';
import { ImageMaskOverlay, type ImageMaskTool } from './ImageMaskOverlay';

interface ImageEditStageViewProps {
  stageViewportRef: RefObject<HTMLDivElement | null>;
  stageRef: RefObject<HTMLElement | null>;
  stageStyle: CSSProperties;
  assetError?: string;
  maskMode: boolean;
  maskStatusLabel: string;
  currentModeLabel: string;
  nativeMaskHint: boolean;
  visibleLayerCount: number;
  activeProviderReady: boolean;
  providerLabel?: string;
  maskVisible: boolean;
  maskHasPaint: boolean;
  compareEnabled: boolean;
  compareReady: boolean;
  showCompare: boolean;
  activeLayer?: CanvasImageEditLayer;
  activeLayerLocked: boolean;
  activeTransformSummary: string;
  uploading: boolean;
  transformControls: ReactNode;
  compareBeforeAsset?: ImageAssetRecord;
  compareAfterAsset?: ImageAssetRecord;
  compareAfterLayer?: CanvasImageEditLayer;
  revisionCompareActive: boolean;
  compareValue: number;
  layerAssets: Array<{ layer: CanvasImageEditLayer; asset: ImageAssetRecord }>;
  resultAssets: ImageAssetRecord[];
  outputAssetId?: string;
  maskCanvasWidth: number;
  maskCanvasHeight: number;
  maskTool: ImageMaskTool;
  brushSize: number;
  maskResetKey: number;
  maskSeedDataUrl?: string;
  onToggleMaskVisible: () => void;
  onSaveMaskSnapshot: () => void;
  onInvertMask: () => void;
  onToggleCompare: () => void;
  onResetActiveLayerTransform: () => void;
  onStagePointerDown: (event: PointerEvent<HTMLElement>) => void;
  onStagePointerMove: (event: PointerEvent<HTMLElement>) => void;
  onStagePointerEnd: (event: PointerEvent<HTMLElement>) => void;
  onCompareValueChange: (value: number) => void;
  onMaskChange: (
    dataUrl: string | undefined,
    hasPaint: boolean,
    size: { width: number; height: number },
  ) => void;
  onSelectResultAssetLayer: (assetId: string) => void;
  onSetResultAssetAsOutput: (assetId: string, name: string) => void;
}

export function ImageEditStageView({
  stageViewportRef,
  stageRef,
  stageStyle,
  assetError,
  maskMode,
  maskStatusLabel,
  currentModeLabel,
  nativeMaskHint,
  visibleLayerCount,
  activeProviderReady,
  providerLabel,
  maskVisible,
  maskHasPaint,
  compareEnabled,
  compareReady,
  showCompare,
  activeLayer,
  activeLayerLocked,
  activeTransformSummary,
  uploading,
  transformControls,
  compareBeforeAsset,
  compareAfterAsset,
  compareAfterLayer,
  revisionCompareActive,
  compareValue,
  layerAssets,
  resultAssets,
  outputAssetId,
  maskCanvasWidth,
  maskCanvasHeight,
  maskTool,
  brushSize,
  maskResetKey,
  maskSeedDataUrl,
  onToggleMaskVisible,
  onSaveMaskSnapshot,
  onInvertMask,
  onToggleCompare,
  onResetActiveLayerTransform,
  onStagePointerDown,
  onStagePointerMove,
  onStagePointerEnd,
  onCompareValueChange,
  onMaskChange,
  onSelectResultAssetLayer,
  onSetResultAssetAsOutput,
}: ImageEditStageViewProps) {
  const hasCompareAssets = showCompare && compareBeforeAsset && compareAfterAsset;

  return (
    <main className="image-edit-stage-shell">
      <ImageEditStageToolbar
        maskMode={maskMode}
        maskStatusLabel={maskStatusLabel}
        currentModeLabel={currentModeLabel}
        nativeMaskHint={nativeMaskHint}
        visibleLayerCount={visibleLayerCount}
        activeProviderReady={activeProviderReady}
        providerLabel={providerLabel}
        maskVisible={maskVisible}
        maskHasPaint={maskHasPaint}
        compareEnabled={compareEnabled}
        compareReady={compareReady}
        hasActiveLayer={Boolean(activeLayer)}
        activeLayerLocked={activeLayerLocked}
        uploading={uploading}
        onToggleMaskVisible={onToggleMaskVisible}
        onSaveMaskSnapshot={onSaveMaskSnapshot}
        onInvertMask={onInvertMask}
        onToggleCompare={onToggleCompare}
        onResetActiveLayerTransform={onResetActiveLayerTransform}
      />

      <dl className="image-edit-compact-transform-panel" aria-label="图层变换">
        <div className="image-edit-transform-panel">
          <dt>图层变换</dt>
          <dd>{transformControls}</dd>
        </div>
      </dl>

      <div ref={stageViewportRef} className="image-edit-stage-viewport">
        <section
          ref={stageRef}
          className={`image-edit-stage ${maskMode ? 'is-mask-mode' : ''} ${hasCompareAssets ? 'is-compare-mode' : ''} ${activeLayerLocked ? 'is-transform-locked' : 'is-transformable'}`.trim()}
          style={stageStyle}
          onPointerDown={onStagePointerDown}
          onPointerMove={onStagePointerMove}
          onPointerUp={onStagePointerEnd}
          onPointerCancel={onStagePointerEnd}
        >
          {assetError ? (
            <div className="image-edit-stage-empty">
              <ImageIcon size={28} />
              <strong>{assetError}</strong>
            </div>
          ) : hasCompareAssets ? (
            <>
              <img
                className="image-edit-stage-layer image-edit-compare-before"
                src={stageImageSource(compareBeforeAsset)}
                alt=""
              />
              <div className="image-edit-compare-after" style={{ clipPath: `inset(0 ${100 - compareValue}% 0 0)` }}>
                <img
                  className="image-edit-stage-layer"
                  src={stageImageSource(compareAfterAsset)}
                  alt=""
                  style={{
                    opacity: compareAfterLayer?.opacity ?? 1,
                    transform: imageLayerTransformCss(compareAfterLayer?.transform),
                    mixBlendMode: compareAfterLayer?.blendMode ?? 'normal',
                  }}
                />
              </div>
              <div className="image-edit-compare-divider" style={{ left: `${compareValue}%` }}>
                <span />
              </div>
              <input
                className="image-edit-compare-slider"
                type="range"
                min={0}
                max={100}
                value={compareValue}
                aria-label="前后对比位置"
                onPointerDown={(event) => event.stopPropagation()}
                onChange={(event) => onCompareValueChange(Number(event.target.value))}
              />
              <div
                className="image-edit-selection-box image-edit-transform-box"
                aria-hidden="true"
                style={{ transform: imageLayerTransformCss(compareAfterLayer?.transform) }}
              >
                <span />
                <span />
                <span />
                <span />
              </div>
              <div className="image-edit-stage-badge">
                <PanelRight size={13} />
                {revisionCompareActive ? '版本对比' : '前后对比'} {compareValue}%
              </div>
            </>
          ) : layerAssets.length ? (
            <>
              {layerAssets.map(({ layer, asset }) => (
                layer.visible ? (
                  <img
                    key={layer.id}
                    className={`image-edit-stage-layer ${layer.id === activeLayer?.id ? 'is-active-layer' : ''}`.trim()}
                    src={stageImageSource(asset)}
                    alt=""
                    style={{
                      opacity: layer.opacity,
                      transform: imageLayerTransformCss(layer.transform),
                      mixBlendMode: layer.blendMode ?? 'normal',
                    }}
                  />
                ) : null
              ))}
              <ImageMaskOverlay
                enabled={maskMode}
                visible={maskVisible}
                width={maskCanvasWidth}
                height={maskCanvasHeight}
                tool={maskTool}
                brushSize={brushSize}
                resetKey={maskResetKey}
                initialDataUrl={maskSeedDataUrl}
                onMaskChange={onMaskChange}
              />
              {activeLayer && !maskMode ? (
                <div
                  className="image-edit-selection-box image-edit-transform-box"
                  aria-hidden="true"
                  style={{ transform: imageLayerTransformCss(activeLayer.transform) }}
                >
                  <span />
                  <span />
                  <span />
                  <span />
                </div>
              ) : null}
              <div className="image-edit-stage-badge">
                {maskMode
                  ? <RotateCcw size={13} />
                  : <Move size={13} />}
                {maskMode
                  ? maskStatusLabel
                  : activeLayerLocked
                    ? '锁定图层'
                    : `变换 ${activeTransformSummary}`}
              </div>
            </>
          ) : (
            <div className="image-edit-stage-empty">
              <Loader2 className="is-spinning" size={28} />
              <strong>正在加载图片图层</strong>
            </div>
          )}
        </section>
      </div>

      {resultAssets.length ? (
        <div className="image-edit-history-strip" aria-label="精修结果历史">
          <span><History size={14} /> 最近结果</span>
          {resultAssets.slice(-6).reverse().map((asset) => (
            <div className="image-edit-history-item" key={asset.id}>
              <button
                type="button"
                className={`image-edit-history-thumb ${asset.id === activeLayer?.assetId ? 'is-active' : ''}`.trim()}
                title={asset.name}
                onClick={() => onSelectResultAssetLayer(asset.id)}
              >
                <img src={asset.thumbnailDataUrl ?? asset.previewDataUrl ?? asset.dataUrl} alt="" />
              </button>
              <button
                className="image-edit-history-output"
                type="button"
                title="设为节点输出"
                disabled={outputAssetId === asset.id}
                onClick={() => onSetResultAssetAsOutput(asset.id, asset.name)}
              >
                <Check size={12} />
              </button>
            </div>
          ))}
        </div>
      ) : null}
    </main>
  );
}
