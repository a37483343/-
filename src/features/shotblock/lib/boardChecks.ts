/**
 * Storyboard-level continuity analysis: runs the 180° and 30° rules across
 * consecutive captured shots, honoring the cutaway exception (a shot that
 * doesn't contain both axis subjects resets the line).
 */

import { checkLineCross, isJumpCutRisk, sideOfAxis, type AxisSide } from './continuity';
import type { Actor, Shot } from './types';

export interface ShotWarning {
  kind: 'line-cross' | 'jump-cut';
  message: string;
}

function axisInputs(shot: Shot) {
  if (!shot.axisAId || !shot.axisBId) return null;
  const a = shot.actors.find((x) => x.id === shot.axisAId);
  const b = shot.actors.find((x) => x.id === shot.axisBId);
  if (!a || !b) return null;
  return { a: { x: a.x, z: a.z }, b: { x: b.x, z: b.z }, camera: { x: shot.camera.x, z: shot.camera.z } };
}

/** Warnings per shot id, computed across the cut sequence. */
export function analyzeBoard(shots: readonly Shot[]): Map<string, ShotWarning[]> {
  const out = new Map<string, ShotWarning[]>();
  const push = (id: string, w: ShotWarning) => {
    const list = out.get(id) ?? [];
    out.set(id, [...list, w]);
  };

  for (let i = 1; i < shots.length; i++) {
    const prev = shots[i - 1];
    const next = shots[i];

    // 180° rule — only when both shots cover the same axis pair (cutaway resets)
    const prevAxis = axisInputs(prev);
    const nextAxis = axisInputs(next);
    const samePair =
      prevAxis && nextAxis && prev.axisAId === next.axisAId && prev.axisBId === next.axisBId;
    if (samePair) {
      const verdict = checkLineCross(prevAxis, nextAxis);
      if (verdict.kind === 'crossed') {
        push(next.id, {
          kind: 'line-cross',
          message: `Crosses the 180° line set in ${prev.code} — screen direction will flip`,
        });
      }
    }

    // 30° rule — same primary subject in consecutive shots
    if (prev.subjectId && prev.subjectId === next.subjectId) {
      const ps = prev.actors.find((x) => x.id === prev.subjectId);
      const ns = next.actors.find((x) => x.id === next.subjectId);
      if (ps && ns) {
        const risk = isJumpCutRisk(
          {
            subject: { x: ps.x, z: ps.z },
            camera: { x: prev.camera.x, z: prev.camera.z },
            shotSize: prev.shotSize,
          },
          {
            subject: { x: ns.x, z: ns.z },
            camera: { x: next.camera.x, z: next.camera.z },
            shotSize: next.shotSize,
          },
        );
        if (risk) {
          push(next.id, {
            kind: 'jump-cut',
            message: `Jump cut risk after ${prev.code} — move ≥30° or change size ≥2 steps`,
          });
        }
      }
    }
  }
  return out;
}

export type LiveLineStatus =
  | { kind: 'none' }
  | { kind: 'first'; side: AxisSide }
  | { kind: 'ok' }
  | { kind: 'neutral' }
  | { kind: 'cross'; prevCode: string };

/**
 * Live HUD status: would capturing NOW cross the line relative to the most
 * recent shot that covered the current axis pair?
 */
export function liveLineStatus(
  shots: readonly Shot[],
  camera: { x: number; z: number },
  actors: readonly Actor[],
  axisAId: string | null,
  axisBId: string | null,
): LiveLineStatus {
  if (!axisAId || !axisBId) return { kind: 'none' };
  const a = actors.find((x) => x.id === axisAId);
  const b = actors.find((x) => x.id === axisBId);
  if (!a || !b) return { kind: 'none' };

  const nowSide = sideOfAxis({ x: a.x, z: a.z }, { x: b.x, z: b.z }, camera);
  const lastCovering = [...shots]
    .reverse()
    .find((s) => s.axisAId === axisAId && s.axisBId === axisBId && axisInputs(s));
  if (!lastCovering) return { kind: 'first', side: nowSide };
  if (nowSide === 0) return { kind: 'neutral' };

  const verdict = checkLineCross(axisInputs(lastCovering)!, {
    a: { x: a.x, z: a.z },
    b: { x: b.x, z: b.z },
    camera,
  });
  if (verdict.kind === 'crossed') return { kind: 'cross', prevCode: lastCovering.code };
  return { kind: 'ok' };
}
