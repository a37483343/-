import { describe, expect, it } from 'vitest';
import type { ProviderConfig } from '../../../../services/llm';
import type { ImageProviderConfig, VideoProviderConfig } from '../../../../types';
import {
  buildApiPlatformGroups,
  groupApiPlatformsByCapability,
  platformCapabilities,
  verifyPlatformCapabilities,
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
  label: 'FHL Grok',
  family: 'grok',
  protocol: 'grok-relay-video',
  baseUrl: 'https://www.fhl.mom',
  apiKey: 'secret',
  model: 'grok-imagine-video',
  modelList: ['grok-imagine-video'],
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

  it('verifies each configured capability against the discovered model directory', () => {
    const groups = buildApiPlatformGroups([textProvider], [imageProvider], [videoProvider]);
    const report = verifyPlatformCapabilities(groups[0], [
      { id: 'gpt-5.5', label: 'gpt-5.5', capabilities: ['chat'], confidence: 'api' },
      { id: 'gpt-image-2', label: 'gpt-image-2', capabilities: ['image'], confidence: 'api' },
      { id: 'grok-imagine-video', label: 'grok-imagine-video', capabilities: ['video'], confidence: 'api' },
    ]);

    expect(report).toEqual([
      expect.objectContaining({ capability: 'text', ok: true, model: 'gpt-5.5', modelMatched: true }),
      expect.objectContaining({ capability: 'image', ok: true, model: 'gpt-image-2', modelMatched: true }),
      expect.objectContaining({ capability: 'video', ok: true, model: 'grok-imagine-video', modelMatched: true }),
    ]);
  });

  it('keeps address verification successful when the configured model is an alias', () => {
    const platform = buildApiPlatformGroups(
      [textProvider],
      [{ ...imageProvider, model: 'nano-banana-pro' }],
      [],
    )[0];
    const report = verifyPlatformCapabilities(platform, [
      { id: 'gpt-5.5', label: 'gpt-5.5', capabilities: ['chat'], confidence: 'api' },
      { id: 'gemini-3-pro-image-preview', label: 'Gemini Image', capabilities: ['image'], confidence: 'api' },
    ]);

    expect(report).toEqual([
      expect.objectContaining({ capability: 'text', ok: true, modelMatched: true }),
      expect.objectContaining({
        capability: 'image',
        ok: true,
        model: 'nano-banana-pro',
        modelMatched: false,
      }),
    ]);
    expect(report[1].message).toContain('连接与鉴权正常');
    expect(report[1].message).toContain('可在模型列表中重新选择');
  });

  it('keeps address verification successful when capability classification is inconclusive', () => {
    const platform = buildApiPlatformGroups([textProvider], [imageProvider], [])[0];
    const report = verifyPlatformCapabilities(platform, [
      { id: 'vendor-model-v2', label: 'Vendor model', capabilities: ['unknown'], confidence: 'rule' },
    ]);

    expect(report.every((item) => item.ok)).toBe(true);
    expect(report.every((item) => item.modelMatched === false)).toBe(true);
    expect(report[0].message).toContain('暂未识别出该能力的模型');
  });
});
