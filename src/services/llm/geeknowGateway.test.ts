import { afterEach, describe, expect, it } from 'vitest';
import { isGeeknowApiUrl, resolveGeeknowApiProxyUrl } from './geeknowGateway';

const originalWindow = globalThis.window;

afterEach(() => {
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: originalWindow,
  });
});

describe('geeknow API gateway', () => {
  it('recognizes the text API host', () => {
    expect(isGeeknowApiUrl('https://td.geeknow.top/v1')).toBe(true);
    expect(isGeeknowApiUrl('https://www.geeknow.top/v1')).toBe(false);
  });

  it('uses the local same-origin proxy during local development', () => {
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: { location: { hostname: '127.0.0.1' } },
    });
    expect(resolveGeeknowApiProxyUrl('https://td.geeknow.top/v1/chat/completions'))
      .toBe('/__geeknow-api/v1/chat/completions');
  });

  it('keeps the remote URL outside local development', () => {
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: { location: { hostname: 'canvas.example.com' } },
    });
    const url = 'https://td.geeknow.top/v1/chat/completions';
    expect(resolveGeeknowApiProxyUrl(url)).toBe(url);
  });
});
