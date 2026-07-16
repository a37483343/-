import type { ProviderConfig } from '../services/llm';
import type { ImageProviderConfig, VideoProviderConfig } from '../types';

export type ProviderCapability = 'text' | 'image' | 'video';

export interface ProviderRuntimeSnapshot {
  textProviders: ProviderConfig[];
  activeTextProviderId: string;
  imageProviders: ImageProviderConfig[];
  activeImageProviderId: string;
  videoProviders: VideoProviderConfig[];
  activeVideoProviderId: string;
}

export interface ProviderCatalogEntry {
  id: string;
  capability: ProviderCapability;
  label: string;
  model: string;
  status: ProviderConfig['status'];
  active: boolean;
}

export function buildProviderCatalog(snapshot: ProviderRuntimeSnapshot): ProviderCatalogEntry[] {
  return [
    ...snapshot.textProviders.map((provider) => ({
      id: provider.id,
      capability: 'text' as const,
      label: provider.profileName,
      model: provider.model,
      status: provider.status ?? 'idle',
      active: provider.id === snapshot.activeTextProviderId,
    })),
    ...snapshot.imageProviders.map((provider) => ({
      id: provider.id,
      capability: 'image' as const,
      label: provider.label,
      model: provider.model,
      status: provider.status ?? 'idle',
      active: provider.id === snapshot.activeImageProviderId,
    })),
    ...snapshot.videoProviders.map((provider) => ({
      id: provider.id,
      capability: 'video' as const,
      label: provider.label,
      model: provider.model,
      status: provider.status ?? 'idle',
      active: provider.id === snapshot.activeVideoProviderId,
    })),
  ];
}

export function activeTextProvider(snapshot: ProviderRuntimeSnapshot) {
  return snapshot.textProviders.find((provider) => provider.id === snapshot.activeTextProviderId) ?? snapshot.textProviders[0];
}

export function activeImageProvider(snapshot: ProviderRuntimeSnapshot) {
  return snapshot.imageProviders.find((provider) => provider.id === snapshot.activeImageProviderId) ?? snapshot.imageProviders[0];
}

export function activeVideoProvider(snapshot: ProviderRuntimeSnapshot) {
  return snapshot.videoProviders.find((provider) => provider.id === snapshot.activeVideoProviderId) ?? snapshot.videoProviders[0];
}
