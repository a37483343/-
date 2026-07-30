import { describe, expect, it } from 'vitest';
import {
  getVideoModelVariantDefinition,
  inferVideoModelFamily,
  SUPPORTED_VIDEO_MODEL_FAMILIES,
  VIDEO_MODEL_REGISTRY,
  videoCapabilitiesForOperation,
} from './videoModelRegistry';

describe('videoModelRegistry', () => {
  it('exposes exactly the four supported video model families', () => {
    expect(SUPPORTED_VIDEO_MODEL_FAMILIES).toEqual(['veo3', 'seedance2', 'kling', 'grok']);
    expect(VIDEO_MODEL_REGISTRY).toHaveLength(4);
  });

  it('infers families from official and relay model identifiers', () => {
    expect(inferVideoModelFamily('veo-3.1-generate-preview')).toBe('veo3');
    expect(inferVideoModelFamily('doubao-seedance-2-0-fast-260128')).toBe('seedance2');
    expect(inferVideoModelFamily('kling-v2-1')).toBe('kling');
    expect(inferVideoModelFamily('grok-imagine-video-1.5-preview')).toBe('grok');
    expect(inferVideoModelFamily('sora-2')).toBeUndefined();
  });

  it('keeps Grok settings inside the official xAI limits', () => {
    const grok = getVideoModelVariantDefinition('grok', 'grok-imagine-video');

    expect(grok?.resolutions).toEqual(['480p', '720p']);
    expect(grok?.aspectRatios).toEqual(['1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3']);
    expect(grok?.durations).toMatchObject({ min: 1, max: 15, extensionMin: 1, extensionMax: 10 });
    expect(grok?.features.generatedAudio).toBeUndefined();
  });

  it('records Seedance multimodal limits and standard-model 4K support', () => {
    const seedance = getVideoModelVariantDefinition('seedance2', 'doubao-seedance-2-0-260128');
    const fast = getVideoModelVariantDefinition('seedance2', 'doubao-seedance-2-0-fast-260128');

    expect(seedance?.mediaLimits).toEqual({ images: 9, videos: 3, audios: 3, total: 12 });
    expect(seedance?.resolutions).toContain('4k');
    expect(seedance?.features.cameraFixed).toBeUndefined();
    expect(seedance?.features.autoDuration).toBe(true);
    expect(seedance?.features.returnLastFrame).toBe(true);
    expect(fast?.resolutions).toEqual(['480p', '720p']);
    expect(seedance?.operations).toContain('video-edit');
    expect(seedance?.operations).toContain('video-extend');
  });

  it('models VEO reference and extension limits per operation', () => {
    const veo = getVideoModelVariantDefinition('veo3', 'veo-3.1-generate-preview')!;
    const fast = getVideoModelVariantDefinition('veo3', 'veo-3.1-fast-generate-preview');
    const reference = videoCapabilitiesForOperation(veo, 'reference-to-video');
    const extension = videoCapabilitiesForOperation(veo, 'video-extend');

    expect(reference.aspectRatios).toEqual(['16:9']);
    expect(reference.resolutions).toEqual(['720p']);
    expect(extension.durations).toMatchObject({ min: 7, max: 7, values: [7] });
    expect(extension.resolutions).toEqual(['720p']);
    expect(veo.features.seed).toBeUndefined();
    expect(veo.features.generatedAudio).toBeUndefined();
    expect(fast?.operations).not.toContain('reference-to-video');
  });

  it('uses Kling 3.0 for new API-key configurations and keeps old JWT models compatible', () => {
    const kling = getVideoModelVariantDefinition('kling', 'kling-3.0');
    const turbo = getVideoModelVariantDefinition('kling', 'kling-3.0-turbo');
    const legacy = getVideoModelVariantDefinition('kling', 'kling-v2-1');
    const motion = videoCapabilitiesForOperation(kling!, 'motion-control');
    const lipSync = videoCapabilitiesForOperation(kling!, 'lip-sync');

    expect(kling?.resolutions).toEqual(['720p', '1080p', '4k']);
    expect(kling?.durations).toMatchObject({ min: 3, max: 15 });
    expect(kling?.features.generatedAudio).toBe(true);
    expect(kling?.features.multiShot).toBe(true);
    expect(kling?.operations).toContain('motion-control');
    expect(kling?.operations).toContain('lip-sync');
    expect(turbo?.operations).not.toContain('motion-control');
    expect(turbo?.operations).not.toContain('lip-sync');
    expect(motion.mediaLimits).toEqual({ images: 1, videos: 1, audios: 0, total: 2 });
    expect(motion.resolutions).toEqual(['720p', '1080p']);
    expect(motion.showDuration).toBe(false);
    expect(motion.showAspectRatio).toBe(false);
    expect(motion.showResolution).toBe(true);
    expect(lipSync.mediaLimits).toEqual({ images: 0, videos: 1, audios: 1, total: 2 });
    expect(lipSync.showDuration).toBe(false);
    expect(lipSync.showAspectRatio).toBe(false);
    expect(lipSync.showResolution).toBe(false);
    expect(legacy?.qualityModes).toEqual(['standard', 'pro']);
    expect(legacy?.features.negativePrompt).toBe(true);
    expect(kling?.features.motionBrush).toBeUndefined();
    expect(legacy?.features.lipSync).toBeUndefined();
    expect(legacy?.operations).not.toContain('lip-sync');
    expect(legacy?.operations).not.toContain('motion-control');
    expect(legacy?.operations).not.toContain('video-extend');
    expect(kling?.operations).not.toContain('video-effect');
  });
});
