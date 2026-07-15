/**
 * Continuity rules: the 180° rule (axis of action) and the 30° rule.
 * Spec: docs/research/storyboard-conventions.md §4.
 * All positions are ground-plane coordinates {x, z} in meters.
 */

import { bandDistance, type ShotSizeCode } from './shotSize';

export interface GroundPoint {
  x: number;
  z: number;
}

/** Degrees within which a camera counts as "on the line" (neutral shot). */
export const NEUTRAL_TOLERANCE_DEG = 10;

/** Minimum azimuth change between consecutive shots of the same subject. */
export const JUMP_CUT_MIN_DEG = 30;

/** Minimum shot-size band change that excuses a small azimuth change. */
export const JUMP_CUT_MIN_BANDS = 2;

export type AxisSide = -1 | 0 | 1;

/**
 * Which side of the axis A→B the camera sits on.
 * Returns +1 / -1 for the two half-planes, 0 when within
 * NEUTRAL_TOLERANCE_DEG of the (infinite) line — a neutral position.
 */
export function sideOfAxis(a: GroundPoint, b: GroundPoint, camera: GroundPoint): AxisSide {
  const vx = b.x - a.x;
  const vz = b.z - a.z;
  const wx = camera.x - a.x;
  const wz = camera.z - a.z;
  const vLen = Math.hypot(vx, vz);
  const wLen = Math.hypot(wx, wz);
  if (vLen < 1e-9 || wLen < 1e-9) return 0;
  // cross((vx,0,vz), (wx,0,wz)).y = vz·wx − vx·wz
  const cross = vz * wx - vx * wz;
  // angular distance from the line: asin(|cross| / (|v||w|))
  const angleDeg = Math.asin(Math.min(1, Math.abs(cross) / (vLen * wLen))) * (180 / Math.PI);
  if (angleDeg < NEUTRAL_TOLERANCE_DEG) return 0;
  return cross > 0 ? 1 : -1;
}

export interface AxisCheckInput {
  /** axis subject A position in this shot */
  a: GroundPoint;
  /** axis subject B position in this shot */
  b: GroundPoint;
  camera: GroundPoint;
}

export type LineVerdict =
  | { kind: 'ok'; side: AxisSide }
  | { kind: 'neutral' }
  | { kind: 'crossed'; from: AxisSide; to: AxisSide }
  | { kind: 'reset-subject-moved'; side: AxisSide };

/** How far (m) a subject must move between shots to re-establish the axis. */
export const SUBJECT_MOVE_RESET_M = 0.5;

/**
 * Check the cut from `prev` to `next` against the 180° rule.
 * Exceptions handled: neutral shot on the line, subject movement
 * re-establishing the axis. (Cutaways never enter this check because the
 * caller only passes shots that contain both axis subjects.)
 */
export function checkLineCross(prev: AxisCheckInput, next: AxisCheckInput): LineVerdict {
  const prevSide = sideOfAxis(prev.a, prev.b, prev.camera);
  const nextSide = sideOfAxis(next.a, next.b, next.camera);
  if (nextSide === 0) return { kind: 'neutral' };
  if (prevSide === 0) return { kind: 'ok', side: nextSide };
  const moved =
    Math.hypot(next.a.x - prev.a.x, next.a.z - prev.a.z) > SUBJECT_MOVE_RESET_M ||
    Math.hypot(next.b.x - prev.b.x, next.b.z - prev.b.z) > SUBJECT_MOVE_RESET_M;
  if (prevSide !== nextSide) {
    if (moved) return { kind: 'reset-subject-moved', side: nextSide };
    return { kind: 'crossed', from: prevSide, to: nextSide };
  }
  return { kind: 'ok', side: nextSide };
}

/** Camera azimuth around a subject, degrees in (-180, 180]. */
export function azimuthDeg(subject: GroundPoint, camera: GroundPoint): number {
  return Math.atan2(camera.x - subject.x, camera.z - subject.z) * (180 / Math.PI);
}

/** Smallest absolute difference between two azimuths, degrees in [0, 180]. */
export function azimuthDeltaDeg(a: number, b: number): number {
  let d = Math.abs(a - b) % 360;
  if (d > 180) d = 360 - d;
  return d;
}

export interface JumpCutInput {
  subject: GroundPoint;
  camera: GroundPoint;
  shotSize: ShotSizeCode;
}

/**
 * 30° rule: consecutive shots of the same subject must differ by ≥30° of
 * azimuth OR ≥2 shot-size bands, otherwise the cut reads as a jump cut.
 */
export function isJumpCutRisk(prev: JumpCutInput, next: JumpCutInput): boolean {
  const dAz = azimuthDeltaDeg(
    azimuthDeg(prev.subject, prev.camera),
    azimuthDeg(next.subject, next.camera),
  );
  if (dAz >= JUMP_CUT_MIN_DEG) return false;
  return bandDistance(prev.shotSize, next.shotSize) < JUMP_CUT_MIN_BANDS;
}
