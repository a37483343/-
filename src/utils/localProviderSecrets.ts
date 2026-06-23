import { readStorage, writeStorage } from './storage';

const LOCAL_PROVIDER_SECRETS_KEY = 'dark-ai-local-provider-secrets-v1';

export type ProviderSecretScope = 'text' | 'image' | 'video';

interface LocalProviderSecrets {
  text: Record<string, string>;
  image: Record<string, string>;
  video: Record<string, string>;
}

type ProviderWithSecret = {
  id: string;
  apiKey?: string;
};

function emptySecrets(): LocalProviderSecrets {
  return {
    text: {},
    image: {},
    video: {},
  };
}

function normalizeSecrets(value: Partial<LocalProviderSecrets> | undefined): LocalProviderSecrets {
  return {
    text: value?.text && typeof value.text === 'object' ? value.text : {},
    image: value?.image && typeof value.image === 'object' ? value.image : {},
    video: value?.video && typeof value.video === 'object' ? value.video : {},
  };
}

function readSecrets() {
  return normalizeSecrets(readStorage<Partial<LocalProviderSecrets>>(LOCAL_PROVIDER_SECRETS_KEY, emptySecrets()));
}

function writeSecrets(secrets: LocalProviderSecrets) {
  writeStorage(LOCAL_PROVIDER_SECRETS_KEY, secrets);
}

export function getProviderSecret(scope: ProviderSecretScope, providerId: string) {
  return readSecrets()[scope][providerId];
}

export function setProviderSecret(scope: ProviderSecretScope, providerId: string, apiKey?: string) {
  const secrets = readSecrets();
  const cleanKey = apiKey ?? '';
  if (cleanKey.trim()) {
    secrets[scope] = {
      ...secrets[scope],
      [providerId]: cleanKey,
    };
  } else {
    const { [providerId]: _removed, ...remaining } = secrets[scope];
    secrets[scope] = remaining;
  }
  writeSecrets(secrets);
}

export function removeProviderSecret(scope: ProviderSecretScope, providerId: string) {
  setProviderSecret(scope, providerId, '');
}

export function migrateProviderSecrets(scope: ProviderSecretScope, providers: ProviderWithSecret[]) {
  const secrets = readSecrets();
  let changed = false;
  providers.forEach((provider) => {
    if (!provider.id) {
      return;
    }
    if (!provider.apiKey?.trim() || secrets[scope][provider.id]?.trim()) {
      return;
    }
    secrets[scope] = {
      ...secrets[scope],
      [provider.id]: provider.apiKey,
    };
    changed = true;
  });
  if (changed) {
    writeSecrets(secrets);
  }
}

export function applyProviderSecrets<T extends ProviderWithSecret>(
  scope: ProviderSecretScope,
  providers: T[],
): T[] {
  const secrets = readSecrets()[scope];
  return providers.map((provider) => ({
    ...provider,
    apiKey: secrets[provider.id] ?? '',
  }));
}

export function stripProviderSecrets<T extends ProviderWithSecret>(providers: T[]): T[] {
  return providers.map((provider) => ({
    ...provider,
    apiKey: '',
  }));
}
