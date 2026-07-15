/**
 * Camera move classification: given A and B marks (start/end pose of a
 * camera move), classify the move and produce a human note like
 * "Push in 1.5m" — mirrors slate/storyboard conventions.
 */

import type { Movement } from './prompt';

export interface CameraMark {
  position: { x: number; y: number; z: number };
  target: { x: number; y: number; z: number };
  focal: number;
}

export interface MoveClassification {
  movement: Movement;
  note: string;
}

const POS_EPS = 0.15; // m — below this the camera is "in place"
const FOCAL_EPS = 4; // mm
const AIM_EPS_DEG = 6;

function norm(v: { x: number; y: number; z: number }) {
  const l = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / l, y: v.y / l, z: v.z / l };
}

export function classifyMove(a: CameraMark, b: CameraMark): MoveClassification {
  const dp = {
    x: b.position.x - a.position.x,
    y: b.position.y - a.position.y,
    z: b.position.z - a.position.z,
  };
  const dist = Math.hypot(dp.x, dp.y, dp.z);
  const dFocal = b.focal - a.focal;

  const fwd = norm({
    x: a.target.x - a.position.x,
    y: a.target.y - a.position.y,
    z: a.target.z - a.position.z,
  });
  // ground-plane right vector
  const right = norm({ x: -fwd.z, y: 0, z: fwd.x });

  const along = dp.x * fwd.x + dp.y * fwd.y + dp.z * fwd.z;
  const lateral = dp.x * right.x + dp.z * right.z;
  const vertical = dp.y;

  // aim change (pan/tilt) in degrees
  const azA = Math.atan2(a.target.x - a.position.x, a.target.z - a.position.z);
  const azB = Math.atan2(b.target.x - b.position.x, b.target.z - b.position.z);
  let dAz = ((azB - azA) * 180) / Math.PI;
  if (dAz > 180) dAz -= 360;
  if (dAz < -180) dAz += 360;
  const elev = (m: CameraMark) =>
    (Math.atan2(
      m.target.y - m.position.y,
      Math.hypot(m.target.x - m.position.x, m.target.z - m.position.z),
    ) *
      180) /
    Math.PI;
  const dEl = elev(b) - elev(a);

  const f = (n: number) => Math.abs(n).toFixed(1).replace(/\.0$/, '');

  if (dist < POS_EPS) {
    if (Math.abs(dFocal) >= FOCAL_EPS) {
      return dFocal > 0
        ? { movement: 'zoomIn', note: `Zoom ${a.focal}→${b.focal}mm` }
        : { movement: 'zoomOut', note: `Zoom ${a.focal}→${b.focal}mm` };
    }
    if (Math.abs(dAz) >= AIM_EPS_DEG && Math.abs(dAz) >= Math.abs(dEl)) {
      return dAz < 0
        ? { movement: 'panLeft', note: `Pan left ${f(dAz)}°` }
        : { movement: 'panRight', note: `Pan right ${f(dAz)}°` };
    }
    if (Math.abs(dEl) >= AIM_EPS_DEG) {
      return dEl > 0
        ? { movement: 'tiltUp', note: `Tilt up ${f(dEl)}°` }
        : { movement: 'tiltDown', note: `Tilt down ${f(dEl)}°` };
    }
    return { movement: 'static', note: 'Static' };
  }

  // dolly + counter-zoom
  if (Math.abs(along) > Math.abs(lateral) && Math.abs(along) > Math.abs(vertical)) {
    if (Math.abs(dFocal) >= FOCAL_EPS && Math.sign(dFocal) !== Math.sign(along)) {
      return { movement: 'dollyZoom', note: `Dolly zoom (${f(along)}m / ${a.focal}→${b.focal}mm)` };
    }
    return along > 0
      ? { movement: 'dollyIn', note: `Push in ${f(along)}m` }
      : { movement: 'dollyOut', note: `Pull out ${f(along)}m` };
  }
  if (Math.abs(lateral) >= Math.abs(vertical)) {
    return lateral > 0
      ? { movement: 'truckRight', note: `Truck right ${f(lateral)}m` }
      : { movement: 'truckLeft', note: `Truck left ${f(lateral)}m` };
  }
  return vertical > 0
    ? { movement: 'pedestalUp', note: `Pedestal up ${f(vertical)}m` }
    : { movement: 'pedestalDown', note: `Pedestal down ${f(vertical)}m` };
}

/** Linear interpolation between two marks for the motion scrub. */
export function lerpMark(a: CameraMark, b: CameraMark, t: number): CameraMark {
  const k = Math.max(0, Math.min(1, t));
  const lerp = (x: number, y: number) => x + (y - x) * k;
  return {
    position: {
      x: lerp(a.position.x, b.position.x),
      y: lerp(a.position.y, b.position.y),
      z: lerp(a.position.z, b.position.z),
    },
    target: {
      x: lerp(a.target.x, b.target.x),
      y: lerp(a.target.y, b.target.y),
      z: lerp(a.target.z, b.target.z),
    },
    focal: lerp(a.focal, b.focal),
  };
}

/**
 * Classify a multi-keyframe path (libtv parity: 运镜轨迹) as per-segment
 * moves joined in order, e.g. "Push in 1.5m → Pan left 24°". The headline
 * movement is the first non-static segment.
 */
export function classifyPath(marks: CameraMark[]): { movement: Movement; note: string } {
  if (marks.length < 2) return { movement: 'static', note: '' };
  const segments = marks.slice(1).map((m, i) => classifyMove(marks[i], m));
  const notes: string[] = [];
  for (const seg of segments) {
    if (seg.note !== 'Static' && notes[notes.length - 1] !== seg.note) notes.push(seg.note);
  }
  const headline = segments.find((seg) => seg.movement !== 'static') ?? segments[0];
  return { movement: headline.movement, note: notes.join(' → ') || 'Static' };
}
