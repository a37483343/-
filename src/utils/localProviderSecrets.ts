import { readStorage, writeStorage } from './storage';

const LOCAL_PROVIDER_SECRETS_KEY = 'dark-ai-local-provider-secrets-v1';
export const PLATFORM_MANAGED_API_KEY = 'managed-by-platform';

export type ProviderSecretScope = 'text' | 'image' | 'video';

interface LocalProviderSecrets {
  text: Record<string, string>;
  image: Record<string, string>;
  video: Record<string, string>;
  videoSecondary: Record<string, string>;
  videoUploadAccess: Record<string, string>;
  videoUploadSecret: Record<string, string>;
  videoUploadSession: Record<string, string>;
  runningHubCn: Record<string, string>;
  runningHubAi: Record<string, string>;
}

type ProviderWithSecret = {
  id: string;
  protocol?: string;
  runningHubSite?: 'cn' | 'ai';
  apiKey?: string;
  secretKey?: string;
  mediaUpload?: {
    accessKey?: string;
    secretKey?: string;
    sessionToken?: string;
  };
};

function emptySecrets(): LocalProviderSecrets {
  return {
    text: {},
    image: {},
    video: {},
    videoSecondary: {},
    videoUploadAccess: {},
    videoUploadSecret: {},
    videoUploadSession: {},
    runningHubCn: {},
    runningHubAi: {},
  };
}

function normalizeSecrets(value: Partial<LocalProviderSecrets> | undefined): LocalProviderSecrets {
  return {
    text: value?.text && typeof value.text === 'object' ? value.text : {},
    image: value?.image && typeof value.image === 'object' ? value.image : {},
    video: value?.video && typeof value.video === 'object' ? value.video : {},
    videoSecondary: value?.videoSecondary && typeof value.videoSecondary === 'object' ? value.videoSecondary : {},
    videoUploadAccess: value?.videoUploadAccess && typeof value.videoUploadAccess === 'object' ? value.videoUploadAccess : {},
    videoUploadSecret: value?.videoUploadSecret && typeof value.videoUploadSecret === 'object' ? value.videoUploadSecret : {},
    videoUploadSession: value?.videoUploadSession && typeof value.videoUploadSession === 'object' ? value.videoUploadSession : {},
    runningHubCn: value?.runningHubCn && typeof value.runningHubCn === 'object' ? value.runningHubCn : {},
    runningHubAi: value?.runningHubAi && typeof value.runningHubAi === 'object' ? value.runningHubAi : {},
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

export function getRunningHubKey(site: 'cn' | 'ai', providerId: string) {
  const secrets = readSecrets();
  return (site === 'ai' ? secrets.runningHubAi : secrets.runningHubCn)[providerId] ?? '';
}

export function setRunningHubKey(site: 'cn' | 'ai', providerId: string, apiKey?: string) {
  const secrets = readSecrets();
  const mapName = site === 'ai' ? 'runningHubAi' : 'runningHubCn';
  const cleanKey = apiKey ?? '';
  if (cleanKey.trim()) {
    secrets[mapName] = { ...secrets[mapName], [providerId]: cleanKey };
  } else {
    const { [providerId]: _removed, ...remaining } = secrets[mapName];
    secrets[mapName] = remaining;
  }
  writeSecrets(secrets);
}

export function setVideoProviderSecondarySecret(providerId: string, secretKey?: string) {
  const secrets = readSecrets();
  const cleanKey = secretKey ?? '';
  if (cleanKey.trim()) {
    secrets.videoSecondary = {
      ...secrets.videoSecondary,
      [providerId]: cleanKey,
    };
  } else {
    const { [providerId]: _removed, ...remaining } = secrets.videoSecondary;
    secrets.videoSecondary = remaining;
  }
  writeSecrets(secrets);
}

function setSecretMapValue(
  secrets: LocalProviderSecrets,
  mapName: 'videoUploadAccess' | 'videoUploadSecret' | 'videoUploadSession',
  providerId: string,
  value?: string,
) {
  const cleanValue = value ?? '';
  if (cleanValue.trim()) {
    secrets[mapName] = { ...secrets[mapName], [providerId]: cleanValue };
  } else {
    const { [providerId]: _removed, ...remaining } = secrets[mapName];
    secrets[mapName] = remaining;
  }
}

export function setVideoProviderUploadSecrets(
  providerId: string,
  mediaUpload?: ProviderWithSecret['mediaUpload'],
) {
  const secrets = readSecrets();
  setSecretMapValue(secrets, 'videoUploadAccess', providerId, mediaUpload?.accessKey);
  setSecretMapValue(secrets, 'videoUploadSecret', providerId, mediaUpload?.secretKey);
  setSecretMapValue(secrets, 'videoUploadSession', providerId, mediaUpload?.sessionToken);
  writeSecrets(secrets);
}

export function migrateProviderSecrets(scope: ProviderSecretScope, providers: ProviderWithSecret[]) {
  const secrets = readSecrets();
  let changed = false;
  providers.forEach((provider) => {
    if (!provider.id) {
      return;
    }
    const runningHubMap = provider.protocol === 'runninghub-ai-app'
      ? (provider.runningHubSite === 'ai' ? secrets.runningHubAi : secrets.runningHubCn)
      : undefined;
    if (!provider.apiKey?.trim() || (runningHubMap ? runningHubMap[provider.id]?.trim() : secrets[scope][provider.id]?.trim())) {
      // The primary secret may already be migrated while a Kling secondary secret is still pending.
    } else {
      if (runningHubMap) {
        const mapName = provider.runningHubSite === 'ai' ? 'runningHubAi' : 'runningHubCn';
        secrets[mapName] = { ...secrets[mapName], [provider.id]: provider.apiKey };
      } else {
        secrets[scope] = { ...secrets[scope], [provider.id]: provider.apiKey };
      }
      changed = true;
    }
    if (scope === 'video' && provider.secretKey?.trim() && !secrets.videoSecondary[provider.id]?.trim()) {
      secrets.videoSecondary = {
        ...secrets.videoSecondary,
        [provider.id]: provider.secretKey,
      };
      changed = true;
    }
    if (scope === 'video' && provider.mediaUpload) {
      const uploadSecrets = [
        ['videoUploadAccess', provider.mediaUpload.accessKey],
        ['videoUploadSecret', provider.mediaUpload.secretKey],
        ['videoUploadSession', provider.mediaUpload.sessionToken],
      ] as const;
      uploadSecrets.forEach(([mapName, value]) => {
        if (value?.trim() && !secrets[mapName][provider.id]?.trim()) {
          secrets[mapName] = { ...secrets[mapName], [provider.id]: value };
          changed = true;
        }
      });
    }
  });
  if (changed) {
    writeSecrets(secrets);
  }
}

export function applyProviderSecrets<T extends ProviderWithSecret>(
  scope: ProviderSecretScope,
  providers: T[],
): T[] {
  const allSecrets = readSecrets();
  const secrets = allSecrets[scope];
  return providers.map((provider) => ({
    ...provider,
    apiKey: provider.apiKey === PLATFORM_MANAGED_API_KEY
      ? PLATFORM_MANAGED_API_KEY
      : provider.protocol === 'runninghub-ai-app'
        ? (provider.runningHubSite === 'ai' ? allSecrets.runningHubAi : allSecrets.runningHubCn)[provider.id] ?? ''
        : secrets[provider.id] ?? '',
    ...(scope === 'video' ? { secretKey: allSecrets.videoSecondary[provider.id] ?? '' } : {}),
    ...(scope === 'video' && provider.mediaUpload ? {
      mediaUpload: {
        ...provider.mediaUpload,
        accessKey: allSecrets.videoUploadAccess[provider.id] ?? '',
        secretKey: allSecrets.videoUploadSecret[provider.id] ?? '',
        sessionToken: allSecrets.videoUploadSession[provider.id] ?? '',
      },
    } : {}),
  }));
}

export function stripProviderSecrets<T extends ProviderWithSecret>(providers: T[]): T[] {
  return providers.map((provider) => ({
    ...provider,
    apiKey: provider.apiKey === PLATFORM_MANAGED_API_KEY ? PLATFORM_MANAGED_API_KEY : '',
    ...('secretKey' in provider ? { secretKey: '' } : {}),
    ...(provider.mediaUpload ? {
      mediaUpload: {
        ...provider.mediaUpload,
        accessKey: '',
        secretKey: '',
        sessionToken: '',
      },
    } : {}),
  }));
}
