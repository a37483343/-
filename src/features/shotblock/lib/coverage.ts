/**
 * Standard dialogue coverage generator: from two axis subjects and an
 * established working side, produce the classic 5-camera setup —
 * master two-shot, OTS on each subject, and a clean single (CU) on each.
 * Every generated camera is guaranteed to sit on the working side.
 */

import { sideOfAxis } from './continuity';
import { frameSubjectAs, overTheShoulder, twoShot, type CameraPose, type FramingSubject } from './framing';

export interface CoverageCamera extends CameraPose {
  name: string;
  focal: number;
}

export interface CoverageLensOpts {
  /** vertical FOV at each focal, supplied by the caller (sensor-aware) */
  vfovAt: (focal: number) => number;
  hfovAt: (focal: number) => number;
}

const MASTER_FOCAL = 24;
const OTS_FOCAL = 35;
const CU_FOCAL = 85;

export function generateCoverage(
  a: FramingSubject & { name: string },
  b: FramingSubject & { name: string },
  side: 1 | -1,
  lens: CoverageLensOpts,
): CoverageCamera[] {
  const out: CoverageCamera[] = [];

  // 1 — master two-shot from the working side
  const master = twoShot(a, b, {
    vfovDeg: lens.vfovAt(MASTER_FOCAL),
    hfovDeg: lens.hfovAt(MASTER_FOCAL),
    side,
  });
  out.push({ ...master, name: 'MASTER', focal: MASTER_FOCAL });

  // 2/3 — OTS pair; lateral offset toward the working side
  const otsOnA = overTheShoulder(a, b, { vfovDeg: lens.vfovAt(OTS_FOCAL), side });
  const otsOnB = overTheShoulder(b, a, { vfovDeg: lens.vfovAt(OTS_FOCAL), side });
  out.push({ ...otsOnA, name: `OTS ${a.name}`, focal: OTS_FOCAL });
  out.push({ ...otsOnB, name: `OTS ${b.name}`, focal: OTS_FOCAL });

  // 4/5 — clean singles, approached from a point on the working side
  // biased toward the opposite subject (classic near-axis single)
  const singleFrom = (subj: FramingSubject, other: FramingSubject): CameraPose => {
    const ax = other.x - subj.x;
    const az = other.z - subj.z;
    const len = Math.hypot(ax, az) || 1;
    const nx = (az / len) * side;
    const nz = (-ax / len) * side;
    // bearing: mostly along the axis toward the other subject, nudged to the side
    const from = {
      x: subj.x + (ax / len) * 2 + nx * 0.9,
      z: subj.z + (az / len) * 2 + nz * 0.9,
    };
    return frameSubjectAs('CU', subj, { vfovDeg: lens.vfovAt(CU_FOCAL), from });
  };
  out.push({ ...singleFrom(a, b), name: `CU ${a.name}`, focal: CU_FOCAL });
  out.push({ ...singleFrom(b, a), name: `CU ${b.name}`, focal: CU_FOCAL });

  // safety: force every camera onto the working side of the line
  return out.map((cam) => {
    const s = sideOfAxis({ x: a.x, z: a.z }, { x: b.x, z: b.z }, { x: cam.position.x, z: cam.position.z });
    if (s !== 0 && s !== side) {
      // mirror across the axis
      const ax = b.x - a.x;
      const az = b.z - a.z;
      const len2 = ax * ax + az * az || 1;
      const px = cam.position.x - a.x;
      const pz = cam.position.z - a.z;
      const dot = (px * ax + pz * az) / len2;
      const footX = a.x + ax * dot;
      const footZ = a.z + az * dot;
      return {
        ...cam,
        position: {
          ...cam.position,
          x: footX * 2 - cam.position.x,
          z: footZ * 2 - cam.position.z,
        },
      };
    }
    return cam;
  });
}
