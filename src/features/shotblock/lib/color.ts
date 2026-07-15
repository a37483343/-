/**
 * Hex → plain-English color name, for prompt position markers
 * (libtv parity: 色块站位 — "the character in red faces the character
 * in blue" is the most reliable way to make video models match blocking).
 */

interface Hsl {
  h: number;
  s: number;
  l: number;
}

export function hexToHsl(hex: string): Hsl | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  const r = ((n >> 16) & 0xff) / 255;
  const g = ((n >> 8) & 0xff) / 255;
  const b = (n & 0xff) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const dd = max - min;
  const s = l > 0.5 ? dd / (2 - max - min) : dd / (max + min);
  let h: number;
  if (max === r) h = ((g - b) / dd + (g < b ? 6 : 0)) * 60;
  else if (max === g) h = ((b - r) / dd + 2) * 60;
  else h = ((r - g) / dd + 4) * 60;
  return { h, s, l };
}

const HUE_NAMES: Array<[number, string]> = [
  [15, 'red'],
  [32, 'orange'],
  [50, 'amber'],
  [65, 'yellow'],
  [150, 'green'],
  [200, 'cyan'],
  [255, 'blue'],
  [290, 'purple'],
  [335, 'pink'],
  [360, 'red'],
];

/** Plain color word for a hex value ('' when unrecognizable). */
export function colorName(hex: string): string {
  const hsl = hexToHsl(hex);
  if (!hsl) return '';
  if (hsl.l < 0.12) return 'black';
  if (hsl.l > 0.92) return 'white';
  if (hsl.s < 0.14) return 'gray';
  const entry = HUE_NAMES.find(([edge]) => hsl.h <= edge);
  let name = entry ? entry[1] : 'red';
  if ((name === 'orange' || name === 'amber') && hsl.l < 0.45 && hsl.s < 0.55) name = 'brown';
  return name;
}
