import {
  Check,
  History,
  Image as ImageIcon,
  Loader2,
  Maximize2,
  Move,
  PanelRight,
  RotateCcw,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent } from 'react';
import {
  activateImageRefineRevision,
  buildImageRefineRunResult,
  canonicalImageEditModel,
  changeImageRefineLayerBlendMode,
  changeImageRefineLayerOpacity,
  clampNumber,
  clearImageRefineMaskDraft,
  cloneImageEditState,
  composeImageEditLayers,
  createImageEditHistory,
  createImageRefineLayer,
  createImageRefineWorkflowExportPayload,
  dataUrlMimeType,
  deleteImageRefineMaskSnapshot,
  downloadDataUrl,
  downloadJson,
  duplicateImageRefineLayer,
  fitStageToViewport,
  getImageEditProviderCapabilities,
  imageAssetDisplaySize,
  imageLayerTransformCss,
  imageLayerTransformSummary,
  imageRefineLayerAssetIds,
  imageRefineWorkflowAssetIds,
  initialImageRefineStateForNode,
  invertMaskPaintDataUrl,
  missingImageRefineWorkflowAssetIds,
  moveImageRefineLayer,
  nextTransform,
  normalizeImageLayerTransform,
  prepareImageRefineRunGeneration,
  providerReady,
  pushImageEditHistory,
  rangeProgressStyle,
  redoImageEditHistory,
  removeImageRefineLayer,
  renameImageRefineLayer,
  resolvedImageRefineWorkflowAssets,
  restoreImageRefineMaskSnapshot,
  rollbackImageRefineRevision,
  safeDownloadName,
  saveImageRefineRunAssets,
  selectImageRefineLayer,
  selectedProviderForNode,
  setImageRefineLayerTransform,
  setImageRefineMaskDraft,
  snapshotImageRefineMask,
  stageImageSource,
  toggleImageRefineLayerLock,
  toggleImageRefineLayerVisibility,
  undoImageEditHistory,
  uniqueImageRefineStrings as uniqueStrings,
  updateImageRefineMaskDraftFromPaint,
  useImageRefineRevisionResult,
  type StageViewportSize,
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
  CanvasImageEditLayerBlendMode,
  CanvasImageEditRevision,
  CanvasImageEditLayerTransform,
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
import { ImageLayerPanel, type ImageLayerMoveDirection } from './ImageLayerPanel';
import { ImageEditMaskManager } from './ImageEditMaskManager';
import { ImageEditRevisionManager } from './ImageEditRevisionManager';
import { ImageEditStageToolbar } from './ImageEditStageToolbar';
import { ImageEditWorkspaceHeader } from './ImageEditWorkspaceHeader';
import { ImageMaskOverlay, type ImageMaskTool } from './ImageMaskOverlay';

interface ImageEditWorkspaceProps {
  node: CanvasNodeData;
  imageProviders: ImageProviderConfig[];
  activeImageProviderId?: string;
  onClose: () => void;
  onPatchNode: (id: string, patch: Partial<CanvasNodeData>, options?: { persist?: boolean; undo?: boolean }) => void;
}

interface LayerDragState {
  pointerId: number;
  layerId: string;
  startX: number;
  startY: number;
  startTransform: CanvasImageEditLayerTransform;
}

interface RevisionCompareState {
  beforeAssetId: string;
  afterAssetId: string;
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
  const layerDragRef = useRef<LayerDragState | null>(null);
  const continuousLayerEditRef = useRef(false);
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
  const [maskTool, setMaskTool] = useState<ImageMaskTool>('brush');
  const [brushSize, setBrushSize] = useState(36);
  const [maskPaintDataUrl, setMaskPaintDataUrl] = useState<string>();
  const [maskHasPaint, setMaskHasPaint] = useState(false);
  const [maskResetKey, setMaskResetKey] = useState(0);
  const [maskVisible, setMaskVisible] = useState(true);
  const [maskSeedDataUrl, setMaskSeedDataUrl] = useState<string>();
  const [stageViewportSize, setStageViewportSize] = useState<StageViewportSize>({ width: 0, height: 0 });
  const [compareEnabled, setCompareEnabled] = useState(false);
  const [compareValue, setCompareValue] = useState(50);
  const [revisionCompare, setRevisionCompare] = useState<RevisionCompareState>();

  useEffect(() => {
    editStateRef.current = editState;
  }, [editState]);

  useEffect(() => {
    const element = stageViewportRef.current;
    if (!element) {
      return undefined;
    }
    const observedElement = element;

    function updateViewportSize() {
      const rect = observedElement.getBoundingClientRect();
      setStageViewportSize((current) => {
        const width = Math.max(0, Math.floor(rect.width));
        const height = Math.max(0, Math.floor(rect.height));
        return current.width === width && current.height === height
          ? current
          : { width, height };
      });
    }

    updateViewportSize();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', updateViewportSize);
      return () => window.removeEventListener('resize', updateViewportSize);
    }

    const observer = new ResizeObserver(updateViewportSize);
    observer.observe(observedElement);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const nextInitialState = initialEditStateForNode(node);
    const activeMaskSnapshot = nextInitialState.activeMaskSnapshotId
      ? nextInitialState.maskSnapshots?.find((snapshot) => snapshot.id === nextInitialState.activeMaskSnapshotId)
      : undefined;
    const initialMask = nextInitialState.draftMask ?? activeMaskSnapshot;
    setEditState(nextInitialState);
    setEditHistory(createImageEditHistory());
    setPrompt(node.prompt?.trim() || '给当前图片做精修，保留原来的构图、主体和整体风格。');
    const provider = selectedProviderForNode(node, imageProviders, activeImageProviderId);
    setSelectedProviderId(provider?.id);
    setSelectedModel(canonicalImageEditModel(provider, node.generationConfig?.model || provider?.model, node.generationConfig?.imageSize));
    setAspectRatio(node.generationConfig?.aspectRatio ?? '4:3');
    setImageSize(node.generationConfig?.imageSize ?? '2K');
    setEditMode('whole');
    setMaskTool('brush');
    setMaskPaintDataUrl(initialMask?.dataUrl);
    setMaskHasPaint(Boolean(initialMask));
    setMaskSeedDataUrl(initialMask?.dataUrl);
    setMaskVisible(true);
    setMaskResetKey((value) => value + 1);
    setCompareEnabled(false);
    setCompareValue(50);
    setRevisionCompare(undefined);
  }, [activeImageProviderId, imageProviders, node.id]);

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

  useEffect(() => {
    if (maskMode && compareEnabled) {
      setCompareEnabled(false);
      setRevisionCompare(undefined);
    }
  }, [compareEnabled, maskMode]);

  useEffect(() => {
    function isTypingTarget(target: EventTarget | null) {
      const element = target instanceof HTMLElement ? target : undefined;
      if (!element) {
        return false;
      }
      return element.closest('input, textarea, select, [contenteditable="true"]');
    }

    function handleWorkspaceKeyDown(event: KeyboardEvent) {
      const typing = isTypingTarget(event.target);
      const key = event.key.toLowerCase();
      if ((event.ctrlKey || event.metaKey) && key === 'z' && !typing) {
        event.preventDefault();
        if (event.shiftKey) {
          redoEditState();
        } else {
          undoEditState();
        }
        return;
      }
      if ((event.ctrlKey || event.metaKey) && key === 'y' && !typing) {
        event.preventDefault();
        redoEditState();
        return;
      }
      if (event.key === 'Escape' && !running && !typing) {
        onClose();
        return;
      }
      if (typing || event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }
      if (key === 'b') {
        setEditMode('brush');
        setMaskTool('brush');
        setCompareEnabled(false);
        return;
      }
      if (key === 'e') {
        setEditMode((mode) => mode === 'whole' ? 'brush' : mode);
        setMaskTool('eraser');
        setCompareEnabled(false);
        return;
      }
      if (event.key === '[') {
        event.preventDefault();
        setBrushSize((size) => Math.max(8, size - 4));
        return;
      }
      if (event.key === ']') {
        event.preventDefault();
        setBrushSize((size) => Math.min(120, size + 4));
        return;
      }
      const nudge = event.shiftKey ? 0.03 : 0.008;
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        nudgeActiveLayer(-nudge, 0);
      }
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        nudgeActiveLayer(nudge, 0);
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        nudgeActiveLayer(0, -nudge);
      }
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        nudgeActiveLayer(0, nudge);
      }
    }

    window.addEventListener('keydown', handleWorkspaceKeyDown);
    return () => window.removeEventListener('keydown', handleWorkspaceKeyDown);
  }, [activeLayer, editHistory, editState, maskMode, onClose, running]);

  const handleMaskChange = useCallback((
    dataUrl: string | undefined,
    hasPaint: boolean,
    size: { width: number; height: number },
  ) => {
    setMaskPaintDataUrl(dataUrl);
    setMaskHasPaint(hasPaint);
    const currentState = editStateRef.current;
    if (!currentState) {
      return;
    }
    const draftId = dataUrl && hasPaint
      ? currentState.draftMask?.id ?? createWorkflowId('image-edit-mask-draft')
      : '';
    const nextState = cloneImageEditState(updateImageRefineMaskDraftFromPaint(currentState, {
      dataUrl,
      hasPaint,
      width: size.width,
      height: size.height,
      draftId,
      draftName: '蒙版草稿',
      createdAt: new Date().toISOString(),
    }));
    editStateRef.current = nextState;
    setEditState(nextState);
    onPatchNode(node.id, { imageEditState: nextState }, { undo: false });
  }, [node.id, onPatchNode]);

  function clearMask() {
    setMaskPaintDataUrl(undefined);
    setMaskHasPaint(false);
    setMaskSeedDataUrl(undefined);
    setMaskResetKey((value) => value + 1);
    const currentState = editStateRef.current ?? editState;
    commitEditState(clearImageRefineMaskDraft(currentState), { recordHistory: false });
  }

  const applyEditState = useCallback((nextState: CanvasImageEditState) => {
    const snapshot = cloneImageEditState(nextState);
    setEditState(snapshot);
    onPatchNode(node.id, { imageEditState: snapshot }, { undo: false });
  }, [node.id, onPatchNode]);

  const commitEditState = useCallback((nextState: CanvasImageEditState, options?: { recordHistory?: boolean }) => {
    const snapshot = cloneImageEditState(nextState);
    if (options?.recordHistory !== false) {
      setEditHistory((history) => pushImageEditHistory(history, editState));
    }
    setEditState(snapshot);
    onPatchNode(node.id, { imageEditState: snapshot }, { undo: false });
  }, [editState, node.id, onPatchNode]);

  function beginContinuousLayerEdit() {
    if (continuousLayerEditRef.current) {
      return;
    }
    continuousLayerEditRef.current = true;
    setEditHistory((history) => pushImageEditHistory(history, editStateRef.current ?? editState));
  }

  function endContinuousLayerEdit() {
    continuousLayerEditRef.current = false;
  }

  function changeEditMode(nextMode: NonNullable<GenerateImageInput['editMode']>) {
    setEditMode(nextMode);
    if (nextMode !== 'whole') {
      setCompareEnabled(false);
    }
  }

  function handleContinuousSliderKeyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'].includes(event.key)) {
      beginContinuousLayerEdit();
    }
  }

  const continuousSliderHandlers = {
    onPointerDown: beginContinuousLayerEdit,
    onPointerUp: endContinuousLayerEdit,
    onPointerCancel: endContinuousLayerEdit,
    onBlur: endContinuousLayerEdit,
    onKeyDown: handleContinuousSliderKeyDown,
    onKeyUp: endContinuousLayerEdit,
  };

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

  function selectLayer(layerId: string) {
    setRevisionCompare(undefined);
    commitEditState(selectImageRefineLayer(editState, layerId), { recordHistory: false });
  }

  function toggleLayer(layerId: string) {
    commitEditState(toggleImageRefineLayerVisibility(editState, layerId));
  }

  function toggleLayerLock(layerId: string) {
    commitEditState(toggleImageRefineLayerLock(editState, layerId));
  }

  function changeLayerOpacity(layerId: string, opacity: number, options?: { recordHistory?: boolean }) {
    commitEditState(changeImageRefineLayerOpacity(editState, layerId, opacity), options);
  }

  function changeLayerBlendMode(layerId: string, blendMode: CanvasImageEditLayerBlendMode) {
    commitEditState(changeImageRefineLayerBlendMode(editState, layerId, blendMode));
  }

  function removeLayer(layerId: string) {
    const nextState = removeImageRefineLayer(editState, layerId);
    if (nextState) {
      commitEditState(nextState);
    }
  }

  function renameLayer(layerId: string, name: string) {
    const nextState = renameImageRefineLayer(editState, layerId, name);
    if (nextState) {
      commitEditState(nextState);
    }
  }

  function duplicateLayer(layerId: string) {
    const nextState = duplicateImageRefineLayer(editState, layerId, {
      id: createWorkflowId('image-edit-layer'),
      createdAt: new Date().toISOString(),
    });
    if (nextState) {
      commitEditState(nextState);
    }
  }

  function moveLayer(layerId: string, direction: ImageLayerMoveDirection) {
    const nextState = moveImageRefineLayer(editState, layerId, direction);
    if (nextState) {
      commitEditState(nextState);
    }
  }

  function setLayerTransform(
    layerId: string,
    transform: CanvasImageEditLayerTransform | undefined,
    options?: { recordHistory?: boolean },
  ) {
    const currentState = editStateRef.current ?? editState;
    commitEditState(setImageRefineLayerTransform(currentState, layerId, transform), options);
  }

  function patchActiveLayerTransform(patch: Partial<CanvasImageEditLayerTransform>, options?: { recordHistory?: boolean }) {
    if (!activeLayer || activeLayer.locked) {
      return;
    }
    setLayerTransform(activeLayer.id, nextTransform(activeLayer.transform, patch), options);
  }

  function resetActiveLayerTransform() {
    if (!activeLayer || activeLayer.locked) {
      return;
    }
    setLayerTransform(activeLayer.id, undefined);
  }

  function centerActiveLayer() {
    patchActiveLayerTransform({ x: 0, y: 0 });
  }

  function flipActiveLayer(axis: 'x' | 'y') {
    if (!activeLayer || activeLayer.locked) {
      return;
    }
    const transform = normalizeImageLayerTransform(activeLayer.transform);
    patchActiveLayerTransform(axis === 'x' ? { flipX: !transform.flipX } : { flipY: !transform.flipY });
  }

  function nudgeActiveLayer(deltaX: number, deltaY: number) {
    if (!activeLayer || activeLayer.locked || maskMode) {
      return;
    }
    const transform = normalizeImageLayerTransform(activeLayer.transform);
    patchActiveLayerTransform({
      x: clampNumber(transform.x + deltaX, -2, 2),
      y: clampNumber(transform.y + deltaY, -2, 2),
    });
  }

  function handleStagePointerDown(event: PointerEvent<HTMLElement>) {
    if (maskMode || !activeLayer || activeLayer.locked || event.button !== 0) {
      return;
    }
    const stage = stageRef.current;
    if (!stage) {
      return;
    }
    event.preventDefault();
    stage.setPointerCapture(event.pointerId);
    layerDragRef.current = {
      pointerId: event.pointerId,
      layerId: activeLayer.id,
      startX: event.clientX,
      startY: event.clientY,
      startTransform: normalizeImageLayerTransform(activeLayer.transform),
    };
    setEditHistory((history) => pushImageEditHistory(history, editState));
  }

  function handleStagePointerMove(event: PointerEvent<HTMLElement>) {
    const drag = layerDragRef.current;
    const stage = stageRef.current;
    if (!drag || drag.pointerId !== event.pointerId || !stage) {
      return;
    }
    const rect = stage.getBoundingClientRect();
    const deltaX = rect.width ? (event.clientX - drag.startX) / rect.width : 0;
    const deltaY = rect.height ? (event.clientY - drag.startY) / rect.height : 0;
    setLayerTransform(drag.layerId, {
      ...drag.startTransform,
      x: clampNumber(drag.startTransform.x + deltaX, -2, 2),
      y: clampNumber(drag.startTransform.y + deltaY, -2, 2),
    }, { recordHistory: false });
  }

  function finishStageTransformGesture(event: PointerEvent<HTMLElement>) {
    const drag = layerDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }
    layerDragRef.current = null;
    if (stageRef.current?.hasPointerCapture(event.pointerId)) {
      stageRef.current.releasePointerCapture(event.pointerId);
    }
  }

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

  async function downloadVisibleComposition() {
    if (!layerAssets.length) {
      return;
    }
    try {
      const composed = await composeImageEditLayers(layerAssets);
      downloadDataUrl(composed.dataUrl, `${node.title || 'image'}-composition.png`);
      pushToast({ tone: 'success', title: '已导出当前合成图' });
    } catch (error) {
      pushToast({
        tone: 'error',
        title: '导出合成图失败',
        detail: error instanceof Error ? error.message : '无法合成当前图层。',
      });
    }
  }

  async function flattenVisibleCompositionToLayer() {
    if (!layerAssets.length) {
      return;
    }
    try {
      const composed = await composeImageEditLayers(layerAssets);
      const createdAt = new Date().toISOString();
      const asset = await ensureImageAssetPreview({
        id: createAssetId('image-edit-flattened'),
        name: `${node.title || '图片'}-合成图层.png`,
        mimeType: composed.mimeType,
        dataUrl: composed.dataUrl,
        width: composed.width,
        height: composed.height,
        createdAt,
      });
      await saveImageAsset(asset);
      cacheCanvasImageAsset(asset);
      setAssetById((current) => new Map(current).set(asset.id, asset));
      const layer = createLayer(asset.id, '合成图层');
      commitEditState({
        ...editState,
        layers: [...editState.layers, layer],
        activeLayerId: layer.id,
        resultAssetIds: uniqueStrings([...(editState.resultAssetIds ?? []), asset.id]),
      });
      pushToast({ tone: 'success', title: '已生成合成图层', detail: '当前可见图层已保存为新的结果图层。' });
    } catch (error) {
      pushToast({
        tone: 'error',
        title: '生成合成图层失败',
        detail: error instanceof Error ? error.message : '无法保存当前合成结果。',
      });
    }
  }

  function snapshotForCurrentMask(createdAt = new Date().toISOString()): {
    state: CanvasImageEditState;
    snapshotId?: string;
  } {
    return snapshotImageRefineMask(editState, {
      dataUrl: maskPaintDataUrl,
      hasPaint: maskHasPaint,
      width: maskCanvasWidth,
      height: maskCanvasHeight,
      snapshotName: `蒙版 ${maskSnapshots.length + 1}`,
      createdAt,
      createSnapshotId: () => createWorkflowId('image-edit-mask'),
    });
  }

  function saveCurrentMaskSnapshot() {
    if (!maskPaintDataUrl || !maskHasPaint) {
      pushToast({ tone: 'info', title: '当前没有可保存的蒙版' });
      return;
    }
    const { state, snapshotId } = snapshotForCurrentMask();
    commitEditState(state);
    const snapshot = state.maskSnapshots?.find((candidate) => candidate.id === snapshotId);
    pushToast({
      tone: 'success',
      title: snapshot ? '已保存蒙版' : '已选中已有蒙版',
      detail: snapshot?.name,
    });
  }

  function restoreMaskSnapshot(snapshotId: string) {
    const result = restoreImageRefineMaskSnapshot(editState, snapshotId, {
      createDraftId: () => createWorkflowId('image-edit-mask-draft'),
      draftName: '蒙版草稿',
      createdAt: new Date().toISOString(),
    });
    if (!result.snapshot || !result.state) {
      return;
    }
    setMaskPaintDataUrl(result.snapshot.dataUrl);
    setMaskHasPaint(true);
    setMaskSeedDataUrl(result.snapshot.dataUrl);
    setMaskVisible(true);
    setMaskResetKey((value) => value + 1);
    commitEditState(result.state, { recordHistory: false });
  }

  function deleteMaskSnapshot(snapshotId: string) {
    commitEditState(deleteImageRefineMaskSnapshot(editState, snapshotId));
    pushToast({ tone: 'success', title: '已删除蒙版快照' });
  }

  async function invertCurrentMask() {
    if (!maskPaintDataUrl || !maskHasPaint) {
      return;
    }
    try {
      const inverted = await invertMaskPaintDataUrl({
        paintDataUrl: maskPaintDataUrl,
        width: maskCanvasWidth,
        height: maskCanvasHeight,
      });
      setMaskPaintDataUrl(inverted);
      setMaskHasPaint(true);
      setMaskSeedDataUrl(inverted);
      setMaskVisible(true);
      setMaskResetKey((value) => value + 1);
      commitEditState(setImageRefineMaskDraft(editState, {
        id: createWorkflowId('image-edit-mask-draft'),
        name: '蒙版草稿',
        dataUrl: inverted,
        width: maskCanvasWidth,
        height: maskCanvasHeight,
        createdAt: new Date().toISOString(),
        activeMaskSnapshotId: undefined,
      }), { recordHistory: false });
      pushToast({ tone: 'success', title: '已反选蒙版' });
    } catch (error) {
      pushToast({
        tone: 'error',
        title: '反选蒙版失败',
        detail: error instanceof Error ? error.message : '无法处理当前蒙版。',
      });
    }
  }

  async function resolveImageEditAsset(assetId: string) {
    const cached = assetById.get(assetId);
    if (cached) {
      return cached;
    }
    const asset = await getCachedCanvasImageAsset(assetId);
    if (asset) {
      setAssetById((current) => new Map(current).set(asset.id, asset));
    }
    return asset;
  }

  async function loadRevisionAssets(revision: CanvasImageEditRevision) {
    const [beforeAsset, afterAsset] = await Promise.all([
      resolveImageEditAsset(revision.beforeAssetId),
      resolveImageEditAsset(revision.afterAssetId),
    ]);
    if (!beforeAsset || !afterAsset) {
      pushToast({
        tone: 'error',
        title: '版本图片资产缺失',
        detail: '无法继续对比、回滚或使用该版本。建议检查本地缓存是否被清理。',
      });
      return undefined;
    }
    return { beforeAsset, afterAsset };
  }

  async function compareRevision(revisionId: string) {
    const revision = revisions.find((candidate) => candidate.id === revisionId);
    if (!revision) {
      return;
    }
    const assets = await loadRevisionAssets(revision);
    if (!assets) {
      return;
    }
    setEditMode('whole');
    setRevisionCompare({
      beforeAssetId: assets.beforeAsset.id,
      afterAssetId: assets.afterAsset.id,
    });
    setCompareEnabled(true);
    setCompareValue(50);
    commitEditState(activateImageRefineRevision(editState, revision.id), { recordHistory: false });
  }

  async function rollbackRevision(revisionId: string) {
    const revision = revisions.find((candidate) => candidate.id === revisionId);
    if (!revision) {
      return;
    }
    const assets = await loadRevisionAssets(revision);
    if (!assets) {
      return;
    }

    const rollbackLayer = createLayer(
      assets.beforeAsset.id,
      `回滚 ${compactDateLabel(revision.createdAt)}`,
    );
    commitEditState(rollbackImageRefineRevision(editState, {
      revisionId: revision.id,
      afterAssetId: assets.afterAsset.id,
      rollbackLayer,
    }));
    setCompareEnabled(false);
    setRevisionCompare(undefined);
    pushToast({ tone: 'success', title: '已回滚到修改前状态', detail: '结果图层已隐藏，可在图层面板重新显示。' });
  }

  async function useRevisionResult(revisionId: string) {
    const revision = revisions.find((candidate) => candidate.id === revisionId);
    if (!revision) {
      return;
    }
    const assets = await loadRevisionAssets(revision);
    if (!assets) {
      return;
    }

    const nextState = useImageRefineRevisionResult(editState, {
      revisionId: revision.id,
      afterAssetId: assets.afterAsset.id,
      createResultLayer: () => createLayer(
        assets.afterAsset.id,
        `版本结果 ${compactDateLabel(revision.createdAt)}`,
      ),
    });
    setEditHistory((history) => pushImageEditHistory(history, editState));
    setEditState(nextState);
    setRevisionCompare(undefined);
    onPatchNode(node.id, {
      assetId: assets.afterAsset.id,
      outputAssetIds: uniqueStrings([...(node.outputAssetIds ?? []), assets.afterAsset.id]),
      imageEditState: nextState,
    }, { undo: true });
    pushToast({ tone: 'success', title: '已使用该版本结果' });
  }

  async function downloadImageEditWorkflowJson() {
    const referencedAssetIds = imageRefineWorkflowAssetIds(editState);
    const assetsWithIds = await Promise.all(referencedAssetIds.map(async (assetId) => ({
      assetId,
      asset: await resolveImageEditAsset(assetId),
    })));
    const missingAssetIds = missingImageRefineWorkflowAssetIds(assetsWithIds);
    if (missingAssetIds.length) {
      pushToast({
        tone: 'error',
        title: '导出失败：图片资产缺失',
        detail: `缺少 ${missingAssetIds.length} 个图片资产，无法生成完整工作流。`,
      });
      return;
    }
    const assets = resolvedImageRefineWorkflowAssets(assetsWithIds);
    const exportPayload = createImageRefineWorkflowExportPayload({
      node,
      prompt,
      editState,
      assets,
      provider: selectedProvider,
      selectedModel,
      controls: {
        aspectRatio,
        imageSize,
        editMode,
      },
    });

    downloadJson(exportPayload, `${safeDownloadName(node.title || 'image-edit-workflow')}.json`);
    pushToast({ tone: 'success', title: '已导出工作流 JSON', detail: '导出文件不包含 Provider API Key。' });
  }

  function handleProviderChange(providerId: string) {
    const provider = imageProviders.find((candidate) => candidate.id === providerId);
    setSelectedProviderId(providerId);
    if (provider?.model) {
      setSelectedModel(canonicalImageEditModel(provider, provider.model, imageSize));
    }
  }

  const activeProviderReady = providerReady(selectedProvider);
  const fallbackMaskDimensions = resolveImageGenerationDimensions(aspectRatio, '1K');
  const maskCanvasWidth = baseAsset?.width ?? baseAsset?.previewWidth ?? baseAsset?.thumbnailWidth ?? fallbackMaskDimensions?.width ?? 1024;
  const maskCanvasHeight = baseAsset?.height ?? baseAsset?.previewHeight ?? baseAsset?.thumbnailHeight ?? fallbackMaskDimensions?.height ?? 1024;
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

          <main className="image-edit-stage-shell">
            <ImageEditStageToolbar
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
              hasActiveLayer={Boolean(activeLayer)}
              activeLayerLocked={activeLayerLocked}
              uploading={uploading}
              onToggleMaskVisible={() => setMaskVisible((visible) => !visible)}
              onSaveMaskSnapshot={saveCurrentMaskSnapshot}
              onInvertMask={() => void invertCurrentMask()}
              onToggleCompare={() => {
                setRevisionCompare(undefined);
                setCompareEnabled((enabled) => !enabled);
              }}
              onResetActiveLayerTransform={resetActiveLayerTransform}
            />

            <dl className="image-edit-compact-transform-panel" aria-label="图层变换">
              <div className="image-edit-transform-panel">
                <dt>图层变换</dt>
                <dd>{renderTransformControls()}</dd>
              </div>
            </dl>

            <div ref={stageViewportRef} className="image-edit-stage-viewport">
              <section
                ref={stageRef}
                className={`image-edit-stage ${maskMode ? 'is-mask-mode' : ''} ${showCompare ? 'is-compare-mode' : ''} ${activeLayerLocked ? 'is-transform-locked' : 'is-transformable'}`.trim()}
                style={stageStyle}
                onPointerDown={handleStagePointerDown}
                onPointerMove={handleStagePointerMove}
                onPointerUp={finishStageTransformGesture}
                onPointerCancel={finishStageTransformGesture}
              >
                {assetError ? (
                  <div className="image-edit-stage-empty">
                    <ImageIcon size={28} />
                    <strong>{assetError}</strong>
                  </div>
                ) : showCompare ? (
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
                      onChange={(event) => setCompareValue(Number(event.target.value))}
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
                      {revisionCompare ? '版本对比' : '前后对比'} {compareValue}%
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
                      onMaskChange={handleMaskChange}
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
                      onClick={() => {
                        const layer = editState.layers.find((candidate) => candidate.assetId === asset.id);
                        if (layer) {
                          selectLayer(layer.id);
                        }
                      }}
                    >
                      <img src={asset.thumbnailDataUrl ?? asset.previewDataUrl ?? asset.dataUrl} alt="" />
                    </button>
                    <button
                      className="image-edit-history-output"
                      type="button"
                      title="设为节点输出"
                      disabled={node.assetId === asset.id}
                      onClick={() => setAssetAsOutput(asset.id, asset.name)}
                    >
                      <Check size={12} />
                    </button>
                  </div>
                ))}
              </div>
            ) : null}
          </main>

          <aside className="image-edit-property-panel">
            <header>
              <span>属性</span>
              <strong>{activeLayer?.name ?? '未选中'}</strong>
            </header>
            <dl>
              <div>
                <dt>当前模式</dt>
                <dd>{currentModeLabel}</dd>
              </div>
              <div>
                <dt>局部蒙版</dt>
                <dd>{maskStatusLabel}</dd>
              </div>
              <ImageEditMaskManager
                maskMode={maskMode}
                maskVisible={maskVisible}
                maskHasPaint={maskHasPaint}
                hasDraftMask={Boolean(editState.draftMask)}
                snapshots={maskSnapshots}
                activeSnapshotId={activeMaskSnapshot?.id}
                formatDate={compactDateLabel}
                onToggleVisible={() => setMaskVisible((visible) => !visible)}
                onSaveSnapshot={saveCurrentMaskSnapshot}
                onInvertMask={() => void invertCurrentMask()}
                onClearMask={clearMask}
                onRestoreSnapshot={restoreMaskSnapshot}
                onDeleteSnapshot={deleteMaskSnapshot}
              />
              <div className="image-edit-transform-panel">
                <dt>图层变换</dt>
                <dd>{renderTransformControls()}</dd>
              </div>
              <div>
                <dt>Provider 能力</dt>
                <dd>
                  <span className={`image-edit-capability ${providerCapabilities.nativeMask ? 'is-native' : 'is-fallback'}`}>
                    {providerCapabilities.label}
                  </span>
                  {providerCapabilities.detail}
                </dd>
              </div>
              <div>
                <dt>历史栈</dt>
                <dd>{editHistory.past.length} 撤销 / {editHistory.future.length} 重做</dd>
              </div>
              <ImageEditRevisionManager
                revisions={revisions}
                activeRevisionId={editState.activeRevisionId}
                formatEditMode={editModeLabel}
                formatDate={compactDateLabel}
                onCompareRevision={(revisionId) => void compareRevision(revisionId)}
                onRollbackRevision={(revisionId) => void rollbackRevision(revisionId)}
                onUseRevisionResult={(revisionId) => void useRevisionResult(revisionId)}
              />
              <div>
                <dt>图层尺寸</dt>
                <dd>{assetDimensionLabel(activeAsset)}</dd>
              </div>
              <div>
                <dt>透明度</dt>
                <dd>{activeLayer ? `${Math.round(activeLayer.opacity * 100)}%` : '-'}</dd>
              </div>
              <div>
                <dt>快捷键</dt>
                <dd>Ctrl+Z / Ctrl+Y，B/E 切换画笔，方向键移动图层。</dd>
              </div>
              <div>
                <dt>节点输出</dt>
                <dd>{activeLayerIsOutput ? '当前图层' : (node.assetId?.slice(0, 18) ?? '-')}</dd>
              </div>
              <div>
                <dt>图层资产</dt>
                <dd>{activeLayer?.assetId.slice(0, 18) ?? '-'}</dd>
              </div>
            </dl>
          </aside>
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
