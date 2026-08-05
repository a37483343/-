import { describe, expect, it } from 'vitest';
import { estimateImageGenerationCredits } from './imageGenerationCredits';

describe('estimateImageGenerationCredits', () => {
  it('keeps GPT Image 2 at the 8-credit 2K baseline', () => {
    expect(estimateImageGenerationCredits({
      count: 1,
      imageSize: '2K',
      model: 'gpt-image-2',
    })).toEqual({ count: 1, unitCredits: 8, totalCredits: 8 });
  });

  it('updates the estimate for count, resolution, and model tier', () => {
    expect(estimateImageGenerationCredits({
      count: 3,
      imageSize: '4K',
      model: 'fast-image',
    })).toEqual({ count: 3, unitCredits: 9, totalCredits: 27 });
  });
});
