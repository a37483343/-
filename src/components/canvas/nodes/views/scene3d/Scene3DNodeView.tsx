import {
  Box,
  Camera,
  Circle,
  Download,
  Eye,
  EyeOff,
  Lock,
  Maximize2,
  Move,
  RefreshCw,
  RotateCcw,
  Save,
  Square,
  Trash2,
  Triangle,
  Unlock,
  Upload,
  Users,
  X,
} from 'lucide-react';
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import {
  cloneScene3DState,
  createDefaultScene3DState,
  createScene3DPrimitive,
  normalizeScene3DState,
} from '../../../../../canvas/scene3d/scene3dDefaults';
import type {
  CanvasFixedAspectRatio,
  CanvasNodeData,
  CanvasScene3DObject,
  CanvasScene3DPrimitiveKind,
  CanvasScene3DSceneSettings,
  CanvasScene3DState,
  CanvasScene3DTransformMode,
  CanvasScene3DViewMode,
} from '../../../../../types';
import {
  createAssetId,
  ensureImageAssetPreview,
  saveImageAsset,
  type ImageAssetRecord,
} from '../../../../../utils/assetRepository';
import { CanvasAssetPreview } from '../../image-preview/CanvasAssetPreview';
import { CanvasButton, CanvasIconButton } from '../../../ui';
import type {
  Scene3DFreeView,
  Scene3DViewportHandle,
} from '../../../scene3d/Scene3DViewport';
import type {
  CanvasNodePreviewViewContext,
  CanvasNodeSelectedControlsContext,
  CanvasNodeViewModule,
} from '../types';

const MODEL_OBJECT_ID = 'scene3d-model';
const MAX_MODEL_FILE_SIZE = 16 * 1024 * 1024;
const sceneProjectFileName = 'canvas-3d-director-scene.json';

const LazyScene3DViewport = lazy(async () => {
  const module = await import('../../../scene3d/Scene3DViewport');
  return { default: module.Scene3DViewport };
});

const aspectRatioOptions: CanvasFixedAspectRatio[] = ['9:16', '16:9', '1:1', '4:3', '3:4'];
const transformModeShortcutLabels: Record<CanvasScene3DTransformMode, string> = {
  translate: 'G',
  rotate: 'R',
  scale: 'S',
};
const keyboardShortcuts = [
  ['G', 'Move'],
  ['R', 'Rotate'],
  ['S', 'Scale'],
  ['1', 'Front'],
  ['3', 'Right'],
  ['7', 'Top'],
  ['0', 'Camera'],
  ['F', 'Focus'],
  ['Del', 'Delete'],
  ['MMB', 'Orbit'],
  ['Wheel', 'Zoom'],
];
const figurePresetColors = ['#2563eb', '#dc2626', '#ea580c', '#16a34a', '#9333ea', '#0891b2'];
const primitiveButtonOptions: Array<{
  kind: CanvasScene3DPrimitiveKind;
  label: string;
  icon: ReactNode;
}> = [
  { kind: 'box', label: '方块', icon: <Square size={15} /> },
  { kind: 'cylinder', label: '圆柱', icon: <Circle size={15} /> },
  { kind: 'cone', label: '圆锥', icon: <Triangle size={15} /> },
  { kind: 'sphere', label: '球体', icon: <Circle size={15} /> },
  { kind: 'torus', label: '圆环', icon: <Circle size={15} /> },
  { kind: 'pyramid', label: '棱锥', icon: <Triangle size={15} /> },
  { kind: 'plane', label: '平面', icon: <Box size={15} /> },
  { kind: 'figure', label: '角色', icon: <Circle size={15} /> },
];

function sceneAspectRatioValue(aspectRatio: CanvasFixedAspectRatio) {
  const [width, height] = aspectRatio.split(':').map(Number);
  return `${width} / ${height}`;
}

function sceneAspectRatioNumber(aspectRatio: CanvasFixedAspectRatio) {
  const [width, height] = aspectRatio.split(':').map(Number);
  return width / height;
}

function assetIdForSceneNode(node: CanvasNodeData) {
  return node.assetId ?? node.outputAssetIds?.[0];
}

function stopScenePointer(event: { stopPropagation: () => void }) {
  event.stopPropagation();
}

function selectedObjectName(state: CanvasScene3DState) {
  if (state.selectedObjectId === MODEL_OBJECT_ID) {
    return state.model?.fileName ?? 'Imported model';
  }
  return state.objects.find((object) => object.id === state.selectedObjectId)?.name ?? 'No object selected';
}

function selectedSceneObject(state: CanvasScene3DState) {
  return state.objects.find((object) => object.id === state.selectedObjectId);
}

function withSceneUpdatedAt(state: CanvasScene3DState): CanvasScene3DState {
  return {
    ...state,
    updatedAt: new Date().toISOString(),
  };
}

function patchSceneObject(
  state: CanvasScene3DState,
  id: string,
  patch: Partial<CanvasScene3DObject>,
): CanvasScene3DState {
  return {
    ...state,
    objects: state.objects.map((object) => (
      object.id === id ? { ...object, ...patch } : object
    )),
    updatedAt: new Date().toISOString(),
  };
}

function patchSceneSettings(
  state: CanvasScene3DState,
  patch: Partial<CanvasScene3DSceneSettings>,
): CanvasScene3DState {
  return {
    ...state,
    scene: {
      ...state.scene,
      ...patch,
    },
    updatedAt: new Date().toISOString(),
  };
}

function createFigurePreset(index: number) {
  const column = index % 4;
  const row = Math.floor(index / 4);
  return createScene3DPrimitive('figure', {
    name: `角色 ${index + 1}`,
    color: figurePresetColors[index % figurePresetColors.length],
    transform: {
      position: [Number(((column - 1.5) * 0.82).toFixed(2)), 0.9, Number((1.15 + row * 0.7).toFixed(2))],
      rotation: [0, Number((column - 1.5).toFixed(2)) * 0.08, 0],
      scale: [0.72, 0.72, 0.72],
    },
  });
}

function downloadTextFile(fileName: string, text: string) {
  const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}

function isEditableShortcutTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  return Boolean(target.closest('input, textarea, select, [contenteditable="true"]'));
}

function consumeSceneShortcut(event: KeyboardEvent) {
  event.preventDefault();
  event.stopPropagation();
  event.stopImmediatePropagation();
}

async function saveSceneSnapshot(
  node: CanvasNodeData,
  state: CanvasScene3DState,
  viewport: Scene3DViewportHandle,
) {
  const capture = viewport.capture(state);
  if (!capture) {
    throw new Error('3D viewport is not ready.');
  }
  const now = new Date().toISOString();
  const record: ImageAssetRecord = {
    id: createAssetId('scene3d-camera'),
    name: `${node.title || '3D camera'} reference.png`,
    mimeType: 'image/png',
    dataUrl: capture.dataUrl,
    createdAt: now,
    width: capture.width,
    height: capture.height,
  };
  const asset = await ensureImageAssetPreview(record);
  await saveImageAsset(asset);
  return asset;
}

function Scene3DPreviewPlaceholder({ state }: { state: CanvasScene3DState }) {
  const objectCount = state.objects.length + (state.model ? 1 : 0);
  return (
    <div className="scene3d-node-preview__placeholder">
      <div className="scene3d-node-preview__mock" aria-hidden="true">
        <span className="scene3d-node-preview__mock-wall" />
        <span className="scene3d-node-preview__mock-tower" />
        <span className="scene3d-node-preview__mock-roof" />
        <span className="scene3d-node-preview__mock-figure" />
        <span className="scene3d-node-preview__mock-block" />
      </div>
      <div>
        <strong>3D 取景参考</strong>
        <span>{objectCount} 个对象 · {state.aspectRatio} · {state.focalLengthMm}mm</span>
      </div>
    </div>
  );
}

function Scene3DNodePreview({
  node,
  previewStyle,
  onPatch,
  onStopPointerDown,
}: Pick<CanvasNodePreviewViewContext, 'node' | 'previewStyle' | 'onPatch' | 'onStopPointerDown'>) {
  const [open, setOpen] = useState(false);
  const state = useMemo(() => normalizeScene3DState(node.scene3dState), [node.scene3dState]);
  const assetId = assetIdForSceneNode(node);

  return (
    <div
      className="node-preview-stage scene3d-node-preview"
      style={{
        ...previewStyle,
        aspectRatio: sceneAspectRatioValue(state.aspectRatio),
      }}
    >
      <div className="scene3d-node-preview__stage">
        {assetId ? (
          <CanvasAssetPreview
            assetId={assetId}
            alt={node.title}
            preferRaster={false}
            imageStyle={{ objectFit: 'contain' }}
          />
        ) : (
          <Scene3DPreviewPlaceholder state={state} />
        )}
      </div>
      <div className="scene3d-node-preview__bar">
        <span>
          <Camera size={14} />
          {state.viewMode === 'camera' ? '摄像机' : '自由'} · {state.aspectRatio}
        </span>
        <CanvasButton
          type="button"
          className="scene3d-node-preview__button"
          icon={<Maximize2 size={14} />}
          label="调整视角"
          onPointerDown={(event) => {
            onStopPointerDown(event);
          }}
          onClick={(event) => {
            event.stopPropagation();
            setOpen(true);
          }}
        />
      </div>
      {open ? (
        <Scene3DEditorModal
          node={node}
          initialState={state}
          onClose={() => setOpen(false)}
          onPatch={onPatch}
        />
      ) : null}
    </div>
  );
}

function PrimitiveButton({
  kind,
  label,
  icon,
  onAdd,
}: {
  kind: CanvasScene3DPrimitiveKind;
  label: string;
  icon: ReactNode;
  onAdd: (kind: CanvasScene3DPrimitiveKind) => void;
}) {
  return (
    <CanvasButton
      type="button"
      icon={icon}
      label={label}
      onClick={() => onAdd(kind)}
    />
  );
}

function Scene3DEditorModal({
  node,
  initialState,
  onClose,
  onPatch,
}: {
  node: CanvasNodeData;
  initialState: CanvasScene3DState;
  onClose: () => void;
  onPatch: CanvasNodePreviewViewContext['onPatch'];
}) {
  const [draft, setDraft] = useState(() => cloneScene3DState(initialState));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const projectInputRef = useRef<HTMLInputElement | null>(null);
  const viewportRef = useRef<Scene3DViewportHandle | null>(null);
  const isVideoReferenceScene = node.workflowTemplate?.kind === 'video-reference' && node.workflowTemplate.stepIndex === 2;

  const updateDraft = useCallback((updater: (state: CanvasScene3DState) => CanvasScene3DState) => {
    setDraft((current) => updater(current));
  }, []);

  const setTransformMode = useCallback((transformMode: CanvasScene3DTransformMode) => {
    updateDraft((current) => ({
      ...current,
      transformMode,
      updatedAt: new Date().toISOString(),
    }));
  }, [updateDraft]);

  const setViewMode = useCallback((viewMode: CanvasScene3DViewMode) => {
    updateDraft((current) => ({
      ...current,
      viewMode,
      updatedAt: new Date().toISOString(),
    }));
  }, [updateDraft]);

  const setFreeView = useCallback((view: Scene3DFreeView) => {
    setViewMode('free');
    window.requestAnimationFrame(() => {
      viewportRef.current?.setFreeView(view);
    });
  }, [setViewMode]);

  const focusSelectedObject = useCallback(() => {
    setViewMode('free');
    window.requestAnimationFrame(() => {
      viewportRef.current?.focusSelected();
    });
  }, [setViewMode]);

  function addPrimitive(kind: CanvasScene3DPrimitiveKind) {
    const primitive = createScene3DPrimitive(kind, {
      transform: {
        position: [0, kind === 'cone' ? 2.2 : 0.8, 0.25],
        rotation: [0, 0, 0],
        scale: kind === 'plane' ? [2.4, 0.08, 1] : [1, 1, 1],
      },
    });
    updateDraft((current) => ({
      ...current,
      objects: [...current.objects, primitive],
      selectedObjectId: primitive.id,
      updatedAt: new Date().toISOString(),
    }));
  }

  function addCharacterPreset() {
    const characterCount = draft.objects.filter((object) => object.kind === 'figure').length;
    const primitive = createFigurePreset(characterCount);
    updateDraft((current) => ({
      ...current,
      objects: [...current.objects, primitive],
      selectedObjectId: primitive.id,
      updatedAt: new Date().toISOString(),
    }));
  }

  function addCrowdPreset() {
    const startIndex = draft.objects.filter((object) => object.kind === 'figure').length;
    const crowd = Array.from({ length: 6 }, (_, index) => createScene3DPrimitive('figure', {
      name: `群众 ${index + 1}`,
      color: figurePresetColors[(startIndex + index) % figurePresetColors.length],
      transform: {
        position: [
          Number(((index % 3) - 1).toFixed(2)) * 0.78,
          0.82,
          Number((1.2 + Math.floor(index / 3) * 0.7).toFixed(2)),
        ],
        rotation: [0, Number(((index % 3) - 1).toFixed(2)) * 0.12, 0],
        scale: [0.64, 0.64, 0.64],
      },
    }));
    updateDraft((current) => ({
      ...current,
      objects: [...current.objects, ...crowd],
      selectedObjectId: crowd[0]?.id ?? current.selectedObjectId,
      updatedAt: new Date().toISOString(),
    }));
  }

  const deleteSelected = useCallback(() => {
    updateDraft((current) => {
      if (current.selectedObjectId === MODEL_OBJECT_ID) {
        return {
          ...current,
          model: undefined,
          selectedObjectId: current.objects[0]?.id,
          updatedAt: new Date().toISOString(),
        };
      }
      if (current.objects.find((object) => object.id === current.selectedObjectId)?.locked) {
        return current;
      }
      return {
        ...current,
        objects: current.objects.filter((object) => object.id !== current.selectedObjectId),
        selectedObjectId: current.objects.find((object) => object.id !== current.selectedObjectId)?.id,
        updatedAt: new Date().toISOString(),
      };
    });
  }, [updateDraft]);

  function updateSelectedObject(patch: Partial<CanvasScene3DObject>) {
    const selected = selectedSceneObject(draft);
    if (!selected) {
      return;
    }
    updateDraft((current) => patchSceneObject(current, selected.id, patch));
  }

  function updateScene(patch: Partial<CanvasScene3DSceneSettings>) {
    updateDraft((current) => patchSceneSettings(current, patch));
  }

  const handleKeyDown = useCallback((event: KeyboardEvent) => {
    if (isEditableShortcutTarget(event.target) || event.altKey || event.ctrlKey || event.metaKey) {
      return;
    }
    const key = event.key.toLowerCase();
    if (key === 'g') {
      consumeSceneShortcut(event);
      setTransformMode('translate');
      return;
    }
    if (key === 'r') {
      consumeSceneShortcut(event);
      setTransformMode('rotate');
      return;
    }
    if (key === 's') {
      consumeSceneShortcut(event);
      setTransformMode('scale');
      return;
    }
    if (key === '1') {
      consumeSceneShortcut(event);
      setFreeView('front');
      return;
    }
    if (key === '3') {
      consumeSceneShortcut(event);
      setFreeView('right');
      return;
    }
    if (key === '7') {
      consumeSceneShortcut(event);
      setFreeView('top');
      return;
    }
    if (key === '0') {
      consumeSceneShortcut(event);
      setViewMode('camera');
      return;
    }
    if (key === 'f') {
      consumeSceneShortcut(event);
      focusSelectedObject();
      return;
    }
    if (event.key === 'Delete' || event.key === 'Backspace') {
      if (!draft.selectedObjectId) {
        return;
      }
      consumeSceneShortcut(event);
      deleteSelected();
      return;
    }
    if (event.key === 'Escape') {
      consumeSceneShortcut(event);
      onClose();
    }
  }, [
    deleteSelected,
    draft.selectedObjectId,
    focusSelectedObject,
    onClose,
    setFreeView,
    setTransformMode,
    setViewMode,
  ]);

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [handleKeyDown]);

  function resetScene() {
    setDraft(createDefaultScene3DState());
    setError(undefined);
  }

  function commitCurrentViewAsCamera() {
    const camera = viewportRef.current?.readCamera();
    if (!camera) {
      return;
    }
    updateDraft((current) => ({
      ...current,
      camera,
      viewMode: 'camera',
      updatedAt: new Date().toISOString(),
    }));
  }

  function importModel(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      return;
    }
    if (!/\.(glb|gltf|obj|fbx)$/i.test(file.name)) {
      setError('请选择 .glb、.gltf、.obj 或 .fbx 模型文件。');
      return;
    }
    if (file.size > MAX_MODEL_FILE_SIZE) {
      setError('模型文件超过 16MB，当前版本先限制为轻量取景参考。');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      updateDraft((current) => ({
        ...current,
        model: {
          fileName: file.name,
          dataUrl,
          transform: {
            position: [0.25, 0.65, 1.15],
            rotation: [0, 0, 0],
            scale: [1, 1, 1],
          },
        },
        selectedObjectId: MODEL_OBJECT_ID,
        updatedAt: new Date().toISOString(),
      }));
      setError(undefined);
    };
    reader.onerror = () => setError('模型读取失败，请换一个文件重试。');
    reader.readAsDataURL(file);
  }

  function exportProjectJson() {
    const state = normalizeScene3DState(draft);
    downloadTextFile(sceneProjectFileName, JSON.stringify(state, null, 2));
  }

  function importProjectJson(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}')) as unknown;
        setDraft(normalizeScene3DState(parsed));
        setError(undefined);
      } catch {
        setError('工程 JSON 读取失败，请确认文件来自 3D 取景节点导出。');
      }
    };
    reader.onerror = () => setError('工程 JSON 读取失败。');
    reader.readAsText(file);
  }

  async function saveAndClose() {
    if (!viewportRef.current) {
      setError('3D 视口还没有准备好。');
      return;
    }
    setSaving(true);
    setError(undefined);
    try {
      const activeCamera = viewportRef.current.readCamera();
      const nextState = {
        ...draft,
        camera: draft.viewMode === 'free' && activeCamera ? activeCamera : draft.camera,
        viewMode: 'camera' as const,
        updatedAt: new Date().toISOString(),
      };
      const asset = await saveSceneSnapshot(node, nextState, viewportRef.current);
      onPatch(node.id, {
        scene3dState: nextState,
        assetId: asset.id,
        outputAssetIds: [asset.id],
        displayAspectRatio: nextState.aspectRatio,
        status: 'success',
        error: undefined,
      }, { undo: true });
      onClose();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : '保存 3D 参考图失败。');
    } finally {
      setSaving(false);
    }
  }

  const selectedObject = selectedSceneObject(draft);
  const objectCount = draft.objects.length + (draft.model ? 1 : 0);
  const viewportAspectRatio = draft.viewMode === 'camera' ? draft.aspectRatio : '16:9';
  const viewportIsPortrait = sceneAspectRatioNumber(viewportAspectRatio) < 1;
  const viewportStyle = {
    aspectRatio: sceneAspectRatioValue(viewportAspectRatio),
    ...(viewportIsPortrait
      ? { height: 'calc(100% - 28px)', width: 'auto' }
      : { width: 'min(100%, 760px)', height: 'auto' }),
  };

  if (typeof document === 'undefined') {
    return null;
  }

  return createPortal(
    <div
      className="scene3d-modal"
      role="dialog"
      aria-modal="true"
      aria-label="3D 取景编辑器"
      onPointerDown={stopScenePointer}
      onWheel={stopScenePointer}
    >
      <div className="scene3d-modal__panel">
        <header className="scene3d-modal__header">
          <div className="scene3d-modal__header-copy">
            <strong>3D 取景编辑器</strong>
            <span>{objectCount} 个对象 · {selectedObjectName(draft)}</span>
          </div>
          <div className="scene3d-modal__header-actions">
            <CanvasButton
              type="button"
              className="scene3d-modal__reset"
              icon={<RefreshCw size={15} />}
              label="重置"
              onClick={resetScene}
            />
            <CanvasButton
              type="button"
              variant="primary"
              className="scene3d-modal__save"
              icon={<Save size={15} />}
              label={saving ? '保存中' : isVideoReferenceScene ? '保存快照并接入生成' : '保存并写入节点'}
              disabled={saving}
              onClick={() => void saveAndClose()}
            />
            <CanvasIconButton
              className="scene3d-modal__close"
              aria-label="关闭 3D 编辑器"
              title="关闭"
              onClick={onClose}
            >
              <X size={16} />
            </CanvasIconButton>
          </div>
        </header>

        <div className="scene3d-modal__body">
          <aside className="scene3d-modal__toolbar">
            <section>
              <span className="scene3d-modal__section-title">对象</span>
              <div className="scene3d-modal__button-grid">
                {primitiveButtonOptions.map((option) => (
                  <PrimitiveButton
                    key={option.kind}
                    kind={option.kind}
                    label={option.label}
                    icon={option.icon}
                    onAdd={addPrimitive}
                  />
                ))}
              </div>
              <div className="scene3d-modal__button-grid">
                <CanvasButton
                  type="button"
                  icon={<Users size={15} />}
                  label="预设角色"
                  onClick={addCharacterPreset}
                />
                <CanvasButton
                  type="button"
                  icon={<Users size={15} />}
                  label="群众阵列"
                  onClick={addCrowdPreset}
                />
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".glb,.gltf,.obj,.fbx,model/gltf-binary,model/gltf+json"
                hidden
                onChange={importModel}
              />
              <input
                ref={projectInputRef}
                type="file"
                accept=".json,application/json"
                hidden
                onChange={importProjectJson}
              />
              <CanvasButton
                type="button"
                icon={<Upload size={15} />}
                label={draft.model ? '更换模型' : '导入模型'}
                onClick={() => fileInputRef.current?.click()}
              />
              <div className="scene3d-modal__button-grid">
                <CanvasButton
                  type="button"
                  icon={<Upload size={15} />}
                  label="导入工程"
                  onClick={() => projectInputRef.current?.click()}
                />
                <CanvasButton
                  type="button"
                  icon={<Download size={15} />}
                  label="导出工程"
                  onClick={exportProjectJson}
                />
              </div>
              <CanvasButton
                type="button"
                variant="danger"
                icon={<Trash2 size={15} />}
                label="删除选中"
                disabled={!draft.selectedObjectId || Boolean(selectedObject?.locked)}
                onClick={deleteSelected}
              />
            </section>

            <section>
              <span className="scene3d-modal__section-title">场景树</span>
              <div className="scene3d-modal__object-list">
                {draft.objects.map((object) => (
                  <button
                    key={object.id}
                    type="button"
                    className={[
                      'scene3d-modal__object-row',
                      object.id === draft.selectedObjectId ? 'is-selected' : '',
                      object.visible === false ? 'is-hidden' : '',
                    ].filter(Boolean).join(' ')}
                    onClick={() => updateDraft((current) => withSceneUpdatedAt({
                      ...current,
                      selectedObjectId: object.id,
                    }))}
                  >
                    <span>
                      <strong>{object.name}</strong>
                      <em>{object.kind}</em>
                    </span>
                    <i aria-hidden="true">{object.locked ? 'L' : object.visible === false ? 'H' : ''}</i>
                  </button>
                ))}
                {draft.model ? (
                  <button
                    type="button"
                    className={[
                      'scene3d-modal__object-row',
                      draft.selectedObjectId === MODEL_OBJECT_ID ? 'is-selected' : '',
                    ].filter(Boolean).join(' ')}
                    onClick={() => updateDraft((current) => withSceneUpdatedAt({
                      ...current,
                      selectedObjectId: MODEL_OBJECT_ID,
                    }))}
                  >
                    <span>
                      <strong>{draft.model.fileName}</strong>
                      <em>model</em>
                    </span>
                    <i aria-hidden="true" />
                  </button>
                ) : null}
              </div>
              {selectedObject ? (
                <div className="scene3d-modal__object-editor">
                  <label className="scene3d-modal__field">
                    <span>名称</span>
                    <input
                      type="text"
                      value={selectedObject.name}
                      onChange={(event) => updateSelectedObject({ name: event.target.value })}
                    />
                  </label>
                  <label className="scene3d-modal__field">
                    <span>颜色</span>
                    <input
                      type="color"
                      value={selectedObject.color}
                      onChange={(event) => updateSelectedObject({ color: event.target.value })}
                    />
                  </label>
                  <div className="scene3d-modal__segmented is-wide">
                    <CanvasButton
                      type="button"
                      icon={selectedObject.visible === false ? <EyeOff size={15} /> : <Eye size={15} />}
                      label={selectedObject.visible === false ? '显示' : '隐藏'}
                      onClick={() => updateSelectedObject({ visible: selectedObject.visible === false })}
                    />
                    <CanvasButton
                      type="button"
                      icon={selectedObject.locked ? <Lock size={15} /> : <Unlock size={15} />}
                      label={selectedObject.locked ? '解锁' : '锁定'}
                      onClick={() => updateSelectedObject({ locked: !selectedObject.locked })}
                    />
                  </div>
                </div>
              ) : null}
            </section>

            <section>
              <span className="scene3d-modal__section-title">操作</span>
              <div className="scene3d-modal__segmented">
                <CanvasIconButton
                  aria-label="移动对象"
                  title="移动"
                  aria-keyshortcuts={transformModeShortcutLabels.translate}
                  active={draft.transformMode === 'translate'}
                  onClick={() => setTransformMode('translate')}
                >
                  <Move size={16} />
                </CanvasIconButton>
                <CanvasIconButton
                  aria-label="旋转对象"
                  title="旋转"
                  aria-keyshortcuts={transformModeShortcutLabels.rotate}
                  active={draft.transformMode === 'rotate'}
                  onClick={() => setTransformMode('rotate')}
                >
                  <RotateCcw size={16} />
                </CanvasIconButton>
                <CanvasIconButton
                  aria-label="缩放对象"
                  title="缩放"
                  aria-keyshortcuts={transformModeShortcutLabels.scale}
                  active={draft.transformMode === 'scale'}
                  onClick={() => setTransformMode('scale')}
                >
                  <Maximize2 size={16} />
                </CanvasIconButton>
              </div>
            </section>

            <section>
              <span className="scene3d-modal__section-title">取景</span>
              <div className="scene3d-modal__segmented is-wide">
                <CanvasButton
                  type="button"
                  aria-keyshortcuts="0"
                  active={draft.viewMode === 'camera'}
                  icon={<Camera size={15} />}
                  label="摄像机"
                  onClick={() => setViewMode('camera')}
                />
                <CanvasButton
                  type="button"
                  active={draft.viewMode === 'free'}
                  icon={<Maximize2 size={15} />}
                  label="自由"
                  onClick={() => setViewMode('free')}
                />
              </div>
              <CanvasButton
                type="button"
                icon={<Camera size={15} />}
                label="导入当前视角"
                onClick={commitCurrentViewAsCamera}
              />
              <label className="scene3d-modal__field">
                <span>比例</span>
                <select
                  value={draft.aspectRatio}
                  onChange={(event) => updateDraft((current) => ({
                    ...current,
                    aspectRatio: event.target.value as CanvasFixedAspectRatio,
                  }))}
                >
                  {aspectRatioOptions.map((option) => (
                    <option key={option} value={option}>{option}</option>
                  ))}
                </select>
              </label>
              <label className="scene3d-modal__field">
                <span>焦段 {draft.focalLengthMm}mm</span>
                <input
                  type="range"
                  min={18}
                  max={90}
                  value={draft.focalLengthMm}
                  onChange={(event) => updateDraft((current) => ({
                    ...current,
                    focalLengthMm: Number(event.target.value),
                  }))}
                />
              </label>
            </section>

            <section>
              <span className="scene3d-modal__section-title">画面辅助</span>
              <div className="scene3d-modal__toggle-grid">
                <label>
                  <input
                    type="checkbox"
                    checked={draft.scene.showGrid}
                    onChange={(event) => updateScene({ showGrid: event.target.checked })}
                  />
                  <span>地面网格</span>
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={draft.scene.showRuleOfThirds}
                    onChange={(event) => updateScene({ showRuleOfThirds: event.target.checked })}
                  />
                  <span>九宫格</span>
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={draft.scene.showLabels}
                    onChange={(event) => updateScene({ showLabels: event.target.checked })}
                  />
                  <span>对象标签</span>
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={draft.scene.snapToGrid}
                    onChange={(event) => updateScene({ snapToGrid: event.target.checked })}
                  />
                  <span>网格吸附</span>
                </label>
              </div>
              <label className="scene3d-modal__field">
                <span>背景色</span>
                <input
                  type="color"
                  value={draft.scene.backgroundColor}
                  onChange={(event) => updateScene({ backgroundColor: event.target.value })}
                />
              </label>
            </section>

            <section className="scene3d-modal__shortcuts" aria-label="Blender style shortcuts">
              <span className="scene3d-modal__section-title">Blender keys</span>
              <div className="scene3d-modal__shortcut-grid">
                {keyboardShortcuts.map(([shortcut, action]) => (
                  <span key={shortcut}>
                    <kbd>{shortcut}</kbd>
                    <em>{action}</em>
                  </span>
                ))}
              </div>
            </section>

            {error ? (
              <p className="scene3d-modal__error" role="alert">{error}</p>
            ) : (
              <p className="scene3d-modal__hint">
                {isVideoReferenceScene
                  ? '保存后会输出一张相机参考图，并自动作为第 3 步生成节点的构图参考。'
                  : '保存后节点会输出一张相机参考图；在自由视角保存会先把当前视角写入相机。'}
              </p>
            )}
          </aside>

          <main
            className="scene3d-modal__viewport-shell"
            style={viewportStyle}
          >
            <div className="scene3d-modal__viewport-meta" aria-hidden="true">
              <span>{draft.viewMode === 'camera' ? 'Camera' : 'Free'}</span>
              <span>{draft.aspectRatio}</span>
              <span>{draft.focalLengthMm}mm</span>
            </div>
            <Suspense
              fallback={(
                <div className="scene3d-viewport" role="status" aria-label="Loading 3D viewport" />
              )}
            >
              <LazyScene3DViewport
                ref={viewportRef}
                state={draft}
                onStateChange={updateDraft}
              />
            </Suspense>
          </main>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function Scene3DSelectedControls({
  node,
  onPatch,
  onStopPointerDown,
}: CanvasNodeSelectedControlsContext) {
  const [open, setOpen] = useState(false);
  const state = useMemo(() => normalizeScene3DState(node.scene3dState), [node.scene3dState]);
  const assetId = assetIdForSceneNode(node);
  const isVideoReferenceScene = node.workflowTemplate?.kind === 'video-reference' && node.workflowTemplate.stepIndex === 2;
  const rootClassName = [
    'scene3d-selected-controls',
    isVideoReferenceScene ? 'scene3d-selected-controls--workflow' : '',
    assetId ? 'has-snapshot' : 'needs-snapshot',
  ].filter(Boolean).join(' ');
  const summaryTitle = assetId
    ? '已保存相机参考图'
    : isVideoReferenceScene
      ? '先保存 3D 构图参考'
      : '待保存相机参考图';
  const summaryDetail = [
    `${state.objects.length + (state.model ? 1 : 0)} 个对象`,
    state.aspectRatio,
    `${state.focalLengthMm}mm`,
    assetId ? '可连接到生成节点参考图槽' : '保存后可作为生成参考图',
  ].join(' · ');

  return (
    <div className={rootClassName} onPointerDown={onStopPointerDown}>
      <div className="scene3d-selected-controls__summary">
        <strong>{summaryTitle}</strong>
        <span>{summaryDetail}</span>
        {isVideoReferenceScene ? (
          <small className="scene3d-selected-controls__hint">
            {assetId ? '第 3 步生成节点会读取这张构图参考。' : '保存后，第 3 步生成节点会自动读取这张参考图。'}
          </small>
        ) : null}
      </div>
      {isVideoReferenceScene ? (
        <span className="scene3d-selected-controls__state">
          <Camera size={13} />
          {assetId ? '已接入' : '待快照'}
        </span>
      ) : null}
      <CanvasButton
        type="button"
        variant="primary"
        className="scene3d-selected-controls__primary"
        icon={isVideoReferenceScene ? <Save size={15} /> : <Maximize2 size={15} />}
        label={isVideoReferenceScene ? '调整并保存参考图' : '调整 3D 视角'}
        onClick={() => setOpen(true)}
      />
      {open ? (
        <Scene3DEditorModal
          node={node}
          initialState={state}
          onClose={() => setOpen(false)}
          onPatch={onPatch}
        />
      ) : null}
    </div>
  );
}

export const scene3DNodeView: CanvasNodeViewModule<'scene3d'> = {
  type: 'scene3d',
  renderPreview: (context) => <Scene3DNodePreview {...context} />,
  renderSelectedControls: (context) => <Scene3DSelectedControls {...context} />,
};
