import { describe, expect, it } from 'vitest';
import type { CanvasNodeData } from '../../types';
import { createCanvasNodeCompletionPatch } from './resultWriter';

function node(overrides: Partial<CanvasNodeData> = {}): CanvasNodeData {
  return {
    id: 'image-skill-node',
    type: 'generator',
    title: 'Image Skill',
    position: { x: 0, y: 0 },
    size: { width: 320, height: 240 },
    status: 'running',
    createdAt: '2026-08-20T00:00:00.000Z',
    updatedAt: '2026-08-20T00:00:00.000Z',
    generationConfig: {
      mode: 'image',
      providerId: 'provider',
      model: 'model',
      aspectRatio: '3:4',
      imageSize: '2K',
      count: 1,
      strength: 0.8,
      imageSkill: {
        skillId: 'skill',
        skillVersion: 1,
        platform: 'general',
        stylePreset: 'none',
        brief: 'test',
      },
    },
    ...overrides,
  };
}

const result = {
  ok: true as const,
  outputs: {
    imageAssetIds: ['asset-new'],
  },
};

describe('createCanvasNodeCompletionPatch', () => {
  it('keeps an adopted Image Skill output when a new version finishes', () => {
    expect(createCanvasNodeCompletionPatch(result, node({ outputAssetIds: ['asset-old'] }), { ok: true }))
      .toMatchObject({ outputAssetIds: ['asset-old'] });
  });

  it('uses the generated image for the first Image Skill run', () => {
    expect(createCanvasNodeCompletionPatch(result, node(), { ok: true }))
      .toMatchObject({ outputAssetIds: ['asset-new'] });
  });

  it('keeps normal generator reruns replacing their output', () => {
    expect(createCanvasNodeCompletionPatch(result, node({
      generationConfig: { ...node().generationConfig!, imageSkill: undefined },
      outputAssetIds: ['asset-old'],
    }), { ok: true }))
      .toMatchObject({ outputAssetIds: ['asset-new'] });
  });
});
