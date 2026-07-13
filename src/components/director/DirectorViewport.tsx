import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import type {
  DirectorCameraShot,
  DirectorTransform,
  DirectorVector3,
  DirectorWorkbenchObject,
  DirectorWorkbenchPrimitiveKind,
  DirectorWorkbenchProject,
} from '../../director/directorWorkbenchTypes';

export interface DirectorViewportCapture {
  dataUrl: string;
  width: number;
  height: number;
}

export interface DirectorViewportHandle {
  captureActiveCamera: (projectOverride?: DirectorWorkbenchProject) => DirectorViewportCapture | undefined;
  readDirectorCamera: () => { position: DirectorVector3; target: DirectorVector3; fov: number } | undefined;
  setPresetView: (view: 'front' | 'right' | 'top') => void;
  focusSelected: () => void;
}

interface DirectorViewportProps {
  project: DirectorWorkbenchProject;
  onProjectChange: (updater: (project: DirectorWorkbenchProject) => DirectorWorkbenchProject) => void;
}

function toVector3(value: DirectorVector3) {
  return new THREE.Vector3(value[0], value[1], value[2]);
}

function fromVector3(value: THREE.Vector3): DirectorVector3 {
  return [
    Number(value.x.toFixed(4)),
    Number(value.y.toFixed(4)),
    Number(value.z.toFixed(4)),
  ];
}

function aspectRatioValue(aspectRatio: DirectorWorkbenchProject['viewportAspectRatio']) {
  if (aspectRatio === 'auto') {
    return 16 / 9;
  }
  const [width, height] = aspectRatio.split(':').map(Number);
  return width / height;
}

function captureSize(aspectRatio: DirectorWorkbenchProject['viewportAspectRatio']) {
  const ratio = aspectRatioValue(aspectRatio);
  const longEdge = 1280;
  return ratio >= 1
    ? { width: longEdge, height: Math.round(longEdge / ratio) }
    : { width: Math.round(longEdge * ratio), height: longEdge };
}

function applyTransform(object: THREE.Object3D, transform: DirectorTransform) {
  object.position.fromArray(transform.position);
  object.rotation.set(transform.rotation[0], transform.rotation[1], transform.rotation[2]);
  object.scale.fromArray(transform.scale);
}

function transformFromObject(object: THREE.Object3D): DirectorTransform {
  return {
    position: fromVector3(object.position),
    rotation: [
      Number(object.rotation.x.toFixed(4)),
      Number(object.rotation.y.toFixed(4)),
      Number(object.rotation.z.toFixed(4)),
    ],
    scale: fromVector3(object.scale),
  };
}

function assignObjectId(object: THREE.Object3D, id: string) {
  object.userData.directorObjectId = id;
  object.traverse((child) => {
    child.userData.directorObjectId = id;
  });
}

function findObjectId(object?: THREE.Object3D | null): string | undefined {
  let current = object;
  while (current) {
    if (typeof current.userData.directorObjectId === 'string') {
      return current.userData.directorObjectId;
    }
    current = current.parent;
  }
  return undefined;
}

function material(color: string, roughness = 0.68) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.05 });
}

function prepareMesh(mesh: THREE.Mesh) {
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function createCharacter(color: string) {
  const group = new THREE.Group();
  const dark = material('#15171b', 0.52);
  const accent = material(color, 0.48);

  const torso = prepareMesh(new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.58, 8, 18), dark));
  torso.position.set(0, 0.75, 0);
  group.add(torso);

  const head = prepareMesh(new THREE.Mesh(new THREE.SphereGeometry(0.3, 28, 16), dark));
  head.position.set(0, 1.34, 0);
  group.add(head);

  const face = prepareMesh(new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.11, 0.035), accent));
  face.position.set(0, 1.34, 0.29);
  group.add(face);

  const leftArm = prepareMesh(new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.58, 8, 12), dark));
  leftArm.position.set(-0.38, 0.78, 0);
  leftArm.rotation.z = -0.24;
  group.add(leftArm);

  const rightArm = leftArm.clone();
  rightArm.position.x = 0.38;
  rightArm.rotation.z = 0.24;
  group.add(rightArm);

  const leftLeg = prepareMesh(new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.52, 8, 12), dark));
  leftLeg.position.set(-0.14, 0.28, 0);
  group.add(leftLeg);

  const rightLeg = leftLeg.clone();
  rightLeg.position.x = 0.14;
  group.add(rightLeg);

  return group;
}

function createPrimitive(kind: DirectorWorkbenchPrimitiveKind, color: string) {
  const objectMaterial = material(color);
  if (kind === 'sphere') return prepareMesh(new THREE.Mesh(new THREE.SphereGeometry(0.55, 32, 16), objectMaterial));
  if (kind === 'cylinder') return prepareMesh(new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 1.2, 36), objectMaterial));
  if (kind === 'cone') return prepareMesh(new THREE.Mesh(new THREE.ConeGeometry(0.56, 1.15, 36), objectMaterial));
  if (kind === 'torus') return prepareMesh(new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.14, 18, 54), objectMaterial));
  if (kind === 'pyramid') return prepareMesh(new THREE.Mesh(new THREE.ConeGeometry(0.6, 1.12, 4), objectMaterial));
  return prepareMesh(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), objectMaterial));
}

function createSceneObject(item: DirectorWorkbenchObject) {
  if (item.kind === 'character') {
    return createCharacter(item.color);
  }
  return createPrimitive(item.primitive ?? 'box', item.color);
}

function objectFocusPoint(object: THREE.Object3D) {
  const box = new THREE.Box3().setFromObject(object);
  if (!box.isEmpty()) {
    return box.getCenter(new THREE.Vector3());
  }
  return object.position.clone();
}

function createLabel(text: string) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const context = canvas.getContext('2d');
  if (!context) {
    return new THREE.Sprite();
  }
  context.fillStyle = 'rgba(15,23,42,0.82)';
  context.beginPath();
  context.roundRect(12, 12, 232, 40, 20);
  context.fill();
  context.fillStyle = '#fff';
  context.font = '700 22px sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(text.slice(0, 18), 128, 32);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false }));
  sprite.scale.set(1.25, 0.32, 1);
  return sprite;
}

function addLabel(object: THREE.Object3D, text: string) {
  const box = new THREE.Box3().setFromObject(object);
  const label = createLabel(text);
  label.position.set(0, (box.isEmpty() ? 1.3 : box.max.y - box.min.y) + 0.36, 0);
  object.add(label);
}

function structureKey(project: DirectorWorkbenchProject) {
  return JSON.stringify({
    labels: project.scene.showLabels,
    objects: project.objects.map((object) => ({
      id: object.id,
      name: object.name,
      kind: object.kind,
      primitive: object.primitive,
      color: object.color,
      visible: object.visible,
      locked: object.locked,
    })),
    cameras: project.cameras.map((camera) => ({ id: camera.id, name: camera.name })),
  });
}

function transformKey(project: DirectorWorkbenchProject) {
  return JSON.stringify({
    objects: project.objects.map((object) => ({ id: object.id, transform: object.transform })),
    cameras: project.cameras.map((camera) => ({ id: camera.id, transform: camera.transform, target: camera.target, fov: camera.fov })),
  });
}

function activeCamera(project: DirectorWorkbenchProject) {
  return project.cameras.find((camera) => camera.id === project.activeCameraId) ?? project.cameras[0];
}

function viewPosition(view: 'front' | 'right' | 'top', target: THREE.Vector3, distance = 6) {
  if (view === 'top') return new THREE.Vector3(target.x, target.y + distance, target.z + 0.001);
  if (view === 'right') return new THREE.Vector3(target.x + distance, target.y + 0.85, target.z);
  return new THREE.Vector3(target.x, target.y + 0.85, target.z + distance);
}

export const DirectorViewport = forwardRef<DirectorViewportHandle, DirectorViewportProps>(
  function DirectorViewport({ project, onProjectChange }, ref) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
    const sceneRef = useRef<THREE.Scene | null>(null);
    const directorCameraRef = useRef<THREE.PerspectiveCamera | null>(null);
    const shotCameraRef = useRef<THREE.PerspectiveCamera | null>(null);
    const activeCameraRef = useRef<THREE.PerspectiveCamera | null>(null);
    const orbitRef = useRef<OrbitControls | null>(null);
    const transformRef = useRef<TransformControls | null>(null);
    const gridRef = useRef<THREE.GridHelper | null>(null);
    const groundRef = useRef<THREE.Mesh | null>(null);
    const objectMapRef = useRef<Map<string, THREE.Object3D>>(new Map());
    const projectRef = useRef(project);
    const onProjectChangeRef = useRef(onProjectChange);
    const raycasterRef = useRef(new THREE.Raycaster());
    const pointerRef = useRef(new THREE.Vector2());
    const draggingRef = useRef(false);
    const currentStructureKey = useMemo(() => structureKey(project), [project]);
    const currentTransformKey = useMemo(() => transformKey(project), [project]);

    useEffect(() => {
      projectRef.current = project;
    }, [project]);

    useEffect(() => {
      onProjectChangeRef.current = onProjectChange;
    }, [onProjectChange]);

    useImperativeHandle(ref, () => ({
      captureActiveCamera: (projectOverride) => {
        const renderer = rendererRef.current;
        const scene = sceneRef.current;
        const camera = shotCameraRef.current;
        const captureProject = projectOverride ?? projectRef.current;
        const shot = activeCamera(captureProject);
        if (!renderer || !scene || !camera || !shot) return undefined;

        const previousSize = renderer.getSize(new THREE.Vector2());
        const previousAspect = camera.aspect;
        const previousPosition = camera.position.clone();
        const previousQuaternion = camera.quaternion.clone();
        const size = captureSize(captureProject.viewportAspectRatio);

        camera.fov = shot.fov;
        camera.position.copy(toVector3(shot.transform.position));
        camera.lookAt(toVector3(shot.target));
        camera.aspect = size.width / size.height;
        camera.updateProjectionMatrix();
        renderer.setSize(size.width, size.height, false);
        renderer.render(scene, camera);
        const result = {
          dataUrl: renderer.domElement.toDataURL('image/png'),
          width: renderer.domElement.width,
          height: renderer.domElement.height,
        };
        renderer.setSize(previousSize.x, previousSize.y, false);
        camera.aspect = previousAspect;
        camera.position.copy(previousPosition);
        camera.quaternion.copy(previousQuaternion);
        camera.updateProjectionMatrix();
        return result;
      },
      readDirectorCamera: () => {
        const camera = activeCameraRef.current;
        const orbit = orbitRef.current;
        if (!camera || !orbit) return undefined;
        return {
          position: fromVector3(camera.position),
          target: fromVector3(orbit.target),
          fov: Number(camera.fov.toFixed(2)),
        };
      },
      setPresetView: (view) => {
        const orbit = orbitRef.current;
        const camera = directorCameraRef.current;
        if (!orbit || !camera) return;
        const selected = projectRef.current.selectedObjectId
          ? objectMapRef.current.get(projectRef.current.selectedObjectId)
          : undefined;
        const target = selected ? objectFocusPoint(selected) : new THREE.Vector3(0, 1, 0);
        orbit.target.copy(target);
        camera.position.copy(viewPosition(view, target));
        camera.lookAt(target);
        orbit.update();
      },
      focusSelected: () => {
        const orbit = orbitRef.current;
        const camera = directorCameraRef.current;
        if (!orbit || !camera) return;
        const selected = projectRef.current.selectedObjectId
          ? objectMapRef.current.get(projectRef.current.selectedObjectId)
          : undefined;
        const target = selected ? objectFocusPoint(selected) : new THREE.Vector3(0, 1, 0);
        const offset = camera.position.clone().sub(orbit.target);
        orbit.target.copy(target);
        camera.position.copy(target.clone().add(offset.lengthSq() > 0.01 ? offset : new THREE.Vector3(4, 3, 5)));
        camera.lookAt(target);
        orbit.update();
      },
    }), []);

    useEffect(() => {
      const container = containerRef.current;
      if (!container) return undefined;

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(projectRef.current.scene.backgroundColor);
      sceneRef.current = scene;

      const directorCamera = new THREE.PerspectiveCamera(46, 1, 0.05, 300);
      directorCamera.position.set(4.5, 3.2, 6);
      directorCamera.lookAt(0, 1, 0);
      directorCameraRef.current = directorCamera;

      const shotCamera = new THREE.PerspectiveCamera(40, 1, 0.05, 300);
      shotCameraRef.current = shotCamera;
      activeCameraRef.current = directorCamera;

      const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.domElement.className = 'director-viewport-canvas';
      container.appendChild(renderer.domElement);
      rendererRef.current = renderer;

      scene.add(new THREE.HemisphereLight('#ffffff', '#8fa1b5', 2.2));
      const keyLight = new THREE.DirectionalLight('#ffffff', 2.8);
      keyLight.position.set(4.5, 7, 5);
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      scene.add(keyLight);
      const fillLight = new THREE.DirectionalLight('#dbeafe', 0.9);
      fillLight.position.set(-4, 3, 2);
      scene.add(fillLight);

      const ground = prepareMesh(new THREE.Mesh(
        new THREE.PlaneGeometry(12, 12),
        new THREE.MeshStandardMaterial({ color: '#d7dde7', roughness: 0.85, metalness: 0 }),
      ));
      ground.rotation.x = -Math.PI / 2;
      ground.receiveShadow = true;
      groundRef.current = ground;
      scene.add(ground);

      const grid = new THREE.GridHelper(12, 24, '#718096', '#c3ccd8');
      grid.position.y = 0.004;
      gridRef.current = grid;
      scene.add(grid);

      const transformControls = new TransformControls(directorCamera, renderer.domElement);
      transformControls.setSize(0.85);
      transformRef.current = transformControls;
      scene.add(transformControls.getHelper());

      const orbit = new OrbitControls(directorCamera, renderer.domElement);
      orbit.enableDamping = true;
      orbit.dampingFactor = 0.08;
      orbit.target.set(0, 1, 0);
      orbitRef.current = orbit;

      const handleDraggingChanged = (event: { value: unknown }) => {
        draggingRef.current = Boolean(event.value);
        orbit.enabled = !draggingRef.current && projectRef.current.viewMode === 'director';
      };
      const handleObjectChange = () => {
        const selectedId = projectRef.current.selectedObjectId;
        const selectedObject = selectedId ? objectMapRef.current.get(selectedId) : undefined;
        if (!selectedId || !selectedObject) return;
        const nextTransform = transformFromObject(selectedObject);
        if (projectRef.current.scene.snapToGrid) {
          nextTransform.position = nextTransform.position.map((value) => Number((Math.round(value * 2) / 2).toFixed(4))) as DirectorVector3;
          applyTransform(selectedObject, nextTransform);
        }
        onProjectChangeRef.current((current) => ({
          ...current,
          objects: current.objects.map((object) => object.id === selectedId ? { ...object, transform: nextTransform } : object),
          updatedAt: new Date().toISOString(),
        }));
      };
      const handleOrbitEnd = () => {
        if (projectRef.current.viewMode !== 'director') return;
        const cameraState = {
          position: fromVector3(directorCamera.position),
          target: fromVector3(orbit.target),
          fov: Number(directorCamera.fov.toFixed(2)),
        };
        onProjectChangeRef.current((current) => current.viewMode === 'director'
          ? {
              ...current,
              cameras: current.cameras.map((camera) => camera.id === current.activeCameraId
                ? {
                    ...camera,
                    transform: { ...camera.transform, position: cameraState.position },
                    target: cameraState.target,
                    fov: cameraState.fov,
                  }
                : camera),
              updatedAt: new Date().toISOString(),
            }
          : current);
      };
      const handlePointerDown = (event: PointerEvent) => {
        if (draggingRef.current) return;
        const rect = renderer.domElement.getBoundingClientRect();
        pointerRef.current.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
        pointerRef.current.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
        raycasterRef.current.setFromCamera(pointerRef.current, activeCameraRef.current ?? directorCamera);
        const hit = raycasterRef.current.intersectObjects(scene.children, true)
          .map((item) => findObjectId(item.object))
          .find(Boolean);
        if (!hit) return;
        onProjectChangeRef.current((current) => ({ ...current, selectedObjectId: hit, updatedAt: new Date().toISOString() }));
      };

      transformControls.addEventListener('dragging-changed', handleDraggingChanged);
      transformControls.addEventListener('objectChange', handleObjectChange);
      orbit.addEventListener('end', handleOrbitEnd);
      renderer.domElement.addEventListener('pointerdown', handlePointerDown);

      const resizeObserver = new ResizeObserver(() => {
        const width = Math.max(1, container.clientWidth);
        const height = Math.max(1, container.clientHeight);
        renderer.setSize(width, height, false);
        directorCamera.aspect = width / height;
        shotCamera.aspect = width / height;
        directorCamera.updateProjectionMatrix();
        shotCamera.updateProjectionMatrix();
      });
      resizeObserver.observe(container);

      let frame = 0;
      const render = () => {
        orbit.update();
        renderer.render(scene, activeCameraRef.current ?? directorCamera);
        frame = window.requestAnimationFrame(render);
      };
      render();

      return () => {
        window.cancelAnimationFrame(frame);
        resizeObserver.disconnect();
        renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
        orbit.removeEventListener('end', handleOrbitEnd);
        transformControls.removeEventListener('dragging-changed', handleDraggingChanged);
        transformControls.removeEventListener('objectChange', handleObjectChange);
        transformControls.dispose();
        orbit.dispose();
        renderer.dispose();
        renderer.domElement.remove();
        scene.clear();
        objectMapRef.current.clear();
      };
    }, []);

    useEffect(() => {
      const scene = sceneRef.current;
      if (!scene) return undefined;

      objectMapRef.current.forEach((object) => scene.remove(object));
      objectMapRef.current.clear();

      project.objects.filter((object) => object.visible).forEach((item) => {
        const object = createSceneObject(item);
        object.name = item.name;
        applyTransform(object, item.transform);
        assignObjectId(object, item.id);
        if (project.scene.showLabels) addLabel(object, item.name);
        scene.add(object);
        objectMapRef.current.set(item.id, object);
      });

      return undefined;
    }, [currentStructureKey]);

    useEffect(() => {
      if (draggingRef.current) return;
      project.objects.forEach((item) => {
        const object = objectMapRef.current.get(item.id);
        if (object) applyTransform(object, item.transform);
      });
    }, [currentTransformKey, project.objects]);

    useEffect(() => {
      const scene = sceneRef.current;
      const grid = gridRef.current;
      const ground = groundRef.current;
      const transformControls = transformRef.current;
      const directorCamera = directorCameraRef.current;
      const shotCamera = shotCameraRef.current;
      const orbit = orbitRef.current;
      if (!scene || !grid || !ground || !transformControls || !directorCamera || !shotCamera || !orbit) return;

      scene.background = new THREE.Color(project.scene.backgroundColor);
      grid.visible = project.scene.showGrid;
      ground.visible = project.scene.showGround;

      const shot = activeCamera(project);
      if (shot) {
        shotCamera.fov = shot.fov;
        shotCamera.position.copy(toVector3(shot.transform.position));
        shotCamera.lookAt(toVector3(shot.target));
        shotCamera.updateProjectionMatrix();
      }

      const active = project.viewMode === 'camera' ? shotCamera : directorCamera;
      activeCameraRef.current = active;
      orbit.object = active;
      orbit.enabled = project.viewMode === 'director' && !draggingRef.current;
      transformControls.camera = active;
      transformControls.setMode(project.transformMode);

      const selected = project.selectedObjectId && project.objects.find((object) => object.id === project.selectedObjectId)?.locked !== true
        ? objectMapRef.current.get(project.selectedObjectId)
        : undefined;
      if (selected && project.viewMode === 'director') {
        transformControls.attach(selected);
      } else {
        transformControls.detach();
      }
    }, [project]);

    return (
      <div ref={containerRef} className="director-viewport" data-testid="director-viewport">
        {project.scene.showRuleOfThirds ? <div className="director-viewport-reticle" aria-hidden="true" /> : null}
        {project.viewMode === 'camera' ? <div className="director-viewport-camera-frame" aria-hidden="true" /> : null}
      </div>
    );
  },
);
