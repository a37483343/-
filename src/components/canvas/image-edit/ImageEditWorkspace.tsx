import { Maximize2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  buildImageRefineRunResult,
  canonicalImageEditModel,
  cloneImageEditState,
  createImageEditHistory,
  createImageRefineLayer,
  dataUrlMimeType,
  fitStageToViewport,
  getImageEditProviderCapabilities,
  imageAssetDisplaySize,
  imageLayerTransformSummary,
  imageRefineLayerAssetIds,
  imageRefineWorkflowAssetIds,
  initialImageRefineStateForNode,
  normalizeImageLayerTransform,
  prepareImageRefineRunGeneration,
  providerReady,
  pushImageEditHistory,
  rangeProgressStyle,
  redoImageEditHistory,
  saveImageRefineRunAssets,
  selectedProviderForNode,
  undoImageEditHistory,
  uniqueImageRefineStrings as uniqueStrings,
} from '../../../canvas/features/image-refine';
import { generateImage } from '../../../services/imageGeneration';
import { resolveImageGenerationDimensions } from '../../../services/imageDimensions';
import type { GenerateImageInput, ImageGenerationSize } from '../../../services/llm';
import { cacheCanvasImageAsset, getCachedCanvasImageAsset } from '../../../stores/canvasAssetStore';
import { createWorkflowId } from '../../../store/workflowStore';
import { useToastStore } from '../../../store/toastStore';
import type {
  CanvasGenerationConfig,
  CanvasImageEditLayer,
  CanvasImageEditState,
  CanvasNodeData,
  ImageProviderConfig,
} from '../../../types';
import {
  createAssetId,
  ensureImageAssetPreview,
  fileToDataUrl,
  readImageDimensions,
  saveImageAsset,
  type ImageAssetRecord,
} from '../../../utils/assetRepository';
import { ImageEditPromptBar } from './ImageEditPromptBar';
import { ImageLayerPanel } from './ImageLayerPanel';
import { ImageEditPropertyPanel } from './ImageEditPropertyPanel';
import { ImageEditStageView } from './ImageEditStageView';
import { ImageEditWorkspaceHeader } from './ImageEditWorkspaceHeader';
import { useImageEditAssetResolver } from './useImageEditAssetResolver';
import { useImageEditExportController } from './useImageEditExportController';
import { useImageEditKeyboardShortcuts } from './useImageEditKeyboardShortcuts';
import { useImageEditLayerController } from './useImageEditLayerController';
import { useImageEditMaskController } from './useImageEditMaskController';
import { useImageEditRevisionController, type ImageEditRevisionCompareState } from './useImageEditRevisionController';
import { useImageEditStageViewportSize } from './useImageEditStageViewportSize';

interface ImageEditWorkspaceProps {
  node: CanvasNodeData;
  imageProviders: ImageProviderConfig[];
  activeImageProviderId?: string;
  onClose: () => void;
  onPatchNode: (id: string, patch: Partial<CanvasNodeData>, options?: { persist?: boolean; undo?: boolean }) => void;
}

function createLayerName(index: number, assetId: string, node: CanvasNodeData) {
  if (index === 0) {
    return node.title?.trim() ? '当前图片图层' : '原始图层';
  }
  return assetId === node.assetId ? '当前图片图层' : `输出图层 ${index + 1}`;
}

function createLayer(assetId: string, name: string, locked = false): CanvasImageEditLayer {
  return createImageRefineLayer(assetId, name, locked, createWorkflowId);
}

function initialEditStateForNode(node: CanvasNodeData): CanvasImageEditState {
  return initialImageRefineStateForNode(node, createWorkflowId);
}

function promptForEditMode(prompt: string, editMode: NonNullable<GenerateImageInput['editMode']>) {
  if (editMode === 'whole') {
    return prompt;
  }

  return [
    prompt,
    '',
    '只修改蒙版标出的局部区域，尽量保持未选中区域的构图、人物、背景和画风不变。',
  ].join('\n');
}

function editModeLabel(editMode: NonNullable<GenerateImageInput['editMode']>) {
  if (editMode === 'region') {
    return '局部框选';
  }
  if (editMode === 'brush') {
    return '画笔蒙版';
  }
  return '整图精修';
}

function assetDimensionLabel(asset?: ImageAssetRecord) {
  if (!asset?.width || !asset.height) {
    return '未知尺寸';
  }
  return `${asset.width} × ${asset.height}`;
}

function compactDateLabel(value?: string) {
  const date = value ? new Date(value) : new Date();
  if (Number.isNaN(date.getTime())) {
    return '未记录时间';
  }
  return new Intl.DateTimeFormat('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function ImageEditWorkspace({
  node,
  imageProviders,
  activeImageProviderId,
  onClose,
  onPatchNode,
}: ImageEditWorkspaceProps) {
  const pushToast = useToastStore((state) => state.pushToast);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const stageRef = useRef<HTMLElement | null>(null);
  const stageViewportRef = useRef<HTMLDivElement | null>(null);
  const editStateRef = useRef<CanvasImageEditState | null>(null);
  const stageViewportSize = useImageEditStageViewportSize(stageViewportRef);
  const [editState, setEditState] = useState<CanvasImageEditState>(() => initialEditStateForNode(node));
  const [editHistory, setEditHistory] = useState(() => createImageEditHistory());
  const [assetById, setAssetById] = useState<Map<string, ImageAssetRecord>>(() => new Map());
  const [assetError, setAssetError] = useState<string>();
  const [running, setRunning] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [prompt, setPrompt] = useState(() => (
    node.prompt?.trim() || '给当前图片做精修，保留原来的构图、主体和整体风格。'
  ));
  const initialProvider = selectedProviderForNode(node, imageProviders, activeImageProviderId);
  const [selectedProviderId, setSelectedProviderId] = useState(initialProvider?.id);
  const [selectedModel, setSelectedModel] = useState(() => (
    canonicalImageEditModel(initialProvider, node.generationConfig?.model || initialProvider?.model, node.generationConfig?.imageSize)
  ));
  const [aspectRatio, setAspectRatio] = useState<CanvasGenerationConfig['aspectRatio']>(
    node.generationConfig?.aspectRatio ?? '4:3',
  );
  const [imageSize, setImageSize] = useState<ImageGenerationSize>(node.generationConfig?.imageSize ?? '2K');
  const [editMode, setEditMode] = useState<NonNullable<GenerateImageInput['editMode']>>('whole');
  const [compareEnabled, setCompareEnabled] = useState(false);
  const [compareValue, setCompareValue] = useState(50);
  const [revisionCompare, setRevisionCompare] = useState<ImageEditRevisionCompareState>();

  useEffect(() => {
    editStateRef.current = editState;
  }, [editState]);

  const applyEditState = useCallback((nextState: CanvasImageEditState) => {
    const snapshot = cloneImageEditState(nextState);
    setEditState(snapshot);
    onPatchNode(node.id, { imageEditState: snapshot }, { undo: false });
  }, [node.id, onPatchNode]);

  const setDraftEditState = useCallback((nextState: CanvasImageEditState) => {
    editStateRef.current = nextState;
    applyEditState(nextState);
  }, [applyEditState]);

  const commitEditState = useCallback((nextState: CanvasImageEditState, options?: { recordHistory?: boolean }) => {
    const snapshot = cloneImageEditState(nextState);
    if (options?.recordHistory !== false) {
      setEditHistory((history) => pushImageEditHistory(history, editState));
    }
    setEditState(snapshot);
    onPatchNode(node.id, { imageEditState: snapshot }, { undo: false });
  }, [editState, node.id, onPatchNode]);

  useEffect(() => {
    let cancelled = false;
    const layerAssetIds = imageRefineLayerAssetIds(editState);
    const assetIds = imageRefineWorkflowAssetIds(editState);
    if (!layerAssetIds.length) {
      setAssetError('当前节点没有可编辑图片。');
      return undefined;
    }

    setAssetError(undefined);
    void Promise.all(assetIds.map(async (assetId) => {
      const asset = await getCachedCanvasImageAsset(assetId);
      return asset ? [assetId, asset] as const : undefined;
    }))
      .then((items) => {
        if (cancelled) {
          return;
        }
        setAssetById((current) => {
          const next = new Map(current);
          items.forEach((item) => {
            if (item) {
              next.set(item[0], item[1]);
            }
          });
          return next;
        });
      })
      .catch((error) => {
        if (!cancelled) {
          setAssetError(error instanceof Error ? error.message : '图片图层加载失败。');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    editState.layers,
    editState.resultAssetIds,
    editState.revisions,
  ]);

  const selectedProvider = imageProviders.find((provider) => provider.id === selectedProviderId) ?? imageProviders[0];
  const activeLayer = editState.layers.find((layer) => layer.id === editState.activeLayerId) ?? editState.layers.at(-1);
  const activeAsset = activeLayer ? assetById.get(activeLayer.assetId) : undefined;
  const activeTransform = normalizeImageLayerTransform(activeLayer?.transform);
  const layerAssets = useMemo(() => (
    editState.layers
      .map((layer) => {
        const asset = assetById.get(layer.assetId);
        return asset ? { layer, asset } : undefined;
      })
      .filter(Boolean) as Array<{ layer: CanvasImageEditLayer; asset: ImageAssetRecord }>
  ), [assetById, editState.layers]);
  const baseAsset = layerAssets[0]?.asset;
  const resultAssets = useMemo(() => (
    uniqueStrings(editState.resultAssetIds ?? [])
      .map((assetId) => assetById.get(assetId))
      .filter(Boolean) as ImageAssetRecord[]
  ), [assetById, editState.resultAssetIds]);
  const maskSnapshots = editState.maskSnapshots ?? [];
  const revisions = editState.revisions ?? [];
  const activeMaskSnapshot = editState.activeMaskSnapshotId
    ? maskSnapshots.find((snapshot) => snapshot.id === editState.activeMaskSnapshotId)
    : undefined;
  const fallbackMaskDimensions = resolveImageGenerationDimensions(aspectRatio, '1K');
  const maskCanvasWidth = baseAsset?.width ?? baseAsset?.previewWidth ?? baseAsset?.thumbnailWidth ?? fallbackMaskDimensions?.width ?? 1024;
  const maskCanvasHeight = baseAsset?.height ?? baseAsset?.previewHeight ?? baseAsset?.thumbnailHeight ?? fallbackMaskDimensions?.height ?? 1024;
  const {
    maskTool,
    setMaskTool,
    brushSize,
    setBrushSize,
    maskPaintDataUrl,
    maskHasPaint,
    maskResetKey,
    maskVisible,
    setMaskVisible,
    maskSeedDataUrl,
    resetMaskState,
    handleMaskChange,
    clearMask,
    snapshotForCurrentMask,
    saveCurrentMaskSnapshot,
    restoreMaskSnapshot,
    deleteMaskSnapshot,
    invertCurrentMask,
  } = useImageEditMaskController({
    editState,
    editStateRef,
    setDraftEditState,
    commitEditState,
    maskCanvasWidth,
    maskCanvasHeight,
    maskSnapshotCount: maskSnapshots.length,
    pushToast,
  });

  useEffect(() => {
    const nextInitialState = initialEditStateForNode(node);
    const nextActiveMaskSnapshot = nextInitialState.activeMaskSnapshotId
      ? nextInitialState.maskSnapshots?.find((snapshot) => snapshot.id === nextInitialState.activeMaskSnapshotId)
      : undefined;
    const initialMask = nextInitialState.draftMask ?? nextActiveMaskSnapshot;
    setEditState(nextInitialState);
    setEditHistory(createImageEditHistory());
    setPrompt(node.prompt?.trim() || '给当前图片做精修，保留原来的构图、主体和整体风格。');
    const provider = selectedProviderForNode(node, imageProviders, activeImageProviderId);
    setSelectedProviderId(provider?.id);
    setSelectedModel(canonicalImageEditModel(provider, node.generationConfig?.model || provider?.model, node.generationConfig?.imageSize));
    setAspectRatio(node.generationConfig?.aspectRatio ?? '4:3');
    setImageSize(node.generationConfig?.imageSize ?? '2K');
    setEditMode('whole');
    resetMaskState(initialMask);
    setCompareEnabled(false);
    setCompareValue(50);
    setRevisionCompare(undefined);
  }, [activeImageProviderId, imageProviders, node.id, resetMaskState]);

  const providerCapabilities = useMemo(() => (
    getImageEditProviderCapabilities(selectedProvider, selectedModel || selectedProvider?.model)
  ), [selectedModel, selectedProvider]);
  const maskMode = editMode !== 'whole';
  const generateDisabledReason = !layerAssets.length
    ? '请先上传或选择包含图片的节点。'
    : !providerReady(selectedProvider)
      ? '请先配置图片 Provider 的 Base URL、API Key 和模型。'
      : !prompt.trim()
        ? '请填写改图提示词。'
        : maskMode && !maskHasPaint
          ? '请先在画面上涂出需要修改的局部区域。'
          : undefined;
  const canGenerate = !generateDisabledReason;
  const {
    beginContinuousLayerEdit,
    endContinuousLayerEdit,
    continuousSliderHandlers,
    selectLayer,
    toggleLayer,
    toggleLayerLock,
    changeLayerOpacity,
    changeLayerBlendMode,
    removeLayer,
    renameLayer,
    duplicateLayer,
    moveLayer,
    patchActiveLayerTransform,
    resetActiveLayerTransform,
    centerActiveLayer,
    flipActiveLayer,
    nudgeActiveLayer,
    handleStagePointerDown,
    handleStagePointerMove,
    finishStageTransformGesture,
  } = useImageEditLayerController({
    activeLayer,
    editState,
    editStateRef,
    maskMode,
    stageRef,
    setEditHistory,
    commitEditState,
    clearRevisionCompare: () => setRevisionCompare(undefined),
  });

  useEffect(() => {
    if (maskMode && compareEnabled) {
      setCompareEnabled(false);
      setRevisionCompare(undefined);
    }
  }, [compareEnabled, maskMode]);

  function changeEditMode(nextMode: NonNullable<GenerateImageInput['editMode']>) {
    setEditMode(nextMode);
    if (nextMode !== 'whole') {
      setCompareEnabled(false);
    }
  }

  function undoEditState() {
    const result = undoImageEditHistory(editHistory, editState);
    if (!result.state) {
      return;
    }
    setEditHistory(result.history);
    applyEditState(result.state);
  }

  function redoEditState() {
    const result = redoImageEditHistory(editHistory, editState);
    if (!result.state) {
      return;
    }
    setEditHistory(result.history);
    applyEditState(result.state);
  }

  useImageEditKeyboardShortcuts({
    running,
    onClose,
    undoEditState,
    redoEditState,
    setEditMode,
    setMaskTool,
    setBrushSize,
    setCompareEnabled,
    nudgeActiveLayer,
  });

  async function importLayerFile(file: File) {
    setUploading(true);
    try {
      const dataUrl = await fileToDataUrl(file);
      const dimensions = await readImageDimensions(dataUrl);
      const asset = await ensureImageAssetPreview({
        id: createAssetId('image-edit-layer'),
        name: file.name || 'uploaded-layer.png',
        mimeType: file.type || dataUrlMimeType(dataUrl),
        dataUrl,
        createdAt: new Date().toISOString(),
        ...dimensions,
      });
      await saveImageAsset(asset);
      cacheCanvasImageAsset(asset);
      setAssetById((current) => new Map(current).set(asset.id, asset));
      const nextLayer = createLayer(asset.id, file.name.replace(/\.[^.]+$/, '') || `图层 ${editState.layers.length + 1}`);
      const nextState = {
        ...editState,
        layers: [...editState.layers, nextLayer],
        activeLayerId: nextLayer.id,
      };
      commitEditState(nextState);
      pushToast({ tone: 'success', title: '已添加新图层', detail: asset.name });
    } catch (error) {
      pushToast({
        tone: 'error',
        title: '上传图层失败',
        detail: error instanceof Error ? error.message : '无法读取图片文件。',
      });
    } finally {
      setUploading(false);
    }
  }

  async function runWholeImageEdit() {
    const provider = selectedProvider;
    if (!providerReady(provider)) {
      pushToast({
        tone: 'error',
        title: '图片模型未配置完整',
        detail: '请先配置图片 Provider 的 Base URL、API Key 和模型。',
      });
      return;
    }
    if (!layerAssets.length) {
      pushToast({
        tone: 'error',
        title: '没有可编辑图层',
        detail: '请先上传或选择包含图片的节点。',
      });
      return;
    }
    const cleanPrompt = prompt.trim();
    const modelPrompt = cleanPrompt;
    if (!cleanPrompt) {
      pushToast({ tone: 'error', title: '请填写改图提示词' });
      return;
    }

    setRunning(true);
    onPatchNode(node.id, { status: 'generating', error: undefined }, { undo: false, persist: false });
    try {
      const prepared = await prepareImageRefineRunGeneration({
        layerAssets,
        provider,
        requestPrompt: promptForEditMode(modelPrompt, editMode),
        selectedModel,
        aspectRatio,
        imageSize,
        editMode,
        maskPaintDataUrl,
        nodeTitle: node.title,
      });
      if (editMode !== 'whole' && !prepared.maskImage) {
        throw new Error('请先在画面上涂出需要修改的局部区域。');
      }
      if (prepared.maskImage && !providerCapabilities.nativeMask) {
        pushToast({
          tone: 'info',
          title: '当前通道将降级处理蒙版',
          detail: providerCapabilities.detail,
        });
      }
      const result = await generateImage(provider, prepared.generateInput);
      const savedAssets = await saveImageRefineRunAssets({
        result,
        composed: prepared.composed,
        nodeTitle: node.title,
      });

      setAssetById((current) => {
        const next = new Map(current);
        next.set(savedAssets.beforeAsset.id, savedAssets.beforeAsset);
        savedAssets.resultAssets.forEach((asset) => next.set(asset.id, asset));
        return next;
      });

      const maskRevisionBase = editMode !== 'whole'
        ? snapshotForCurrentMask(savedAssets.createdAt)
        : { state: editState, snapshotId: undefined };
      const model = canonicalImageEditModel(provider, result.model || prepared.model, imageSize);
      const runResult = buildImageRefineRunResult({
        node,
        baseEditState: maskRevisionBase.state,
        beforeAsset: savedAssets.beforeAsset,
        resultAssets: savedAssets.resultAssets,
        prompt: modelPrompt,
        editMode,
        provider,
        model,
        aspectRatio,
        imageSize,
        createdAt: savedAssets.createdAt,
        maskSnapshotId: maskRevisionBase.snapshotId,
        createLayer,
        createRevisionId: () => createWorkflowId('image-edit-revision'),
        createHistoryId: () => createWorkflowId('history'),
      });

      setEditHistory((history) => pushImageEditHistory(history, editState));
      setEditState(runResult.nextEditState);
      onPatchNode(node.id, runResult.nextNodePatch, { undo: true });
      pushToast({
        tone: 'success',
        title: '精修完成',
        detail: '结果已保存为当前节点的新图层。',
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : '图片精修失败。';
      onPatchNode(node.id, { status: 'error', error: message }, { undo: false });
      pushToast({ tone: 'error', title: '精修失败', detail: message });
    } finally {
      setRunning(false);
    }
  }

  function setAssetAsOutput(assetId: string, label?: string) {
    if (!assetId) {
      return;
    }
    const nextPatch: Partial<CanvasNodeData> = {
      outputAssetIds: uniqueStrings([...(node.outputAssetIds ?? []), assetId]),
      imageEditState: editState,
    };
    nextPatch.assetId = assetId;
    onPatchNode(node.id, nextPatch, { undo: true });
    pushToast({ tone: 'success', title: '已设为节点输出', detail: label });
  }

  function setActiveLayerAsOutput() {
    if (!activeLayer) {
      return;
    }
    setAssetAsOutput(activeLayer.assetId, activeLayer.name);
  }

  const resolveImageEditAsset = useImageEditAssetResolver(assetById, setAssetById);
  const {
    downloadVisibleComposition,
    flattenVisibleCompositionToLayer,
    downloadImageEditWorkflowJson,
  } = useImageEditExportController({
    layerAssets,
    node,
    editState,
    prompt,
    selectedProvider,
    selectedModel,
    aspectRatio,
    imageSize,
    editMode,
    setAssetById,
    commitEditState,
    resolveImageEditAsset,
    pushToast,
    createLayer,
  });
  const {
    compareRevision,
    rollbackRevision,
    useRevisionResult,
  } = useImageEditRevisionController({
    revisions,
    editState,
    node,
    resolveImageEditAsset,
    commitEditState,
    setEditHistory,
    setEditState,
    setRevisionCompare,
    setCompareEnabled,
    setCompareValue,
    setEditMode,
    onPatchNode,
    pushToast,
    createLayer,
    formatDate: compactDateLabel,
  });

  function handleProviderChange(providerId: string) {
    const provider = imageProviders.find((candidate) => candidate.id === providerId);
    setSelectedProviderId(providerId);
    if (provider?.model) {
      setSelectedModel(canonicalImageEditModel(provider, provider.model, imageSize));
    }
  }

  const activeProviderReady = providerReady(selectedProvider);
  const currentModeLabel = editModeLabel(editMode);
  const maskStatusLabel = maskMode ? (maskHasPaint ? '已绘制蒙版' : '等待绘制') : '未启用';
  const activeLayerIsOutput = Boolean(activeLayer?.assetId && node.assetId === activeLayer.assetId);
  const nativeMaskHint = providerCapabilities.nativeMask;
  const compareBeforeAsset = revisionCompare ? assetById.get(revisionCompare.beforeAssetId) : baseAsset;
  const compareAfterAsset = revisionCompare ? assetById.get(revisionCompare.afterAssetId) : activeAsset;
  const compareAfterLayer = revisionCompare
    ? editState.layers.find((layer) => layer.assetId === revisionCompare.afterAssetId)
    : activeLayer;
  const compareReady = Boolean(
    compareBeforeAsset &&
    compareAfterAsset &&
    compareBeforeAsset.id !== compareAfterAsset.id,
  );
  const showCompare = compareEnabled && compareReady && !maskMode && compareBeforeAsset && compareAfterAsset;
  const stageReferenceAsset = maskMode ? baseAsset : showCompare ? compareAfterAsset : activeAsset ?? baseAsset;
  const fallbackStageSize = fallbackMaskDimensions ?? { width: 4, height: 3 };
  const stageImageSize = imageAssetDisplaySize(stageReferenceAsset) ?? fallbackStageSize;
  const stageFrameSize = fitStageToViewport(stageImageSize, stageViewportSize);
  const stageAspectRatio = `${stageImageSize.width} / ${stageImageSize.height}`;
  const stageStyle: CSSProperties = {
    aspectRatio: stageAspectRatio,
    ...(stageFrameSize
      ? {
          width: `${stageFrameSize.width}px`,
          height: `${stageFrameSize.height}px`,
        }
      : undefined),
  };
  const activeLayerLocked = activeLayer?.locked === true;
  const activeTransformSummary = imageLayerTransformSummary(activeLayer?.transform);

  function renderTransformControls() {
    return (
      <>
        <label>
          <span>X</span>
          <input
            type="range"
            min={-100}
            max={100}
            value={Math.round(activeTransform.x * 100)}
            style={rangeProgressStyle(Math.round(activeTransform.x * 100), -100, 100)}
            disabled={!activeLayer || activeLayerLocked}
            {...continuousSliderHandlers}
            onChange={(event) => patchActiveLayerTransform({ x: Number(event.target.value) / 100 }, { recordHistory: false })}
          />
          <strong>{Math.round(activeTransform.x * 100)}%</strong>
        </label>
        <label>
          <span>Y</span>
          <input
            type="range"
            min={-100}
            max={100}
            value={Math.round(activeTransform.y * 100)}
            style={rangeProgressStyle(Math.round(activeTransform.y * 100), -100, 100)}
            disabled={!activeLayer || activeLayerLocked}
            {...continuousSliderHandlers}
            onChange={(event) => patchActiveLayerTransform({ y: Number(event.target.value) / 100 }, { recordHistory: false })}
          />
          <strong>{Math.round(activeTransform.y * 100)}%</strong>
        </label>
        <label>
          <span>缩放</span>
          <input
            type="range"
            min={20}
            max={300}
            value={Math.round(activeTransform.scale * 100)}
            style={rangeProgressStyle(Math.round(activeTransform.scale * 100), 20, 300)}
            disabled={!activeLayer || activeLayerLocked}
            {...continuousSliderHandlers}
            onChange={(event) => patchActiveLayerTransform({ scale: Number(event.target.value) / 100 }, { recordHistory: false })}
          />
          <strong>{Math.round(activeTransform.scale * 100)}%</strong>
        </label>
        <label>
          <span>旋转</span>
          <input
            type="range"
            min={-180}
            max={180}
            value={Math.round(activeTransform.rotation)}
            style={rangeProgressStyle(Math.round(activeTransform.rotation), -180, 180)}
            disabled={!activeLayer || activeLayerLocked}
            {...continuousSliderHandlers}
            onChange={(event) => patchActiveLayerTransform({ rotation: Number(event.target.value) }, { recordHistory: false })}
          />
          <strong>{Math.round(activeTransform.rotation)}°</strong>
        </label>
        <div className="image-edit-transform-actions">
          <button type="button" disabled={!activeLayer || activeLayerLocked} onClick={centerActiveLayer}>
            <Maximize2 size={13} />
            居中
          </button>
          <button type="button" disabled={!activeLayer || activeLayerLocked} onClick={() => flipActiveLayer('x')}>
            水平翻转
          </button>
          <button type="button" disabled={!activeLayer || activeLayerLocked} onClick={resetActiveLayerTransform}>
            重置
          </button>
        </div>
      </>
    );
  }

  return (
    <div
      className="image-edit-workspace"
      data-testid="image-edit-workspace"
      data-canvas-surface="image-edit-workspace"
      role="dialog"
      aria-modal="true"
      aria-label="图片精修工作区"
      onPointerDown={(event) => event.stopPropagation()}
      onWheel={(event) => event.stopPropagation()}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) {
            void importLayerFile(file);
          }
        }}
      />
      <div className="image-edit-workspace__chrome">
        <ImageEditWorkspaceHeader
          title={node.title}
          running={running}
          canUndo={Boolean(editHistory.past.length)}
          canRedo={Boolean(editHistory.future.length)}
          activeLayerIsOutput={activeLayerIsOutput}
          hasActiveLayer={Boolean(activeLayer)}
          hasLayerAssets={Boolean(layerAssets.length)}
          hasEditLayers={Boolean(editState.layers.length)}
          onUndo={undoEditState}
          onRedo={redoEditState}
          onSetActiveLayerAsOutput={setActiveLayerAsOutput}
          onFlattenVisibleComposition={() => void flattenVisibleCompositionToLayer()}
          onDownloadWorkflowJson={() => void downloadImageEditWorkflowJson()}
          onDownloadVisibleComposition={() => void downloadVisibleComposition()}
          onClose={onClose}
        />

        <div className="image-edit-workspace__body">
          <ImageLayerPanel
            layers={editState.layers}
            activeLayerId={editState.activeLayerId}
            assetById={assetById}
            onSelectLayer={selectLayer}
            onToggleLayer={toggleLayer}
            onToggleLayerLock={toggleLayerLock}
            onOpacityChange={changeLayerOpacity}
            onBlendModeChange={changeLayerBlendMode}
            onBeginLayerAdjustment={beginContinuousLayerEdit}
            onEndLayerAdjustment={endContinuousLayerEdit}
            onRenameLayer={renameLayer}
            onDuplicateLayer={duplicateLayer}
            onMoveLayer={moveLayer}
            onRemoveLayer={removeLayer}
            onUploadLayer={() => fileInputRef.current?.click()}
          />

          <ImageEditStageView
            stageViewportRef={stageViewportRef}
            stageRef={stageRef}
            stageStyle={stageStyle}
            assetError={assetError}
            maskMode={maskMode}
            maskStatusLabel={maskStatusLabel}
            currentModeLabel={currentModeLabel}
            nativeMaskHint={nativeMaskHint}
            visibleLayerCount={editState.layers.filter((layer) => layer.visible).length}
            activeProviderReady={activeProviderReady}
            providerLabel={selectedProvider?.label}
            maskVisible={maskVisible}
            maskHasPaint={maskHasPaint}
            compareEnabled={compareEnabled}
            compareReady={compareReady}
            showCompare={Boolean(showCompare)}
            activeLayer={activeLayer}
            activeLayerLocked={activeLayerLocked}
            activeTransformSummary={activeTransformSummary}
            uploading={uploading}
            transformControls={renderTransformControls()}
            compareBeforeAsset={compareBeforeAsset}
            compareAfterAsset={compareAfterAsset}
            compareAfterLayer={compareAfterLayer}
            revisionCompareActive={Boolean(revisionCompare)}
            compareValue={compareValue}
            layerAssets={layerAssets}
            resultAssets={resultAssets}
            outputAssetId={node.assetId}
            maskCanvasWidth={maskCanvasWidth}
            maskCanvasHeight={maskCanvasHeight}
            maskTool={maskTool}
            brushSize={brushSize}
            maskResetKey={maskResetKey}
            maskSeedDataUrl={maskSeedDataUrl}
            onToggleMaskVisible={() => setMaskVisible((visible) => !visible)}
            onSaveMaskSnapshot={saveCurrentMaskSnapshot}
            onInvertMask={() => void invertCurrentMask()}
            onToggleCompare={() => {
              setRevisionCompare(undefined);
              setCompareEnabled((enabled) => !enabled);
            }}
            onResetActiveLayerTransform={resetActiveLayerTransform}
            onStagePointerDown={handleStagePointerDown}
            onStagePointerMove={handleStagePointerMove}
            onStagePointerEnd={finishStageTransformGesture}
            onCompareValueChange={setCompareValue}
            onMaskChange={handleMaskChange}
            onSelectResultAssetLayer={(assetId) => {
              const layer = editState.layers.find((candidate) => candidate.assetId === assetId);
              if (layer) {
                selectLayer(layer.id);
              }
            }}
            onSetResultAssetAsOutput={setAssetAsOutput}
          />
          <ImageEditPropertyPanel
            activeLayer={activeLayer}
            currentModeLabel={currentModeLabel}
            maskStatusLabel={maskStatusLabel}
            maskMode={maskMode}
            maskVisible={maskVisible}
            maskHasPaint={maskHasPaint}
            hasDraftMask={Boolean(editState.draftMask)}
            maskSnapshots={maskSnapshots}
            activeMaskSnapshotId={activeMaskSnapshot?.id}
            formatDate={compactDateLabel}
            transformControls={renderTransformControls()}
            providerNativeMask={providerCapabilities.nativeMask}
            providerLabel={providerCapabilities.label}
            providerDetail={providerCapabilities.detail}
            undoCount={editHistory.past.length}
            redoCount={editHistory.future.length}
            revisions={revisions}
            activeRevisionId={editState.activeRevisionId}
            formatEditMode={editModeLabel}
            layerDimensionLabel={assetDimensionLabel(activeAsset)}
            opacityLabel={activeLayer ? `${Math.round(activeLayer.opacity * 100)}%` : '-'}
            nodeOutputLabel={activeLayerIsOutput ? '当前图层' : (node.assetId?.slice(0, 18) ?? '-')}
            layerAssetLabel={activeLayer?.assetId.slice(0, 18) ?? '-'}
            onToggleMaskVisible={() => setMaskVisible((visible) => !visible)}
            onSaveMaskSnapshot={saveCurrentMaskSnapshot}
            onInvertMask={() => void invertCurrentMask()}
            onClearMask={clearMask}
            onRestoreMaskSnapshot={restoreMaskSnapshot}
            onDeleteMaskSnapshot={deleteMaskSnapshot}
            onCompareRevision={(revisionId) => void compareRevision(revisionId)}
            onRollbackRevision={(revisionId) => void rollbackRevision(revisionId)}
            onUseRevisionResult={(revisionId) => void useRevisionResult(revisionId)}
          />
        </div>

        <ImageEditPromptBar
          prompt={prompt}
          running={running}
          disabled={!canGenerate}
          providers={imageProviders}
          selectedProviderId={selectedProvider?.id}
          selectedModel={selectedModel}
          aspectRatio={aspectRatio}
          imageSize={imageSize}
          editMode={editMode}
          maskTool={maskTool}
          brushSize={brushSize}
          hasMask={maskHasPaint}
          onPromptChange={setPrompt}
          onProviderChange={handleProviderChange}
          onModelChange={setSelectedModel}
          onAspectRatioChange={setAspectRatio}
          onImageSizeChange={setImageSize}
          onEditModeChange={changeEditMode}
          onMaskToolChange={setMaskTool}
          onBrushSizeChange={setBrushSize}
          onClearMask={clearMask}
          disabledReason={generateDisabledReason}
          onGenerate={() => void runWholeImageEdit()}
        />
      </div>
    </div>
  );
}
