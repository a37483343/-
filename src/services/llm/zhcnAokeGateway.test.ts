import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  isZhcnAokeGatewayUrl,
  resolveZhcnAokeProxyUrl,
  zhcnAokeProxyPrefixForUrl,
} from './zhcnAokeGateway';

describe('zhcnAokeGateway', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([
    'https://ai.zhcn-vip-aoke.com/v1',
    'https://aii.zhcn-vip-aoke.com/v1',
  ])('recognizes supported gateway host %s', (url) => {
    expect(isZhcnAokeGatewayUrl(url)).toBe(true);
  });

  it.each([
    ['https://ai.zhcn-vip-aoke.com/v1/models', '/__zhcn-aoke/v1/models'],
    ['https://aii.zhcn-vip-aoke.com/v1/models', '/__zhcn-aoke-vip/v1/models'],
  ])('uses a same-origin local proxy for %s', (url, expected) => {
    vi.stubGlobal('window', { location: { hostname: '127.0.0.1' } });
    expect(resolveZhcnAokeProxyUrl(url)).toBe(expected);
  });

  it('exposes the matching local proxy prefix for protocol diagnostics', () => {
    expect(zhcnAokeProxyPrefixForUrl('https://aii.zhcn-vip-aoke.com/v1')).toBe('/__zhcn-aoke-vip');
  });

  it('does not rewrite an unrelated host', () => {
    vi.stubGlobal('window', { location: { hostname: '127.0.0.1' } });
    const url = 'https://api.example.com/v1/models';
    expect(resolveZhcnAokeProxyUrl(url)).toBe(url);
  });
});
