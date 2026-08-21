import { describe, expect, it } from 'vitest';
import {
  gptImageApiResolutionPresets,
  normalizeGptImageApiTargetDimensions,
} from './imageResolutionPresets';

describe('GPT Image relay resolution presets', () => {
  it.each([
    ['1:1', '1K', 1024, 1024],
    ['1:1', '4K', 3840, 3840],
    ['3:4', '2K', 1536, 2048],
    ['3:4', '4K', 2880, 3840],
    ['16:9', '4K', 3840, 2160],
    ['1:8', '4K', 1536, 12288],
    ['8:1', '2K', 6144, 768],
  ] as const)('uses the GPT Image 2 matrix for %s / %s', (aspectRatio, imageSize, width, height) => {
    expect(gptImageApiResolutionPresets(aspectRatio, imageSize)).toEqual([{
      width,
      height,
      size: `${width}x${height}`,
      label: `${width} x ${height}`,
    }]);
  });

  it('does not keep the Nano Banana 3072x4096 portrait target for 4K', () => {
    expect(normalizeGptImageApiTargetDimensions('3:4', '4K', {
      width: 3072,
      height: 4096,
    })).toEqual({
      width: 2880,
      height: 3840,
      size: '2880x3840',
      label: '2880 x 3840',
    });
  });
});
