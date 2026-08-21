import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { BusinessRuleError } from './businessError.js';

function ipv4Number(address: string) {
  return address.split('.').reduce((value, part) => (value << 8) + Number(part), 0) >>> 0;
}

function ipv4InCidr(address: string, network: string, prefix: number) {
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  return (ipv4Number(address) & mask) === (ipv4Number(network) & mask);
}

export function isForbiddenNetworkAddress(address: string) {
  const normalized = address.toLowerCase().split('%')[0];
  if (isIP(normalized) === 4) {
    return [
      ['0.0.0.0', 8],
      ['10.0.0.0', 8],
      ['100.64.0.0', 10],
      ['127.0.0.0', 8],
      ['169.254.0.0', 16],
      ['172.16.0.0', 12],
      ['192.0.0.0', 24],
      ['192.0.2.0', 24],
      ['192.168.0.0', 16],
      ['198.18.0.0', 15],
      ['198.51.100.0', 24],
      ['203.0.113.0', 24],
      ['224.0.0.0', 4],
      ['240.0.0.0', 4],
    ].some(([network, prefix]) => ipv4InCidr(normalized, String(network), Number(prefix)));
  }
  if (isIP(normalized) === 6) {
    return normalized === '::' || normalized === '::1'
      || normalized.startsWith('fc') || normalized.startsWith('fd')
      || /^fe[89ab]/.test(normalized)
      || normalized.startsWith('ff')
      || normalized.startsWith('2001:db8:')
      || normalized.startsWith('::ffff:127.')
      || normalized.startsWith('::ffff:10.')
      || normalized.startsWith('::ffff:192.168.');
  }
  return true;
}

export async function assertSafeProviderUrl(value: string, allowLocalDevelopment = process.env.NODE_ENV !== 'production') {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new BusinessRuleError('服务地址不是有效的 URL。');
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new BusinessRuleError('服务地址不能包含账号、密码、查询参数或片段。');
  }
  const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  const localHostname = hostname === 'localhost' || hostname.endsWith('.localhost')
    || hostname === '127.0.0.1' || hostname === '::1';
  if (url.protocol !== 'https:' && !(allowLocalDevelopment && url.protocol === 'http:' && localHostname)) {
    throw new BusinessRuleError('生产中转地址必须使用 HTTPS。');
  }
  if (hostname === 'metadata.google.internal' || hostname.endsWith('.internal') || hostname.endsWith('.local')) {
    throw new BusinessRuleError('中转地址不能指向内部网络。');
  }
  if (allowLocalDevelopment && localHostname) return url;
  const addresses = isIP(hostname)
    ? [{ address: hostname }]
    : await lookup(hostname, { all: true, verbatim: true }).catch(() => {
        throw new BusinessRuleError('无法解析中转服务域名。');
      });
  if (!addresses.length || addresses.some((entry) => isForbiddenNetworkAddress(entry.address))) {
    throw new BusinessRuleError('中转地址解析到了不允许访问的内部或保留网络。');
  }
  return url;
}

export async function assertSafeRemoteAssetUrl(value: string, allowLocalDevelopment = process.env.NODE_ENV !== 'production') {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new BusinessRuleError('图片地址不是有效的 URL。');
  }
  if (url.username || url.password || url.hash) {
    throw new BusinessRuleError('图片地址不能包含账号、密码或片段。');
  }
  const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  const localHostname = hostname === 'localhost' || hostname.endsWith('.localhost')
    || hostname === '127.0.0.1' || hostname === '::1';
  if (url.protocol !== 'https:' && !(allowLocalDevelopment && url.protocol === 'http:' && localHostname)) {
    throw new BusinessRuleError('远程图片地址必须使用 HTTPS。');
  }
  if (hostname === 'metadata.google.internal' || hostname.endsWith('.internal') || hostname.endsWith('.local')) {
    throw new BusinessRuleError('图片地址不能指向内部网络。');
  }
  if (allowLocalDevelopment && localHostname) return url;
  const addresses = isIP(hostname)
    ? [{ address: hostname }]
    : await lookup(hostname, { all: true, verbatim: true }).catch(() => {
        throw new BusinessRuleError('无法解析远程图片域名。');
      });
  if (!addresses.length || addresses.some((entry) => isForbiddenNetworkAddress(entry.address))) {
    throw new BusinessRuleError('图片地址解析到了不允许访问的内部或保留网络。');
  }
  return url;
}
