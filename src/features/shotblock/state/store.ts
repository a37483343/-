import { create } from 'zustand';
import { analyzeShot, effectivePose, snapCamera, toMark } from '../lib/camera';
import { sideOfAxis, type AxisSide } from '../lib/continuity';
import { generateCoverage } from '../lib/coverage';
import {
  frameSubjectAs,
  insertOn,
  overTheShoulder,
  povOf,
  twoShot,
  type FramingPreset,
} from '../lib/framing';
import { makeId, shotCode } from '../lib/ids';
import { aspectRatioOf, getSensor, hFovForAspect, vFovForAspect } from '../lib/lens';
import { classifyPath } from '../lib/movement';
import { clampRig, isPoseKey } from '../lib/pose';
import { KEY_LIGHT_PRESETS, type Movement, type TargetModel } from '../lib/prompt';
import { buildScene } from '../lib/sceneChat';
import type {
  Actor,
  BottomTab,
  CameraItem,
  CameraMarkSnap,
  GizmoMode,
  OverlayFlags,
  PropItem,
  PropKind,
  Selection,
  Shot,
  ViewMode,
} from '../lib/types';
import { ACTOR_COLORS, demoScene, makeProp, sampleProject } from './presets';

export interface SceneMeta {
  projectName: string;
  sceneName: string;
  description: string;
  lightingKey: string;
  lightingText: string;
  styleKey: string;
  styleText: string;
  targetModel: TargetModel;
  aspectId: string;
  /** equirect 720° panorama data URL, '' = none */
  envPanorama: string;
  /** key-light position preset (lib/prompt KEY_LIGHT_PRESETS), 'none' = off */
  keyLightKey: string;
}

export interface ShotblockState {
  actors: Actor[];
  props: PropItem[];
  cameras: CameraItem[];
  shots: Shot[];
  selection: Selection;
  activeCameraId: string | null;
  axisAId: string | null;
  axisBId: string | null;
  /** manually established working side (lock / re-establish); 0 = from shots */
  lockedSide: AxisSide;
  sideLocked: boolean;
  setupCounter: number;
  scene: SceneMeta;
  isDragging: boolean;
  playerOpen: boolean;
  exportOpen: boolean;
  viewMode: ViewMode;
  gizmoMode: GizmoMode;
  overlays: OverlayFlags;
  bottomTab: BottomTab;
  previewLarge: boolean;
  /** A→B motion scrub, 0..1 */
  motionScrub: number;
  selectedShotId: string | null;
  inspectorTab: 'object' | 'camera' | 'shot';
  /** render only this actor on a bare stage (turnaround captures), null = off */
  soloActorId: string | null;

  addActor: () => void;
  addProp: (kind: PropKind) => void;
  addModelProp: (assetId: string, name: string, dims: { w: number; d: number; h: number }) => void;
  addCamera: () => void;
  updateActor: (id: string, patch: Partial<Actor>) => void;
  updateProp: (id: string, patch: Partial<PropItem>) => void;
  updateCamera: (id: string, patch: Partial<CameraItem>) => void;
  removeSelected: () => void;
  removeEntity: (sel: NonNullable<Selection>) => void;
  duplicateEntity: (sel: NonNullable<Selection>) => void;
  select: (sel: Selection) => void;
  setActiveCamera: (id: string) => void;
  setAxis: (aId: string | null, bId: string | null) => void;
  reestablishSide: () => void;
  toggleSideLock: () => void;
  aimActiveCameraAt: (actorId: string) => void;
  frameActiveCameraAs: (preset: FramingPreset) => void;
  generateCoverageCams: () => void;
  addMark: () => void;
  removeMark: (index: number) => void;
  clearMarks: () => void;
  setMotionScrub: (t: number) => void;
  captureShot: (thumbnail: string) => void;
  updateShot: (id: string, patch: Partial<Shot>) => void;
  removeShot: (id: string) => void;
  moveShot: (id: string, dir: -1 | 1) => void;
  setScene: (patch: Partial<SceneMeta>) => void;
  setDragging: (v: boolean) => void;
  setPlayerOpen: (v: boolean) => void;
  setExportOpen: (v: boolean) => void;
  setViewMode: (v: ViewMode) => void;
  setGizmoMode: (v: GizmoMode) => void;
  toggleOverlay: (k: keyof OverlayFlags) => void;
  setBottomTab: (t: BottomTab) => void;
  setPreviewLarge: (v: boolean) => void;
  selectShot: (id: string | null) => void;
  setInspectorTab: (t: 'object' | 'camera' | 'shot') => void;
  setSoloActor: (id: string | null) => void;
  buildFromChat: (text: string) => void;
  loadSample: () => void;
  newProject: () => void;
  loadProject: (json: string) => boolean;
  serialize: () => string;
}

const STORAGE_KEY = 'shotblock-project-v1';
let activeStorageKey = STORAGE_KEY;

interface PersistedProject {
  actors: Actor[];
  props: PropItem[];
  cameras: CameraItem[];
  shots: Shot[];
  axisAId: string | null;
  axisBId: string | null;
  lockedSide?: AxisSide;
  sideLocked?: boolean;
  setupCounter: number;
  scene: SceneMeta;
  activeCameraId: string | null;
}

function defaultScene(): SceneMeta {
  return {
    projectName: '未命名项目',
    sceneName: 'INT. DINER — NIGHT',
    description: 'in a dim diner at night, rain streaking the window behind them',
    lightingKey: 'windowSoft',
    lightingText: '',
    styleKey: 'cinematic35',
    styleText: '',
    targetModel: 'generic',
    aspectId: '16:9',
    envPanorama: '',
    keyLightKey: 'none',
  };
}

const DEFAULT_OVERLAYS: OverlayFlags = {
  thirds: true,
  safe: false,
  axis: true,
  eyelines: false,
  paths: true,
  labels: true,
};

const finite = (v: unknown, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? v : fallback;

const MAX_MARKS = 8;

/** Sanitize keyframes; migrates legacy {markA, markB} pairs to marks[]. */
function migrateMarks(snap: {
  marks?: CameraMarkSnap[];
  markA?: CameraMarkSnap;
  markB?: CameraMarkSnap;
}): CameraMarkSnap[] | undefined {
  const raw = Array.isArray(snap.marks)
    ? snap.marks
    : snap.markA && snap.markB
      ? [snap.markA, snap.markB]
      : undefined;
  if (!raw) return undefined;
  const clean = raw
    .filter((m): m is CameraMarkSnap => Boolean(m) && typeof m === 'object')
    .slice(0, MAX_MARKS)
    .map((m) => ({
      x: finite(m.x, 0),
      y: finite(m.y, 1.5),
      z: finite(m.z, 3),
      tx: finite(m.tx, 0),
      ty: finite(m.ty, 1.4),
      tz: finite(m.tz, 0),
      focal: Math.min(Math.max(finite(m.focal, 35), 4), 1200),
    }));
  return clean.length >= 2 ? clean : undefined;
}

/** Minimal runtime guards over untrusted project JSON. */
function sanitizeProject(p: PersistedProject): PersistedProject | null {
  if (!Array.isArray(p.actors) || !Array.isArray(p.cameras)) return null;
  return {
    ...p,
    actors: p.actors.map((a) => ({
      ...a,
      pose: isPoseKey(a.pose) ? a.pose : ('standing' as const),
      ...(a.rig ? { rig: clampRig(a.rig) } : {}),
      x: finite(a.x, 0),
      z: finite(a.z, 0),
      rotY: finite(a.rotY, 0),
      height: Math.min(Math.max(finite(a.height, 1.75), 0.3), 3),
    })),
    props: (Array.isArray(p.props) ? p.props : []).map((pr) => ({
      ...pr,
      x: finite(pr.x, 0),
      z: finite(pr.z, 0),
      rotY: finite(pr.rotY, 0),
      w: Math.max(finite(pr.w, 1), 0.05),
      d: Math.max(finite(pr.d, 1), 0.05),
      ...(pr.rows !== undefined ? { rows: Math.min(Math.max(Math.round(finite(pr.rows, 3)), 1), 12) } : {}),
      ...(pr.cols !== undefined ? { cols: Math.min(Math.max(Math.round(finite(pr.cols, 3)), 1), 12) } : {}),
      h: Math.max(finite(pr.h, 1), 0.02),
    })),
    cameras: p.cameras.map((c) => ({
      ...c,
      x: finite(c.x, 0),
      y: finite(c.y, 1.6),
      z: finite(c.z, 3),
      tx: finite(c.tx, 0),
      ty: finite(c.ty, 1.4),
      tz: finite(c.tz, 0),
      roll: Math.min(Math.max(finite(c.roll, 0), -90), 90),
      focal: Math.min(Math.max(finite(c.focal, 35), 4), 1200),
      aperture: Math.min(Math.max(finite(c.aperture, 2.8), 0.7), 32),
      marks: migrateMarks(c),
    })),
    shots: (Array.isArray(p.shots) ? p.shots : []).map((sh, i) => ({
      ...sh,
      // codes feed zip entry paths — never trust them from project JSON
      code: typeof sh.code === 'string' && /^[A-Za-z0-9]{1,8}$/.test(sh.code) ? sh.code : shotCode(i),
      title: sh.title ?? '',
      dialogue: sh.dialogue ?? '',
      notes: sh.notes ?? '',
      moveNote: sh.moveNote ?? '',
      aspectId: sh.aspectId ?? '16:9',
      durationSec: Math.min(Math.max(finite(sh.durationSec, 2), 0.25), 600),
      ...(sh.camera ? { camera: { ...sh.camera, marks: migrateMarks(sh.camera) } } : {}),
      thumbnail:
        typeof sh.thumbnail === 'string' && sh.thumbnail.startsWith('data:image/')
          ? sh.thumbnail
          : '',
      action: typeof sh.action === 'string' ? sh.action : '',
    })),
  };
}

function loadPersisted(): PersistedProject | null {
  try {
    const raw = localStorage.getItem(activeStorageKey);
    if (!raw) return null;
    return sanitizeProject(JSON.parse(raw) as PersistedProject);
  } catch {
    return null;
  }
}

function projectState(p: PersistedProject) {
  return {
    actors: p.actors,
    props: p.props ?? [],
    cameras: p.cameras,
    shots: p.shots ?? [],
    axisAId: p.axisAId,
    axisBId: p.axisBId,
    lockedSide: (p.lockedSide ?? 0) as AxisSide,
    sideLocked: p.sideLocked ?? false,
    setupCounter: p.setupCounter ?? (p.shots?.length || 0),
    scene: {
      ...defaultScene(),
      ...p.scene,
      envPanorama:
        typeof p.scene?.envPanorama === 'string' && p.scene.envPanorama.startsWith('data:image/')
          ? p.scene.envPanorama
          : '',
      keyLightKey:
        typeof p.scene?.keyLightKey === 'string' && p.scene.keyLightKey in KEY_LIGHT_PRESETS
          ? p.scene.keyLightKey
          : 'none',
    },
    activeCameraId: p.activeCameraId ?? p.cameras[0]?.id ?? null,
  };
}

function initialState() {
  const persisted = loadPersisted();
  if (persisted) return projectState(persisted);
  const demo = demoScene();
  return {
    ...demo,
    shots: [] as Shot[],
    axisAId: demo.actors[0].id,
    axisBId: demo.actors[1].id,
    lockedSide: 0 as AxisSide,
    sideLocked: false,
    setupCounter: 0,
    scene: defaultScene(),
    activeCameraId: demo.cameras[0].id,
  };
}

export const useStore = create<ShotblockState>((set, get) => ({
  ...initialState(),
  selection: null,
  isDragging: false,
  playerOpen: false,
  exportOpen: false,
  viewMode: '3d',
  gizmoMode: 'move',
  overlays: DEFAULT_OVERLAYS,
  bottomTab: 'shots',
  previewLarge: false,
  motionScrub: 0,
  selectedShotId: null,
  inspectorTab: 'object',
  soloActorId: null,

  addActor: () =>
    set((s) => {
      const n = s.actors.length;
      const a: Actor = {
        id: makeId('actor'),
        name: `角色 ${n + 1}`,
        color: ACTOR_COLORS[n % ACTOR_COLORS.length],
        x: ((n % 5) - 2) * 1.2,
        z: -1.5 - Math.floor(n / 5),
        rotY: 0,
        height: 1.75,
        pose: 'standing',
      };
      return { actors: [...s.actors, a], selection: { type: 'actor', id: a.id } };
    }),

  addProp: (kind) =>
    set((s) => {
      const p = makeProp(kind, s.props.filter((x) => x.kind === kind).length + 1);
      return { props: [...s.props, p], selection: { type: 'prop', id: p.id } };
    }),

  addModelProp: (assetId, name, dims) =>
    set((s) => {
      const p: PropItem = {
        ...makeProp('model', s.props.filter((x) => x.kind === 'model').length + 1),
        name,
        assetId,
        // natural GLB size, clamped so a giant export still lands on stage
        w: Math.min(Math.max(dims.w, 0.05), 20),
        d: Math.min(Math.max(dims.d, 0.05), 20),
        h: Math.min(Math.max(dims.h, 0.02), 12),
      };
      return { props: [...s.props, p], selection: { type: 'prop', id: p.id } };
    }),

  addCamera: () =>
    set((s) => {
      const n = s.cameras.length;
      const letter = String.fromCharCode(65 + (n % 26));
      const cam: CameraItem = {
        id: makeId('cam'),
        name: `CAM ${letter}`,
        x: 2.5 + n * 0.4,
        y: 1.55,
        z: 3.5,
        tx: 0,
        ty: 1.4,
        tz: 0,
        roll: 0,
        focal: 35,
        sensorId: getSensor('s35-169').id,
        aperture: 2.8,
        movement: 'static',
      };
      return {
        cameras: [...s.cameras, cam],
        selection: { type: 'camera', id: cam.id },
        activeCameraId: cam.id,
      };
    }),

  updateActor: (id, patch) =>
    set((s) => ({ actors: s.actors.map((a) => (a.id === id ? { ...a, ...patch } : a)) })),

  updateProp: (id, patch) =>
    set((s) => ({ props: s.props.map((p) => (p.id === id ? { ...p, ...patch } : p)) })),

  updateCamera: (id, patch) =>
    set((s) => ({ cameras: s.cameras.map((c) => (c.id === id ? { ...c, ...patch } : c)) })),

  removeEntity: (sel) =>
    set((s) => {
      if (sel.type === 'actor') {
        return {
          actors: s.actors.filter((a) => a.id !== sel.id),
          axisAId: s.axisAId === sel.id ? null : s.axisAId,
          axisBId: s.axisBId === sel.id ? null : s.axisBId,
          selection: s.selection?.id === sel.id ? null : s.selection,
        };
      }
      if (sel.type === 'prop') {
        return {
          props: s.props.filter((p) => p.id !== sel.id),
          selection: s.selection?.id === sel.id ? null : s.selection,
        };
      }
      const cameras = s.cameras.filter((c) => c.id !== sel.id);
      return {
        cameras,
        activeCameraId: s.activeCameraId === sel.id ? (cameras[0]?.id ?? null) : s.activeCameraId,
        selection: s.selection?.id === sel.id ? null : s.selection,
      };
    }),

  removeSelected: () => {
    const sel = get().selection;
    if (sel) get().removeEntity(sel);
  },

  duplicateEntity: (sel) =>
    set((s) => {
      if (sel.type === 'actor') {
        const src = s.actors.find((a) => a.id === sel.id);
        if (!src) return s;
        const copy: Actor = { ...src, id: makeId('actor'), name: `${src.name} 副本`, x: src.x + 0.6, walkA: undefined, walkB: undefined };
        return { actors: [...s.actors, copy], selection: { type: 'actor', id: copy.id } };
      }
      if (sel.type === 'prop') {
        const src = s.props.find((p) => p.id === sel.id);
        if (!src) return s;
        const copy: PropItem = { ...src, id: makeId('prop'), name: `${src.name} 副本`, x: src.x + 0.6 };
        return { props: [...s.props, copy], selection: { type: 'prop', id: copy.id } };
      }
      const src = s.cameras.find((c) => c.id === sel.id);
      if (!src) return s;
      const copy: CameraItem = { ...src, id: makeId('cam'), name: `${src.name}'`, x: src.x + 0.5 };
      return {
        cameras: [...s.cameras, copy],
        selection: { type: 'camera', id: copy.id },
        activeCameraId: copy.id,
      };
    }),

  select: (sel) =>
    set((s) => ({
      selection: sel,
      inspectorTab: sel ? (sel.type === 'camera' ? 'camera' : 'object') : s.inspectorTab,
    })),

  setActiveCamera: (id) => set({ activeCameraId: id, motionScrub: 0 }),

  setAxis: (aId, bId) => set({ axisAId: aId, axisBId: bId, lockedSide: 0, sideLocked: false }),

  reestablishSide: () =>
    set((s) => {
      const cam = s.cameras.find((c) => c.id === s.activeCameraId);
      const a = s.actors.find((x) => x.id === s.axisAId);
      const b = s.actors.find((x) => x.id === s.axisBId);
      if (!cam || !a || !b) return s;
      const side = sideOfAxis({ x: a.x, z: a.z }, { x: b.x, z: b.z }, { x: cam.x, z: cam.z });
      return { lockedSide: side, sideLocked: side !== 0 };
    }),

  toggleSideLock: () =>
    set((s) => {
      if (s.sideLocked) return { sideLocked: false, lockedSide: 0 as AxisSide };
      const cam = s.cameras.find((c) => c.id === s.activeCameraId);
      const a = s.actors.find((x) => x.id === s.axisAId);
      const b = s.actors.find((x) => x.id === s.axisBId);
      if (!cam || !a || !b) return s;
      const side = sideOfAxis({ x: a.x, z: a.z }, { x: b.x, z: b.z }, { x: cam.x, z: cam.z });
      return side === 0 ? s : { sideLocked: true, lockedSide: side };
    }),

  aimActiveCameraAt: (actorId) =>
    set((s) => {
      const cam = s.cameras.find((c) => c.id === s.activeCameraId);
      const actor = s.actors.find((a) => a.id === actorId);
      if (!cam || !actor) return s;
      const patch = { tx: actor.x, ty: actor.height * 0.85, tz: actor.z };
      return { cameras: s.cameras.map((c) => (c.id === cam.id ? { ...c, ...patch } : c)) };
    }),

  frameActiveCameraAs: (preset) =>
    set((s) => {
      const cam = s.cameras.find((c) => c.id === s.activeCameraId);
      if (!cam) return s;
      const aspect = aspectRatioOf(s.scene.aspectId);
      const sensor = getSensor(cam.sensorId);
      const vfov = vFovForAspect(sensor, cam.focal, aspect);
      const hfov = hFovForAspect(sensor, cam.focal, aspect);
      const subject =
        (s.selection?.type === 'actor' && s.actors.find((a) => a.id === s.selection!.id)) ||
        s.actors.find((a) => a.id === s.axisAId) ||
        s.actors[0];
      if (!subject) return s;
      const other =
        s.actors.find((a) => a.id === subject.lookTargetId) ||
        s.actors.find((a) => a.id === (subject.id === s.axisAId ? s.axisBId : s.axisAId)) ||
        s.actors.find((a) => a.id !== subject.id);

      let pose;
      if (preset === 'OTS') {
        if (!other) return s;
        pose = overTheShoulder(subject, other, { vfovDeg: vfov });
      } else if (preset === 'TWO_SHOT') {
        if (!other) return s;
        const side = s.lockedSide || 1;
        pose = twoShot(subject, other, { vfovDeg: vfov, hfovDeg: hfov, side: side as 1 | -1 });
      } else if (preset === 'POV') {
        pose = povOf(subject, other ? { x: other.x, z: other.z, height: other.height } : undefined);
      } else if (preset === 'INSERT') {
        pose = insertOn(subject, { vfovDeg: vfov, from: { x: cam.x, z: cam.z } });
      } else {
        pose = frameSubjectAs(preset, subject, { vfovDeg: vfov, from: { x: cam.x, z: cam.z } });
      }
      const patch = {
        x: pose.position.x,
        y: pose.position.y,
        z: pose.position.z,
        tx: pose.target.x,
        ty: pose.target.y,
        tz: pose.target.z,
      };
      return { cameras: s.cameras.map((c) => (c.id === cam.id ? { ...c, ...patch } : c)) };
    }),

  generateCoverageCams: () =>
    set((s) => {
      const a = s.actors.find((x) => x.id === s.axisAId);
      const b = s.actors.find((x) => x.id === s.axisBId);
      if (!a || !b) return s;
      const cam = s.cameras.find((c) => c.id === s.activeCameraId);
      const side =
        s.lockedSide ||
        (cam ? sideOfAxis({ x: a.x, z: a.z }, { x: b.x, z: b.z }, { x: cam.x, z: cam.z }) : 0) ||
        1;
      const aspect = aspectRatioOf(s.scene.aspectId);
      const sensorId = cam?.sensorId ?? getSensor('s35-169').id;
      const sensor = getSensor(sensorId);
      const cams = generateCoverage(a, b, side as 1 | -1, {
        vfovAt: (f) => vFovForAspect(sensor, f, aspect),
        hfovAt: (f) => hFovForAspect(sensor, f, aspect),
      });
      const items: CameraItem[] = cams.map((c) => ({
        id: makeId('cam'),
        name: c.name,
        x: c.position.x,
        y: c.position.y,
        z: c.position.z,
        tx: c.target.x,
        ty: c.target.y,
        tz: c.target.z,
        roll: 0,
        focal: c.focal,
        sensorId,
        aperture: 2.8,
        movement: 'static',
      }));
      return {
        cameras: [...s.cameras, ...items],
        activeCameraId: items[0].id,
        selection: { type: 'camera', id: items[0].id },
      };
    }),

  addMark: () =>
    set((s) => {
      const cam = s.cameras.find((c) => c.id === s.activeCameraId);
      if (!cam || (cam.marks?.length ?? 0) >= MAX_MARKS) return s;
      const mark = { x: cam.x, y: cam.y, z: cam.z, tx: cam.tx, ty: cam.ty, tz: cam.tz, focal: cam.focal };
      return {
        cameras: s.cameras.map((c) =>
          c.id === cam.id ? { ...c, marks: [...(c.marks ?? []), mark] } : c,
        ),
      };
    }),

  removeMark: (index) =>
    set((s) => ({
      cameras: s.cameras.map((c) =>
        c.id === s.activeCameraId && c.marks
          ? { ...c, marks: c.marks.filter((_, i) => i !== index) }
          : c,
      ),
    })),

  clearMarks: () =>
    set((s) => ({
      motionScrub: 0,
      cameras: s.cameras.map((c) =>
        c.id === s.activeCameraId ? { ...c, marks: undefined } : c,
      ),
    })),

  setMotionScrub: (t) => set({ motionScrub: Math.max(0, Math.min(1, t)) }),

  captureShot: (thumbnail) =>
    set((s) => {
      const live = s.cameras.find((c) => c.id === s.activeCameraId);
      if (!live) return s;
      const cam = effectivePose(live, s.motionScrub);
      const aspect = aspectRatioOf(s.scene.aspectId);
      // hidden actors are not rendered, so they must not drive framing
      // analysis or end up in the snapshot that feeds prompts
      const visibleActors = s.actors.filter((a) => !a.hidden);
      const analysis = analyzeShot(cam, visibleActors, aspect);
      let movement: Movement = cam.movement;
      let moveNote = '';
      if (live.marks && live.marks.length >= 2) {
        const cls = classifyPath(live.marks.map(toMark));
        movement = cls.movement;
        moveNote = cls.note;
      }
      const shot: Shot = {
        id: makeId('shot'),
        code: shotCode(s.setupCounter),
        title: `Shot ${s.shots.length + 1}`,
        thumbnail,
        camera: { ...snapCamera(cam), movement },
        cameraId: live.id,
        actors: visibleActors.map((a) => ({ id: a.id, name: a.name, x: a.x, z: a.z, color: a.color, pose: a.pose })),
        axisAId: s.axisAId ?? undefined,
        axisBId: s.axisBId ?? undefined,
        shotSize: analysis.band.code,
        subjectId: analysis.subject?.id,
        durationSec: 2,
        action: '',
        dialogue: '',
        notes: '',
        moveNote,
        aspectId: s.scene.aspectId,
      };
      return { shots: [...s.shots, shot], setupCounter: s.setupCounter + 1 };
    }),

  updateShot: (id, patch) =>
    set((s) => ({ shots: s.shots.map((sh) => (sh.id === id ? { ...sh, ...patch } : sh)) })),

  removeShot: (id) =>
    set((s) => ({
      shots: s.shots.filter((sh) => sh.id !== id),
      selectedShotId: s.selectedShotId === id ? null : s.selectedShotId,
    })),

  moveShot: (id, dir) =>
    set((s) => {
      const i = s.shots.findIndex((sh) => sh.id === id);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= s.shots.length) return s;
      const shots = [...s.shots];
      const [moved] = shots.splice(i, 1);
      shots.splice(j, 0, moved);
      return { shots };
    }),

  setScene: (patch) =>
    set((s) => {
      const next = { ...s.scene, ...patch };
      // panoramas feed TextureLoader — only canvas-produced data URLs may pass
      if ('envPanorama' in patch && next.envPanorama && !next.envPanorama.startsWith('data:image/')) {
        next.envPanorama = '';
      }
      return { scene: next };
    }),
  setDragging: (v) => set({ isDragging: v }),
  setPlayerOpen: (v) => set({ playerOpen: v }),
  setExportOpen: (v) => set({ exportOpen: v }),
  setViewMode: (v) => set({ viewMode: v }),
  setGizmoMode: (v) => set({ gizmoMode: v }),
  toggleOverlay: (k) => set((s) => ({ overlays: { ...s.overlays, [k]: !s.overlays[k] } })),
  setBottomTab: (t) => set({ bottomTab: t }),
  setPreviewLarge: (v) => set({ previewLarge: v }),
  selectShot: (id) => set({ selectedShotId: id, inspectorTab: id ? 'shot' : 'object' }),
  setInspectorTab: (t) => set({ inspectorTab: t }),
  setSoloActor: (id) => set({ soloActorId: id }),

  buildFromChat: (text) =>
    set((s) => {
      const built = buildScene(text);
      const actors: Actor[] = [];
      const props: PropItem[] = [];
      for (const e of built.entities) {
        if (e.kind === 'character') {
          actors.push({
            id: makeId('actor'),
            name: e.name,
            color: e.color ?? ACTOR_COLORS[actors.length % ACTOR_COLORS.length],
            x: e.x,
            z: e.z,
            rotY: e.rotY,
            height: e.height ?? 1.75,
            pose: e.pose ?? 'standing',
          });
        } else {
          const base = makeProp((e.propType as PropKind) ?? 'cube', props.length + 1, e.x, e.z);
          props.push({
            ...base,
            name: e.name,
            rotY: e.rotY,
            w: e.w ?? base.w,
            d: e.d ?? base.d,
            h: e.h ?? base.h,
            color: e.color ?? base.color,
          });
        }
      }
      if (actors.length >= 2) {
        actors[0].lookTargetId = actors[1].id;
        actors[1].lookTargetId = actors[0].id;
      }
      return {
        actors,
        props,
        axisAId: actors[0]?.id ?? null,
        axisBId: actors[1]?.id ?? null,
        lockedSide: 0 as AxisSide,
        sideLocked: false,
        selection: null,
        scene: {
          ...s.scene,
          sceneName: built.sceneName,
          description: built.description,
          lightingKey: built.lightingKey,
        },
      };
    }),

  loadSample: () => {
    const sample = sampleProject();
    set((s) => ({
      actors: sample.actors,
      props: sample.props,
      cameras: sample.cameras,
      shots: [],
      setupCounter: 0,
      axisAId: sample.actors[0].id,
      axisBId: sample.actors[1].id,
      lockedSide: 0 as AxisSide,
      sideLocked: false,
      activeCameraId: sample.cameras[0].id,
      selection: null,
      motionScrub: 0,
      scene: {
        ...s.scene,
        projectName: 'Kitchen Argument (Sample)',
        sceneName: sample.sceneName,
        description: sample.description,
        lightingKey: sample.lightingKey,
      },
    }));
  },

  newProject: () => {
    const demo = demoScene();
    set({
      ...demo,
      shots: [],
      setupCounter: 0,
      axisAId: demo.actors[0].id,
      axisBId: demo.actors[1].id,
      lockedSide: 0 as AxisSide,
      sideLocked: false,
      activeCameraId: demo.cameras[0].id,
      selection: null,
      motionScrub: 0,
      scene: defaultScene(),
    });
  },

  loadProject: (json) => {
    try {
      const p = sanitizeProject(JSON.parse(json) as PersistedProject);
      if (!p) return false;
      set({ ...projectState(p), selection: null, motionScrub: 0 });
      return true;
    } catch {
      return false;
    }
  },

  serialize: () => {
    const s = get();
    const p: PersistedProject = {
      actors: s.actors,
      props: s.props,
      cameras: s.cameras,
      shots: s.shots,
      axisAId: s.axisAId,
      axisBId: s.axisBId,
      lockedSide: s.lockedSide,
      sideLocked: s.sideLocked,
      setupCounter: s.setupCounter,
      scene: s.scene,
      activeCameraId: s.activeCameraId,
    };
    return JSON.stringify(p, null, 2);
  },
}));

function transientWorkspaceState() {
  return {
    selection: null,
    isDragging: false,
    playerOpen: false,
    exportOpen: false,
    viewMode: '3d' as const,
    gizmoMode: 'move' as const,
    overlays: DEFAULT_OVERLAYS,
    bottomTab: 'shots' as const,
    previewLarge: false,
    motionScrub: 0,
    selectedShotId: null,
    inspectorTab: 'object' as const,
    soloActorId: null,
  };
}

export interface ShotblockProjectSummary {
  projectName: string;
  sceneName: string;
  targetModel: TargetModel;
  aspectId: string;
  actorCount: number;
  propCount: number;
  cameraCount: number;
  shotCount: number;
}

/** Switches the upstream singleton store to a canvas-node-specific autosave key. */
export function activateShotblockStorageScope(scopeId: string) {
  clearTimeout(saveTimer);
  const safeScope = scopeId.replace(/[^a-zA-Z0-9_-]/g, '_');
  activeStorageKey = `${STORAGE_KEY}:${safeScope}`;
  useStore.setState({
    ...initialState(),
    ...transientWorkspaceState(),
  });
}

export function persistShotblockProjectNow() {
  clearTimeout(saveTimer);
  try {
    localStorage.setItem(activeStorageKey, useStore.getState().serialize());
  } catch {
    // Explicit JSON export remains available if browser storage is full.
  }
}

export function getShotblockProjectSummary(): ShotblockProjectSummary {
  const state = useStore.getState();
  return {
    projectName: state.scene.projectName,
    sceneName: state.scene.sceneName,
    targetModel: state.scene.targetModel,
    aspectId: state.scene.aspectId,
    actorCount: state.actors.length,
    propCount: state.props.length,
    cameraCount: state.cameras.length,
    shotCount: state.shots.length,
  };
}

if (import.meta.env.DEV) {
  // E2E hook: lets browser tests drive the store directly.
  (window as unknown as Record<string, unknown>).__shotblockStore = useStore;
}

/** Debounced localStorage autosave. */
let saveTimer: ReturnType<typeof setTimeout> | undefined;
useStore.subscribe(() => {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      localStorage.setItem(activeStorageKey, useStore.getState().serialize());
    } catch {
      // quota exceeded — drop autosave silently; explicit export still works
    }
  }, 800);
});
