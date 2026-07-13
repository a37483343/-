import type {
  CanvasFixedAspectRatio,
  CanvasScene3DObject,
  CanvasScene3DPrimitiveKind,
  CanvasScene3DSceneSettings,
  CanvasScene3DState,
  CanvasScene3DTransform,
  CanvasScene3DVector3,
} from '../../types';

const DEFAULT_TRANSFORM: CanvasScene3DTransform = {
  position: [0, 0, 0],
  rotation: [0, 0, 0],
  scale: [1, 1, 1],
};

const SUPPORTED_ASPECT_RATIOS = new Set<CanvasFixedAspectRatio>(['1:1', '4:3', '3:4', '16:9', '9:16']);
const SUPPORTED_PRIMITIVES = new Set<CanvasScene3DPrimitiveKind>([
  'box',
  'cylinder',
  'cone',
  'sphere',
  'torus',
  'pyramid',
  'plane',
  'figure',
]);

const DEFAULT_SCENE_SETTINGS: CanvasScene3DSceneSettings = {
  backgroundColor: '#e8eef5',
  showGrid: true,
  showRuleOfThirds: true,
  showLabels: false,
  snapToGrid: false,
};
const SUZANNE_DEFAULT_COLOR = '#b8bec6';
const LEGACY_SUZANNE_DEFAULT_COLOR = '#f97316';

function cloneTransform(transform: CanvasScene3DTransform): CanvasScene3DTransform {
  return {
    position: [...transform.position] as CanvasScene3DVector3,
    rotation: [...transform.rotation] as CanvasScene3DVector3,
    scale: [...transform.scale] as CanvasScene3DVector3,
  };
}

function vector3(value: unknown, fallback: CanvasScene3DVector3): CanvasScene3DVector3 {
  if (!Array.isArray(value) || value.length !== 3) {
    return [...fallback] as CanvasScene3DVector3;
  }
  return value.map((item, index) => (
    Number.isFinite(Number(item)) ? Number(item) : fallback[index]
  )) as CanvasScene3DVector3;
}

function transform(value: unknown, fallback = DEFAULT_TRANSFORM): CanvasScene3DTransform {
  const input = value as Partial<CanvasScene3DTransform> | undefined;
  return {
    position: vector3(input?.position, fallback.position),
    rotation: vector3(input?.rotation, fallback.rotation),
    scale: vector3(input?.scale, fallback.scale),
  };
}

export function createScene3DObjectId(kind: CanvasScene3DPrimitiveKind) {
  return `scene3d-${kind}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function createScene3DPrimitive(
  kind: CanvasScene3DPrimitiveKind,
  patch: Partial<CanvasScene3DObject> = {},
): CanvasScene3DObject {
  const defaults: Record<CanvasScene3DPrimitiveKind, Omit<CanvasScene3DObject, 'id'>> = {
    box: {
      name: 'Box',
      kind: 'box',
      color: '#8b929b',
      transform: { position: [0, 0.5, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
    },
    cylinder: {
      name: 'Cylinder',
      kind: 'cylinder',
      color: '#8b929b',
      transform: { position: [0, 1, 0], rotation: [0, 0, 0], scale: [1, 2, 1] },
    },
    cone: {
      name: 'Cone',
      kind: 'cone',
      color: '#8b929b',
      transform: { position: [0, 2.2, 0], rotation: [0, 0, 0], scale: [1.25, 1, 1.25] },
    },
    sphere: {
      name: 'Sphere',
      kind: 'sphere',
      color: '#8b929b',
      transform: { position: [0, 1, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
    },
    torus: {
      name: 'Torus',
      kind: 'torus',
      color: '#8b929b',
      transform: { position: [0, 0.55, 0], rotation: [Math.PI / 2, 0, 0], scale: [1, 1, 1] },
    },
    pyramid: {
      name: 'Pyramid',
      kind: 'pyramid',
      color: '#8b929b',
      transform: { position: [0, 1, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
    },
    plane: {
      name: 'Plane',
      kind: 'plane',
      color: '#9aa2ad',
      transform: { position: [0, 0.02, 0], rotation: [0, 0, 0], scale: [3, 0.08, 1.6] },
    },
    figure: {
      name: 'Suzanne monkey',
      kind: 'figure',
      color: SUZANNE_DEFAULT_COLOR,
      transform: { position: [0.18, 0.45, 1.15], rotation: [0, 0.15, 0], scale: [0.9, 0.9, 0.9] },
    },
  };
  const base = defaults[kind] ?? defaults.box;
  return {
    ...base,
    id: patch.id ?? createScene3DObjectId(kind),
    ...patch,
    kind,
    visible: patch.visible ?? base.visible ?? true,
    locked: patch.locked ?? base.locked ?? false,
    transform: transform(patch.transform, base.transform),
  };
}

function sceneSettings(value: unknown): CanvasScene3DSceneSettings {
  const input = value as Partial<CanvasScene3DSceneSettings> | undefined;
  return {
    backgroundColor: typeof input?.backgroundColor === 'string' && input.backgroundColor
      ? input.backgroundColor
      : DEFAULT_SCENE_SETTINGS.backgroundColor,
    showGrid: input?.showGrid ?? DEFAULT_SCENE_SETTINGS.showGrid,
    showRuleOfThirds: input?.showRuleOfThirds ?? DEFAULT_SCENE_SETTINGS.showRuleOfThirds,
    showLabels: input?.showLabels ?? DEFAULT_SCENE_SETTINGS.showLabels,
    snapToGrid: input?.snapToGrid ?? DEFAULT_SCENE_SETTINGS.snapToGrid,
  };
}

export function createDefaultScene3DState(): CanvasScene3DState {
  return {
    version: 1,
    aspectRatio: '9:16',
    focalLengthMm: 39,
    viewMode: 'camera',
    transformMode: 'translate',
    selectedObjectId: 'scene3d-figure',
    camera: {
      position: [0, 1.8, 5.2],
      target: [0.12, 1.02, 0.35],
    },
    scene: DEFAULT_SCENE_SETTINGS,
    objects: [
      createScene3DPrimitive('cylinder', {
        id: 'scene3d-tower',
        name: 'Tower body',
        transform: { position: [-1.15, 1.35, -0.6], rotation: [0, 0, 0], scale: [0.85, 1.65, 0.85] },
      }),
      createScene3DPrimitive('cone', {
        id: 'scene3d-roof',
        name: 'Roof guide',
        transform: { position: [-1.15, 3.05, -0.6], rotation: [0, 0, 0], scale: [1.25, 1, 1.25] },
      }),
      createScene3DPrimitive('box', {
        id: 'scene3d-left-wall',
        name: 'Left wall',
        transform: { position: [-1.95, 0.55, -0.6], rotation: [0, 0, 0], scale: [0.95, 0.45, 0.7] },
      }),
      createScene3DPrimitive('box', {
        id: 'scene3d-back-wall',
        name: 'Back wall',
        transform: { position: [0.35, 0.65, -0.72], rotation: [0, 0, 0], scale: [2.2, 0.55, 0.45] },
      }),
      createScene3DPrimitive('box', {
        id: 'scene3d-right-block',
        name: 'Right block',
        transform: { position: [2.2, 0.95, -0.3], rotation: [0, 0, 0], scale: [0.75, 1.9, 0.75] },
      }),
      createScene3DPrimitive('figure', {
        id: 'scene3d-figure',
        name: 'Suzanne monkey',
      }),
    ],
    updatedAt: new Date().toISOString(),
  };
}

export function cloneScene3DState(state: CanvasScene3DState): CanvasScene3DState {
  return {
    ...state,
    camera: {
      position: [...state.camera.position] as CanvasScene3DVector3,
      target: [...state.camera.target] as CanvasScene3DVector3,
    },
    objects: state.objects.map((object) => ({
      ...object,
      transform: cloneTransform(object.transform),
    })),
    scene: {
      ...state.scene,
    },
    model: state.model
      ? {
          ...state.model,
          transform: cloneTransform(state.model.transform),
        }
      : undefined,
  };
}

function normalizeSceneObjectDefaults(object: CanvasScene3DObject): CanvasScene3DObject {
  if (
    object.kind === 'figure' &&
    object.name === 'Suzanne monkey' &&
    object.color.toLowerCase() === LEGACY_SUZANNE_DEFAULT_COLOR
  ) {
    return {
      ...object,
      color: SUZANNE_DEFAULT_COLOR,
    };
  }
  return object;
}

export function normalizeScene3DState(value: unknown): CanvasScene3DState {
  const defaults = createDefaultScene3DState();
  const input = value as Partial<CanvasScene3DState> | undefined;
  if (!input || typeof input !== 'object') {
    return defaults;
  }

  const persistedObjects = Array.isArray(input.objects)
    ? input.objects as Array<Partial<CanvasScene3DObject>>
    : undefined;
  const objects = persistedObjects
    ? persistedObjects
        .filter((object) => (
          Boolean(object) &&
          typeof object === 'object' &&
          SUPPORTED_PRIMITIVES.has(object.kind as CanvasScene3DPrimitiveKind)
        ))
        .map((object) => normalizeSceneObjectDefaults(createScene3DPrimitive(object.kind as CanvasScene3DPrimitiveKind, object)))
    : defaults.objects;

  return {
    version: 1,
    aspectRatio: SUPPORTED_ASPECT_RATIOS.has(input.aspectRatio as CanvasFixedAspectRatio)
      ? input.aspectRatio as CanvasFixedAspectRatio
      : defaults.aspectRatio,
    focalLengthMm: Number.isFinite(Number(input.focalLengthMm))
      ? Math.min(90, Math.max(18, Number(input.focalLengthMm)))
      : defaults.focalLengthMm,
    viewMode: input.viewMode === 'free' ? 'free' : 'camera',
    transformMode: input.transformMode === 'rotate' || input.transformMode === 'scale'
      ? input.transformMode
      : 'translate',
    selectedObjectId: typeof input.selectedObjectId === 'string'
      ? input.selectedObjectId
      : defaults.selectedObjectId,
    camera: {
      position: vector3(input.camera?.position, defaults.camera.position),
      target: vector3(input.camera?.target, defaults.camera.target),
    },
    scene: sceneSettings(input.scene),
    objects: objects.length ? objects : defaults.objects,
    model: input.model?.dataUrl && input.model.fileName
      ? {
          fileName: input.model.fileName,
          dataUrl: input.model.dataUrl,
          transform: transform(input.model.transform, {
            position: [0.2, 0.9, 1.25],
            rotation: [0, 0, 0],
            scale: [1, 1, 1],
          }),
        }
      : undefined,
    updatedAt: typeof input.updatedAt === 'string' ? input.updatedAt : defaults.updatedAt,
  };
}
