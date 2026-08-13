import { describe, expect, it } from 'vitest';
import {
  createDefaultVideoGenerationConfigV2,
  normalizeVideoGenerationConfigV2,
} from './videoGenerationConfig';

describe('videoGenerationConfig', () => {
  it('migrates legacy Seedance first/last-frame settings', () => {
    const normalized = normalizeVideoGenerationConfigV2(undefined, {
      mode: 'video',
      providerId: 'volcengine-seedance',
      model: 'doubao-seedance-2-0-260128',
      aspectRatio: '16:9',
      imageSize: '2K',
      count: 1,
      strength: 85,
      videoReferenceMode: 'first-last',
      videoDurationSeconds: 12,
      videoAspectRatio: '9:16',
      videoResolution: '1080p',
      videoGenerateAudio: true,
    });

    expect(normalized).toMatchObject({
      version: 2,
      family: 'seedance2',
      variant: 'doubao-seedance-2-0-260128',
      operation: 'first-last-frame',
      durationSeconds: 12,
      aspectRatio: '9:16',
      resolution: '1080p',
      generateAudio: true,
    });
  });

  it('does not silently migrate unsupported legacy video families', () => {
    expect(normalizeVideoGenerationConfigV2(undefined, {
      model: 'sora-2',
      videoReferenceMode: 'text',
    })).toBeUndefined();
  });

  it('removes unsupported Grok resolution and audio settings', () => {
    const normalized = normalizeVideoGenerationConfigV2({
      version: 2,
      family: 'grok',
      variant: 'grok-imagine-video',
      operation: 'text-to-video',
      durationSeconds: 20,
      aspectRatio: '21:9',
      resolution: '1080p',
      generateAudio: true,
    });

    expect(normalized).toMatchObject({
      family: 'grok',
      durationSeconds: 15,
      aspectRatio: '1:1',
      resolution: '480p',
      generateAudio: false,
    });
  });

  it('creates a Kling API 2.0 config with the registered 3.0 defaults', () => {
    const config = createDefaultVideoGenerationConfigV2('kling');

    expect(config.variant).toBe('kling-3.0');
    expect(config.durationSeconds).toBe(5);
    expect(config.resolution).toBe('720p');
    expect(config.generateAudio).toBe(true);
  });

  it('normalizes MiniMax H3 image generation and 2K regeneration capabilities', () => {
    const image = normalizeVideoGenerationConfigV2({
      ...createDefaultVideoGenerationConfigV2('minimax-h3'),
      operation: 'image-to-video',
      aspectRatio: '9:16',
      resolution: '2k',
    });
    const upscale = normalizeVideoGenerationConfigV2({
      ...createDefaultVideoGenerationConfigV2('minimax-h3'),
      operation: 'video-upscale',
      resolution: '768p',
      modelOptions: { context_ir: true },
    });

    expect(image).toMatchObject({ aspectRatio: 'adaptive', resolution: '2k' });
    expect(upscale).toMatchObject({ operation: 'video-upscale', resolution: '2k' });
  });

  it('removes controls that Gemini Omni does not expose', () => {
    const omni = normalizeVideoGenerationConfigV2({
      ...createDefaultVideoGenerationConfigV2('gemini-omni'),
      operation: 'video-edit',
      generateAudio: true,
      watermark: true,
      negativePrompt: 'blur',
      seed: 12,
    });

    expect(omni).toMatchObject({
      family: 'gemini-omni',
      operation: 'video-edit',
      generateAudio: false,
      watermark: false,
      negativePrompt: undefined,
      seed: undefined,
    });
  });

  it('adds safe Kling workflow defaults and clamps lip-sync timing and volume fields', () => {
    const motion = normalizeVideoGenerationConfigV2({
      ...createDefaultVideoGenerationConfigV2('kling'),
      operation: 'motion-control',
      resolution: '4k',
    });
    const lipSync = normalizeVideoGenerationConfigV2({
      ...createDefaultVideoGenerationConfigV2('kling'),
      operation: 'lip-sync',
      modelOptions: {
        face_index: -2,
        sound_start_time: 59_000,
        sound_end_time: 59_500,
        sound_insert_time: -1,
        sound_volume: 4,
        original_audio_volume: -1,
      },
    });

    expect(motion).toMatchObject({
      operation: 'motion-control',
      resolution: '720p',
      generateAudio: true,
      modelOptions: { character_orientation: 'video' },
    });
    expect(lipSync).toMatchObject({
      operation: 'lip-sync',
      generateAudio: false,
      modelOptions: {
        face_index: 0,
        sound_start_time: 58_000,
        sound_end_time: 60_000,
        sound_insert_time: 0,
        sound_volume: 2,
        original_audio_volume: 0,
      },
    });
  });

  it('normalizes VEO operation-specific resolution, aspect ratio and duration', () => {
    const highResolution = normalizeVideoGenerationConfigV2({
      version: 2,
      family: 'veo3',
      variant: 'veo-3.1-lite-generate-preview',
      operation: 'text-to-video',
      durationSeconds: 4,
      aspectRatio: '9:16',
      resolution: '1080p',
    });
    const reference = normalizeVideoGenerationConfigV2({
      version: 2,
      family: 'veo3',
      variant: 'veo-3.1-generate-preview',
      operation: 'reference-to-video',
      durationSeconds: 6,
      aspectRatio: '9:16',
      resolution: '1080p',
      seed: 12,
      generateAudio: false,
    });
    const extension = normalizeVideoGenerationConfigV2({
      version: 2,
      family: 'veo3',
      variant: 'veo-3.1-generate-preview',
      operation: 'video-extend',
      durationSeconds: 4,
      aspectRatio: '9:16',
      resolution: '1080p',
    });

    expect(highResolution).toMatchObject({ durationSeconds: 8, resolution: '1080p' });
    expect(reference).toMatchObject({ aspectRatio: '16:9', resolution: '720p', seed: undefined });
    expect(extension).toMatchObject({ durationSeconds: 7, resolution: '720p' });
  });
});
