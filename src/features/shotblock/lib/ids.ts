/** Small id + shot-code helpers (no external deps). */

let counter = 0;

export function makeId(prefix: string): string {
  counter += 1;
  return `${prefix}-${Date.now().toString(36)}-${counter.toString(36)}`;
}

/**
 * Setup letters per slating convention: A, B, C… skipping I and O
 * (confusable with 1 and 0); after the single letters, AA, AB…
 * docs/research/storyboard-conventions.md §5.3
 */
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // I and O skipped

export function setupLetter(index: number): string {
  if (index < 0) return LETTERS[0];
  if (index < LETTERS.length) return LETTERS[index];
  const hi = Math.floor(index / LETTERS.length) - 1;
  const lo = index % LETTERS.length;
  return `${setupLetter(hi)}${LETTERS[lo]}`;
}

/** Shot code "1A", "1B"… (single-scene tool: scene number fixed at 1). */
export function shotCode(index: number, scene = 1): string {
  return `${scene}${setupLetter(index)}`;
}

/** Timecode HH:MM:SS:FF at the given fps from a seconds value. */
export function toTimecode(totalSeconds: number, fps = 24): string {
  const totalFrames = Math.round(totalSeconds * fps);
  const frames = totalFrames % fps;
  const seconds = Math.floor(totalFrames / fps);
  const s = seconds % 60;
  const m = Math.floor(seconds / 60) % 60;
  const h = Math.floor(seconds / 3600);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(h)}:${pad(m)}:${pad(s)}:${pad(frames)}`;
}
