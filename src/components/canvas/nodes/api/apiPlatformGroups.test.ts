import { describe, expect, it } from 'vitest';
import type { ProviderConfig } from '../../../../services/llm';
import type { ImageProviderConfig, VideoProviderConfig } from '../../../../types';
import {
  buildApiPlatformGroups,
  groupApiPlatformsByCapability,
  platformCapabilities,
} from './apiPlatformGroups';

const textProvider: ProviderConfig = {
  id: 'text-fhl',
  profileName: 'FHL',
  providerType: 'custom',
  baseUrl: 'https://www.fhl.mom/',
  apiKey: 'secret',
  model: 'gpt-5.5',
  modelList: ['gpt-5.5'],
  status: 'idle',
  officialUrl: '',
};

const imageProvider: ImageProviderConfig = {
  id: 'image-fhl',
  label: 'FHL',
  type: 'openai',
  baseUrl: 'https://www.fhl.mom',
  apiKey: 'secret',
  model: 'gpt-image-2',
  modelList: ['gpt-image-2'],
};

const videoProvider: VideoProviderConfig = {
  id: 'video-fhl',
  label: 'FHL',
  protocol: 'openai-compatible-video',
  baseUrl: 'https://www.fhl.mom',
  apiKey: 'secret',
  model: 'sora-2',
  modelList: ['sora-2'],
};

describe('buildApiPlatformGroups', () => {
  it('groups text, image, and video providers that share one endpoint', () => {
    const groups = buildApiPlatformGroups([textProvider], [imageProvider], [videoProvider]);

    expect(groups).toHaveLength(1);
    expect(platformCapabilities(groups[0])).toEqual(['text', 'image', 'video']);
    expect(groups[0].text?.id).toBe('text-fhl');
    expect(groups[0].image?.id).toBe('image-fhl');
    expect(groups[0].video?.id).toBe('video-fhl');
  });

  it('keeps providers with different endpoints as separate platforms', () => {
    const groups = buildApiPlatformGroups(
      [textProvider],
      [{ ...imageProvider, id: 'image-other', baseUrl: 'https://images.example.com/v1' }],
      [],
    );

    expect(groups).toHaveLength(2);
  });

  it('indexes shared platforms into every capability section they support', () => {
    const groups = buildApiPlatformGroups(
      [textProvider],
      [imageProvider, { ...imageProvider, id: 'image-only', label: 'Image only', baseUrl: 'https://images.example.com/v1' }],
      [videoProvider],
    );

    const grouped = groupApiPlatformsByCapability(groups);

    expect(grouped.text.map((platform) => platform.name)).toEqual(['FHL']);
    expect(grouped.image.map((platform) => platform.name)).toEqual(['FHL', 'Image only']);
    expect(grouped.video.map((platform) => platform.name)).toEqual(['FHL']);
  });
});
