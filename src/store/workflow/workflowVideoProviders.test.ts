import { describe, expect, it } from 'vitest';
import {
  defaultVideoProviders,
  isSelectableVideoProvider,
  normalizeVideoProviders,
  recommendedVideoModelList,
} from './workflowVideoProviders';

describe('workflow video providers', () => {
  it('ships exactly one default provider for each supported family', () => {
    expect(defaultVideoProviders.map((provider) => provider.family).filter(Boolean)).toEqual([
      'seedance2',
      'veo3',
      'kling',
      'grok',
    ]);
    const kling = defaultVideoProviders.find((provider) => provider.family === 'kling');
    expect(kling).toMatchObject({
      authMode: 'api-key',
      baseUrl: 'https://api-singapore.klingai.com',
      model: 'kling-3.0',
    });
    const managed = defaultVideoProviders.find((provider) => provider.id === 'platform-managed-video');
    expect(managed).toMatchObject({
      baseUrl: '/api/managed/v1',
      model: 'platform-video-default',
    });
    expect(managed && isSelectableVideoProvider(managed)).toBe(true);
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

  it('maps each transport to its own model recommendations', () => {
    expect(recommendedVideoModelList({ id: 'veo', protocol: 'google-genai-video' })[0]).toContain('veo');
    expect(recommendedVideoModelList({ id: 'kling', protocol: 'kling-official-video' })[0]).toContain('kling');
    expect(recommendedVideoModelList({ id: 'grok', protocol: 'grok-relay-video' })[0]).toContain('grok');
  });

  it('keeps persisted Kling JWT providers on the legacy contract', () => {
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
  });
});
