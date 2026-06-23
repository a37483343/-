import type { VideoGenerationAspectRatio, VideoGenerationResolution, VideoReferenceMode } from '../types';

export const SEEDANCE_VIDEO_DURATION_MIN_SECONDS = 4;
export const SEEDANCE_VIDEO_DURATION_MAX_SECONDS = 15;
export const SEEDANCE_VIDEO_DEFAULT_DURATION_SECONDS = 5;

export const SEEDANCE_VIDEO_ASPECT_RATIOS: readonly VideoGenerationAspectRatio[] = [
  'adaptive',
  '16:9',
  '9:16',
  '1:1',
  '4:3',
  '3:4',
  '21:9',
];

export const SEEDANCE_VIDEO_RESOLUTIONS: readonly VideoGenerationResolution[] = [
  '480p',
  '720p',
  '1080p',
];

export const SEEDANCE_VIDEO_REFERENCE_MODES: readonly VideoReferenceMode[] = [
  'text',
  'first-last',
  'omni-reference',
];

export const SEEDANCE_VIDEO_REFERENCE_LIMITS = {
  images: 9,
  videos: 3,
  audios: 3,
  total: 12,
} as const;

export function normalizeSeedanceDurationSeconds(value: unknown) {
  const number = Number(value);
  if (!Number.isFinite(number)) {
    return SEEDANCE_VIDEO_DEFAULT_DURATION_SECONDS;
  }
  return Math.max(
    SEEDANCE_VIDEO_DURATION_MIN_SECONDS,
    Math.min(SEEDANCE_VIDEO_DURATION_MAX_SECONDS, Math.round(number)),
  );
}

export function normalizeSeedanceVideoAspectRatio(value: unknown): VideoGenerationAspectRatio {
  return SEEDANCE_VIDEO_ASPECT_RATIOS.includes(value as VideoGenerationAspectRatio)
    ? value as VideoGenerationAspectRatio
    : '16:9';
}

export function normalizeSeedanceVideoReferenceMode(value: unknown): VideoReferenceMode {
  if (value === 'reference-images') {
    return 'omni-reference';
  }
  if (value === 'auto') {
    return 'text';
  }
  return SEEDANCE_VIDEO_REFERENCE_MODES.includes(value as VideoReferenceMode)
    ? value as VideoReferenceMode
    : 'text';
}
