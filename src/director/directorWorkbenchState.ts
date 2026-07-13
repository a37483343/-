import type {
  DirectorCameraShot,
  DirectorTransform,
  DirectorVector3,
  DirectorWorkbenchObject,
  DirectorWorkbenchPrimitiveKind,
  DirectorWorkbenchProject,
} from './directorWorkbenchTypes';

export const DIRECTOR_WORKBENCH_STORAGE_KEY = 'dark-ai-director-workbench-v1';

const CHARACTER_COLORS = ['#2563eb', '#dc2626', '#ea580c', '#16a34a', '#9333ea', '#0891b2'];
const PRIMITIVE_COLORS: Record<DirectorWorkbenchPrimitiveKind, string> = {
  box: '#8b929b',
  sphere: '#64748b',
  cylinder: '#7c8794',
  cone: '#94a3b8',
  torus: '#0f766e',
  pyramid: '#a16207',
};

const DEFAULT_TRANSFORM: DirectorTransform = {
  position: [0, 0, 0],
  rotation: [0, 0, 0],
  scale: [1, 1, 1],
};

function nowIso() {
  return new Date().toISOString();
}

function id(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function vector3(value: unknown, fallback: DirectorVector3): DirectorVector3 {
  if (!Array.isArray(value) || value.length !== 3) {
    return [...fallback] as DirectorVector3;
  }
  return value.map((item, index) => (
    Number.isFinite(Number(item)) ? Number(item) : fallback[index]
  )) as DirectorVector3;
}

function transform(value: unknown, fallback = DEFAULT_TRANSFORM): DirectorTransform {
  const input = value as Partial<DirectorTransform> | undefined;
  return {
    position: vector3(input?.position, fallback.position),
    rotation: vector3(input?.rotation, fallback.rotation),
    scale: vector3(input?.scale, fallback.scale),
  };
}

export function createDirectorCameraShot(patch: Partial<DirectorCameraShot> = {}): DirectorCameraShot {
  return {
    id: patch.id ?? id('director-camera'),
    name: patch.name ?? '机位 01',
    fov: Number.isFinite(Number(patch.fov)) ? Math.min(90, Math.max(18, Number(patch.fov))) : 40,
    transform: transform(patch.transform, {
      position: [0, 1.8, 5.4],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
    }),
    target: vector3(patch.target, [0, 1.05, 0.25]),
    lastCaptureUrl: patch.lastCaptureUrl,
  };
}

export function createDirectorCharacter(index = 0, patch: Partial<DirectorWorkbenchObject> = {}): DirectorWorkbenchObject {
  return {
    id: patch.id ?? id('director-character'),
    name: patch.name ?? `角色 ${index + 1}`,
    kind: 'character',
    visible: patch.visible ?? true,
    locked: patch.locked ?? false,
    color: patch.color ?? CHARACTER_COLORS[index % CHARACTER_COLORS.length],
    transform: transform(patch.transform, {
      position: [Number(((index % 4) - 1.5).toFixed(2)) * 0.8, 0.9, Number((0.85 + Math.floor(index / 4) * 0.72).toFixed(2))],
      rotation: [0, 0, 0],
      scale: [0.72, 0.72, 0.72],
    }),
    crowdId: patch.crowdId,
  };
}

export function createDirectorPrimitive(
  primitive: DirectorWorkbenchPrimitiveKind,
  patch: Partial<DirectorWorkbenchObject> = {},
): DirectorWorkbenchObject {
  return {
    id: patch.id ?? id(`director-${primitive}`),
    name: patch.name ?? primitive,
    kind: 'prop',
    visible: patch.visible ?? true,
    locked: patch.locked ?? false,
    color: patch.color ?? PRIMITIVE_COLORS[primitive],
    primitive,
    transform: transform(patch.transform, {
      position: [0, primitive === 'cone' ? 1.2 : 0.55, 0],
      rotation: primitive === 'torus' ? [Math.PI / 2, 0, 0] : [0, 0, 0],
      scale: primitive === 'box' ? [1.2, 1, 1] : [1, 1, 1],
    }),
  };
}

export function createDefaultDirectorWorkbenchProject(): DirectorWorkbenchProject {
  const camera = createDirectorCameraShot({ id: 'director-camera-1', name: '机位 01' });
  return {
    version: 1,
    updatedAt: nowIso(),
    scene: {
      backgroundColor: '#e8eef5',
      showGrid: true,
      showGround: true,
      showLabels: true,
      showRuleOfThirds: true,
      snapToGrid: false,
    },
    viewMode: 'director',
    transformMode: 'translate',
    viewportAspectRatio: '16:9',
    selectedObjectId: 'director-character-1',
    activeCameraId: camera.id,
    objects: [
      createDirectorCharacter(0, { id: 'director-character-1', name: '角色 01' }),
      createDirectorPrimitive('box', {
        id: 'director-block-1',
        name: '场景方块',
        transform: {
          position: [-1.35, 0.5, -0.55],
          rotation: [0, 0, 0],
          scale: [1.6, 1, 0.8],
        },
      }),
      createDirectorPrimitive('cylinder', {
        id: 'director-column-1',
        name: '圆柱标记',
        transform: {
          position: [1.2, 0.9, -0.4],
          rotation: [0, 0, 0],
          scale: [0.8, 1.8, 0.8],
        },
      }),
    ],
    cameras: [camera],
  };
}

function normalizeObject(value: unknown, index: number): DirectorWorkbenchObject | undefined {
  const input = value as Partial<DirectorWorkbenchObject> | undefined;
  if (!input || typeof input !== 'object') {
    return undefined;
  }
  if (input.kind === 'character') {
    return createDirectorCharacter(index, input);
  }
  if (input.kind === 'prop' && input.primitive) {
    return createDirectorPrimitive(input.primitive, input);
  }
  return undefined;
}

export function normalizeDirectorWorkbenchProject(value: unknown): DirectorWorkbenchProject {
  const defaults = createDefaultDirectorWorkbenchProject();
  const input = value as Partial<DirectorWorkbenchProject> | undefined;
  if (!input || typeof input !== 'object') {
    return defaults;
  }

  const objects = Array.isArray(input.objects)
    ? input.objects.map(normalizeObject).filter((object): object is DirectorWorkbenchObject => Boolean(object))
    : defaults.objects;
  const cameras = Array.isArray(input.cameras)
    ? input.cameras.map((camera) => createDirectorCameraShot(camera)).filter(Boolean)
    : defaults.cameras;
  const activeCameraId = typeof input.activeCameraId === 'string' && cameras.some((camera) => camera.id === input.activeCameraId)
    ? input.activeCameraId
    : cameras[0]?.id ?? defaults.activeCameraId;

  return {
    version: 1,
    updatedAt: typeof input.updatedAt === 'string' ? input.updatedAt : defaults.updatedAt,
    scene: {
      backgroundColor: input.scene?.backgroundColor || defaults.scene.backgroundColor,
      showGrid: input.scene?.showGrid ?? defaults.scene.showGrid,
      showGround: input.scene?.showGround ?? defaults.scene.showGround,
      showLabels: input.scene?.showLabels ?? defaults.scene.showLabels,
      showRuleOfThirds: input.scene?.showRuleOfThirds ?? defaults.scene.showRuleOfThirds,
      snapToGrid: input.scene?.snapToGrid ?? defaults.scene.snapToGrid,
    },
    viewMode: input.viewMode === 'camera' ? 'camera' : 'director',
    transformMode: input.transformMode === 'rotate' || input.transformMode === 'scale' ? input.transformMode : 'translate',
    viewportAspectRatio: input.viewportAspectRatio ?? defaults.viewportAspectRatio,
    selectedObjectId: typeof input.selectedObjectId === 'string' ? input.selectedObjectId : objects[0]?.id,
    activeCameraId,
    objects: objects.length ? objects : defaults.objects,
    cameras: cameras.length ? cameras : defaults.cameras,
  };
}

export function readDirectorWorkbenchProject() {
  if (typeof localStorage === 'undefined') {
    return createDefaultDirectorWorkbenchProject();
  }
  try {
    return normalizeDirectorWorkbenchProject(JSON.parse(localStorage.getItem(DIRECTOR_WORKBENCH_STORAGE_KEY) || 'null'));
  } catch {
    return createDefaultDirectorWorkbenchProject();
  }
}

export function writeDirectorWorkbenchProject(project: DirectorWorkbenchProject) {
  if (typeof localStorage === 'undefined') {
    return;
  }
  localStorage.setItem(DIRECTOR_WORKBENCH_STORAGE_KEY, JSON.stringify({
    ...project,
    updatedAt: nowIso(),
  }));
}

export function cloneDirectorWorkbenchProject(project: DirectorWorkbenchProject): DirectorWorkbenchProject {
  return normalizeDirectorWorkbenchProject(JSON.parse(JSON.stringify(project)));
}
