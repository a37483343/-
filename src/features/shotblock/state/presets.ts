/** Entity presets: prop defaults per kind, the demo scene, and the
 *  kitchen sample project (mirrors the classic dialogue-coverage setup). */

import { makeId } from '../lib/ids';
import { DEFAULT_SENSOR_ID } from '../lib/lens';
import type { Actor, CameraItem, PropItem, PropKind } from '../lib/types';

export const ACTOR_COLORS = ['#e8b04b', '#5aa7d9', '#c96b6b', '#7bbf8e', '#b48ec9', '#d9985a'];

export interface PropDefaults {
  label: string;
  w: number;
  d: number;
  h: number;
  color: string;
}

export const PROP_DEFAULTS: Record<PropKind, PropDefaults> = {
  cube: { label: '方块', w: 1, d: 1, h: 1, color: '#7a7367' },
  cylinder: { label: '圆柱', w: 1, d: 1, h: 1.1, color: '#7a7367' },
  table: { label: '桌子', w: 1.2, d: 0.8, h: 0.75, color: '#9c6644' },
  chair: { label: '椅子', w: 0.5, d: 0.5, h: 0.9, color: '#b08968' },
  sofa: { label: '沙发', w: 2.1, d: 0.95, h: 0.8, color: '#6d597a' },
  bed: { label: '床', w: 1.6, d: 2.1, h: 0.55, color: '#8d6b94' },
  counter: { label: '台面', w: 2.4, d: 0.65, h: 0.92, color: '#adb5bd' },
  sink: { label: '水槽', w: 0.6, d: 0.5, h: 0.95, color: '#ced4da' },
  desk: { label: '书桌', w: 1.5, d: 0.75, h: 0.74, color: '#7f5539' },
  shelf: { label: '架子', w: 1.4, d: 0.35, h: 1.9, color: '#6c584c' },
  lamp: { label: '台灯', w: 0.35, d: 0.35, h: 1.5, color: '#ffd166' },
  light: { label: '灯光', w: 0.3, d: 0.3, h: 2.2, color: '#fff3c4' },
  door: { label: '门', w: 0.95, d: 0.12, h: 2.1, color: '#6c584c' },
  window: { label: '窗', w: 1.4, d: 0.1, h: 1.2, color: '#90e0ef' },
  wall: { label: '墙', w: 4, d: 0.12, h: 2.6, color: '#6c757d' },
  tree: { label: '树', w: 1.4, d: 1.4, h: 3.2, color: '#588157' },
  car: { label: '车', w: 1.8, d: 4.4, h: 1.45, color: '#495867' },
  marker: { label: '地标', w: 0.5, d: 0.5, h: 0.02, color: '#e63946' },
  crowd: { label: '群众', w: 2.4, d: 2.4, h: 1.7, color: '#5e646e' },
  model: { label: '模型', w: 1, d: 1, h: 1, color: '#8d99ae' },
};

export const PROP_LIBRARY: PropKind[] = [
  'cube',
  'table',
  'chair',
  'sofa',
  'bed',
  'counter',
  'sink',
  'desk',
  'shelf',
  'lamp',
  'light',
  'door',
  'window',
  'wall',
  'tree',
  'car',
  'marker',
  'crowd',
];

export function makeProp(kind: PropKind, n: number, x = 2, z = -2): PropItem {
  const def = PROP_DEFAULTS[kind];
  return {
    id: makeId('prop'),
    name: `${def.label} ${n}`,
    kind,
    x,
    z,
    rotY: 0,
    w: def.w,
    d: def.d,
    h: def.h,
    color: def.color,
    ...(kind === 'crowd' ? { rows: 3, cols: 3 } : {}),
  };
}

function actor(name: string, color: string, x: number, z: number, rotY: number, over: Partial<Actor> = {}): Actor {
  return {
    id: makeId('actor'),
    name,
    color,
    x,
    z,
    rotY,
    height: 1.75,
    pose: 'standing',
    ...over,
  };
}

function camera(name: string, over: Partial<CameraItem>): CameraItem {
  return {
    id: makeId('cam'),
    name,
    x: 0,
    y: 1.55,
    z: 4,
    tx: 0,
    ty: 1.4,
    tz: 0,
    roll: 0,
    focal: 35,
    sensorId: DEFAULT_SENSOR_ID,
    aperture: 2.8,
    movement: 'static',
    ...over,
  };
}

export function demoScene() {
  const ava = actor('Ava', ACTOR_COLORS[0], -0.9, 0, -Math.PI / 2, { height: 1.7 });
  const ben = actor('Ben', ACTOR_COLORS[1], 0.9, 0.2, Math.PI / 2, { height: 1.82 });
  ava.lookTargetId = ben.id;
  ben.lookTargetId = ava.id;
  const table = { ...makeProp('table', 1, 0, 0.1), name: '桌子' };
  const camA = camera('CAM A', {
    x: -2.2,
    y: 1.55,
    z: 3.2,
    tx: 0.9,
    ty: 1.45,
    tz: 0.2,
    focal: 50,
  });
  return { actors: [ava, ben], props: [table], cameras: [camA] };
}

/** Kitchen sample: two characters mid-argument, set walls, 3 cameras. */
export function sampleProject() {
  const maya = actor('Maya', '#e07a5f', -1.1, 0.2, 1.27, {
    walkA: { x: -2.3, z: -1.4, rotY: 0.785 },
    walkB: { x: -1.1, z: 0.2, rotY: 1.27 },
  });
  const dan = actor('Dan', '#3d8bfd', 0.9, 0.3, -Math.PI / 2, { pose: 'sitting' });
  maya.lookTargetId = dan.id;
  dan.lookTargetId = maya.id;

  const props: PropItem[] = [
    { ...makeProp('table', 1, 0.2, 0.3), name: '厨房餐桌' },
    { ...makeProp('chair', 1, 1.5, 0.3), name: '椅子 1', rotY: -Math.PI / 2 },
    { ...makeProp('chair', 2, 0.2, 1.2), name: '椅子 2', rotY: Math.PI },
    { ...makeProp('counter', 1, -0.4, -2.4), name: '操作台', w: 3 },
    { ...makeProp('sink', 1, -1.1, -2.35), name: '水槽' },
    { ...makeProp('window', 1, 1.2, -2.84), name: '窗户' },
    { ...makeProp('lamp', 1, 2.3, -2.2), name: '氛围台灯' },
    { ...makeProp('wall', 1, 0, -2.92), name: '后墙', w: 7 },
    { ...makeProp('wall', 2, -3.1, -0.5, ), name: '侧墙', rotY: Math.PI / 2, w: 5.2 },
    { ...makeProp('door', 1, 2.9, -2.88), name: '门' },
  ];

  const camA = camera('CAM A', {
    x: 0.4,
    y: 1.55,
    z: 4.6,
    tx: 0.1,
    ty: 1.1,
    tz: -0.3,
    focal: 24,
    marks: [
      { x: 0.4, y: 1.55, z: 4.6, tx: 0.1, ty: 1.1, tz: -0.3, focal: 24 },
      { x: 0.35, y: 1.5, z: 3.1, tx: 0.1, ty: 1.15, tz: -0.2, focal: 24 },
    ],
    movement: 'dollyIn',
  });
  const camB = camera('CAM B', { x: 2.6, y: 1.5, z: 2.4, tx: -1.1, ty: 1.45, tz: 0.2, focal: 50 });
  const camC = camera('CAM C', { x: -2.8, y: 1.5, z: 2.6, tx: 0.9, ty: 1.2, tz: 0.3, focal: 85 });

  return {
    actors: [maya, dan],
    props,
    cameras: [camA, camB, camC],
    sceneName: 'INT. KITCHEN — NIGHT',
    description:
      'a small kitchen at night, practical lamp glow, rain on the window over the sink',
    lightingKey: 'nightStreet',
  };
}
