import { useApiStore } from '../store/apiStore';
import { isPlatformManagedProviderId } from './providerScope';

export function getTextProviderRuntimeSnapshot() {
  const state = useApiStore.getState();
  const textProviders = state.providers.filter((provider) => !isPlatformManagedProviderId(provider.id));
  return {
    textProviders,
    activeTextProviderId: textProviders.some((provider) => provider.id === state.activeProviderId)
      ? state.activeProviderId
      : textProviders[0]?.id ?? '',
  };
}

export function getActiveTextProviderConfig() {
  const snapshot = getTextProviderRuntimeSnapshot();
  return snapshot.textProviders.find((provider) => provider.id === snapshot.activeTextProviderId) ?? snapshot.textProviders[0];
}
