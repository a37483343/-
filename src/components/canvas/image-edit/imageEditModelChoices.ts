import type { ImageProviderConfig, ImageProviderModelRoute } from '../../../types';
import {
  canonicalImageModel,
  imageModelOptionsForProviders,
  imageProviderModelRoute,
} from '../nodes/shared/providerModelOptions';

export interface ImageEditModelChoice {
  key: string;
  providerId: string;
  model: string;
  label: string;
  modelIdLabel: string;
  ready: boolean;
}

export interface ImageEditProviderChoice {
  key: string;
  providerId: string;
  label: string;
  models: ImageEditModelChoice[];
}

export interface ImageEditModelSelection {
  provider?: ImageEditProviderChoice;
  model?: ImageEditModelChoice;
}

function prefixedManagedProviderLabel(
  provider: ImageProviderConfig,
  route?: ImageProviderModelRoute,
) {
  const routeName = route?.providerName?.trim();
  if (!routeName) return provider.label;
  if (/^(管理员专属中转|平台共享中转|平台托管)/.test(routeName)) return routeName;

  if (route?.source === 'admin-personal') return `管理员专属中转 · ${routeName}`;
  if (route?.source === 'platform-shared') return `平台共享中转 · ${routeName}`;

  const providerPrefix = provider.label.split('·')[0]?.trim();
  if (/^(管理员专属中转|平台共享中转|平台托管)/.test(providerPrefix)) {
    return `${providerPrefix} · ${routeName}`;
  }
  return routeName;
}

function routeGroupKey(provider: ImageProviderConfig, route?: ImageProviderModelRoute) {
  const routeName = route?.providerName?.trim() || provider.label;
  return `${provider.id}::${route?.source ?? 'provider'}::${routeName}`;
}

export function imageEditProviderChoices(providers: ImageProviderConfig[]): ImageEditProviderChoice[] {
  const providerById = new Map(providers.map((provider) => [provider.id, provider]));
  const groups = new Map<string, ImageEditProviderChoice>();

  imageModelOptionsForProviders(providers).forEach((option) => {
    const provider = providerById.get(option.providerId);
    if (!provider) return;

    const route = imageProviderModelRoute(provider, option.model);
    const key = routeGroupKey(provider, route);
    const group = groups.get(key) ?? {
      key,
      providerId: provider.id,
      label: prefixedManagedProviderLabel(provider, route),
      models: [],
    };

    if (!group.models.some((model) => canonicalImageModel(model.model) === canonicalImageModel(option.model))) {
      group.models.push({
        key: option.key,
        providerId: option.providerId,
        model: option.model,
        label: option.shortLabel,
        modelIdLabel: option.modelIdLabel,
        ready: route?.ready !== false,
      });
    }
    groups.set(key, group);
  });

  return Array.from(groups.values());
}

export function imageEditModelSelection(
  choices: ImageEditProviderChoice[],
  selectedProviderId?: string,
  selectedModel?: string,
): ImageEditModelSelection {
  const canonicalSelectedModel = canonicalImageModel(selectedModel ?? '');
  const matchingProvider = choices.find((choice) => (
    choice.providerId === selectedProviderId &&
      choice.models.some((model) => canonicalImageModel(model.model) === canonicalSelectedModel)
  ));
  const provider = matchingProvider ??
    choices.find((choice) => choice.providerId === selectedProviderId) ??
    choices[0];
  const model = provider?.models.find((choice) => (
    canonicalImageModel(choice.model) === canonicalSelectedModel
  )) ?? provider?.models[0];

  return { provider, model };
}
