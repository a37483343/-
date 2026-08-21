import { describe, expect, it } from 'vitest';
import type { CanvasFixedAspectRatio } from '../types';
import type { ImageGenerationSize } from './llm';
import {
  inferImageModelFamily,
  resolveImageProviderRequest,
} from './imageResolutionProfiles';

const expectedRelayDimensions = [
  ['1:1', '1K', 1024, 1024],
  ['1:1', '2K', 2048, 2048],
  ['1:1', '4K', 4096, 4096],
  ['5:4', '1K', 1280, 1024],
  ['5:4', '2K', 2560, 2048],
  ['5:4', '4K', 3840, 3072],
  ['4:3', '1K', 1024, 768],
  ['4:3', '2K', 2048, 1536],
  ['4:3', '4K', 4096, 3072],
  ['3:2', '1K', 1200, 800],
  ['3:2', '2K', 2400, 1600],
  ['3:2', '4K', 3600, 2400],
  ['16:9', '1K', 1280, 720],
  ['16:9', '2K', 2048, 1152],
  ['16:9', '4K', 4096, 2304],
  ['2:1', '1K', 1440, 720],
  ['2:1', '2K', 2880, 1440],
  ['2:1', '4K', 4096, 2048],
  ['21:9', '1K', 1680, 720],
  ['21:9', '2K', 2520, 1080],
  ['21:9', '4K', 5040, 2160],
  ['3:1', '1K', 1536, 512],
  ['3:1', '2K', 2304, 768],
  ['3:1', '4K', 3840, 1280],
  ['4:5', '1K', 1024, 1280],
  ['4:5', '2K', 2048, 2560],
  ['4:5', '4K', 3072, 3840],
  ['3:4', '1K', 768, 1024],
  ['3:4', '2K', 1536, 2048],
  ['3:4', '4K', 3072, 4096],
  ['2:3', '1K', 800, 1200],
  ['2:3', '2K', 1600, 2400],
  ['2:3', '4K', 2400, 3600],
  ['9:16', '1K', 720, 1280],
  ['9:16', '2K', 1152, 2048],
  ['9:16', '4K', 2304, 4096],
  ['1:3', '1K', 512, 1536],
  ['1:3', '2K', 768, 2304],
  ['1:3', '4K', 1280, 3840],
  ['4:1', '1K', 1728, 432],
  ['4:1', '2K', 2880, 720],
  ['4:1', '4K', 4096, 1024],
  ['8:1', '1K', 1728, 216],
  ['8:1', '2K', 2880, 360],
  ['8:1', '4K', 4096, 512],
  ['1:4', '1K', 432, 1728],
  ['1:4', '2K', 720, 2880],
  ['1:4', '4K', 1024, 4096],
  ['1:8', '1K', 216, 1728],
  ['1:8', '2K', 360, 2880],
  ['1:8', '4K', 512, 4096],
] as const satisfies ReadonlyArray<readonly [CanvasFixedAspectRatio, ImageGenerationSize, number, number]>;

describe('image resolution profiles', () => {
  it.each(expectedRelayDimensions)(
    'maps relay profile %s / %s to %d x %d',
    (aspectRatio, imageSize, width, height) => {
      const result = resolveImageProviderRequest(
        { resolutionProfileId: 'relay-size-table-strict-v1' },
        { model: 'nanobanana2', aspectRatio, imageSize },
      );

      expect(result.error).toBeUndefined();
      expect(result.targetDimensions).toEqual({ width, height });
      expect(result.requestSize).toBe(`${width}x${height}`);
      expect(result.requestProtocol).toBe('openai-images');
      expect(result.strictOutputDimensions).toBe(true);
    },
  );

  it('keeps legacy auto requests unresolved', () => {
    const result = resolveImageProviderRequest(
      {},
      { model: 'image2', aspectRatio: '3:4', imageSize: '2K' },
    );

    expect(result.profile.id).toBe('auto');
    expect(result.requestSize).toBe('auto');
    expect(result.requestProtocol).toBe('auto');
    expect(result.requestSizeMode).toBe('auto');
  });

  it('uses the GPT Image 2 matrix when the relay profile serves GPT Image 2', () => {
    const result = resolveImageProviderRequest(
      { resolutionProfileId: 'relay-size-table-v1' },
      { model: 'gpt-image-2', aspectRatio: '3:4', imageSize: '4K' },
    );

    expect(result.error).toBeUndefined();
    expect(result.targetDimensions).toBeUndefined();
    expect(result.requestSize).toBe('auto');
    expect(result.requestProtocol).toBe('openai-images');
    expect(result.strictOutputDimensions).toBe(false);
    expect(result.requestSizeMode).toBe('auto');
  });

  it('keeps fixed-pixel validation available only for the explicit strict profile', () => {
    const result = resolveImageProviderRequest(
      { resolutionProfileId: 'relay-size-table-strict-v1' },
      { model: 'image2', aspectRatio: '1:2', imageSize: '2K' },
    );

    expect(result.error).toContain('1:2 / 2K');
  });

  it('allows a provider/model binding to override the default request strategy', () => {
    const result = resolveImageProviderRequest(
      {
        resolutionProfileId: 'relay-size-table-v1',
        resolutionCapabilities: {
          models: {
            'gpt-image-2': {
              protocol: 'openai-images',
              requestMode: 'omit',
              strictOutput: false,
            },
          },
        },
      },
      { model: 'gpt-image-2', aspectRatio: '3:4', imageSize: '4K' },
    );

    expect(result.error).toBeUndefined();
    expect(result.requestProtocol).toBe('openai-images');
    expect(result.requestSize).toBeUndefined();
    expect(result.requestSizeMode).toBe('omit');
    expect(result.targetDimensions).toBeUndefined();
    expect(result.strictOutputDimensions).toBe(false);
  });

  it('serializes a quality-label capability without inventing pixel dimensions', () => {
    const result = resolveImageProviderRequest(
      {
        resolutionProfileId: 'relay-size-table-v1',
        resolutionCapabilities: {
          models: {
            nanobanana2: {
              protocol: 'openai-images',
              requestMode: 'quality-label',
              sizeField: 'image_size',
            },
          },
        },
      },
      { model: 'nanobanana2', aspectRatio: '3:4', imageSize: '4K' },
    );

    expect(result.requestSize).toBe('4K');
    expect(result.requestSizeMode).toBe('explicit');
    expect(result.requestSizeField).toBe('image_size');
    expect(result.targetDimensions).toBeUndefined();
  });

  it.each([
    ['image2', 'image2'],
    ['gpt-image-2-4k', 'image2'],
    ['nanobanana2', 'nano-banana-2'],
    ['gemini-3.1-flash-image-preview', 'nano-banana-2'],
    ['nano-banana-pro', 'nano-banana-pro'],
    ['gemini-3-pro-image-preview', 'nano-banana-pro'],
  ] as const)('classifies %s as %s', (model, family) => {
    expect(inferImageModelFamily(model)).toBe(family);
  });
});
