import { useApiStore } from '../store/apiStore';

export function getTextProviderRuntimeSnapshot() {
  const state = useApiStore.getState();
  return {
    textProviders: state.providers,
    activeTextProviderId: state.activeProviderId,
  };
}

export function getActiveTextProviderConfig() {
  const snapshot = getTextProviderRuntimeSnapshot();
  return snapshot.textProviders.find((provider) => provider.id === snapshot.activeTextProviderId) ?? snapshot.textProviders[0];
}
