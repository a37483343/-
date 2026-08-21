const GEEKNOW_API_HOST = 'td.geeknow.top';

export const GEEKNOW_API_PROXY_PREFIX = '/__geeknow-api';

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

export function isGeeknowApiUrl(value: string) {
  return parseHttpUrl(value)?.hostname.toLowerCase() === GEEKNOW_API_HOST;
}

export function resolveGeeknowApiProxyUrl(value: string) {
  if (!isLocalBrowserOrigin()) {
    return value;
  }

  const url = parseHttpUrl(value);
  if (!url || url.hostname.toLowerCase() !== GEEKNOW_API_HOST) {
    return value;
  }

  const pathname = url.pathname === '/' ? '' : url.pathname;
  return `${GEEKNOW_API_PROXY_PREFIX}${pathname}${url.search}`;
}
