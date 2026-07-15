/**
 * One-click framing solver: position the active camera so a subject is
 * framed at a requested shot size (EWS…ECU), or in a standard setup
 * (OTS, 2-shot, POV, insert). Pure geometry — keeps the camera's current
 * bearing to the subject and solves distance, height and aim.
 */

import type { ShotSizeCode } from './shotSize';

export interface FramingSubject {
  x: number;
  z: number;
  rotY: number;
  height: number;
}

export interface CameraPose {
  position: { x: number; y: number; z: number };
  target: { x: number; y: number; z: number };
}

/** Representative subject-height/frame-height ratio per shot size band. */
export const FRAME_S: Record<ShotSizeCode, number> = {
  EWS: 0.16,
  WS: 0.45,
  FS: 0.95,
  MLS: 1.2,
  MWS: 1.55,
  MS: 2.2,
  MCU: 3.2,
  CU: 4.7,
  BCU: 7.0,
  ECU: 10.5,
};

export type FramingPreset = ShotSizeCode | 'OTS' | 'TWO_SHOT' | 'POV' | 'INSERT';

/** Distance (m) so a subject of height h fills fraction S of the frame. */
export function distanceForS(s: number, subjectH: number, vfovDeg: number): number {
  return subjectH / (s * 2 * Math.tan((vfovDeg / 2) * (Math.PI / 180)));
}

/** Aim height on the subject: tighter shots aim at the face. */
function aimHeight(code: ShotSizeCode, h: number): number {
  const s = FRAME_S[code];
  if (s >= 3.2) return h * 0.91; // eyes
  if (s >= 1.2) return h * 0.78; // upper chest
  return h * 0.55;
}

/** Camera height: tighter shots ride the eye line, wider sit lower. */
function camHeight(code: ShotSizeCode, h: number): number {
  const s = FRAME_S[code];
  if (s >= 2.2) return h * 0.91;
  if (s >= 1.0) return h * 0.85;
  return 1.5;
}

interface SolveOpts {
  vfovDeg: number;
  /** current camera position, used to keep the existing bearing */
  from: { x: number; z: number };
}

/** Frame `subject` at `code`, approaching along the current bearing. */
export function frameSubjectAs(
  code: ShotSizeCode,
  subject: FramingSubject,
  opts: SolveOpts,
): CameraPose {
  const d = distanceForS(FRAME_S[code], subject.height, opts.vfovDeg);
  let dirX = opts.from.x - subject.x;
  let dirZ = opts.from.z - subject.z;
  const len = Math.hypot(dirX, dirZ);
  if (len < 0.05) {
    // degenerate: approach from the subject's facing direction
    dirX = -Math.sin(subject.rotY);
    dirZ = -Math.cos(subject.rotY);
  } else {
    dirX /= len;
    dirZ /= len;
  }
  return {
    position: {
      x: subject.x + dirX * d,
      y: camHeight(code, subject.height),
      z: subject.z + dirZ * d,
    },
    target: { x: subject.x, y: aimHeight(code, subject.height), z: subject.z },
  };
}

/**
 * Over-the-shoulder: camera just behind `foreground`'s shoulder, looking
 * at `subject`, offset to keep both in frame.
 */
export function overTheShoulder(
  subject: FramingSubject,
  foreground: FramingSubject,
  opts: { vfovDeg: number; side?: 1 | -1 },
): CameraPose {
  const side = opts.side ?? 1;
  let ax = foreground.x - subject.x;
  let az = foreground.z - subject.z;
  const len = Math.hypot(ax, az) || 1;
  ax /= len;
  az /= len;
  // lateral = perpendicular on the requested side
  const lx = az * side;
  const lz = -ax * side;
  const behind = 0.55;
  const lateral = 0.38;
  return {
    position: {
      x: foreground.x + ax * behind + lx * lateral,
      y: foreground.height * 0.93,
      z: foreground.z + az * behind + lz * lateral,
    },
    target: { x: subject.x, y: subject.height * 0.88, z: subject.z },
  };
}

/** Two-shot: both subjects in frame from a perpendicular vantage. */
export function twoShot(
  a: FramingSubject,
  b: FramingSubject,
  opts: { vfovDeg: number; hfovDeg: number; side?: 1 | -1 },
): CameraPose {
  const side = opts.side ?? 1;
  const midX = (a.x + b.x) / 2;
  const midZ = (a.z + b.z) / 2;
  const sep = Math.hypot(b.x - a.x, b.z - a.z);
  const maxH = Math.max(a.height, b.height);
  // distance to fit both heads with margin, both by width and by height
  const dWidth = (sep * 0.5 + 0.7) / Math.tan((opts.hfovDeg / 2) * (Math.PI / 180));
  const dHeight = distanceForS(0.95, maxH, opts.vfovDeg);
  const d = Math.max(dWidth, dHeight);
  let nx = (b.z - a.z) / (sep || 1);
  let nz = -(b.x - a.x) / (sep || 1);
  nx *= side;
  nz *= side;
  return {
    position: { x: midX + nx * d, y: 1.5, z: midZ + nz * d },
    target: { x: midX, y: maxH * 0.62, z: midZ },
  };
}

/** POV: camera at the subject's eyes, looking where they look. */
export function povOf(subject: FramingSubject, lookAt?: { x: number; z: number; height?: number }): CameraPose {
  const eyeY = subject.height * 0.914;
  const tx = lookAt ? lookAt.x : subject.x - Math.sin(subject.rotY) * 4;
  const tz = lookAt ? lookAt.z : subject.z - Math.cos(subject.rotY) * 4;
  const ty = lookAt?.height ? lookAt.height * 0.914 : eyeY;
  return {
    position: { x: subject.x, y: eyeY, z: subject.z },
    target: { x: tx, y: ty, z: tz },
  };
}

/** Insert: tight detail on the subject's hands / waist line. */
export function insertOn(subject: FramingSubject, opts: SolveOpts): CameraPose {
  const handY = subject.height * 0.45;
  const fx = subject.x - Math.sin(subject.rotY) * 0.35;
  const fz = subject.z - Math.cos(subject.rotY) * 0.35;
  const d = distanceForS(FRAME_S.ECU, subject.height, opts.vfovDeg) * 3;
  let dirX = opts.from.x - fx;
  let dirZ = opts.from.z - fz;
  const len = Math.hypot(dirX, dirZ) || 1;
  dirX /= len;
  dirZ /= len;
  return {
    position: { x: fx + dirX * d, y: handY + 0.25, z: fz + dirZ * d },
    target: { x: fx, y: handY, z: fz },
  };
}
