import {
  Check,
  Download,
  Eye,
  EyeOff,
  FileJson,
  History,
  Image as ImageIcon,
  Layers,
  Loader2,
  Maximize2,
  Move,
  PanelRight,
  Redo2,
  RotateCcw,
  RotateCw,
  Save,
  Trash2,
  Undo2,
  WandSparkles,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent } from 'react';
import {
  cloneImageEditState,
  createImageEditHistory,
  pushImageEditHistory,
  redoImageEditHistory,
  undoImageEditHistory,
} from '../../../canvas/imageEditing/editHistory';
import { composeImageEditLayers } from '../../../canvas/imageEditing/layerComposer';
import {
  imageLayerTransformCss,
  imageLayerTransformSummary,
  normalizeImageLayerTransform,
  serializeImageLayerTransform,
} from '../../../canvas/imageEditing/layerTransform';
import { createOpenAIEditMaskFromPaint, invertMaskPaintDataUrl } from '../../../canvas/imageEditing/maskCanvas';
import { getImageEditProviderCapabilities } from '../../../canvas/imageEditing/providerCapabilities';
import { generateImage } from '../../../services/imageGeneration';
import { resolveImageGenerationDimensions } from '../../../services/imageDimensions';
import type { GenerateImageInput, ImageGenerationSize } from '../../../services/llm';
import { OPENAI_IMAGE_MODELS, normalizeOpenAIImageModel } from '../../../services/llm/openaiImageModels';
import { cacheCanvasImageAsset, getCachedCanvasImageAsset } from '../../../stores/canvasAssetStore';
import { createWorkflowId } from '../../../store/workflowStore';
import { useToastStore } from '../../../store/toastStore';
import type {
  CanvasGenerationConfig,
  CanvasImageEditLayer,
  CanvasImageEditLayerBlendMode,
  CanvasImageEditMaskSnapshot,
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

interface StageViewportSize {
  width: number;
  height: number;
}

const IMAGE_EDIT_STAGE_MAX_WIDTH = 760;
const IMAGE_EDIT_STAGE_BORDER_SIZE = 16;

function uniqueStrings(values: Array<string | undefined>) {
  return Array.from(new Set(values.map((value) => value?.trim()).filter(Boolean) as string[]));
}

function sourceAssetIdsForNode(node: CanvasNodeData) {
  return uniqueStrings([
    node.assetId,
    ...(node.outputAssetIds ?? []),
  ]);
}

function createLayerName(index: number, assetId: string, node: CanvasNodeData) {
  if (index === 0) {
    return node.title?.trim() ? '当前图片图层' : '原始图层';
  }
  return assetId === node.assetId ? '当前图片图层' : `输出图层 ${index + 1}`;
}

function createLayer(assetId: string, name: string, locked = false): CanvasImageEditLayer {
  return {
    id: createWorkflowId('image-edit-layer'),
    assetId,
    name,
    visible: true,
    opacity: 1,
    locked,
    createdAt: new Date().toISOString(),
  };
}

function initialEditStateForNode(node: CanvasNodeData): CanvasImageEditState {
  if (node.imageEditState?.layers?.length) {
    return {
      layers: node.imageEditState.layers,
      activeLayerId: node.imageEditState.activeLayerId ?? node.imageEditState.layers.at(-1)?.id,
      resultAssetIds: node.imageEditState.resultAssetIds ?? [],
      draftMask: node.imageEditState.draftMask,
      maskSnapshots: node.imageEditState.maskSnapshots ?? [],
      activeMaskSnapshotId: node.imageEditState.activeMaskSnapshotId,
      revisions: node.imageEditState.revisions ?? [],
      activeRevisionId: node.imageEditState.activeRevisionId,
    };
  }

  const sourceAssetIds = sourceAssetIdsForNode(node);
  const layers = sourceAssetIds.map((assetId, index) => (
    createLayer(assetId, createLayerName(index, assetId, node), index === 0)
  ));
  return {
    layers,
    activeLayerId: layers.at(-1)?.id,
    resultAssetIds: [],
    draftMask: undefined,
    maskSnapshots: [],
    revisions: [],
  };
}

function dataUrlMimeType(dataUrl: string, fallback = 'image/png') {
  return dataUrl.match(/^data:([^;,]+);base64,/)?.[1] ?? fallback;
}

function generatedImagesFromResult(result: Awaited<ReturnType<typeof generateImage>>) {
  if (result.images?.length) {
    return result.images;
  }
  if (!result.imageDataUrl) {
    return [];
  }
  return [{
    dataUrl: result.imageDataUrl,
    mimeType: result.mimeType ?? dataUrlMimeType(result.imageDataUrl),
    width: result.width,
    height: result.height,
  }];
}

function selectedProviderForNode(
  node: CanvasNodeData,
  imageProviders: ImageProviderConfig[],
  activeImageProviderId?: string,
) {
  const configured = imageProviders.find((provider) => provider.id === node.generationConfig?.providerId);
  return configured ??
    imageProviders.find((provider) => provider.id === activeImageProviderId) ??
    imageProviders[0];
}

function providerReady(provider?: ImageProviderConfig) {
  return Boolean(provider?.baseUrl.trim() && provider.apiKey.trim() && provider.model.trim());
}

function canonicalGeminiImageModel(model?: string) {
  const cleanModel = model?.trim() ?? '';
  const compactModel = cleanModel.toLowerCase().replace(/[\s_-]+/g, '');
  if (
    compactModel === 'nanobanana2' ||
    compactModel === 'gemini3.1flashimagepreview' ||
    compactModel === 'gemini31flashimagepreview' ||
    compactModel === 'gemini2.5flashimage' ||
    compactModel === 'gemini25flashimage'
  ) {
    return 'nanobanana2';
  }
  if (compactModel === 'nanobananapro' || compactModel === 'gemini3proimagepreview') {
    return 'nano-banana-pro';
  }
  return cleanModel;
}

function canonicalImageEditModel(
  provider: ImageProviderConfig | undefined,
  model?: string,
  imageSize?: ImageGenerationSize,
) {
  if (provider?.type === 'gemini') {
    return canonicalGeminiImageModel(model);
  }
  if (provider?.type === 'openai') {
    const normalized = normalizeOpenAIImageModel(model, imageSize);
    return OPENAI_IMAGE_MODELS.includes(normalized as (typeof OPENAI_IMAGE_MODELS)[number])
      ? normalized
      : OPENAI_IMAGE_MODELS[0];
  }
  return model?.trim() ?? '';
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

function stageImageSource(asset: ImageAssetRecord) {
  return asset.previewDataUrl ?? asset.thumbnailDataUrl ?? asset.dataUrl;
}

function imageAssetDisplaySize(asset?: ImageAssetRecord): StageViewportSize | undefined {
  const width = asset?.width ?? asset?.previewWidth ?? asset?.thumbnailWidth;
  const height = asset?.height ?? asset?.previewHeight ?? asset?.thumbnailHeight;
  if (!width || !height) {
    return undefined;
  }
  return {
    width,
    height,
  };
}

function fitStageToViewport(
  imageSize: StageViewportSize | undefined,
  viewportSize: StageViewportSize,
) {
  if (!imageSize || !viewportSize.width || !viewportSize.height) {
    return undefined;
  }
  const availableWidth = Math.max(1, Math.min(viewportSize.width, IMAGE_EDIT_STAGE_MAX_WIDTH) - IMAGE_EDIT_STAGE_BORDER_SIZE);
  const availableHeight = Math.max(1, viewportSize.height - IMAGE_EDIT_STAGE_BORDER_SIZE);
  const scale = Math.min(availableWidth / imageSize.width, availableHeight / imageSize.height);
  if (!Number.isFinite(scale) || scale <= 0) {
    return undefined;
  }
  return {
    width: Math.max(1, Math.floor(imageSize.width * scale)),
    height: Math.max(1, Math.floor(imageSize.height * scale)),
  };
}

function clampNumber(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function nextTransform(
  transform: CanvasImageEditLayerTransform | undefined,
  patch: Partial<CanvasImageEditLayerTransform>,
) {
  return serializeImageLayerTransform({
    ...normalizeImageLayerTransform(transform),
    ...patch,
  });
}

function downloadDataUrl(dataUrl: string, filename: string) {
  const anchor = document.createElement('a');
  anchor.href = dataUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

function downloadJson(value: unknown, filename: string) {
  const dataUrl = `data:application/json;charset=utf-8,${encodeURIComponent(JSON.stringify(value, null, 2))}`;
  downloadDataUrl(dataUrl, filename);
}

function rangeProgressStyle(value: number, min: number, max: number): CSSProperties {
  const progress = ((value - min) / (max - min)) * 100;
  return { '--range-progress': `${Math.min(100, Math.max(0, progress))}%` } as CSSProperties;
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

function safeDownloadName(value: string) {
  return value.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'image-edit-workflow';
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
    const layerAssetIds = uniqueStrings(editState.layers.map((layer) => layer.assetId));
    const revisionAssetIds = uniqueStrings((editState.revisions ?? []).flatMap((revision) => [
      revision.beforeAssetId,
      revision.afterAssetId,
    ]));
    const assetIds = uniqueStrings([
      ...layerAssetIds,
      ...(editState.resultAssetIds ?? []),
      ...revisionAssetIds,
    ]);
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
    const draftMask = dataUrl && hasPaint
      ? {
          id: currentState.draftMask?.id ?? createWorkflowId('image-edit-mask-draft'),
          name: '蒙版草稿',
          dataUrl,
          width: size.width,
          height: size.height,
          createdAt: new Date().toISOString(),
        }
      : undefined;
    const nextState = cloneImageEditState({
      ...currentState,
      draftMask,
      activeMaskSnapshotId: dataUrl && hasPaint ? currentState.activeMaskSnapshotId : undefined,
    });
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
    commitEditState({
      ...currentState,
      draftMask: undefined,
      activeMaskSnapshotId: undefined,
    }, { recordHistory: false });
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
    commitEditState({
      ...editState,
      activeLayerId: layerId,
    }, { recordHistory: false });
  }

  function toggleLayer(layerId: string) {
    const nextLayers = editState.layers.map((layer) => (
      layer.id === layerId ? { ...layer, visible: !layer.visible } : layer
    ));
    commitEditState({ ...editState, layers: nextLayers });
  }

  function toggleLayerLock(layerId: string) {
    const nextLayers = editState.layers.map((layer) => (
      layer.id === layerId ? { ...layer, locked: layer.locked ? undefined : true } : layer
    ));
    commitEditState({ ...editState, layers: nextLayers });
  }

  function changeLayerOpacity(layerId: string, opacity: number, options?: { recordHistory?: boolean }) {
    const nextOpacity = Math.min(Math.max(opacity, 0), 1);
    const nextLayers = editState.layers.map((layer) => (
      layer.id === layerId ? { ...layer, opacity: nextOpacity } : layer
    ));
    commitEditState({ ...editState, layers: nextLayers }, options);
  }

  function changeLayerBlendMode(layerId: string, blendMode: CanvasImageEditLayerBlendMode) {
    const nextLayers = editState.layers.map((layer) => (
      layer.id === layerId ? { ...layer, blendMode: blendMode === 'normal' ? undefined : blendMode } : layer
    ));
    commitEditState({ ...editState, layers: nextLayers });
  }

  function removeLayer(layerId: string) {
    if (editState.layers.length <= 1) {
      return;
    }
    const nextLayers = editState.layers.filter((layer) => layer.id !== layerId || layer.locked);
    const nextActiveLayerId = nextLayers.some((layer) => layer.id === editState.activeLayerId)
      ? editState.activeLayerId
      : nextLayers.at(-1)?.id;
    commitEditState({
      ...editState,
      layers: nextLayers,
      activeLayerId: nextActiveLayerId,
    });
  }

  function renameLayer(layerId: string, name: string) {
    const cleanName = name.trim();
    const currentLayer = editState.layers.find((layer) => layer.id === layerId);
    if (!cleanName || currentLayer?.name === cleanName) {
      return;
    }
    const nextLayers = editState.layers.map((layer) => (
      layer.id === layerId ? { ...layer, name: cleanName } : layer
    ));
    commitEditState({ ...editState, layers: nextLayers });
  }

  function duplicateLayer(layerId: string) {
    const layerIndex = editState.layers.findIndex((layer) => layer.id === layerId);
    const sourceLayer = editState.layers[layerIndex];
    if (!sourceLayer) {
      return;
    }

    const duplicateLayer: CanvasImageEditLayer = {
      ...sourceLayer,
      id: createWorkflowId('image-edit-layer'),
      name: `${sourceLayer.name.replace(/\s+副本(?:\s+\d+)?$/, '')} 副本`,
      locked: false,
      createdAt: new Date().toISOString(),
    };
    const nextLayers = [...editState.layers];
    nextLayers.splice(layerIndex + 1, 0, duplicateLayer);
    commitEditState({
      ...editState,
      layers: nextLayers,
      activeLayerId: duplicateLayer.id,
    });
  }

  function moveLayer(layerId: string, direction: ImageLayerMoveDirection) {
    const layerIndex = editState.layers.findIndex((layer) => layer.id === layerId);
    const sourceLayer = editState.layers[layerIndex];
    const targetIndex = direction === 'up' ? layerIndex + 1 : layerIndex - 1;
    const targetLayer = editState.layers[targetIndex];
    if (!sourceLayer || sourceLayer.locked || !targetLayer || targetLayer.locked) {
      return;
    }

    const nextLayers = [...editState.layers];
    nextLayers[layerIndex] = targetLayer;
    nextLayers[targetIndex] = sourceLayer;
    commitEditState({
      ...editState,
      layers: nextLayers,
      activeLayerId: sourceLayer.id,
    });
  }

  function setLayerTransform(
    layerId: string,
    transform: CanvasImageEditLayerTransform | undefined,
    options?: { recordHistory?: boolean },
  ) {
    const currentState = editStateRef.current ?? editState;
    const nextLayers = currentState.layers.map((layer) => (
      layer.id === layerId
        ? { ...layer, transform: serializeImageLayerTransform(transform) }
        : layer
    ));
    commitEditState({
      ...currentState,
      layers: nextLayers,
      activeLayerId: layerId,
    }, options);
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
      pushToast({ tone: 'error', title: '图片模型未配置完整', detail: '请先配置图片 Provider 的 Base URL、API Key 和模型。' });
      return;
    }
    if (!layerAssets.length) {
      pushToast({ tone: 'error', title: '没有可编辑图层', detail: '请先上传或选择包含图片的节点。' });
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
      const composed = await composeImageEditLayers(layerAssets);
      const maskImage = editMode !== 'whole' && maskPaintDataUrl
        ? {
            name: 'edit-mask.png',
            mimeType: 'image/png' as const,
            dataUrl: await createOpenAIEditMaskFromPaint({
              paintDataUrl: maskPaintDataUrl,
              width: composed.width,
              height: composed.height,
            }),
          }
        : undefined;
      if (editMode !== 'whole' && !maskImage) {
        throw new Error('请先在画面上涂出需要修改的局部区域。');
      }
      if (maskImage && !providerCapabilities.nativeMask) {
        pushToast({
          tone: 'info',
          title: '当前通道将降级处理蒙版',
          detail: providerCapabilities.detail,
        });
      }
      const result = await generateImage(provider, {
        prompt: promptForEditMode(modelPrompt, editMode),
        model: canonicalImageEditModel(provider, selectedModel || provider.model, imageSize),
        aspectRatio,
        imageSize,
        count: 1,
        outputFit: 'cover',
        editMode,
        maskImage,
        referenceImages: [{
          name: `${node.title || 'image'}-composition.png`,
          mimeType: composed.mimeType,
          dataUrl: composed.dataUrl,
        }],
      });
      if (!result.ok) {
        throw new Error(result.error || '图片模型没有返回结果。');
      }

      const images = generatedImagesFromResult(result);
      if (!images.length) {
        throw new Error('图片模型没有返回图片数据。');
      }

      const createdAt = new Date().toISOString();
      const beforeAsset = await ensureImageAssetPreview({
        id: createAssetId('image-edit-before'),
        name: `${node.title || '图片'}-修改前.png`,
        mimeType: composed.mimeType,
        dataUrl: composed.dataUrl,
        width: composed.width,
        height: composed.height,
        createdAt,
      });
      await saveImageAsset(beforeAsset);
      cacheCanvasImageAsset(beforeAsset);

      const assets = await Promise.all(images.map(async (image, index) => {
        const asset = await ensureImageAssetPreview({
          id: createAssetId('image-edit-result'),
          name: `${node.title || '图片'}-精修-${index + 1}.png`,
          mimeType: image.mimeType ?? dataUrlMimeType(image.dataUrl),
          dataUrl: image.dataUrl,
          width: image.width,
          height: image.height,
          createdAt,
        });
        await saveImageAsset(asset);
        cacheCanvasImageAsset(asset);
        return asset;
      }));

      setAssetById((current) => {
        const next = new Map(current);
        next.set(beforeAsset.id, beforeAsset);
        assets.forEach((asset) => next.set(asset.id, asset));
        return next;
      });

      const maskRevisionBase = editMode !== 'whole'
        ? snapshotForCurrentMask(createdAt)
        : { state: editState, snapshotId: undefined };
      const resultLayers = assets.map((asset, index) => (
        createLayer(asset.id, assets.length > 1 ? `改图结果 ${index + 1}` : '改图结果')
      ));
      const resultAssetIds = assets.map((asset) => asset.id);
      const model = canonicalImageEditModel(provider, result.model || selectedModel || provider.model, imageSize);
      const newRevisions: CanvasImageEditRevision[] = assets.map((asset) => ({
        id: createWorkflowId('image-edit-revision'),
        beforeAssetId: beforeAsset.id,
        afterAssetId: asset.id,
        prompt: modelPrompt,
        editMode,
        providerLabel: provider.label,
        model,
        maskSnapshotId: maskRevisionBase.snapshotId,
        createdAt: asset.createdAt || createdAt,
      }));
      const baseEditState = maskRevisionBase.state;
      const nextEditState: CanvasImageEditState = {
        ...baseEditState,
        layers: [...baseEditState.layers, ...resultLayers],
        activeLayerId: resultLayers.at(-1)?.id ?? baseEditState.activeLayerId,
        resultAssetIds: uniqueStrings([...(baseEditState.resultAssetIds ?? []), ...resultAssetIds]),
        revisions: [...(baseEditState.revisions ?? []), ...newRevisions].slice(-30),
        activeRevisionId: newRevisions.at(-1)?.id ?? baseEditState.activeRevisionId,
      };
      const historyItems = assets.map((asset) => ({
        id: createWorkflowId('history'),
        assetId: asset.id,
        providerLabel: provider.label,
        model,
        prompt: modelPrompt,
        aspectRatio,
        imageSize,
        createdAt: asset.createdAt || createdAt,
        status: 'success' as const,
      }));
      const outputAssetIds = uniqueStrings([
        ...(node.outputAssetIds ?? []),
        ...resultAssetIds,
      ]);

      setEditHistory((history) => pushImageEditHistory(history, editState));
      setEditState(nextEditState);
      onPatchNode(node.id, {
        assetId: resultAssetIds[0],
        outputAssetIds,
        imageEditState: nextEditState,
        generationConfig: {
          ...(node.generationConfig ?? {
            mode: 'image' as const,
            providerId: provider.id,
            model,
            aspectRatio,
            imageSize,
            count: 1,
            strength: 85,
          }),
          mode: 'image',
          providerId: provider.id,
          model,
          aspectRatio,
          imageSize,
        },
        generationHistory: [...historyItems, ...(node.generationHistory ?? [])].slice(0, 30),
        prompt: modelPrompt,
        status: 'success',
        error: undefined,
      }, { undo: true });
      pushToast({ tone: 'success', title: '精修完成', detail: '结果已保存为当前节点的新图层。' });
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
    onPatchNode(node.id, {
      assetId,
      outputAssetIds: uniqueStrings([...(node.outputAssetIds ?? []), assetId]),
      imageEditState: editState,
    }, { undo: true });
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
    if (!maskPaintDataUrl || !maskHasPaint) {
      return { state: editState };
    }

    const existing = maskSnapshots.find((snapshot) => (
      snapshot.dataUrl === maskPaintDataUrl &&
      snapshot.width === maskCanvasWidth &&
      snapshot.height === maskCanvasHeight
    ));
    if (existing) {
      return {
        state: {
          ...editState,
          activeMaskSnapshotId: existing.id,
        },
        snapshotId: existing.id,
      };
    }

    const snapshot: CanvasImageEditMaskSnapshot = {
      id: createWorkflowId('image-edit-mask'),
      name: `蒙版 ${maskSnapshots.length + 1}`,
      dataUrl: maskPaintDataUrl,
      width: maskCanvasWidth,
      height: maskCanvasHeight,
      createdAt,
    };

    return {
      state: {
        ...editState,
        maskSnapshots: [...maskSnapshots, snapshot].slice(-24),
        activeMaskSnapshotId: snapshot.id,
      },
      snapshotId: snapshot.id,
    };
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
    const snapshot = maskSnapshots.find((candidate) => candidate.id === snapshotId);
    if (!snapshot) {
      return;
    }
    setMaskPaintDataUrl(snapshot.dataUrl);
    setMaskHasPaint(true);
    setMaskSeedDataUrl(snapshot.dataUrl);
    setMaskVisible(true);
    setMaskResetKey((value) => value + 1);
    commitEditState({
      ...editState,
      draftMask: {
        ...snapshot,
        id: createWorkflowId('image-edit-mask-draft'),
        name: '蒙版草稿',
        createdAt: new Date().toISOString(),
      },
      activeMaskSnapshotId: snapshot.id,
    }, { recordHistory: false });
  }

  function deleteMaskSnapshot(snapshotId: string) {
    const nextSnapshots = maskSnapshots.filter((snapshot) => snapshot.id !== snapshotId);
    commitEditState({
      ...editState,
      maskSnapshots: nextSnapshots,
      activeMaskSnapshotId: editState.activeMaskSnapshotId === snapshotId ? undefined : editState.activeMaskSnapshotId,
    });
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
      commitEditState({
        ...editState,
        draftMask: {
          id: createWorkflowId('image-edit-mask-draft'),
          name: '蒙版草稿',
          dataUrl: inverted,
          width: maskCanvasWidth,
          height: maskCanvasHeight,
          createdAt: new Date().toISOString(),
        },
        activeMaskSnapshotId: undefined,
      }, { recordHistory: false });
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
    commitEditState({
      ...editState,
      activeRevisionId: revision.id,
    }, { recordHistory: false });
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
    const nextLayers = editState.layers.map((layer) => (
      layer.assetId === assets.afterAsset.id ? { ...layer, visible: false } : layer
    ));
    commitEditState({
      ...editState,
      layers: [...nextLayers, rollbackLayer],
      activeLayerId: rollbackLayer.id,
      activeRevisionId: revision.id,
    });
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

    const existingLayer = editState.layers.find((layer) => layer.assetId === assets.afterAsset.id);
    const resultLayer = existingLayer ?? createLayer(
      assets.afterAsset.id,
      `版本结果 ${compactDateLabel(revision.createdAt)}`,
    );
    const nextLayers = existingLayer
      ? editState.layers.map((layer) => (
          layer.id === existingLayer.id ? { ...layer, visible: true } : layer
        ))
      : [...editState.layers, resultLayer];
    const nextState: CanvasImageEditState = {
      ...editState,
      layers: nextLayers,
      activeLayerId: resultLayer.id,
      activeRevisionId: revision.id,
      resultAssetIds: uniqueStrings([...(editState.resultAssetIds ?? []), assets.afterAsset.id]),
    };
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
    const referencedAssetIds = uniqueStrings([
      ...editState.layers.map((layer) => layer.assetId),
      ...(editState.resultAssetIds ?? []),
      ...revisions.flatMap((revision) => [revision.beforeAssetId, revision.afterAssetId]),
    ]);
    const assetsWithIds = await Promise.all(referencedAssetIds.map(async (assetId) => ({
      assetId,
      asset: await resolveImageEditAsset(assetId),
    })));
    const missingAssetIds = assetsWithIds
      .filter((item) => !item.asset)
      .map((item) => item.assetId);
    if (missingAssetIds.length) {
      pushToast({
        tone: 'error',
        title: '导出失败：图片资产缺失',
        detail: `缺少 ${missingAssetIds.length} 个图片资产，无法生成完整工作流。`,
      });
      return;
    }
    const assets = assetsWithIds
      .map((item) => item.asset)
      .filter((asset): asset is ImageAssetRecord => Boolean(asset))
      .map((asset) => ({
        id: asset.id,
        name: asset.name,
        mimeType: asset.mimeType,
        width: asset.width,
        height: asset.height,
        createdAt: asset.createdAt,
        dataUrl: asset.dataUrl,
        previewDataUrl: asset.previewDataUrl,
        thumbnailDataUrl: asset.thumbnailDataUrl,
      }));

    downloadJson({
      format: 'canvas-image-edit-workflow',
      version: 1,
      exportedAt: new Date().toISOString(),
      node: {
        id: node.id,
        type: node.type,
        title: node.title,
        prompt,
        assetId: node.assetId,
        outputAssetIds: node.outputAssetIds,
        generationConfig: node.generationConfig,
      },
      imageEditState: editState,
      assets,
      provider: selectedProvider ? {
        id: selectedProvider.id,
        label: selectedProvider.label,
        type: selectedProvider.type,
        baseUrl: selectedProvider.baseUrl,
        model: selectedModel || selectedProvider.model,
        modelList: selectedProvider.modelList,
      } : undefined,
      controls: {
        aspectRatio,
        imageSize,
        editMode,
      },
    }, `${safeDownloadName(node.title || 'image-edit-workflow')}.json`);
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
        <header className="image-edit-workspace__header">
          <div className="image-edit-title">
            <span><WandSparkles size={17} /></span>
            <div>
              <strong>{node.title || '图片精修'}</strong>
              <small>图层精修 · 局部蒙版 · 前后对比</small>
            </div>
          </div>
          <div className="image-edit-header-actions">
            <button
              className="image-edit-icon-button"
              type="button"
              title="撤销图层编辑"
              disabled={!editHistory.past.length || running}
              onClick={undoEditState}
            >
              <Undo2 size={16} />
            </button>
            <button
              className="image-edit-icon-button"
              type="button"
              title="重做图层编辑"
              disabled={!editHistory.future.length || running}
              onClick={redoEditState}
            >
              <Redo2 size={16} />
            </button>
            <button type="button" onClick={setActiveLayerAsOutput} disabled={!activeLayer}>
              <Check size={15} />
              <span>{activeLayerIsOutput ? '当前节点输出' : '设为节点输出'}</span>
            </button>
            <button type="button" onClick={() => void flattenVisibleCompositionToLayer()} disabled={!layerAssets.length || running}>
              <Layers size={15} />
              <span>合成为图层</span>
            </button>
            <button className="image-edit-icon-button" type="button" title="导出工作流 JSON" onClick={() => void downloadImageEditWorkflowJson()} disabled={!editState.layers.length}>
              <FileJson size={16} />
            </button>
            <button className="image-edit-icon-button" type="button" title="下载当前合成图" onClick={() => void downloadVisibleComposition()} disabled={!layerAssets.length}>
              <Download size={16} />
            </button>
            <button className="image-edit-icon-button" type="button" title={running ? '生成中暂不可关闭' : '关闭'} disabled={running} onClick={onClose}>
              <X size={18} />
            </button>
          </div>
        </header>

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
            <div className="image-edit-stage-toolbar">
              <span>
                {maskMode ? maskStatusLabel : currentModeLabel}
                {maskMode ? ` / ${nativeMaskHint ? '原生 mask' : '参考图降级'}` : ''}
              </span>
              <span>
                <Layers size={14} />
                {editState.layers.filter((layer) => layer.visible).length} 个可见图层
              </span>
              <span>
                <PanelRight size={14} />
                {activeProviderReady ? selectedProvider?.label : 'Provider 未就绪'}
              </span>
              <div className="image-edit-stage-actions">
                {maskMode ? (
                  <>
                    <button
                      type="button"
                      className={maskVisible ? 'is-active' : ''}
                      title={maskVisible ? '隐藏蒙版显示' : '显示蒙版'}
                      onClick={() => setMaskVisible((visible) => !visible)}
                    >
                      {maskVisible ? <Eye size={14} /> : <EyeOff size={14} />}
                      <span>{maskVisible ? '蒙版显示' : '蒙版隐藏'}</span>
                    </button>
                    <button type="button" disabled={!maskHasPaint} title="保存当前蒙版" onClick={saveCurrentMaskSnapshot}>
                      <Save size={14} />
                      <span>保存蒙版</span>
                    </button>
                    <button type="button" disabled={!maskHasPaint} title="反选当前蒙版" onClick={() => void invertCurrentMask()}>
                      <RotateCcw size={14} />
                      <span>反选</span>
                    </button>
                  </>
                ) : null}
                <button
                  type="button"
                  className={compareEnabled && !maskMode ? 'is-active' : ''}
                  disabled={!compareReady || maskMode}
                  title={maskMode ? '局部/画笔模式下暂不显示前后对比' : compareReady ? '切换前后对比' : '选择结果图层后可对比原图'}
                  onClick={() => {
                    setRevisionCompare(undefined);
                    setCompareEnabled((enabled) => !enabled);
                  }}
                >
                  <PanelRight size={14} />
                  <span>对比</span>
                </button>
                <button
                  type="button"
                  disabled={!activeLayer || activeLayerLocked}
                  title="重置图层变换"
                  onClick={resetActiveLayerTransform}
                >
                  <RotateCw size={14} />
                  <span>重置</span>
                </button>
              </div>
              {uploading ? <span><Loader2 className="is-spinning" size={14} /> 正在上传</span> : null}
            </div>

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
              <div className="image-edit-mask-manager">
                <dt>蒙版管理</dt>
                <dd>
                  <div className="image-edit-inline-actions">
                    <button
                      type="button"
                      className={maskVisible ? 'is-active' : ''}
                      disabled={!maskMode}
                      title={maskVisible ? '隐藏蒙版显示' : '显示蒙版'}
                      onClick={() => setMaskVisible((visible) => !visible)}
                    >
                      {maskVisible ? <Eye size={13} /> : <EyeOff size={13} />}
                      <span>{maskVisible ? '显示中' : '已隐藏'}</span>
                    </button>
                    <button type="button" disabled={!maskHasPaint} onClick={saveCurrentMaskSnapshot}>
                      <Save size={13} />
                      <span>保存</span>
                    </button>
                    <button type="button" disabled={!maskHasPaint} onClick={() => void invertCurrentMask()}>
                      <RotateCcw size={13} />
                      <span>反选</span>
                    </button>
                    <button type="button" disabled={!maskHasPaint} onClick={clearMask}>
                      <Trash2 size={13} />
                      <span>清空</span>
                    </button>
                  </div>
                  {editState.draftMask ? (
                    <small>当前蒙版草稿已自动保存，刷新后会优先恢复。</small>
                  ) : null}
                  <div className="image-edit-mask-list">
                    {maskSnapshots.length ? (
                      maskSnapshots.slice(-5).reverse().map((snapshot) => (
                        <div
                          className={`image-edit-mask-item ${snapshot.id === activeMaskSnapshot?.id ? 'is-active' : ''}`.trim()}
                          key={snapshot.id}
                        >
                          <button type="button" title="恢复该蒙版" onClick={() => restoreMaskSnapshot(snapshot.id)}>
                            <span>{snapshot.name}</span>
                            <small>{compactDateLabel(snapshot.createdAt)}</small>
                          </button>
                          <button type="button" title="删除蒙版" onClick={() => deleteMaskSnapshot(snapshot.id)}>
                            <Trash2 size={12} />
                          </button>
                        </div>
                      ))
                    ) : (
                      <small>保存后可在这里快速恢复蒙版。</small>
                    )}
                  </div>
                </dd>
              </div>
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
              <div className="image-edit-revision-manager">
                <dt>局部修改记录</dt>
                <dd>
                  {revisions.length ? (
                    <div className="image-edit-revision-list">
                      {revisions.slice(-5).reverse().map((revision) => (
                        <article
                          className={`image-edit-revision-item ${revision.id === editState.activeRevisionId ? 'is-active' : ''}`.trim()}
                          key={revision.id}
                        >
                          <header>
                            <span>{editModeLabel(revision.editMode)}</span>
                            <small>{compactDateLabel(revision.createdAt)}</small>
                          </header>
                          <p title={revision.prompt}>{revision.prompt || '未记录提示词'}</p>
                          <div className="image-edit-inline-actions">
                            <button type="button" onClick={() => void compareRevision(revision.id)}>
                              <PanelRight size={13} />
                              <span>对比</span>
                            </button>
                            <button type="button" onClick={() => void rollbackRevision(revision.id)}>
                              <RotateCcw size={13} />
                              <span>回滚</span>
                            </button>
                            <button type="button" onClick={() => void useRevisionResult(revision.id)}>
                              <Check size={13} />
                              <span>使用</span>
                            </button>
                          </div>
                        </article>
                      ))}
                    </div>
                  ) : (
                    <small>生成后会记录修改前后，用于对比和回滚。</small>
                  )}
                </dd>
              </div>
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
