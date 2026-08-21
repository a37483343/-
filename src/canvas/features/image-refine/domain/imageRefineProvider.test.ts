import { describe, expect, it } from 'vitest';
import type { ImageProviderConfig } from '../../../../types';
import { canonicalImageEditModel } from './imageRefineProvider';

describe('canonicalImageEditModel', () => {
  it('preserves the catalog model selected from a managed multi-model provider', () => {
    const provider: ImageProviderConfig = {
      id: 'platform-managed-image',
      label: '平台托管图片模型',
      type: 'openai',
      baseUrl: '/api/business/ai/image',
      apiKey: 'managed',
      model: 'gpt-image-2',
      modelList: ['gpt-image-2', 'nanobanana2', 'nano-banana-pro'],
      modelRoutes: {
        'gpt-image-2': { upstreamModelId: 'gpt-image-2', ready: true },
        nanobanana2: { upstreamModelId: 'nano-banana-2', ready: true },
        'nano-banana-pro': { upstreamModelId: 'gemini-3-pro-image', ready: true },
      },
    };

    expect(canonicalImageEditModel(provider, 'nanobanana2', '4K')).toBe('nanobanana2');
    expect(canonicalImageEditModel(provider, 'gemini-3-pro-image', '4K')).toBe('nano-banana-pro');
    expect(canonicalImageEditModel(provider, 'gpt-image-2', '4K')).toBe('gpt-image-2');
  });

  it('keeps the existing protocol normalization for a regular provider', () => {
    const provider: ImageProviderConfig = {
      id: 'openai-image',
      label: 'OpenAI',
      type: 'openai',
      baseUrl: 'https://example.com/v1',
      apiKey: 'test',
      model: 'gpt-image-2',
      modelList: ['gpt-image-2'],
    };

    expect(canonicalImageEditModel(provider, 'gpt-image-2', '4K')).toBe('gpt-image-2');
  });
});
