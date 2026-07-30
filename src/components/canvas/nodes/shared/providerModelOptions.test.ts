import { describe, expect, it } from 'vitest';
import type { VideoProviderConfig } from '../../../../types';
import { videoModelOptionsForProviders } from './providerModelOptions';

describe('videoModelOptionsForProviders', () => {
  it('exposes only VEO3, Seedance 2.0, Kling, and Grok model families', () => {
    const provider: VideoProviderConfig = {
      id: 'mixed',
      label: 'Mixed gateway',
      protocol: 'grok-relay-video',
      family: 'grok',
      baseUrl: 'https://example.com/v1',
      apiKey: '',
      model: 'grok-imagine-video',
      modelList: [
        'sora-2',
        'veo-3.1-generate-preview',
        'doubao-seedance-2-0-260128',
        'kling-v2-1',
        'grok-imagine-video',
      ],
    };

    const options = videoModelOptionsForProviders([provider]);
    expect(options.map((option) => option.model)).toEqual([
      'veo-3.1-generate-preview',
      'doubao-seedance-2-0-260128',
      'kling-v2-1',
      'grok-imagine-video',
    ]);
    expect(options.map((option) => option.shortLabel)).toEqual(['VEO3', 'Seedance 2.0', '可灵', 'Grok']);
  });
});
