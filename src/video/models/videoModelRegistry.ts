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
  nativeAudio?: boolean;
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
  contextInterpretation?: boolean;
  originalAudio?: boolean;
  presetVoices?: boolean;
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
  availability?: 'available' | 'pending';
  availabilityNote?: string;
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
const MINIMAX_H3_ASPECT_RATIOS = [
  '16:9',
  '9:16',
  '1:1',
  '4:3',
  '3:4',
  '21:9',
  'adaptive',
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
    label: '即梦 Seedance',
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
        resolutions: ['480p', '720p', '1080p'],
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
        id: 'seedance-2.5-api-pending',
        label: 'Seedance 2.5（API 待开放）',
        modelIds: ['seedance-2.5-api-pending'],
        transports: ['ark-content-generation', 'seedance-relay'],
        operations: ['text-to-video', 'image-to-video', 'first-last-frame', 'reference-to-video'],
        defaultOperation: 'text-to-video',
        durations: { min: 4, max: 15, step: 1, default: 5 },
        aspectRatios: SEEDANCE_ASPECT_RATIOS,
        resolutions: ['480p', '720p'],
        mediaLimits: { images: 9, videos: 3, audios: 3, total: 12 },
        features: { progress: true },
        availability: 'pending',
        availabilityNote: '火山方舟尚未公布可提交的 Seedance 2.5 Model ID；正式开放后在这里替换真实 ID 即可。',
      },
    ],
  },
  {
    family: 'minimax-h3',
    label: 'MiniMax H3',
    defaultVariant: 'MiniMax-H3',
    modelPatterns: [/^minimax[-_.]?h3$/i],
    variants: [
      {
        id: 'MiniMax-H3',
        label: 'MiniMax H3',
        modelIds: ['MiniMax-H3'],
        transports: ['minimax-h3-video'],
        operations: [
          'text-to-video',
          'image-to-video',
          'first-last-frame',
          'reference-to-video',
          'video-edit',
          'video-upscale',
        ],
        defaultOperation: 'text-to-video',
        durations: { min: 4, max: 15, step: 1, default: 5 },
        aspectRatios: MINIMAX_H3_ASPECT_RATIOS,
        resolutions: ['768p', '2k'],
        mediaLimits: { images: 9, videos: 3, audios: 3, total: 12 },
        features: {
          contextInterpretation: true,
          progress: true,
          costReporting: true,
        },
        operationOverrides: {
          'image-to-video': {
            aspectRatios: ['adaptive'],
            mediaLimits: { images: 1, videos: 0, audios: 0, total: 1 },
          },
          'first-last-frame': {
            aspectRatios: ['adaptive'],
            mediaLimits: { images: 2, videos: 0, audios: 0, total: 2 },
          },
          'video-edit': {
            mediaLimits: { images: 0, videos: 1, audios: 0, total: 1 },
          },
          'video-upscale': {
            durations: { min: 4, max: 15, step: 1, default: 5 },
            aspectRatios: [],
            resolutions: ['2k'],
            mediaLimits: { images: 0, videos: 1, audios: 0, total: 1 },
            features: { contextInterpretation: false },
            showDuration: false,
            showAspectRatio: false,
            showResolution: true,
          },
        },
        notes: [
          'Reference generation accepts up to 9 images, 3 videos, and 3 audio files, with 12 media files total.',
          '2K regeneration requires a succeeded MiniMax H3 768P source task owned by the same account.',
        ],
      },
    ],
  },
  {
    family: 'gemini-omni',
    label: 'Gemini Omni',
    defaultVariant: 'gemini-omni-flash-preview',
    modelPatterns: [/^gemini[-_.]?omni[-_.]?flash(?:[-_.]?preview)?$/i],
    variants: [
      {
        id: 'gemini-omni-flash-preview',
        label: 'Gemini Omni Flash Preview',
        modelIds: ['gemini-omni-flash-preview'],
        transports: ['google-interactions-video'],
        operations: ['text-to-video', 'image-to-video', 'reference-to-video', 'video-edit'],
        defaultOperation: 'text-to-video',
        durations: { min: 8, max: 8, step: 1, default: 8, values: [8] },
        aspectRatios: ['16:9', '9:16'],
        resolutions: ['720p'],
        mediaLimits: { images: 9, videos: 1, audios: 0, total: 9 },
        features: {
          nativeAudio: true,
          progress: true,
        },
        operationOverrides: {
          'text-to-video': {
            showDuration: false,
            showAspectRatio: true,
            showResolution: false,
          },
          'image-to-video': {
            mediaLimits: { images: 1, videos: 0, audios: 0, total: 1 },
            showDuration: false,
            showAspectRatio: true,
            showResolution: false,
          },
          'reference-to-video': {
            mediaLimits: { images: 9, videos: 0, audios: 0, total: 9 },
            showDuration: false,
            showAspectRatio: true,
            showResolution: false,
          },
          'video-edit': {
            mediaLimits: { images: 0, videos: 1, audios: 0, total: 1 },
            showDuration: false,
            showAspectRatio: true,
            showResolution: false,
          },
        },
        notes: [
          'Stateful edits reuse the previous interaction ID when the source was generated by this provider.',
          'Audio references, multi-video input, extension, interpolation, and negative prompts are not supported.',
        ],
      },
    ],
  },
  {
    family: 'kling',
    label: '可灵',
    defaultVariant: 'kling-o3',
    modelPatterns: [/^kling(?:-|_|\.)/i],
    variants: [
      {
        id: 'kling-o3',
        label: 'Kling O3',
        modelIds: ['kling-o3'],
        transports: ['kling-official-video'],
        operations: [
          'text-to-video',
          'image-to-video',
          'first-last-frame',
          'reference-to-video',
          'video-edit',
        ],
        defaultOperation: 'text-to-video',
        durations: { min: 3, max: 15, step: 1, default: 5 },
        aspectRatios: ['16:9', '9:16', '1:1'],
        resolutions: ['720p', '1080p', '4k'],
        mediaLimits: { images: 2, videos: 0, audios: 0, total: 2 },
        qualityModes: ['standard', 'pro'],
        features: {
          generatedAudio: true,
          watermark: true,
          multiShot: true,
          progress: true,
        },
        operationOverrides: {
          'image-to-video': {
            mediaLimits: { images: 1, videos: 0, audios: 0, total: 1 },
          },
          'first-last-frame': {
            mediaLimits: { images: 2, videos: 0, audios: 0, total: 2 },
          },
          'reference-to-video': {
            mediaLimits: { images: 4, videos: 1, audios: 0, total: 4 },
          },
          'video-edit': {
            mediaLimits: { images: 4, videos: 1, audios: 0, total: 5 },
            features: { originalAudio: true },
            showDuration: false,
          },
        },
        notes: [
          'Uses Kling API 2.0 Bearer API Key authentication.',
          'The product entry is intentionally restricted to Kling O3.',
        ],
      },
    ],
  },
  {
    family: 'grok',
    label: 'Grok',
    defaultVariant: 'grok-imagine-video-1.5',
    modelPatterns: [/^grok(?:-|_|\.)/i],
    variants: [
      {
        id: 'grok-imagine-video',
        label: 'Grok Imagine Video',
        modelIds: ['grok-imagine-video'],
        transports: ['xai-grpc-video', 'grok-relay-video'],
        operations: ['text-to-video', 'image-to-video', 'video-edit', 'video-extend'],
        defaultOperation: 'text-to-video',
        durations: { min: 1, max: 15, step: 1, default: 8, extensionMin: 2, extensionMax: 10 },
        aspectRatios: GROK_ASPECT_RATIOS,
        resolutions: ['480p', '720p'],
        mediaLimits: { images: 1, videos: 1, audios: 0, total: 1 },
        features: {
          nativeAudio: true,
          progress: true,
          moderationStatus: true,
          costReporting: true,
        },
        operationOverrides: {
          'text-to-video': {
            mediaLimits: { images: 0, videos: 0, audios: 0, total: 0 },
          },
          'image-to-video': {
            mediaLimits: { images: 1, videos: 0, audios: 0, total: 1 },
          },
          'video-edit': {
            mediaLimits: { images: 0, videos: 1, audios: 0, total: 1 },
            showDuration: false,
            showAspectRatio: false,
            showResolution: false,
          },
          'video-extend': {
            durations: { min: 2, max: 10, step: 1, default: 6 },
            mediaLimits: { images: 0, videos: 1, audios: 0, total: 1 },
            showAspectRatio: false,
            showResolution: false,
          },
        },
      },
      {
        id: 'grok-imagine-video-1.5',
        label: 'Grok Imagine Video 1.5',
        modelIds: ['grok-imagine-video-1.5'],
        transports: ['xai-grpc-video', 'grok-relay-video'],
        operations: [
          'text-to-video',
          'image-to-video',
          'reference-to-video',
        ],
        defaultOperation: 'text-to-video',
        durations: { min: 1, max: 15, step: 1, default: 8, extensionMin: 1, extensionMax: 10 },
        aspectRatios: GROK_ASPECT_RATIOS,
        resolutions: ['480p', '720p', '1080p'],
        mediaLimits: { images: 7, videos: 1, audios: 0, total: 7 },
        features: {
          nativeAudio: true,
          progress: true,
          moderationStatus: true,
          costReporting: true,
        },
        operationOverrides: {
          'text-to-video': {
            mediaLimits: { images: 0, videos: 0, audios: 0, total: 0 },
          },
          'image-to-video': {
            mediaLimits: { images: 1, videos: 0, audios: 0, total: 1 },
          },
          'reference-to-video': {
            resolutions: ['480p', '720p'],
            mediaLimits: { images: 7, videos: 0, audios: 0, total: 7 },
            features: { presetVoices: true },
          },
        },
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
