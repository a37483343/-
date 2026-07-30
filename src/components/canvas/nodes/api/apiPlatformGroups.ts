import type { DiscoveredModel, ModelCapability, ProviderConfig } from '../../../../services/llm';
import type { ImageProviderConfig, VideoProviderConfig } from '../../../../types';
import { discoveredModelIdsForCapability } from '../../../../services/llm/modelDiscovery';
import { isSelectableVideoProvider } from '../../../../store/workflow/workflowVideoProviders';

export type ApiPlatformCapability = 'text' | 'image' | 'video';

export interface ApiPlatformCapabilityVerification {
  capability: ApiPlatformCapability;
  providerId: string;
  model: string;
  ok: boolean;
  modelMatched?: boolean;
  message: string;
}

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
  videoProviders.filter(isSelectableVideoProvider).forEach((provider) => appendProvider(groups, 'video', provider));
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

function discoveryCapability(capability: ApiPlatformCapability): ModelCapability {
  if (capability === 'text') return 'chat';
  return capability;
}

export function verifyPlatformCapabilities(
  platform: ApiPlatformGroup,
  models: DiscoveredModel[],
): ApiPlatformCapabilityVerification[] {
  return platformCapabilities(platform).map((capability) => {
    const provider = platform[capability];
    const discoveredIds = discoveredModelIdsForCapability(models, discoveryCapability(capability));
    const requestedModel = provider?.model.trim() || discoveredIds[0] || '';
    const matched = discoveredIds.some((id) => id.toLowerCase() === requestedModel.toLowerCase());
    return {
      capability,
      providerId: provider?.id ?? '',
      model: requestedModel,
      ok: true,
      modelMatched: matched,
      message: requestedModel && matched
        ? `连接与鉴权正常，当前模型已在目录中找到：${requestedModel}`
        : discoveredIds.length
          ? `连接与鉴权正常；目录未匹配到当前模型名或别名：${requestedModel || '未选择模型'}。已保留当前配置，可在模型列表中重新选择。`
          : '连接与鉴权正常；模型目录已返回，但暂未识别出该能力的模型，可继续手动配置。',
    };
  });
}
