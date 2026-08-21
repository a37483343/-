export type ProviderRuntimeScope = 'canvas' | 'operations';

type ScopedProvider = { id: string };
const runtimeScopeCache = new WeakMap<
  ScopedProvider[],
  Partial<Record<ProviderRuntimeScope, ScopedProvider[]>>
>();

export function isPlatformManagedProviderId(providerId: string) {
  return providerId.startsWith('platform-managed-');
}

export function providersForRuntimeScope<T extends { id: string }>(
  providers: T[],
  scope: ProviderRuntimeScope,
) {
  const cached = runtimeScopeCache.get(providers)?.[scope] as T[] | undefined;
  if (cached) return cached;
  const scoped = providers.filter((provider) => (
    scope === 'operations'
      ? isPlatformManagedProviderId(provider.id)
      : !isPlatformManagedProviderId(provider.id)
  ));
  const existing = runtimeScopeCache.get(providers) ?? {};
  existing[scope] = scoped;
  runtimeScopeCache.set(providers, existing);
  return scoped;
}
