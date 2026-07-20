import {
  Camera,
  CheckCircle2,
  Images,
  Layers3,
  Loader2,
  Orbit,
  RotateCcw,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_MULTI_ANGLE_STATE,
  MULTI_ANGLE_CAMERA_PRESETS,
  MULTI_ANGLE_ORBIT_PRESETS,
  applyMultiAngleCameraPreset,
  buildMultiAnglePrompt,
  initialMultiAngleState,
  multiAngleCameraFromState,
  multiAngleOutputCount,
  type MultiAngleGenerationResult,
} from '../../../canvas/features/multi-angle';
import { providerReady, selectedProviderForNode } from '../../../canvas/features/image-refine';
import { previewAssetIdsForNode } from '../../../canvas/features/image-preview/imagePreviewState';
import { providerImageModels, imageModelDisplayLabel } from '../nodes/shared/providerModelOptions';
import { IMAGE_ASPECT_RATIO_OPTIONS, fixedAspectRatioFromDimensions } from '../../../services/imageAspectRatios';
import type { CanvasMultiAngleState, CanvasNodeData, ImageProviderConfig } from '../../../types';
import { getImageAsset, type ImageAssetRecord } from '../../../utils/assetRepository';
import { MultiAngleCameraStage } from './MultiAngleCameraStage';
import { MultiAngleParameterPanel } from './MultiAngleParameterPanel';

interface MultiAngleWorkspaceProps {
  node: CanvasNodeData;
  imageProviders: ImageProviderConfig[];
  activeImageProviderId?: string;
  onClose: () => void;
  onPatchNode: (
    id: string,
    patch: Partial<CanvasNodeData>,
    options?: { persist?: boolean; undo?: boolean },
  ) => void;
  onGenerate: (
    node: CanvasNodeData,
    settings: CanvasMultiAngleState,
    signal?: AbortSignal,
    onProgress?: (completed: number, total: number) => void,
  ) => Promise<MultiAngleGenerationResult>;
}

function createInitialSettings(
  node: CanvasNodeData,
  providers: ImageProviderConfig[],
  activeProviderId?: string,
) {
  const provider = selectedProviderForNode(node, providers, activeProviderId);
  const initial = initialMultiAngleState(node.multiAngleState);
  return {
    ...initial,
    providerId: node.multiAngleState?.providerId ?? provider?.id,
    model: node.multiAngleState?.model ?? node.generationConfig?.model ?? provider?.model,
    aspectRatio: node.multiAngleState?.aspectRatio ?? node.generationConfig?.aspectRatio ?? initial.aspectRatio,
    imageSize: node.multiAngleState?.imageSize ?? node.generationConfig?.imageSize ?? initial.imageSize,
  } satisfies CanvasMultiAngleState;
}

export function MultiAngleWorkspace({
  node,
  imageProviders,
  activeImageProviderId,
  onClose,
  onPatchNode,
  onGenerate,
}: MultiAngleWorkspaceProps) {
  const [settings, setSettings] = useState<CanvasMultiAngleState>(() => createInitialSettings(node, imageProviders, activeImageProviderId));
  const [sourceAsset, setSourceAsset] = useState<ImageAssetRecord>();
  const [assetLoading, setAssetLoading] = useState(true);
  const [assetError, setAssetError] = useState<string>();
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState<string>();
  const [runResult, setRunResult] = useState<MultiAngleGenerationResult>();
  const [completedCount, setCompletedCount] = useState(0);
  const abortControllerRef = useRef<AbortController | undefined>(undefined);
  const settingsRef = useRef(settings);

  const sourceAssetId = previewAssetIdsForNode(node)[0];

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    let cancelled = false;
    setAssetLoading(true);
    setAssetError(undefined);
    if (!sourceAssetId) {
      setAssetLoading(false);
      setAssetError('当前节点没有可用图片。');
      return undefined;
    }
    void getImageAsset(sourceAssetId)
      .then((asset) => {
        if (cancelled) return;
        if (!asset) throw new Error('图片资产不存在或已被清理。');
        setSourceAsset(asset);
        setAssetLoading(false);
        if (!node.multiAngleState && !node.generationConfig?.aspectRatio) {
          setSettings((current) => ({
            ...current,
            aspectRatio: fixedAspectRatioFromDimensions(asset),
          }));
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setAssetLoading(false);
          setAssetError(error instanceof Error ? error.message : '图片读取失败。');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [node.id, sourceAssetId]);

  const selectedProvider = imageProviders.find((provider) => provider.id === settings.providerId) ?? imageProviders[0];
  const modelOptions = selectedProvider ? providerImageModels(selectedProvider) : [];
  const camera = multiAngleCameraFromState(settings);
  const promptPreview = useMemo(() => buildMultiAnglePrompt(settings, camera), [camera, settings]);
  const outputCount = multiAngleOutputCount(settings);
  const disabledReason = assetError ??
    (!sourceAsset ? '正在读取源图片。' : undefined) ??
    (!providerReady(selectedProvider) ? '请先配置可用的图片 Provider、API Key 和模型。' : undefined) ??
    (!settings.model?.trim() ? '请选择图片模型。' : undefined);

  const patchSettings = useCallback((patch: Partial<CanvasMultiAngleState>) => {
    setSettings((current) => ({ ...current, ...patch }));
    setRunError(undefined);
    setRunResult(undefined);
    setCompletedCount(0);
  }, []);

  const persistAndClose = useCallback(() => {
    abortControllerRef.current?.abort();
    onPatchNode(node.id, { multiAngleState: settingsRef.current }, { undo: false });
    onClose();
  }, [node.id, onClose, onPatchNode]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        persistAndClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [persistAndClose]);

  const handleGenerate = useCallback(async () => {
    if (disabledReason || running) return;
    setRunning(true);
    setRunError(undefined);
    setRunResult(undefined);
    const controller = new AbortController();
    abortControllerRef.current = controller;
    onPatchNode(node.id, { multiAngleState: settings }, { undo: false });
    try {
      const result = await onGenerate(node, settings, controller.signal, (completed) => setCompletedCount(completed));
      setRunResult(result);
      if (!result.failedCount) {
        onClose();
      }
    } catch (error) {
      setRunError(error instanceof Error ? error.message : '多角度生成失败，请检查 Provider 后重试。');
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = undefined;
      }
      setRunning(false);
    }
  }, [disabledReason, node, onClose, onGenerate, onPatchNode, running, settings]);

  const resetCamera = () => patchSettings({
    presetId: DEFAULT_MULTI_ANGLE_STATE.presetId,
    yaw: DEFAULT_MULTI_ANGLE_STATE.yaw,
    pitch: DEFAULT_MULTI_ANGLE_STATE.pitch,
    distance: DEFAULT_MULTI_ANGLE_STATE.distance,
    fieldOfView: DEFAULT_MULTI_ANGLE_STATE.fieldOfView,
    roll: DEFAULT_MULTI_ANGLE_STATE.roll,
    lensStyle: DEFAULT_MULTI_ANGLE_STATE.lensStyle,
  });

  return (
    <div
      className="multi-angle-workspace"
      data-testid="multi-angle-workspace"
      data-canvas-surface="multi-angle-workspace"
      role="dialog"
      aria-modal="true"
      aria-labelledby="multi-angle-workspace-title"
      onPointerDown={(event) => event.stopPropagation()}
      onWheel={(event) => event.stopPropagation()}
    >
      <div className="multi-angle-workspace__chrome">
        <header className="multi-angle-workspace__header">
          <div className="multi-angle-title">
            <span><Camera size={17} /></span>
            <div>
              <strong id="multi-angle-workspace-title">多角度生成</strong>
              <small>{sourceAsset?.name ?? node.title}</small>
            </div>
            <em>CAMERA LAB</em>
          </div>
          <button className="multi-angle-icon-button" type="button" title={running ? '取消生成并关闭' : '关闭'} aria-label={running ? '取消多角度生成并关闭' : '关闭多角度生成'} onClick={persistAndClose}>
            <X size={18} />
          </button>
        </header>

        <div className="multi-angle-mode-strip">
          <div className="multi-angle-segmented" role="radiogroup" aria-label="生成模式">
            <button type="button" className={settings.mode === 'single' ? 'is-active' : ''} aria-pressed={settings.mode === 'single'} disabled={running} onClick={() => patchSettings({ mode: 'single' })}>
              <Orbit size={14} />单视角
            </button>
            <button type="button" className={settings.mode === 'orbit' ? 'is-active' : ''} aria-pressed={settings.mode === 'orbit'} disabled={running} onClick={() => patchSettings({ mode: 'orbit' })}>
              <Layers3 size={14} />角度组
            </button>
          </div>

          {settings.mode === 'single' ? (
            <div className="multi-angle-preset-list" aria-label="相机视角预设">
              {MULTI_ANGLE_CAMERA_PRESETS.map((preset) => (
                <button key={preset.id} type="button" className={settings.presetId === preset.id ? 'is-active' : ''} aria-pressed={settings.presetId === preset.id} disabled={running} onClick={() => setSettings((current) => applyMultiAngleCameraPreset(current, preset.id))}>
                  {preset.shortLabel}
                </button>
              ))}
            </div>
          ) : (
            <div className="multi-angle-orbit-list" aria-label="批量角度组">
              {MULTI_ANGLE_ORBIT_PRESETS.map((preset) => (
                <button key={preset.id} type="button" className={settings.orbitPreset === preset.id ? 'is-active' : ''} aria-pressed={settings.orbitPreset === preset.id} disabled={running} onClick={() => patchSettings({ orbitPreset: preset.id })}>
                  <strong>{preset.label}</strong><small>{preset.detail}</small>
                </button>
              ))}
            </div>
          )}
        </div>

        <main className="multi-angle-workspace__body">
          <MultiAngleCameraStage
            imageUrl={sourceAsset?.dataUrl}
            imageAlt={`${node.title} 原图参考`}
            settings={settings}
            loading={assetLoading}
            disabled={running}
            error={assetError}
            onChange={patchSettings}
          />
          <MultiAngleParameterPanel settings={settings} disabled={running} onChange={patchSettings} />
        </main>

        <section className="multi-angle-prompt-area" aria-label="生成提示词">
          <label className="multi-angle-prompt-panel multi-angle-prompt-panel--automatic">
            <span><Sparkles size={14} />自动镜头提示词<small>{settings.mode === 'orbit' ? '批量时逐角度替换环绕参数' : '随相机参数实时更新'}</small></span>
            <textarea value={promptPreview} rows={4} readOnly aria-label="自动生成的镜头提示词" />
          </label>
          <label className="multi-angle-prompt-panel">
            <span>补充提示词<small>不会覆盖相机参数</small></span>
            <textarea
              value={settings.supplementalPrompt}
              rows={4}
              maxLength={2000}
              disabled={running}
              placeholder="补充主体、材质或背景要求…"
              onChange={(event) => patchSettings({ supplementalPrompt: event.currentTarget.value })}
              onKeyDown={(event) => {
                if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
                  event.preventDefault();
                  void handleGenerate();
                }
              }}
            />
          </label>
        </section>

        <div className="multi-angle-run-feedback" aria-live="polite">
          {runError ? <span className="is-error">{runError}</span> : null}
          {runResult?.failedCount ? <span className="is-warning">已完成 {runResult.successCount}/{runResult.total}，失败项保留在画布中，可修正后重试。</span> : null}
          {!runError && !runResult && disabledReason && !assetLoading ? <span>{disabledReason}</span> : null}
        </div>

        <footer className="multi-angle-workspace__footer">
          <button className="multi-angle-reset" type="button" disabled={running} onClick={resetCamera}><RotateCcw size={14} />重置相机</button>
          <div className="multi-angle-output-summary"><Images size={14} /><strong>{outputCount}</strong> 张输出</div>
          <div className="multi-angle-output-controls">
            <select value={selectedProvider?.id ?? ''} disabled={running || !imageProviders.length} aria-label="图片 Provider" onChange={(event) => {
              const provider = imageProviders.find((candidate) => candidate.id === event.currentTarget.value);
              patchSettings({ providerId: provider?.id, model: provider ? providerImageModels(provider)[0] ?? provider.model : undefined });
            }}>
              {imageProviders.map((provider) => <option key={provider.id} value={provider.id}>{provider.label}</option>)}
            </select>
            <select value={settings.model ?? ''} disabled={running || !modelOptions.length} aria-label="图片模型" onChange={(event) => patchSettings({ model: event.currentTarget.value })}>
              {modelOptions.map((model) => <option key={model} value={model}>{imageModelDisplayLabel(model)} / {model}</option>)}
            </select>
            <select value={settings.aspectRatio} disabled={running} aria-label="输出比例" onChange={(event) => patchSettings({ aspectRatio: event.currentTarget.value as CanvasMultiAngleState['aspectRatio'] })}>
              {IMAGE_ASPECT_RATIO_OPTIONS.map((ratio) => <option key={ratio} value={ratio}>{ratio === 'auto' ? '原图比例' : ratio}</option>)}
            </select>
            <select value={settings.imageSize} disabled={running} aria-label="输出清晰度" onChange={(event) => patchSettings({ imageSize: event.currentTarget.value as CanvasMultiAngleState['imageSize'] })}>
              <option value="1K">1K</option><option value="2K">2K</option><option value="4K">4K</option>
            </select>
            {settings.mode === 'single' ? (
              <div className="multi-angle-count-options" role="radiogroup" aria-label="同角度变体数量">
                {([1, 2, 4, 8] as const).map((count) => <button key={count} type="button" className={settings.variantCount === count ? 'is-active' : ''} aria-pressed={settings.variantCount === count} disabled={running} onClick={() => patchSettings({ variantCount: count })}>{count}</button>)}
              </div>
            ) : null}
          </div>
          <button className="multi-angle-generate" type="button" disabled={Boolean(disabledReason) || running} title={disabledReason ?? `生成 ${outputCount} 张图片`} onClick={() => void handleGenerate()}>
            {running ? <Loader2 className="is-spinning" size={17} /> : runResult?.successCount ? <CheckCircle2 size={17} /> : <Send size={17} />}
            {running ? `生成中 ${completedCount}/${outputCount}` : `生成 ${outputCount} 张`}
          </button>
        </footer>
      </div>
    </div>
  );
}
