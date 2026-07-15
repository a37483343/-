/**
 * Automatic shot-size classifier.
 * Bands from docs/research/storyboard-conventions.md §1.2:
 * S = subjectHeight / frameHeightAtSubjectPlane, band edges are midpoints
 * between canonical bottom-of-frame cut points.
 */

export type ShotSizeCode =
  | 'EWS'
  | 'WS'
  | 'FS'
  | 'MLS'
  | 'MWS'
  | 'MS'
  | 'MCU'
  | 'CU'
  | 'BCU'
  | 'ECU';

export interface ShotSizeBand {
  code: ShotSizeCode;
  name: string;
  /** lower bound of S (inclusive) */
  min: number;
  /** upper bound of S (exclusive); Infinity for ECU */
  max: number;
}

export const SHOT_SIZE_BANDS: readonly ShotSizeBand[] = [
  { code: 'EWS', name: 'Extreme Wide Shot', min: 0, max: 0.25 },
  { code: 'WS', name: 'Wide Shot', min: 0.25, max: 0.73 },
  { code: 'FS', name: 'Full Shot', min: 0.73, max: 1.09 },
  { code: 'MLS', name: 'Medium Long Shot', min: 1.09, max: 1.35 },
  { code: 'MWS', name: 'Cowboy Shot', min: 1.35, max: 1.84 },
  { code: 'MS', name: 'Medium Shot', min: 1.84, max: 2.69 },
  { code: 'MCU', name: 'Medium Close-Up', min: 2.69, max: 3.89 },
  { code: 'CU', name: 'Close-Up', min: 3.89, max: 5.83 },
  { code: 'BCU', name: 'Big Close-Up', min: 5.83, max: 8.75 },
  { code: 'ECU', name: 'Extreme Close-Up', min: 8.75, max: Infinity },
] as const;

/**
 * Classify from subject height (m) and the world-space frame height (m)
 * at the subject plane.
 */
export function classifyShotSize(subjectHeightM: number, frameHeightM: number): ShotSizeBand {
  if (frameHeightM <= 0) return SHOT_SIZE_BANDS[SHOT_SIZE_BANDS.length - 1];
  const s = subjectHeightM / frameHeightM;
  for (const band of SHOT_SIZE_BANDS) {
    if (s >= band.min && s < band.max) return band;
  }
  return SHOT_SIZE_BANDS[SHOT_SIZE_BANDS.length - 1];
}

/** Index of a band code in the taxonomy (EWS=0 … ECU=9); -1 if unknown. */
export function bandIndex(code: ShotSizeCode): number {
  return SHOT_SIZE_BANDS.findIndex((b) => b.code === code);
}

/** Absolute distance in bands between two shot sizes (for the 30° rule). */
export function bandDistance(a: ShotSizeCode, b: ShotSizeCode): number {
  return Math.abs(bandIndex(a) - bandIndex(b));
}
