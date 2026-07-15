/**
 * Crowd array layout (libtv parity: 群众阵列 — one-click background crowds
 * for group scenes). Pure math: a rows×cols grid of person positions
 * centered on the prop origin, with slight deterministic jitter so the
 * crowd reads as people rather than a lattice.
 */

export interface CrowdSlot {
  x: number;
  z: number;
  /** per-person facing offset, radians */
  rotY: number;
  /** per-person height scale around 1 */
  scale: number;
}

export const CROWD_MIN = 1;
export const CROWD_MAX = 12;

export const clampCrowdDim = (v: number): number =>
  Math.min(Math.max(Math.round(v), CROWD_MIN), CROWD_MAX);

/** Deterministic pseudo-random in [0,1) from a slot index (stable renders). */
const jitter = (i: number, salt: number): number => {
  const t = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return t - Math.floor(t);
};

/**
 * Slot positions for a crowd footprint of w×d meters. Spacing comes from
 * the footprint, so scaling the prop spreads or packs the crowd.
 */
export function crowdSlots(rows: number, cols: number, w: number, d: number): CrowdSlot[] {
  const r = clampCrowdDim(rows);
  const c = clampCrowdDim(cols);
  const stepX = c > 1 ? w / (c - 1) : 0;
  const stepZ = r > 1 ? d / (r - 1) : 0;
  const slots: CrowdSlot[] = [];
  for (let i = 0; i < r; i += 1) {
    for (let j = 0; j < c; j += 1) {
      const n = i * c + j;
      const jx = (jitter(n, 1) - 0.5) * Math.min(stepX, 0.4) * 0.5;
      const jz = (jitter(n, 2) - 0.5) * Math.min(stepZ, 0.4) * 0.5;
      slots.push({
        x: (c > 1 ? j * stepX - w / 2 : 0) + jx,
        z: (r > 1 ? i * stepZ - d / 2 : 0) + jz,
        rotY: (jitter(n, 3) - 0.5) * 0.9,
        scale: 0.92 + jitter(n, 4) * 0.16,
      });
    }
  }
  return slots;
}
