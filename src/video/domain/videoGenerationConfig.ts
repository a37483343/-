import type {
  CanvasGenerationConfig,
  VideoGenerationConfigV2,
  VideoGenerationOperation,
  VideoModelFamily,
  VideoReferenceMode,
} from '../../types';
import {
  getVideoModelFamilyDefinition,
  getVideoModelVariantDefinition,
  inferVideoModelFamily,
  videoCapabilitiesForOperation,
} from '../models/videoModelRegistry';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function finiteNumber(value: unknown, fallback: number) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function nearestAllowedDuration(value: number, allowed: readonly number[]) {
  return allowed.reduce((nearest, candidate) => (
    Math.abs(candidate - value) < Math.abs(nearest - value) ? candidate : nearest
  ), allowed[0]);
}

function normalizeDuration(
  value: unknown,
  min: number,
  max: number,
  step: number,
  values?: readonly number[],
) {
  const clamped = Math.max(min, Math.min(max, finiteNumber(value, min)));
  if (values?.length) return nearestAllowedDuration(clamped, values);
  return Math.round((clamped - min) / step) * step + min;
}

export function videoOperationFromLegacyReferenceMode(
  referenceMode?: VideoReferenceMode,
): VideoGenerationOperation {
  if (referenceMode === 'first-last') return 'first-last-frame';
  if (referenceMode === 'omni-reference') return 'reference-to-video';
  return 'text-to-video';
}

export function legacyReferenceModeFromVideoOperation(
  operation: VideoGenerationOperation,
): VideoReferenceMode {
  if (operation === 'first-last-frame') return 'first-last';
  if (
    operation === 'image-to-video' ||
    operation === 'reference-to-video' ||
    operation === 'motion-control'
  ) return 'omni-reference';
  return 'text';
}

function clampNumber(value: unknown, fallback: number, min: number, max: number) {
  const number = finiteNumber(value, fallback);
  return Math.max(min, Math.min(max, number));
}

function operationModelOptions(
  operation: VideoGenerationOperation,
  source?: VideoGenerationConfigV2['modelOptions'],
): VideoGenerationConfigV2['modelOptions'] {
  const options = { ...source };
  if (operation !== 'motion-control') delete options.character_orientation;
  if (operation !== 'lip-sync') {
    delete options.face_index;
    delete options.sound_start_time;
    delete options.sound_end_time;
    delete options.sound_insert_time;
    delete options.sound_volume;
    delete options.original_audio_volume;
  }
  if (operation === 'motion-control') {
    options.character_orientation = options.character_orientation === 'image' ? 'image' : 'video';
  }
  if (operation === 'lip-sync') {
    const soundStartTime = Math.round(clampNumber(options.sound_start_time, 0, 0, 58_000));
    const soundEndTime = Math.round(clampNumber(options.sound_end_time, 3_000, soundStartTime + 2_000, 60_000));
    options.face_index = Math.round(clampNumber(options.face_index, 0, 0, 99));
    options.sound_start_time = soundStartTime;
    options.sound_end_time = soundEndTime;
    options.sound_insert_time = Math.round(clampNumber(
      options.sound_insert_time,
      0,
      0,
      60_000 - (soundEndTime - soundStartTime),
    ));
    options.sound_volume = clampNumber(options.sound_volume, 1, 0, 2);
    options.original_audio_volume = clampNumber(options.original_audio_volume, 1, 0, 2);
  }
  return Object.keys(options).length ? options : undefined;
}

export function createDefaultVideoGenerationConfigV2(
  family: VideoModelFamily = 'seedance2',
  variantId?: string,
): VideoGenerationConfigV2 {
  const familyDefinition = getVideoModelFamilyDefinition(family);
  if (!familyDefinition) {
    throw new Error(`Unsupported video model family: ${family}`);
  }
  const variant = getVideoModelVariantDefinition(family, variantId ?? familyDefinition.defaultVariant);
  if (!variant) {
    throw new Error(`Video model family has no registered variants: ${family}`);
  }
  const capabilities = videoCapabilitiesForOperation(variant, variant.defaultOperation);
  return {
    version: 2,
    family,
    variant: variant.id,
    operation: variant.defaultOperation,
    durationSeconds: capabilities.durations.default ?? capabilities.durations.values?.[0] ?? capabilities.durations.min,
    aspectRatio: capabilities.aspectRatios[0],
    resolution: capabilities.resolutions[0],
    generateAudio: Boolean(capabilities.features.generatedAudio),
    watermark: false,
    enhancePrompt: Boolean(capabilities.features.promptEnhancement),
    cameraFixed: false,
    webSearch: false,
    qualityMode: variant.qualityModes?.[0],
  };
}

export function normalizeVideoGenerationConfigV2(
  value: unknown,
  legacyConfig?: Partial<CanvasGenerationConfig>,
): VideoGenerationConfigV2 | undefined {
  const source = isRecord(value) ? value : undefined;
  const requestedFamily = typeof source?.family === 'string'
    ? source.family as VideoModelFamily
    : undefined;
  const inferredFamily = inferVideoModelFamily(
    typeof source?.variant === 'string' ? source.variant : legacyConfig?.model,
  );
  const family = getVideoModelFamilyDefinition(requestedFamily ?? inferredFamily ?? 'seedance2')?.family;
  if (!family) return undefined;

  if (!source && !inferredFamily) {
    return undefined;
  }

  const familyDefinition = getVideoModelFamilyDefinition(family)!;
  const requestedVariant = typeof source?.variant === 'string'
    ? source.variant
    : legacyConfig?.model;
  const variant = getVideoModelVariantDefinition(family, requestedVariant ?? familyDefinition.defaultVariant);
  if (!variant) return undefined;

  const requestedOperation = typeof source?.operation === 'string'
    ? source.operation as VideoGenerationOperation
    : videoOperationFromLegacyReferenceMode(legacyConfig?.videoReferenceMode);
  const operation = variant.operations.includes(requestedOperation)
    ? requestedOperation
    : variant.defaultOperation;
  const capabilities = videoCapabilitiesForOperation(variant, operation);
  const durationCapability = capabilities.durations;
  const requestedAspectRatio = typeof source?.aspectRatio === 'string'
    ? source.aspectRatio
    : legacyConfig?.videoAspectRatio ?? legacyConfig?.aspectRatio;
  const aspectRatio = capabilities.aspectRatios.length
    ? capabilities.aspectRatios.includes(requestedAspectRatio as never)
      ? requestedAspectRatio as VideoGenerationConfigV2['aspectRatio']
      : capabilities.aspectRatios[0]
    : variant.aspectRatios.includes(requestedAspectRatio as never)
      ? requestedAspectRatio as VideoGenerationConfigV2['aspectRatio']
      : variant.aspectRatios[0];
  const requestedResolution = typeof source?.resolution === 'string'
    ? source.resolution
    : legacyConfig?.videoResolution;
  const resolution = capabilities.resolutions.length
    ? capabilities.resolutions.includes(requestedResolution as never)
      ? requestedResolution as VideoGenerationConfigV2['resolution']
      : capabilities.resolutions[0]
    : variant.resolutions.includes(requestedResolution as never)
      ? requestedResolution as VideoGenerationConfigV2['resolution']
      : variant.resolutions[0];
  const qualityMode = typeof source?.qualityMode === 'string' && variant.qualityModes?.includes(source.qualityMode as never)
    ? source.qualityMode as VideoGenerationConfigV2['qualityMode']
    : variant.qualityModes?.[0];
  const modelOptions = isRecord(source?.modelOptions)
    ? Object.fromEntries(Object.entries(source.modelOptions).filter(([, optionValue]) => (
      optionValue === undefined ||
      typeof optionValue === 'boolean' ||
      typeof optionValue === 'number' ||
      typeof optionValue === 'string' ||
      (Array.isArray(optionValue) && optionValue.every((item) => typeof item === 'string'))
    ))) as VideoGenerationConfigV2['modelOptions']
    : undefined;
  const normalizedDurationSeconds = normalizeDuration(
    source?.durationSeconds ?? legacyConfig?.videoDurationSeconds ?? durationCapability.default,
    durationCapability.min,
    durationCapability.max,
    durationCapability.step,
    durationCapability.values,
  );
  const durationSeconds = family === 'veo3' && resolution === '1080p'
    ? 8
    : normalizedDurationSeconds;

  return {
    version: 2,
    family,
    variant: variant.id,
    operation,
    durationSeconds,
    aspectRatio,
    resolution,
    generateAudio: capabilities.features.generatedAudio
      ? Boolean(source?.generateAudio ?? legacyConfig?.videoGenerateAudio ?? true)
      : false,
    watermark: capabilities.features.watermark
      ? Boolean(source?.watermark ?? legacyConfig?.videoWatermark ?? false)
      : false,
    seed: capabilities.features.seed && Number.isFinite(Number(source?.seed))
      ? Math.round(Number(source?.seed))
      : undefined,
    negativePrompt: capabilities.features.negativePrompt && typeof source?.negativePrompt === 'string'
      ? source.negativePrompt
      : undefined,
    enhancePrompt: capabilities.features.promptEnhancement
      ? Boolean(source?.enhancePrompt ?? legacyConfig?.videoEnhancePrompt ?? true)
      : false,
    cameraFixed: capabilities.features.cameraFixed
      ? Boolean(source?.cameraFixed ?? legacyConfig?.videoCameraFixed ?? false)
      : false,
    webSearch: capabilities.features.webSearch ? Boolean(source?.webSearch) : false,
    qualityMode,
    modelOptions: operationModelOptions(operation, modelOptions),
  };
}
