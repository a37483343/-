import { describe, expect, it } from 'vitest';
import { resolveImageGenerationDimensions } from './imageDimensions';

describe('Nano Banana image dimensions', () => {
  it.each([
    ['3:4', '2K', 1536, 2048],
    ['16:9', '4K', 4096, 2304],
    ['21:9', '2K', 2520, 1080],
  ] as const)('maps %s / %s to %d x %d', (aspectRatio, imageSize, width, height) => {
    expect(resolveImageGenerationDimensions(aspectRatio, imageSize)).toMatchObject({
      width,
      height,
      size: `${width}x${height}`,
    });
  });
});
