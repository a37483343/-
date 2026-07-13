import {
  Camera,
  Circle,
  Cone,
  Cylinder,
  Download,
  Eye,
  EyeOff,
  Focus,
  Lock,
  Maximize2,
  MonitorPlay,
  Move,
  Orbit,
  RotateCcw,
  Save,
  ScanEye,
  Square,
  Trash2,
  Triangle,
  Unlock,
  Users,
  X,
} from 'lucide-react';
import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import {
  cloneDirectorWorkbenchProject,
  createDefaultDirectorWorkbenchProject,
  createDirectorCameraShot,
  createDirectorCharacter,
  createDirectorPrimitive,
  normalizeDirectorWorkbenchProject,
} from '../../../../../director/directorWorkbenchState';
import type {
  DirectorCameraShot,
  DirectorTransform,
  DirectorWorkbenchObject,
  DirectorWorkbenchPrimitiveKind,
  DirectorWorkbenchProject,
  DirectorWorkbenchTransformMode,
} from '../../../../../director/directorWorkbenchTypes';
import type { CanvasNodeData } from '../../../../../types';
import {
  createAssetId,
  ensureImageAssetPreview,
  saveImageAsset,
  type ImageAssetRecord,
} from '../../../../../utils/assetRepository';
import { DirectorViewport, type DirectorViewportHandle } from '../../../../director/DirectorViewport';
import { CanvasAssetPreview } from '../../image-preview/CanvasAssetPreview';
import { CanvasButton, CanvasIconButton } from '../../../ui';
import type {
  CanvasNodePreviewViewContext,
  CanvasNodeSelectedControlsContext,
  CanvasNodeViewModule,
} from '../types';

const aspectOptions: DirectorWorkbenchProject['viewportAspectRatio'][] = ['auto', '16:9', '9:16', '1:1', '4:3', '3:4'];
const primitiveOptions: Array<{
  kind: DirectorWorkbenchPrimitiveKind;
  label: string;
  icon: ReactNode;
}> = [
  { kind: 'box', label: '方块', icon: <Square size={15} /> },
  { kind: 'sphere', label: '球体', icon: <Circle size={15} /> },
  { kind: 'cylinder', label: '圆柱', icon: <Cylinder size={15} /> },
  { kind: 'cone', label: '圆锥', icon: <Cone size={15} /> },
  { kind: 'torus', label: '圆环', icon: <Orbit size={15} /> },
  { kind: 'pyramid', label: '棱锥', icon: <Triangle size={15} /> },
];

function directorAssetId(node: CanvasNodeData) {
  return node.assetId ?? node.outputAssetIds?.[0];
}

function stopDirectorPointer(event: { stopPropagation: () => void }) {
  event.stopPropagation();
}

function aspectRatioValue(aspectRatio: DirectorWorkbenchProject['viewportAspectRatio']) {
  if (aspectRatio === 'auto') {
    return '16 / 9';
  }
  return aspectRatio.replace(':', ' / ');
}

function selectedObject(project: DirectorWorkbenchProject) {
  return project.objects.find((object) => object.id === project.selectedObjectId);
}

function activeCamera(project: DirectorWorkbenchProject) {
  return project.cameras.find((camera) => camera.id === project.activeCameraId) ?? project.cameras[0];
}

function withUpdatedAt(project: DirectorWorkbenchProject): DirectorWorkbenchProject {
  return {
    ...project,
    updatedAt: new Date().toISOString(),
  };
}

function patchTransform(
  transform: DirectorTransform,
  key: keyof DirectorTransform,
  index: number,
  value: number,
): DirectorTransform {
  return {
    ...transform,
    [key]: transform[key].map((item, itemIndex) => itemIndex === index ? value : item),
  };
}

function NumberTripletEditor({
  label,
  transform,
  field,
  step,
  onChange,
}: {
  label: string;
  transform: DirectorTransform;
  field: keyof DirectorTransform;
  step: number;
  onChange: (transform: DirectorTransform) => void;
}) {
  return (
    <label className="director-node-modal__field director-node-modal__triplet">
      <span>{label}</span>
      <div>
        {transform[field].map((value, index) => (
          <input
            key={index}
            type="number"
            step={step}
            value={Number(value.toFixed(3))}
            onChange={(event) => onChange(patchTransform(transform, field, index, Number(event.target.value)))}
          />
        ))}
      </div>
    </label>
  );
}

function directorObjectLabel(object: DirectorWorkbenchObject) {
  if (object.kind === 'character') {
    return 'character';
  }
  return object.primitive ?? object.kind;
}

function directorSummary(project: DirectorWorkbenchProject, assetId?: string) {
  const visibleObjects = project.objects.filter((item) => item.visible).length;
  const camera = activeCamera(project);
  return [
    `${visibleObjects} 个可见对象`,
    `${project.cameras.length} 个机位`,
    camera ? `${camera.fov}mm` : undefined,
    project.viewportAspectRatio,
    assetId ? '已输出参考图' : '待保存截图',
  ].filter(Boolean).join(' / ');
}

async function saveDirectorSnapshot(
  node: CanvasNodeData,
  project: DirectorWorkbenchProject,
  viewport: DirectorViewportHandle,
) {
  const capture = viewport.captureActiveCamera(project);
  if (!capture) {
    throw new Error('导演台视口还没有准备好。');
  }
  const now = new Date().toISOString();
  const record: ImageAssetRecord = {
    id: createAssetId('director-camera'),
    name: `${node.title || '导演台'} 机位参考.png`,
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

function DirectorPreviewPlaceholder({ project }: { project: DirectorWorkbenchProject }) {
  return (
    <div className="director-node-preview__placeholder">
      <div className="director-node-preview__mock" aria-hidden="true">
        <span className="director-node-preview__mock-stage" />
        <span className="director-node-preview__mock-camera" />
        <span className="director-node-preview__mock-camera-cone" />
        <span className="director-node-preview__mock-character" />
        <span className="director-node-preview__mock-prop" />
        <span className="director-node-preview__mock-frame" />
      </div>
      <div>
        <strong>导演台机位参考</strong>
        <span>{directorSummary(project)}</span>
      </div>
    </div>
  );
}

function DirectorNodePreview({
  node,
  previewStyle,
  onPatch,
  onStopPointerDown,
}: Pick<CanvasNodePreviewViewContext, 'node' | 'previewStyle' | 'onPatch' | 'onStopPointerDown'>) {
  const [open, setOpen] = useState(false);
  const project = useMemo(() => normalizeDirectorWorkbenchProject(node.directorWorkbenchState), [node.directorWorkbenchState]);
  const assetId = directorAssetId(node);

  return (
    <div
      className="node-preview-stage director-node-preview"
      style={{
        ...previewStyle,
        aspectRatio: aspectRatioValue(project.viewportAspectRatio),
      }}
    >
      <div className="director-node-preview__stage">
        {assetId ? (
          <CanvasAssetPreview
            assetId={assetId}
            alt={node.title}
            preferRaster={false}
            imageStyle={{ objectFit: 'contain' }}
          />
        ) : (
          <DirectorPreviewPlaceholder project={project} />
        )}
      </div>
      <div className="director-node-preview__bar">
        <span>
          <Camera size={14} />
          {project.viewMode === 'camera' ? '机位视角' : '导演视角'} / {project.viewportAspectRatio}
        </span>
        <CanvasButton
          type="button"
          className="director-node-preview__button"
          icon={<Maximize2 size={14} />}
          label="打开导演台"
          onPointerDown={onStopPointerDown}
          onClick={(event) => {
            event.stopPropagation();
            setOpen(true);
          }}
        />
      </div>
      {open ? (
        <DirectorNodeEditorModal
          node={node}
          initialProject={project}
          onClose={() => setOpen(false)}
          onPatch={onPatch}
        />
      ) : null}
    </div>
  );
}

function DirectorNodeEditorModal({
  node,
  initialProject,
  onClose,
  onPatch,
}: {
  node: CanvasNodeData;
  initialProject: DirectorWorkbenchProject;
  onClose: () => void;
  onPatch: CanvasNodePreviewViewContext['onPatch'];
}) {
  const [draft, setDraft] = useState(() => cloneDirectorWorkbenchProject(initialProject));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const viewportRef = useRef<DirectorViewportHandle | null>(null);
  const object = selectedObject(draft);
  const camera = activeCamera(draft);
  const objectCount = draft.objects.filter((item) => item.visible).length;

  const updateDraft = useCallback((updater: (project: DirectorWorkbenchProject) => DirectorWorkbenchProject) => {
    setDraft((current) => withUpdatedAt(updater(current)));
  }, []);

  function addCharacter() {
    const characterCount = draft.objects.filter((item) => item.kind === 'character').length;
    const character = createDirectorCharacter(characterCount);
    updateDraft((current) => ({
      ...current,
      objects: [...current.objects, character],
      selectedObjectId: character.id,
    }));
  }

  function addCrowd() {
    const startIndex = draft.objects.filter((item) => item.kind === 'character').length;
    const crowdId = `crowd-${Date.now()}`;
    const crowd = Array.from({ length: 8 }, (_, index) => createDirectorCharacter(startIndex + index, {
      name: `群演 ${index + 1}`,
      crowdId,
      transform: {
        position: [
          Number(((index % 4) - 1.5).toFixed(2)) * 0.72,
          0.82,
          Number((1.2 + Math.floor(index / 4) * 0.68).toFixed(2)),
        ],
        rotation: [0, 0, 0],
        scale: [0.62, 0.62, 0.62],
      },
    }));
    updateDraft((current) => ({
      ...current,
      objects: [...current.objects, ...crowd],
      selectedObjectId: crowd[0]?.id ?? current.selectedObjectId,
    }));
  }

  function addPrimitive(kind: DirectorWorkbenchPrimitiveKind) {
    const primitive = createDirectorPrimitive(kind, {
      name: `${primitiveOptions.find((item) => item.kind === kind)?.label ?? kind} ${draft.objects.length + 1}`,
    });
    updateDraft((current) => ({
      ...current,
      objects: [...current.objects, primitive],
      selectedObjectId: primitive.id,
    }));
  }

  function addCamera() {
    const cameraShot = createDirectorCameraShot({
      name: `机位 ${String(draft.cameras.length + 1).padStart(2, '0')}`,
    });
    const viewportCamera = viewportRef.current?.readDirectorCamera();
    if (viewportCamera) {
      cameraShot.fov = viewportCamera.fov;
      cameraShot.transform = {
        ...cameraShot.transform,
        position: viewportCamera.position,
      };
      cameraShot.target = viewportCamera.target;
    }
    updateDraft((current) => ({
      ...current,
      cameras: [...current.cameras, cameraShot],
      activeCameraId: cameraShot.id,
      viewMode: 'camera',
    }));
  }

  function updateObject(id: string, patch: Partial<DirectorWorkbenchObject>) {
    updateDraft((current) => ({
      ...current,
      objects: current.objects.map((item) => item.id === id ? { ...item, ...patch } : item),
    }));
  }

  function deleteSelectedObject() {
    if (!object || object.locked) return;
    updateDraft((current) => {
      const objects = current.objects.filter((item) => item.id !== object.id);
      return {
        ...current,
        objects,
        selectedObjectId: objects[0]?.id,
      };
    });
  }

  function updateCamera(cameraId: string, patch: Partial<DirectorCameraShot>) {
    updateDraft((current) => ({
      ...current,
      cameras: current.cameras.map((item) => item.id === cameraId ? { ...item, ...patch } : item),
    }));
  }

  function commitViewportToCamera() {
    const viewportCamera = viewportRef.current?.readDirectorCamera();
    if (!camera || !viewportCamera) return undefined;
    const nextCamera = {
      ...camera,
      fov: viewportCamera.fov,
      transform: {
        ...camera.transform,
        position: viewportCamera.position,
      },
      target: viewportCamera.target,
    };
    const nextProject = withUpdatedAt({
      ...draft,
      cameras: draft.cameras.map((item) => item.id === camera.id ? nextCamera : item),
      viewMode: 'camera',
    });
    setDraft(nextProject);
    return nextProject;
  }

  function resetProject() {
    setDraft(createDefaultDirectorWorkbenchProject());
    setError(undefined);
  }

  async function saveAndClose() {
    if (!viewportRef.current) {
      setError('导演台视口还没有准备好。');
      return;
    }
    setSaving(true);
    setError(undefined);
    try {
      const nextProject = commitViewportToCamera() ?? withUpdatedAt(draft);
      const asset = await saveDirectorSnapshot(node, nextProject, viewportRef.current);
      onPatch(node.id, {
        directorWorkbenchState: nextProject,
        assetId: asset.id,
        outputAssetIds: [asset.id],
        displayAspectRatio: nextProject.viewportAspectRatio === 'auto' ? '16:9' : nextProject.viewportAspectRatio,
        status: 'success',
        error: undefined,
      }, { undo: true });
      onClose();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : '保存导演台截图失败。');
    } finally {
      setSaving(false);
    }
  }

  const setTransformMode = (mode: DirectorWorkbenchTransformMode) => {
    updateDraft((current) => ({ ...current, transformMode: mode }));
  };

  if (typeof document === 'undefined') {
    return null;
  }

  return createPortal(
    <div
      className="director-node-modal"
      role="dialog"
      aria-modal="true"
      aria-label="导演台编辑器"
      onPointerDown={stopDirectorPointer}
      onWheel={stopDirectorPointer}
    >
      <div className="director-node-modal__panel">
        <header className="director-node-modal__header">
          <div className="director-node-modal__header-copy">
            <span className="director-node-modal__brand-icon" aria-hidden="true">
              <MonitorPlay size={18} />
            </span>
            <span className="director-node-modal__header-text">
              <strong>导演台</strong>
              <span>{objectCount} 个可见对象 / {draft.cameras.length} 个机位 / {object?.name ?? camera?.name ?? '未选择'}</span>
            </span>
          </div>
          <div className="director-node-modal__header-actions">
            <CanvasButton type="button" icon={<RotateCcw size={15} />} label="重置" onClick={resetProject} />
            <CanvasButton
              type="button"
              variant="primary"
              icon={<Save size={15} />}
              label={saving ? '保存中' : '保存并输出截图'}
              disabled={saving}
              onClick={() => void saveAndClose()}
            />
            <CanvasIconButton aria-label="关闭导演台编辑器" title="关闭" onClick={onClose}>
              <X size={16} />
            </CanvasIconButton>
          </div>
        </header>

        <div className="director-node-modal__body">
          <aside className="director-node-modal__toolbar">
            <section>
              <span className="director-node-modal__section-title">添加</span>
              <div className="director-node-modal__button-grid">
                <CanvasButton type="button" icon={<Users size={15} />} label="角色" onClick={addCharacter} />
                <CanvasButton type="button" icon={<Users size={15} />} label="群演" onClick={addCrowd} />
                <CanvasButton type="button" icon={<Camera size={15} />} label="机位" onClick={addCamera} />
              </div>
              <div className="director-node-modal__button-grid">
                {primitiveOptions.map((item) => (
                  <CanvasButton
                    key={item.kind}
                    type="button"
                    icon={item.icon}
                    label={item.label}
                    onClick={() => addPrimitive(item.kind)}
                  />
                ))}
              </div>
            </section>

            <section>
              <span className="director-node-modal__section-title">场景对象</span>
              <div className="director-node-modal__object-list">
                {draft.objects.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={[
                      'director-node-modal__object-row',
                      item.id === draft.selectedObjectId ? 'is-selected' : '',
                      !item.visible ? 'is-hidden' : '',
                    ].filter(Boolean).join(' ')}
                    onClick={() => updateDraft((current) => ({ ...current, selectedObjectId: item.id }))}
                  >
                    <span>
                      <strong>{item.name}</strong>
                      <em>{directorObjectLabel(item)}</em>
                    </span>
                    <i aria-hidden="true">{item.locked ? 'L' : !item.visible ? 'H' : ''}</i>
                  </button>
                ))}
              </div>
            </section>

            <section>
              <span className="director-node-modal__section-title">机位</span>
              <div className="director-node-modal__object-list">
                {draft.cameras.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={[
                      'director-node-modal__object-row',
                      item.id === draft.activeCameraId ? 'is-selected' : '',
                    ].filter(Boolean).join(' ')}
                    onClick={() => updateDraft((current) => ({ ...current, activeCameraId: item.id, viewMode: 'camera' }))}
                  >
                    <span>
                      <strong>{item.name}</strong>
                      <em>{item.fov}mm / camera</em>
                    </span>
                    <i aria-hidden="true">{item.lastCaptureUrl ? 'S' : ''}</i>
                  </button>
                ))}
              </div>
            </section>
          </aside>

          <main className="director-node-modal__viewport-shell">
            <div className="director-node-modal__viewport-meta" aria-hidden="true">
              <span>{draft.viewMode === 'camera' ? 'Camera' : 'Director'}</span>
              <span>{draft.viewportAspectRatio}</span>
              <span>{camera?.fov ?? 40}mm</span>
            </div>
            <div className="director-node-modal__stage-toolbar">
              <div className="director-node-modal__segmented">
                <CanvasButton
                  type="button"
                  active={draft.viewMode === 'director'}
                  icon={<ScanEye size={15} />}
                  label="导演视角"
                  onClick={() => updateDraft((current) => ({ ...current, viewMode: 'director' }))}
                />
                <CanvasButton
                  type="button"
                  active={draft.viewMode === 'camera'}
                  icon={<Camera size={15} />}
                  label="机位视角"
                  onClick={() => updateDraft((current) => ({ ...current, viewMode: 'camera' }))}
                />
              </div>
              <div className="director-node-modal__segmented">
                <CanvasIconButton aria-label="移动对象" title="移动" active={draft.transformMode === 'translate'} onClick={() => setTransformMode('translate')}>
                  <Move size={16} />
                </CanvasIconButton>
                <CanvasIconButton aria-label="旋转对象" title="旋转" active={draft.transformMode === 'rotate'} onClick={() => setTransformMode('rotate')}>
                  <RotateCcw size={16} />
                </CanvasIconButton>
                <CanvasIconButton aria-label="缩放对象" title="缩放" active={draft.transformMode === 'scale'} onClick={() => setTransformMode('scale')}>
                  <Maximize2 size={16} />
                </CanvasIconButton>
                <CanvasIconButton aria-label="聚焦选中对象" title="聚焦选中" onClick={() => viewportRef.current?.focusSelected()}>
                  <Focus size={16} />
                </CanvasIconButton>
              </div>
              <div className="director-node-modal__segmented">
                <CanvasButton type="button" label="正面" onClick={() => viewportRef.current?.setPresetView('front')} />
                <CanvasButton type="button" label="侧面" onClick={() => viewportRef.current?.setPresetView('right')} />
                <CanvasButton type="button" label="俯视" onClick={() => viewportRef.current?.setPresetView('top')} />
              </div>
            </div>
            <DirectorViewport ref={viewportRef} project={draft} onProjectChange={updateDraft} />
          </main>

          <aside className="director-node-modal__properties">
            <section>
              <span className="director-node-modal__section-title">画面</span>
              <label className="director-node-modal__field">
                <span>画幅</span>
                <select value={draft.viewportAspectRatio} onChange={(event) => updateDraft((current) => ({ ...current, viewportAspectRatio: event.target.value as DirectorWorkbenchProject['viewportAspectRatio'] }))}>
                  {aspectOptions.map((option) => <option key={option} value={option}>{option}</option>)}
                </select>
              </label>
              <label className="director-node-modal__field">
                <span>背景</span>
                <input type="color" value={draft.scene.backgroundColor} onChange={(event) => updateDraft((current) => ({ ...current, scene: { ...current.scene, backgroundColor: event.target.value } }))} />
              </label>
              <div className="director-node-modal__toggle-grid">
                {[
                  ['showGrid', '网格'],
                  ['showGround', '地面'],
                  ['showLabels', '标签'],
                  ['showRuleOfThirds', '九宫格'],
                  ['snapToGrid', '吸附'],
                ].map(([key, label]) => (
                  <label key={key}>
                    <input
                      type="checkbox"
                      checked={Boolean(draft.scene[key as keyof typeof draft.scene])}
                      onChange={(event) => updateDraft((current) => ({
                        ...current,
                        scene: { ...current.scene, [key]: event.target.checked },
                      }))}
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </section>

            {object ? (
              <section>
                <div className="director-node-modal__section-header">
                  <span className="director-node-modal__section-title">对象属性</span>
                  <CanvasIconButton
                    aria-label="删除对象"
                    title="删除对象"
                    variant="danger"
                    disabled={object.locked}
                    onClick={deleteSelectedObject}
                  >
                    <Trash2 size={15} />
                  </CanvasIconButton>
                </div>
                <label className="director-node-modal__field">
                  <span>名称</span>
                  <input type="text" value={object.name} onChange={(event) => updateObject(object.id, { name: event.target.value })} />
                </label>
                <label className="director-node-modal__field">
                  <span>颜色</span>
                  <input type="color" value={object.color} onChange={(event) => updateObject(object.id, { color: event.target.value })} />
                </label>
                <div className="director-node-modal__segmented is-wide">
                  <CanvasButton
                    type="button"
                    icon={object.visible ? <Eye size={15} /> : <EyeOff size={15} />}
                    label={object.visible ? '隐藏' : '显示'}
                    onClick={() => updateObject(object.id, { visible: !object.visible })}
                  />
                  <CanvasButton
                    type="button"
                    icon={object.locked ? <Lock size={15} /> : <Unlock size={15} />}
                    label={object.locked ? '解锁' : '锁定'}
                    onClick={() => updateObject(object.id, { locked: !object.locked })}
                  />
                </div>
                <NumberTripletEditor label="位置" transform={object.transform} field="position" step={0.1} onChange={(transform) => updateObject(object.id, { transform })} />
                <NumberTripletEditor label="旋转" transform={object.transform} field="rotation" step={0.05} onChange={(transform) => updateObject(object.id, { transform })} />
                <NumberTripletEditor label="缩放" transform={object.transform} field="scale" step={0.05} onChange={(transform) => updateObject(object.id, { transform })} />
              </section>
            ) : null}

            {camera ? (
              <section>
                <span className="director-node-modal__section-title">当前机位</span>
                <label className="director-node-modal__field">
                  <span>名称</span>
                  <input type="text" value={camera.name} onChange={(event) => updateCamera(camera.id, { name: event.target.value })} />
                </label>
                <label className="director-node-modal__field">
                  <span>焦段 {camera.fov}mm</span>
                  <input type="range" min={18} max={90} value={camera.fov} onChange={(event) => updateCamera(camera.id, { fov: Number(event.target.value) })} />
                </label>
                <CanvasButton type="button" icon={<Camera size={15} />} label="写入当前视角" onClick={commitViewportToCamera} />
              </section>
            ) : null}

            {error ? <p className="director-node-modal__error" role="alert">{error}</p> : (
              <p className="director-node-modal__hint">保存后会输出一张机位截图，可连接到图片或视频生成节点作为构图参考。</p>
            )}
          </aside>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function DirectorSelectedControls({
  node,
  onPatch,
  onStopPointerDown,
}: CanvasNodeSelectedControlsContext) {
  const [open, setOpen] = useState(false);
  const project = useMemo(() => normalizeDirectorWorkbenchProject(node.directorWorkbenchState), [node.directorWorkbenchState]);
  const assetId = directorAssetId(node);

  return (
    <div className={`director-selected-controls ${assetId ? 'has-snapshot' : 'needs-snapshot'}`}>
      <div className="director-selected-controls__summary">
        <strong>{assetId ? '已保存导演台机位参考' : '待保存导演台机位参考'}</strong>
        <span>{directorSummary(project, assetId)}</span>
      </div>
      <CanvasButton
        type="button"
        variant="primary"
        className="director-selected-controls__primary"
        icon={assetId ? <Download size={15} /> : <MonitorPlay size={15} />}
        label={assetId ? '继续调整导演台' : '打开导演台'}
        onPointerDown={onStopPointerDown}
        onClick={() => setOpen(true)}
      />
      {open ? (
        <DirectorNodeEditorModal
          node={node}
          initialProject={project}
          onClose={() => setOpen(false)}
          onPatch={onPatch}
        />
      ) : null}
    </div>
  );
}

export const directorNodeView: CanvasNodeViewModule<'director'> = {
  type: 'director',
  renderPreview: (context) => <DirectorNodePreview {...context} />,
  renderSelectedControls: (context) => <DirectorSelectedControls {...context} />,
};
