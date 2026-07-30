import { describe, expect, it } from 'vitest';
import type { CanvasRunContext, ImageProviderConfig } from '../../types';
import {
  resolveCanvasCodexOpenAIImageProvider,
  resolveCanvasImageProvider,
  selectCodexOpenAIImageProvider,
} from './providerAdapters';

function imageProvider(patch: Partial<ImageProviderConfig>): ImageProviderConfig {
  return {
    id: 'provider',
    label: 'Provider',
    type: 'openai',
    baseUrl: 'https://api.example.com/v1',
    apiKey: 'key',
    model: 'gpt-image-2',
    modelList: ['gpt-image-2'],
    status: 'success',
    ...patch,
  };
}

describe('resolveCanvasImageProvider', () => {
  it('prefers a configured provider with credentials over the first model match', () => {
    const defaultProvider = imageProvider({
      id: 'openai-image',
      label: 'OpenAI Image',
      apiKey: '',
      status: 'idle',
    });
    const configuredProvider = imageProvider({
      id: 'image-provider-custom',
      label: '号池免费GPT生图',
    });
    const context = {
      imageProviders: [defaultProvider, configuredProvider],
    } as unknown as CanvasRunContext;

    const selected = resolveCanvasImageProvider(context, {
      mode: 'image',
      providerId: 'openai-image',
      model: 'gpt-image-2',
      aspectRatio: '16:9',
      imageSize: '2K',
      count: 1,
      strength: 0,
    });

    expect(selected?.id).toBe('image-provider-custom');
  });
});

describe('selectCodexOpenAIImageProvider', () => {
  it('does not let an empty built-in provider override a configured custom provider', () => {
    const defaultProvider = imageProvider({
      id: 'openai-image',
      label: 'OpenAI Image',
      apiKey: '',
      status: 'idle',
    });
    const customProvider = imageProvider({
      id: 'image-provider-custom',
      label: '号池免费GPT生图',
    });

    expect(selectCodexOpenAIImageProvider(
      [defaultProvider, customProvider],
      'openai-image',
      'gpt-image-2',
    )?.id).toBe('image-provider-custom');
  });

  it('uses the same credential-aware provider during canvas execution', () => {
    const defaultProvider = imageProvider({
      id: 'openai-image',
      label: 'OpenAI Image',
      apiKey: '',
      status: 'idle',
    });
    const customProvider = imageProvider({
      id: 'image-provider-custom',
      label: '号池免费GPT生图',
    });
    const context = {
      imageProviders: [defaultProvider, customProvider],
    } as unknown as CanvasRunContext;

    const selected = resolveCanvasCodexOpenAIImageProvider(context, {
      mode: 'image',
      providerId: 'codex-sidecar',
      openAIImageProviderId: 'openai-image',
      codexImageBackend: 'openai-image-api',
      model: 'gpt-image-2',
      aspectRatio: '16:9',
      imageSize: '2K',
      count: 1,
      strength: 0,
    });

    expect(selected?.id).toBe('image-provider-custom');
  });
});
