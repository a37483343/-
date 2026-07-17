import type { ProviderConfig } from '../../../../services/llm';
import type { ImageProviderConfig, VideoProviderConfig } from '../../../../types';

export type ApiPlatformCapability = 'text' | 'image' | 'video';

export interface ApiPlatformGroup {
  id: string;
  name: string;
  baseUrl: string;
  apiKey: string;
  text?: ProviderConfig;
  image?: ImageProviderConfig;
  video?: VideoProviderConfig;
}

function normalizeText(value?: string) {
  return (value ?? '').trim().toLowerCase();
}

function normalizeBaseUrl(value?: string) {
  return normalizeText(value).replace(/\/+$/, '');
}

function providerName(
  capability: ApiPlatformCapability,
  provider: ProviderConfig | ImageProviderConfig | VideoProviderConfig,
) {
  return capability === 'text'
    ? (provider as ProviderConfig).profileName
    : (provider as ImageProviderConfig | VideoProviderConfig).label;
}

function groupMatches(
  group: ApiPlatformGroup,
  capability: ApiPlatformCapability,
  provider: ProviderConfig | ImageProviderConfig | VideoProviderConfig,
) {
  if (group[capability]) {
    return false;
  }

  const providerBaseUrl = normalizeBaseUrl(provider.baseUrl);
  if (providerBaseUrl) {
    return normalizeBaseUrl(group.baseUrl) === providerBaseUrl;
  }

  return !normalizeBaseUrl(group.baseUrl) &&
    normalizeText(group.name) === normalizeText(providerName(capability, provider));
}

function appendProvider(
  groups: ApiPlatformGroup[],
  capability: ApiPlatformCapability,
  provider: ProviderConfig | ImageProviderConfig | VideoProviderConfig,
) {
  const group = groups.find((candidate) => groupMatches(candidate, capability, provider));
  if (group) {
    if (capability === 'text') group.text = provider as ProviderConfig;
    if (capability === 'image') group.image = provider as ImageProviderConfig;
    if (capability === 'video') group.video = provider as VideoProviderConfig;
    if (!group.apiKey && provider.apiKey) group.apiKey = provider.apiKey;
    return;
  }

  const nextGroup: ApiPlatformGroup = {
    id: `${capability}:${provider.id}`,
    name: providerName(capability, provider),
    baseUrl: provider.baseUrl,
    apiKey: provider.apiKey,
  };
  if (capability === 'text') nextGroup.text = provider as ProviderConfig;
  if (capability === 'image') nextGroup.image = provider as ImageProviderConfig;
  if (capability === 'video') nextGroup.video = provider as VideoProviderConfig;
  groups.push(nextGroup);
}

export function buildApiPlatformGroups(
  textProviders: ProviderConfig[],
  imageProviders: ImageProviderConfig[],
  videoProviders: VideoProviderConfig[],
) {
  const groups: ApiPlatformGroup[] = [];
  textProviders.forEach((provider) => appendProvider(groups, 'text', provider));
  imageProviders.forEach((provider) => appendProvider(groups, 'image', provider));
  videoProviders.forEach((provider) => appendProvider(groups, 'video', provider));
  return groups;
}

export function platformCapabilities(platform: ApiPlatformGroup): ApiPlatformCapability[] {
  return [
    platform.text ? 'text' : undefined,
    platform.image ? 'image' : undefined,
    platform.video ? 'video' : undefined,
  ].filter((capability): capability is ApiPlatformCapability => Boolean(capability));
}

export function groupApiPlatformsByCapability(platforms: ApiPlatformGroup[]) {
  return {
    text: platforms.filter((platform) => Boolean(platform.text)),
    image: platforms.filter((platform) => Boolean(platform.image)),
    video: platforms.filter((platform) => Boolean(platform.video)),
  } satisfies Record<ApiPlatformCapability, ApiPlatformGroup[]>;
}

export function platformContainsProvider(
  platform: ApiPlatformGroup,
  capability: ApiPlatformCapability,
  providerId: string,
) {
  return platform[capability]?.id === providerId;
}
