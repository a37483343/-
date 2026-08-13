import { describe, expect, it } from 'vitest';
import {
  getVideoModelVariantDefinition,
  inferVideoModelFamily,
  SUPPORTED_VIDEO_MODEL_FAMILIES,
  VIDEO_MODEL_REGISTRY,
  videoCapabilitiesForOperation,
} from './videoModelRegistry';

describe('videoModelRegistry', () => {
  it('exposes exactly the six supported video model families', () => {
    expect(SUPPORTED_VIDEO_MODEL_FAMILIES).toEqual([
      'veo3',
      'seedance2',
      'minimax-h3',
      'gemini-omni',
      'kling',
      'grok',
    ]);
    expect(VIDEO_MODEL_REGISTRY).toHaveLength(6);
  });

  it('infers families from official and relay model identifiers', () => {
    expect(inferVideoModelFamily('veo-3.1-generate-preview')).toBe('veo3');
    expect(inferVideoModelFamily('doubao-seedance-2-0-fast-260128')).toBe('seedance2');
    expect(inferVideoModelFamily('MiniMax-H3')).toBe('minimax-h3');
    expect(inferVideoModelFamily('gemini-omni-flash-preview')).toBe('gemini-omni');
    expect(inferVideoModelFamily('kling-v2-1')).toBe('kling');
    expect(inferVideoModelFamily('grok-imagine-video-1.5')).toBe('grok');
    expect(inferVideoModelFamily('sora-2')).toBeUndefined();
  });

  it('models MiniMax H3 Context-IR and same-task 2K regeneration', () => {
    const h3 = getVideoModelVariantDefinition('minimax-h3', 'MiniMax-H3')!;
    const reference = videoCapabilitiesForOperation(h3, 'reference-to-video');
    const upscale = videoCapabilitiesForOperation(h3, 'video-upscale');

    expect(reference.mediaLimits).toEqual({ images: 9, videos: 3, audios: 3, total: 12 });
    expect(h3.features.contextInterpretation).toBe(true);
    expect(upscale.resolutions).toEqual(['2k']);
    expect(upscale.mediaLimits).toEqual({ images: 0, videos: 1, audios: 0, total: 1 });
    expect(upscale.features.contextInterpretation).toBe(false);
  });

  it('models Gemini Omni stateful edits without unsupported audio references', () => {
    const omni = getVideoModelVariantDefinition('gemini-omni', 'gemini-omni-flash-preview')!;
    const reference = videoCapabilitiesForOperation(omni, 'reference-to-video');
    const edit = videoCapabilitiesForOperation(omni, 'video-edit');

    expect(omni.features.nativeAudio).toBe(true);
    expect(reference.mediaLimits).toEqual({ images: 9, videos: 0, audios: 0, total: 9 });
    expect(edit.mediaLimits).toEqual({ images: 0, videos: 1, audios: 0, total: 1 });
    expect(omni.operations).not.toContain('video-extend');
  });

  it('keeps Grok settings inside the official xAI limits', () => {
    const grok = getVideoModelVariantDefinition('grok', 'grok-imagine-video-1.5');

    expect(grok?.resolutions).toEqual(['480p', '720p', '1080p']);
    expect(grok?.aspectRatios).toEqual(['1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3']);
    expect(grok?.durations).toMatchObject({ min: 1, max: 15, extensionMin: 1, extensionMax: 10 });
    expect(grok?.features.generatedAudio).toBeUndefined();
    expect(grok?.features.nativeAudio).toBe(true);
    expect(videoCapabilitiesForOperation(grok!, 'reference-to-video').resolutions).toEqual(['480p', '720p']);
    expect(grok?.operations).not.toContain('video-edit');
    const base = getVideoModelVariantDefinition('grok', 'grok-imagine-video')!;
    expect(base.operations).toContain('video-edit');
    expect(base.operations).toContain('video-extend');
    expect(videoCapabilitiesForOperation(base, 'video-edit').showDuration).toBe(false);
  });

  it('records Seedance multimodal limits and keeps 2.5 pending', () => {
    const seedance = getVideoModelVariantDefinition('seedance2', 'doubao-seedance-2-0-260128');
    const fast = getVideoModelVariantDefinition('seedance2', 'doubao-seedance-2-0-fast-260128');

    expect(seedance?.mediaLimits).toEqual({ images: 9, videos: 3, audios: 3, total: 12 });
    expect(seedance?.resolutions).toEqual(['480p', '720p', '1080p']);
    expect(seedance?.features.cameraFixed).toBeUndefined();
    expect(seedance?.features.autoDuration).toBe(true);
    expect(seedance?.features.returnLastFrame).toBe(true);
    expect(fast?.resolutions).toEqual(['480p', '720p']);
    expect(seedance?.operations).toContain('video-edit');
    expect(seedance?.operations).toContain('video-extend');
    expect(getVideoModelVariantDefinition('seedance2', 'seedance-2.5-api-pending')?.availability).toBe('pending');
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

  it('exposes only Kling O3 and its operation-specific controls', () => {
    const kling = getVideoModelVariantDefinition('kling', 'kling-o3');
    const edit = videoCapabilitiesForOperation(kling!, 'video-edit');

    expect(kling?.resolutions).toEqual(['720p', '1080p', '4k']);
    expect(kling?.durations).toMatchObject({ min: 3, max: 15 });
    expect(kling?.qualityModes).toEqual(['standard', 'pro']);
    expect(kling?.features.generatedAudio).toBe(true);
    expect(kling?.features.multiShot).toBe(true);
    expect(kling?.operations).toEqual(['text-to-video', 'image-to-video', 'first-last-frame', 'reference-to-video', 'video-edit']);
    expect(edit.mediaLimits).toEqual({ images: 4, videos: 1, audios: 0, total: 5 });
    expect(edit.features.originalAudio).toBe(true);
    expect(edit.showDuration).toBe(false);
  });
});
