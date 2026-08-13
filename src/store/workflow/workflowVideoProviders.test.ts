import { describe, expect, it } from 'vitest';
import {
  defaultVideoProviders,
  isSelectableVideoProvider,
  normalizeVideoProviders,
  recommendedVideoModelList,
} from './workflowVideoProviders';

describe('workflow video providers', () => {
  it('ships exactly the four product video providers', () => {
    expect(defaultVideoProviders.map((provider) => provider.family).filter(Boolean)).toEqual([
      'seedance2',
      'minimax-h3',
      'kling',
      'grok',
    ]);
    const kling = defaultVideoProviders.find((provider) => provider.family === 'kling');
    expect(kling).toMatchObject({
      authMode: 'api-key',
      baseUrl: 'https://api-singapore.klingai.com',
      model: 'kling-o3',
    });
    const grok = defaultVideoProviders.find((provider) => provider.family === 'grok');
    expect(grok).toMatchObject({
      baseUrl: 'https://api.x.ai/v1',
      model: 'grok-imagine-video-1.5',
    });
    expect(defaultVideoProviders.every(isSelectableVideoProvider)).toBe(true);
  });

  it('preserves old providers but excludes legacy defaults from new pickers', () => {
    const providers = normalizeVideoProviders([{
      id: 'openai-video',
      label: 'Old Sora',
      protocol: 'openai-compatible-video',
      baseUrl: 'https://example.com/v1',
      apiKey: '',
      model: 'sora-2',
      modelList: ['sora-2'],
    }]);
    const legacy = providers.find((provider) => provider.id === 'openai-video');
    expect(legacy).toBeDefined();
    expect(legacy?.legacy).toBe(true);
    expect(legacy && isSelectableVideoProvider(legacy)).toBe(false);
  });

  it('backfills current video providers into persisted workspaces', () => {
    const providers = normalizeVideoProviders([{
      id: 'volcengine-seedance',
      family: 'seedance2',
      label: 'Existing Seedance',
      protocol: 'ark-content-generation',
      baseUrl: 'https://ark.cn-beijing.volces.com',
      apiKey: '',
      model: 'doubao-seedance-2-0-fast-260128',
      modelList: ['doubao-seedance-2-0-fast-260128'],
    }]);

    expect(providers.map((provider) => provider.id)).toEqual(expect.arrayContaining([
      'volcengine-seedance',
      'minimax-h3',
      'kling-official',
      'grok-relay',
    ]));
    expect(providers.filter(isSelectableVideoProvider)).toHaveLength(4);
  });

  it('maps each transport to its own model recommendations', () => {
    expect(recommendedVideoModelList({ id: 'veo', protocol: 'google-genai-video' })[0]).toContain('veo');
    expect(recommendedVideoModelList({ id: 'h3', protocol: 'minimax-h3-video' })[0]).toBe('MiniMax-H3');
    expect(recommendedVideoModelList({ id: 'rh-h3', protocol: 'runninghub-ai-app' })[0]).toBe('runninghub-minimax-h3');
    expect(recommendedVideoModelList({ id: 'omni', protocol: 'google-interactions-video' })[0]).toContain('omni');
    expect(recommendedVideoModelList({ id: 'kling', protocol: 'kling-official-video' })[0]).toContain('kling');
    expect(recommendedVideoModelList({ id: 'grok', protocol: 'grok-relay-video' })[0]).toContain('grok');
  });

  it('preserves persisted Kling JWT providers but hides the legacy contract', () => {
    const providers = normalizeVideoProviders([{
      id: 'kling-official',
      label: 'Old Kling',
      protocol: 'kling-official-video',
      authMode: 'kling-jwt',
      baseUrl: 'https://api.klingai.com',
      apiKey: 'access-key',
      secretKey: 'secret-key',
      model: 'kling-v2-1',
      modelList: ['kling-v2-1'],
    }]);
    const kling = providers.find((provider) => provider.id === 'kling-official');

    expect(kling).toMatchObject({
      authMode: 'kling-jwt',
      baseUrl: 'https://api.klingai.com',
      model: 'kling-v2-1',
    });
    expect(kling?.modelList).toEqual(['kling-v2-1', 'kling-v1-6']);
    expect(kling && isSelectableVideoProvider(kling)).toBe(false);
  });

  it('migrates removed product models to the supported model list', () => {
    const providers = normalizeVideoProviders([{
      id: 'grok-relay',
      label: 'Old Grok relay',
      protocol: 'grok-relay-video',
      baseUrl: 'https://apihost.cn/v1',
      apiKey: '',
      model: 'grok-imagine-video-1.5-preview',
      modelList: ['grok-imagine-video', 'grok-imagine-video-1.5-preview'],
    }]);
    const grok = providers.find((provider) => provider.id === 'grok-relay');
    expect(grok?.model).toBe('grok-imagine-video-1.5');
    expect(grok?.modelList).toEqual(['grok-imagine-video-1.5', 'grok-imagine-video']);
    expect(grok?.label).toBe('Old Grok relay');
    expect(grok?.baseUrl).toBe('https://api.x.ai/v1');
  });
});
