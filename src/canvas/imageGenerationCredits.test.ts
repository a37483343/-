import { describe, expect, it } from 'vitest';
import { estimateImageGenerationCredits } from './imageGenerationCredits';

describe('estimateImageGenerationCredits', () => {
  it('uses the managed GPT Image 2 catalog price', () => {
    expect(estimateImageGenerationCredits({
      count: 1,
      imageSize: '2K',
      model: 'gpt-image-2',
      providerId: 'platform-managed-image',
    })).toEqual({ count: 1, unitCredits: 50, totalCredits: 50 });
  });

  it.each(['2K', '4K'] as const)('keeps Nano Banana Pro %s at the same 60-point price', (imageSize) => {
    expect(estimateImageGenerationCredits({
      count: 2,
      imageSize,
      model: `nano-banana-pro-${imageSize.toLowerCase()}`,
      providerId: 'platform-managed-image',
    })).toEqual({ count: 2, unitCredits: 60, totalCredits: 120 });
  });

  it('updates the estimate for count, resolution, and model tier', () => {
    expect(estimateImageGenerationCredits({
      count: 3,
      imageSize: '4K',
      model: 'fast-image',
    })).toEqual({ count: 3, unitCredits: 9, totalCredits: 27 });
  });
});
