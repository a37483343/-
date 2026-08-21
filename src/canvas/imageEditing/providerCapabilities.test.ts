import { describe, expect, it } from 'vitest';
import type { ImageProviderConfig } from '../../types';
import { getImageEditProviderCapabilities, imageProviderSupportsRegionEditing } from './providerCapabilities';

function provider(patch: Partial<ImageProviderConfig>): ImageProviderConfig {
  return {
    id: 'provider',
    label: 'Provider',
    type: 'openai',
    baseUrl: 'https://example.com/v1',
    apiKey: 'test-key',
    model: 'text-to-image-v1',
    modelList: ['text-to-image-v1'],
    ...patch,
  };
}

describe('image edit provider capabilities', () => {
  it('does not treat a generations-only URL as a mask editing endpoint', () => {
    const generationOnly = provider({ baseUrl: 'https://example.com/v1/images/generations' });

    expect(getImageEditProviderCapabilities(generationOnly).nativeMask).toBe(false);
    expect(imageProviderSupportsRegionEditing(generationOnly)).toBe(false);
  });

  it('accepts explicit edit endpoints and declared editing adapters', () => {
    const editEndpoint = provider({ baseUrl: 'https://example.com/v1/images/edits' });
    const adapter = provider({ capabilities: { imageEditing: true } });

    expect(imageProviderSupportsRegionEditing(editEndpoint)).toBe(true);
    expect(imageProviderSupportsRegionEditing(adapter)).toBe(true);
  });

  it('does not assume DALL-E 3 supports the legacy mask edit route', () => {
    const dalle3 = provider({ model: 'dall-e-3', modelList: ['dall-e-3'] });

    expect(imageProviderSupportsRegionEditing(dalle3)).toBe(false);
  });
});
