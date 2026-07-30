import { describe, expect, it } from 'vitest';
import { createDefaultVideoGenerationConfigV2 } from './videoGenerationConfig';
import { validateVideoGenerationInputs } from './videoInputValidation';

describe('validateVideoGenerationInputs', () => {
  it('requires two images for VEO first/last-frame generation', () => {
    const config = {
      ...createDefaultVideoGenerationConfigV2('veo3'),
      operation: 'first-last-frame' as const,
    };
    expect(validateVideoGenerationInputs(config, { images: 1, videos: 0, audios: 0 })).toEqual({
      ok: false,
      errors: ['First/last-frame generation requires two image inputs.'],
    });
  });

  it('enforces Seedance media counts and rejects audio-only input', () => {
    const config = {
      ...createDefaultVideoGenerationConfigV2('seedance2'),
      operation: 'reference-to-video' as const,
    };
    const result = validateVideoGenerationInputs(config, { images: 10, videos: 0, audios: 1 });
    expect(result.ok).toBe(false);
    expect(result.errors).toContain('Image input count 10 exceeds the model limit of 9.');
  });

  it('requires the official Kling Motion Control image and video pair', () => {
    const config = {
      ...createDefaultVideoGenerationConfigV2('kling'),
      operation: 'motion-control' as const,
    };
    expect(validateVideoGenerationInputs(config, { images: 0, videos: 0, audios: 0 }).errors).toEqual([
      'Motion control requires one appearance reference image.',
      'Motion control requires one motion reference video.',
    ]);
    expect(validateVideoGenerationInputs(config, { images: 1, videos: 1, audios: 0 })).toEqual({
      ok: true,
      errors: [],
    });
  });

  it('requires one source video and one source audio for Kling Advanced Lip Sync', () => {
    const config = {
      ...createDefaultVideoGenerationConfigV2('kling'),
      operation: 'lip-sync' as const,
    };
    expect(validateVideoGenerationInputs(config, { images: 0, videos: 1, audios: 0 }).errors).toEqual([
      'Lip-sync requires a source audio input.',
    ]);
    expect(validateVideoGenerationInputs(config, { images: 0, videos: 1, audios: 1 })).toEqual({
      ok: true,
      errors: [],
    });
  });

  it('applies VEO reference-to-video media limits instead of the family-wide limits', () => {
    const config = {
      ...createDefaultVideoGenerationConfigV2('veo3'),
      operation: 'reference-to-video' as const,
    };
    const result = validateVideoGenerationInputs(config, { images: 3, videos: 1, audios: 0 });

    expect(result.errors).toContain('Video input count 1 exceeds the model limit of 0.');
    expect(result.errors).toContain('Total media input count 4 exceeds the model limit of 3.');
  });
});
