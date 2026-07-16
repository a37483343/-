import { describe, expect, it } from 'vitest';
import type { ProviderConfig } from '../services/llm';
import type { ImageProviderConfig, VideoProviderConfig } from '../types';
import {
  activeImageProvider,
  activeTextProvider,
  activeVideoProvider,
  buildProviderCatalog,
  type ProviderRuntimeSnapshot,
} from './providerCatalog';

const textProvider: ProviderConfig = {
  id: 'text-main',
  profileName: 'Text Main',
  providerType: 'openai-compatible',
  baseUrl: 'https://example.com/v1',
  apiKey: '',
  model: 'text-model',
  embeddingModel: '',
  modelList: ['text-model'],
  status: 'success',
  officialUrl: '',
};

const imageProvider: ImageProviderConfig = {
  id: 'image-main',
  label: 'Image Main',
  type: 'openai',
  baseUrl: 'https://example.com/v1',
  apiKey: '',
  model: 'image-model',
  modelList: ['image-model'],
  status: 'idle',
};

const videoProvider: VideoProviderConfig = {
  id: 'video-main',
  label: 'Video Main',
  protocol: 'openai-compatible-video',
  baseUrl: 'https://example.com/v1',
  apiKey: '',
  model: 'video-model',
  modelList: ['video-model'],
  status: 'error',
};

const snapshot: ProviderRuntimeSnapshot = {
  textProviders: [textProvider],
  activeTextProviderId: textProvider.id,
  imageProviders: [imageProvider],
  activeImageProviderId: imageProvider.id,
  videoProviders: [videoProvider],
  activeVideoProviderId: videoProvider.id,
};

describe('provider catalog facade', () => {
  it('builds one capability-tagged catalog across all provider stores', () => {
    expect(buildProviderCatalog(snapshot)).toEqual([
      expect.objectContaining({ id: 'text-main', capability: 'text', active: true }),
      expect.objectContaining({ id: 'image-main', capability: 'image', active: true }),
      expect.objectContaining({ id: 'video-main', capability: 'video', active: true }),
    ]);
  });

  it('resolves active providers with a first-provider fallback', () => {
    expect(activeTextProvider({ ...snapshot, activeTextProviderId: 'missing' })).toBe(textProvider);
    expect(activeImageProvider({ ...snapshot, activeImageProviderId: 'missing' })).toBe(imageProvider);
    expect(activeVideoProvider({ ...snapshot, activeVideoProviderId: 'missing' })).toBe(videoProvider);
  });
});
