import { describe, expect, it } from 'vitest';
import type { ImageProviderConfig } from '../../types';
import { updateImageProviderConfig } from './workflowProviderUpdates';

function imageProvider(patch: Partial<ImageProviderConfig> = {}): ImageProviderConfig {
  return {
    id: 'image-provider-custom',
    label: '号池免费GPT生图',
    type: 'openai',
    baseUrl: 'http://127.0.0.1:8000/v1',
    apiKey: 'secret-key',
    model: 'gpt-image-2',
    modelList: ['gpt-image-2'],
    status: 'success',
    lastCheckedAt: '2026-07-30T06:57:54.000Z',
    ...patch,
  };
}

describe('updateImageProviderConfig', () => {
  it('preserves validation status when platform sync writes identical connection values', () => {
    const provider = imageProvider();
    const updated = updateImageProviderConfig(provider, {
      baseUrl: provider.baseUrl,
      apiKey: provider.apiKey,
      model: provider.model,
    });

    expect(updated.status).toBe('success');
    expect(updated.lastCheckedAt).toBe(provider.lastCheckedAt);
    expect(updated.apiKey).toBe('secret-key');
  });

  it('invalidates validation only when a connection value really changes', () => {
    const provider = imageProvider();
    const updated = updateImageProviderConfig(provider, {
      baseUrl: 'http://127.0.0.1:9000/v1',
    });

    expect(updated.status).toBe('idle');
    expect(updated.lastCheckedAt).toBeUndefined();
  });
});
