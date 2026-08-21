import { describe, expect, it } from 'vitest';
import { resolveManagedImageModelKey, resolveManagedTextModelIds } from './managedAiCatalog';

describe('managed AI catalog model identity', () => {
  it('keeps the image catalog key for billing when the runtime route uses a different upstream model', () => {
    expect(resolveManagedImageModelKey({
      runtimeImage: {
        source: 'admin-personal',
        catalog_model_id: 'model-nanobanana-pro',
        catalog_model_key: 'nano-banana-pro',
        model_id: 'gemini-3-pro-image',
        upstream_model_id: 'gemini-3-pro-image',
      },
      availableCatalogModelKeys: ['nano-banana-2', 'nano-banana-pro'],
      currentCatalogModelKey: 'gemini-3-pro-image',
    })).toBe('nano-banana-pro');
  });

  it('recovers the image catalog key from the route list for older runtime responses', () => {
    expect(resolveManagedImageModelKey({
      runtimeImage: {
        source: 'admin-personal',
        catalog_model_id: 'model-nanobanana-pro',
        model_id: 'gemini-3-pro-image',
      },
      runtimeModels: [{
        catalog_model_id: 'model-nanobanana-pro',
        model_id: 'nano-banana-pro',
        capability: 'image',
        upstream_model_id: 'gemini-3-pro-image',
      }],
      availableCatalogModelKeys: ['nano-banana-2', 'nano-banana-pro'],
      currentCatalogModelKey: 'gemini-3-pro-image',
    })).toBe('nano-banana-pro');
  });

  it('does not keep a runtime image model that is absent from the enabled catalog', () => {
    expect(resolveManagedImageModelKey({
      runtimeImage: {
        source: 'admin-personal',
        catalog_model_key: 'nano-banana-pro',
      },
      availableCatalogModelKeys: ['gpt-image-2'],
      currentCatalogModelKey: 'nano-banana-pro',
    })).toBe('gpt-image-2');
  });

  it('uses the catalog key for billing and keeps the upstream model separate', () => {
    expect(resolveManagedTextModelIds({
      runtimeText: {
        source: 'admin-personal',
        catalog_model_id: 'model-platform-text',
        catalog_model_key: 'platform-text-default',
        model_id: 'gpt-5-6',
        upstream_model_id: 'gpt-5-6',
      },
      availableCatalogModelKeys: ['platform-text-default'],
      currentCatalogModelKey: 'gpt-5-6',
      currentUpstreamModelId: 'gpt-5-6',
    })).toEqual({
      catalogModelKey: 'platform-text-default',
      upstreamModelId: 'gpt-5-6',
    });
  });

  it('recovers the catalog key from an older runtime route response', () => {
    expect(resolveManagedTextModelIds({
      runtimeText: {
        source: 'admin-personal',
        model_id: 'gpt-5-6',
      },
      runtimeModels: [{
        catalog_model_id: 'model-platform-text',
        model_id: 'platform-text-default',
        capability: 'text',
        upstream_model_id: 'gpt-5-6',
      }],
      availableCatalogModelKeys: ['platform-text-default'],
      currentCatalogModelKey: 'gpt-5-6',
    })).toEqual({
      catalogModelKey: 'platform-text-default',
      upstreamModelId: 'gpt-5-6',
    });
  });
});
