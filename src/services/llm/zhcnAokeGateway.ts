const ZHCN_AOKE_HOST = 'ai.zhcn-vip-aoke.com';
const ZHCN_AOKE_VIP_HOST = 'aii.zhcn-vip-aoke.com';
export const ZHCN_AOKE_PROXY_PREFIX = '/__zhcn-aoke';
export const ZHCN_AOKE_VIP_PROXY_PREFIX = '/__zhcn-aoke-vip';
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
  const hostname = parseHttpUrl(value)?.hostname.toLowerCase();
  return hostname === ZHCN_AOKE_HOST || hostname === ZHCN_AOKE_VIP_HOST;
}

export function zhcnAokeProxyPrefixForUrl(value: string) {
  const hostname = parseHttpUrl(value)?.hostname.toLowerCase();
  if (hostname === ZHCN_AOKE_HOST) return ZHCN_AOKE_PROXY_PREFIX;
  if (hostname === ZHCN_AOKE_VIP_HOST) return ZHCN_AOKE_VIP_PROXY_PREFIX;
  return undefined;
}

export function resolveZhcnAokeProxyUrl(value: string) {
  if (!isLocalBrowserOrigin()) {
    return value;
  }

  const url = parseHttpUrl(value);
  const proxyPrefix = zhcnAokeProxyPrefixForUrl(value);
  if (!url || !proxyPrefix) {
    return value;
  }

  const pathname = url.pathname === '/' ? '' : url.pathname;
  return `${proxyPrefix}${pathname}${url.search}`;
}

export function normalizeZhcnAokeImageModelForRequest(baseUrl: string, model?: string) {
  const cleanModel = (model ?? '').trim().toLowerCase();
  if (!isZhcnAokeGatewayUrl(baseUrl) || !ZHCN_AOKE_GPT_IMAGE_ALIASES.has(cleanModel)) {
    return undefined;
  }

  return ZHCN_AOKE_GPT_IMAGE_MODEL;
}
