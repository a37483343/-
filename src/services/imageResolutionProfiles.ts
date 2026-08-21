import type {
  CanvasFixedAspectRatio,
  ImageProviderConfig,
  ImageProviderResolutionCapability,
  ImageResolutionProfileId,
} from '../types';
import type {
  GenerateImageInput,
  ImageGenerationRequestProtocol,
  ImageGenerationSize,
} from './llm';

export type ImageModelFamily =
  | 'image2'
  | 'nano-banana-2'
  | 'nano-banana-pro'
  | 'unknown';

export type ImageResolutionRequestMode =
  | 'auto'
  | 'omit'
  | 'pixel-size'
  | 'image-size'
  | 'quality-label'
  | 'model-variant'
  | 'provider-default';

export interface ImageResolutionDimensions {
  width: number;
  height: number;
}

type ImageResolutionTable = Partial<Record<
  CanvasFixedAspectRatio,
  Record<ImageGenerationSize, ImageResolutionDimensions>
>>;

export interface ImageResolutionProfileDefinition {
  id: ImageResolutionProfileId;
  label: string;
  requestMode: ImageResolutionRequestMode;
  protocol: ImageGenerationRequestProtocol;
  strictOutput: boolean;
  supportedSizes: readonly ImageGenerationSize[];
  dimensions?: ImageResolutionTable;
  /** Optional model-family overrides for providers whose models use different matrices. */
  modelDimensions?: Partial<Record<ImageModelFamily, ImageResolutionTable>>;
  /** Optional model-family transport/validation policies. */
  modelCapabilities?: Partial<Record<ImageModelFamily, ImageProviderResolutionCapability>>;
  modelVariants?: Partial<Record<ImageModelFamily, Partial<Record<ImageGenerationSize, string>>>>;
}

export interface ResolvedImageProviderRequest {
  profile: ImageResolutionProfileDefinition;
  modelFamily: ImageModelFamily;
  model: string;
  imageSize: ImageGenerationSize;
  targetDimensions?: ImageResolutionDimensions;
  requestSize?: string;
  requestSizeMode: 'auto' | 'omit' | 'explicit';
  requestSizeField?: 'size' | 'image_size' | 'resolution';
  requestProtocol: ImageGenerationRequestProtocol;
  strictOutputDimensions: boolean;
  ratioTolerance: number;
  error?: string;
}

const ALL_IMAGE_SIZES = ['1K', '2K', '4K'] as const satisfies readonly ImageGenerationSize[];

const RELAY_SIZE_TABLE: ImageResolutionTable = {
  '1:1': {
    '1K': { width: 1024, height: 1024 },
    '2K': { width: 2048, height: 2048 },
    '4K': { width: 4096, height: 4096 },
  },
  '5:4': {
    '1K': { width: 1280, height: 1024 },
    '2K': { width: 2560, height: 2048 },
    '4K': { width: 3840, height: 3072 },
  },
  '4:3': {
    '1K': { width: 1024, height: 768 },
    '2K': { width: 2048, height: 1536 },
    '4K': { width: 4096, height: 3072 },
  },
  '3:2': {
    '1K': { width: 1200, height: 800 },
    '2K': { width: 2400, height: 1600 },
    '4K': { width: 3600, height: 2400 },
  },
  '16:9': {
    '1K': { width: 1280, height: 720 },
    '2K': { width: 2048, height: 1152 },
    '4K': { width: 4096, height: 2304 },
  },
  '2:1': {
    '1K': { width: 1440, height: 720 },
    '2K': { width: 2880, height: 1440 },
    '4K': { width: 4096, height: 2048 },
  },
  '21:9': {
    '1K': { width: 1680, height: 720 },
    '2K': { width: 2520, height: 1080 },
    '4K': { width: 5040, height: 2160 },
  },
  '3:1': {
    '1K': { width: 1536, height: 512 },
    '2K': { width: 2304, height: 768 },
    '4K': { width: 3840, height: 1280 },
  },
  '4:5': {
    '1K': { width: 1024, height: 1280 },
    '2K': { width: 2048, height: 2560 },
    '4K': { width: 3072, height: 3840 },
  },
  '3:4': {
    '1K': { width: 768, height: 1024 },
    '2K': { width: 1536, height: 2048 },
    '4K': { width: 3072, height: 4096 },
  },
  '2:3': {
    '1K': { width: 800, height: 1200 },
    '2K': { width: 1600, height: 2400 },
    '4K': { width: 2400, height: 3600 },
  },
  '9:16': {
    '1K': { width: 720, height: 1280 },
    '2K': { width: 1152, height: 2048 },
    '4K': { width: 2304, height: 4096 },
  },
  '1:3': {
    '1K': { width: 512, height: 1536 },
    '2K': { width: 768, height: 2304 },
    '4K': { width: 1280, height: 3840 },
  },
  '4:1': {
    '1K': { width: 1728, height: 432 },
    '2K': { width: 2880, height: 720 },
    '4K': { width: 4096, height: 1024 },
  },
  '8:1': {
    '1K': { width: 1728, height: 216 },
    '2K': { width: 2880, height: 360 },
    '4K': { width: 4096, height: 512 },
  },
  '1:4': {
    '1K': { width: 432, height: 1728 },
    '2K': { width: 720, height: 2880 },
    '4K': { width: 1024, height: 4096 },
  },
  '1:8': {
    '1K': { width: 216, height: 1728 },
    '2K': { width: 360, height: 2880 },
    '4K': { width: 512, height: 4096 },
  },
};

// GPT Image 2 uses a different pixel contract from Nano Banana even when the
// requested aspect ratio and 1K/2K/4K tier are identical.
const GPT_IMAGE_2_SIZE_TABLE: ImageResolutionTable = {
  '1:1': {
    '1K': { width: 1024, height: 1024 },
    '2K': { width: 2048, height: 2048 },
    '4K': { width: 3840, height: 3840 },
  },
  '4:3': {
    '1K': { width: 1152, height: 896 },
    '2K': { width: 2048, height: 1536 },
    '4K': { width: 3840, height: 2880 },
  },
  '3:4': {
    '1K': { width: 896, height: 1152 },
    '2K': { width: 1536, height: 2048 },
    '4K': { width: 2880, height: 3840 },
  },
  '4:5': {
    '1K': { width: 1024, height: 1280 },
    '2K': { width: 2048, height: 2560 },
    '4K': { width: 3072, height: 3840 },
  },
  '5:4': {
    '1K': { width: 1280, height: 1024 },
    '2K': { width: 2560, height: 2048 },
    '4K': { width: 3840, height: 3072 },
  },
  '16:9': {
    '1K': { width: 1536, height: 864 },
    '2K': { width: 2048, height: 1152 },
    '4K': { width: 3840, height: 2160 },
  },
  '9:16': {
    '1K': { width: 864, height: 1536 },
    '2K': { width: 1152, height: 2048 },
    '4K': { width: 2160, height: 3840 },
  },
  '3:2': {
    '1K': { width: 1536, height: 1024 },
    '2K': { width: 2048, height: 1360 },
    '4K': { width: 3840, height: 2560 },
  },
  '2:3': {
    '1K': { width: 1024, height: 1536 },
    '2K': { width: 1360, height: 2048 },
    '4K': { width: 2560, height: 3840 },
  },
  '21:9': {
    '1K': { width: 1792, height: 768 },
    '2K': { width: 2048, height: 880 },
    '4K': { width: 3840, height: 1648 },
  },
  '1:4': {
    '1K': { width: 512, height: 2048 },
    '2K': { width: 1024, height: 4096 },
    '4K': { width: 2048, height: 8192 },
  },
  '4:1': {
    '1K': { width: 2048, height: 512 },
    '2K': { width: 4096, height: 1024 },
    '4K': { width: 8192, height: 2048 },
  },
  '1:8': {
    '1K': { width: 384, height: 3072 },
    '2K': { width: 768, height: 6144 },
    '4K': { width: 1536, height: 12288 },
  },
  '8:1': {
    '1K': { width: 3072, height: 384 },
    '2K': { width: 6144, height: 768 },
    '4K': { width: 12288, height: 1536 },
  },
};

const IMAGE_RESOLUTION_PROFILES: Record<ImageResolutionProfileId, ImageResolutionProfileDefinition> = {
  auto: {
    id: 'auto',
    label: '自动兼容',
    requestMode: 'auto',
    protocol: 'auto',
    strictOutput: false,
    supportedSizes: ALL_IMAGE_SIZES,
  },
  'relay-size-table-v1': {
    id: 'relay-size-table-v1',
    label: '中转自适应（推荐）',
    requestMode: 'auto',
    protocol: 'auto',
    strictOutput: false,
    supportedSizes: ALL_IMAGE_SIZES,
    // Keep the old table as a UI/reference hint only. It is no longer used
    // as a universal request or output contract.
    dimensions: RELAY_SIZE_TABLE,
    modelDimensions: {
      image2: GPT_IMAGE_2_SIZE_TABLE,
    },
    modelCapabilities: {
      image2: {
        protocol: 'openai-images',
        requestMode: 'auto',
        strictOutput: false,
        ratioTolerance: 0.01,
      },
      'nano-banana-2': {
        protocol: 'auto',
        requestMode: 'auto',
        strictOutput: false,
        ratioTolerance: 0.01,
      },
      'nano-banana-pro': {
        protocol: 'auto',
        requestMode: 'auto',
        strictOutput: false,
        ratioTolerance: 0.01,
      },
    },
  },
  'relay-size-table-strict-v1': {
    id: 'relay-size-table-strict-v1',
    label: '中转固定像素（严格）',
    requestMode: 'pixel-size',
    protocol: 'openai-images',
    strictOutput: true,
    supportedSizes: ALL_IMAGE_SIZES,
    dimensions: RELAY_SIZE_TABLE,
    modelDimensions: {
      image2: GPT_IMAGE_2_SIZE_TABLE,
    },
  },
};

export const IMAGE_RESOLUTION_PROFILE_OPTIONS = Object.values(IMAGE_RESOLUTION_PROFILES).map((profile) => ({
  value: profile.id,
  label: profile.label,
}));

function compactModelKey(model?: string) {
  return (model ?? '')
    .trim()
    .replace(/^models\//i, '')
    .replace(/\s*(?:\[[^\]]+\]|\([^)]*\)|（[^）]*）)\s*$/g, '')
    .toLowerCase()
    .replace(/[\s_.-]+/g, '');
}

export function inferImageModelFamily(model?: string): ImageModelFamily {
  const compact = compactModelKey(model);
  if (
    compact === 'image2' ||
    compact === 'gptimage2' ||
    compact === 'gptimage22k' ||
    compact === 'gptimage24k'
  ) {
    return 'image2';
  }
  if (
    compact === 'nanobanana2' ||
    compact === 'nanobanana' ||
    compact === 'gemini31flashimage' ||
    compact === 'gemini31flashimagepreview' ||
    compact === 'gemini25flashimage'
  ) {
    return 'nano-banana-2';
  }
  if (
    compact === 'nanobananapro' ||
    compact === 'gemini3proimage' ||
    compact === 'gemini3proimagepreview'
  ) {
    return 'nano-banana-pro';
  }
  return 'unknown';
}

export function imageResolutionProfile(
  profileId?: ImageResolutionProfileId | string,
): ImageResolutionProfileDefinition {
  return IMAGE_RESOLUTION_PROFILES[profileId as ImageResolutionProfileId] ?? IMAGE_RESOLUTION_PROFILES.auto;
}

export function imageResolutionProfileForProvider(provider?: Pick<ImageProviderConfig, 'resolutionProfileId'>) {
  return imageResolutionProfile(provider?.resolutionProfileId);
}

export function imageResolutionProfileAspectRatios(
  profile: ImageResolutionProfileDefinition,
  model?: string,
) {
  const modelFamily = inferImageModelFamily(model);
  const dimensions = profile.modelDimensions?.[modelFamily] ?? profile.dimensions;
  return Object.keys(dimensions ?? {}) as CanvasFixedAspectRatio[];
}

export function imageResolutionProfileSupportsAspectRatio(
  profile: ImageResolutionProfileDefinition,
  aspectRatio: NonNullable<GenerateImageInput['aspectRatio']>,
  model?: string,
) {
  const modelFamily = inferImageModelFamily(model);
  const dimensions = profile.modelDimensions?.[modelFamily] ?? profile.dimensions;
  return aspectRatio === 'auto' || profile.requestMode === 'auto' || Boolean(dimensions?.[aspectRatio]);
}

function dimensionSize(dimensions: ImageResolutionDimensions) {
  return `${dimensions.width}x${dimensions.height}`;
}

function providerCapabilityForModel(
  provider: Pick<ImageProviderConfig, 'resolutionCapabilities' | 'modelRoutes'>,
  profile: ImageResolutionProfileDefinition,
  model: string,
  modelFamily: ImageModelFamily,
) {
  const modelOverrides = provider.resolutionCapabilities?.models ?? {};
  const normalizedModel = compactModelKey(model);
  const modelOverride = Object.entries(modelOverrides).find(([key]) => compactModelKey(key) === normalizedModel)?.[1];
  const routedProtocol = Object.entries(provider.modelRoutes ?? {}).find(([key]) => compactModelKey(key) === normalizedModel)?.[1]
    ?.requestProtocol;
  return {
    ...profile.modelCapabilities?.[modelFamily],
    ...provider.resolutionCapabilities?.default,
    ...modelOverride,
    ...(routedProtocol ? { protocol: routedProtocol } : {}),
  };
}

function requestSizeModeFor(
  requestMode: ImageResolutionRequestMode,
  hasExplicitTarget: boolean,
): ResolvedImageProviderRequest['requestSizeMode'] {
  if (requestMode === 'omit') {
    return 'omit';
  }
  if (requestMode === 'pixel-size' || requestMode === 'image-size' || requestMode === 'quality-label' || hasExplicitTarget) {
    return 'explicit';
  }
  return 'auto';
}

export function resolveImageProviderRequest(
  provider: Pick<ImageProviderConfig, 'resolutionProfileId' | 'resolutionCapabilities' | 'modelRoutes'>,
  input: Pick<GenerateImageInput, 'model' | 'aspectRatio' | 'imageSize' | 'targetDimensions'>,
): ResolvedImageProviderRequest {
  const profile = imageResolutionProfileForProvider(provider);
  const imageSize = input.imageSize ?? '2K';
  const modelFamily = inferImageModelFamily(input.model);
  const model = profile.modelVariants?.[modelFamily]?.[imageSize] ?? input.model?.trim() ?? '';
  const capability = providerCapabilityForModel(provider, profile, model, modelFamily);
  const requestMode = capability.requestMode ?? profile.requestMode;
  const requestProtocol = capability.protocol ?? profile.protocol;
  const strictOutputDimensions = Boolean(capability.strictOutput ?? profile.strictOutput);
  const ratioTolerance = Math.max(0, Math.min(0.1, capability.ratioTolerance ?? (strictOutputDimensions ? 0 : 0.01)));
  const supportedAspectRatios = capability.supportedAspectRatios;
  if (input.aspectRatio && input.aspectRatio !== 'auto' && supportedAspectRatios?.length &&
    !supportedAspectRatios.includes(input.aspectRatio)) {
    return {
      profile,
      modelFamily,
      model,
      imageSize,
      requestSizeMode: requestSizeModeFor(requestMode, Boolean(input.targetDimensions)),
      requestProtocol,
      strictOutputDimensions,
      ratioTolerance,
      error: `当前模型/中转不支持 ${input.aspectRatio} 比例，请改用已配置的比例。`,
    };
  }

  const dimensions = profile.modelDimensions?.[modelFamily] ?? profile.dimensions;
  const tableTarget = requestMode === 'pixel-size' && input.aspectRatio && input.aspectRatio !== 'auto'
    ? dimensions?.[input.aspectRatio]?.[imageSize]
    : undefined;
  if (requestMode === 'pixel-size' && input.aspectRatio && input.aspectRatio !== 'auto' && !tableTarget) {
    return {
      profile,
      modelFamily,
      model,
      imageSize,
      requestSizeMode: 'explicit',
      requestProtocol,
      strictOutputDimensions: false,
      ratioTolerance,
      error: `分辨率配置“${profile.label}”不支持 ${input.aspectRatio} / ${imageSize}。`,
    };
  }

  const targetDimensions = tableTarget ?? input.targetDimensions;
  const requestSizeMode = requestSizeModeFor(requestMode, Boolean(input.targetDimensions || tableTarget));
  const requestSize = requestSizeMode === 'omit'
    ? undefined
    : requestSizeMode === 'explicit'
      ? requestMode === 'image-size' || requestMode === 'quality-label'
        ? imageSize
        : targetDimensions
          ? dimensionSize(targetDimensions)
          : undefined
      : 'auto';

  return {
    profile,
    modelFamily,
    model,
    imageSize,
    targetDimensions,
    requestSize,
    requestSizeMode,
    requestSizeField: capability.sizeField,
    requestProtocol,
    strictOutputDimensions,
    ratioTolerance,
  };
}
