/**
 * AI-ready prompt builder.
 * Template, vocabulary and per-model rules: docs/research/ai-prompt-conventions.md §3–5.
 */

import type { ShotSizeCode } from './shotSize';

export type CameraAngle =
  | 'eyeLevel'
  | 'shoulderLevel'
  | 'hipLevel'
  | 'low'
  | 'high'
  | 'dutch'
  | 'overhead'
  | 'wormsEye';

export type Movement =
  | 'static'
  | 'panLeft'
  | 'panRight'
  | 'tiltUp'
  | 'tiltDown'
  | 'dollyIn'
  | 'dollyOut'
  | 'truckLeft'
  | 'truckRight'
  | 'pedestalUp'
  | 'pedestalDown'
  | 'craneUp'
  | 'craneDown'
  | 'orbitCW'
  | 'orbitCCW'
  | 'trackingFollow'
  | 'trackingLead'
  | 'handheld'
  | 'steadicam'
  | 'zoomIn'
  | 'zoomOut'
  | 'dollyZoom'
  | 'whipPan';

export type TargetModel = 'generic' | 'veo3' | 'runwayGen4' | 'kling2x' | 'lumaRay2' | 'sora2';

export const SHOT_SIZE_WORDS: Record<ShotSizeCode, string> = {
  EWS: 'extreme wide establishing shot',
  WS: 'wide shot',
  FS: 'full shot',
  MLS: 'medium long shot',
  MWS: 'medium wide shot (cowboy shot)',
  MS: 'medium shot',
  MCU: 'medium close-up',
  CU: 'close-up',
  BCU: 'big close-up',
  ECU: 'extreme close-up',
};

export const ANGLE_WORDS: Record<CameraAngle, string> = {
  eyeLevel: 'eye-level shot',
  shoulderLevel: 'shoulder-level shot',
  hipLevel: 'hip-level shot',
  low: 'low-angle shot looking up',
  high: 'high-angle shot looking down',
  dutch: 'dutch angle, tilted frame',
  overhead: 'overhead top-down shot',
  wormsEye: "worm's-eye view from the ground",
};

export const MOVEMENT_WORDS: Record<Movement, string> = {
  static: 'Locked-off static camera, no movement',
  panLeft: 'Slow pan left across the scene',
  panRight: 'Slow pan right across the scene',
  tiltUp: 'Camera tilts up slowly',
  tiltDown: 'Camera tilts down slowly',
  dollyIn: 'Slow dolly in toward the subject',
  dollyOut: 'Slow dolly out, pulling away from the subject',
  truckLeft: 'Camera trucks left, moving laterally past the scene',
  truckRight: 'Camera trucks right, moving laterally past the scene',
  pedestalUp: 'Camera rises vertically, keeping the subject framed',
  pedestalDown: 'Camera lowers vertically, keeping the subject framed',
  craneUp: 'Crane shot sweeping upward to reveal the scene',
  craneDown: 'Crane shot descending toward the subject',
  orbitCW: 'Camera orbits clockwise around the subject',
  orbitCCW: 'Camera orbits counterclockwise around the subject',
  trackingFollow: 'Tracking shot following the subject from behind',
  trackingLead: 'Tracking shot leading the subject, camera moving backward',
  handheld: 'Handheld camera with subtle natural shake',
  steadicam: 'Smooth steadicam glide following the action',
  zoomIn: 'Slow zoom in on the subject',
  zoomOut: 'Slow zoom out revealing the surroundings',
  dollyZoom: 'Dolly zoom (vertigo effect), background warping while the subject stays fixed',
  whipPan: 'Fast whip pan',
};

const FOCAL_WORDS: Array<[number, string]> = [
  [16, '16mm ultra-wide lens, dramatic perspective distortion'],
  [24, '24mm wide-angle lens'],
  [35, '35mm lens, natural field of view'],
  [50, '50mm lens, true-to-eye perspective'],
  [85, '85mm portrait lens'],
  [135, '135mm telephoto lens, compressed background'],
];

/** Nearest named focal phrase, with the exact mm prepended when it differs. */
export function focalWords(focal: number): string {
  let best = FOCAL_WORDS[0];
  for (const entry of FOCAL_WORDS) {
    if (Math.abs(entry[0] - focal) < Math.abs(best[0] - focal)) best = entry;
  }
  if (best[0] === focal) return best[1];
  return `${focal}mm lens`;
}

/** Shallow vs deep DoF phrase from total depth of field in meters. */
export function dofWords(totalDofM: number): string {
  if (totalDofM === Infinity || totalDofM > 8) {
    return 'deep focus, everything sharp from foreground to background';
  }
  if (totalDofM < 1.2) return 'shallow depth of field with soft bokeh';
  return 'moderate depth of field';
}

export const LIGHTING_PRESETS: Record<string, string> = {
  goldenHour: 'Warm golden-hour sunlight, long soft shadows',
  midday: 'Harsh midday sun, hard shadows',
  overcast: 'Soft diffused overcast light, low contrast',
  nightStreet: 'Night scene lit by streetlights and storefront signs',
  neon: 'Hard neon key light with colored rim, reflections on wet surfaces',
  moonlight: 'Cold moonlight, deep blue shadows',
  windowSoft: 'Soft natural window light from one side',
  lowKey: 'Low-key chiaroscuro lighting, deep shadows',
  backlit: 'Strong backlight, subject edged in rim light',
  volumetric: 'Volumetric light rays cutting through haze',
};

export interface KeyLightPreset {
  label: string;
  /** prompt clause, appended to the lighting sentence */
  phrase: string;
  /** azimuth degrees relative to the camera axis; positive = camera-left */
  az: number;
  /** elevation degrees above the subject's eye line */
  el: number;
}

/**
 * Classic key-light positions (libtv parity: 主光位预设). Camera-relative so
 * "camera-left" stays true whichever way the shot faces; the viewport places
 * a real light from the same direction for previewing.
 */
export const KEY_LIGHT_PRESETS: Record<string, KeyLightPreset> = {
  none: { label: '— 无 —', phrase: '', az: 0, el: 0 },
  front: { label: '正面平光', phrase: 'flat front key light on the camera axis', az: 0, el: 18 },
  rembrandtL: { label: '伦勃朗光·左', phrase: 'Rembrandt key from camera-left, 45° high', az: 45, el: 45 },
  rembrandtR: { label: '伦勃朗光·右', phrase: 'Rembrandt key from camera-right, 45° high', az: -45, el: 45 },
  sideL: { label: '侧光·左（阴阳脸）', phrase: 'hard side key from camera-left, split lighting', az: 90, el: 20 },
  sideR: { label: '侧光·右（阴阳脸）', phrase: 'hard side key from camera-right, split lighting', az: -90, el: 20 },
  rim: { label: '逆光轮廓', phrase: 'key behind the subject, strong rim light silhouette', az: 180, el: 35 },
  top: { label: '顶光（蝶光）', phrase: 'top key light straight down, butterfly shadows', az: 0, el: 80 },
  under: { label: '底光（恐怖感）', phrase: 'underlight from below the face, unsettling horror feel', az: 0, el: -35 },
};

/** Chinese display names for lighting mood presets; prompt values stay English. */
export const LIGHTING_LABELS: Record<string, string> = {
  goldenHour: '黄金时刻',
  midday: '正午烈日',
  overcast: '阴天柔光',
  nightStreet: '夜晚街灯',
  neon: '霓虹夜景',
  moonlight: '冷月光',
  windowSoft: '窗边柔光',
  lowKey: '低调暗部',
  backlit: '强逆光',
  volumetric: '体积光',
};

/** Chinese display names for style presets; prompt values stay English. */
export const STYLE_LABELS: Record<string, string> = {
  cinematic35: '电影 35mm',
  documentary: '纪录片 16mm',
  anamorphic: '变形宽银幕',
  neoNoir: '新黑色电影',
  tealOrange: '青橙大片调',
  cyberpunk: '赛博朋克',
  dreamlike: '梦境朦胧',
  animation3d: '3D 动画风',
};

export const STYLE_PRESETS: Record<string, string> = {
  cinematic35: 'Cinematic, shot on 35mm film, fine grain, filmic contrast',
  documentary: 'Gritty 16mm documentary film look, visible grain',
  anamorphic: 'Anamorphic widescreen, horizontal lens flares, oval bokeh',
  neoNoir: 'Moody neo-noir, desaturated shadows, neon accents',
  tealOrange: 'Blockbuster teal-and-orange color grade',
  cyberpunk: 'Cyberpunk aesthetic, saturated neons against darkness',
  dreamlike: 'Dreamlike, ethereal, soft glow and haze',
  animation3d: 'Stylized 3D animation, soft global illumination',
};

/** Canonical negative string for models with a negative-prompt field. */
export const NEGATIVE_PROMPT =
  'blur, distortion, warping, morphing faces, extra limbs, extra fingers, deformed hands, ' +
  'watermark, text overlay, subtitles, logo, low quality, compression artifacts, flickering, ' +
  'jitter, inconsistent lighting, unnatural physics, duplicated subject, frame jumps';

export interface PromptInput {
  shotSize: ShotSizeCode;
  angle: CameraAngle;
  focal: number;
  totalDofM: number;
  movement: Movement;
  /** subject(s) + action + blocking, free text */
  subjects: string;
  /** setting/environment, free text */
  scene: string;
  /** resolved lighting sentence (preset value or free text) */
  lighting: string;
  /** resolved style sentence (preset value or free text) */
  style: string;
}

function cap(s: string): string {
  return s.length === 0 ? s : s[0].toUpperCase() + s.slice(1);
}

function stripPeriod(s: string): string {
  return s.replace(/\.+\s*$/, '');
}

export interface BuiltPrompt {
  prompt: string;
  negativePrompt?: string;
}

/**
 * Flat template:
 * {shotSize}, {cameraAngle}: {subjects}, {sceneDescription}. {movement}.
 * {focalLength}, {dofDescription}. {lighting}. {style}.
 */
export function buildPrompt(input: PromptInput, model: TargetModel = 'generic'): BuiltPrompt {
  const subjects = stripPeriod(input.subjects.trim());
  const scene = stripPeriod(input.scene.trim());
  const movement = MOVEMENT_WORDS[input.movement];

  if (model === 'runwayGen4') {
    // Image-first: motion only — camera movement + subject motion clause.
    const parts = [movement];
    if (subjects) parts.push(cap(subjects));
    return { prompt: parts.join('. ') + '.' };
  }

  const sizeAngle = `${cap(SHOT_SIZE_WORDS[input.shotSize])}, ${ANGLE_WORDS[input.angle]}`;
  const subjectScene = [subjects, scene].filter(Boolean).join(', ');
  const lens =
    model === 'lumaRay2'
      ? cap(dofWords(input.totalDofM))
      : `${cap(focalWords(input.focal))}, ${dofWords(input.totalDofM)}`;
  const lighting = stripPeriod(input.lighting.trim());
  const style = stripPeriod(input.style.trim());

  if (model === 'sora2') {
    const lines = [
      `${cap(subjectScene)}.`,
      '',
      `Cinematography: ${SHOT_SIZE_WORDS[input.shotSize]}, ${ANGLE_WORDS[input.angle]}, ${focalWords(input.focal)}, ${dofWords(input.totalDofM)}.`,
      `Camera motion: ${movement}.`,
    ];
    if (lighting) lines.push(`Lighting: ${lighting}.`);
    if (style) lines.push(`Mood: ${style}.`);
    return { prompt: lines.join('\n') };
  }

  const sentences = [`${sizeAngle}: ${subjectScene}.`, `${movement}.`, `${lens}.`];
  if (lighting) sentences.push(`${cap(lighting)}.`);
  if (style) sentences.push(`${cap(style)}.`);
  const prompt = sentences.join(' ');

  if (model === 'kling2x' || model === 'veo3') {
    return { prompt, negativePrompt: NEGATIVE_PROMPT };
  }
  return { prompt };
}

export const TARGET_MODELS: Array<{ id: TargetModel; name: string }> = [
  { id: 'generic', name: 'Generic' },
  { id: 'veo3', name: 'Veo 3' },
  { id: 'runwayGen4', name: 'Runway Gen-4' },
  { id: 'kling2x', name: 'Kling 2.x' },
  { id: 'lumaRay2', name: 'Luma Ray2' },
  { id: 'sora2', name: 'Sora 2' },
];
