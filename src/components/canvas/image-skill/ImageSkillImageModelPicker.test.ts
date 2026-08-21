import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { ImageProviderConfig } from '../../../types';
import { ImageSkillImageModelPicker } from './ImageSkillImageModelPicker';

describe('ImageSkillImageModelPicker', () => {
  it('shows the backend relay name for an enabled model', () => {
    const provider: ImageProviderConfig = {
      id: 'platform-managed-image',
      label: '管理员专属中转 · 号池免费GPT生图',
      type: 'openai',
      baseUrl: '/api/managed/v1',
      apiKey: 'managed-by-platform',
      model: 'gpt-image-2',
      modelList: ['gpt-image-2'],
      modelRoutes: {
        'gpt-image-2': {
          providerName: '号池免费GPT生图',
          upstreamModelId: 'gpt-image-2',
          source: 'admin-personal',
          ready: true,
        },
      },
      status: 'success',
    };

    const markup = renderToStaticMarkup(createElement(ImageSkillImageModelPicker, {
      config: { providerId: provider.id, model: provider.model },
      imageProviders: [provider],
      placement: 'settings',
      onChange: () => undefined,
    }));

    expect(markup).toContain('GPT Image 2');
    expect(markup).toContain('号池免费GPT生图');
    expect(markup).toContain('可用');
    expect(markup).not.toContain('当前图片服务');
  });

  it('shows a configured model as unavailable when the backend service is disabled', () => {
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

    const markup = renderToStaticMarkup(createElement(ImageSkillImageModelPicker, {
      config: { providerId: provider.id, model: provider.model },
      imageProviders: [provider],
      placement: 'header',
      onChange: () => undefined,
    }));

    expect(markup).toContain('GPT Image 2');
    expect(markup).toContain('暂不可用');
    expect(markup).toContain('gpt-image-2');
  });
});
