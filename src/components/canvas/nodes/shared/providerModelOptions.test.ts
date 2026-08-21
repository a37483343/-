import { describe, expect, it } from 'vitest';
import type { ImageProviderConfig, VideoProviderConfig } from '../../../../types';
import { imageModelOptionsForProviders, videoModelOptionsForProviders } from './providerModelOptions';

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
    expect(options.map((option) => option.shortLabel)).toEqual(['VEO3', '即梦 Seedance', '可灵', 'Grok']);
  });
});

describe('imageModelOptionsForProviders', () => {
  it('shows the provider bound to each managed image model', () => {
    const provider: ImageProviderConfig = {
      id: 'platform-managed-image',
      label: '管理员专属中转 · 腾达',
      type: 'openai',
      baseUrl: 'https://example.com/v1',
      apiKey: '',
      model: 'nanobanana2',
      modelList: ['nanobanana2', 'gpt-image-2'],
      status: 'success',
      modelRoutes: {
        nanobanana2: { providerName: '腾达', upstreamModelId: 'nanobanana2', ready: true, routeSource: 'binding' },
        'gpt-image-2': { providerName: '号池免费GPT生图', upstreamModelId: 'gpt-image-2', ready: true, routeSource: 'binding' },
      },
    };

    const options = imageModelOptionsForProviders([provider]);
    expect(options.map((option) => [option.model, option.providerLabel])).toEqual([
      ['nanobanana2', '腾达'],
      ['gpt-image-2', '号池免费GPT生图'],
    ]);
    expect(options.find((option) => option.model === 'gpt-image-2')?.detailLabel)
      .toBe('gpt-image-2 / 号池免费GPT生图');
  });

  it('keeps managed models visible and preserves backend availability', () => {
    const provider: ImageProviderConfig = {
      id: 'platform-managed-image',
      label: '平台托管图片模型',
      type: 'openai',
      baseUrl: '/api/managed/v1',
      apiKey: 'managed-by-platform',
      model: 'gpt-image-2',
      modelList: ['gpt-image-2', 'nanobanana2', 'nano-banana-pro'],
      modelRoutes: {
        'gpt-image-2': { providerName: 'GPT 生图', ready: true },
        nanobanana2: { providerName: '香蕉生图', ready: false },
        'nano-banana-pro': { providerName: '香蕉生图', ready: false },
      },
      status: 'success',
    };

    const options = imageModelOptionsForProviders([provider]);
    expect(options.map((option) => option.model)).toEqual([
      'gpt-image-2',
      'nanobanana2',
      'nano-banana-pro',
    ]);
    expect(options.find((option) => option.model === 'nanobanana2')?.route?.ready).toBe(false);
  });

  it('keeps configured managed models visible when the image service is unavailable', () => {
    const provider: ImageProviderConfig = {
      id: 'platform-managed-image',
      label: '平台托管图片模型',
      type: 'openai',
      baseUrl: '/api/managed/v1',
      apiKey: 'managed-by-platform',
      model: 'gpt-image-2',
      modelList: ['gpt-image-2'],
      status: 'error',
    };

    expect(imageModelOptionsForProviders([provider]).map((option) => option.model))
      .toEqual(['gpt-image-2']);
  });
});
