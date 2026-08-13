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

  it('rejects Kling operations that are outside the O3 product scope', () => {
    const config = {
      ...createDefaultVideoGenerationConfigV2('kling'),
      operation: 'motion-control' as const,
    };
    expect(validateVideoGenerationInputs(config, { images: 1, videos: 1, audios: 0 }).errors).toContain(
      'Kling O3 does not support motion-control.',
    );
  });

  it('allows Grok 1.5 reference generation with preset voices only', () => {
    const config = {
      ...createDefaultVideoGenerationConfigV2('grok', 'grok-imagine-video-1.5'),
      operation: 'reference-to-video' as const,
      modelOptions: { preset_voice_ids: ['eve'] },
    };
    expect(validateVideoGenerationInputs(config, { images: 0, videos: 0, audios: 0 })).toEqual({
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

  it('enforces MiniMax H3 reference limits and requires a source for 2K regeneration', () => {
    const reference = {
      ...createDefaultVideoGenerationConfigV2('minimax-h3'),
      operation: 'reference-to-video' as const,
    };
    const upscale = {
      ...createDefaultVideoGenerationConfigV2('minimax-h3'),
      operation: 'video-upscale' as const,
    };

    expect(validateVideoGenerationInputs(reference, { images: 9, videos: 3, audios: 1 })).toEqual({
      ok: false,
      errors: ['Total media input count 13 exceeds the model limit of 12.'],
    });
    expect(validateVideoGenerationInputs(upscale, { images: 0, videos: 0, audios: 0 }).errors).toContain(
      'Video upscaling requires a source video.',
    );
  });

  it('rejects Gemini Omni audio and multi-video references', () => {
    const reference = {
      ...createDefaultVideoGenerationConfigV2('gemini-omni'),
      operation: 'reference-to-video' as const,
    };
    const result = validateVideoGenerationInputs(reference, { images: 1, videos: 2, audios: 1 });

    expect(result.errors).toContain('Video input count 2 exceeds the model limit of 0.');
    expect(result.errors).toContain('Audio input count 1 exceeds the model limit of 0.');
  });
});
