import { describe, expect, it } from 'vitest';
import type { ImageProviderConfig } from '../../../types';
import { imageEditModelSelection, imageEditProviderChoices } from './imageEditModelChoices';

const managedProvider: ImageProviderConfig = {
  id: 'platform-managed-image',
  label: '管理员专属中转 · YMan香蕉生图',
  type: 'openai',
  baseUrl: '/api/business/ai/image',
  apiKey: 'managed',
  model: 'gpt-image-2',
  modelList: ['gpt-image-2', 'nanobanana2', 'nano-banana-pro'],
  modelRoutes: {
    'gpt-image-2': {
      providerName: 'GPT图片服务',
      upstreamModelId: 'gpt-image-2',
      ready: true,
      source: 'admin-personal',
    },
    nanobanana2: {
      providerName: 'YMan香蕉生图',
      upstreamModelId: 'nano-banana-2',
      ready: true,
      source: 'admin-personal',
    },
    'nano-banana-pro': {
      providerName: 'YMan香蕉生图',
      upstreamModelId: 'gemini-3-pro-image',
      ready: true,
      source: 'admin-personal',
    },
  },
};

describe('imageEditProviderChoices', () => {
  it('splits a managed provider into its actual routed services', () => {
    const choices = imageEditProviderChoices([managedProvider]);

    expect(choices.map((choice) => [
      choice.label,
      choice.models.map((model) => model.model),
    ])).toEqual([
      ['管理员专属中转 · GPT图片服务', ['gpt-image-2']],
      ['管理员专属中转 · YMan香蕉生图', ['nanobanana2', 'nano-banana-pro']],
    ]);
  });

  it('selects the routed service that owns the current model', () => {
    const choices = imageEditProviderChoices([managedProvider]);
    const selection = imageEditModelSelection(choices, managedProvider.id, 'nano-banana-pro');

    expect(selection.provider?.label).toBe('管理员专属中转 · YMan香蕉生图');
    expect(selection.model?.model).toBe('nano-banana-pro');
  });
});
