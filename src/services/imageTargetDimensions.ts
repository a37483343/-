import type { ImageProviderConfig } from '../types';
import { resolveImageProviderRequest } from './imageResolutionProfiles';
import type { GenerateImageInput } from './llm/types';

type ImageTargetInput = Pick<
  GenerateImageInput,
  'model' | 'aspectRatio' | 'imageSize' | 'targetDimensions'
>;

export function resolveImageProviderTargetDimensions(
  provider: Pick<ImageProviderConfig, 'type' | 'resolutionProfileId' | 'resolutionCapabilities'> | undefined,
  input: ImageTargetInput,
) {
  const providerRequest = resolveImageProviderRequest(provider ?? {}, input);
  if (providerRequest.targetDimensions) {
    return providerRequest.targetDimensions;
  }
  // Adaptive providers intentionally do not expose a universal pixel target.
  // Keep explicit user dimensions, but let the selected model/relay choose
  // its native dimensions for aspect-ratio and quality-tier requests.
  return input.targetDimensions;
}
