import {
  Box,
  Camera,
  Circle,
  Cone,
  Cylinder,
  Download,
  Eye,
  EyeOff,
  Focus,
  House,
  Lock,
  Maximize2,
  MonitorPlay,
  Move,
  Orbit,
  Plus,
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
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import {
  cloneDirectorWorkbenchProject,
  createDefaultDirectorWorkbenchProject,
  createDirectorCameraShot,
  createDirectorCharacter,
  createDirectorPrimitive,
  normalizeDirectorWorkbenchProject,
  readDirectorWorkbenchProject,
  writeDirectorWorkbenchProject,
} from '../director/directorWorkbenchState';
import type {
  DirectorCameraShot,
  DirectorTransform,
  DirectorWorkbenchObject,
  DirectorWorkbenchPrimitiveKind,
  DirectorWorkbenchProject,
  DirectorWorkbenchTransformMode,
} from '../director/directorWorkbenchTypes';
import { DirectorViewport, type DirectorViewportHandle } from './director/DirectorViewport';
import { ToastViewport } from './ToastViewport';
import { useToastStore } from '../store/toastStore';

interface DirectorWorkbenchProps {
  onBackHome: () => void;
  onOpenCanvas: () => void;
}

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

const aspectOptions: DirectorWorkbenchProject['viewportAspectRatio'][] = ['auto', '16:9', '9:16', '1:1', '4:3', '3:4'];

function downloadJson(fileName: string, value: unknown) {
  const blob = new Blob([JSON.stringify(value, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}

function downloadDataUrl(fileName: string, dataUrl: string) {
  const anchor = document.createElement('a');
  anchor.href = dataUrl;
  anchor.download = fileName;
  anchor.click();
}

function formatTime(value: string) {
  return new Date(value).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function selectedObject(project: DirectorWorkbenchProject) {
  return project.objects.find((object) => object.id === project.selectedObjectId);
}

function activeCamera(project: DirectorWorkbenchProject) {
  return project.cameras.find((camera) => camera.id === project.activeCameraId) ?? project.cameras[0];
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
    <label className="director-field director-triplet">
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

function ModeButton({
  active,
  children,
  label,
  onClick,
}: {
  active?: boolean;
  children: ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button className={`director-icon-button ${active ? 'is-active' : ''}`} type="button" title={label} aria-label={label} onClick={onClick}>
      {children}
    </button>
  );
}

export function DirectorWorkbench({ onBackHome, onOpenCanvas }: DirectorWorkbenchProps) {
  const [project, setProject] = useState<DirectorWorkbenchProject>(() => readDirectorWorkbenchProject());
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const viewportRef = useRef<DirectorViewportHandle | null>(null);
  const pushToast = useToastStore((state) => state.pushToast);
  const object = selectedObject(project);
  const camera = activeCamera(project);
  const objectCount = project.objects.filter((item) => item.visible).length;

  useEffect(() => {
    writeDirectorWorkbenchProject(project);
  }, [project]);

  function updateProject(updater: (current: DirectorWorkbenchProject) => DirectorWorkbenchProject) {
    setProject((current) => ({
      ...updater(current),
      updatedAt: new Date().toISOString(),
    }));
  }

  function addPrimitive(kind: DirectorWorkbenchPrimitiveKind) {
    const primitive = createDirectorPrimitive(kind, {
      name: `${primitiveOptions.find((item) => item.kind === kind)?.label ?? kind} ${project.objects.length + 1}`,
    });
    updateProject((current) => ({
      ...current,
      objects: [...current.objects, primitive],
      selectedObjectId: primitive.id,
    }));
  }

  function addCharacter() {
    const characterCount = project.objects.filter((item) => item.kind === 'character').length;
    const character = createDirectorCharacter(characterCount);
    updateProject((current) => ({
      ...current,
      objects: [...current.objects, character],
      selectedObjectId: character.id,
    }));
  }

  function addCrowd() {
    const startIndex = project.objects.filter((item) => item.kind === 'character').length;
    const crowdId = `crowd-${Date.now()}`;
    const crowd = Array.from({ length: 8 }, (_, index) => createDirectorCharacter(startIndex + index, {
      name: `群众 ${index + 1}`,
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
    updateProject((current) => ({
      ...current,
      objects: [...current.objects, ...crowd],
      selectedObjectId: crowd[0]?.id ?? current.selectedObjectId,
    }));
  }

  function addCamera() {
    const cameraShot = createDirectorCameraShot({
      name: `机位 ${String(project.cameras.length + 1).padStart(2, '0')}`,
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
    updateProject((current) => ({
      ...current,
      cameras: [...current.cameras, cameraShot],
      activeCameraId: cameraShot.id,
    }));
  }

  function updateObject(id: string, patch: Partial<DirectorWorkbenchObject>) {
    updateProject((current) => ({
      ...current,
      objects: current.objects.map((item) => item.id === id ? { ...item, ...patch } : item),
    }));
  }

  function deleteSelectedObject() {
    if (!object || object.locked) return;
    updateProject((current) => {
      const objects = current.objects.filter((item) => item.id !== object.id);
      return {
        ...current,
        objects,
        selectedObjectId: objects[0]?.id,
      };
    });
  }

  function updateCamera(cameraId: string, patch: Partial<DirectorCameraShot>) {
    updateProject((current) => ({
      ...current,
      cameras: current.cameras.map((item) => item.id === cameraId ? { ...item, ...patch } : item),
    }));
  }

  function commitViewportToCamera() {
    const viewportCamera = viewportRef.current?.readDirectorCamera();
    if (!camera || !viewportCamera) return;
    updateCamera(camera.id, {
      fov: viewportCamera.fov,
      transform: {
        ...camera.transform,
        position: viewportCamera.position,
      },
      target: viewportCamera.target,
    });
    pushToast({ tone: 'success', title: '当前视角已写入机位', detail: camera.name });
  }

  function captureCamera() {
    const capture = viewportRef.current?.captureActiveCamera();
    if (!capture || !camera) {
      pushToast({ tone: 'error', title: '截图失败', detail: '3D 视口还没有准备好。' });
      return;
    }
    updateCamera(camera.id, { lastCaptureUrl: capture.dataUrl });
    pushToast({ tone: 'success', title: '机位截图已记录', detail: `${capture.width} × ${capture.height}` });
  }

  function saveProject() {
    writeDirectorWorkbenchProject(project);
    pushToast({ tone: 'success', title: '导演工作台已保存', detail: formatTime(new Date().toISOString()) });
  }

  function resetProject() {
    const nextProject = createDefaultDirectorWorkbenchProject();
    setProject(nextProject);
    writeDirectorWorkbenchProject(nextProject);
    pushToast({ tone: 'info', title: '导演工作台已重置' });
  }

  function importProject(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const nextProject = normalizeDirectorWorkbenchProject(JSON.parse(String(reader.result || '{}')));
        setProject(nextProject);
        pushToast({ tone: 'success', title: '导演工程已导入', detail: file.name });
      } catch {
        pushToast({ tone: 'error', title: '导入失败', detail: '文件不是有效的导演工作台 JSON。' });
      }
    };
    reader.readAsText(file);
  }

  function exportProject() {
    downloadJson('director-workbench-project.json', cloneDirectorWorkbenchProject(project));
  }

  const setTransformMode = (mode: DirectorWorkbenchTransformMode) => {
    updateProject((current) => ({ ...current, transformMode: mode }));
  };

  return (
    <main className="director-workbench" data-testid="director-workbench">
      <header className="director-workbench-topbar">
        <div className="director-brand">
          <span className="director-brand-icon" aria-hidden="true">
            <MonitorPlay size={18} />
          </span>
          <div>
            <strong>导演工作台</strong>
            <span>{objectCount} 个可见对象 · {project.cameras.length} 个机位 · {formatTime(project.updatedAt)}</span>
          </div>
        </div>
        <div className="director-topbar-actions">
          <button className="director-button" type="button" onClick={onBackHome}>
            <House size={15} />
            首页
          </button>
          <button className="director-button" type="button" onClick={onOpenCanvas}>
            <Box size={15} />
            无限画布
          </button>
          <button className="director-button" type="button" onClick={() => importInputRef.current?.click()}>
            <Upload size={15} />
            导入
          </button>
          <button className="director-button" type="button" onClick={exportProject}>
            <Download size={15} />
            导出
          </button>
          <button className="director-button director-button--primary" type="button" onClick={saveProject}>
            <Save size={15} />
            保存
          </button>
          <input ref={importInputRef} type="file" accept=".json,application/json" hidden onChange={importProject} />
        </div>
      </header>

      <section className="director-workbench-body">
        <aside className="director-sidebar director-sidebar--left">
          <section className="director-panel">
            <div className="director-panel-header">
              <strong>添加</strong>
              <button className="director-icon-button" type="button" title="重置导演工作台" aria-label="重置导演工作台" onClick={resetProject}>
                <X size={15} />
              </button>
            </div>
            <div className="director-create-grid">
              <button type="button" onClick={addCharacter}><Users size={15} />角色</button>
              <button type="button" onClick={addCrowd}><Users size={15} />群众</button>
              <button type="button" onClick={addCamera}><Camera size={15} />机位</button>
              {primitiveOptions.map((item) => (
                <button key={item.kind} type="button" onClick={() => addPrimitive(item.kind)}>
                  {item.icon}
                  {item.label}
                </button>
              ))}
            </div>
          </section>

          <section className="director-panel">
            <div className="director-panel-header">
              <strong>场景对象</strong>
              <span>{project.objects.length}</span>
            </div>
            <div className="director-object-list">
              {project.objects.map((item) => (
                <button
                  key={item.id}
                  className={`director-object-row ${item.id === project.selectedObjectId ? 'is-selected' : ''} ${!item.visible ? 'is-hidden' : ''}`}
                  type="button"
                  onClick={() => updateProject((current) => ({ ...current, selectedObjectId: item.id }))}
                >
                  <span>
                    <strong>{item.name}</strong>
                    <em>{item.kind === 'character' ? 'character' : item.primitive}</em>
                  </span>
                  <i>{item.locked ? 'L' : !item.visible ? 'H' : ''}</i>
                </button>
              ))}
            </div>
          </section>

          <section className="director-panel">
            <div className="director-panel-header">
              <strong>机位</strong>
              <span>{project.cameras.length}</span>
            </div>
            <div className="director-object-list">
              {project.cameras.map((item) => (
                <button
                  key={item.id}
                  className={`director-object-row ${item.id === project.activeCameraId ? 'is-selected' : ''}`}
                  type="button"
                  onClick={() => updateProject((current) => ({ ...current, activeCameraId: item.id, viewMode: 'camera' }))}
                >
                  <span>
                    <strong>{item.name}</strong>
                    <em>{item.fov}mm / camera</em>
                  </span>
                  <i>{item.lastCaptureUrl ? 'S' : ''}</i>
                </button>
              ))}
            </div>
          </section>
        </aside>

        <section className="director-stage">
          <div className="director-stage-toolbar" aria-label="视口工具">
            <div className="director-segmented">
              <button className={project.viewMode === 'director' ? 'is-active' : ''} type="button" onClick={() => updateProject((current) => ({ ...current, viewMode: 'director' }))}>
                导演视角
              </button>
              <button className={project.viewMode === 'camera' ? 'is-active' : ''} type="button" onClick={() => updateProject((current) => ({ ...current, viewMode: 'camera' }))}>
                机位视角
              </button>
            </div>
            <div className="director-viewport-tools">
              <ModeButton label="移动" active={project.transformMode === 'translate'} onClick={() => setTransformMode('translate')}><Move size={16} /></ModeButton>
              <ModeButton label="旋转" active={project.transformMode === 'rotate'} onClick={() => setTransformMode('rotate')}><RotateCcw size={16} /></ModeButton>
              <ModeButton label="缩放" active={project.transformMode === 'scale'} onClick={() => setTransformMode('scale')}><Maximize2 size={16} /></ModeButton>
              <ModeButton label="聚焦选中" onClick={() => viewportRef.current?.focusSelected()}><Focus size={16} /></ModeButton>
            </div>
            <div className="director-viewport-tools">
              <button type="button" onClick={() => viewportRef.current?.setPresetView('front')}>正面</button>
              <button type="button" onClick={() => viewportRef.current?.setPresetView('right')}>侧面</button>
              <button type="button" onClick={() => viewportRef.current?.setPresetView('top')}>俯视</button>
            </div>
          </div>
          <DirectorViewport ref={viewportRef} project={project} onProjectChange={updateProject} />
        </section>

        <aside className="director-sidebar director-sidebar--right">
          <section className="director-panel">
            <div className="director-panel-header">
              <strong>画面</strong>
            </div>
            <label className="director-field">
              <span>画幅</span>
              <select value={project.viewportAspectRatio} onChange={(event) => updateProject((current) => ({ ...current, viewportAspectRatio: event.target.value as DirectorWorkbenchProject['viewportAspectRatio'] }))}>
                {aspectOptions.map((option) => <option key={option} value={option}>{option}</option>)}
              </select>
            </label>
            <label className="director-field">
              <span>背景</span>
              <input type="color" value={project.scene.backgroundColor} onChange={(event) => updateProject((current) => ({ ...current, scene: { ...current.scene, backgroundColor: event.target.value } }))} />
            </label>
            <div className="director-toggle-grid">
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
                    checked={Boolean(project.scene[key as keyof typeof project.scene])}
                    onChange={(event) => updateProject((current) => ({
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
            <section className="director-panel">
              <div className="director-panel-header">
                <strong>对象属性</strong>
                <button className="director-icon-button director-danger-icon" type="button" title="删除对象" aria-label="删除对象" disabled={object.locked} onClick={deleteSelectedObject}>
                  <Trash2 size={15} />
                </button>
              </div>
              <label className="director-field">
                <span>名称</span>
                <input type="text" value={object.name} onChange={(event) => updateObject(object.id, { name: event.target.value })} />
              </label>
              <label className="director-field">
                <span>颜色</span>
                <input type="color" value={object.color} onChange={(event) => updateObject(object.id, { color: event.target.value })} />
              </label>
              <div className="director-property-actions">
                <button type="button" onClick={() => updateObject(object.id, { visible: !object.visible })}>
                  {object.visible ? <Eye size={15} /> : <EyeOff size={15} />}
                  {object.visible ? '隐藏' : '显示'}
                </button>
                <button type="button" onClick={() => updateObject(object.id, { locked: !object.locked })}>
                  {object.locked ? <Lock size={15} /> : <Unlock size={15} />}
                  {object.locked ? '解锁' : '锁定'}
                </button>
              </div>
              <NumberTripletEditor label="位置" transform={object.transform} field="position" step={0.1} onChange={(transform) => updateObject(object.id, { transform })} />
              <NumberTripletEditor label="旋转" transform={object.transform} field="rotation" step={0.05} onChange={(transform) => updateObject(object.id, { transform })} />
              <NumberTripletEditor label="缩放" transform={object.transform} field="scale" step={0.05} onChange={(transform) => updateObject(object.id, { transform })} />
            </section>
          ) : null}

          {camera ? (
            <section className="director-panel">
              <div className="director-panel-header">
                <strong>当前机位</strong>
              </div>
              <label className="director-field">
                <span>名称</span>
                <input type="text" value={camera.name} onChange={(event) => updateCamera(camera.id, { name: event.target.value })} />
              </label>
              <label className="director-field">
                <span>焦段 {camera.fov}mm</span>
                <input type="range" min={18} max={90} value={camera.fov} onChange={(event) => updateCamera(camera.id, { fov: Number(event.target.value) })} />
              </label>
              <div className="director-property-actions">
                <button type="button" onClick={commitViewportToCamera}><Camera size={15} />写入视角</button>
                <button type="button" onClick={captureCamera}><Save size={15} />截图</button>
              </div>
              {camera.lastCaptureUrl ? (
                <button className="director-capture-preview" type="button" onClick={() => downloadDataUrl(`${camera.name}.png`, camera.lastCaptureUrl!)}>
                  <img src={camera.lastCaptureUrl} alt={`${camera.name} 机位截图`} />
                  <span>下载截图</span>
                </button>
              ) : (
                <div className="director-empty-shot">
                  <Camera size={18} />
                  <span>暂无机位截图</span>
                </div>
              )}
            </section>
          ) : null}
        </aside>
      </section>
      <ToastViewport />
    </main>
  );
}
