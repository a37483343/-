import type { VideoGenerationConfigV2 } from '../../types';
import {
  getVideoModelVariantDefinition,
  videoCapabilitiesForOperation,
} from '../models/videoModelRegistry';

export interface VideoInputCounts {
  images: number;
  videos: number;
  audios: number;
}

export interface VideoInputValidationResult {
  ok: boolean;
  errors: string[];
}

function mediaLimitError(label: string, count: number, limit?: number) {
  return limit !== undefined && count > limit
    ? `${label} input count ${count} exceeds the model limit of ${limit}.`
    : undefined;
}

export function validateVideoGenerationInputs(
  config: VideoGenerationConfigV2,
  counts: VideoInputCounts,
): VideoInputValidationResult {
  const variant = getVideoModelVariantDefinition(config.family, config.variant);
  if (!variant) {
    return { ok: false, errors: [`Unsupported video model variant: ${config.variant}`] };
  }
  const capabilities = videoCapabilitiesForOperation(variant, config.operation);
  const hasGrokPresetVoices = config.family === 'grok' &&
    config.operation === 'reference-to-video' &&
    Array.isArray(config.modelOptions?.preset_voice_ids) &&
    config.modelOptions.preset_voice_ids.some((voiceId) => String(voiceId).trim());
  const errors = [
    mediaLimitError('Image', counts.images, capabilities.mediaLimits.images),
    mediaLimitError('Video', counts.videos, capabilities.mediaLimits.videos),
    mediaLimitError('Audio', counts.audios, capabilities.mediaLimits.audios),
    mediaLimitError('Total media', counts.images + counts.videos + counts.audios, capabilities.mediaLimits.total),
  ].filter((error): error is string => Boolean(error));

  if (!variant.operations.includes(config.operation)) {
    errors.push(`${variant.label} does not support ${config.operation}.`);
  }
  if (config.operation === 'image-to-video' && counts.images < 1) {
    errors.push('Image-to-video requires at least one image input.');
  }
  if (config.operation === 'first-last-frame' && counts.images < 2) {
    errors.push('First/last-frame generation requires two image inputs.');
  }
  if (config.operation === 'reference-to-video' && counts.images + counts.videos + counts.audios < 1 && !hasGrokPresetVoices) {
    errors.push('Reference-to-video requires at least one media input.');
  }
  if (
    config.operation === 'reference-to-video' &&
    (config.family === 'veo3' || config.family === 'grok') &&
    counts.images < 1 &&
    !hasGrokPresetVoices
  ) {
    errors.push(`${config.family === 'veo3' ? 'VEO3' : 'Grok'} reference-to-video requires at least one reference image.`);
  }
  if (
    (config.operation === 'video-edit' || config.operation === 'video-extend' || config.operation === 'video-upscale') &&
    counts.videos < 1
  ) {
    const label = config.operation === 'video-edit'
      ? 'Video editing'
      : config.operation === 'video-extend'
        ? 'Video extension'
        : 'Video upscaling';
    errors.push(`${label} requires a source video.`);
  }
  if (config.operation === 'motion-control') {
    if (counts.images < 1) errors.push('Motion control requires one appearance reference image.');
    if (counts.videos < 1) errors.push('Motion control requires one motion reference video.');
  }
  if (config.operation === 'lip-sync') {
    if (counts.videos < 1) errors.push('Lip-sync requires a source video.');
    if (counts.audios < 1) errors.push('Lip-sync requires a source audio input.');
  }
  if (config.operation === 'video-effect' && counts.images + counts.videos < 1) {
    errors.push('Video effects require an image or video input.');
  }
  if (config.family === 'seedance2' && counts.audios > 0 && counts.images + counts.videos === 0) {
    errors.push('Seedance 2.0 does not support an audio-only media combination.');
  }
  if (variant.requiresImage && counts.images < 1) {
    errors.push(`${variant.label} requires an image input.`);
  }

  return { ok: errors.length === 0, errors };
}
