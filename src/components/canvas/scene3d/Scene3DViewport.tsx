import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import type {
  CanvasFixedAspectRatio,
  CanvasScene3DObject,
  CanvasScene3DState,
  CanvasScene3DTransform,
  CanvasScene3DVector3,
} from '../../../types';

export interface Scene3DCaptureResult {
  dataUrl: string;
  width: number;
  height: number;
}

export interface Scene3DViewportHandle {
  capture: (captureState?: CanvasScene3DState) => Scene3DCaptureResult | undefined;
  readCamera: () => CanvasScene3DState['camera'] | undefined;
  focusSelected: () => void;
  setFreeView: (view: Scene3DFreeView) => void;
}

interface Scene3DViewportProps {
  state: CanvasScene3DState;
  onStateChange: (updater: (state: CanvasScene3DState) => CanvasScene3DState) => void;
}

const MODEL_OBJECT_ID = 'scene3d-model';

export type Scene3DFreeView = 'front' | 'right' | 'top';

function toVector3(value: CanvasScene3DVector3) {
  return new THREE.Vector3(value[0], value[1], value[2]);
}

function vectorFromThree(value: THREE.Vector3): CanvasScene3DVector3 {
  return [
    Number(value.x.toFixed(4)),
    Number(value.y.toFixed(4)),
    Number(value.z.toFixed(4)),
  ];
}

function aspectRatioNumber(aspectRatio: CanvasFixedAspectRatio) {
  const [width, height] = aspectRatio.split(':').map(Number);
  return width / height;
}

function captureSizeForAspectRatio(aspectRatio: CanvasFixedAspectRatio) {
  const ratio = aspectRatioNumber(aspectRatio);
  const longEdge = 1024;
  if (ratio >= 1) {
    return {
      width: longEdge,
      height: Math.round(longEdge / ratio),
    };
  }
  return {
    width: Math.round(longEdge * ratio),
    height: longEdge,
  };
}

function transformFromObject(object: THREE.Object3D): CanvasScene3DTransform {
  return {
    position: vectorFromThree(object.position),
    rotation: [
      Number(object.rotation.x.toFixed(4)),
      Number(object.rotation.y.toFixed(4)),
      Number(object.rotation.z.toFixed(4)),
    ],
    scale: vectorFromThree(object.scale),
  };
}

function applyTransform(object: THREE.Object3D, transform: CanvasScene3DTransform) {
  object.position.fromArray(transform.position);
  object.rotation.set(transform.rotation[0], transform.rotation[1], transform.rotation[2]);
  object.scale.fromArray(transform.scale);
}

function assignSceneObjectId(object: THREE.Object3D, id: string) {
  object.userData.sceneObjectId = id;
  object.traverse((child) => {
    child.userData.sceneObjectId = id;
  });
}

function createObjectLabel(name: string) {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  canvas.width = 256;
  canvas.height = 64;
  if (!context) {
    return new THREE.Sprite();
  }
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = 'rgba(15, 23, 42, 0.82)';
  context.beginPath();
  context.roundRect(14, 12, 228, 40, 20);
  context.fill();
  context.fillStyle = '#ffffff';
  context.font = '700 22px sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(name.slice(0, 18), 128, 32);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: texture,
    depthTest: false,
    depthWrite: false,
    transparent: true,
  }));
  sprite.scale.set(1.25, 0.32, 1);
  sprite.userData.scene3dLabel = true;
  return sprite;
}

function material(color: string, roughness = 0.72) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness: 0.05,
  });
}

function prepareMesh(mesh: THREE.Mesh) {
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function createFigureObject(color: string) {
  const group = new THREE.Group();
  const monkeyMaterial = material(color, 0.82);
  const shadowMaterial = material('#6f7782', 0.9);
  const innerEarMaterial = material('#9ca3af', 0.86);
  monkeyMaterial.flatShading = true;
  shadowMaterial.flatShading = true;
  innerEarMaterial.flatShading = true;

  function ellipsoid(
    radius: number,
    scale: [number, number, number],
    position: [number, number, number],
    meshMaterial: THREE.Material = monkeyMaterial,
    segments = 12,
    rings = 8,
  ) {
    const mesh = prepareMesh(new THREE.Mesh(new THREE.SphereGeometry(radius, segments, rings), meshMaterial));
    mesh.scale.set(scale[0], scale[1], scale[2]);
    mesh.position.set(position[0], position[1], position[2]);
    return mesh;
  }

  function box(
    size: [number, number, number],
    position: [number, number, number],
    meshMaterial: THREE.Material = monkeyMaterial,
  ) {
    const mesh = prepareMesh(new THREE.Mesh(new THREE.BoxGeometry(size[0], size[1], size[2], 1, 1, 1), meshMaterial));
    mesh.position.set(position[0], position[1], position[2]);
    return mesh;
  }

  const head = ellipsoid(0.68, [1.0, 0.78, 0.72], [0, 1.08, 0.02], monkeyMaterial, 14, 9);
  group.add(head);

  const crown = ellipsoid(0.5, [1.0, 0.48, 0.48], [0, 1.43, 0.08], monkeyMaterial, 12, 7);
  group.add(crown);

  const leftCheek = ellipsoid(0.3, [0.86, 0.55, 0.7], [-0.34, 0.92, 0.32], monkeyMaterial, 10, 6);
  group.add(leftCheek);
  const rightCheek = leftCheek.clone();
  rightCheek.position.x = 0.34;
  group.add(rightCheek);

  const leftEar = ellipsoid(0.38, [0.34, 1.0, 0.72], [-0.72, 1.08, -0.03], monkeyMaterial, 12, 8);
  leftEar.rotation.z = -0.14;
  leftEar.rotation.y = 0.3;
  group.add(leftEar);
  const rightEar = leftEar.clone();
  rightEar.position.x = 0.72;
  rightEar.rotation.z = 0.14;
  rightEar.rotation.y = -0.3;
  group.add(rightEar);

  const leftInnerEar = ellipsoid(0.28, [0.16, 0.82, 0.58], [-0.745, 1.07, 0.02], innerEarMaterial, 10, 6);
  leftInnerEar.rotation.z = -0.12;
  leftInnerEar.rotation.y = 0.34;
  group.add(leftInnerEar);
  const rightInnerEar = leftInnerEar.clone();
  rightInnerEar.position.x = 0.745;
  rightInnerEar.rotation.z = 0.12;
  rightInnerEar.rotation.y = -0.34;
  group.add(rightInnerEar);

  const muzzle = ellipsoid(0.42, [1.08, 0.42, 0.58], [0, 0.79, 0.53], monkeyMaterial, 12, 7);
  muzzle.rotation.x = -0.05;
  group.add(muzzle);

  const lowerMuzzle = ellipsoid(0.3, [0.95, 0.35, 0.5], [0, 0.58, 0.47], monkeyMaterial, 10, 6);
  group.add(lowerMuzzle);

  const browPlate = box([0.72, 0.12, 0.16], [0, 1.22, 0.61], monkeyMaterial);
  browPlate.rotation.x = 0.08;
  group.add(browPlate);

  const bridge = box([0.12, 0.32, 0.12], [0, 1.05, 0.67], monkeyMaterial);
  bridge.rotation.x = -0.08;
  group.add(bridge);

  const eyeMaterial = new THREE.MeshStandardMaterial({
    color: '#59616d',
    roughness: 0.94,
    metalness: 0,
    side: THREE.DoubleSide,
  });
  const leftEyeSocket = prepareMesh(new THREE.Mesh(new THREE.CircleGeometry(0.15, 14), eyeMaterial));
  leftEyeSocket.position.set(-0.23, 1.08, 0.735);
  leftEyeSocket.scale.set(1.22, 0.78, 1);
  group.add(leftEyeSocket);
  const rightEyeSocket = leftEyeSocket.clone();
  rightEyeSocket.position.x = 0.23;
  group.add(rightEyeSocket);

  const nosePad = ellipsoid(0.12, [1.1, 0.52, 0.32], [0, 0.88, 0.78], shadowMaterial, 8, 5);
  group.add(nosePad);

  const leftNostril = ellipsoid(0.035, [1.15, 0.75, 0.42], [-0.09, 0.87, 0.84], shadowMaterial, 8, 5);
  group.add(leftNostril);
  const rightNostril = leftNostril.clone();
  rightNostril.position.x = 0.09;
  group.add(rightNostril);

  const mouth = box([0.46, 0.045, 0.045], [0, 0.66, 0.79], shadowMaterial);
  mouth.rotation.x = -0.08;
  group.add(mouth);

  const chinPlane = box([0.32, 0.08, 0.09], [0, 0.51, 0.64], monkeyMaterial);
  chinPlane.rotation.x = -0.16;
  group.add(chinPlane);

  return group;
}

function createPrimitiveObject(object: CanvasScene3DObject) {
  if (object.kind === 'figure') {
    return createFigureObject(object.color);
  }

  const objectMaterial = material(object.color);
  if (object.kind === 'cylinder') {
    return prepareMesh(new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 1, 48), objectMaterial));
  }
  if (object.kind === 'cone') {
    return prepareMesh(new THREE.Mesh(new THREE.ConeGeometry(0.65, 1, 48), objectMaterial));
  }
  if (object.kind === 'sphere') {
    return prepareMesh(new THREE.Mesh(new THREE.SphereGeometry(0.5, 32, 16), objectMaterial));
  }
  if (object.kind === 'torus') {
    return prepareMesh(new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.14, 18, 54), objectMaterial));
  }
  if (object.kind === 'pyramid') {
    return prepareMesh(new THREE.Mesh(new THREE.ConeGeometry(0.6, 1.1, 4), objectMaterial));
  }
  return prepareMesh(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), objectMaterial));
}

function prepareImportedModel(object: THREE.Object3D, id: string, name: string) {
  object.name = name;
  object.traverse((child) => {
    child.castShadow = true;
    child.receiveShadow = true;
  });
  assignSceneObjectId(object, id);
}

async function loadImportedModel(
  model: CanvasScene3DState['model'],
  onLoad: (object: THREE.Object3D) => void,
  onError: () => void,
) {
  if (!model?.dataUrl) {
    return;
  }

  if (/\.obj$/i.test(model.fileName)) {
    const { OBJLoader } = await import('three/examples/jsm/loaders/OBJLoader.js');
    new OBJLoader().load(model.dataUrl, onLoad, undefined, onError);
    return;
  }

  if (/\.fbx$/i.test(model.fileName)) {
    const { FBXLoader } = await import('three/examples/jsm/loaders/FBXLoader.js');
    new FBXLoader().load(model.dataUrl, onLoad, undefined, onError);
    return;
  }

  const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
  new GLTFLoader().load(
    model.dataUrl,
    (gltf) => onLoad(gltf.scene),
    undefined,
    onError,
  );
}

function findSceneObjectId(object?: THREE.Object3D | null): string | undefined {
  let current = object;
  while (current) {
    if (typeof current.userData.sceneObjectId === 'string') {
      return current.userData.sceneObjectId;
    }
    current = current.parent;
  }
  return undefined;
}

function structureKey(state: CanvasScene3DState) {
  return JSON.stringify({
    showLabels: state.scene.showLabels,
    objects: state.objects.map((object) => ({
      id: object.id,
      kind: object.kind,
      color: object.color,
      name: object.name,
      visible: object.visible,
      locked: object.locked,
    })),
    model: state.model ? {
      fileName: state.model.fileName,
      dataUrl: state.model.dataUrl,
    } : undefined,
  });
}

function transformKey(state: CanvasScene3DState) {
  return JSON.stringify({
    objects: state.objects.map((object) => ({
      id: object.id,
      transform: object.transform,
    })),
    model: state.model?.transform,
  });
}

function objectFocusPoint(object: THREE.Object3D) {
  const box = new THREE.Box3().setFromObject(object);
  if (!box.isEmpty()) {
    return box.getCenter(new THREE.Vector3());
  }
  return object.position.clone();
}

function addLabelToObject(object: THREE.Object3D, name: string) {
  const box = new THREE.Box3().setFromObject(object);
  const sprite = createObjectLabel(name);
  const height = box.isEmpty() ? 1.5 : box.max.y - box.min.y;
  sprite.position.set(0, height + 0.35, 0);
  object.add(sprite);
}

function viewPositionForTarget(view: Scene3DFreeView, target: THREE.Vector3, distance = 6) {
  if (view === 'top') {
    return new THREE.Vector3(target.x, target.y + distance, target.z + 0.001);
  }
  if (view === 'right') {
    return new THREE.Vector3(target.x + distance, target.y + 0.8, target.z);
  }
  return new THREE.Vector3(target.x, target.y + 0.8, target.z + distance);
}

export const Scene3DViewport = forwardRef<Scene3DViewportHandle, Scene3DViewportProps>(
  function Scene3DViewport({ state, onStateChange }, ref) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
    const sceneRef = useRef<THREE.Scene | null>(null);
    const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
    const freeCameraRef = useRef<THREE.PerspectiveCamera | null>(null);
    const orbitRef = useRef<OrbitControls | null>(null);
    const transformRef = useRef<TransformControls | null>(null);
    const gridRef = useRef<THREE.GridHelper | null>(null);
    const objectMapRef = useRef<Map<string, THREE.Object3D>>(new Map());
    const activeCameraRef = useRef<THREE.PerspectiveCamera | null>(null);
    const raycasterRef = useRef(new THREE.Raycaster());
    const pointerRef = useRef(new THREE.Vector2());
    const transformDraggingRef = useRef(false);
    const stateRef = useRef(state);
    const onStateChangeRef = useRef(onStateChange);
    const currentStructureKey = useMemo(() => structureKey(state), [state]);
    const currentTransformKey = useMemo(() => transformKey(state), [state]);

    useEffect(() => {
      stateRef.current = state;
    }, [state]);

    useEffect(() => {
      onStateChangeRef.current = onStateChange;
    }, [onStateChange]);

    useImperativeHandle(ref, () => ({
      capture: (captureState) => {
        const renderer = rendererRef.current;
        const scene = sceneRef.current;
        const camera = cameraRef.current;
        if (!renderer || !scene || !camera) {
          return undefined;
        }
        const sourceState = captureState ?? stateRef.current;
        const previousSize = renderer.getSize(new THREE.Vector2());
        const previousAspect = camera.aspect;
        const previousPosition = camera.position.clone();
        const previousQuaternion = camera.quaternion.clone();
        const captureSize = captureSizeForAspectRatio(sourceState.aspectRatio);

        camera.position.copy(toVector3(sourceState.camera.position));
        camera.lookAt(toVector3(sourceState.camera.target));
        camera.setFocalLength(sourceState.focalLengthMm);
        camera.aspect = aspectRatioNumber(sourceState.aspectRatio);
        camera.updateProjectionMatrix();
        renderer.setSize(captureSize.width, captureSize.height, false);
        renderer.render(scene, camera);
        const canvas = renderer.domElement;
        const result = {
          dataUrl: canvas.toDataURL('image/png'),
          width: canvas.width,
          height: canvas.height,
        };

        renderer.setSize(previousSize.x, previousSize.y, false);
        camera.aspect = previousAspect;
        camera.position.copy(previousPosition);
        camera.quaternion.copy(previousQuaternion);
        camera.updateProjectionMatrix();
        return result;
      },
      readCamera: () => {
        const camera = activeCameraRef.current;
        const orbit = orbitRef.current;
        if (!camera) {
          return undefined;
        }
        return {
          position: vectorFromThree(camera.position),
          target: orbit ? vectorFromThree(orbit.target) : stateRef.current.camera.target,
        };
      },
      focusSelected: () => {
        const orbit = orbitRef.current;
        const freeCamera = freeCameraRef.current;
        if (!orbit || !freeCamera) {
          return;
        }
        const selectedId = stateRef.current.selectedObjectId;
        const selectedObject = selectedId && stateRef.current.objects.find((item) => item.id === selectedId)?.locked !== true
          ? objectMapRef.current.get(selectedId)
          : undefined;
        const target = selectedObject ? objectFocusPoint(selectedObject) : new THREE.Vector3(0, 1, 0);
        const offset = freeCamera.position.clone().sub(orbit.target);
        const distance = Math.max(offset.length(), 3.5);
        orbit.target.copy(target);
        if (offset.lengthSq() > 0.001) {
          freeCamera.position.copy(target.clone().add(offset.normalize().multiplyScalar(distance)));
        }
        freeCamera.lookAt(target);
        orbit.update();
      },
      setFreeView: (view) => {
        const orbit = orbitRef.current;
        const freeCamera = freeCameraRef.current;
        if (!orbit || !freeCamera) {
          return;
        }
        const selectedId = stateRef.current.selectedObjectId;
        const selectedObject = selectedId ? objectMapRef.current.get(selectedId) : undefined;
        const target = selectedObject ? objectFocusPoint(selectedObject) : new THREE.Vector3(0, 1, 0);
        orbit.target.copy(target);
        freeCamera.position.copy(viewPositionForTarget(view, target));
        freeCamera.lookAt(target);
        orbit.update();
      },
    }), []);

    useEffect(() => {
      const container = containerRef.current;
      if (!container) {
        return undefined;
      }

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(stateRef.current.scene.backgroundColor);
      sceneRef.current = scene;

      const camera = new THREE.PerspectiveCamera(48, 1, 0.05, 200);
      cameraRef.current = camera;
      const freeCamera = new THREE.PerspectiveCamera(48, 1, 0.05, 200);
      freeCamera.position.set(5.5, 3.2, 5.5);
      freeCamera.lookAt(0, 1, 0);
      freeCameraRef.current = freeCamera;
      activeCameraRef.current = camera;

      const renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false,
        preserveDrawingBuffer: true,
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.domElement.className = 'scene3d-viewport__canvas';
      container.appendChild(renderer.domElement);
      rendererRef.current = renderer;

      const hemi = new THREE.HemisphereLight('#ffffff', '#94a3b8', 2.3);
      scene.add(hemi);
      const keyLight = new THREE.DirectionalLight('#ffffff', 2.6);
      keyLight.position.set(3.2, 5.5, 4.8);
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      scene.add(keyLight);
      const fillLight = new THREE.DirectionalLight('#e0f2fe', 0.8);
      fillLight.position.set(-3.5, 2.2, 2.2);
      scene.add(fillLight);

      const grid = new THREE.GridHelper(8, 16, '#7c8794', '#c4ccd7');
      grid.position.y = 0;
      grid.visible = stateRef.current.scene.showGrid;
      gridRef.current = grid;
      scene.add(grid);

      const transformControls = new TransformControls(camera, renderer.domElement);
      transformControls.setSize(0.82);
      transformRef.current = transformControls;
      scene.add(transformControls.getHelper());

      const orbit = new OrbitControls(freeCamera, renderer.domElement);
      orbit.enableDamping = true;
      orbit.dampingFactor = 0.08;
      orbit.enableZoom = true;
      orbit.zoomSpeed = 0.85;
      orbit.minDistance = 1.2;
      orbit.maxDistance = 24;
      orbit.mouseButtons = {
        LEFT: null,
        MIDDLE: THREE.MOUSE.ROTATE,
        RIGHT: THREE.MOUSE.PAN,
      };
      orbit.target.set(0, 1.15, 0);
      orbitRef.current = orbit;

      const handleDraggingChanged = (event: { value: unknown }) => {
        const dragging = Boolean(event.value);
        transformDraggingRef.current = dragging;
        orbit.enabled = !dragging;
      };
      const handleObjectChange = () => {
        const selectedId = stateRef.current.selectedObjectId;
        const object = selectedId ? objectMapRef.current.get(selectedId) : undefined;
        if (!selectedId || !object) {
          return;
        }
        const nextTransform = transformFromObject(object);
        if (stateRef.current.scene.snapToGrid && selectedId !== MODEL_OBJECT_ID) {
          nextTransform.position = nextTransform.position.map((value) => Number((Math.round(value * 2) / 2).toFixed(4))) as CanvasScene3DVector3;
          applyTransform(object, nextTransform);
        }
        onStateChangeRef.current((current) => {
          if (selectedId === MODEL_OBJECT_ID && current.model) {
            return {
              ...current,
              model: {
                ...current.model,
                transform: nextTransform,
              },
              updatedAt: new Date().toISOString(),
            };
          }
          return {
            ...current,
            objects: current.objects.map((item) => (
              item.id === selectedId ? { ...item, transform: nextTransform } : item
            )),
            updatedAt: new Date().toISOString(),
          };
        });
      };
      const handleOrbitEnd = () => {
        if (stateRef.current.viewMode !== 'camera') {
          return;
        }
        onStateChangeRef.current((current) => ({
          ...current,
          camera: {
            position: vectorFromThree(camera.position),
            target: vectorFromThree(orbit.target),
          },
          updatedAt: new Date().toISOString(),
        }));
      };
      const handlePointerDown = (event: PointerEvent) => {
        if (event.button === 1) {
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        if (transformDraggingRef.current) {
          return;
        }
        if (event.button !== 0) {
          return;
        }
        const rect = renderer.domElement.getBoundingClientRect();
        pointerRef.current.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
        pointerRef.current.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
        raycasterRef.current.setFromCamera(pointerRef.current, activeCameraRef.current ?? camera);
        const hits = raycasterRef.current.intersectObjects(scene.children, true);
        const objectId = hits.map((hit) => findSceneObjectId(hit.object)).find(Boolean);
        if (!objectId) {
          return;
        }
        onStateChangeRef.current((current) => ({
          ...current,
          selectedObjectId: objectId,
        }));
      };
      const handleAuxClick = (event: MouseEvent) => {
        if (event.button === 1) {
          event.preventDefault();
          event.stopPropagation();
        }
      };

      transformControls.addEventListener('dragging-changed', handleDraggingChanged);
      transformControls.addEventListener('objectChange', handleObjectChange);
      orbit.addEventListener('end', handleOrbitEnd);
      renderer.domElement.addEventListener('pointerdown', handlePointerDown);
      renderer.domElement.addEventListener('auxclick', handleAuxClick);

      const resizeObserver = new ResizeObserver(() => {
        const width = Math.max(1, container.clientWidth);
        const height = Math.max(1, container.clientHeight);
        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        freeCamera.aspect = width / height;
        camera.updateProjectionMatrix();
        freeCamera.updateProjectionMatrix();
      });
      resizeObserver.observe(container);

      let frame = 0;
      const render = () => {
        orbit.update();
        renderer.render(scene, activeCameraRef.current ?? camera);
        frame = window.requestAnimationFrame(render);
      };
      render();

      return () => {
        window.cancelAnimationFrame(frame);
        resizeObserver.disconnect();
        renderer.domElement.removeEventListener('auxclick', handleAuxClick);
        renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
        orbit.removeEventListener('end', handleOrbitEnd);
        transformControls.removeEventListener('dragging-changed', handleDraggingChanged);
        transformControls.removeEventListener('objectChange', handleObjectChange);
        transformControls.dispose();
        orbit.dispose();
        renderer.dispose();
        renderer.domElement.remove();
        objectMapRef.current.clear();
        scene.clear();
        sceneRef.current = null;
        cameraRef.current = null;
        freeCameraRef.current = null;
        activeCameraRef.current = null;
        rendererRef.current = null;
        orbitRef.current = null;
        transformRef.current = null;
      };
    }, []);

    useEffect(() => {
      const scene = sceneRef.current;
      if (!scene) {
        return undefined;
      }
      const nextState = stateRef.current;

      const previousObjects = objectMapRef.current;
      previousObjects.forEach((object) => {
        scene.remove(object);
      });
      previousObjects.clear();

      nextState.objects.filter((object) => object.visible !== false).forEach((object) => {
        const threeObject = createPrimitiveObject(object);
        threeObject.name = object.name;
        applyTransform(threeObject, object.transform);
        assignSceneObjectId(threeObject, object.id);
        if (nextState.scene.showLabels) {
          addLabelToObject(threeObject, object.name);
        }
        scene.add(threeObject);
        previousObjects.set(object.id, threeObject);
      });

      let disposed = false;
      if (nextState.model?.dataUrl) {
        void loadImportedModel(
          nextState.model,
          (model) => {
            if (disposed) {
              return;
            }
            const currentModel = stateRef.current.model;
            prepareImportedModel(model, MODEL_OBJECT_ID, currentModel?.fileName ?? 'Imported model');
            applyTransform(model, currentModel?.transform ?? {
              position: [0, 0, 0],
              rotation: [0, 0, 0],
              scale: [1, 1, 1],
            });
            scene.add(model);
            previousObjects.set(MODEL_OBJECT_ID, model);
            if (stateRef.current.selectedObjectId === MODEL_OBJECT_ID) {
              transformRef.current?.attach(model);
            }
          },
          () => undefined,
        ).catch(() => undefined);
      }

      return () => {
        disposed = true;
      };
    }, [currentStructureKey]);

    useEffect(() => {
      if (transformDraggingRef.current) {
        return;
      }
      const nextState = stateRef.current;
      nextState.objects.forEach((object) => {
        const threeObject = objectMapRef.current.get(object.id);
        if (threeObject) {
          applyTransform(threeObject, object.transform);
        }
      });
      if (nextState.model) {
        const model = objectMapRef.current.get(MODEL_OBJECT_ID);
        if (model) {
          applyTransform(model, nextState.model.transform);
        }
      }
    }, [currentTransformKey]);

    useEffect(() => {
      const camera = cameraRef.current;
      const freeCamera = freeCameraRef.current;
      const orbit = orbitRef.current;
      const transformControls = transformRef.current;
      if (!camera || !freeCamera || !orbit || !transformControls) {
        return;
      }

      if (sceneRef.current) {
        sceneRef.current.background = new THREE.Color(state.scene.backgroundColor);
      }
      if (gridRef.current) {
        gridRef.current.visible = state.scene.showGrid;
      }
      camera.position.copy(toVector3(state.camera.position));
      camera.lookAt(toVector3(state.camera.target));
      camera.setFocalLength(state.focalLengthMm);
      freeCamera.setFocalLength(state.focalLengthMm);
      const activeCamera = state.viewMode === 'free' ? freeCamera : camera;
      activeCameraRef.current = activeCamera;
      orbit.object = activeCamera;
      if (state.viewMode === 'camera') {
        orbit.target.copy(toVector3(state.camera.target));
      }
      orbit.enabled = !transformDraggingRef.current;
      orbit.update();
      transformControls.camera = activeCamera;
      transformControls.setMode(state.transformMode);
    }, [
      state.camera,
      state.focalLengthMm,
      state.scene,
      state.transformMode,
      state.viewMode,
    ]);

    useEffect(() => {
      const transformControls = transformRef.current;
      if (!transformControls) {
        return;
      }
      const selectedObject = state.selectedObjectId
        && state.objects.find((object) => object.id === state.selectedObjectId)?.locked !== true
        ? objectMapRef.current.get(state.selectedObjectId)
        : undefined;
      if (selectedObject) {
        transformControls.attach(selectedObject);
      } else {
        transformControls.detach();
      }
    }, [
      currentStructureKey,
      state.selectedObjectId,
      state.transformMode,
    ]);

    return (
      <div ref={containerRef} className="scene3d-viewport">
        {state.scene.showRuleOfThirds ? <div className="scene3d-viewport__reticle" aria-hidden="true" /> : null}
      </div>
    );
  },
);
