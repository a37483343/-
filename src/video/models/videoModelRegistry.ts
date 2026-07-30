import type {
  VideoGenerationAspectRatio,
  VideoGenerationConfigV2,
  VideoGenerationOperation,
  VideoGenerationResolution,
  VideoModelFamily,
  VideoProviderProtocol,
} from '../../types';

export interface VideoMediaLimits {
  images?: number;
  videos?: number;
  audios?: number;
  total?: number;
}

export interface VideoDurationCapability {
  min: number;
  max: number;
  step: number;
  default?: number;
  values?: readonly number[];
  extensionMin?: number;
  extensionMax?: number;
}

export interface VideoFeatureCapabilities {
  generatedAudio?: boolean;
  watermark?: boolean;
  negativePrompt?: boolean;
  personGeneration?: boolean;
  promptEnhancement?: boolean;
  seed?: boolean;
  cameraControl?: boolean;
  cameraFixed?: boolean;
  motionBrush?: boolean;
  multiShot?: boolean;
  autoDuration?: boolean;
  returnLastFrame?: boolean;
  taskPriority?: boolean;
  taskExpiration?: boolean;
  webSearch?: boolean;
  progress?: boolean;
  moderationStatus?: boolean;
  costReporting?: boolean;
  lipSync?: boolean;
  videoEffects?: boolean;
}

export interface VideoOperationCapabilityOverride {
  durations?: VideoDurationCapability;
  aspectRatios?: readonly VideoGenerationAspectRatio[];
  resolutions?: readonly VideoGenerationResolution[];
  mediaLimits?: VideoMediaLimits;
  features?: Partial<VideoFeatureCapabilities>;
  showDuration?: boolean;
  showAspectRatio?: boolean;
  showResolution?: boolean;
}

export interface VideoModelVariantDefinition {
  id: string;
  label: string;
  modelIds: readonly string[];
  transports: readonly VideoProviderProtocol[];
  operations: readonly VideoGenerationOperation[];
  defaultOperation: VideoGenerationOperation;
  durations: VideoDurationCapability;
  aspectRatios: readonly VideoGenerationAspectRatio[];
  resolutions: readonly VideoGenerationResolution[];
  mediaLimits: VideoMediaLimits;
  features: VideoFeatureCapabilities;
  operationOverrides?: Partial<Record<VideoGenerationOperation, VideoOperationCapabilityOverride>>;
  qualityModes?: readonly NonNullable<VideoGenerationConfigV2['qualityMode']>[];
  requiresImage?: boolean;
  notes?: readonly string[];
}

export interface VideoModelFamilyDefinition {
  family: VideoModelFamily;
  label: string;
  defaultVariant: string;
  modelPatterns: readonly RegExp[];
  variants: readonly VideoModelVariantDefinition[];
}

const VEO_ASPECT_RATIOS = ['16:9', '9:16'] as const satisfies readonly VideoGenerationAspectRatio[];
const VEO_RESOLUTIONS = ['720p', '1080p'] as const satisfies readonly VideoGenerationResolution[];
const SEEDANCE_ASPECT_RATIOS = [
  'adaptive',
  '16:9',
  '9:16',
  '1:1',
  '4:3',
  '3:4',
  '21:9',
] as const satisfies readonly VideoGenerationAspectRatio[];
const GROK_ASPECT_RATIOS = [
  '1:1',
  '16:9',
  '9:16',
  '4:3',
  '3:4',
  '3:2',
  '2:3',
] as const satisfies readonly VideoGenerationAspectRatio[];

export const VIDEO_MODEL_REGISTRY: readonly VideoModelFamilyDefinition[] = [
  {
    family: 'veo3',
    label: 'VEO3',
    defaultVariant: 'veo-3.1-generate-preview',
    modelPatterns: [/^veo-?3(?:\.|-|$)/i],
    variants: [
      {
        id: 'veo-3.1-generate-preview',
        label: 'VEO 3.1',
        modelIds: ['veo-3.1-generate-preview'],
        transports: ['google-genai-video'],
        operations: [
          'text-to-video',
          'image-to-video',
          'first-last-frame',
          'reference-to-video',
          'video-extend',
        ],
        defaultOperation: 'text-to-video',
        durations: { min: 4, max: 8, step: 2, default: 8, values: [4, 6, 8] },
        aspectRatios: VEO_ASPECT_RATIOS,
        resolutions: VEO_RESOLUTIONS,
        mediaLimits: { images: 3, videos: 1, audios: 0, total: 3 },
        features: {
          negativePrompt: true,
          personGeneration: true,
          progress: true,
        },
        operationOverrides: {
          'reference-to-video': {
            aspectRatios: ['16:9'],
            resolutions: ['720p'],
            mediaLimits: { images: 3, videos: 0, audios: 0, total: 3 },
          },
          'video-extend': {
            durations: { min: 7, max: 7, step: 1, default: 7, values: [7] },
            resolutions: ['720p'],
            mediaLimits: { images: 0, videos: 1, audios: 0, total: 1 },
            features: { negativePrompt: false, personGeneration: false },
          },
        },
        notes: ['Video editing and outpainting are enabled only for Vertex/model variants that advertise them.'],
      },
      {
        id: 'veo-3.1-fast-generate-preview',
        label: 'VEO 3.1 Fast',
        modelIds: ['veo-3.1-fast-generate-preview'],
        transports: ['google-genai-video'],
        operations: ['text-to-video', 'image-to-video', 'first-last-frame'],
        defaultOperation: 'text-to-video',
        durations: { min: 4, max: 8, step: 2, default: 8, values: [4, 6, 8] },
        aspectRatios: VEO_ASPECT_RATIOS,
        resolutions: VEO_RESOLUTIONS,
        mediaLimits: { images: 2, videos: 0, audios: 0, total: 2 },
        features: {
          negativePrompt: true,
          personGeneration: true,
          progress: true,
        },
      },
      {
        id: 'veo-3.1-lite-generate-preview',
        label: 'VEO 3.1 Lite',
        modelIds: ['veo-3.1-lite-generate-preview'],
        transports: ['google-genai-video'],
        operations: ['text-to-video', 'image-to-video', 'first-last-frame'],
        defaultOperation: 'text-to-video',
        durations: { min: 4, max: 8, step: 2, default: 8, values: [4, 6, 8] },
        aspectRatios: VEO_ASPECT_RATIOS,
        resolutions: VEO_RESOLUTIONS,
        mediaLimits: { images: 2, videos: 0, audios: 0, total: 2 },
        features: {
          negativePrompt: true,
          personGeneration: true,
          progress: true,
        },
      },
    ],
  },
  {
    family: 'seedance2',
    label: 'Seedance 2.0',
    defaultVariant: 'doubao-seedance-2-0-260128',
    modelPatterns: [/seedance[._-]?2(?:[._-]?0)?/i, /^doubao-seedance-2-0-/i],
    variants: [
      {
        id: 'doubao-seedance-2-0-260128',
        label: 'Seedance 2.0',
        modelIds: ['doubao-seedance-2-0-260128', 'seedance2.0'],
        transports: ['ark-content-generation', 'seedance-relay'],
        operations: [
          'text-to-video',
          'image-to-video',
          'first-last-frame',
          'reference-to-video',
          'video-edit',
          'video-extend',
        ],
        defaultOperation: 'text-to-video',
        durations: { min: 4, max: 15, step: 1, default: 5 },
        aspectRatios: SEEDANCE_ASPECT_RATIOS,
        resolutions: ['480p', '720p', '1080p', '4k'],
        mediaLimits: { images: 9, videos: 3, audios: 3, total: 12 },
        features: {
          generatedAudio: true,
          watermark: true,
          autoDuration: true,
          returnLastFrame: true,
          taskPriority: true,
          taskExpiration: true,
          webSearch: true,
          progress: true,
        },
        notes: [
          'Audio-only and text-plus-audio-only combinations are not supported.',
          '4K availability depends on the selected endpoint and account entitlement.',
        ],
      },
      {
        id: 'doubao-seedance-2-0-fast-260128',
        label: 'Seedance 2.0 Fast',
        modelIds: ['doubao-seedance-2-0-fast-260128', 'seedance2.0-fast'],
        transports: ['ark-content-generation', 'seedance-relay'],
        operations: [
          'text-to-video',
          'image-to-video',
          'first-last-frame',
          'reference-to-video',
          'video-edit',
          'video-extend',
        ],
        defaultOperation: 'text-to-video',
        durations: { min: 4, max: 15, step: 1, default: 5 },
        aspectRatios: SEEDANCE_ASPECT_RATIOS,
        resolutions: ['480p', '720p'],
        mediaLimits: { images: 9, videos: 3, audios: 3, total: 12 },
        features: {
          generatedAudio: true,
          watermark: true,
          autoDuration: true,
          returnLastFrame: true,
          taskPriority: true,
          taskExpiration: true,
          webSearch: true,
          progress: true,
        },
      },
      {
        id: 'doubao-seedance-2-0-mini-260615',
        label: 'Seedance 2.0 Mini',
        modelIds: ['doubao-seedance-2-0-mini-260615'],
        transports: ['ark-content-generation'],
        operations: ['text-to-video', 'image-to-video', 'first-last-frame', 'reference-to-video'],
        defaultOperation: 'text-to-video',
        durations: { min: 4, max: 15, step: 1, default: 5 },
        aspectRatios: SEEDANCE_ASPECT_RATIOS,
        resolutions: ['480p', '720p'],
        mediaLimits: { images: 9, videos: 3, audios: 3, total: 12 },
        features: {
          generatedAudio: true,
          watermark: true,
          autoDuration: true,
          returnLastFrame: true,
          taskPriority: true,
          taskExpiration: true,
          progress: true,
        },
      },
    ],
  },
  {
    family: 'kling',
    label: '可灵',
    defaultVariant: 'kling-3.0',
    modelPatterns: [/^kling(?:-|_|\.)/i],
    variants: [
      {
        id: 'kling-3.0',
        label: 'Kling 3.0',
        modelIds: ['kling-3.0'],
        transports: ['kling-official-video'],
        operations: [
          'text-to-video',
          'image-to-video',
          'first-last-frame',
          'motion-control',
          'lip-sync',
        ],
        defaultOperation: 'text-to-video',
        durations: { min: 3, max: 15, step: 1, default: 5 },
        aspectRatios: ['16:9', '9:16', '1:1'],
        resolutions: ['720p', '1080p', '4k'],
        mediaLimits: { images: 2, videos: 0, audios: 0, total: 2 },
        features: {
          generatedAudio: true,
          watermark: true,
          multiShot: true,
          progress: true,
        },
        operationOverrides: {
          'motion-control': {
            durations: { min: 3, max: 30, step: 1, default: 10 },
            aspectRatios: [],
            resolutions: ['720p', '1080p'],
            mediaLimits: { images: 1, videos: 1, audios: 0, total: 2 },
            features: {
              generatedAudio: true,
              multiShot: false,
            },
            showDuration: false,
            showAspectRatio: false,
            showResolution: true,
          },
          'lip-sync': {
            durations: { min: 2, max: 60, step: 1, default: 3 },
            aspectRatios: [],
            resolutions: [],
            mediaLimits: { images: 0, videos: 1, audios: 1, total: 2 },
            features: {
              generatedAudio: false,
              multiShot: false,
            },
            showDuration: false,
            showAspectRatio: false,
            showResolution: false,
          },
        },
        notes: ['Uses Kling API 2.0 Bearer API Key authentication.'],
      },
      {
        id: 'kling-3.0-turbo',
        label: 'Kling 3.0 Turbo',
        modelIds: ['kling-3.0-turbo'],
        transports: ['kling-official-video'],
        operations: ['text-to-video', 'image-to-video', 'first-last-frame'],
        defaultOperation: 'text-to-video',
        durations: { min: 3, max: 15, step: 1, default: 5 },
        aspectRatios: ['16:9', '9:16', '1:1'],
        resolutions: ['720p', '1080p', '4k'],
        mediaLimits: { images: 2, videos: 0, audios: 0, total: 2 },
        features: {
          generatedAudio: true,
          watermark: true,
          multiShot: true,
          progress: true,
        },
        notes: ['Uses Kling API 2.0 Bearer API Key authentication.'],
      },
      {
        id: 'kling-v2-1',
        label: 'Kling V2.1（旧 JWT）',
        modelIds: ['kling-v2-1'],
        transports: ['kling-official-video'],
        operations: [
          'text-to-video',
          'image-to-video',
          'first-last-frame',
        ],
        defaultOperation: 'text-to-video',
        durations: { min: 5, max: 10, step: 5, default: 5, values: [5, 10], extensionMin: 4, extensionMax: 5 },
        aspectRatios: ['16:9', '9:16', '1:1'],
        resolutions: [],
        mediaLimits: { images: 2, videos: 0, audios: 0, total: 2 },
        qualityModes: ['standard', 'pro'],
        features: {
          negativePrompt: true,
          cameraControl: true,
          progress: true,
        },
        notes: [
          'Resolution is derived from the official mode/model contract instead of a generic resolution field.',
          'Template effects and motion brush stay hidden until their official template-specific contracts are configured.',
        ],
      },
      {
        id: 'kling-v1-6',
        label: 'Kling V1.6 (兼容)',
        modelIds: ['kling-v1-6'],
        transports: ['kling-official-video'],
        operations: ['text-to-video', 'image-to-video', 'first-last-frame'],
        defaultOperation: 'text-to-video',
        durations: { min: 5, max: 10, step: 5, default: 5, values: [5, 10], extensionMin: 4, extensionMax: 5 },
        aspectRatios: ['16:9', '9:16', '1:1'],
        resolutions: [],
        mediaLimits: { images: 2, videos: 0, audios: 0, total: 2 },
        qualityModes: ['standard', 'pro'],
        features: {
          negativePrompt: true,
          cameraControl: true,
          progress: true,
        },
      },
    ],
  },
  {
    family: 'grok',
    label: 'Grok',
    defaultVariant: 'grok-imagine-video',
    modelPatterns: [/^grok(?:-|_|\.)/i],
    variants: [
      {
        id: 'grok-imagine-video',
        label: 'Grok Imagine Video',
        modelIds: ['grok-imagine-video'],
        transports: ['xai-grpc-video', 'grok-relay-video'],
        operations: [
          'text-to-video',
          'image-to-video',
          'reference-to-video',
          'video-edit',
          'video-extend',
        ],
        defaultOperation: 'text-to-video',
        durations: { min: 1, max: 15, step: 1, default: 8, extensionMin: 1, extensionMax: 10 },
        aspectRatios: GROK_ASPECT_RATIOS,
        resolutions: ['480p', '720p'],
        mediaLimits: { images: 7, videos: 1, audios: 0, total: 7 },
        features: {
          progress: true,
          moderationStatus: true,
          costReporting: true,
        },
      },
      {
        id: 'grok-imagine-video-1.5-preview',
        label: 'Grok Imagine Video 1.5 Preview（中转）',
        modelIds: ['grok-imagine-video-1.5-preview'],
        transports: ['grok-relay-video'],
        operations: ['image-to-video', 'reference-to-video'],
        defaultOperation: 'image-to-video',
        durations: { min: 1, max: 15, step: 1, default: 8 },
        aspectRatios: GROK_ASPECT_RATIOS,
        resolutions: ['480p', '720p'],
        mediaLimits: { images: 1, videos: 0, audios: 0, total: 1 },
        features: { progress: true },
        requiresImage: true,
        notes: ['This is a relay-specific contract and is not an official xAI model identifier.'],
      },
    ],
  },
];

export const SUPPORTED_VIDEO_MODEL_FAMILIES = VIDEO_MODEL_REGISTRY.map((definition) => definition.family);

export function getVideoModelFamilyDefinition(family: VideoModelFamily) {
  return VIDEO_MODEL_REGISTRY.find((definition) => definition.family === family);
}

export function getVideoModelVariantDefinition(family: VideoModelFamily, variant?: string) {
  const familyDefinition = getVideoModelFamilyDefinition(family);
  if (!familyDefinition) return undefined;
  const normalizedVariant = (variant ?? '').trim().toLowerCase();
  return familyDefinition.variants.find((candidate) => (
    candidate.id.toLowerCase() === normalizedVariant ||
    candidate.modelIds.some((modelId) => modelId.toLowerCase() === normalizedVariant)
  )) ?? familyDefinition.variants.find((candidate) => candidate.id === familyDefinition.defaultVariant);
}

export function inferVideoModelFamily(model?: string): VideoModelFamily | undefined {
  const normalizedModel = (model ?? '').trim();
  if (!normalizedModel) return undefined;
  return VIDEO_MODEL_REGISTRY.find((definition) => (
    definition.variants.some((variant) => variant.modelIds.some((modelId) => modelId.toLowerCase() === normalizedModel.toLowerCase())) ||
    definition.modelPatterns.some((pattern) => pattern.test(normalizedModel))
  ))?.family;
}

export function getVideoModelVariantByModel(model?: string) {
  const normalizedModel = (model ?? '').trim().toLowerCase();
  if (!normalizedModel) return undefined;
  for (const family of VIDEO_MODEL_REGISTRY) {
    const variant = family.variants.find((candidate) => (
      candidate.id.toLowerCase() === normalizedModel ||
      candidate.modelIds.some((modelId) => modelId.toLowerCase() === normalizedModel)
    ));
    if (variant) return variant;
  }
  return undefined;
}

export function videoDurationCapabilityForOperation(
  variant: VideoModelVariantDefinition,
  operation: VideoGenerationOperation,
): VideoDurationCapability {
  const overriddenDuration = variant.operationOverrides?.[operation]?.durations;
  if (overriddenDuration) return overriddenDuration;
  if (
    operation === 'video-extend' &&
    variant.durations.extensionMin !== undefined &&
    variant.durations.extensionMax !== undefined
  ) {
    return {
      min: variant.durations.extensionMin,
      max: variant.durations.extensionMax,
      step: 1,
      default: Math.max(
        variant.durations.extensionMin,
        Math.min(variant.durations.extensionMax, variant.durations.default ?? variant.durations.extensionMin),
      ),
    };
  }
  return variant.durations;
}

export function videoCapabilitiesForOperation(
  variant: VideoModelVariantDefinition,
  operation: VideoGenerationOperation,
) {
  const override = variant.operationOverrides?.[operation];
  return {
    durations: videoDurationCapabilityForOperation(variant, operation),
    aspectRatios: override?.aspectRatios ?? variant.aspectRatios,
    resolutions: override?.resolutions ?? variant.resolutions,
    mediaLimits: override?.mediaLimits ?? variant.mediaLimits,
    features: { ...variant.features, ...override?.features },
    showDuration: override?.showDuration ?? true,
    showAspectRatio: override?.showAspectRatio ?? true,
    showResolution: override?.showResolution ?? true,
  };
}
