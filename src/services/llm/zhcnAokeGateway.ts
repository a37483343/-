const ZHCN_AOKE_HOST = 'ai.zhcn-vip-aoke.com';
export const ZHCN_AOKE_PROXY_PREFIX = '/__zhcn-aoke';
const ZHCN_AOKE_GPT_IMAGE_MODEL = 'gpt-image-2';
const ZHCN_AOKE_GPT_IMAGE_ALIASES = new Set([
  ZHCN_AOKE_GPT_IMAGE_MODEL,
  'gpt-image-2-2k',
  'gpt-image-2-4k',
]);

function isLocalBrowserOrigin() {
  if (typeof window === 'undefined') {
    return false;
  }

  const hostname = window.location.hostname.toLowerCase();
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]' || hostname === '::1';
}

function parseHttpUrl(value: string) {
  const cleanValue = value.trim();
  if (!cleanValue) {
    return undefined;
  }

  try {
    return new URL(cleanValue.includes('://') ? cleanValue : `https://${cleanValue}`);
  } catch {
    return undefined;
  }
}

export function isZhcnAokeGatewayUrl(value: string) {
  return parseHttpUrl(value)?.hostname.toLowerCase() === ZHCN_AOKE_HOST;
}

export function resolveZhcnAokeProxyUrl(value: string) {
  if (!isLocalBrowserOrigin()) {
    return value;
  }

  const url = parseHttpUrl(value);
  if (url?.hostname.toLowerCase() !== ZHCN_AOKE_HOST) {
    return value;
  }

  const pathname = url.pathname === '/' ? '' : url.pathname;
  return `${ZHCN_AOKE_PROXY_PREFIX}${pathname}${url.search}`;
}

export function normalizeZhcnAokeImageModelForRequest(baseUrl: string, model?: string) {
  const cleanModel = (model ?? '').trim().toLowerCase();
  if (!isZhcnAokeGatewayUrl(baseUrl) || !ZHCN_AOKE_GPT_IMAGE_ALIASES.has(cleanModel)) {
    return undefined;
  }

  return ZHCN_AOKE_GPT_IMAGE_MODEL;
}
