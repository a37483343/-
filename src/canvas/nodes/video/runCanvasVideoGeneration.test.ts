import { describe, expect, it } from 'vitest';
import type { ImageAssetRecord } from '../../../utils/assetRepository';
import { canvasVideoMediaFromInputs } from './runCanvasVideoGeneration';

function asset(id: string, mimeType: string): ImageAssetRecord {
  return {
    id,
    name: id,
    mimeType,
    dataUrl: `data:${mimeType};base64,AAAA`,
    createdAt: '2026-07-20T00:00:00.000Z',
  };
}

describe('canvasVideoMediaFromInputs', () => {
  it('does not attach media to text-to-video requests', () => {
    const media = canvasVideoMediaFromInputs({
      referenceImages: [asset('ignored.png', 'image/png')],
      referenceVideos: [asset('ignored.mp4', 'video/mp4')],
      referenceAudios: [],
    }, 'text-to-video');

    expect(media).toEqual([]);
  });

  it('assigns first and last frame roles for first-last-frame generation', () => {
    const media = canvasVideoMediaFromInputs({
      referenceImages: [asset('first.png', 'image/png'), asset('last.png', 'image/png')],
      referenceVideos: [],
      referenceAudios: [],
    }, 'first-last-frame');

    expect(media.map((item) => item.role)).toEqual(['first_frame', 'last_frame']);
  });

  it('keeps video and audio inputs instead of silently discarding them', () => {
    const media = canvasVideoMediaFromInputs({
      referenceImages: [],
      referenceVideos: [asset('source.mp4', 'video/mp4')],
      referenceAudios: [asset('voice.wav', 'audio/wav')],
    }, 'video-edit');

    expect(media).toEqual([
      expect.objectContaining({ kind: 'video', role: 'source_video' }),
      expect.objectContaining({ kind: 'audio', role: 'reference_audio' }),
    ]);
  });

  it('assigns the official Kling Motion Control image and source-video roles', () => {
    const media = canvasVideoMediaFromInputs({
      referenceImages: [asset('character.png', 'image/png')],
      referenceVideos: [asset('motion.mp4', 'video/mp4')],
      referenceAudios: [],
    }, 'motion-control');

    expect(media).toEqual([
      expect.objectContaining({ kind: 'image', role: 'reference_image' }),
      expect.objectContaining({ kind: 'video', role: 'source_video' }),
    ]);
  });

  it('reuses the original provider URL for VEO extension when the provider matches', () => {
    const source = {
      ...asset('veo.mp4', 'video/mp4'),
      sourceUrl: 'https://generativelanguage.googleapis.com/v1beta/files/veo-result',
      sourceProviderId: 'google-veo3',
      sourceModel: 'veo-3.1-generate-preview',
    };
    const media = canvasVideoMediaFromInputs({
      referenceImages: [],
      referenceVideos: [source],
      referenceAudios: [],
    }, 'video-extend', 'text', {
      preferSourceVideoUrl: true,
      sourceProviderId: 'google-veo3',
    });

    expect(media[0]).toMatchObject({
      kind: 'video',
      role: 'source_video',
      url: source.sourceUrl,
    });
  });

  it('persists explicit per-asset roles and source interaction metadata', () => {
    const source = {
      ...asset('omni.mp4', 'video/mp4'),
      sourceProviderId: 'google-omni',
      sourceInteractionId: 'interaction-1',
    };
    const media = canvasVideoMediaFromInputs({
      referenceImages: [],
      referenceVideos: [source],
      referenceAudios: [],
    }, 'video-edit', 'text', {
      inputBindings: { 'omni.mp4': 'source_video' },
    });

    expect(media[0]).toMatchObject({
      assetId: 'omni.mp4',
      role: 'source_video',
      sourceInteractionId: 'interaction-1',
    });
  });
});
